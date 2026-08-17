'use client'

import type { CreativePreset } from '@/modules/creative/domain/presets'
import { PALETTES } from '@/modules/creative/domain/presets'

/**
 * Vista previa aproximada.
 *
 * Dibuja la composición del diseño con TU foto, en el navegador y sin llamar al
 * modelo. No es el resultado —el modelo va a reinterpretar la escena entera—,
 * pero sí es fiel en lo que importa para decidir antes de pagar: qué proporción
 * tiene el lienzo, dónde va a quedar el producto, dónde el texto, y qué se va a
 * salir del encuadre al recortar a cada formato.
 *
 * Se etiqueta como «aproximada» en la interfaz a propósito. Enseñar una maqueta
 * y dejar creer que así saldrá es peor que no enseñar nada.
 */

export interface PreviewTexts {
  hook?: string
  support?: string
  price?: string
  badge?: string
}

const TONE_CLASS = {
  ink: 'text-[#14161a]',
  invert: 'text-white',
  accent: 'text-[#c2410c]',
} as const

export function PresetPreview({
  preset,
  imageUrl,
  secondaryUrl,
  texts,
  paletteKey,
  aspect = 2 / 3,
}: {
  preset: CreativePreset
  imageUrl?: string
  secondaryUrl?: string
  texts: PreviewTexts
  paletteKey: string
  /** Ancho/alto. 2/3 es la maestra; los recortes se muestran aparte. */
  aspect?: number
}) {
  const { layout } = preset
  const palette = PALETTES.find((p) => p.key === paletteKey)

  // La paleta elegida gana sobre el fondo del diseño, salvo que el diseño use
  // una imagen a sangre (cover a pantalla completa), donde el fondo no se ve.
  const fullBleed = layout.product.width >= 99 && layout.product.height >= 99
  const background = fullBleed ? layout.background : (palette?.css ?? layout.background)

  return (
    <div
      className="relative w-full overflow-hidden rounded-sm ring-1 ring-rule"
      style={{ aspectRatio: aspect, background }}
    >
      {/* Imagen secundaria (antes / alternativa) */}
      {layout.secondary && (
        <Slot rect={layout.secondary} fit={layout.fit} url={secondaryUrl} label="antes" />
      )}

      {/* Imagen principal */}
      <Slot rect={layout.product} fit={layout.fit} url={imageUrl} label="tu foto" />

      {/* Divisoria de las composiciones partidas */}
      {layout.divider && (
        <div
          className="absolute top-0 h-full w-px bg-white/70 mix-blend-overlay"
          style={{ left: `${layout.divider.x}%` }}
          aria-hidden
        />
      )}

      {/* Bloques de texto */}
      {layout.text.map((block) => {
        const value = texts[block.slot]
        if (!value) return null
        return (
          <div
            key={block.slot}
            className={`absolute leading-tight ${TONE_CLASS[block.tone]}`}
            style={{
              left: `${block.x}%`,
              top: `${block.y}%`,
              width: `${block.width}%`,
              textAlign: block.align,
              fontSize: `${block.size}cqw`,
              fontWeight: block.weight,
              textShadow: block.tone === 'invert' ? '0 1px 12px rgba(0,0,0,.45)' : undefined,
            }}
          >
            {value}
          </div>
        )
      })}
    </div>
  )
}

function Slot({
  rect,
  fit,
  url,
  label,
}: {
  rect: { x: number; y: number; width: number; height: number }
  fit: 'cover' | 'contain'
  url?: string
  label: string
}) {
  return (
    <div
      className="absolute overflow-hidden"
      style={{
        left: `${rect.x}%`,
        top: `${rect.y}%`,
        width: `${rect.width}%`,
        height: `${rect.height}%`,
      }}
    >
      {url ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={url}
          alt=""
          className="size-full"
          style={{ objectFit: fit }}
        />
      ) : (
        <div className="grid size-full place-items-center rounded-xs border border-dashed border-black/20 bg-black/[.03]">
          <span className="text-[10px] uppercase tracking-wider text-black/35">{label}</span>
        </div>
      )}
    </div>
  )
}

/**
 * Los tres recortes de Meta, en miniatura.
 *
 * Es la parte que de verdad evita sorpresas: muestra qué se sale del encuadre
 * en 1:1 y en 9:16 cuando el texto quedó muy arriba o muy abajo.
 */
export function CropStrip({
  preset,
  imageUrl,
  secondaryUrl,
  texts,
  paletteKey,
}: {
  preset: CreativePreset
  imageUrl?: string
  secondaryUrl?: string
  texts: PreviewTexts
  paletteKey: string
}) {
  const crops = [
    { label: '1:1 feed', aspect: 1 },
    { label: '4:5 feed', aspect: 4 / 5 },
    { label: '9:16 reels', aspect: 9 / 16 },
  ]

  return (
    <div className="flex items-start gap-4">
      {crops.map((crop) => (
        <figure key={crop.label} className="w-[86px]" style={{ containerType: 'inline-size' }}>
          <PresetPreview
            preset={preset}
            imageUrl={imageUrl}
            secondaryUrl={secondaryUrl}
            texts={texts}
            paletteKey={paletteKey}
            aspect={crop.aspect}
          />
          <figcaption className="eyebrow mt-1.5">{crop.label}</figcaption>
        </figure>
      ))}
    </div>
  )
}

/**
 * La foto tal cual, y cómo la van a cortar los tres formatos.
 *
 * Reemplaza a `PresetPreview` cuando el encargo es una instrucción libre: sin
 * un diseño cerrado no hay geometría que anticipar, así que fingir una maqueta
 * sería inventar. Lo único honesto que se puede enseñar es la imagen de partida
 * y qué parte sobrevive a cada recorte — que es justo lo que hace falta saber
 * para decidir si el producto está bien centrado antes de gastar.
 */
export function BasePreview({
  imageUrl,
  aspect = 2 / 3,
  fit = 'contain',
}: {
  imageUrl?: string
  aspect?: number
  /** `contain` para ver la foto entera; `cover` para ver qué se sale al recortar. */
  fit?: 'contain' | 'cover'
}) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-sm bg-sunken ring-1 ring-rule"
      style={{ aspectRatio: aspect }}
    >
      {imageUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={imageUrl}
          alt=""
          className={`size-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`}
        />
      ) : (
        <div className="grid size-full place-items-center text-[11px] text-ink-3">
          Sube una imagen
        </div>
      )}
    </div>
  )
}

export function BaseCropStrip({ imageUrl }: { imageUrl?: string }) {
  const crops = [
    { label: '1:1 feed', aspect: 1 },
    { label: '4:5 feed', aspect: 4 / 5 },
    { label: '9:16 reels', aspect: 9 / 16 },
  ]

  return (
    <div className="flex items-start gap-4">
      {crops.map((crop) => (
        <figure key={crop.label} className="w-[86px]">
          {/* `cover` aquí a propósito: la gracia de la tira es ver qué se pierde. */}
          <BasePreview imageUrl={imageUrl} aspect={crop.aspect} fit="cover" />
          <figcaption className="eyebrow mt-1.5">{crop.label}</figcaption>
        </figure>
      ))}
    </div>
  )
}
