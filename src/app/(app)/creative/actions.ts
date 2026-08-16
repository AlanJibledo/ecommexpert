'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/core/db'
import { requirePermission } from '@/lib/session'
import { enqueue } from '@/core/jobs/queue'
import { STYLE_LABEL, type CreativeStyle } from '@/modules/creative/domain/prompt'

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
