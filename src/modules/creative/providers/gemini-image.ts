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
 * ── Por qué el nivel Pro es el que va por defecto ───────────────────────────
 *
 * El defecto era `gemini-2.5-flash-image`, el «Nano Banana» barato. Renderiza
 * escenas bien y **escribe mal**: en un anuncio con titular y precio salían
 * faltas de ortografía y letras inventadas, que es exactamente lo que no puedes
 * publicar. El nivel Pro se diseñó para eso —texto legible y bien escrito
 * dentro de la imagen— y en un creativo con precio esa diferencia decide si la
 * pieza sirve o se tira.
 *
 * Cuesta bastante más por imagen. Es la compra correcta: una imagen tirada por
 * una falta de ortografía cuesta el 100% de lo que costó, más el tiempo de
 * volver a intentarlo.
 *
 * ⚠️ El id del modelo y el precio se configuran por organización porque Google
 * los cambia seguido. Verifica ambos en ai.google.dev antes de usar modo real.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_MODEL = 'gemini-3-pro-image'

/**
 * Estimación por imagen, en centavos de USD, para el tope de gasto.
 *
 * ⚠️ NO es una factura: Google cambia precios. Es deliberadamente generosa —
 * subestimar aquí hace que el tope proteja menos de lo que promete. El valor
 * exacto se puede fijar por organización con `costPerImageCents`.
 */
const COST_CENTS_BY_MODEL: Record<string, number> = {
  'gemini-3-pro-image': 24,
  'gemini-3-pro-image-preview': 24,
  'gemini-3.1-flash-image': 8,
  'gemini-3.1-flash-image-preview': 8,
  'gemini-3.1-flash-lite-image': 4,
  'gemini-2.5-flash-image': 4,
}
const DEFAULT_COST_CENTS = 24

interface GeminiPart {
  text?: string
  inlineData?: { mimeType: string; data: string }
  inline_data?: { mime_type: string; data: string }
}

export const geminiImageProvider: ImageProvider = {
  key: 'gemini',
  label: 'Google Gemini · Nano Banana Pro',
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
      costCents: Number(creds.costPerImageCents ?? COST_CENTS_BY_MODEL[model] ?? DEFAULT_COST_CENTS),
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
