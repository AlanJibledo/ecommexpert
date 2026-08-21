'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { getStorage } from '@/core/ports/local-storage'
import { requirePermission } from '@/lib/session'
import type { ProductStudy } from '@/modules/research/domain/study'
import { normalizeName } from '@/modules/research/domain/scoring'
import { StudyError, studyProduct } from '@/modules/research/study-client'
import { addCandidates, ensureResearchConfig } from '@/modules/research/module'

/**
 * Estudiar un producto y dejarlo en el radar.
 *
 * El estudio NO es un callejón sin salida: al terminar, el producto queda como
 * candidato con su análisis pegado. Un informe que se lee y se cierra obliga a
 * volver a pedirlo cada vez; pegado al candidato, es lo que explica por qué ese
 * producto está en tu lista tres semanas después.
 */

export interface StudyState {
  study?: ProductStudy
  productId?: string
  error?: string
  fix?: string
}

export async function runStudy(_prev: StudyState, formData: FormData): Promise<StudyState> {
  const session = await requirePermission('research.manage')

  const nombre = String(formData.get('nombre') ?? '').trim()
  if (!nombre) return { error: 'Escribe al menos el nombre del producto.' }

  const descripcion = String(formData.get('descripcion') ?? '').trim() || undefined
  const uploadId = String(formData.get('uploadId') ?? '').trim()

  let photo: { data: Buffer; mimeType: string } | undefined
  if (uploadId) {
    const upload = await db.upload.findFirst({
      where: { id: uploadId, orgId: session.org.id },
      select: { storageKey: true, mimeType: true },
    })
    if (upload) {
      photo = { data: await getStorage().get(upload.storageKey), mimeType: upload.mimeType }
    }
  }

  // Si el producto ya está en tu catálogo, su costo ancla el rango de precio en
  // algo real en vez de en una estimación del modelo.
  const enCatalogo = await db.product.findFirst({
    where: { orgId: session.org.id, name: { contains: nombre, mode: 'insensitive' } },
    select: { costCents: true },
  })

  let study: ProductStudy
  try {
    study = await studyProduct(
      session.org.id,
      {
        nombre,
        descripcion,
        costoCents: enCatalogo?.costCents ?? undefined,
        pais: 'México',
        tieneFoto: Boolean(photo),
      },
      photo,
    )
  } catch (error) {
    if (error instanceof StudyError) return { error: error.message, fix: error.fix }
    return { error: `No se pudo completar el estudio: ${(error as Error).message}` }
  }

  // El estudio ya está pagado y tardó lo que tardó: si guardarlo falla, se
  // muestra igual. Perder el análisis por un problema de escritura sería cobrar
  // dos veces por la misma respuesta.
  try {
    await ensureResearchConfig(session.org.id)
    await addCandidates(session.org.id, [nombre])

    const candidate = await db.researchProduct.update({
      where: {
        orgId_normalizedName: { orgId: session.org.id, normalizedName: normalizeName(nombre) },
      },
      data: { study: study as never, studiedAt: new Date() },
      select: { id: true },
    })

    revalidatePath('/research')
    return { study, productId: candidate.id }
  } catch (error) {
    return {
      study,
      error: 'El estudio salió bien pero no se pudo guardar en el radar.',
      fix: `Cópialo si lo necesitas. Detalle: ${(error as Error).message.slice(0, 200)}`,
    }
  }
}
