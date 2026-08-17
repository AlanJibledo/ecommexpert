/**
 * Diseños preestablecidos del Estudio Creativo.
 *
 * Cada preset lleva dos cosas que van siempre juntas:
 *
 *  1. `prompt` — la instrucción afinada que se le manda al modelo. No es «haz
 *     una foto bonita»: describe encuadre, luz, lente, fondo y qué NO hacer,
 *     porque los modelos fallan por omisión mucho más que por exceso.
 *
 *  2. `layout` — una descripción geométrica de la composición que la interfaz
 *     usa para dibujar una VISTA PREVIA APROXIMADA con tu propia foto, sin
 *     llamar al modelo. No es el resultado: es dónde va a quedar el producto,
 *     dónde el texto y qué se va a recortar. Suficiente para descartar un
 *     encuadre antes de pagarlo.
 *
 * Los prompts están escritos para dropshipping y no para fotografía de autor:
 * el objetivo es que el producto se reconozca, que el texto se lea en un
 * teléfono a 30 cm y que Meta no rechace el anuncio.
 */

export type PresetCategory = 'producto' | 'prueba' | 'oferta' | 'contexto'

export interface PresetLayout {
  /** Fondo de la vista previa: color plano o degradado en CSS. */
  background: string
  /** Dónde queda la foto del producto, en % del lienzo. */
  product: { x: number; y: number; width: number; height: number }
  /** Cómo encaja la foto en ese hueco. */
  fit: 'cover' | 'contain'
  /** Bloques de texto de la vista previa. */
  text: {
    slot: 'hook' | 'support' | 'price' | 'badge'
    x: number
    y: number
    width: number
    align: 'left' | 'center' | 'right'
    size: number
    weight: 400 | 600 | 800
    /** `invert` pinta claro sobre oscuro. */
    tone: 'ink' | 'invert' | 'accent'
  }[]
  /** Segunda foto, para antes/después y comparativas. */
  secondary?: { x: number; y: number; width: number; height: number }
  /** Línea divisoria de la vista previa. */
  divider?: { x: number }
}

export interface CreativePreset {
  key: string
  label: string
  category: PresetCategory
  /** Para qué sirve y cuándo usarlo. */
  description: string
  /** Cuándo NO usarlo. Evita que se elija el bonito en vez del que convierte. */
  avoidWhen: string
  /** ¿Necesita un segundo elemento (foto de antes, competidor)? */
  needsSecondImage?: boolean
  /** Textos que pide el diseño. */
  fields: { slot: 'hook' | 'support' | 'price' | 'badge'; label: string; placeholder: string; required: boolean }[]
  layout: PresetLayout
  /** Instrucción para el modelo. Recibe el contexto ya resuelto. */
  prompt: (ctx: PresetPromptContext) => string
}

export interface PresetPromptContext {
  productName: string
  productDescription?: string | null
  hook?: string
  support?: string
  price?: string
  badge?: string
  country: string
  language: string
  palette: string
  hasReference: boolean
}

/**
 * Instrucciones que se aplican a TODOS los presets, pase lo que pase.
 *
 * ── Por qué el recorte se pide explícitamente ───────────────────────────────
 *
 * Con una imagen de referencia, el modelo la trata como el punto de partida de
 * una EDICIÓN: si nadie le dice que tire el fondo, conserva la mesa, la mano,
 * la marca de agua y el collage de catálogo que traía la foto del proveedor, y
 * se limita a retocar alrededor. Decir «fondo liso» describe el destino pero no
 * ordena deshacerse del origen, y el resultado es la foto de siempre con otra
 * luz.
 *
 * Así que se ordena en dos tiempos —quita el fondo, luego coloca el producto en
 * la escena nueva— y se limita la limpieza a suciedad y ruido, nunca a la forma
 * ni al color: el cliente recibe el objeto físico y tiene que reconocerlo.
 */
