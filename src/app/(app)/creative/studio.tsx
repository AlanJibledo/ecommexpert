'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import {
  CATEGORY_LABEL,
  PALETTES,
  PRESETS,
  type CreativePreset,
  type PresetCategory,
} from '@/modules/creative/domain/presets'
import type { ProviderStatus } from '@/modules/creative/readiness'
import { Button, Field, Note, Panel, Section, fieldProps, inputClass, money } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { CropStrip, PresetPreview } from './preview'
import { requestPresetGeneration, type GenerateState } from './actions'

/**
 * Estudio Creativo.
 *
 * Flujo en tres pasos, en este orden a propósito:
 *
 *   1. **Tu imagen.** Se sube desde el equipo. Ya no hace falta tener Dropi
 *      conectado: la foto casi siempre está en el teléfono o la mandó el
 *      proveedor por WhatsApp.
 *   2. **El diseño.** Un catálogo de composiciones probadas para dropshipping.
 *   3. **Los textos y el fondo**, con la vista previa actualizándose a cada
 *      tecla.
 *
 * ── Sobre la densidad ───────────────────────────────────────────────────────
 *
 * Cada diseño llevaba su descripción y su advertencia impresas en la tarjeta:
 * diez tarjetas × tres bloques de texto = una pared que nadie lee, con la
 * advertencia en color de alerta repetida diez veces hasta perder todo su peso.
 * Ahora la rejilla es una hoja de contactos —miniatura y nombre— y la letra
 * aparece sólo para el diseño elegido, que es el único momento en que importa.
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
  const [uploads, setUploads] = useState<UploadedImage[]>(recentUploads)
  const [selected, setSelected] = useState<UploadedImage | undefined>(recentUploads[0])
  const [secondary, setSecondary] = useState<UploadedImage | undefined>()
  const [presetKey, setPresetKey] = useState('studio_clean')
  const [paletteKey, setPaletteKey] = useState('neutral')
  const [productName, setProductName] = useState('')
  const [texts, setTexts] = useState<Record<string, string>>({})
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

  const preset = useMemo(() => PRESETS.find((p) => p.key === presetKey) ?? PRESETS[0], [presetKey])
  const chosen = providers.find((p) => p.key === provider)
  const willSimulate = !chosen?.ready || provider === 'mock'

  const byCategory = useMemo(() => {
    const groups = new Map<PresetCategory, CreativePreset[]>()
    for (const p of PRESETS) {
      groups.set(p.category, [...(groups.get(p.category) ?? []), p])
    }
    return [...groups.entries()]
  }, [])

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

  const missingRequired = preset.fields
    .filter((f) => f.required && !texts[f.slot]?.trim())
    .map((f) => f.label)

  const canGenerate = Boolean(selected) && missingRequired.length === 0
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
                const isSecondary = secondary?.id === image.id
                return (
                  <li key={image.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(image)}
                      onDoubleClick={() => setSecondary(image)}
                      title={`${image.filename} · doble clic para usarla como segunda imagen`}
                      className={`block overflow-hidden rounded-xs ring-1 transition-all duration-[130ms] ${
                        isMain
                          ? 'ring-2 ring-ink'
                          : isSecondary
                            ? 'ring-2 ring-caution'
                            : 'ring-rule hover:ring-ink-3'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image.url} alt={image.filename} className="size-16 object-cover" />
                    </button>
                    {(isMain || isSecondary) && (
                      <div className="eyebrow mt-1 text-center">
                        {isMain ? 'principal' : 'segunda'}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {preset.layout.secondary && uploads.length > 0 && (
            <p className="mt-2.5 text-[11px] text-ink-3">
              Este diseño usa dos imágenes. Doble clic en otra para ponerla como «antes».
            </p>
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

        {/* Paso 2 — diseño: hoja de contactos, sin letra por tarjeta */}
        <Section title="2 · El diseño" index={1}>
          <div className="space-y-6">
            {byCategory.map(([category, list]) => (
              <div key={category}>
                <div className="eyebrow mb-2.5">{CATEGORY_LABEL[category]}</div>
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-5">
                  {list.map((item) => {
                    const active = item.key === presetKey
                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => setPresetKey(item.key)}
                          aria-pressed={active}
                          className="w-full text-left"
                        >
                          <div
                            style={{ containerType: 'inline-size' }}
                            className={`overflow-hidden rounded-xs ring-1 transition-all duration-[130ms] ${
                              active ? 'ring-2 ring-ink' : 'ring-rule hover:ring-ink-3'
                            }`}
                          >
                            <PresetPreview
                              preset={item}
                              imageUrl={selected?.url}
                              secondaryUrl={secondary?.url}
                              texts={{
                                hook: 'Titular',
                                support: 'Apoyo',
                                price: '$599',
                                badge: 'Sello',
                              }}
                              paletteKey={paletteKey}
                            />
                          </div>
                          <span
                            className={`mt-1.5 block truncate text-[12px] ${
                              active ? 'font-medium text-ink' : 'text-ink-2'
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          {/* La letra del diseño elegido, una sola vez. Repetida en las diez
              tarjetas dejaba de leerse. */}
          <div className="mt-6 border-l-2 border-l-rule pl-4">
            <h3 className="text-[13px] font-medium text-ink">{preset.label}</h3>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-ink-2">
              {preset.description}
            </p>
            <p className="mt-1.5 max-w-xl text-[12px] leading-relaxed text-caution">
              {preset.avoidWhen}
            </p>
          </div>
        </Section>

        {/* Paso 3 — textos y fondo */}
        <Section title="3 · Textos y fondo" index={2}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="st-product"
              label="Qué es el producto"
              help="Ayuda al modelo a entender qué está viendo."
            >
              <input
                {...fieldProps('st-product', { help: true })}
                className={inputClass}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Corrector de postura ajustable"
              />
            </Field>

            {preset.fields.map((field) => (
              <Field key={field.slot} id={`st-${field.slot}`} label={field.label}>
                <input
                  {...fieldProps(`st-${field.slot}`, {})}
                  className={inputClass}
                  value={texts[field.slot] ?? ''}
                  onChange={(e) => setTexts((prev) => ({ ...prev, [field.slot]: e.target.value }))}
                  placeholder={field.placeholder}
                />
              </Field>
            ))}
          </div>

          <div className="mt-6">
            <div className="eyebrow mb-2.5">Paleta de fondo</div>
            <ul className="flex flex-wrap gap-2">
              {PALETTES.map((palette) => (
                <li key={palette.key}>
                  <button
                    type="button"
                    onClick={() => setPaletteKey(palette.key)}
                    aria-pressed={palette.key === paletteKey}
                    title={palette.label}
                    className={`size-8 rounded-sm ring-1 transition-all duration-[130ms] ${
                      palette.key === paletteKey ? 'ring-2 ring-ink' : 'ring-rule hover:ring-ink-3'
                    }`}
                    style={{ background: palette.css }}
                  >
                    <span className="sr-only">{palette.label}</span>
                  </button>
                </li>
              ))}
            </ul>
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
            <h2 className="eyebrow">Vista previa aproximada</h2>
            <span className="text-[11px] text-ink-3">{preset.label}</span>
          </div>

          <div style={{ containerType: 'inline-size' }}>
            <PresetPreview
              preset={preset}
              imageUrl={selected?.url}
              secondaryUrl={secondary?.url}
              texts={texts}
              paletteKey={paletteKey}
            />
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-ink-3">
            Es una maqueta del encuadre, no el resultado: el modelo reinterpreta la escena entera.
            Lo fiel es dónde queda el producto, dónde el texto y qué se sale al recortar.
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

            <div className="eyebrow mb-2.5 mt-5">Cómo se verá recortado</div>
            <CropStrip
              preset={preset}
              imageUrl={selected?.url}
              secondaryUrl={secondary?.url}
              texts={texts}
              paletteKey={paletteKey}
            />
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

            {missingRequired.length > 0 && (
              <Note tone="caution">Este diseño necesita: {missingRequired.join(', ')}.</Note>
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
                      presetKey,
                      paletteKey,
                      provider,
                      productName,
                      formats,
                      hook: texts.hook,
                      support: texts.support,
                      price: texts.price,
                      badge: texts.badge,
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
