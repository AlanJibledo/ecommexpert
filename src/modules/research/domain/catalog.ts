/**
 * Catálogo de fuentes, factores y métricas del radar.
 *
 * Es la respuesta escrita a «¿en qué se basa esta predicción?». Cada fuente dice
 * qué observa y —cuando la hay— cuál es su limitación real. Ese último campo es
 * el que evita vender humo: la API de la Biblioteca de Anuncios de Meta no
 * expone anuncios comerciales, y quien use este radar tiene derecho a saberlo
 * antes de confiar en un número.
 *
 * Las tres piezas y su relación, que es lo que antes no se entendía:
 *
 *     FUENTE  ──alimenta──▶  MÉTRICA  ──pesa como──▶  FACTOR del score
 *
 *   · La FUENTE es de dónde sale el dato (tu catálogo, Meta, tus ojos).
 *   · La MÉTRICA es el número concreto (17 días, 8 tiendas).
 *   · El FACTOR es cuánto mueve ese número el score final.
 *
 * Estas definiciones se copian a la base al crear la organización, y a partir de
 * ahí cada cliente las enciende, las apaga, les cambia el peso o añade las suyas.
 */

export type SourceKind = 'AUTOMATIC' | 'MANUAL' | 'EXTERNAL'

export interface SourceDefinition {
  key: string
  label: string
  description: string
  kind: SourceKind
  /** 0-1. Cuánto se fía el sistema de lo que viene de aquí. */
  trust: number
  enabled: boolean
  /** Limitación honesta que la interfaz debe mostrar. */
  caveat?: string
}

/**
 * `catalog_rotation` es genérica a propósito. Antes se llamaba `dropi_catalog` y
 * el escaneo sólo miraba productos de Dropi: quien no tuviera Dropi conectado se
 * quedaba con un radar vacío para siempre. Ahora observa CUALQUIER producto del
 * catálogo, venga de donde venga.
 */
export const BUILT_IN_SOURCES: SourceDefinition[] = [
  {
    key: 'catalog_rotation',
    label: 'Rotación de tu catálogo',
    description:
      'Cuánto stock se mueve por día en los productos de tu catálogo, vengan de Dropi, de otro proveedor o cargados a mano. Es demanda medida, no adivinada.',
    kind: 'AUTOMATIC',
    trust: 1,
    enabled: true,
    caveat: 'Sólo mide productos que ya tienes en catálogo con stock. No descubre productos nuevos.',
  },
  {
    key: 'own_sales',
    label: 'Tus propias ventas',
    description:
      'Entregas efectivas y devoluciones de los productos que ya vendes. La señal más fiable que existe, porque es tuya.',
    kind: 'AUTOMATIC',
    trust: 1,
    enabled: true,
  },
  {
    key: 'manual',
    label: 'Lo que cargas tú',
    description:
      'Los números que tú miras y anotas: días que lleva un anuncio, cuántas tiendas lo venden, lo que sea. Es la fuente que hace funcionar el radar sin conectar nada.',
    kind: 'MANUAL',
    trust: 0.8,
    enabled: true,
    caveat: 'Vale lo que valga el criterio de quien la cargó. Anota siempre de dónde sacaste el dato.',
  },
  {
    key: 'meta_ad_library',
    label: 'Biblioteca de Anuncios de Meta',
    description:
      'Antigüedad y número de anuncios activos por producto. Un anuncio que lleva semanas corriendo es la única prueba pública de que algo vende.',
    kind: 'EXTERNAL',
    trust: 0.9,
    enabled: false,
    caveat:
      'La API oficial (ads_archive) sólo devuelve anuncios políticos y de temas sociales. Los comerciales se ven en la web pero NO se exponen por API: cualquier integración automática implicaría raspado. Por eso llega apagada y sus números se cargan a mano desde la ficha del producto.',
  },
  {
    key: 'tiktok_creative_center',
    label: 'TikTok Creative Center',
    description:
      'Anuncios destacados y tendencias por categoría y país. Útil para detectar productos antes de que lleguen a Meta.',
    kind: 'EXTERNAL',
    trust: 0.7,
    enabled: false,
    caveat: 'No hay API oficial documentada; los endpoints públicos cambian sin aviso. Se carga a mano.',
  },
  {
    key: 'google_trends',
    label: 'Google Trends',
    description: 'Interés de búsqueda por país y cuánto sube o baja en los últimos 90 días.',
    kind: 'EXTERNAL',
    trust: 0.6,
    enabled: false,
    caveat:
      'Sube DESPUÉS de que el producto explotó. Sirve para confirmar o para detectar declive, casi nunca para entrar a tiempo. Tampoco tiene API oficial: se carga a mano.',
  },
  {
    key: 'spy_tool',
    label: 'Spy tool externo',
    description: 'Minea, PiPiAds, Dropispy y similares, con tu propia suscripción.',
    kind: 'EXTERNAL',
    trust: 0.7,
    enabled: false,
    caveat:
      'Ninguna publica API estable. Una integración automática raspa su web con tu sesión, se rompe sin aviso y suele ir contra sus términos. Lo que sí puedes hacer sin riesgo: mirar la herramienta y cargar el número a mano.',
  },
  {
    key: 'supplier_feed',
    label: 'Feed de otro proveedor',
    description:
      'Cualquier catálogo adicional que quieras vigilar: otro dropshipper, un mayorista, un marketplace.',
    kind: 'AUTOMATIC',
    trust: 0.8,
    enabled: false,
    caveat: 'Requiere configurar la URL del feed y el mapeo de campos.',
  },
]

