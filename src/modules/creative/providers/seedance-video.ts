import {
  ProviderError,
  type VideoHandle,
  type VideoPoll,
  type VideoProvider,
  type VideoRequest,
} from './types'

/**
 * Proveedor de video: Seedance (ByteDance), consumido a través de una pasarela
 * con API de cola tipo fal.ai.
 *
 * Por qué una pasarela y no la API nativa: el acceso directo a Seedance pasa por
 * Volcano Engine/BytePlus con alta y contrato en China continental. Las
 * pasarelas exponen el mismo modelo con una llave y facturación en USD, que es
 * lo que un dropshipper de LATAM puede contratar hoy.
 *
 * El flujo es asíncrono a propósito: un video de 5 segundos tarda entre 40s y
 * varios minutos. `start` encola y devuelve un handle; el worker hace `poll`.
 * Ninguna request web espera por esto.
 *
 * ⚠️ El endpoint y el id del modelo son configurables porque las pasarelas
 * cambian de ruta. Verifica ambos antes de activar el modo real; el `verify()`
 * del manifiesto sirve justo para eso.
 */

const DEFAULT_ENDPOINT = 'https://queue.fal.run/fal-ai/bytedance/seedance/v1/pro/image-to-video'
const DEFAULT_COST_CENTS_PER_SECOND = 12

interface QueueSubmitResponse {
  request_id?: string
  status_url?: string
  response_url?: string
}

interface QueueStatusResponse {
  status?: string
  error?: string
  detail?: string
}

function authHeader(creds: Record<string, string>): Record<string, string> {
  if (!creds.apiKey) throw new ProviderError('Falta apiKey de la pasarela de video', 'seedance', false)
  // fal.ai usa el esquema `Key <token>`; otras pasarelas usan Bearer.
  const scheme = creds.authScheme || 'Key'
  return { Authorization: `${scheme} ${creds.apiKey}`, 'Content-Type': 'application/json' }
}

export const seedanceVideoProvider: VideoProvider = {
  key: 'seedance',
  label: 'Seedance (video)',
  maxDurationSeconds: 12,

  async start(req: VideoRequest, creds: Record<string, string>): Promise<VideoHandle> {
    const endpoint = creds.endpoint || DEFAULT_ENDPOINT
    const duration = Math.min(req.durationSeconds, this.maxDurationSeconds)

    const body: Record<string, unknown> = {
      prompt: req.prompt,
      duration,
      aspect_ratio: req.aspect,
      resolution: creds.resolution || '1080p',
    }
    if (req.image) {
      body.image_url = `data:${req.image.mimeType};base64,${req.image.data.toString('base64')}`
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: authHeader(creds),
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const text = await response.text()
      throw new ProviderError(
        `Pasarela de video ${response.status}: ${text.slice(0, 300)}`,
        'seedance',
        response.status === 429 || response.status >= 500,
      )
    }

    const json = (await response.json()) as QueueSubmitResponse
    const id = json.request_id ?? json.status_url
    if (!id) throw new ProviderError('La pasarela no devolvió un id de trabajo', 'seedance', true)

    const perSecond = Number(creds.costPerSecondCents ?? DEFAULT_COST_CENTS_PER_SECOND)
    return {
      externalJobId: JSON.stringify({
        id: json.request_id,
        statusUrl: json.status_url,
        responseUrl: json.response_url,
      }),
      model: creds.model || 'seedance-1.0-pro',
      estimatedCostCents: Math.round(perSecond * duration),
    }
  },

  async poll(handle: VideoHandle, creds: Record<string, string>): Promise<VideoPoll> {
    const refs = JSON.parse(handle.externalJobId) as {
      id?: string
      statusUrl?: string
      responseUrl?: string
    }
    if (!refs.statusUrl) return { status: 'failed', error: 'Handle de video sin status_url' }

    const statusResponse = await fetch(refs.statusUrl, { headers: authHeader(creds) })
    if (!statusResponse.ok) {
      return { status: 'failed', error: `Consulta de estado devolvió ${statusResponse.status}` }
    }

    const status = (await statusResponse.json()) as QueueStatusResponse
    const state = (status.status ?? '').toUpperCase()

    if (state === 'IN_QUEUE' || state === 'IN_PROGRESS') return { status: 'running' }
    if (state !== 'COMPLETED') {
      return { status: 'failed', error: status.error ?? status.detail ?? `Estado inesperado: ${state}` }
    }

    if (!refs.responseUrl) return { status: 'failed', error: 'Trabajo completado sin response_url' }
    const resultResponse = await fetch(refs.responseUrl, { headers: authHeader(creds) })
    if (!resultResponse.ok) {
      return { status: 'failed', error: `Descarga del resultado devolvió ${resultResponse.status}` }
    }

    const result = (await resultResponse.json()) as { video?: { url?: string } }
    const url = result.video?.url
    if (!url) return { status: 'failed', error: 'El resultado no traía URL de video' }

    const file = await fetch(url)
    if (!file.ok) return { status: 'failed', error: `No se pudo descargar el video (${file.status})` }

    return {
      status: 'succeeded',
      data: Buffer.from(await file.arrayBuffer()),
      mimeType: file.headers.get('content-type') ?? 'video/mp4',
      costCents: handle.estimatedCostCents,
    }
  },
}

export async function verifySeedance(values: Record<string, string>) {
  const endpoint = values.endpoint || DEFAULT_ENDPOINT
  try {
    // Se envía una petición deliberadamente vacía: si la llave es válida, la
    // pasarela responde 422 (falta el prompt); si no lo es, responde 401/403.
    // Así se valida la credencial sin encolar —ni pagar— un video.
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: authHeader(values),
      body: JSON.stringify({}),
    })
    if (response.status === 401 || response.status === 403) {
      return { ok: false, detail: 'La pasarela rechazó la llave.' }
    }
    if (response.status === 404) {
      return { ok: false, detail: `El endpoint "${endpoint}" no existe. Revisa la ruta del modelo.` }
    }
    return {
      ok: true,
      detail: `Llave aceptada por la pasarela (respondió ${response.status} a una petición vacía). No se generó ningún video.`,
    }
  } catch (error) {
    return { ok: false, detail: `No se pudo contactar la pasarela: ${(error as Error).message}` }
  }
}
