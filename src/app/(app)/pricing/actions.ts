'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { requirePermission } from '@/lib/session'
import { computeQuote, type QuoteInput } from '@/modules/pricing/domain/quote'

/**
 * Guardar, cargar y eliminar cotizaciones.
 *
 * El cotizador original guardaba en `localStorage`: la cotización vivía en un
 * navegador, se perdía al cambiar de equipo y nadie más del equipo la veía.
 * Aquí vive con la organización, así que operaciones puede cotizar y el dueño
 * puede revisar el mismo número.
 */

export interface QuoteState {
  ok?: boolean
  message?: string
}

export async function saveQuote(name: string, input: QuoteInput): Promise<QuoteState> {
  const session = await requirePermission('pricing.view')

  const clean = name.trim()
  if (!clean) return { ok: false, message: 'Ponle un nombre al producto antes de guardar.' }

  // Se guarda también el resultado del momento: permite ver cómo cambió el
  // precio recomendado con el tiempo sin tener que recalcular con supuestos
  // que ya no son los de entonces.
  const snapshot = computeQuote(input)

  await db.quote.upsert({
    where: { orgId_name: { orgId: session.org.id, name: clean } },
    create: {
      orgId: session.org.id,
      name: clean,
      input: input as never,
      snapshot: snapshot as never,
      createdBy: session.user.id,
    },
    update: { input: input as never, snapshot: snapshot as never },
  })

  revalidatePath('/pricing')
  return { ok: true, message: `«${clean}» guardado.` }
}

export async function deleteQuote(name: string): Promise<QuoteState> {
  const session = await requirePermission('pricing.view')
  await db.quote.deleteMany({ where: { orgId: session.org.id, name } })
  revalidatePath('/pricing')
  return { ok: true, message: `«${name}» eliminado.` }
}
