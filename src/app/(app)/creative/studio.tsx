'use client'

import { useRef, useState, useTransition } from 'react'
import { MAX_INSTRUCTION } from '@/modules/creative/domain/prompt'
import type { ProviderStatus } from '@/modules/creative/readiness'
import { Button, Field, Note, Panel, Section, fieldProps, inputClass, money } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { BaseCropStrip, BasePreview } from './preview'
import { requestPresetGeneration, type GenerateState } from './actions'

/**
 * Estudio Creativo.
 *
 * Dos pasos:
 *
 *   1. **Tu imagen.** Se sube desde el equipo. No hace falta tener ningún
 *      proveedor conectado: la foto casi siempre está en el teléfono o la mandó
 *      el proveedor por WhatsApp.
 *   2. **Qué quieres que haga**, escrito con tus palabras.
 *
 * Antes el paso 2 era una rejilla de diez composiciones cerradas y el 3 unos
 * campos de texto atados a la elegida. Obligaba a aproximarse a la idea en vez
 * de decirla —«ponlo sobre mármol con una planta detrás» no era ninguna de las
 * diez— y llenaba la pantalla de tarjetas con descripción y advertencia, con la
 * advertencia en color de alerta repetida diez veces hasta perder todo su peso.
 *
 * Lo que se perdía al abrir el campo —que el prompt esté bien construido— no se
 * perdió: los guardarraíles y la guarda de composición se añaden siempre en el
 * servidor, y «Para empezar» ofrece textos afinados que RELLENAN el campo en
 * vez de sustituir el flujo.
 */

export interface UploadedImage {
  id: string
  filename: string
  width: number
  height: number
  bytes: number
  url: string
}

/**
 * Recortes que se pueden pedir.
 *
 * Antes salían los tres siempre, quisieras o no. Los tres se sacan de UNA sola
 * llamada al modelo, así que pedir menos no ahorra dinero —ahorra ruido en la
 * biblioteca y en tu carpeta de descargas, que es lo que estorbaba.
 */
const CROPS = [
  { key: 'SQUARE_1_1', label: 'Cuadrado 1:1', hint: 'Feed de Facebook e Instagram' },
  { key: 'PORTRAIT_4_5', label: 'Vertical 4:5', hint: 'El que más pantalla ocupa en el feed' },
  { key: 'STORY_9_16', label: 'Historia 9:16', hint: 'Stories y Reels' },
] as const

/**
 * Puntos de partida para el campo.
 *
 * No son plantillas: rellenan el textarea y a partir de ahí se edita. Están
 * escritos como escribiría alguien que sabe pedirle cosas a un modelo de
 * imagen —encuadre, luz, lente, fondo, y qué NO hacer—, porque el fallo típico
 * de estos modelos es por omisión, no por exceso.
 */
const STARTERS = [
  {
    label: 'Estudio limpio',
    text: 'Fotografía de producto en estudio sobre fondo liso color crema, sin objetos ni texturas que compitan. Luz difusa de tres puntos, sombra corta y suave debajo para que el producto se asiente. Lente equivalente a 85 mm, producto completo y centrado. Sin texto.',
  },
  {
    label: 'En uso, escena real',
    text: 'El producto en uso dentro de una casa mexicana normal y creíble, no una revista de decoración. Luz natural de ventana, profundidad de campo suave con el fondo desenfocado. La persona aparece parcialmente y el producto manda en el encuadre. Sin texto.',
  },
  {
    label: 'Detalle macro',
    text: 'Macro del detalle que justifica el precio: la costura, el material, el acabado. Lente macro, foco milimétrico sobre esa zona y el resto desenfocado. Luz lateral rasante para que se vea la textura. Sin texto.',
  },
  {
    label: 'UGC casero',
    text: 'Foto tomada con teléfono, como la mandaría un cliente contento: luz de casa, encuadre imperfecto pero el producto nítido y reconocible. Nada de estética de estudio ni de catálogo. Sin texto.',
  },
  {
    label: 'Oferta con precio',
    text: 'El producto recortado sobre fondo blanco puro de estudio con un halo de luz detrás que lo separe. Estética comercial limpia, sin estrellas ni explosiones ni gráficos de saldo. Incluye el precio en tipografía gruesa y muy legible en la parte inferior.',
  },
] as const

export interface StudioProps {
  recentUploads: UploadedImage[]
  products: { id: string; name: string; imageUrl: string | null }[]
  providers: ProviderStatus[]
  defaultProvider: string
  spentTodayCents: number
  capCents: number
  seesCosts: boolean
}

