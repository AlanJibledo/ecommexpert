/**
 * Cliente de Dropi.
 *
 * ⚠️ Honestidad sobre esta integración: Dropi no publica documentación abierta
 * de su API; las credenciales y rutas se obtienen con su soporte y difieren
 * entre países (dropi.mx, dropi.co, dropi.ec). Por eso TODO es configurable:
 * `baseUrl`, el esquema de autenticación y las rutas. Cuando tengas los valores
 * reales de tu cuenta, se cargan en Configuración sin tocar código.
 *
 * El resto del sistema no depende de estos detalles: consume `DropiProduct` y
 * `DropiOrder`, que son nuestros, no de ellos.
 */

export interface DropiConfig {
  baseUrl: string
  apiKey: string
  /** 'header' envía dropi-integration-key; 'bearer' envía Authorization. */
  authScheme?: 'header' | 'bearer'
  productsPath?: string
  ordersPath?: string
}

export interface DropiProduct {
  externalId: string
  sku: string | null
  name: string
  description: string | null
  category: string | null
  /** En la moneda de la cuenta, en centavos. */
  priceCents: number | null
  costCents: number | null
  currency: string
  imageUrls: string[]
  stock: number | null
  active: boolean
  raw: unknown
}

export class DropiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'DropiError'
  }
}

function headersFor(config: DropiConfig): Record<string, string> {
  const base: Record<string, string> = { Accept: 'application/json' }
  if ((config.authScheme ?? 'header') === 'bearer') {
    base.Authorization = `Bearer ${config.apiKey}`
  } else {
    base['dropi-integration-key'] = config.apiKey
  }
  return base
}

function toCents(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

/**
 * Coerción a string no vacío.
 *
 * Acepta números además de strings porque Dropi devuelve los ids como enteros
 * en unos países y como cadenas en otros. Exigir string aquí descartaba el
 * catálogo completo sin un solo error visible.
 */
function toStringOrNull(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * Normaliza un producto de Dropi al modelo nuestro.
 *
 * Se escribe defensivamente a propósito: los campos varían entre países y
 * versiones, así que se prueban varios nombres posibles y lo que no se
 * reconoce queda íntegro en `raw` para poder re-procesar sin volver a pedirlo.
 */
export function normalizeProduct(input: Record<string, unknown>): DropiProduct | null {
  const externalId = toStringOrNull(input.id ?? input.product_id ?? input._id)
  const name = toStringOrNull(input.name ?? input.title ?? input.product_name)
  if (!externalId || !name) return null

  const gallery = input.gallery ?? input.images ?? input.photos
  const imageUrls = Array.isArray(gallery)
    ? gallery
        .map((g) => (typeof g === 'string' ? g : toStringOrNull((g as Record<string, unknown>)?.url)))
        .filter((u): u is string => Boolean(u))
    : [toStringOrNull(input.image ?? input.main_image)].filter((u): u is string => Boolean(u))

  return {
    externalId,
    sku: toStringOrNull(input.sku ?? input.code),
    name,
    description: toStringOrNull(input.description ?? input.detail),
    category: toStringOrNull(
      (input.category as Record<string, unknown>)?.name ?? input.category_name ?? input.category,
    ),
    priceCents: toCents(input.sale_price ?? input.suggested_price ?? input.price),
    costCents: toCents(input.price ?? input.cost ?? input.supplier_price),
    currency: toStringOrNull(input.currency) ?? 'MXN',
    imageUrls,
    stock: typeof input.stock === 'number' ? input.stock : null,
    active: input.active !== false && input.status !== 'INACTIVE',
    raw: input,
  }
}

export class DropiClient {
  constructor(private readonly config: DropiConfig) {}

  private async request<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(path, this.config.baseUrl)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value))

    const response = await fetch(url, {
      headers: headersFor(this.config),
      signal: AbortSignal.timeout(30_000),
    })

    if (!response.ok) {
      throw new DropiError(
        `Dropi ${response.status} en ${url.pathname}: ${(await response.text()).slice(0, 200)}`,
        response.status,
        response.status === 429 || response.status >= 500,
      )
    }
    return (await response.json()) as T
  }

  /** Página del catálogo. Devuelve normalizados y descarta los irreconocibles. */
  async products(page = 1, pageSize = 100): Promise<{ items: DropiProduct[]; hasMore: boolean }> {
    const path = this.config.productsPath ?? '/products'
    const body = await this.request<Record<string, unknown>>(path, { page, per_page: pageSize })

    const rows = (Array.isArray(body) ? body : (body.objects ?? body.data ?? body.products)) as
      | Record<string, unknown>[]
      | undefined

    const items = (rows ?? [])
      .map(normalizeProduct)
      .filter((p): p is DropiProduct => p !== null)

    return { items, hasMore: items.length >= pageSize }
  }

  /** Verificación barata: pide una sola página de una fila. */
  async ping(): Promise<{ ok: boolean; detail: string }> {
    try {
      const { items } = await this.products(1, 1)
      return {
        ok: true,
        detail: `Conexión establecida. El catálogo respondió con ${items.length} producto(s) en la prueba.`,
      }
    } catch (error) {
      if (error instanceof DropiError && (error.status === 401 || error.status === 403)) {
        return { ok: false, detail: 'Dropi rechazó la llave (401/403).' }
      }
      if (error instanceof DropiError && error.status === 404) {
        return {
          ok: false,
          detail: 'La ruta del catálogo no existe. Ajusta "Ruta de productos" al valor de tu cuenta.',
        }
      }
      return { ok: false, detail: `No se pudo contactar a Dropi: ${(error as Error).message}` }
    }
  }
}
