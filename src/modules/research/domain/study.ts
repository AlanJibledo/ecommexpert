/**
 * Estudio rápido de producto.
 *
 * ── Qué es y qué NO es ──────────────────────────────────────────────────────
 *
 * Es el JUICIO de un modelo sobre un producto, no datos de mercado. No existe
 * ninguna API legítima que diga qué está en tendencia —la Biblioteca de
 * Anuncios de Meta no expone anuncios comerciales, TikTok no documenta la suya
 * y los spy tools no publican ninguna—, así que un módulo que prometiera «datos
 * de tendencia en tiempo real» estaría raspando o mintiendo.
 *
 * Lo que sí vale, y mucho, es descartar rápido: qué te va a rechazar Meta, qué
 * se rompe en el envío, qué no aguanta el CPA. Eso un modelo lo sabe y lo dice
 * en treinta segundos, y evita quemar presupuesto en un producto imposible.
 *
 * Por eso la interfaz lo etiqueta como juicio y muestra qué modelo lo produjo:
 * un análisis sin autor invita a tratarlo como un hecho.
 */

export type Veredicto = 'BUENO' | 'CON_CUIDADO' | 'EVITAR'

export interface ProductStudy {
  resumen: string
  veredicto: Veredicto
  porQue: string
  riesgos: { titulo: string; detalle: string; gravedad: 'alta' | 'media' | 'baja' }[]
  publico: { quien: string; dolor: string }
  angulos: { titulo: string; detalle: string }[]
  precio: {
    minMxn: number
    maxMxn: number
    razon: string
    margen: string
  }
  /** Modelo que lo produjo. Va a la vista: un juicio sin autor parece un hecho. */
  modelo?: string
}

export const VEREDICTO_LABEL: Record<Veredicto, string> = {
  BUENO: 'Vale la pena intentarlo',
  CON_CUIDADO: 'Se puede, con cuidado',
  EVITAR: 'Yo no lo intentaría',
}

export const VEREDICTO_TONE: Record<Veredicto, 'positive' | 'caution' | 'negative'> = {
  BUENO: 'positive',
  CON_CUIDADO: 'caution',
  EVITAR: 'negative',
}

/**
 * Esquema que se le impone al modelo.
 *
 * Se pide JSON estructurado en vez de texto libre porque un informe en prosa
 * hay que leerlo entero para saber si el veredicto es malo. Con campos, la
 * pantalla puede poner el veredicto arriba y los riesgos ordenados por
 * gravedad, que es como se lee cuando tienes veinte productos que descartar.
 */
export const STUDY_SCHEMA = {
  type: 'object',
  required: ['resumen', 'veredicto', 'porQue', 'riesgos', 'publico', 'angulos', 'precio'],
  properties: {
    resumen: { type: 'string', description: 'Qué es el producto y para quién, en una o dos frases.' },
    veredicto: { type: 'string', enum: ['BUENO', 'CON_CUIDADO', 'EVITAR'] },
    porQue: { type: 'string', description: 'Por qué ese veredicto, en una frase.' },
    riesgos: {
      type: 'array',
      items: {
        type: 'object',
        required: ['titulo', 'detalle', 'gravedad'],
        properties: {
          titulo: { type: 'string' },
          detalle: { type: 'string' },
          gravedad: { type: 'string', enum: ['alta', 'media', 'baja'] },
        },
      },
    },
    publico: {
      type: 'object',
      required: ['quien', 'dolor'],
      properties: { quien: { type: 'string' }, dolor: { type: 'string' } },
    },
    angulos: {
      type: 'array',
      items: {
        type: 'object',
        required: ['titulo', 'detalle'],
        properties: { titulo: { type: 'string' }, detalle: { type: 'string' } },
      },
    },
    precio: {
      type: 'object',
      required: ['minMxn', 'maxMxn', 'razon', 'margen'],
      properties: {
        minMxn: { type: 'number' },
        maxMxn: { type: 'number' },
        razon: { type: 'string' },
        margen: { type: 'string' },
      },
    },
  },
} as const

export interface StudyInput {
  nombre: string
  descripcion?: string
  /** Costo del proveedor en centavos, si se conoce. Ancla el rango de precio. */
  costoCents?: number
  pais: string
  /** El modelo va a mirar la foto además de leer el texto. */
  tieneFoto: boolean
}

