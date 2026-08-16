'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { requirePermission } from '@/lib/session'
import { metricByKey } from '@/modules/research/domain/catalog'
import { addCandidates, recordObservation } from '@/modules/research/module'

/**
 * Las acciones del radar.
 *
 * Existen porque antes no existían: la pantalla prometía «carga candidatos a
 * mano» y no había ni una línea de código que lo permitiera. El único camino
 * para que entrara un producto era el escaneo del catálogo de Dropi.
 */

export interface RadarState {
  ok?: string
  error?: string
}

const STATUSES = ['WATCHING', 'TESTING', 'WINNER', 'DISCARDED'] as const
type Status = (typeof STATUSES)[number]

/**
 * Añade productos al radar.
 *
 * El campo es un textarea y no un input: la forma real de arrancar es pegar de
 * golpe los productos que traes anotados. Una línea por producto.
 */
export async function addToRadar(_prev: RadarState, formData: FormData): Promise<RadarState> {
  const session = await requirePermission('research.manage')

  const names = String(formData.get('names') ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  if (names.length === 0) return { error: 'Escribe al menos un producto.' }
  if (names.length > 200) return { error: 'Máximo 200 productos de una vez.' }

  const category = String(formData.get('category') ?? '').trim() || null
  const { created, existing } = await addCandidates(session.org.id, names, { category })

  if (created === 0 && existing > 0) {
    return { ok: `Ya estaban en el radar (${existing}). No se duplicó ninguno.` }
  }

  revalidatePath('/research')
  return {
    ok:
      existing > 0
        ? `${created} al radar. ${existing} ya estaban y no se duplicaron.`
        : `${created} ${created === 1 ? 'producto añadido' : 'productos añadidos'} al radar.`,
  }
}

/**
 * Carga una observación hecha por una persona.
 *
 * Valida el rango contra la definición de la métrica: `ad_age_days = 90000` no
 * es un dato, es un dedo resbalado, y entraría al score como evidencia máxima.
 */
export async function addObservation(_prev: RadarState, formData: FormData): Promise<RadarState> {
  const session = await requirePermission('research.manage')

  const researchProductId = String(formData.get('researchProductId') ?? '')
  const metricKey = String(formData.get('metric') ?? '')
  const sourceKey = String(formData.get('sourceKey') ?? 'manual')
  const note = String(formData.get('note') ?? '')

  const metric = metricByKey(metricKey)
  if (!metric) return { error: 'Esa métrica no existe.' }

  const value = Number(String(formData.get('value') ?? '').replace(',', '.'))
  if (!Number.isFinite(value)) return { error: 'El valor tiene que ser un número.' }
  if (value < metric.min || value > metric.max) {
    return { error: `«${metric.short}» va de ${metric.min} a ${metric.max}.` }
  }

  const source = await db.researchSourceConfig.findUnique({
    where: { orgId_key: { orgId: session.org.id, key: sourceKey } },
    select: { enabled: true, label: true },
  })
  if (!source) return { error: 'Esa fuente no existe.' }

  const score = await recordObservation(session.org.id, {
    researchProductId,
    metric: metricKey,
    value,
    sourceKey,
    note,
  })

  revalidatePath(`/research/${researchProductId}`)
  revalidatePath('/research')

  // Si la fuente está apagada la señal se guarda igual pero no cuenta: decirlo
  // ahora evita que alguien cargue diez datos y no entienda por qué el score
  // sigue en cero.
  return {
    ok: source.enabled
      ? `Guardado. El score quedó en ${score}.`
      : `Guardado, pero «${source.label}» está apagada, así que no cuenta para el score. El score sigue en ${score}.`,
  }
}

export async function setCandidateStatus(id: string, status: string): Promise<void> {
  const session = await requirePermission('research.manage')
  if (!STATUSES.includes(status as Status)) return

  await db.researchProduct.updateMany({
    where: { id, orgId: session.org.id },
    data: { status: status as Status },
  })

  revalidatePath('/research')
  revalidatePath(`/research/${id}`)
}

export async function removeCandidate(id: string): Promise<void> {
  const session = await requirePermission('research.manage')
  // `deleteMany` y no `delete`: filtra por orgId en la misma consulta, así que
  // un id de otra organización no borra nada en vez de lanzar.
  await db.researchProduct.deleteMany({ where: { id, orgId: session.org.id } })
  revalidatePath('/research')
}
