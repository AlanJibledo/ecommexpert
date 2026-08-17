import { z } from 'zod'
import { db } from '@/core/db'
import { requireCredential } from '@/core/credentials/service'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import { MetaClient, type MetaConfig } from './client'

/**
 * Marketing · Meta Ads.
 *
 * Sincroniza insights DIARIOS a una tabla de hechos propia. Nunca se consulta a
 * Meta en tiempo de render: sus rate limits son agresivos y una pantalla que
 * pega a la API por cada visita se cae el día que el cliente la deja abierta.
 */

function configFrom(values: Record<string, string>): MetaConfig {
  return {
    accessToken: values.accessToken,
    apiVersion: values.apiVersion || undefined,
    adAccountId: values.adAccountId || undefined,
  }
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/**
 * Trae la jerarquía —campañas, conjuntos, anuncios— y la guarda.
 *
 * Existe porque el job sólo guardaba insights, y los insights vienen
 * identificados por id, sin nombre. Eso rompía DOS cosas de formas distintas:
 *
 *   · La pantalla de Campañas recorre `Campaign` y le cuelga las métricas
 *     encima, así que salía vacía aunque hubiera 18 filas de insights guardadas
 *     y la sincronización dijera que fue bien.
 *
 *   · Peor: `recomputeDay` mapea la UTM de cada orden —que trae el id del
 *     ANUNCIO— hasta su campaña pasando por `Ad` y `AdSet`. Con esas tablas
 *     vacías ninguna orden se atribuía nunca, y Rentabilidad mostraba cada
 *     campaña como si hubiera quemado presupuesto sin vender nada. Números
 *     plausibles y falsos, que es peor que una pantalla vacía.
 *
 * El orden importa: cada nivel necesita el `id` interno del padre como clave
 * foránea, así que se guarda de arriba hacia abajo y se va construyendo el mapa
 * de id externo a id interno.
 */
async function syncHierarchy(
  client: MetaClient,
  orgId: string,
  adAccountExternalId: string,
  adAccountId: string,
): Promise<{ campaigns: number; adSets: number; ads: number }> {
  const campaignIdByExternalId = new Map<string, string>()
  let campaigns = 0

  for (const campaign of await client.campaigns(adAccountExternalId)) {
    const saved = await db.campaign.upsert({
      where: { orgId_externalId: { orgId, externalId: campaign.externalId } },
      create: {
        orgId,
        adAccountId,
        externalId: campaign.externalId,
        name: campaign.name,
        objective: campaign.objective,
        status: campaign.status,
      },
      update: {
        adAccountId,
        name: campaign.name,
        objective: campaign.objective,
        status: campaign.status,
      },
    })
    campaignIdByExternalId.set(campaign.externalId, saved.id)
    campaigns++
  }

  const adSetIdByExternalId = new Map<string, string>()
  let adSets = 0

  for (const adSet of await client.adSets(adAccountExternalId)) {
    // Un conjunto cuya campaña no vino en esta página se salta en vez de
    // inventarle un padre: la clave foránea es obligatoria y adivinarla
    // colgaría métricas de la campaña equivocada.
    const campaignId = campaignIdByExternalId.get(adSet.campaignExternalId)
    if (!campaignId) continue

    const saved = await db.adSet.upsert({
      where: { orgId_externalId: { orgId, externalId: adSet.externalId } },
      create: {
        orgId,
        campaignId,
        externalId: adSet.externalId,
        name: adSet.name,
        status: adSet.status,
        dailyBudgetCents: adSet.dailyBudgetCents,
      },
      update: {
        campaignId,
        name: adSet.name,
        status: adSet.status,
        dailyBudgetCents: adSet.dailyBudgetCents,
      },
    })
    adSetIdByExternalId.set(adSet.externalId, saved.id)
    adSets++
  }

  let ads = 0
  for (const ad of await client.ads(adAccountExternalId)) {
    const adSetId = adSetIdByExternalId.get(ad.adSetExternalId)
    if (!adSetId) continue

    await db.ad.upsert({
      where: { orgId_externalId: { orgId, externalId: ad.externalId } },
      create: {
        orgId,
        adSetId,
        externalId: ad.externalId,
        name: ad.name,
        status: ad.status,
      },
      // `assetId` NO se toca: lo pone el Estudio Creativo cuando el anuncio
      // salió de una generación nuestra, y una sincronización no debe borrar
      // ese vínculo.
      update: { adSetId, name: ad.name, status: ad.status },
    })
    ads++
  }

  return { campaigns, adSets, ads }
}

export async function syncInsightsJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ rows: number; accounts: number; campaigns: number; adSets: number; ads: number }> {
  const input = (payload ?? {}) as { orgId?: string; days?: number }
  const orgId = ctx.orgId ?? input.orgId
  if (!orgId) throw new Error('meta.sync.insights necesita orgId')

  const client = new MetaClient(configFrom(await requireCredential(orgId, 'meta')))

  // Ventana de 7 días hacia atrás por defecto: Meta reasigna conversiones
  // durante días, así que re-sincronizar el pasado reciente no es desperdicio,
  // es corrección.
  const days = input.days ?? 7
  const until = new Date()
  const since = new Date(until.getTime() - days * 86_400_000)

  const accounts = await client.adAccounts()
  let rows = 0
  const totals = { campaigns: 0, adSets: 0, ads: 0 }

  for (const account of accounts) {
    const savedAccount = await db.adAccount.upsert({
      where: { orgId_externalId: { orgId, externalId: account.externalId } },
      create: { orgId, ...account },
      update: { name: account.name, currency: account.currency, timezone: account.timezone },
    })

    // La jerarquía ANTES que los insights: las métricas se cuelgan de estas
    // filas, y guardarlas primero deja la pantalla coherente aunque el job
    // muera a mitad de los insights.
    const counts = await syncHierarchy(client, orgId, account.externalId, savedAccount.id)
    totals.campaigns += counts.campaigns
    totals.adSets += counts.adSets
    totals.ads += counts.ads

    for (const level of ['campaign', 'adset', 'ad'] as const) {
      const insights = await client.insights({
        adAccountId: account.externalId,
        level,
        since: isoDate(since),
        until: isoDate(until),
      })

      for (const row of insights) {
        if (!row.entityId) continue
        const data = {
          spendCents: row.spendCents,
          impressions: row.impressions,
          clicks: row.clicks,
          reach: row.reach,
          purchases: row.purchases,
          purchaseValueCents: row.purchaseValueCents,
          currency: row.currency,
          raw: row.raw as never,
          syncedAt: new Date(),
        }
        await db.adInsightDaily.upsert({
          where: {
            orgId_level_entityExternalId_date: {
              orgId,
              level: level.toUpperCase() as 'CAMPAIGN' | 'ADSET' | 'AD',
              entityExternalId: row.entityId,
              date: new Date(row.date),
            },
          },
          create: {
            orgId,
            level: level.toUpperCase() as 'CAMPAIGN' | 'ADSET' | 'AD',
            entityExternalId: row.entityId,
            date: new Date(row.date),
            ...data,
          },
          update: data,
        })
        rows++
      }
    }
  }

  return { rows, accounts: accounts.length, ...totals }
}

