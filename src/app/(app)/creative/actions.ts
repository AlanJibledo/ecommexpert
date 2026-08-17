'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { requirePermission } from '@/lib/session'
import { enqueue } from '@/core/jobs/queue'
import { STYLE_LABEL, type CreativeStyle } from '@/modules/creative/domain/prompt'
import { PRESET_BY_KEY } from '@/modules/creative/domain/presets'

/**
 * Encolar una generación.
 *
 * La acción NO genera nada: crea el registro y encola el trabajo. Así la
 * respuesta es inmediata aunque el proveedor tarde dos minutos, y un fallo de
 * red no pierde el encargo — queda en la cola con sus reintentos.
 */

export interface GenerateState {
  ok?: boolean
  message?: string
}

export async function requestGeneration(
  _prev: GenerateState,
  formData: FormData,
): Promise<GenerateState> {
  const session = await requirePermission('creative.generate')

  const productId = String(formData.get('productId') ?? '')
  const angle = String(formData.get('angle') ?? '').trim()
  const hook = String(formData.get('hook') ?? '').trim()
  const style = String(formData.get('style') ?? 'lifestyle') as CreativeStyle
  const kind = String(formData.get('kind') ?? 'IMAGE') as 'IMAGE' | 'VIDEO'

  if (!productId) return { ok: false, message: 'Elige un producto.' }
  if (!angle) return { ok: false, message: 'Escribe el ángulo de venta.' }
  if (!STYLE_LABEL[style]) return { ok: false, message: 'Estilo no reconocido.' }

  const product = await db.product.findFirst({
    where: { id: productId, orgId: session.org.id },
    select: { id: true },
  })
  if (!product) return { ok: false, message: 'Ese producto no es de tu organización.' }

  const brief = await db.creativeBrief.create({
    data: {
      orgId: session.org.id,
      productId: product.id,
      angle,
      hooks: hook ? [hook] : [],
      createdBy: session.user.id,
    },
  })

  const providerSetting = await db.orgSetting.findUnique({
    where: {
      orgId_key: {
        orgId: session.org.id,
        key: kind === 'VIDEO' ? 'creative.defaultVideoProvider' : 'creative.defaultImageProvider',
      },
    },
  })
  const provider =
    typeof providerSetting?.value === 'string'
      ? providerSetting.value
      : kind === 'VIDEO'
        ? 'seedance'
        : 'openai'

  const generation = await db.generation.create({
    data: {
      orgId: session.org.id,
      briefId: brief.id,
      productId: product.id,
      kind,
      provider,
      model: 'pendiente',
      params: { style, hook: hook || undefined, durationSeconds: 5 },
      createdBy: session.user.id,
    },
  })

  await enqueue({
    type: kind === 'VIDEO' ? 'creative.generate.video.start' : 'creative.generate.image',
    orgId: session.org.id,
    payload: { generationId: generation.id },
    maxAttempts: 3,
  })

  revalidatePath('/creative')
  return {
    ok: true,
    message:
      kind === 'VIDEO'
        ? 'Video encolado. Tarda unos minutos; la biblioteca se actualiza sola al terminar.'
        : 'Generación encolada. En cuanto termine aparecen los tres formatos.',
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Generación desde un diseño preestablecido
// ─────────────────────────────────────────────────────────────────────────────

export interface PresetGenerationInput {
  /** Imagen subida por el usuario. */
  uploadId?: string
  /** Producto del catálogo, cuando la foto viene de ahí. */
  productId?: string
  /** Instrucción escrita a mano. Es el camino principal desde que el paso 2 es un campo libre. */
  instruction?: string
  presetKey?: string
  paletteKey?: string
  provider: string
  productName?: string
  hook?: string
  support?: string
  price?: string
  badge?: string
  /** Recortes que quieres. Vacío = sólo la maestra. */
  formats?: string[]
}

/** Tope de la instrucción. Más allá, los modelos empiezan a ignorar el final. */
const MAX_INSTRUCTION = 1500

/**
 * Recortes válidos.
 *
 * La lista se valida contra esta constante y no contra el enum entero: el enum
 * incluye MASTER y los formatos de video, y colar cualquiera de ellos aquí haría
 * que el job intentara recortar a un tamaño que no existe.
 */
const CROP_FORMATS = ['SQUARE_1_1', 'PORTRAIT_4_5', 'STORY_9_16'] as const

/**
 * Encola una generación a partir de un diseño preestablecido.
 *
 * Valida el diseño y la pertenencia de la imagen ANTES de crear nada: encolar
 * un trabajo que va a fallar por un id ajeno gasta un intento del worker y
 * ensucia la galería con generaciones muertas.
 */
export async function requestPresetGeneration(
  input: PresetGenerationInput,
): Promise<GenerateState> {
  const session = await requirePermission('creative.generate')

  const instruction = (input.instruction ?? '').trim()
  // El diseño preestablecido sigue existiendo para los encargos ya guardados y
  // para la API; la pantalla dejó de ofrecerlo cuando el paso 2 pasó a ser un
  // campo libre.
  const preset = input.presetKey ? PRESET_BY_KEY.get(input.presetKey) : undefined
  if (input.presetKey && !preset) return { ok: false, message: 'Ese diseño no existe.' }

  if (!instruction && !preset) {
    return { ok: false, message: 'Escribe qué quieres que haga el modelo con tu imagen.' }
  }
  if (instruction.length > MAX_INSTRUCTION) {
    return {
      ok: false,
      message: `La instrucción es muy larga (${instruction.length} caracteres). Máximo ${MAX_INSTRUCTION}: más allá, los modelos empiezan a ignorar el final.`,
    }
  }

  if (!input.uploadId && !input.productId) {
    return { ok: false, message: 'Elige una imagen antes de generar.' }
  }

  // La imagen tiene que ser de tu organización. Sin esta comprobación, un id
  // ajeno pegado a mano generaría creativos con la foto de otro cliente.
  if (input.uploadId) {
    const upload = await db.upload.findFirst({
      where: { id: input.uploadId, orgId: session.org.id },
      select: { id: true },
    })
    if (!upload) return { ok: false, message: 'Esa imagen no es de tu organización.' }
  }

  let productId: string | null = null
  if (input.productId) {
    const product = await db.product.findFirst({
      where: { id: input.productId, orgId: session.org.id },
      select: { id: true },
    })
    if (!product) return { ok: false, message: 'Ese producto no es de tu organización.' }
    productId = product.id
  }

  const missing = (preset?.fields ?? [])
    .filter((f) => f.required && !String(input[f.slot] ?? '').trim())
    .map((f) => f.label)
  if (missing.length) {
    return { ok: false, message: `Este diseño necesita: ${missing.join(', ')}.` }
  }

  // Antes se producían siempre los tres recortes. Ahora se piden, y lo que
  // llegue del cliente se filtra contra la lista blanca en vez de confiarse.
  const formats = (input.formats ?? [...CROP_FORMATS]).filter((f): f is string =>
    (CROP_FORMATS as readonly string[]).includes(f),
  )

  // El brief guarda la intención en texto para poder repetir o comparar después.
  const brief = await db.creativeBrief.create({
    data: {
      orgId: session.org.id,
      productId,
      angle: instruction || input.hook || preset?.label || 'Encargo libre',
      hooks: [input.hook, input.support].filter((v): v is string => Boolean(v)),
      createdBy: session.user.id,
    },
  })

  const generation = await db.generation.create({
    data: {
      orgId: session.org.id,
      briefId: brief.id,
      productId,
      uploadId: input.uploadId ?? null,
      presetKey: preset?.key ?? null,
      kind: 'IMAGE',
      provider: input.provider,
      model: 'pendiente',
      params: {
        instruction: instruction || undefined,
        paletteKey: input.paletteKey,
        productName: input.productName,
        hook: input.hook,
        support: input.support,
        price: input.price,
        badge: input.badge,
        formats,
      },
      createdBy: session.user.id,
    },
  })

  await enqueue({
    type: 'creative.generate.image',
    orgId: session.org.id,
    payload: { generationId: generation.id },
    maxAttempts: 3,
  })

  revalidatePath('/creative')
  revalidatePath('/creative/assets')

  const cuantas = formats.length + 1 // los recortes más la maestra
  return {
    ok: true,
    message: `${preset ? `«${preset.label}»` : 'Encargo'} encolado. Saldrán ${cuantas} ${cuantas === 1 ? 'imagen' : 'imágenes'}: la maestra${formats.length ? ` y ${formats.length} recorte${formats.length === 1 ? '' : 's'}` : ' y ningún recorte'}.`,
  }
}
