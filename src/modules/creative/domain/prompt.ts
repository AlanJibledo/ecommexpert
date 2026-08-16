import { PALETTES, PRESET_BY_KEY, type PresetPromptContext } from './presets'

/**
 * Construcción de prompts. Lógica pura: sin red, sin base de datos, testeable.
 *
 * Tres reglas que se aplican SIEMPRE, aunque el usuario escriba otra cosa:
 *
 *  1. Fidelidad del producto. El objeto de la foto de referencia no se modifica:
 *     ni color, ni forma, ni logo. Un creativo que muestra algo distinto de lo
 *     que llega en la caja destruye la tasa de entrega en COD y provoca
 *     rechazos de Meta por publicidad engañosa.
 *  2. Guarda de composición. El sujeto y el texto van centrados con margen, para
 *     que los recortes a 1:1, 4:5 y 9:16 no corten nada importante.
 *  3. Sin claims médicos ni promesas absolutas. Meta rechaza "cura", "elimina el
 *     100%", "resultados garantizados"; se filtran antes de mandar el prompt.
 */

export type CreativeStyle =
  | 'studio'
  | 'lifestyle'
  | 'ugc'
  | 'before_after'
  | 'detail'
  | 'comparison'

export const STYLE_LABEL: Record<CreativeStyle, string> = {
  studio: 'Estudio limpio',
  lifestyle: 'En uso, escena real',
  ugc: 'UGC casero (parece foto de cliente)',
  before_after: 'Antes y después',
  detail: 'Detalle macro',
  comparison: 'Comparativa contra la alternativa',
}

const STYLE_DIRECTION: Record<CreativeStyle, string> = {
  studio:
    'fotografía de producto en estudio, fondo liso de color sólido suave, iluminación difusa de tres puntos, sombra corta y natural',
  lifestyle:
    'fotografía de estilo de vida: el producto siendo usado por una persona real en un entorno cotidiano latinoamericano, luz natural de ventana',
  ugc: 'foto casera tomada con teléfono por un cliente común: luz irregular, encuadre imperfecto, textura realista, nada de aspecto publicitario',
  before_after:
    'composición dividida en dos mitades verticales que contrastan la situación sin el producto y con el producto, mismo encuadre y misma luz en ambas',
  detail:
    'primer plano macro que muestra el material, la costura y el acabado del producto con profundidad de campo corta',
  comparison:
    'el producto junto a la alternativa común que reemplaza, ambos a la misma escala, el producto claramente destacado',
}

/** Frases que Meta rechaza. Se eliminan del texto libre antes de armar el prompt. */
const BANNED = [
  /\bcura\b/gi,
  /\bcurar\b/gi,
  /\bmilagros[oa]s?\b/gi,
  /\b100\s*%\s*(efectiv|garantizad)\w*/gi,
  /\bresultados garantizados\b/gi,
  /\belimina (el|la) \w+ (para siempre|definitivamente)\b/gi,
]

export function sanitizeClaims(text: string): { clean: string; removed: string[] } {
  const removed: string[] = []
  let clean = text
  for (const pattern of BANNED) {
    const matches = text.match(pattern)
    if (matches) removed.push(...matches)
    clean = clean.replace(pattern, '')
  }
  return { clean: clean.replace(/\s{2,}/g, ' ').trim(), removed }
}

export interface PromptInput {
  productName: string
  productDescription?: string | null
  style: CreativeStyle
  angle: string
  hook?: string
  country: string
  language: string
  hasReference: boolean
}

