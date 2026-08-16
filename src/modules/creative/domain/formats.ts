import sharp from 'sharp'
import type { AssetFormat } from '@/generated/prisma/enums'

/**
 * Derivación de formatos a partir de una imagen maestra.
 *
 * La idea, heredada de raptor y validada en producción: se genera UNA sola
 * imagen maestra en 2:3 y de ahí salen los tres formatos de Meta. Así los tres
 * anuncios son la misma pieza —mismo producto, mismo fondo, mismo texto— en vez
 * de tres generaciones sueltas que no se parecen entre sí.
 *
 * 1:1 y 4:5 son recortes: no cuestan una llamada extra a la IA.
 * 9:16 necesita inventar contenido arriba y abajo (outpainting). Si el proveedor
 * soporta máscara, se le pide que lo rellene; si no, se cae a un fondo
 * desenfocado de la propia imagen, que es feo pero nunca falla ni cuesta.
 */

export const MASTER_SIZE = { width: 1024, height: 1536 } as const

export const META_FORMATS: Record<
  Exclude<AssetFormat, 'MASTER' | 'VIDEO_9_16' | 'VIDEO_1_1'>,
  { width: number; height: number; label: string }
> = {
  SQUARE_1_1: { width: 1080, height: 1080, label: 'Cuadrado 1:1 · feed' },
  PORTRAIT_4_5: { width: 1080, height: 1350, label: 'Vertical 4:5 · feed' },
  STORY_9_16: { width: 1080, height: 1920, label: 'Historia 9:16 · reels y stories' },
}

/** Recorte centrado al formato pedido, sin deformar. */
export async function cropTo(master: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(master).resize(width, height, { fit: 'cover', position: 'attention' }).png().toBuffer()
}

/**
 * Lienzo 9:16 con la maestra centrada y el resto transparente, más la máscara
 * de las zonas a rellenar. Es lo que se manda al proveedor para el outpainting.
 *
 * Convención de máscara de OpenAI: transparente = "rellena aquí".
 */
export async function prepareOutpaint(
  master: Buffer,
  width: number,
  height: number,
): Promise<{ canvas: Buffer; mask: Buffer }> {
  const meta = await sharp(master).metadata()
  const scale = width / (meta.width ?? MASTER_SIZE.width)
  const scaledHeight = Math.round((meta.height ?? MASTER_SIZE.height) * scale)
  const top = Math.round((height - scaledHeight) / 2)

  const scaled = await sharp(master).resize(width, scaledHeight).png().toBuffer()

  const canvas = await sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: scaled, top: Math.max(0, top), left: 0 }])
    .png()
    .toBuffer()

  // Máscara: opaca donde está la imagen (no tocar), transparente arriba y abajo.
  const opaque = await sharp({
    create: { width, height: scaledHeight, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
  })
    .png()
    .toBuffer()

  const mask = await sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: opaque, top: Math.max(0, top), left: 0 }])
    .png()
    .toBuffer()

  return { canvas, mask }
}

/**
 * Alternativa sin IA: extiende a 9:16 con una copia desenfocada y ampliada de la
 * propia imagen como fondo. No es bonito, pero es gratis, instantáneo y jamás
 * inventa un producto distinto.
 */
export async function extendWithBlur(
  master: Buffer,
  width: number,
  height: number,
): Promise<Buffer> {
  const background = await sharp(master)
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .blur(40)
    .modulate({ brightness: 0.8 })
    .png()
    .toBuffer()

  const meta = await sharp(master).metadata()
  const scale = width / (meta.width ?? MASTER_SIZE.width)
  const scaledHeight = Math.round((meta.height ?? MASTER_SIZE.height) * scale)
  const foreground = await sharp(master).resize(width, scaledHeight).png().toBuffer()

  return sharp(background)
    .composite([{ input: foreground, top: Math.max(0, Math.round((height - scaledHeight) / 2)), left: 0 }])
    .png()
    .toBuffer()
}
