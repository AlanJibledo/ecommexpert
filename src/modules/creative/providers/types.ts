/**
 * Contrato de los proveedores de IA generativa.
 *
 * El módulo nunca llama a OpenAI, Gemini o Seedance directamente: pide un
 * `ImageProvider` o un `VideoProvider`. Eso permite tres cosas que importan:
 *   1. Modo `mock` completo, para desarrollar toda la interfaz sin gastar.
 *   2. Cambiar de proveedor cuando salga uno mejor o más barato, sin tocar el dominio.
 *   3. Que cada organización use el proveedor que ella pagó, no el que elegimos nosotros.
 */

export interface ImageRequest {
  prompt: string
  /**
   * Foto real del producto. Con referencia el proveedor hace image-to-image y
   * conserva el objeto; sin ella inventa uno parecido — que es exactamente lo
   * que NO queremos cuando el cliente va a recibir el producto real.
   */
  reference?: { data: Buffer; mimeType: string }
  width: number
  height: number
  /** `high` conserva mejor la referencia y cuesta más. */
  fidelity?: 'high' | 'low'
  /** Zona transparente a rellenar (outpainting) para pasar de 2:3 a 9:16. */
  mask?: Buffer
}

export interface ImageResult {
  data: Buffer
  mimeType: string
  model: string
  costCents: number
  latencyMs: number
}

export interface ImageProvider {
  readonly key: string
  readonly label: string
  /** Tamaños que el modelo genera de forma nativa. */
  readonly nativeSizes: { width: number; height: number }[]
  readonly supportsReference: boolean
  readonly supportsMask: boolean
  generate(req: ImageRequest, creds: Record<string, string>): Promise<ImageResult>
}

// ── Video ────────────────────────────────────────────────────────────────────

export interface VideoRequest {
  prompt: string
  /** Imagen inicial. Casi siempre la foto real del producto o un creativo ya generado. */
  image?: { data: Buffer; mimeType: string }
  durationSeconds: number
  aspect: '9:16' | '1:1' | '16:9'
}

export interface VideoHandle {
  externalJobId: string
  model: string
  estimatedCostCents: number
}

export type VideoPoll =
  | { status: 'running' }
  | { status: 'succeeded'; data: Buffer; mimeType: string; costCents: number }
  | { status: 'failed'; error: string }

/**
 * El video no se genera en una llamada: tarda de 30 segundos a varios minutos.
 * Por eso el contrato es start → poll, y el worker se encarga de reintentar el
 * poll sin bloquear ninguna request web.
 */
export interface VideoProvider {
  readonly key: string
  readonly label: string
  readonly maxDurationSeconds: number
  start(req: VideoRequest, creds: Record<string, string>): Promise<VideoHandle>
  poll(handle: VideoHandle, creds: Record<string, string>): Promise<VideoPoll>
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    /** true si reintentar tiene sentido (rate limit, 5xx, timeout). */
    public readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'ProviderError'
  }
}