export function buildImagePrompt(input: PromptInput): { prompt: string; warnings: string[] } {
  const warnings: string[] = []
  const angle = sanitizeClaims(input.angle)
  const hook = input.hook ? sanitizeClaims(input.hook) : null
  if (angle.removed.length) warnings.push(`Se quitó del ángulo: ${angle.removed.join(', ')}`)
  if (hook?.removed.length) warnings.push(`Se quitó del gancho: ${hook.removed.join(', ')}`)

  const parts: string[] = []

  parts.push(
    input.hasReference
      ? `Usa el producto de la imagen de referencia EXACTAMENTE como es. No cambies su forma, color, proporciones, materiales, logotipos ni texto impreso. Es un producto físico real que se le enviará al cliente.`
      : `Producto: ${input.productName}. Represéntalo de forma realista y verosímil.`,
  )

  parts.push(`Estilo visual: ${STYLE_DIRECTION[input.style]}.`)
  parts.push(`Ángulo de venta a comunicar visualmente: ${angle.clean}.`)
  if (input.productDescription) {
    parts.push(`Contexto del producto: ${input.productDescription.slice(0, 400)}.`)
  }

  if (hook?.clean) {
    parts.push(
      `Incluye este texto sobre la imagen, corto, legible y bien escrito en ${input.language}: "${hook.clean}". ` +
        `Tipografía sans-serif gruesa con buen contraste. Nada de letras deformadas ni palabras inventadas.`,
    )
  }

  parts.push(
    `Personas y entorno coherentes con ${input.country}: rasgos, ropa y espacios latinoamericanos, no estadounidenses.`,
  )

  // Guarda de composición: sin esto, los recortes decapitan el producto.
  parts.push(
    `Composición: encuadre vertical 2:3 con el sujeto y cualquier texto centrados dentro del 70% central de la imagen, ` +
      `dejando margen limpio arriba y abajo. La imagen se recortará después a 1:1, 4:5 y 9:16 y nada importante debe quedar fuera.`,
  )

  parts.push(`Sin marcas de agua, sin bordes, sin collage, sin texto adicional al indicado.`)

  return { prompt: parts.join(' '), warnings }
}

export interface VideoPromptInput {
  productName: string
  style: CreativeStyle
  angle: string
  durationSeconds: number
  country: string
}

export function buildVideoPrompt(input: VideoPromptInput): { prompt: string; warnings: string[] } {
  const angle = sanitizeClaims(input.angle)
  const warnings = angle.removed.length ? [`Se quitó del ángulo: ${angle.removed.join(', ')}`] : []

  const prompt = [
    `Video publicitario vertical de ${input.durationSeconds} segundos para ${input.productName}.`,
    `Parte de la imagen inicial y anímala manteniendo el producto idéntico: no lo transformes ni lo sustituyas.`,
    `Movimiento de cámara sutil (acercamiento lento o paneo corto) y micro-movimiento natural de la escena.`,
    `Estilo: ${STYLE_DIRECTION[input.style]}.`,
    `Idea a transmitir: ${angle.clean}.`,
    `Ambiente y personas coherentes con ${input.country}.`,
    `Sin texto sobreimpreso, sin logotipos ajenos, sin cortes bruscos.`,
  ].join(' ')

  return { prompt, warnings }
}


// ─────────────────────────────────────────────────────────────────────────────
// Prompts desde diseño preestablecido
// ─────────────────────────────────────────────────────────────────────────────

export interface PresetPromptInput {
  presetKey: string
  productName: string
  productDescription?: string | null
  hook?: string
  support?: string
  price?: string
  badge?: string
  paletteKey: string
  country: string
  language: string
  hasReference: boolean
}

/**
 * Construye el prompt de un diseño preestablecido.
 *
 * El texto libre que escribe el usuario pasa SIEMPRE por el filtro de claims
 * prohibidos antes de llegar al modelo: un «cura el dolor» escrito sin pensar
 * en el gancho es motivo de rechazo del anuncio, y es mejor quitarlo aquí y
 * avisar que descubrirlo cuando Meta bloquee la cuenta.
 */
export function buildPresetPrompt(input: PresetPromptInput): {
  prompt: string
  warnings: string[]
  presetLabel: string
} {
  const preset = PRESET_BY_KEY.get(input.presetKey)
  if (!preset) throw new Error(`Diseño desconocido: "${input.presetKey}"`)

  const warnings: string[] = []
  const clean = (label: string, value?: string) => {
    if (!value) return undefined
    const result = sanitizeClaims(value)
    if (result.removed.length) {
      warnings.push(`Se quitó de "${label}": ${result.removed.join(', ')}`)
    }
    return result.clean || undefined
  }

  const palette = PALETTES.find((p) => p.key === input.paletteKey) ?? PALETTES[0]

  const context: PresetPromptContext = {
    productName: input.productName,
    productDescription: input.productDescription,
    hook: clean('gancho', input.hook),
    support: clean('texto de apoyo', input.support),
    price: input.price,
    badge: clean('sello', input.badge),
    country: input.country,
    language: input.language,
    palette: palette.prompt,
    hasReference: input.hasReference,
  }

  return { prompt: preset.prompt(context), warnings, presetLabel: preset.label }
}
