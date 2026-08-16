/**
 * Motor de scoring de productos.
 *
 * Lógica pura: entra un conjunto de señales, sale un número de 0 a 100 y el
 * desglose de cómo se llegó a él. Sin red ni base de datos, para poder probar
 * el criterio de negocio de verdad.
 *
 * El criterio, en una frase: **un anuncio que lleva semanas corriendo es la
 * única prueba pública de que un producto gana dinero.** Nadie paga 30 días de
 * anuncios de un producto que no vende. Por eso la antigüedad del anuncio pesa
 * más que ninguna otra señal, y la tendencia de búsqueda pesa poco: sube después
 * de que el producto ya explotó, cuando entrar ya es tarde.
 */

export type SignalKey =
  | 'ad_age_days' // días que lleva corriendo el anuncio más viejo
  | 'active_ads' // cuántos anuncios activos hay del producto
  | 'advertiser_count' // cuántos anunciantes distintos lo corren
  | 'trend_index' // Google Trends 0-100
  | 'trend_slope' // variación del índice en 90 días, -100..100
  | 'stock_velocity' // unidades/día que rota en el catálogo de Dropi
  | 'days_since_first_seen' // qué tan nuevo es en nuestro radar

export type Signals = Partial<Record<SignalKey, number>>

export interface ScoreComponent {
  key: SignalKey
  label: string
  weight: number
  raw: number | null
  normalized: number // 0..1
  contribution: number // puntos sobre 100
  note?: string
}

export interface ScoreResult {
  score: number
  components: ScoreComponent[]
  confidence: 'alta' | 'media' | 'baja'
  missing: SignalKey[]
}

const WEIGHTS: Record<SignalKey, number> = {
  ad_age_days: 0.32,
  advertiser_count: 0.22,
  active_ads: 0.16,
  stock_velocity: 0.14,
  trend_slope: 0.09,
  trend_index: 0.04,
  days_since_first_seen: 0.03,
}

const LABELS: Record<SignalKey, string> = {
  ad_age_days: 'Antigüedad del anuncio más viejo',
  advertiser_count: 'Anunciantes distintos',
  active_ads: 'Anuncios activos',
  stock_velocity: 'Rotación en catálogo',
  trend_slope: 'Tendencia de búsqueda (90 días)',
  trend_index: 'Interés de búsqueda actual',
  days_since_first_seen: 'Novedad en el radar',
}

/** Saturación suave: crece rápido al principio y se aplana. */
function saturate(value: number, halfPoint: number): number {
  if (value <= 0) return 0
  return value / (value + halfPoint)
}

function normalize(key: SignalKey, raw: number): { value: number; note?: string } {
  switch (key) {
    case 'ad_age_days':
      // Menos de 7 días no prueba nada: puede ser una prueba que morirá mañana.
      // A partir de ~21 días el anuncio casi seguro es rentable.
      if (raw < 7) return { value: raw / 40, note: 'Muy reciente: aún no prueba rentabilidad.' }
      return { value: Math.min(1, 0.35 + saturate(raw - 7, 21)), note: raw >= 21 ? 'Corriendo >3 semanas: señal fuerte.' : undefined }

    case 'advertiser_count':
      // Varios anunciantes = demanda validada. Demasiados = mercado saturado.
      if (raw > 40) return { value: 0.45, note: 'Muchos competidores: el CPA ya debe estar caro.' }
      return { value: saturate(raw, 8) }

    case 'active_ads':
      return { value: saturate(raw, 15) }

    case 'stock_velocity':
      return { value: saturate(raw, 10) }

    case 'trend_slope':
      // -100..100 → 0..1, con el 0 (plano) en la mitad.
      return { value: Math.min(1, Math.max(0, (raw + 100) / 200)) }

    case 'trend_index':
      return { value: Math.min(1, Math.max(0, raw / 100)) }

    case 'days_since_first_seen':
      // Lo que acabamos de descubrir vale más que lo que llevamos meses viendo.
      return { value: raw <= 14 ? 1 : Math.max(0, 1 - (raw - 14) / 90) }
  }
}

/**
 * `days_since_first_seen` NO es evidencia de que un producto venda: es un
 * desempate. Se separa del resto porque siempre está disponible (se calcula, no
 * se observa) y sin esta distinción un candidato sin una sola señal real salía
 * con 100/100 sólo por ser nuevo — el oráculo que este módulo no quiere ser.
 */
const RECENCY_KEY: SignalKey = 'days_since_first_seen'

export function scoreProduct(signals: Signals): ScoreResult {
  const components: ScoreComponent[] = []
  const missing: SignalKey[] = []

  for (const key of Object.keys(WEIGHTS) as SignalKey[]) {
    const raw = signals[key]
    if (raw === undefined || Number.isNaN(raw)) {
      missing.push(key)
      components.push({
        key,
        label: LABELS[key],
        weight: WEIGHTS[key],
        raw: null,
        normalized: 0,
        contribution: 0,
        note: 'Sin dato',
      })
      continue
    }
    const { value, note } = normalize(key, raw)
    components.push({
      key,
      label: LABELS[key],
      weight: WEIGHTS[key],
      raw,
      normalized: value,
      contribution: value * WEIGHTS[key] * 100,
      note,
    })
  }

  // El score se reescala sobre el peso de la EVIDENCIA realmente disponible: un
  // producto con sólo dos señales no debe salir con 20/100 por falta de datos,
  // sino con el score de lo que sí sabemos y una confianza baja que lo advierte.
  //
  // La novedad queda fuera de ese reescalado: entra después como un empujón de
  // 3 puntos como máximo. Si no hay ninguna señal de evidencia, el score es 0 —
  // no sabemos nada del producto y decir 100 sería mentir con precisión.
  const evidence = components.filter((c) => c.key !== RECENCY_KEY)
  const availableWeight = evidence
    .filter((c) => c.raw !== null)
    .reduce((sum, c) => sum + c.weight, 0)

  if (availableWeight === 0) {
    return { score: 0, components, confidence: 'baja', missing }
  }

  const base = evidence.reduce((sum, c) => sum + c.contribution, 0) / availableWeight
  const recency = components.find((c) => c.key === RECENCY_KEY)?.contribution ?? 0
  const score = Math.round(base + recency)

  const confidence = availableWeight >= 0.7 ? 'alta' : availableWeight >= 0.35 ? 'media' : 'baja'

  return { score: Math.min(100, Math.max(0, score)), components, confidence, missing }
}

/** Nombre canónico para deduplicar el mismo producto entre fuentes distintas. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita acentos
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(el|la|los|las|de|del|para|con|un|una|the|for|with)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