// ─────────────────────────────────────────────────────────────────────────────
// Métricas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Qué es cada número, en qué unidad va y —lo importante— DÓNDE se saca.
 *
 * `howTo` es la diferencia entre una métrica que se queda vacía para siempre y
 * una que alguien puede cargar en veinte segundos. Sin esa instrucción, «anunciantes
 * distintos» es una casilla que nadie sabe llenar.
 */
export interface MetricDefinition {
  key: string
  /** Nombre corto para tablas y columnas. */
  short: string
  /** Frase completa para formularios y explicaciones. */
  label: string
  /** Unidad, en singular. Vacío cuando el número es un índice sin unidad. */
  unit: string
  /** Se puede cargar a mano desde la ficha del producto. */
  manual: boolean
  /** Dónde se consigue el número. */
  howTo?: string
  min: number
  max: number
  /** Decimales al mostrarlo. */
  decimals?: number
}

export const METRICS: MetricDefinition[] = [
  {
    key: 'ad_age_days',
    short: 'Antigüedad del anuncio',
    label: 'Días que lleva corriendo el anuncio más viejo',
    unit: 'día',
    manual: true,
    howTo:
      'Busca el producto en la Biblioteca de Anuncios de Meta, ordena por más antiguo y anota la fecha de inicio del primero. Nadie paga tres semanas de anuncios de algo que no vende.',
    min: 0,
    max: 3650,
  },
  {
    key: 'advertiser_count',
    short: 'Tiendas que lo venden',
    label: 'Cuántas tiendas distintas lo están anunciando',
    unit: 'tienda',
    manual: true,
    howTo:
      'En la misma búsqueda, cuenta cuántas páginas distintas aparecen. Varias validan la demanda; muchísimas significan que el CPA ya está caro.',
    min: 0,
    max: 5000,
  },
  {
    key: 'active_ads',
    short: 'Anuncios activos',
    label: 'Anuncios del producto corriendo ahora mismo',
    unit: 'anuncio',
    manual: true,
    howTo:
      'El contador de resultados que muestra la Biblioteca de Anuncios arriba de la lista.',
    min: 0,
    max: 100_000,
  },
  {
    key: 'stock_velocity',
    short: 'Rotación',
    label: 'Unidades por día que baja el stock del proveedor',
    unit: 'unidad/día',
    manual: false,
    howTo:
      'La calcula el sistema al escanear tu catálogo: compara el stock de hoy contra el de hace días.',
    min: 0,
    max: 100_000,
    decimals: 1,
  },
  {
    key: 'trend_slope',
    short: 'Tendencia de búsqueda',
    label: 'Cuánto subió o bajó el interés en 90 días (de −100 a 100)',
    unit: '',
    manual: true,
    howTo:
      'En Google Trends, pon el producto a 90 días y compara el nivel de hoy contra el del inicio. Sube = positivo, baja = negativo.',
    min: -100,
    max: 100,
  },
  {
    key: 'trend_index',
    short: 'Interés de búsqueda',
    label: 'Nivel de búsquedas hoy (de 0 a 100)',
    unit: '',
    manual: true,
    howTo: 'El número que marca la curva de Google Trends en el día de hoy.',
    min: 0,
    max: 100,
  },
  {
    key: 'own_delivery_rate',
    short: 'Tu efectividad de entrega',
    label: 'Porcentaje de tus pedidos de este producto que sí llegan',
    unit: '%',
    manual: true,
    howTo:
      'Entregas efectivas ÷ pedidos despachados, de tus propias ventas. Un producto con 50% de entrega no es ganador aunque tenga mil anuncios.',
    min: 0,
    max: 100,
  },
  {
    key: 'competitor_price_gap',
    short: 'Hueco de precio',
    label: 'Diferencia entre lo que cobra la competencia y lo que te cuesta',
    unit: '',
    manual: true,
    howTo:
      'Precio al que lo vende la competencia menos tu costo de proveedor, en tu moneda. Cuanto mayor, más margen tienes para pujar.',
    min: 0,
    max: 1_000_000,
  },
]

const METRICS_BY_KEY = new Map(METRICS.map((m) => [m.key, m]))

export function metricByKey(key: string): MetricDefinition | undefined {
  return METRICS_BY_KEY.get(key)
}

/** Métricas que un humano puede cargar desde la ficha del producto. */
export const MANUAL_METRICS = METRICS.filter((m) => m.manual)