export function Studio({
  recentUploads,
  products,
  providers,
  defaultProvider,
  spentTodayCents,
  capCents,
  seesCosts,
}: StudioProps) {
  // `uploads` son las de ESTA sesión; `recentUploads` es el historial y vive
  // aparte, plegado. Arrancar con el historial cargado y la primera ya elegida
  // hacía que abrieras el estudio y te encontraras trabajando sobre una foto
  // vieja que ni recordabas haber subido.
  const [uploads, setUploads] = useState<UploadedImage[]>([])
  const [selected, setSelected] = useState<UploadedImage | undefined>()
  const [instruction, setInstruction] = useState('')
  const [productName, setProductName] = useState('')
  const [formats, setFormats] = useState<string[]>([...CROPS.map((c) => c.key)])
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [result, setResult] = useState<GenerateState | null>(null)
  const [pending, start] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)

  // Arranca en un proveedor que de verdad pueda generar. Preseleccionar uno
  // bloqueado es exactamente cómo se llegaba a pulsar «Generar» esperando
  // OpenAI y recibir el simulado.
  const [provider, setProvider] = useState(() => {
    const preferred = providers.find((p) => p.key === defaultProvider)
    if (preferred?.ready) return defaultProvider
    return providers.find((p) => p.ready && p.key !== 'mock')?.key ?? 'mock'
  })

  const chosen = providers.find((p) => p.key === provider)
  const tooLong = instruction.length > MAX_INSTRUCTION
  const willSimulate = !chosen?.ready || provider === 'mock'

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setUploadError(null)
    setUploading(true)
    try {
      for (const file of Array.from(files).slice(0, 8)) {
        const body = new FormData()
        body.append('file', file)
        const response = await fetch('/api/uploads', { method: 'POST', body })
        const json = (await response.json()) as { upload?: UploadedImage; error?: string }
        if (!response.ok || !json.upload) {
          setUploadError(json.error ?? 'No se pudo subir la imagen.')
          continue
        }
        setUploads((prev) =>
          prev.some((u) => u.id === json.upload!.id) ? prev : [json.upload!, ...prev],
        )
        setSelected(json.upload)
      }
    } catch (error) {
      setUploadError(`Falló la subida: ${(error as Error).message}`)
    } finally {
      setUploading(false)
    }
  }

  const canGenerate = Boolean(selected) && instruction.trim().length > 0 && !tooLong
  const capReached = capCents > 0 && spentTodayCents >= capCents

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      {/* ── Izquierda: los tres pasos ─────────────────────────────────── */}
      <div className="space-y-11">
        {/* Paso 1 — imagen */}
        <Section
          title="1 · Tu imagen"
          note="Súbela desde tu equipo. No hace falta tener ningún proveedor conectado."
          index={0}
        >
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void upload(e.dataTransfer.files)
            }}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft pb-4 transition-colors"
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => void upload(e.target.files)}
            />
            <Button type="button" disabled={uploading} onClick={() => inputRef.current?.click()}>
              <Icon name="Plus" className="size-3.5" />
              {uploading ? 'Subiendo…' : 'Elegir archivos'}
            </Button>
            <p className="text-[12px] text-ink-3">
              o arrástralas aquí · JPG, PNG, WebP o HEIC · hasta 15 MB
            </p>
          </div>

          <div role="status" aria-live="polite" className="mt-3 empty:hidden">
            {uploadError && <Note tone="negative">{uploadError}</Note>}
          </div>

          {uploads.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-3">
              {uploads.map((image) => {
                const isMain = selected?.id === image.id
                return (
                  <li key={image.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(image)}
                      title={image.filename}
                      className={`block overflow-hidden rounded-xs ring-1 transition-all duration-[130ms] ${
                        isMain ? 'ring-2 ring-ink' : 'ring-rule hover:ring-ink-3'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.url} alt={image.filename} className="size-16 object-cover" />
                    </button>
                    {isMain && <div className="eyebrow mt-1 text-center">elegida</div>}
                  </li>
                )
              })}
            </ul>
          )}

          {/* El historial no se muestra: se ofrece. Es la diferencia entre una
              pantalla que te enseña todo lo que has subido nunca y una que
              enseña con qué estás trabajando ahora. */}
          {recentUploads.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-[12px] text-ink-3 transition-colors hover:text-ink-2">
                O reutilizar una que ya habías subido ({recentUploads.length})
              </summary>
              <ul className="mt-3 flex flex-wrap gap-2.5">
                {recentUploads.map((image) => (
                  <li key={image.id}>
                    <button
                      type="button"
                      title={image.filename}
                      onClick={() => {
                        setUploads((prev) =>
                          prev.some((u) => u.id === image.id) ? prev : [image, ...prev],
                        )
                        setSelected(image)
                      }}
                      className="block overflow-hidden rounded-xs ring-1 ring-rule transition-all hover:ring-ink-3"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.url} alt={image.filename} className="size-14 object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {products.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-[12px] text-ink-3 transition-colors hover:text-ink-2">
                O usar una foto del catálogo
              </summary>
              <ul className="mt-3 flex flex-wrap gap-2.5">
                {products
                  .filter((p) => p.imageUrl)
                  .slice(0, 24)
                  .map((product) => (
                    <li key={product.id}>
                      <button
                        type="button"
                        title={product.name}
                        onClick={() => {
                          setProductName(product.name)
                          setSelected({
                            id: `product:${product.id}`,
                            filename: product.name,
                            width: 0,
                            height: 0,
                            bytes: 0,
                            url: product.imageUrl!,
                          })
                        }}
                        className="block overflow-hidden rounded-xs ring-1 ring-rule transition-all hover:ring-ink-3"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={product.imageUrl!} alt="" className="size-14 object-cover" />
                      </button>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </Section>

        {/* Paso 2 — la instrucción */}
        <Section
          title="2 · Qué quieres que haga"
          note="Escríbelo con tus palabras. El modelo parte de tu foto y sigue esta instrucción."
          index={1}
        >
          <Field
            id="st-instruction"
            label="Tu instrucción"
            help={`${instruction.length}/${MAX_INSTRUCTION} caracteres · sé concreto con el fondo, la luz y el encuadre`}
            error={tooLong ? 'Recórtala: pasado este largo los modelos ignoran el final.' : undefined}
          >
            <textarea
              {...fieldProps('st-instruction', { help: true, error: tooLong || undefined })}
              rows={6}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              className={`${inputClass} resize-y font-sans leading-relaxed`}
              placeholder="Ponlo sobre una mesa de mármol blanco con una planta desenfocada detrás, luz de mañana entrando por la izquierda y sombra suave debajo. Sin texto."
            />
          </Field>

          {/* Puntos de partida, no un catálogo: rellenan el campo y de ahí lo
              editas. Los diez diseños cerrados obligaban a aproximarse a la
              idea en vez de decirla. */}
          <div className="mt-4">
            <div className="eyebrow mb-2">Para empezar</div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {STARTERS.map((starter) => (
                <li key={starter.label}>
                  <button
                    type="button"
                    onClick={() => setInstruction(starter.text)}
                    className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                  >
                    {starter.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 max-w-xl">
            <Field
              id="st-product"
              label="Qué es el producto"
              help="Opcional. Ayuda al modelo cuando la foto sola es ambigua."
            >
              <input
                {...fieldProps('st-product', { help: true })}
                className={inputClass}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Corrector de postura ajustable"
              />
            </Field>
          </div>

          <div className="mt-6 border-l-2 border-l-rule pl-4">
            <p className="max-w-xl text-[12px] leading-relaxed text-ink-2">
              No hace falta que pidas lo básico: a tu instrucción se le añaden siempre las reglas
              que hacen que la imagen sirva para vender — no alterar el producto, quitar el fondo
              original recortando por su silueta, limpiar sin rediseñar, y dejar margen para que
              los recortes no corten nada.
            </p>
            <p className="mt-1.5 max-w-xl text-[12px] leading-relaxed text-caution">
              También se quitan solas las promesas que hacen que Meta rechace el anuncio («cura»,
              «resultados garantizados»). Si pasa, te lo dice al terminar.
            </p>
          </div>
        </Section>
      </div>

      {/* ── Derecha: vista previa y disparo ───────────────────────────── */}
      {/* El panel se queda fijo, pero NUNCA más alto que la ventana: si lo
          fuera, su parte de abajo —donde está el botón de generar— quedaría
          fuera de alcance por mucho que hagas scroll. Se descubrió intentando
          usarlo en una pantalla de 760 px. */}
      <div className="lg:sticky lg:top-8 lg:max-h-[calc(100vh-4rem)] lg:self-start lg:overflow-y-auto">
        <Panel index={3}>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="eyebrow">Tu imagen de partida</h2>
            <span className="text-[11px] text-ink-3">{selected?.filename ?? 'sin elegir'}</span>
          </div>

          <BasePreview imageUrl={selected?.url} />

          {/* Se enseña la foto tal cual y no una maqueta: sin diseño cerrado no
              hay geometría que anticipar, y fingir una vista previa del
              resultado sería inventar lo que va a devolver el modelo. */}
          <p className="mt-3 text-[11px] leading-relaxed text-ink-3">
            Es tu foto, no el resultado: el modelo va a reinterpretar la escena entera siguiendo tu
            instrucción. Lo que sí puedes comprobar aquí es que el producto esté centrado antes de
            gastar.
          </p>

          <div className="mt-5 border-t border-rule-soft pt-4">
            <div className="eyebrow mb-2.5">Qué recortes quieres</div>
            <ul className="space-y-2">
              {CROPS.map((crop) => (
                <li key={crop.key}>
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={formats.includes(crop.key)}
                      onChange={(e) =>
                        setFormats((prev) =>
                          e.target.checked
                            ? [...prev, crop.key]
                            : prev.filter((f) => f !== crop.key),
                        )
                      }
                      className="mt-0.5 size-4 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] text-ink">{crop.label}</span>
                      <span className="block text-[11px] leading-snug text-ink-3">
                        {crop.hint}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11px] leading-relaxed text-ink-3">
              Los recortes salen de la misma imagen maestra, así que pedir menos no baja el costo.
              La maestra se guarda siempre.
            </p>

            <div className="eyebrow mb-2.5 mt-5">Qué se sale en cada recorte</div>
            <BaseCropStrip imageUrl={selected?.url} />
          </div>

          <div className="mt-5 space-y-3 border-t border-rule-soft pt-4">
            <Field id="st-provider" label="Modelo">
              <select
                {...fieldProps('st-provider', {})}
                className={inputClass}
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                {providers.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                    {p.ready || p.key === 'mock' ? '' : ' — no disponible'}
                  </option>
                ))}
              </select>
            </Field>

            {/* Por qué ese modelo no está disponible, con el arreglo exacto. La
                versión anterior sólo decía «modo simulado» al final del panel y
                dejaba el botón diciendo «Generar». */}
            {chosen && !chosen.ready && <Note tone="caution">{chosen.fix}</Note>}

            {seesCosts && capCents > 0 && !willSimulate && (
              <p className="figure text-[11px] text-ink-3">
                Hoy {money(spentTodayCents, 'USD')} de {money(capCents, 'USD')}
              </p>
            )}

            {!instruction.trim() && (
              <Note tone="caution">Escribe qué quieres que haga el modelo con tu imagen.</Note>
            )}

            {!selected && <Note tone="caution">Sube o elige una imagen para empezar.</Note>}

            {capReached && !willSimulate && (
              <Note tone="negative">
                Alcanzaste el tope de gasto de hoy. Súbelo en Configuración o espera a mañana.
              </Note>
            )}

            <div role="status" aria-live="polite" className="empty:hidden">
              {result?.message && (
                <Note tone={result.ok ? 'positive' : 'negative'}>{result.message}</Note>
              )}
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={!canGenerate || pending || (capReached && !willSimulate)}
              onClick={() =>
                start(async () => {
                  setResult(
                    await requestPresetGeneration({
                      uploadId: selected?.id.startsWith('product:') ? undefined : selected?.id,
                      productId: selected?.id.startsWith('product:')
                        ? selected.id.slice('product:'.length)
                        : undefined,
                      instruction,
                      provider,
                      productName,
                      formats,
                    }),
                  )
                })
              }
            >
              <Icon name="Sparkle" className="size-3.5" />
              {pending
                ? 'Encolando…'
                : willSimulate
                  ? 'Generar simulación'
                  : `Generar ${formats.length + 1} ${formats.length === 0 ? 'imagen' : 'imágenes'}`}
            </Button>

            <p className="text-[11px] leading-relaxed text-ink-3">
              {willSimulate
                ? 'La simulación no llama a ningún modelo: devuelve un marcador con el prompt encima para probar el flujo. No limpia el producto ni quita el fondo.'
                : 'Se genera una imagen maestra y de ahí salen los tres formatos. Aparecerán en la galería en cuanto terminen.'}
            </p>
          </div>
        </Panel>
      </div>
    </div>
  )
}
