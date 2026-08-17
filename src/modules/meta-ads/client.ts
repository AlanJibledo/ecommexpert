/**
 * Cliente de la Marketing API de Meta.
 *
 * Sólo lectura: este sistema mide campañas, no las modifica. Un token con
 * `ads_read` basta y es mucho menos peligroso que uno con `ads_management`.
 *
 * ⚠️ La versión de la API es configurable porque Meta deprecia versiones cada
 * ~2 años y una ruta fija se rompe sola. Si `verify()` devuelve un error de
 * versión, cámbiala en Configuración.
 */

const DEFAULT_VERSION = 'v21.0'

export interface MetaConfig {
  accessToken: string
  apiVersion?: string
  /** act_XXXXXXXXX. Si falta, se descubren todas las cuentas del token. */
  adAccountId?: string
}

export interface MetaInsightRow {
  entityId: string
  date: string
  spendCents: number
  impressions: number
  clicks: number
  reach: number
  purchases: number
  purchaseValueCents: number
  currency: string
  raw: unknown
}

export class MetaError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
  ) {
    super(message)
    this.name = 'MetaError'
  }
}

function money(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

function count(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n) : 0
}

/**
 * Extrae compras y valor de compra del arreglo `actions`/`action_values`.
 *
 * Meta devuelve decenas de tipos de acción y el nombre correcto depende de si
 * la conversión viene del píxel, de la app o de conversiones offline. Se buscan
 * en orden de preferencia y se toma la primera que exista.
 */
const PURCHASE_KEYS = [
  'purchase',
  'offsite_conversion.fb_pixel_purchase',
  'omni_purchase',
  'onsite_web_purchase',
]

export function extractPurchases(
  actions: { action_type?: string; value?: string }[] | undefined,
): number {
  if (!actions) return 0
  for (const key of PURCHASE_KEYS) {
    const found = actions.find((a) => a.action_type === key)
    if (found) return count(found.value)
  }
  return 0
}

export function extractPurchaseValueCents(
  actionValues: { action_type?: string; value?: string }[] | undefined,
): number {
  if (!actionValues) return 0
  for (const key of PURCHASE_KEYS) {
    const found = actionValues.find((a) => a.action_type === key)
    if (found) return money(found.value)
  }
  return 0
}

export class MetaClient {
  private readonly version: string

  constructor(private readonly config: MetaConfig) {
    this.version = config.apiVersion || DEFAULT_VERSION
  }

