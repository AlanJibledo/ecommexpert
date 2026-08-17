'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { getStorage } from '@/core/ports/local-storage'
import { requirePermission } from '@/lib/session'

/**
 * Borrar piezas de la biblioteca.
 *
 * Borra el archivo del almacenamiento además de la fila: dejar el PNG huérfano
 * en disco llena el disco de cosas que ya nadie puede ver ni referenciar.
 *
 * Los derivados de una maestra se borran con ella. Al revés no: borrar un
 * recorte no toca la maestra, porque de ella pueden colgar los otros dos.
 */

export interface AssetState {
  ok?: string
  error?: string
}

export async function deleteAssets(ids: string[]): Promise<AssetState> {
  const session = await requirePermission('creative.generate')
  if (ids.length === 0) return { error: 'No seleccionaste nada.' }

  // El filtro por orgId va en la consulta, no en una comprobación aparte: un id
  // de otra organización simplemente no aparece y no se borra nada suyo.
  const assets = await db.asset.findMany({
    where: { id: { in: ids }, orgId: session.org.id },
    select: { id: true, storageKey: true, format: true },
  })
  if (assets.length === 0) return { error: 'Esas piezas ya no existen.' }

  const derived = await db.asset.findMany({
    where: { sourceAssetId: { in: assets.map((a) => a.id) }, orgId: session.org.id },
    select: { id: true, storageKey: true },
  })

  const all = [...assets, ...derived.filter((d) => !assets.some((a) => a.id === d.id))]
  const storage = getStorage()

  // El archivo primero: si falla el borrado en base, el siguiente intento lo
  // vuelve a intentar. Al revés quedaría la fila apuntando a un archivo muerto.
  await Promise.all(
    all.map(async (asset) => {
      try {
        await storage.delete(asset.storageKey)
      } catch {
        // El archivo ya no estaba. La fila se borra igual: el objetivo es que
        // deje de aparecer en la biblioteca.
      }
    }),
  )

  const { count } = await db.asset.deleteMany({
    where: { id: { in: all.map((a) => a.id) }, orgId: session.org.id },
  })

  revalidatePath('/creative/assets')
  revalidatePath('/creative')

  const extra = all.length - assets.length
  return {
    ok:
      extra > 0
        ? `${count} piezas borradas (incluidos ${extra} recortes que colgaban de ellas).`
        : `${count} ${count === 1 ? 'pieza borrada' : 'piezas borradas'}.`,
  }
}

/** Borra una generación entera con todas sus piezas. */
export async function deleteGeneration(generationId: string): Promise<AssetState> {
  const session = await requirePermission('creative.generate')

  const generation = await db.generation.findFirst({
    where: { id: generationId, orgId: session.org.id },
    select: { id: true, assets: { select: { storageKey: true } } },
  })
  if (!generation) return { error: 'Esa generación ya no existe.' }

  const storage = getStorage()
  await Promise.all(
    generation.assets.map(async (asset) => {
      try {
        await storage.delete(asset.storageKey)
      } catch {
        /* el archivo ya no estaba */
      }
    }),
  )

  // Las piezas se borran a mano: `Asset.generation` está declarado con
  // `onDelete: SetNull`, no con cascada, así que borrar sólo la generación
  // dejaría las filas vivas apuntando a archivos que acabamos de eliminar.
  await db.asset.deleteMany({ where: { generationId: generation.id, orgId: session.org.id } })
  await db.generation.delete({ where: { id: generation.id } })

  revalidatePath('/creative/assets')
  revalidatePath('/creative')
  return { ok: 'Generación borrada con todas sus piezas.' }
}