export const metaAdsModule: ModuleManifest = {
  id: 'meta',
  label: 'Marketing · Meta Ads',
  description: 'Rendimiento de campañas, conjuntos y anuncios, con historial propio.',
  department: 'MARKETING',

  nav: [
    { path: 'meta', label: 'Campañas', icon: 'MegaphoneSimple', order: 20, requires: 'meta.view' },
  ],

  permissions: [
    {
      key: 'meta.view',
      label: 'Ver rendimiento de campañas',
      description: 'Campañas, conjuntos, anuncios y sus métricas.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER', 'ANALYST', 'VIEWER'],
    },
    {
      key: 'meta.spend',
      label: 'Ver gasto publicitario',
      description: 'Cuánto se está gastando en anuncios.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER', 'ANALYST'],
      financial: true,
    },
    {
      key: 'meta.sync',
      label: 'Forzar sincronización',
      description: 'Traer insights a mano fuera del horario programado.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER'],
    },
  ],

  credentials: [
    {
      key: 'meta',
      label: 'Meta · Marketing API',
      description: 'Token con permiso ads_read. Sólo lectura: este sistema no modifica campañas.',
      docsUrl: 'https://developers.facebook.com/tools/explorer/',
      required: false,
      fields: [
        {
          name: 'accessToken',
          label: 'Access token',
          type: 'secret',
          help: 'Preferentemente de System User: los de usuario caducan cada 60 días.',
          schema: z.string().min(30, 'Se ve demasiado corto'),
        },
        {
          name: 'apiVersion',
          label: 'Versión de la API',
          type: 'text',
          placeholder: 'v21.0',
          help: 'Súbela cuando Meta deprecie la actual.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'adAccountId',
          label: 'Cuenta publicitaria (opcional)',
          type: 'text',
          placeholder: 'act_123456789',
          help: 'Vacío = sincroniza todas las cuentas que vea el token.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: async (values) => new MetaClient(configFrom(values)).ping(),
    },
  ],

  jobs: [
    {
      type: 'meta.sync.insights',
      label: 'Sincronizar métricas de Meta',
      schedule: '15 * * * *', // cada hora al minuto 15
      maxAttempts: 4,
      timeoutMs: 600_000,
      handler: syncInsightsJob,
    },
  ],
}