export function guardrails(ctx: PresetPromptContext): string {
  return [
    ctx.hasReference
      ? [
          'Usa el producto de la imagen de referencia EXACTAMENTE como es: no cambies su forma, color, proporciones, materiales, logotipos ni texto impreso. Es un producto físico real que se le enviará al cliente y debe ser reconocible como el mismo objeto.',
          'Extrae ÚNICAMENTE el producto y descarta por completo el fondo original de esa foto, junto con cualquier mano, maniquí, mesa, superficie, marca de agua, texto, precio, collage, viñeta o borde de catálogo que lo acompañe.',
          'Recorta por la silueta real, con bordes limpios y sin halo: respeta partes translúcidas, cables, correas, asas y detalles finos en vez de comérselos.',
          'Limpia polvo, pelusa, huellas, reflejos sucios, ruido de compresión y dominantes de color de la foto original. Limpiar es quitar suciedad de la toma, no rediseñar el objeto.',
          'Vuelve a iluminar el producto para que encaje con la escena que se describe abajo, con sombra propia coherente con esa luz.',
        ].join(' ')
      : `Producto: ${ctx.productName}. Represéntalo de forma realista y verosímil.`,
    `Personas, ropa y entornos coherentes con ${ctx.country}: rasgos latinoamericanos, no estadounidenses ni europeos.`,
    'Sin marcas de agua, sin logotipos ajenos, sin collage, sin bordes, sin texto adicional al indicado.',
    'Nada de manos ni dedos deformes, nada de texto ilegible o inventado.',
  ].join(' ')
}

/** Guarda de composición: sin esto, los recortes decapitan el producto. */
export const COMPOSITION_GUARD =
  'Composición: encuadre vertical 2:3 con el sujeto y cualquier texto dentro del 70% central, ' +
  'dejando margen limpio arriba y abajo. La imagen se recortará después a 1:1, 4:5 y 9:16 y ' +
  'nada importante debe quedar fuera.'

const textOf = (label: string, value: string | undefined, language: string) =>
  value
    ? `Incluye este ${label} sobre la imagen, en ${language}, corto y perfectamente legible: "${value}". Tipografía sans-serif gruesa con alto contraste contra el fondo.`
    : ''

