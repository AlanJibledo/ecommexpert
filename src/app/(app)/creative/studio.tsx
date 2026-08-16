'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import {
  CATEGORY_LABEL,
  PALETTES,
  PRESETS,
  type CreativePreset,
  type PresetCategory,
} from '@/modules/creative/domain/presets'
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
 *   2. **El diseño.** Un catálogo de composiciones probadas para dropshipping,
 *      cada una con lo que hace bien y con cuándo NO usarla.
 *   3. **Los textos y el fondo**, con la vista previa actualizándose a cada
 *      tecla.
 *
 * La vista previa se dibuja en el navegador con tu propia foto. No es el
 * resultado —el modelo reinterpreta la escena— pero sí dice la verdad sobre el
 * encuadre: dónde queda el producto, dónde el texto y qué se sale al recortar.
 */

export interface UploadedImage {
  id: string
  filename: string
  width: number
  height: number
  bytes: number
  url: string
}

export interface StudioProps {
  recentUploads: UploadedImage[]
  products: { id: string; name: string; imageUrl: string | null }[]
  providers: { key: string; label: string }[]
  defaultProvider: string
  mockMode: boolean
  spentTodayCents: number
  capCents: number
  seesCosts: boolean
}

export function Studio({
  recentUploads,
  products,
  providers,
  defaultProvider,
  mockMode,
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
  const [provider, setProvider] = useState(defaultProvider)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [result, setResult] = useState<GenerateState | null>(null)
  const [pending, start] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)

  const preset = useMemo(
    () => PRESETS.find((p) => p.key === presetKey) ?? PRESETS[0],
    [presetKey],
  )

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
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      {/* ── Izquierda: los tres pasos ─────────────────────────────────── */}
      <div className="space-y-12">
        {/* Paso 1 — imagen */}
        <Section title="1 · Tu imagen" note="Sube la foto del producto desde tu equipo. No hace falta tener Dropi conectado." index={0}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void upload(e.dataTransfer.files)
            }}
            className="rounded-md border border-dashed border-field bg-sunken/40 px-6 py-8 text-center transition-colors hover:border-ink-3"
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => void upload(e.target.files)}
            />
            <p className="text-[13px] text-ink-2">
              Arrastra tus fotos aquí, o
            </p>
            <Button
              type="button"
              className="mt-3"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              <Icon name="Plus" className="size-3.5" />
              {uploading ? 'Subiendo…' : 'Elegir archivos'}
            </Button>
            <p className="mt-3 text-[11px] text-ink-3">
              JPG, PNG, WebP o HEIC · hasta 15 MB · se reducen y normalizan solas
            </p>
          </div>

          <div role="status" aria-live="polite" className="mt-3 empty:hidden">
            {uploadError && <Note tone="negative">{uploadError}</Note>}
          </div>

          {uploads.length > 0 && (
            <div className="mt-5">
              <div className="eyebrow mb-2.5">Tus imágenes</div>
              <ul className="flex flex-wrap gap-3">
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
                        className={`block overflow-hidden rounded-xs ring-2 transition-all ${
                          isMain
                            ? 'ring-accent'
                            : isSecondary
                              ? 'ring-caution'
                              : 'ring-rule hover:ring-ink-3'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={image.url} alt={image.filename} className="size-20 object-cover" />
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
              {preset.layout.secondary && (
                <p className="mt-2.5 text-[11px] text-ink-3">
                  Este diseño usa dos imágenes. Haz doble clic en otra para ponerla como
                  «antes» o alternativa.
                </p>
              )}
            </div>
          )}

          {products.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-[12px] text-ink-3 hover:text-ink-2">
                O usar una foto del catálogo de Dropi
              </summary>
              <ul className="mt-3 flex flex-wrap gap-3">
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
                        <img src={product.imageUrl!} alt="" className="size-16 object-cover" />
                      </button>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </Section>

        {/* Paso 2 — diseño */}
        <Section
          title="2 · El diseño"
          note="Composiciones probadas en dropshipping. Cada una dice para qué sirve y cuándo no usarla."
          index={1}
        >
          <div className="space-y-7">
            {byCategory.map(([category, list]) => (
              <div key={category}>
                <div className="eyebrow mb-3">{CATEGORY_LABEL[category]}</div>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((item) => {
                    const active = item.key === presetKey
                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => setPresetKey(item.key)}
                          aria-pressed={active}
                          className={`w-full rounded-sm border p-3 text-left transition-all ${
                            active
                              ? 'border-ink bg-sunken'
                              : 'border-rule hover:border-ink-3 hover:bg-sunken/50'
                          }`}
                        >
                          <div style={{ containerType: 'inline-size' }}>
                            <PresetPreview
                              preset={item}
                              imageUrl={selected?.url}
                              secondaryUrl={secondary?.url}
                              texts={{ hook: 'Titular', support: 'Apoyo', price: '$599', badge: 'Sello' }}
                              paletteKey={paletteKey}
                            />
                          </div>
                          <div className="mt-2.5 flex items-center gap-2">
                            <span className="text-[13px] font-medium text-ink">{item.label}</span>
                            {active && <Icon name="Check" className="size-3.5 text-ink" />}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-ink-2">
                            {item.description}
                          </p>
                          <p className="mt-1.5 text-[11px] leading-snug text-caution">
                            {item.avoidWhen}
                          </p>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        {/* Paso 3 — textos y fondo */}
        <Section title="3 · Textos y fondo" index={2}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="st-product"
              label="Qué es el producto"
              help="Ayuda al modelo a entender qué está viendo. Si viene del catálogo se llena solo."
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
              <Field
                key={field.slot}
                id={`st-${field.slot}`}
                label={field.required ? field.label : `${field.label}`}
              >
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
            <ul className="flex flex-wrap gap-2.5">
              {PALETTES.map((palette) => (
                <li key={palette.key}>
                  <button
                    type="button"
                    onClick={() => setPaletteKey(palette.key)}
                    aria-pressed={palette.key === paletteKey}
                    title={palette.label}
                    className={`size-9 rounded-sm ring-2 transition-all ${
                      palette.key === paletteKey ? 'ring-ink' : 'ring-rule hover:ring-ink-3'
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
            Es una maqueta del encuadre, no el resultado: el modelo reinterpreta la escena
            entera. Lo que sí es fiel es dónde queda el producto, dónde el texto y qué se
            sale al recortar.
          </p>

          <div className="mt-5 border-t border-rule-soft pt-4">
            <div className="eyebrow mb-2.5">Cómo se verá recortado</div>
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
                  </option>
                ))}
              </select>
            </Field>

            {mockMode && (
              <Note tone="caution">
                Modo simulado: se producen imágenes de marcador sin costo. Cambia{' '}
                <code className="font-mono">AI_PROVIDER_MODE=live</code> en{' '}
                <code className="font-mono">.env</code> para generar de verdad.
              </Note>
            )}

            {seesCosts && capCents > 0 && (
              <p className="figure text-[11px] text-ink-3">
                Hoy {money(spentTodayCents, 'USD')} de {money(capCents, 'USD')}
              </p>
            )}

            {missingRequired.length > 0 && (
              <Note tone="caution">
                Este diseño necesita: {missingRequired.join(', ')}.
              </Note>
            )}

            {!selected && <Note tone="caution">Sube o elige una imagen para empezar.</Note>}

            {capReached && (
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
              disabled={!canGenerate || pending || capReached}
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
              {pending ? 'Encolando…' : 'Generar los tres formatos'}
            </Button>

            <p className="text-[11px] leading-relaxed text-ink-3">
              Se genera una imagen maestra y de ahí salen los tres formatos. Aparecerán en la
              galería en cuanto terminen.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  )
}