/**
 * El encargo.
 *
 * Escrito para un evaluador escéptico, no para un vendedor: pedirle a un modelo
 * que «analice un producto» produce entusiasmo genérico. Lo útil es lo que va a
 * salir mal, así que se le pide explícitamente que sea duro y que el veredicto
 * por defecto sea negativo cuando dude.
 */
export function buildStudyPrompt(input: StudyInput): string {
  const costo = input.costoCents
    ? `Tu costo de proveedor es de ${(input.costoCents / 100).toFixed(2)} MXN por unidad.`
    : 'No se conoce el costo de proveedor; estima el rango con lo que suele costar este tipo de producto.'

  return [
    `Eres un operador de dropshipping con años vendiendo en ${input.pais} por Meta Ads y contra entrega.`,
    `Evalúa este producto con escepticismo. Tu trabajo NO es animar: es evitar que se queme presupuesto.`,
    '',
    `Producto: ${input.nombre}.`,
    input.descripcion ? `Descripción: ${input.descripcion}` : '',
    input.tieneFoto ? 'Mira también la foto adjunta: el producto real es el de la imagen.' : '',
    costo,
    '',
    'Al evaluar, piensa concretamente en:',
    '· Políticas de Meta: salud, estética corporal, adelgazamiento, dispositivos médicos, armas, sexual, antes/después de cuerpos. Si el producto vive en una de esas categorías, dilo: es motivo de rechazo o de cuenta restringida.',
    '· Logística contra entrega: peso y volumen encarecen el flete; lo frágil se rompe; lo caro dispara el rechazo en la puerta; lo que necesita talla o color se devuelve.',
    '· Saturación: si es un producto que lleva años circulando, el CPA ya está caro y hay que decirlo.',
    '· Estacionalidad y si el mercado del país lo entiende sin explicación larga.',
    '',
    'Reglas de salida:',
    '· Sé concreto y breve. Nada de «podría ser interesante»: di qué pasa y por qué.',
    '· Los riesgos van ordenados de mayor a menor gravedad. Si no hay riesgos reales, devuelve una lista vacía en vez de inventarlos.',
    '· El veredicto por defecto ante la duda es CON_CUIDADO, y EVITAR si hay un riesgo alto que no se pueda esquivar.',
    '· El precio en pesos mexicanos, como rango de venta al público defendible en contra entrega.',
    '· Los ángulos deben ser el problema que resuelve, no adjetivos del producto.',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Valida la respuesta del modelo antes de guardarla o mostrarla. */
export function parseStudy(raw: unknown): ProductStudy | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>

  const veredicto = String(o.veredicto ?? '')
  if (!['BUENO', 'CON_CUIDADO', 'EVITAR'].includes(veredicto)) return null
  if (typeof o.resumen !== 'string' || !o.resumen.trim()) return null

  const precio = (o.precio ?? {}) as Record<string, unknown>
  const min = Number(precio.minMxn)
  const max = Number(precio.maxMxn)

  return {
    resumen: o.resumen,
    veredicto: veredicto as Veredicto,
    porQue: typeof o.porQue === 'string' ? o.porQue : '',
    riesgos: Array.isArray(o.riesgos)
      ? o.riesgos
          .filter((r): r is Record<string, string> => Boolean(r) && typeof r === 'object')
          .map((r) => ({
            titulo: String(r.titulo ?? ''),
            detalle: String(r.detalle ?? ''),
            gravedad: (['alta', 'media', 'baja'] as const).includes(r.gravedad as never)
              ? (r.gravedad as 'alta' | 'media' | 'baja')
              : 'media',
          }))
          .filter((r) => r.titulo)
      : [],
    publico: {
      quien: String((o.publico as Record<string, unknown>)?.quien ?? ''),
      dolor: String((o.publico as Record<string, unknown>)?.dolor ?? ''),
    },
    angulos: Array.isArray(o.angulos)
      ? o.angulos
          .filter((a): a is Record<string, string> => Boolean(a) && typeof a === 'object')
          .map((a) => ({ titulo: String(a.titulo ?? ''), detalle: String(a.detalle ?? '') }))
          .filter((a) => a.titulo)
      : [],
    precio: {
      // Un rango invertido o negativo es un modelo confundido, no un precio.
      minMxn: Number.isFinite(min) && min > 0 ? Math.round(min) : 0,
      maxMxn: Number.isFinite(max) && max >= min ? Math.round(max) : 0,
      razon: String(precio.razon ?? ''),
      margen: String(precio.margen ?? ''),
    },
  }
}
