import { BUILT_IN_FACTORS, RECENCY_FACTOR_KEY, type FactorDefinition } from './catalog'

/**
 * Motor de scoring de productos.
 *
 * Lógica pura: entran señales y una configuración de factores, sale un número
 * de 0 a 100 y el desglose de cómo se llegó a él. Sin red ni base de datos.
 *
 * El criterio, en una frase: **un anuncio que lleva semanas corriendo es la
 * única prueba pública de que un producto gana dinero.** Nadie paga 30 días de
 * anuncios de algo que no vende. Por eso esa señal pesa más que ninguna, y la
 * tendencia de búsqueda pesa poco: sube después de que el producto ya explotó.
 *
 * Los pesos son configurables por organización —hay negocios donde la rotación
 * del catálogo dice más que la antigüedad del anuncio—, pero la ESTRUCTURA no
 * cambia: la novedad nunca cuenta como evidencia, y sin evidencia el score es 0.
 */

export type Signals = Record<string, number | undefined>

export interface ScoreComponent {
  key: string
  label: string
  weight: number
  raw: number | null
  normalized: number
  contribution: number
  note?: string
}

export interface ScoreResult {
  score: number
  components: ScoreComponent[]
  confidence: 'alta' | 'media' | 'baja'
  missing: string[]
  /** Fuentes que aportaron al menos una señal. Se muestra junto al score. */
  contributingSources: string[]
}

/** Saturación suave: crece rápido al principio y se aplana. */
function saturate(value: number, halfPoint: number): number {
  if (value <= 0) return 0
  return value / (value + halfPoint)
}

function normalize(factor: FactorDefinition, raw: number): { value: number; note?: string } {
  switch (factor.shape) {
    case 'ad_age':
      // Menos de 7 días no prueba nada: puede ser una prueba que morirá mañana.
      if (raw < 7) return { value: raw / 40, note: 'Muy reciente: aún no prueba rentabilidad.' }
      return {
        value: Math.min(1, 0.35 + saturate(raw - 7, 21)),
        note: raw >= 21 ? 'Corriendo más de 3 semanas: señal fuerte.' : undefined,
      }

    case 'saturation':
      // Varios competidores validan; demasiados encarecen el CPA.
      if (raw > 40) return { value: 0.45, note: 'Mercado saturado: el CPA ya debe estar caro.' }
      return { value: saturate(raw, factor.halfPoint ?? 8) }

    case 'saturating':
      return { value: saturate(raw, factor.halfPoint ?? 10) }

    case 'trend':
      // De −100..100 a 0..1, con el 0 (plano) en la mitad.
      return { value: Math.min(1, Math.max(0, (raw + 100) / 200)) }

    case 'index':
      return { value: Math.min(1, Math.max(0, raw / 100)) }

    case 'recency':
      return { value: raw <= 14 ? 1 : Math.max(0, 1 - (raw - 14) / 90) }
  }
}

export interface ScoreOptions {
  /** Factores activos con sus pesos. Por defecto, los de fábrica. */
  factors?: FactorDefinition[]
  /** Qué fuente aportó cada métrica, para poder decir en qué se basó el score. */
  signalSources?: Record<string, string>
  /** Confianza de cada fuente (0-1). Pondera la contribución. */
  sourceTrust?: Record<string, number>
}

export function scoreProduct(signals: Signals, options: ScoreOptions = {}): ScoreResult {
  const factors = (options.factors ?? BUILT_IN_FACTORS).filter((f) => f.enabled)
  const components: ScoreComponent[] = []
  const missing: string[] = []
  const contributing = new Set<string>()

  for (const factor of factors) {
    const raw = signals[factor.key]

    if (raw === undefined || Number.isNaN(raw)) {
      missing.push(factor.key)
      components.push({
        key: factor.key,
        label: factor.label,
        weight: factor.weight,
        raw: null,
        normalized: 0,
        contribution: 0,
        note: 'Sin dato',
      })
      continue
    }

    const { value, note } = normalize(factor, raw)

    // La confianza de la fuente pondera la contribución: una observación manual
    // no debería pesar igual que una lectura automática.
    const sourceKey = options.signalSources?.[factor.key]
    const trust = sourceKey ? (options.sourceTrust?.[sourceKey] ?? 1) : 1
    if (sourceKey) contributing.add(sourceKey)

    components.push({
      key: factor.key,
      label: factor.label,
      weight: factor.weight,
      raw,
      normalized: value,
      contribution: value * factor.weight * trust * 100,
      note,
    })
  }

  // El score se reescala sobre el peso de la EVIDENCIA disponible: un producto
  // con dos señales no debe salir con 20/100 por falta de datos, sino con el
  // score de lo que sí sabemos y una confianza baja que lo advierte.
  //
  // La novedad queda fuera de ese reescalado y entra después como un empujón
  // pequeño. Si no hay ninguna señal de evidencia el score es 0: no sabemos
  // nada del producto y decir 100 sería mentir con precisión.
  const evidence = components.filter((c) => c.key !== RECENCY_FACTOR_KEY)
  const availableWeight = evidence
    .filter((c) => c.raw !== null)
    .reduce((sum, c) => sum + c.weight, 0)

  if (availableWeight === 0) {
    return {
      score: 0,
      components,
      confidence: 'baja',
      missing,
      contributingSources: [...contributing],
    }
  }

  const totalWeight = evidence.reduce((sum, c) => sum + c.weight, 0)
  const base = evidence.reduce((sum, c) => sum + c.contribution, 0) / availableWeight
  const recency = components.find((c) => c.key === RECENCY_FACTOR_KEY)?.contribution ?? 0
  const score = Math.round(base + recency)

  // La confianza se mide sobre la fracción del peso total que sí tiene dato.
  const coverage = totalWeight > 0 ? availableWeight / totalWeight : 0
  const confidence = coverage >= 0.7 ? 'alta' : coverage >= 0.35 ? 'media' : 'baja'

  return {
    score: Math.min(100, Math.max(0, score)),
    components,
    confidence,
    missing,
    contributingSources: [...contributing],
  }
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
