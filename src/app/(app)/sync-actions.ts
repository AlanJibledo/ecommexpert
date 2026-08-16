'use server'

import { revalidatePath } from 'next/cache'
import { enqueue } from '@/core/jobs/queue'
import { readCredential } from '@/core/credentials/service'
import { requirePermission } from '@/lib/session'
import { registry } from '@/modules'

/**
 * Disparar a mano un trabajo programado ("Sincronizar ahora").
 *
 * El tipo de job llega del cliente, así que NO se confía en él: sólo se aceptan
 * los de esta lista, cada uno con el permiso que exige. Ejecutar un job
 * arbitrario porque el navegador lo pidió sería un agujero, no una comodidad.
 */
const ALLOWED: Record<string, { permission: string; needsCredential?: string; label: string }> = {
  'dropi.sync.catalog': { permission: 'dropi.sync', needsCredential: 'dropi', label: 'catálogo de Dropi' },
  'meta.sync.insights': { permission: 'meta.sync', needsCredential: 'meta', label: 'métricas de Meta' },
  'research.scan.catalog': { permission: 'research.manage', label: 'radar de productos' },
  'intelligence.recompute': { permission: 'intelligence.financials', label: 'cálculo de rentabilidad' },
}

export interface SyncResult {
  ok: boolean
  message: string
}

export async function triggerSync(jobType: string): Promise<SyncResult> {
  const allowed = ALLOWED[jobType]
  if (!allowed) return { ok: false, message: 'Ese trabajo no se puede disparar a mano.' }

  const session = await requirePermission(allowed.permission)

  if (!registry.job(jobType)) {
    return { ok: false, message: `El trabajo "${jobType}" ya no está registrado.` }
  }

  if (allowed.needsCredential) {
    const credential = await readCredential(session.org.id, allowed.needsCredential)
    if (!credential) {
      return {
        ok: false,
        message: `Falta la credencial de ${allowed.needsCredential}. Cárgala en Configuración → Conexiones.`,
      }
    }
  }

  const jobId = await enqueue({
    type: jobType,
    orgId: session.org.id,
    payload: { orgId: session.org.id },
    // Sin dedupeKey: es una petición explícita del usuario y debe correr aunque
    // el programado del día ya haya pasado.
  })

  revalidatePath('/', 'layout')
  return {
    ok: true,
    message: jobId
      ? `Sincronización del ${allowed.label} encolada. El worker la toma en segundos.`
      : 'Ya había una sincronización igual en la cola.',
  }
}
