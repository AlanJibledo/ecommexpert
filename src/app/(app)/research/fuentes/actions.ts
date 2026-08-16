'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { enqueue } from '@/core/jobs/queue'
import { requirePermission } from '@/lib/session'

/**
 * Configuración de fuentes y factores del radar.
 *
 * Cada cambio encola un recálculo: mover un peso sin recalcular dejaría la
 * pantalla mostrando scores viejos con pesos nuevos, que es peor que no dejar
 * moverlos.
 */

async function scheduleRescore(orgId: string) {
  await enqueue({
    type: 'research.rescore',
    orgId,
    payload: { orgId },
    dedupeKey: `research.rescore:${orgId}`,
  })
  revalidatePath('/research')
  revalidatePath('/research/fuentes')
}

export async function toggleSource(key: string, enabled: boolean): Promise<void> {
  const session = await requirePermission('research.manage')
  await db.researchSourceConfig.update({
    where: { orgId_key: { orgId: session.org.id, key } },
    data: { enabled },
  })
  await scheduleRescore(session.org.id)
}

export async function setSourceTrust(key: string, trust: number): Promise<void> {
  const session = await requirePermission('research.manage')
  await db.researchSourceConfig.update({
    where: { orgId_key: { orgId: session.org.id, key } },
    data: { trust: Math.min(1, Math.max(0, trust)) },
  })
  await scheduleRescore(session.org.id)
}

export async function toggleFactor(key: string, enabled: boolean): Promise<void> {
  const session = await requirePermission('research.manage')
  await db.researchFactorConfig.update({
    where: { orgId_key: { orgId: session.org.id, key } },
    data: { enabled },
  })
  await scheduleRescore(session.org.id)
}

export async function setFactorWeight(key: string, weight: number): Promise<void> {
  const session = await requirePermission('research.manage')
  await db.researchFactorConfig.update({
    where: { orgId_key: { orgId: session.org.id, key } },
    data: { weight: Math.min(1, Math.max(0, weight)) },
  })
  await scheduleRescore(session.org.id)
}

export interface CustomState {
  error?: string
  ok?: string
}

/** Alta de una fuente propia: un feed, un sitio, lo que el cliente vigile. */
export async function addSource(_prev: CustomState, formData: FormData): Promise<CustomState> {
  const session = await requirePermission('research.manage')

  const label = String(formData.get('label') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  if (!label) return { error: 'Ponle nombre a la fuente.' }

  const key = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40)

  if (!key) return { error: 'Ese nombre no produce un identificador válido.' }

  const existing = await db.researchSourceConfig.findUnique({
    where: { orgId_key: { orgId: session.org.id, key } },
  })
  if (existing) return { error: `Ya existe una fuente con la clave "${key}".` }

  await db.researchSourceConfig.create({
    data: {
      orgId: session.org.id,
      key,
      label,
      description: description || 'Fuente añadida por el equipo.',
      kind: 'MANUAL',
      enabled: true,
      trust: 0.8,
      builtIn: false,
    },
  })

  revalidatePath('/research/fuentes')
  return { ok: `Fuente "${label}" creada. Sus señales se cargan a mano desde el radar.` }
}

/** Alta de un factor propio del score. */
export async function addFactor(_prev: CustomState, formData: FormData): Promise<CustomState> {
  const session = await requirePermission('research.manage')

  const label = String(formData.get('label') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const weight = Number(formData.get('weight') ?? 0.1)
  const sourceKey = String(formData.get('sourceKey') ?? '').trim() || null

  if (!label) return { error: 'Ponle nombre al factor.' }
  if (!Number.isFinite(weight) || weight <= 0) return { error: 'El peso debe ser mayor que cero.' }

  const key = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40)

  if (!key) return { error: 'Ese nombre no produce un identificador válido.' }

  const existing = await db.researchFactorConfig.findUnique({
    where: { orgId_key: { orgId: session.org.id, key } },
  })
  if (existing) return { error: `Ya existe un factor con la clave "${key}".` }

  await db.researchFactorConfig.create({
    data: {
      orgId: session.org.id,
      key,
      label,
      description: description || 'Factor añadido por el equipo.',
      weight,
      enabled: true,
      sourceKey,
      builtIn: false,
    },
  })

  await scheduleRescore(session.org.id)
  return {
    ok: `Factor "${label}" creado. Se interpreta como índice de 0 a 100 y ya cuenta en el score.`,
  }
}

export async function removeCustom(kind: 'source' | 'factor', key: string): Promise<void> {
  const session = await requirePermission('research.manage')
  if (kind === 'source') {
    await db.researchSourceConfig.deleteMany({
      where: { orgId: session.org.id, key, builtIn: false },
    })
  } else {
    await db.researchFactorConfig.deleteMany({
      where: { orgId: session.org.id, key, builtIn: false },
    })
  }
  await scheduleRescore(session.org.id)
}
