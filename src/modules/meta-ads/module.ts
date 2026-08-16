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

export async function syncInsightsJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ rows: number; accounts: number }> {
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

  for (const account of accounts) {
    await db.adAccount.upsert({
      where: { orgId_externalId: { orgId, externalId: account.externalId } },
      create: { orgId, ...account },
      update: { name: account.name, currency: account.currency, timezone: account.timezone },
    })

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

  return { rows, accounts: accounts.length }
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
