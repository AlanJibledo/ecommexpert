/**
 * Evaluador mínimo de expresiones cron de 5 campos.
 *
 * Soporta lo que los manifiestos realmente usan: `*`, números, listas `a,b`,
 * rangos `a-b` y pasos `* / n`. No soporta nombres de mes ni de día, ni `L`,
 * ni `#`. Es deliberado: 40 líneas auditables en vez de una dependencia con
 * su propia superficie de bugs, y si algún día hace falta más, se cambia por
 * una librería sin tocar a quien la llama.
 *
 * Campos: minuto hora día-del-mes mes día-de-la-semana (0 = domingo)
 */

export class CronError extends Error {}

function matchField(field: string, value: number, min: number, max: number): boolean {
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.split('/')
    const step = stepPart ? Number(stepPart) : 1
    if (!Number.isInteger(step) || step < 1) throw new CronError(`Paso inválido en "${part}"`)

    let start = min
    let end = max

    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-').map(Number)
        if (!Number.isInteger(a) || !Number.isInteger(b)) {
          throw new CronError(`Rango inválido en "${part}"`)
        }
        start = a
        end = b
      } else {
        const exact = Number(rangePart)
        if (!Number.isInteger(exact)) throw new CronError(`Valor inválido en "${part}"`)
        start = exact
        end = exact
      }
    }

    if (value < start || value > end) continue
    if ((value - start) % step === 0) return true
  }
  return false
}

/** ¿Corresponde ejecutar esta expresión en este minuto? */
export function cronMatches(expression: string, date: Date): boolean {
  const fields = expression.trim().split(/\s+/)
  if (fields.length !== 5) {
    throw new CronError(`La expresión "${expression}" debe tener 5 campos, tiene ${fields.length}`)
  }
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields

  return (
    matchField(minute, date.getMinutes(), 0, 59) &&
    matchField(hour, date.getHours(), 0, 23) &&
    matchField(dayOfMonth, date.getDate(), 1, 31) &&
    matchField(month, date.getMonth() + 1, 1, 12) &&
    matchField(dayOfWeek, date.getDay(), 0, 6)
  )
}

/** Clave estable por minuto, para deduplicar el encolado programado. */
export function minuteKey(date: Date): string {
  return date.toISOString().slice(0, 16)
}
