import { readCredential } from '@/core/credentials/service'
import { availableImageProviders, isLiveMode } from './providers'

/**
 * ¿De verdad puede generar, y con qué modelo?
 *
 * Existe por un fallo de honestidad que costó confianza: el sistema dejaba
 * elegir «OpenAI» o «Nano Banana», el botón decía «Generar», y por debajo
 * `imageProvider()` devolvía el simulado sin más aviso que una nota pequeña al
 * fondo de un panel con scroll. El resultado —un degradado con el prompt
 * encima— parecía un modelo malísimo en vez de lo que era: ningún modelo.
 *
 * La regla que se aplica a partir de aquí: **si no se puede generar de verdad,
 * la interfaz no puede llamarlo «generar»**. El estado se calcula aquí, en el
 * servidor, y la pantalla se limita a decirlo.
 *
 * Un proveedor está listo cuando se cumplen las dos cosas, y las dos fallan de
 * maneras distintas que hay que distinguir:
 *
 *   1. El sistema está en modo real (`AI_PROVIDER_MODE=live`). Es la guarda de
 *      dinero: sin ella, un despiste factura.
 *   2. Ese proveedor concreto tiene su llave cargada en Configuración.
 */

export type BlockReason = 'mock-mode' | 'missing-credential'

export interface ProviderStatus {
  key: string
  label: string
  ready: boolean
  reason?: BlockReason
  /** Qué hacer, en una frase, para que esté listo. */
  fix?: string
}

export interface StudioReadiness {
  live: boolean
  providers: ProviderStatus[]
  /** Alguno puede generar de verdad. Si es false, todo sale simulado. */
  anyReady: boolean
}

/** El proveedor simulado no necesita credencial: es el que no llama a nadie. */
const MOCK_KEY = 'mock'

export async function studioReadiness(orgId: string): Promise<StudioReadiness> {
  const live = isLiveMode()
  const all = availableImageProviders()

  const providers = await Promise.all(
    all.map(async (provider): Promise<ProviderStatus> => {
      if (provider.key === MOCK_KEY) {
        return { key: provider.key, label: provider.label, ready: true }
      }

      if (!live) {
        return {
          key: provider.key,
          label: provider.label,
          ready: false,
          reason: 'mock-mode',
          fix: 'El sistema está en modo simulado. Pon AI_PROVIDER_MODE=live en el archivo .env y reinicia.',
        }
      }

      const credential = await readCredential(orgId, provider.key)
      if (!credential) {
        return {
          key: provider.key,
          label: provider.label,
          ready: false,
          reason: 'missing-credential',
          fix: `Falta la llave de ${provider.label}. Cárgala en Configuración → Conexiones.`,
        }
      }

      return { key: provider.key, label: provider.label, ready: true }
    }),
  )

  return {
    live,
    providers,
    anyReady: providers.some((p) => p.ready && p.key !== MOCK_KEY),
  }
}