export const PRESETS: CreativePreset[] = [
  // ── Producto ──────────────────────────────────────────────────────────────
  {
    key: 'studio_clean',
    label: 'Estudio limpio',
    category: 'producto',
    description:
      'El producto solo, sobre fondo liso, con luz suave. Es la base del catálogo y la que mejor aguanta cualquier recorte.',
    avoidWhen: 'No convierte bien en frío: no comunica para qué sirve ni quién lo usa.',
    fields: [{ slot: 'hook', label: 'Gancho (opcional)', placeholder: 'Adiós al dolor de espalda', required: false }],
    layout: {
      background: 'linear-gradient(160deg, #f2efe9, #e4dfd5)',
      product: { x: 15, y: 18, width: 70, height: 58 },
      fit: 'contain',
      text: [{ slot: 'hook', x: 10, y: 82, width: 80, align: 'center', size: 7, weight: 800, tone: 'ink' }],
    },
    prompt: (c) =>
      [
        guardrails(c),
        `Fotografía de producto en estudio. Fondo liso ${c.palette}, sin objetos ni texturas que compitan.`,
        'Iluminación difusa de tres puntos, sombra corta y suave debajo del producto para que se asiente.',
        'Lente equivalente a 85 mm, producto centrado y completo, sin recortarse por ningún borde.',
        textOf('gancho', c.hook, c.language),
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
  {
    key: 'macro_detail',
    label: 'Detalle macro',
    category: 'producto',
    description:
      'Primer plano del material, la costura o el acabado. Mata la objeción de «se ve barato» sin decir una palabra.',
    avoidWhen: 'Inútil como primer contacto: quien no sabe qué es el producto no entiende qué está viendo.',
    fields: [
      { slot: 'support', label: 'Qué destacar', placeholder: 'Costura reforzada', required: false },
    ],
    layout: {
      background: '#1c1b19',
      product: { x: 0, y: 0, width: 100, height: 78 },
      fit: 'cover',
      text: [{ slot: 'support', x: 8, y: 84, width: 84, align: 'left', size: 6, weight: 600, tone: 'invert' }],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Primer plano macro que muestra el material, la textura y el acabado del producto con nitidez extrema en el punto de enfoque.',
        'Profundidad de campo corta, luz lateral rasante que revela el relieve.',
        c.support ? `El detalle que debe quedar clarísimo: ${c.support}.` : '',
        textOf('rótulo', c.support, c.language),
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },

  // ── Contexto de uso ───────────────────────────────────────────────────────
  {
    key: 'lifestyle_use',
    label: 'En uso, escena real',
    category: 'contexto',
    description:
      'Una persona real usándolo en su casa o su trabajo. El formato que mejor explica para qué sirve en frío.',
    avoidWhen: 'Si el producto es pequeño se pierde en la escena; combínalo con un detalle macro.',
    fields: [
      { slot: 'hook', label: 'Gancho', placeholder: 'Por fin puedo trabajar sin dolor', required: true },
    ],
    layout: {
      background: '#e8e3d9',
      product: { x: 0, y: 0, width: 100, height: 70 },
      fit: 'cover',
      text: [{ slot: 'hook', x: 8, y: 75, width: 84, align: 'left', size: 8, weight: 800, tone: 'ink' }],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Fotografía de estilo de vida: una persona real usando el producto en un entorno cotidiano y creíble, no un set publicitario.',
        'Luz natural de ventana, hora dorada suave, ambiente con algo de desorden humano.',
        'La persona interactúa de verdad con el producto y el producto es el punto focal.',
        textOf('gancho', c.hook, c.language),
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
  {
    key: 'ugc_phone',
    label: 'UGC casero',
    category: 'prueba',
    description:
      'Parece la foto que mandó un cliente por WhatsApp. Es el formato que más rinde en frío porque no se lee como anuncio.',
    avoidWhen: 'Si tu marca vende premium, esta estética la abarata.',
    fields: [
      { slot: 'hook', label: 'Comentario del cliente', placeholder: 'Llegó en 3 días y funciona', required: false },
    ],
    layout: {
      background: '#d9d4c9',
      product: { x: 0, y: 0, width: 100, height: 100 },
      fit: 'cover',
      text: [{ slot: 'hook', x: 8, y: 78, width: 84, align: 'left', size: 6, weight: 600, tone: 'invert' }],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Foto casera tomada con teléfono por un cliente común: luz irregular de casa, encuadre ligeramente torcido, grano y textura realistas.',
        'Nada de aspecto publicitario, nada de iluminación de estudio, nada de composición perfecta.',
        'Debe parecer una foto real enviada por WhatsApp, no una campaña.',
        textOf('comentario', c.hook, c.language),
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },

  // ── Prueba ────────────────────────────────────────────────────────────────
  {
    key: 'before_after',
    label: 'Antes y después',
    category: 'prueba',
    description:
      'Dos mitades que contrastan la situación con y sin el producto. El formato de mayor conversión cuando el beneficio es visible.',
    avoidWhen:
      'Meta lo rechaza en salud y estética corporal. Úsalo sólo cuando el cambio sea de objetos, no de cuerpos.',
    needsSecondImage: false,
    fields: [
      { slot: 'hook', label: 'Etiqueta izquierda', placeholder: 'ANTES', required: true },
      { slot: 'support', label: 'Etiqueta derecha', placeholder: 'DESPUÉS', required: true },
    ],
    layout: {
      background: '#efece5',
      product: { x: 50, y: 0, width: 50, height: 88 },
      secondary: { x: 0, y: 0, width: 50, height: 88 },
      fit: 'cover',
      divider: { x: 50 },
      text: [
        { slot: 'hook', x: 2, y: 90, width: 46, align: 'center', size: 6, weight: 800, tone: 'ink' },
        { slot: 'support', x: 52, y: 90, width: 46, align: 'center', size: 6, weight: 800, tone: 'accent' },
      ],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Composición dividida en dos mitades verticales exactas, separadas por una línea limpia.',
        'Izquierda: la situación SIN el producto, con el problema visible. Derecha: la misma escena CON el producto, resuelto.',
        'Mismo encuadre, misma luz y mismo ángulo en ambas mitades: lo único que cambia es el problema.',
        'No representes cuerpos ni transformaciones físicas de personas: sólo objetos, espacios o resultados materiales.',
        c.hook && c.support
          ? `Rotula la mitad izquierda "${c.hook}" y la derecha "${c.support}", en ${c.language}, legibles y grandes.`
          : '',
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
  {
    key: 'comparison',
    label: 'Comparativa',
    category: 'prueba',
    description:
      'Tu producto junto a la alternativa que reemplaza, a la misma escala. Funciona cuando la ventaja se ve.',
    avoidWhen: 'No menciones marcas de la competencia: es motivo de rechazo y de carta legal.',
    fields: [
      { slot: 'hook', label: 'Etiqueta de la alternativa', placeholder: 'Lo de siempre', required: true },
      { slot: 'support', label: 'Etiqueta de tu producto', placeholder: 'Con el nuestro', required: true },
    ],
    layout: {
      background: '#f2efe9',
      product: { x: 52, y: 8, width: 44, height: 70 },
      secondary: { x: 4, y: 12, width: 40, height: 62 },
      fit: 'contain',
      text: [
        { slot: 'hook', x: 4, y: 80, width: 40, align: 'center', size: 5, weight: 600, tone: 'ink' },
        { slot: 'support', x: 52, y: 80, width: 44, align: 'center', size: 6, weight: 800, tone: 'accent' },
      ],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'El producto junto a la alternativa común que reemplaza, ambos a la misma escala y con la misma luz.',
        'El producto va a la derecha y claramente destacado: más nítido, mejor iluminado, en primer plano.',
        'La alternativa es genérica y sin marca reconocible.',
        c.hook && c.support
          ? `Rotula la alternativa "${c.hook}" y el producto "${c.support}", en ${c.language}.`
          : '',
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },

  // ── Oferta ────────────────────────────────────────────────────────────────
  {
    key: 'offer_price',
    label: 'Oferta con precio',
    category: 'oferta',
    description:
      'Producto con el precio y la promesa en grande. Para remarketing, donde ya saben qué es y falta el empujón.',
    avoidWhen: 'En frío rinde mal: el precio sin contexto sólo compite por ser barato.',
    fields: [
      { slot: 'hook', label: 'Promesa', placeholder: 'Envío gratis hoy', required: true },
      { slot: 'price', label: 'Precio', placeholder: '$599', required: true },
      { slot: 'badge', label: 'Sello (opcional)', placeholder: 'Pago contra entrega', required: false },
    ],
    layout: {
      background: 'linear-gradient(170deg, #1f2933, #0f1620)',
      product: { x: 18, y: 8, width: 64, height: 50 },
      fit: 'contain',
      text: [
        { slot: 'hook', x: 8, y: 62, width: 84, align: 'center', size: 7, weight: 800, tone: 'invert' },
        { slot: 'price', x: 8, y: 73, width: 84, align: 'center', size: 13, weight: 800, tone: 'accent' },
        { slot: 'badge', x: 8, y: 90, width: 84, align: 'center', size: 4.5, weight: 600, tone: 'invert' },
      ],
    },
    prompt: (c) =>
      [
        guardrails(c),
        `Anuncio de oferta: el producto recortado sobre un fondo ${c.palette} con degradado sutil y un halo de luz detrás que lo separe.`,
        'Estética comercial limpia, sin estrellas ni explosiones ni elementos de saldo.',
        textOf('titular', c.hook, c.language),
        c.price
          ? `Muestra el precio "${c.price}" en el tamaño más grande de la composición, perfectamente legible.`
          : '',
        c.badge ? `Añade un sello discreto con el texto "${c.badge}".` : '',
        'No inventes descuentos, porcentajes ni precios tachados que no se hayan indicado.',
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
  {
    key: 'bundle_kit',
    label: 'Kit completo',
    category: 'oferta',
    description:
      'Todo lo que incluye el paquete, ordenado y visible. Sube el ticket promedio mostrando que se llevan más.',
    avoidWhen: 'Si sólo vendes una unidad, prometer un kit es publicidad engañosa.',
    fields: [
      { slot: 'hook', label: 'Qué incluye', placeholder: 'Incluye 3 accesorios', required: true },
    ],
    layout: {
      background: '#f5f2ec',
      product: { x: 10, y: 12, width: 80, height: 62 },
      fit: 'contain',
      text: [{ slot: 'hook', x: 8, y: 80, width: 84, align: 'center', size: 6.5, weight: 800, tone: 'ink' }],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Composición cenital tipo flat lay: el producto principal y sus accesorios ordenados sobre una superficie clara, con separación entre piezas.',
        'Luz suave y uniforme, sombras mínimas, todo perfectamente identificable.',
        'No añadas accesorios que no existan en la referencia.',
        textOf('titular', c.hook, c.language),
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
  {
    key: 'testimonial',
    label: 'Testimonio',
    category: 'prueba',
    description:
      'Cita de cliente sobre la foto del producto. Prueba social directa, la palanca más fuerte en contra entrega.',
    avoidWhen: 'No inventes testimonios: usa sólo frases que un cliente real te haya dicho.',
    fields: [
      { slot: 'hook', label: 'Frase del cliente', placeholder: 'Pagué al recibirlo, todo bien', required: true },
      { slot: 'support', label: 'Quién lo dice', placeholder: 'María, Guadalajara', required: false },
    ],
    layout: {
      background: '#ece7dd',
      product: { x: 0, y: 0, width: 100, height: 62 },
      fit: 'cover',
      text: [
        { slot: 'hook', x: 8, y: 68, width: 84, align: 'left', size: 6.5, weight: 600, tone: 'ink' },
        { slot: 'support', x: 8, y: 89, width: 84, align: 'left', size: 4.5, weight: 400, tone: 'ink' },
      ],
    },
    prompt: (c) =>
      [
        guardrails(c),
        'Foto del producto en uso, con aspecto natural y cercano, dejando la mitad inferior más despejada para el texto.',
        textOf('testimonio entrecomillado', c.hook, c.language),
        c.support ? `Debajo, en letra más pequeña, la atribución "${c.support}".` : '',
        'No añadas estrellas de calificación ni logotipos de plataformas de reseñas.',
        COMPOSITION_GUARD,
      ]
        .filter(Boolean)
        .join(' '),
  },
]

export const PRESET_BY_KEY = new Map(PRESETS.map((p) => [p.key, p]))

export const CATEGORY_LABEL: Record<PresetCategory, string> = {
  producto: 'Producto',
  contexto: 'En contexto',
  prueba: 'Prueba social',
  oferta: 'Oferta',
}

/** Paletas de fondo que el usuario elige y viajan al prompt. */
export const PALETTES = [
  { key: 'neutral', label: 'Neutro cálido', css: 'linear-gradient(160deg,#f2efe9,#e4dfd5)', prompt: 'beige cálido muy claro' },
  { key: 'white', label: 'Blanco limpio', css: '#fbfbfa', prompt: 'blanco puro de estudio' },
  { key: 'dark', label: 'Oscuro premium', css: 'linear-gradient(170deg,#1f2933,#0f1620)', prompt: 'gris carbón profundo' },
  { key: 'warm', label: 'Terracota', css: 'linear-gradient(160deg,#e8d5c4,#d4a88a)', prompt: 'terracota suave' },
  { key: 'cool', label: 'Azul frío', css: 'linear-gradient(160deg,#dde6f0,#b8cbe0)', prompt: 'azul grisáceo frío' },
  { key: 'green', label: 'Verde salvia', css: 'linear-gradient(160deg,#dfe6dc,#b9c7b3)', prompt: 'verde salvia apagado' },
] as const

export type PaletteKey = (typeof PALETTES)[number]['key']