/**
 * El número con su unidad, en español y pluralizado.
 *
 * Es lo que convierte `stock_velocity = 4` en «4 unidades/día». Un feed de
 * pulsos que escupe claves crudas obliga a traducir mentalmente en cada línea.
 */
export function formatMetric(key: string, value: number): string {
  const metric = METRICS_BY_KEY.get(key)
  if (!metric) return String(value)

  const decimals = metric.decimals ?? 0
  const shown = Number.isInteger(value) && decimals === 0 ? value : Number(value.toFixed(decimals))
  const number = new Intl.NumberFormat('es-MX', { maximumFractionDigits: decimals }).format(shown)

  if (!metric.unit) return number
  if (metric.unit === '%') return `${number}%`
  // «unidad/día» pluraliza la primera palabra: «unidades/día».
  if (metric.unit.includes('/')) {
    const [head, tail] = metric.unit.split('/')
    return `${number} ${shown === 1 ? head : `${head}es`}/${tail}`
  }
  return `${number} ${shown === 1 ? metric.unit : `${metric.unit}s`}`
}

// ─────────────────────────────────────────────────────────────────────────────
// Factores
// ─────────────────────────────────────────────────────────────────────────────

export interface FactorDefinition {
  key: string
  label: string
  description: string
  /** Peso relativo por defecto. Se normaliza al calcular. */
  weight: number
  enabled: boolean
  /** Qué fuente lo alimenta normalmente. */
  sourceKey?: string
  /** Cómo se normaliza el valor crudo a 0-1. */
  shape: 'ad_age' | 'saturation' | 'saturating' | 'trend' | 'index' | 'recency'
  /** Punto en el que la señal ya aportó la mitad de lo que puede aportar. */
  halfPoint?: number
}

/**
 * Los pesos por defecto no son arbitrarios: la antigüedad del anuncio manda
 * porque nadie paga 30 días de publicidad de algo que no vende, y la tendencia
 * de búsqueda pesa poco porque llega tarde.
 */
export const BUILT_IN_FACTORS: FactorDefinition[] = [
  {
    key: 'ad_age_days',
    label: 'Antigüedad del anuncio más viejo',
    description:
      'Nadie paga tres semanas de anuncios de algo que no vende. Bajo 7 días no prueba nada; sobre 21 casi seguro es rentable.',
    weight: 0.32,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'ad_age',
  },
  {
    key: 'advertiser_count',
    label: 'Tiendas distintas que lo venden',
    description:
      'Varias validan que hay demanda. Demasiadas significan que llegaste tarde y el CPA ya está caro.',
    weight: 0.22,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'saturation',
    halfPoint: 8,
  },
  {
    key: 'active_ads',
    label: 'Anuncios activos ahora mismo',
    description: 'Cuánto creativo hay corriendo. Mucho volumen es señal de que el producto aguanta escala.',
    weight: 0.16,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'saturating',
    halfPoint: 15,
  },
  {
    key: 'stock_velocity',
    label: 'Rotación en tu catálogo',
    description: 'Unidades por día que baja el stock del proveedor. Demanda medida, no adivinada.',
    weight: 0.14,
    enabled: true,
    sourceKey: 'catalog_rotation',
    shape: 'saturating',
    halfPoint: 10,
  },
  {
    key: 'trend_slope',
    label: 'Tendencia de búsqueda (90 días)',
    description: 'Cuánto sube o baja el interés. Pesa poco porque sube después de que el producto explotó.',
    weight: 0.09,
    enabled: true,
    sourceKey: 'google_trends',
    shape: 'trend',
  },
  {
    key: 'trend_index',
    label: 'Interés de búsqueda actual',
    description: 'Nivel absoluto de búsquedas. Contexto, no evidencia.',
    weight: 0.04,
    enabled: true,
    sourceKey: 'google_trends',
    shape: 'index',
  },
  {
    key: 'days_since_first_seen',
    label: 'Novedad en el radar',
    description:
      'Cuánto lleva en tu radar. NO es evidencia de que venda: sólo desempata, y aporta 3 puntos como máximo.',
    weight: 0.03,
    enabled: true,
    shape: 'recency',
  },
  {
    key: 'own_delivery_rate',
    label: 'Tu efectividad de entrega',
    description:
      'Si ya lo vendes, qué porcentaje llega. Un producto con 50% de entrega no es un ganador aunque tenga mil anuncios.',
    weight: 0.12,
    enabled: false,
    sourceKey: 'own_sales',
    shape: 'index',
  },
  {
    key: 'competitor_price_gap',
    label: 'Hueco de precio',
    description:
      'Diferencia entre lo que cobra la competencia y tu costo. Cuanto mayor, más margen para pujar.',
    weight: 0.1,
    enabled: false,
    shape: 'saturating',
    halfPoint: 30,
  },
]

/** La novedad nunca es evidencia: se trata aparte al calcular el score. */
export const RECENCY_FACTOR_KEY = 'days_since_first_seen'
