import { RECENCY_FACTOR_KEY, metricByKey } from './catalog'
import type { ScoreResult } from './scoring'

/**
 * De un score a una decisión.
 *
 * Un número de 0 a 100 no le dice a nadie qué hacer el lunes por la mañana.
 * «Vale la pena probarlo» y «te faltan datos para opinar» sí. El score sigue
 * ahí, pero como respaldo de la frase, no como la frase.
 *
 * El orden de las reglas importa y es deliberado: **la falta de datos gana
 * siempre**. Un producto con una sola señal puede salir con 78 puntos porque el
 * score se reescala sobre la evidencia disponible; anunciarlo como «pruébalo»
 * sería convertir la ignorancia en confianza.
 */

export type VerdictKey = 'PROBAR' | 'VIGILAR' | 'FLOJO' | 'SIN_DATOS'

export interface Verdict {
  key: VerdictKey
  /** Lo que se lee en la tabla. */
  label: string
  /** Por qué, en una frase. */
  detail: string
  tone: 'positive' | 'caution' | 'neutral' | 'negative'
}

/**
 * ¿Hay al menos un dato observado?
 *
 * Se mira dentro de los componentes y no en `contributingSources`, que es la
 * lista de fuentes que atribuyó el recálculo. Esa lista queda vacía cuando el
 * score se calcula sin pasar la procedencia de cada señal, y entonces un
 * producto con evidencia de sobra se anunciaba como «faltan datos». La
 * evidencia es una propiedad del resultado, no de cómo se llamó a la función.
 */
function hasEvidence(result: ScoreResult): boolean {
  return result.components.some((c) => c.key !== RECENCY_FACTOR_KEY && c.raw !== null)
}

export function verdictFor(result: ScoreResult | null): Verdict {
  if (!result || !hasEvidence(result)) {
    return {
      key: 'SIN_DATOS',
      label: 'Faltan datos',
      detail: 'Todavía no hay ninguna señal. El radar no puede opinar de este producto.',
      tone: 'neutral',
    }
  }

  if (result.confidence === 'baja') {
    return {
      key: 'SIN_DATOS',
      label: 'Faltan datos',
      detail:
        'Hay muy poca evidencia: el score se calculó sobre menos de un tercio de lo que debería saber.',
      tone: 'neutral',
    }
  }

  if (result.score >= 70) {
    return {
      key: 'PROBAR',
      label: 'Vale la pena probarlo',
      detail: 'Las señales apuntan a un producto que ya está vendiendo para alguien más.',
      tone: 'positive',
    }
  }

  if (result.score >= 45) {
    return {
      key: 'VIGILAR',
      label: 'Vigílalo',
      detail: 'Tiene algo, pero no lo suficiente para meterle presupuesto todavía.',
      tone: 'caution',
    }
  }

  return {
    key: 'FLOJO',
    label: 'No pinta bien',
    detail: 'Con lo que sabemos, no hay evidencia de que este producto esté funcionando.',
    tone: 'negative',
  }
}

/**
 * Qué le falta al producto para que su score sea creíble, en orden de lo que más
 * movería la aguja.
 *
 * Se ordena por peso porque cargar la antigüedad del anuncio (32% del score)
 * vale ocho veces más que cargar el interés de búsqueda (4%). Decirle a alguien
 * «te faltan seis datos» sin priorizarlos es no decirle nada.
 */
export interface MissingMetric {
  key: string
  label: string
  /** Porcentaje del score que desbloquea al cargarlo. */
  share: number
  manual: boolean
}

export function missingMetrics(result: ScoreResult | null): MissingMetric[] {
  if (!result) return []

  const total = result.components.reduce((sum, c) => sum + c.weight, 0)
  if (total === 0) return []

  return result.components
    .filter((c) => c.raw === null)
    .map((c) => {
      const metric = metricByKey(c.key)
      return {
        key: c.key,
        label: metric?.short ?? c.label,
        share: (c.weight / total) * 100,
        manual: metric?.manual ?? false,
      }
    })
    .sort((a, b) => b.share - a.share)
}
