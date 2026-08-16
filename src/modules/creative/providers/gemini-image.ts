import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult } from './types'

/**
 * Proveedor de imágenes de Google Gemini — la familia que se conoce
 * popularmente como "Nano Banana".
 *
 * Se incluye junto a OpenAI porque destaca justo en lo que este módulo necesita:
 * conservar el objeto de la foto de referencia entre generaciones. Para
 * catálogo de dropshipping (mismo producto, diez escenarios distintos) eso vale
 * más que la calidad artística bruta.
 *
 * ⚠️ El id del modelo y el precio se configuran por organización porque Google
 * los cambia seguido. Verifica ambos en ai.google.dev antes de usar modo real.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_MODEL = 'gemini-2.5-flash-image'
const DEFAULT_COST_CENTS = 4

interface GeminiPart {
  text?: string
  inlineData?: { mimeType: string; data: string }
  inline_data?: { mime_type: string; data: string }
}

export const geminiImageProvider: ImageProvider = {
  key: 'gemini',
  label: 'Google Gemini (Nano Banana)',
  nativeSizes: [
    { width: 1024, height: 1024 },
    { width: 1024, height: 1536 },
  ],
  supportsReference: true,
  supportsMask: false, // no hay outpainting con máscara: los recortes los hace sharp

  async generate(req: ImageRequest, creds: Record<string, string>): Promise<ImageResult> {
    const started = Date.now()
    const apiKey = creds.apiKey
    if (!apiKey) throw new ProviderError('Falta apiKey de Gemini', 'gemini', false)

    const model = creds.imageModel || DEFAULT_MODEL
    const parts: GeminiPart[] = [{ text: req.prompt }]
    if (req.reference) {
      parts.push({
        inlineData: {
          mimeType: req.reference.mimeType,
          data: req.reference.data.toString('base64'),
        },
      })
    }

    const response = await fetch(`${API}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts }] }),
    })

    if (!response.ok) {
      const body = await response.text()
      throw new ProviderError(
        `Gemini ${response.status}: ${body.slice(0, 300)}`,
        'gemini',
        response.status === 429 || response.status >= 500,
      )
    }

    const json = (await response.json()) as {
      candidates?: { content?: { parts?: GeminiPart[] } }[]
    }
    const returned = json.candidates?.[0]?.content?.parts ?? []
    const image = returned
      .map((p) => p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : null))
      .find((p): p is { mimeType: string; data: string } => Boolean(p?.data))

    if (!image) {
      const text = returned.find((p) => p.text)?.text
      throw new ProviderError(
        text ? `Gemini devolvió texto en vez de imagen: ${text.slice(0, 200)}` : 'Gemini no devolvió imagen',
        'gemini',
        true,
      )
    }

    return {
      data: Buffer.from(image.data, 'base64'),
      mimeType: image.mimeType || 'image/png',
      model,
      costCents: Number(creds.costPerImageCents ?? DEFAULT_COST_CENTS),
      latencyMs: Date.now() - started,
    }
  },
}

export async function verifyGemini(values: Record<string, string>) {
  try {
    const response = await fetch(`${API}/models`, {
      headers: { 'x-goog-api-key': values.apiKey },
    })
    if (response.status === 401 || response.status === 403) {
      return { ok: false, detail: 'La llave fue rechazada por Google.' }
    }
    if (!response.ok) return { ok: false, detail: `Google respondió ${response.status}.` }
    const json = (await response.json()) as { models?: { name?: string }[] }
    const wanted = values.imageModel || DEFAULT_MODEL
    const available = (json.models ?? []).some((m) => m.name?.includes(wanted))
    return available
      ? { ok: true, detail: `Llave válida y el modelo "${wanted}" está disponible.` }
      : { ok: true, detail: `Llave válida, pero no vi "${wanted}" en la lista de modelos. Revisa el id.` }
  } catch (error) {
    return { ok: false, detail: `No se pudo contactar a Google: ${(error as Error).message}` }
  }
}
