import { db } from '@/core/db'
import type { ClockPort } from '@/core/ports/clock'
import { systemClock } from '@/core/ports/clock'

/**
 * Cola de trabajos sobre Postgres.
 *
 * `FOR UPDATE SKIP LOCKED` permite correr N workers en paralelo sin coordinación
 * externa: cada uno se lleva filas distintas y ninguno espera al otro. Es el
 * patrón estándar de colas en Postgres y aguanta holgadamente el volumen de una
 * operación de dropshipping (miles de jobs/día, no millones).
 *
 * Cuando haga falta salir de aquí, se implementa el mismo par
 * `enqueue`/`claim` contra Inngest o SQS y los handlers no cambian.
 */

export interface EnqueueOptions {
  type: string
  payload: unknown
  orgId?: string | null
  /** Retrasa la ejecución. Útil para reintentos y para respetar rate limits. */
  runAt?: Date
  maxAttempts?: number
  /**
   * Si se repite, no encola de nuevo. Se usa para que el sync horario de una
   * cuenta no se acumule si el worker estuvo caído.
   */
  dedupeKey?: string
}

export async function enqueue(opts: EnqueueOptions): Promise<string | null> {
  const data = {
    type: opts.type,
    payload: opts.payload as never,
    orgId: opts.orgId ?? null,
    runAt: opts.runAt ?? new Date(),
    maxAttempts: opts.maxAttempts ?? 5,
    dedupeKey: opts.dedupeKey ?? null,
  }

  if (!data.dedupeKey) {
    const job = await db.job.create({ data })
    return job.id
  }

  // Con dedupeKey: si ya existe uno pendiente igual, no se crea otro.
  const existing = await db.job.findFirst({
    where: { dedupeKey: data.dedupeKey, status: { in: ['PENDING', 'RUNNING'] } },
    select: { id: true },
  })
  if (existing) return null

  try {
    const job = await db.job.create({ data })
    return job.id
  } catch {
    // Carrera con otro proceso que insertó el mismo dedupeKey. No es un error.
    return null
  }
}

export interface ClaimedJob {
  id: string
  type: string
  payload: unknown
  orgId: string | null
  attempts: number
  maxAttempts: number
}

/**
 * Toma hasta `limit` trabajos listos y los marca RUNNING atómicamente.
 * `workerId` queda registrado para poder rescatar trabajos de un worker muerto.
 */
export async function claim(workerId: string, limit = 1, clock: ClockPort = systemClock): Promise<ClaimedJob[]> {
  const now = clock.now()
  return db.$queryRaw<ClaimedJob[]>`
    UPDATE "Job"
       SET status     = 'RUNNING',
           "lockedAt" = ${now},
           "lockedBy" = ${workerId},
           attempts   = attempts + 1,
           "updatedAt"= ${now}
     WHERE id IN (
       SELECT id FROM "Job"
        WHERE status IN ('PENDING', 'FAILED')
          AND "runAt" <= ${now}
        ORDER BY "runAt" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
     )
    RETURNING id, type, payload, "orgId", attempts, "maxAttempts"
  `
}

export async function complete(jobId: string, result: unknown): Promise<void> {
  await db.job.update({
    where: { id: jobId },
    data: { status: 'DONE', result: result as never, lastError: null, lockedBy: null },
  })
}

/**
 * Backoff exponencial con techo de 15 minutos: 30s, 1m, 2m, 4m, 8m, 15m…
 * Al agotar los intentos el trabajo queda DEAD, no desaparece: alguien tiene
 * que verlo y decidir.
 */
export function backoffMs(attempt: number): number {
  return Math.min(30_000 * 2 ** (attempt - 1), 15 * 60_000)
}

export async function fail(
  job: ClaimedJob,
  error: unknown,
  clock: ClockPort = systemClock,
): Promise<'retry' | 'dead'> {
  const message = error instanceof Error ? error.message : String(error)
  const exhausted = job.attempts >= job.maxAttempts

  await db.job.update({
    where: { id: job.id },
    data: {
      status: exhausted ? 'DEAD' : 'FAILED',
      lastError: message.slice(0, 1000),
      lockedBy: null,
      runAt: exhausted ? undefined : new Date(clock.now().getTime() + backoffMs(job.attempts)),
    },
  })
  return exhausted ? 'dead' : 'retry'
}

/**
 * Devuelve a la cola los trabajos que quedaron RUNNING por un worker que murió.
 * Sin esto, un `kill -9` deja trabajos colgados para siempre.
 */
export async function rescueStale(olderThanMs = 10 * 60_000, clock: ClockPort = systemClock): Promise<number> {
  const cutoff = new Date(clock.now().getTime() - olderThanMs)
  const result = await db.job.updateMany({
    where: { status: 'RUNNING', lockedAt: { lt: cutoff } },
    data: { status: 'PENDING', lockedBy: null, lockedAt: null },
  })
  return result.count
}