  private async get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(`https://graph.facebook.com/${this.version}/${path}`)
    url.searchParams.set('access_token', this.config.accessToken)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)

    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
    const body = (await response.json()) as { error?: { message?: string; code?: number } } & T

    if (!response.ok || body.error) {
      const message = body.error?.message ?? `HTTP ${response.status}`
      // 4 = límite de peticiones de la app; 17 = del usuario; 613 = throttling.
      const retryable =
        response.status >= 500 || [4, 17, 613, 80004].includes(body.error?.code ?? 0)
      throw new MetaError(`Meta: ${message}`, response.status, retryable)
    }
    return body
  }

  async adAccounts(): Promise<{ externalId: string; name: string; currency: string; timezone: string }[]> {
    const body = await this.get<{
      data?: { id: string; name: string; currency: string; timezone_name: string }[]
    }>('me/adaccounts', { fields: 'name,currency,timezone_name', limit: '100' })

    return (body.data ?? []).map((a) => ({
      externalId: a.id,
      name: a.name,
      currency: a.currency,
      timezone: a.timezone_name,
    }))
  }

  /**
   * Recorre una colección paginada de la Graph API hasta agotarla.
   *
   * Meta pagina TODO. Una cuenta con 300 anuncios devuelve la primera página y
   * un cursor; quedarse con esa página es cómo se pierden anuncios en silencio
   * —sin error, sin aviso, sólo filas que no aparecen.
   */
  private async *paginate<T>(
    path: string,
    params: Record<string, string>,
  ): AsyncGenerator<T, void, void> {
    let after: string | undefined
    do {
      const body = await this.get<{
        data?: T[]
        paging?: { cursors?: { after?: string }; next?: string }
      }>(path, { limit: '500', ...params, ...(after ? { after } : {}) })

      for (const row of body.data ?? []) yield row

      // El cursor sólo sirve si Meta dice que hay siguiente página: `after`
      // viene siempre, incluso en la última.
      after = body.paging?.next ? body.paging.cursors?.after : undefined
    } while (after)
  }

  /**
   * Campañas de una cuenta.
   *
   * Los insights vienen identificados sólo por `campaign_id`, así que sin esta
   * llamada no hay nombre que mostrar ni fila sobre la que colgar las métricas.
   */
  async campaigns(adAccountId: string): Promise<
    { externalId: string; name: string; objective: string | null; status: string | null }[]
  > {
    const rows = []
    for await (const row of this.paginate<{
      id: string
      name?: string
      objective?: string
      status?: string
    }>(`${adAccountId}/campaigns`, { fields: 'name,objective,status' })) {
      rows.push({
        externalId: row.id,
        name: row.name ?? row.id,
        objective: row.objective ?? null,
        status: row.status ?? null,
      })
    }
    return rows
  }

  /** Conjuntos de anuncios, con la campaña a la que cuelgan. */
  async adSets(adAccountId: string): Promise<
    {
      externalId: string
      campaignExternalId: string
      name: string
      status: string | null
      dailyBudgetCents: number | null
    }[]
  > {
    const rows = []
    for await (const row of this.paginate<{
      id: string
      name?: string
      status?: string
      campaign_id?: string
      daily_budget?: string
    }>(`${adAccountId}/adsets`, { fields: 'name,status,campaign_id,daily_budget' })) {
      if (!row.campaign_id) continue // huérfano: sin campaña no hay dónde colgarlo
      rows.push({
        externalId: row.id,
        campaignExternalId: row.campaign_id,
        name: row.name ?? row.id,
        status: row.status ?? null,
        // `daily_budget` ya viene en la unidad mínima de la moneda, no en
        // unidades: convertirlo con `money()` lo multiplicaría por cien.
        dailyBudgetCents: row.daily_budget ? count(row.daily_budget) : null,
      })
    }
    return rows
  }

  /**
   * Anuncios, con el conjunto al que cuelgan.
   *
   * Es la tabla que cierra la atribución: la orden trae el id del anuncio en su
   * UTM, y de ahí se sube a conjunto y a campaña. Sin ella, ninguna venta se
   * puede asignar a la campaña que la produjo.
   */
  async ads(adAccountId: string): Promise<
    { externalId: string; adSetExternalId: string; name: string; status: string | null }[]
  > {
    const rows = []
    for await (const row of this.paginate<{
      id: string
      name?: string
      status?: string
      adset_id?: string
    }>(`${adAccountId}/ads`, { fields: 'name,status,adset_id' })) {
      if (!row.adset_id) continue
      rows.push({
        externalId: row.id,
        adSetExternalId: row.adset_id,
        name: row.name ?? row.id,
        status: row.status ?? null,
      })
    }
    return rows
  }

  /**
   * Insights diarios. `time_increment=1` obliga a Meta a devolver una fila por
   * día en vez de un agregado: es lo que permite reconstruir cualquier rango
   * después sin volver a pedir nada.
   */
  async insights(params: {
    adAccountId: string
    level: 'account' | 'campaign' | 'adset' | 'ad'
    since: string // YYYY-MM-DD
    until: string
  }): Promise<MetaInsightRow[]> {
    const idField =
      params.level === 'account'
        ? 'account_id'
        : params.level === 'campaign'
          ? 'campaign_id'
          : params.level === 'adset'
            ? 'adset_id'
            : 'ad_id'

    const rows: MetaInsightRow[] = []
    let after: string | undefined

    do {
      const body = await this.get<{
        data?: Record<string, unknown>[]
        paging?: { cursors?: { after?: string }; next?: string }
      }>(`${params.adAccountId}/insights`, {
        level: params.level,
        time_increment: '1',
        time_range: JSON.stringify({ since: params.since, until: params.until }),
        fields: `${idField},spend,impressions,clicks,reach,account_currency,actions,action_values,date_start`,
        limit: '500',
        ...(after ? { after } : {}),
      })

      for (const row of body.data ?? []) {
        rows.push({
          entityId: String(row[idField] ?? ''),
          date: String(row.date_start ?? params.since),
          spendCents: money(row.spend),
          impressions: count(row.impressions),
          clicks: count(row.clicks),
          reach: count(row.reach),
          purchases: extractPurchases(row.actions as never),
          purchaseValueCents: extractPurchaseValueCents(row.action_values as never),
          currency: String(row.account_currency ?? 'MXN'),
          raw: row,
        })
      }

      after = body.paging?.next ? body.paging.cursors?.after : undefined
    } while (after)

    return rows
  }

  async ping(): Promise<{ ok: boolean; detail: string }> {
    try {
      const accounts = await this.adAccounts()
      if (!accounts.length) {
        return {
          ok: false,
          detail: 'El token es válido pero no ve ninguna cuenta publicitaria. ¿Le falta el permiso ads_read?',
        }
      }
      return {
        ok: true,
        detail: `Token válido. Ve ${accounts.length} cuenta(s): ${accounts.slice(0, 3).map((a) => a.name).join(', ')}${accounts.length > 3 ? '…' : ''}`,
      }
    } catch (error) {
      return { ok: false, detail: (error as Error).message }
    }
  }
}
