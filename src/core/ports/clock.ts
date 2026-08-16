/**
 * Puerto de reloj. Existe para que los tests de reintentos, backoff y ventanas
 * de sincronización no dependan de esperar en tiempo real.
 */
export interface ClockPort {
  now(): Date
}

export const systemClock: ClockPort = {
  now: () => new Date(),
}

/** Reloj controlable para tests. */
export function fixedClock(start: Date): ClockPort & { advance(ms: number): void } {
  let current = new Date(start)
  return {
    now: () => new Date(current),
    advance(ms: number) {
      current = new Date(current.getTime() + ms)
    },
  }
}
