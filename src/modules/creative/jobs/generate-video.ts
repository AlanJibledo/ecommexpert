import { db } from '@/core/db'
import { readCredential } from '@/core/credentials/service'
import { enqueue } from '@/core/jobs/queue'
import { getStorage } from '@/core/ports/local-storage'
import { assertBudget, recordUsage } from '@/core/usage/budget'
import { buildVideoPrompt, type CreativeStyle } from '../domain/prompt'
import { isLiveMode, videoProvider } from '../providers'

/**
 * Generación de video en dos jobs.
 *
 * `start` encola el trabajo en el proveedor y guarda el handle. `poll` consulta
 * y, si sigue corriendo, se re-encola a sí mismo 20 segundos después. Nunca hay
 * un proceso esperando: la cola es el temporizador.
 *
 * El costo se registra al ENCOLAR, no al recibir el video. La mayoría de las
 * pasarelas cobran el trabajo aunque el resultado no se descargue, y un tope de
 * gasto que sólo cuenta lo exitoso no protege de nada.
 */

const POLL_DELAY_MS = 20_000

export interface StartVideoPayload {
  generationId: string
}

export interface PollVideoPayload {
  generationId: string
}

export async function startVideoJob(payload: StartVideoPayload): Promise<{ handle: string }> {
  const generation = await db.generation.findUnique({
    where: { id: payload.generationId },
    include: { brief: true, product: true },
  })
  if (!generation) throw new Error(`No existe la generación ${payload.generationId}`)

  const params = generation.params as {
    style?: CreativeStyle
    durationSeconds?: number
    sourceAssetId?: string
  }
  const duration = params.durationSeconds ?? 5

  await db.generation.update({ where: { id: generation.id }, data: { status: 'RUNNING' } })

  const provider = videoProvider(generation.provider)
  const creds = (await readCredential(generation.orgId, provider.key)) ?? {}

  const perSecond = Number(creds.costPerSecondCents ?? 12)
  await assertBudget(generation.orgId, isLiveMode() ? Math.round(perSecond * duration) : 0)

  // Imagen inicial: un creativo ya generado, o la foto del producto.
  let image: { data: Buffer; mimeType: string } | undefined
  if (params.sourceAssetId) {
    const asset = await db.asset.findUnique({ where: { id: params.sourceAssetId } })
    if (asset) {
      image = { data: await getStorage().get(asset.storageKey), mimeType: asset.mimeType }
    }
  }

  const { prompt } = buildVideoPrompt({
    productName: generation.product?.name ?? 'producto',
    style: params.style ?? 'lifestyle',
    angle: generation.brief?.angle ?? 'beneficio principal del producto',
    durationSeconds: duration,
    country: generation.brief?.targetCountry ?? 'MX',
  })

  const handle = await provider.start(
    { prompt, image, durationSeconds: duration, aspect: '9:16' },
    creds,
  )

  await recordUsage({
    orgId: generation.orgId,
    moduleId: 'creative',
    provider: provider.key,
    model: handle.model,
    units: duration,
    costCents: handle.estimatedCostCents,
    refType: 'generation',
    refId: generation.id,
  })

  await db.generation.update({
    where: { id: generation.id },
    data: {
      model: handle.model,
      costCents: handle.estimatedCostCents,
      params: { ...params, prompt, handle: handle.externalJobId } as never,
    },
  })

  await enqueue({
    type: 'creative.generate.video.poll',
    orgId: generation.orgId,
    payload: { generationId: generation.id } satisfies PollVideoPayload,
    runAt: new Date(Date.now() + POLL_DELAY_MS),
    maxAttempts: 40,
  })

  return { handle: handle.externalJobId }
}

export async function pollVideoJob(
  payload: PollVideoPayload,
): Promise<{ status: string; assetId?: string }> {
  const generation = await db.generation.findUnique({ where: { id: payload.generationId } })
  if (!generation) throw new Error(`No existe la generación ${payload.generationId}`)
  if (generation.status === 'SUCCEEDED' || generation.status === 'FAILED') {
    return { status: generation.status } // ya resuelta por otro intento
  }

  const params = generation.params as { handle?: string }
  if (!params.handle) throw new Error('La generación de video no tiene handle del proveedor')

  const provider = videoProvider(generation.provider)
  const creds = (await readCredential(generation.orgId, provider.key)) ?? {}

  const result = await provider.poll(
    {
      externalJobId: params.handle,
      model: generation.model,
      estimatedCostCents: generation.costCents,
    },
    creds,
  )

  if (result.status === 'running') {
    await enqueue({
      type: 'creative.generate.video.poll',
      orgId: generation.orgId,
      payload,
      runAt: new Date(Date.now() + POLL_DELAY_MS),
      maxAttempts: 40,
    })
    return { status: 'running' }
  }

  if (result.status === 'failed') {
    await db.generation.update({
      where: { id: generation.id },
      data: { status: 'FAILED', error: result.error.slice(0, 1000) },
    })
    return { status: 'failed' }
  }

  const storage = getStorage()
  const extension = result.mimeType.includes('mp4') ? 'mp4' : 'bin'
  const stored = await storage.put(
    `${generation.orgId}/creative/${generation.id}/video_9_16.${extension}`,
    result.data,
    result.mimeType,
  )

  const asset = await db.asset.create({
    data: {
      orgId: generation.orgId,
      generationId: generation.id,
      kind: 'VIDEO',
      format: 'VIDEO_9_16',
      width: 1080,
      height: 1920,
      mimeType: result.mimeType,
      storageKey: stored.key,
      bytes: stored.bytes,
      sha256: stored.sha256,
    },
  })

  await db.generation.update({ where: { id: generation.id }, data: { status: 'SUCCEEDED' } })
  return { status: 'succeeded', assetId: asset.id }
}
