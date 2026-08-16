/**
 * Catálogo de fuentes y factores que trae el sistema de fábrica.
 *
 * Es la respuesta escrita a «¿en qué se basa esta predicción?». Cada fuente
 * declara qué observa, cómo de fiable es y —cuando la hay— cuál es su
 * limitación real. Ese último campo es el que evita vender humo: la API de la
 * Biblioteca de Anuncios de Meta no expone anuncios comerciales, y quien use
 * este radar tiene derecho a saberlo antes de confiar en un número.
 *
 * Estas definiciones se copian a la base al crear la organización, y a partir
 * de ahí cada cliente las enciende, las apaga, les cambia el peso o añade las
 * suyas.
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

export const BUILT_IN_SOURCES: SourceDefinition[] = [
  {
    key: 'dropi_catalog',
    label: 'Catálogo de Dropi',
    description:
      'Rotación real de inventario: cuánto stock se mueve por día en el catálogo de tu proveedor. Es demanda medida, no inferida.',
    kind: 'AUTOMATIC',
    trust: 1,
    enabled: true,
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
    label: 'Observación manual',
    description:
      'Lo que tú o tu equipo cargan a mano: antigüedad de un anuncio que vieron, número de anunciantes, lo que sea.',
    kind: 'MANUAL',
    trust: 0.8,
    enabled: true,
    caveat: 'Vale lo que valga el criterio de quien la cargó. Anota siempre de dónde la sacaste.',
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
      'La API oficial (ads_archive) sólo devuelve anuncios políticos y de temas sociales. Los anuncios comerciales se ven en la web pero NO se exponen por API: cualquier integración automática implica raspado. Por eso llega apagada y sus señales se cargan a mano.',
  },
  {
    key: 'tiktok_creative_center',
    label: 'TikTok Creative Center',
    description:
      'Anuncios destacados y tendencias por categoría y país. Útil para detectar productos antes de que lleguen a Meta.',
    kind: 'EXTERNAL',
    trust: 0.7,
    enabled: false,
    caveat: 'No hay API oficial documentada; los endpoints públicos cambian sin aviso.',
  },
  {
    key: 'google_trends',
    label: 'Google Trends',
    description: 'Interés de búsqueda por país y su pendiente en los últimos 90 días.',
    kind: 'EXTERNAL',
    trust: 0.6,
    enabled: false,
    caveat:
      'Sube DESPUÉS de que el producto explotó. Sirve para confirmar o para detectar declive, casi nunca para entrar a tiempo.',
  },
  {
    key: 'spy_tool',
    label: 'Spy tool externo',
    description:
      'Minea, PiPiAds, Dropispy y similares, con tu propia suscripción.',
    kind: 'EXTERNAL',
    trust: 0.7,
    enabled: false,
    caveat:
      'Ninguna publica API estable. La integración raspa su web con tu sesión, se rompe sin aviso y suele ir contra sus términos de servicio. Actívala bajo tu responsabilidad.',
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
      'Días que lleva corriendo el anuncio más antiguo del producto. Bajo 7 días no prueba nada; sobre 21 casi seguro es rentable.',
    weight: 0.32,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'ad_age',
  },
  {
    key: 'advertiser_count',
    label: 'Anunciantes distintos',
    description:
      'Cuántos negistas distintos lo anuncian. Varios validan la demanda; demasiados significan que el CPA ya está caro.',
    weight: 0.22,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'saturation',
    halfPoint: 8,
  },
  {
    key: 'active_ads',
    label: 'Anuncios activos',
    description: 'Volumen de creativos corriendo ahora mismo.',
    weight: 0.16,
    enabled: true,
    sourceKey: 'meta_ad_library',
    shape: 'saturating',
    halfPoint: 15,
  },
  {
    key: 'stock_velocity',
    label: 'Rotación en catálogo',
    description: 'Unidades por día que baja el stock del proveedor. Demanda medida, no inferida.',
    weight: 0.14,
    enabled: true,
    sourceKey: 'dropi_catalog',
    shape: 'saturating',
    halfPoint: 10,
  },
  {
    key: 'trend_slope',
    label: 'Tendencia de búsqueda (90 días)',
    description: 'Cuánto sube o baja el interés. De −100 a 100.',
    weight: 0.09,
    enabled: true,
    sourceKey: 'google_trends',
    shape: 'trend',
  },
  {
    key: 'trend_index',
    label: 'Interés de búsqueda actual',
    description: 'Nivel absoluto de búsquedas, de 0 a 100.',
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
