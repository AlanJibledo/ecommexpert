import { geminiImageProvider } from './gemini-image'
import { mockImageProvider, mockVideoProvider } from './mock'
import { openAiImageProvider } from './openai-image'
import { seedanceVideoProvider } from './seedance-video'
import { ProviderError, type ImageProvider, type VideoProvider } from './types'

/**
 * Selección de proveedor.
 *
 * `AI_PROVIDER_MODE=mock` (el default en desarrollo) impide gastar dinero real
 * aunque haya credenciales cargadas. Es una salvaguarda deliberada.
 *
 * ── Por qué ahora falla en vez de sustituir ────────────────────────────────
 *
 * La primera versión devolvía el simulado en silencio cuando el modo no era
 * real. Parecía amable y era una trampa: la web y el worker son PROCESOS
 * DISTINTOS con copias distintas del entorno. Cambiar `.env` y reiniciar la web
 * dejaba al worker con el valor viejo, así que la pantalla anunciaba «Nano
 * Banana» y el worker producía un marcador. La generación quedaba guardada como
 * exitosa, con `provider: gemini`, y desde fuera parecía que el modelo había
 * hecho un trabajo pésimo.
 *
 * Sustituir un proveedor por otro sin avisar es mentir sobre lo que se ejecutó.
 * Ahora, si alguien pide un proveedor real en un proceso que no puede gastar,
 * el trabajo FALLA con el motivo escrito. El simulado sólo corre cuando se pide
 * por su nombre — que es justo lo que hace la interfaz cuando detecta que no
 * hay modo real.
 */

const IMAGE_PROVIDERS: Record<string, ImageProvider> = {
  mock: mockImageProvider,
  openai: openAiImageProvider,
  gemini: geminiImageProvider,
}

const VIDEO_PROVIDERS: Record<string, VideoProvider> = {
  mock: mockVideoProvider,
  seedance: seedanceVideoProvider,
}

export function isLiveMode(): boolean {
  return (process.env.AI_PROVIDER_MODE ?? 'mock') === 'live'
}

/** El mensaje se lee en la generación fallida, así que dice qué hacer. */
function refuseSilentMock(preferred: string): never {
  throw new ProviderError(
    `Se pidió «${preferred}» pero este proceso corre en modo simulado ` +
      `(AI_PROVIDER_MODE=mock). No se generó nada para no hacer pasar un marcador ` +
      `por una imagen del modelo. Si acabas de cambiar .env, reinicia TAMBIÉN el ` +
      `worker: es un proceso aparte y conserva el valor con el que arrancó.`,
    preferred,
    false,
  )
}

export function imageProvider(preferred: string): ImageProvider {
  if (preferred === 'mock') return mockImageProvider
  if (!isLiveMode()) refuseSilentMock(preferred)
  const provider = IMAGE_PROVIDERS[preferred]
  if (!provider) throw new Error(`Proveedor de imagen desconocido: "${preferred}"`)
  return provider
}

export function videoProvider(preferred: string): VideoProvider {
  if (preferred === 'mock') return mockVideoProvider
  if (!isLiveMode()) refuseSilentMock(preferred)
  const provider = VIDEO_PROVIDERS[preferred]
  if (!provider) throw new Error(`Proveedor de video desconocido: "${preferred}"`)
  return provider
}

export function availableImageProviders(): { key: string; label: string }[] {
  return Object.values(IMAGE_PROVIDERS).map((p) => ({ key: p.key, label: p.label }))
}

export function availableVideoProviders(): { key: string; label: string }[] {
  return Object.values(VIDEO_PROVIDERS).map((p) => ({ key: p.key, label: p.label }))
}

export * from './types'
