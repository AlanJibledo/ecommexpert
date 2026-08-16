import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { NextResponse } from 'next/server'
import { db } from '@/core/db'
import { getStorage } from '@/core/ports/local-storage'
import { requirePermission } from '@/lib/session'

/**
 * Subida de imágenes desde el equipo del usuario.
 *
 * Existe para que el Estudio Creativo no dependa de tener Dropi conectado. La
 * foto casi siempre ya está en el teléfono o la mandó el proveedor por
 * WhatsApp; obligar a importar un catálogo entero para generar un creativo es
 * una barrera sin razón.
 *
 * Tres cosas que hace y conviene no quitar:
 *
 *  · **Normaliza a PNG.** Los proveedores rechazan WebP, HEIC y algunos JPEG
 *    raros; convertir aquí evita fallos a mitad de un job ya pagado.
 *  · **Reduce a 2048 px de lado mayor.** Ningún modelo aprovecha más y una foto
 *    de 12 MP tarda el triple en subir sin mejorar el resultado.
 *  · **Deduplica por sha256.** Subir dos veces la misma foto reutiliza el
 *    archivo en vez de llenar el disco de copias.
 */

export const runtime = 'nodejs'

const MAX_BYTES = 15 * 1024 * 1024
const MAX_DIMENSION = 2048

const ACCEPTED = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
])

export async function POST(request: Request) {
  const session = await requirePermission('creative.generate')

  const form = await request.formData()
  const file = form.get('file')
  const productId = form.get('productId')

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No llegó ningún archivo.' }, { status: 400 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `La imagen pesa ${(file.size / 1_048_576).toFixed(1)} MB y el máximo son 15 MB.` },
      { status: 413 },
    )
  }
  if (file.type && !ACCEPTED.has(file.type)) {
    return NextResponse.json(
      { error: `Formato no admitido (${file.type}). Usa JPG, PNG, WebP o HEIC.` },
      { status: 415 },
    )
  }

  const original = Buffer.from(await file.arrayBuffer())

  let normalized: Buffer
  let width: number
  let height: number
  try {
    const pipeline = sharp(original, { failOn: 'none' }).rotate() // respeta la orientación EXIF
    const meta = await pipeline.metadata()
    const needsResize = Math.max(meta.width ?? 0, meta.height ?? 0) > MAX_DIMENSION

    normalized = await (needsResize
      ? pipeline.resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
      : pipeline
    )
      .png()
      .toBuffer()

    const finalMeta = await sharp(normalized).metadata()
    width = finalMeta.width ?? 0
    height = finalMeta.height ?? 0
  } catch {
    return NextResponse.json(
      { error: 'No se pudo leer la imagen. ¿Está corrupta o es otro tipo de archivo?' },
      { status: 422 },
    )
  }

  const sha256 = createHash('sha256').update(normalized).digest('hex')

  const existing = await db.upload.findUnique({
    where: { orgId_sha256: { orgId: session.org.id, sha256 } },
  })
  if (existing) {
    return NextResponse.json({ upload: serialize(existing), duplicate: true })
  }

  const storage = getStorage()
  const stored = await storage.put(
    `${session.org.id}/uploads/${sha256.slice(0, 16)}.png`,
    normalized,
    'image/png',
  )

  const upload = await db.upload.create({
    data: {
      orgId: session.org.id,
      productId: typeof productId === 'string' && productId ? productId : null,
      filename: file.name || 'imagen.png',
      mimeType: 'image/png',
      width,
      height,
      bytes: stored.bytes,
      sha256,
      storageKey: stored.key,
      uploadedBy: session.user.id,
    },
  })

  return NextResponse.json({ upload: serialize(upload), duplicate: false })
}

function serialize(upload: {
  id: string
  filename: string
  width: number
  height: number
  bytes: number
  storageKey: string
}) {
  return {
    id: upload.id,
    filename: upload.filename,
    width: upload.width,
    height: upload.height,
    bytes: upload.bytes,
    url: getStorage().url(upload.storageKey),
  }
}
