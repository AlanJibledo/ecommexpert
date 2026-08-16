import { NextResponse } from 'next/server'
import { db } from '@/core/db'
import { getSession } from '@/lib/session'
import { getStorage } from '@/core/ports/local-storage'

/**
 * Sirve los binarios generados.
 *
 * En local los archivos están en disco y este endpoint es su única puerta. La
 * autorización NO se hace comparando el prefijo de la ruta: se busca el asset
 * en la base y se comprueba que pertenezca a la organización de quien pregunta.
 * Un usuario no puede ver los creativos de otra organización adivinando URLs.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const session = await getSession()
  if (!session) return new NextResponse('No autorizado', { status: 401 })

  const { key: segments } = await params
  const storageKey = segments.map(decodeURIComponent).join('/')

  // El objeto puede ser un creativo generado o una imagen subida. En ambos
  // casos la autorización es la misma pregunta: ¿pertenece a tu organización?
  const [asset, upload] = await Promise.all([
    db.asset.findFirst({
      where: { storageKey, orgId: session.org.id },
      select: { mimeType: true, bytes: true },
    }),
    db.upload.findFirst({
      where: { storageKey, orgId: session.org.id },
      select: { mimeType: true, bytes: true },
    }),
  ])

  const object = asset ?? upload
  if (!object) return new NextResponse('No encontrado', { status: 404 })

  try {
    const data = await getStorage().get(storageKey)
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': object.mimeType,
        'Content-Length': String(object.bytes),
        // Privado: los creativos no deben quedar en cachés compartidas.
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch {
    return new NextResponse('El archivo ya no está en el almacenamiento', { status: 410 })
  }
}
