import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult } from './types'

/**
 * Proveedor de imágenes de OpenAI (gpt-image-*).
 *
 * Dos endpoints, según haya o no referencia:
 *   · sin referencia → POST /v1/images/generations
 *   · con referencia o máscara → POST /v1/images/edits (multipart)
 *
 * `input_fidelity: high` es lo que hace que el producto de la foto del proveedor
 * llegue intacto al creativo. Sin eso el modelo "reinterpreta" el objeto y
 * terminas anunciando algo que no vas a enviar.
 *
 * Portado de raptor (server/provider/openai.js), ahora con credenciales por
 * organización y contabilidad de costo.
 */

const API = 'https://api.openai.com/v1'

/**
 * Costo por imagen en centavos de USD, por modelo y calidad.
 *
 * ⚠️ Esta tabla es una ESTIMACIÓN para el tope de gasto, no una factura. Los
 * precios de OpenAI cambian; verifícalos en platform.openai.com/docs/pricing
 * antes de activar el modo real y ajusta aquí. Subestimar aquí significa que el
 * tope de gasto protege menos de lo que promete.
 */
const COST_TABLE: Record<string, Record<string, number>> = {
  'gpt-image-1': { low: 2, medium: 4, high: 17 },
  'gpt-image-1-mini': { low: 1, medium: 2, high: 6 },
}

function costOf(model: string, quality: string): number {
  return COST_TABLE[model]?.[quality] ?? COST_TABLE['gpt-image-1'].high
}

/** El modelo sólo produce estos tamaños; el recorte exacto lo hace sharp después. */
function nearestNativeSize(width: number, height: number): string {
  const ratio = width / height
  if (ratio > 1.2) return '1536x1024'
  if (ratio < 0.85) return '1024x1536'
  return '1024x1024'
}

async function readError(response: Response, provider: string): Promise<never> {
  const body = await response.text()
  const retryable = response.status === 429 || response.status >= 500
  let detail = body.slice(0, 300)
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } }
    if (parsed.error?.message) detail = parsed.error.message
  } catch {
    /* el cuerpo no era JSON; se usa tal cual */
  }
  throw new ProviderError(`OpenAI ${response.status}: ${detail}`, provider, retryable)
}

export const openAiImageProvider: ImageProvider = {
  key: 'openai',
  label: 'OpenAI · gpt-image',
  nativeSizes: [
    { width: 1024, height: 1024 },
    { width: 1024, height: 1536 },
    { width: 1536, height: 1024 },
  ],
  supportsReference: true,
  supportsMask: true,

  async generate(req: ImageRequest, creds: Record<string, string>): Promise<ImageResult> {
    const started = Date.now()
    const apiKey = creds.apiKey
    if (!apiKey) throw new ProviderError('Falta apiKey de OpenAI', 'openai', false)

    const model = creds.imageModel || 'gpt-image-1'
    const quality = req.fidelity === 'high' ? 'high' : 'medium'
    const size = nearestNativeSize(req.width, req.height)

    let response: Response

    if (req.reference || req.mask) {
      const form = new FormData()
      form.append('model', model)
      form.append('prompt', req.prompt)
      form.append('size', size)
      form.append('quality', quality)
      form.append('n', '1')
      if (req.fidelity === 'high' && !model.includes('mini')) {
        form.append('input_fidelity', 'high')
      }
      if (req.reference) {
        form.append(
          'image',
          new Blob([new Uint8Array(req.reference.data)], { type: req.reference.mimeType }),
          'reference.png',
        )
      }
      if (req.mask) {
        form.append('mask', new Blob([new Uint8Array(req.mask)], { type: 'image/png' }), 'mask.png')
      }
      response = await fetch(`${API}/images/edits`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      })
    } else {
      response = await fetch(`${API}/images/generations`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: req.prompt, size, quality, n: 1 }),
      })
    }

    if (!response.ok) await readError(response, 'openai')

    const json = (await response.json()) as { data?: { b64_json?: string }[] }
    const b64 = json.data?.[0]?.b64_json
    if (!b64) throw new ProviderError('OpenAI no devolvió imagen', 'openai', true)

    return {
      data: Buffer.from(b64, 'base64'),
      mimeType: 'image/png',
      model,
      costCents: costOf(model, quality),
      latencyMs: Date.now() - started,
    }
  },
}

/** Verificación barata para el botón "Probar conexión": lista modelos, no genera nada. */
export async function verifyOpenAi(values: Record<string, string>) {
  try {
    const response = await fetch(`${API}/models`, {
      headers: { Authorization: `Bearer ${values.apiKey}` },
    })
    if (response.status === 401) return { ok: false, detail: 'La llave fue rechazada (401).' }
    if (!response.ok) return { ok: false, detail: `OpenAI respondió ${response.status}.` }
    return { ok: true, detail: 'Llave válida. No se generó ninguna imagen en la prueba.' }
  } catch (error) {
    return { ok: false, detail: `No se pudo contactar a OpenAI: ${(error as Error).message}` }
  }
}
