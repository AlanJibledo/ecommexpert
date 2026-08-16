import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { db } from '@/core/db'
import { claim, complete, enqueue, fail, rescueStale } from '@/core/jobs/queue'
import { registry } from '@/modules'
import { cronMatches, minuteKey } from './cron'

/**
 * Worker: consume la cola y dispara los jobs programados.
 *
 * Corre como proceso aparte de Next a propósito. Un sync de Meta puede tardar
 * diez minutos y una generación de video varios más; eso no cabe —ni debe
 * caber— en el ciclo de vida de una request web. Mover esto a Railway, a un
 * VPS o a Inngest después no toca ningún handler.
 *
 * Se puede correr N veces en paralelo: la cola usa FOR UPDATE SKIP LOCKED.
 */

const WORKER_ID = `${process.pid}-${randomUUID().slice(0, 8)}`
const POLL_INTERVAL_MS = 2_000
const BATCH_SIZE = 3

let running = true
let lastScheduledMinute = ''

function log(message: string, extra?: Record<string, unknown>): void {
  const line = { ts: new Date().toISOString(), worker: WORKER_ID, message, ...extra }
  process.stdout.write(`${JSON.stringify(line)}\n`)
}

/**
 * Encola los jobs periódicos del minuto actual, una vez por organización.
 *
 * Sólo se encolan para organizaciones que tienen configurada la credencial del
 * módulo dueño del job: no tiene sentido intentar sincronizar Meta cada hora
 * para un cliente que nunca conectó Meta, y hacerlo llenaría la cola de fallos.
 */
async function scheduleDueJobs(now: Date): Promise<void> {
  const key = minuteKey(now)
  if (key === lastScheduledMinute) return
  lastScheduledMinute = key

  const scheduled = registry.jobs().filter((job) => job.schedule)
  if (!scheduled.length) return

  const orgs = await db.organization.findMany({
    select: { id: true, credentials: { select: { providerKey: true, status: true } } },
  })

  for (const job of scheduled) {
    let due: boolean
    try {
      due = cronMatches(job.schedule as string, now)
    } catch (error) {
      log('cron inválido', { type: job.type, error: (error as Error).message })
      continue
    }
    if (!due) continue

    const owner = registry.byId(job.moduleId)
    const requiredKeys = (owner?.credentials ?? []).map((c) => c.key)

    for (const org of orgs) {
      const hasAny =
        requiredKeys.length === 0 ||
        org.credentials.some((c) => requiredKeys.includes(c.providerKey))
      if (!hasAny) continue

      const id = await enqueue({
        type: job.type,
        orgId: org.id,
        payload: { orgId: org.id },
        maxAttempts: job.maxAttempts ?? 3,
        dedupeKey: `${job.type}:${org.id}:${key}`,
      })
      if (id) log('job programado encolado', { type: job.type, orgId: org.id })
    }
  }
}

async function runOne(job: Awaited<ReturnType<typeof claim>>[number]): Promise<void> {
  const def = registry.job(job.type)
  if (!def) {
    await fail(job, new Error(`No hay handler registrado para "${job.type}"`))
    log('job sin handler', { type: job.type, jobId: job.id })
    return
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), def.timeoutMs ?? 120_000)
  const started = Date.now()

  try {
    const result = await def.handler(job.payload, {
      orgId: job.orgId,
      jobId: job.id,
      attempt: job.attempts,
      signal: controller.signal,
    })
    await complete(job.id, result ?? null)
    log('job listo', { type: job.type, jobId: job.id, ms: Date.now() - started })
  } catch (error) {
    const outcome = await fail(job, error)
    log(outcome === 'dead' ? 'job agotado' : 'job falló, se reintentará', {
      type: job.type,
      jobId: job.id,
      attempt: job.attempts,
      error: (error as Error).message,
    })
  } finally {
    clearTimeout(timeout)
  }
}

async function tick(): Promise<void> {
  await scheduleDueJobs(new Date())

  const jobs = await claim(WORKER_ID, BATCH_SIZE)
  if (!jobs.length) return

  // En paralelo dentro del lote: son independientes entre sí.
  await Promise.all(jobs.map(runOne))
}

async function main(): Promise<void> {
  log('worker arriba', {
    modules: registry.all().map((m) => m.id),
    jobs: registry.jobs().length,
  })

  // Trabajos que quedaron RUNNING por un worker que murió: de vuelta a la cola.
  const rescued = await rescueStale()
  if (rescued > 0) log('trabajos rescatados de un worker caído', { count: rescued })

  while (running) {
    try {
      await tick()
    } catch (error) {
      // El bucle nunca muere por un error de un job: eso dejaría la cola parada.
      log('error en el ciclo', { error: (error as Error).message })
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }

  log('worker abajo')
  process.exit(0)
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log('señal recibida, terminando el ciclo actual', { signal })
    running = false
  })
}

void main()
