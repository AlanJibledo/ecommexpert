'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Button, Note, Tag, stagger } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { animateAsset, deleteAssets, type AssetState } from './actions'

/**
 * Rejilla de la biblioteca.
 *
 * Tres cosas que antes no se podían hacer y ahora sí: **ver** la pieza en
 * grande, **descargarla** sola y **borrarla**.
 *
 * Antes, la imagen entera era un enlace con `download`: pulsarla no la abría,
 * se la bajaba. No había forma de mirar un creativo sin acabar con un archivo en
 * la carpeta de descargas, ni de deshacerse de los que no servían. Ahora el clic
 * abre el visor y la descarga es un botón aparte, que es el reparto que espera
 * cualquiera.
 */

export interface GalleryAsset {
  id: string
  url: string
  format: string
  width: number
  height: number
  productName: string | null
  angle: string | null
  /** Modelo que la produjo de verdad. `mock-*` significa que no la hizo ningún modelo. */
  model: string | null
  /** IMAGE o VIDEO. Sólo una imagen se puede animar. */
  kind: string
  createdAt: string
}

const formatLabel = (format: string) =>
  format.replace('VIDEO_', '').replace(/_/g, ':').toLowerCase()

export function Gallery({ assets, canDelete }: { assets: GalleryAsset[]; canDelete: boolean }) {
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [viewing, setViewing] = useState<GalleryAsset | null>(null)
  const [state, setState] = useState<AssetState | null>(null)
  const [pending, start] = useTransition()

  const toggle = (id: string) =>
    setSelection((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <>
      {canDelete && selection.size > 0 && (
        // Barra de acción sólo cuando hay algo seleccionado: una barra siempre
        // presente y siempre gris ocupa sitio sin decir nada.
        <div className="animate-rise sticky top-4 z-10 mb-5 flex flex-wrap items-center gap-4 rounded-sm border border-rule bg-raised px-4 py-2.5 shadow-[0_2px_10px_rgba(20,20,20,0.06)]">
          <span className="text-[13px] text-ink">
            {selection.size} {selection.size === 1 ? 'seleccionada' : 'seleccionadas'}
          </span>
          <Button type="button" variant="quiet" onClick={() => setSelection(new Set())}>
            Quitar selección
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              onClick={() => {
                for (const asset of assets.filter((a) => selection.has(a.id))) {
                  downloadAsset(asset)
                }
              }}
            >
              <Icon name="DownloadSimple" className="size-3.5" />
              Descargar
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await deleteAssets([...selection])
                  setState(result)
                  if (result.ok) setSelection(new Set())
                })
              }
            >
              <Icon name="Trash" className="size-3.5" />
              {pending ? 'Borrando…' : 'Borrar'}
            </Button>
          </div>
        </div>
      )}

      <div role="status" aria-live="polite" className="mb-4 empty:hidden">
        {state?.error && <Note tone="negative">{state.error}</Note>}
        {state?.ok && <Note tone="positive">{state.ok}</Note>}
      </div>

      <ul className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {assets.map((asset, i) => {
          const picked = selection.has(asset.id)
          const simulated = asset.model?.startsWith('mock') ?? false

          return (
            <li key={asset.id} className="animate-rise group" style={stagger(Math.min(i, 12))}>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setViewing(asset)}
                  className={`block w-full overflow-hidden rounded-xs ring-1 transition-[transform,box-shadow] duration-[220ms] ease-[var(--ease-out-soft)] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(20,20,20,0.10)] ${
                    picked ? 'ring-2 ring-ink' : 'ring-rule'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.url}
                    alt={`${asset.productName ?? 'Creativo'} en formato ${formatLabel(asset.format)}. Clic para verla en grande.`}
                    className="aspect-[4/5] w-full bg-sunken object-cover"
                  />
                </button>

                {canDelete && (
                  <label
                    className="absolute left-2 top-2 flex cursor-pointer items-center justify-center rounded-xs bg-paper/90 p-1 opacity-0 shadow-sm transition-opacity duration-[130ms] group-hover:opacity-100 focus-within:opacity-100 has-checked:opacity-100"
                    title="Seleccionar"
                  >
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() => toggle(asset.id)}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    <span className="sr-only">
                      Seleccionar {asset.productName ?? 'creativo'} {formatLabel(asset.format)}
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => downloadAsset(asset)}
                  title="Descargar"
                  aria-label={`Descargar ${asset.productName ?? 'creativo'} ${formatLabel(asset.format)}`}
                  className="absolute right-2 top-2 grid size-8 place-items-center rounded-xs bg-paper/90 text-ink-2 opacity-0 shadow-sm transition-[opacity,color] duration-[130ms] hover:text-ink group-hover:opacity-100 focus:opacity-100"
                >
                  <Icon name="DownloadSimple" className="size-4" />
                </button>
              </div>

              <div className="mt-2">
                <div className="truncate text-[12px] text-ink">
                  {asset.productName ?? 'Sin producto'}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Tag tone={simulated ? 'caution' : 'neutral'}>{formatLabel(asset.format)}</Tag>
                  <span className="figure text-[11px] text-ink-3">
                    {asset.width}×{asset.height}
                  </span>
                </div>
                {/* Se dice en la pieza, no sólo en la pantalla de generación: una
                    simulación guardada meses atrás no debe confundirse con una
                    imagen real cuando la encuentres aquí. */}
                {simulated && (
                  <p className="mt-1 text-[11px] leading-snug text-caution">
                    Simulada: no la hizo ningún modelo
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {viewing && (
        <Lightbox asset={viewing} onClose={() => setViewing(null)} canDelete={canDelete} />
      )}
    </>
  )
}

/**
 * Descarga una pieza sin abrir pestaña.
 *
 * Se hace con un `<a download>` temporal en vez de `window.open`: abrir una
 * pestaña por imagen para descargar tres formatos es lo que hacía que esto
 * pareciera una descarga automática indeseada.
 */
function downloadAsset(asset: GalleryAsset) {
  const link = document.createElement('a')
  link.href = asset.url
  link.download = `${(asset.productName ?? 'creativo').replace(/[^\w-]+/g, '-').toLowerCase()}-${asset.format.toLowerCase()}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/**
 * Visor.
 *
 * `<dialog>` nativo con `showModal()`: trae de fábrica el foco atrapado, el
 * cierre con Escape y el `aria-modal`. Reimplementar eso a mano es cómo se
 * fabrican trampas de teclado.
 */
function Lightbox({
  asset,
  onClose,
  canDelete,
}: {
  asset: GalleryAsset
  onClose: () => void
  canDelete: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // Clic en el fondo cierra. El contenido para la propagación.
        if (e.target === ref.current) ref.current?.close()
      }}
      className="m-auto max-h-[92vh] max-w-[92vw] rounded-md border border-rule bg-raised p-0 backdrop:bg-ink/45"
      aria-label={`${asset.productName ?? 'Creativo'} en formato ${formatLabel(asset.format)}`}
    >
      <div className="flex max-h-[92vh] flex-col">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule px-5 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-[14px] font-medium text-ink">
              {asset.productName ?? 'Sin producto'}
            </h2>
            <p className="mt-0.5 text-[12px] text-ink-3">
              {formatLabel(asset.format)} · {asset.width}×{asset.height} ·{' '}
              {asset.model ?? 'sin modelo'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canDelete && asset.kind === 'IMAGE' && <AnimateButton assetId={asset.id} />}
            <Button type="button" onClick={() => downloadAsset(asset)}>
              <Icon name="DownloadSimple" className="size-3.5" />
              Descargar
            </Button>
            {canDelete && (
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deleteAssets([asset.id])
                    ref.current?.close()
                  })
                }
              >
                <Icon name="Trash" className="size-3.5" />
                {pending ? 'Borrando…' : 'Borrar'}
              </Button>
            )}
            <Button type="button" variant="quiet" onClick={() => ref.current?.close()}>
              Cerrar
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-sunken p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={asset.url}
            alt={asset.angle ?? `${asset.productName ?? 'Creativo'} ${formatLabel(asset.format)}`}
            className="mx-auto max-h-[70vh] w-auto rounded-xs object-contain"
          />
        </div>

        {asset.angle && (
          <p className="border-t border-rule px-5 py-3 text-[12px] leading-relaxed text-ink-2">
            {asset.angle}
          </p>
        )}
      </div>
    </dialog>
  )
}

/**
 * Convierte un creativo aprobado en video.
 *
 * Vive en el visor y no en la rejilla a propósito: animar cuesta dinero y tarda
 * minutos, así que se pide después de haber mirado la pieza en grande y
 * decidido que esa es la buena, no de pasada sobre una miniatura.
 */
function AnimateButton({ assetId }: { assetId: string }) {
  const [pending, start] = useTransition()
  const [state, setState] = useState<AssetState | null>(null)

  if (state?.ok) return <span className="text-[12px] text-positive">{state.ok}</span>

  return (
    <div className="flex items-center gap-2">
      {state?.error && <span className="text-[12px] text-negative">{state.error}</span>}
      <Button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setState(await animateAsset(assetId)))}
      >
        <Icon name="FilmSlate" className="size-3.5" />
        {pending ? 'Encolando…' : 'Animar'}
      </Button>
    </div>
  )
}
