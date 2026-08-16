import { geminiImageProvider } from './gemini-image'
import { mockImageProvider, mockVideoProvider } from './mock'
import { openAiImageProvider } from './openai-image'
import { seedanceVideoProvider } from './seedance-video'
import type { ImageProvider, VideoProvider } from './types'

/**
 * Selección de proveedor.
 *
 * `AI_PROVIDER_MODE=mock` (el default en desarrollo) fuerza los simulados sin
 * importar qué credenciales estén cargadas. Es una salvaguarda deliberada: que
 * nadie queme dinero real por olvidar una variable de entorno.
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

export function imageProvider(preferred: string): ImageProvider {
  if (!isLiveMode()) return mockImageProvider
  const provider = IMAGE_PROVIDERS[preferred]
  if (!provider) throw new Error(`Proveedor de imagen desconocido: "${preferred}"`)
  return provider
}

export function videoProvider(preferred: string): VideoProvider {
  if (!isLiveMode()) return mockVideoProvider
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
