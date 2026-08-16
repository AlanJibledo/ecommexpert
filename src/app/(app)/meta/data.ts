import { db } from '@/core/db'

/**
 * Carga de campañas: métricas de Meta cruzadas con la realidad de las entregas.
 *
 * Las dos mitades vienen de tablas distintas y eso es a propósito:
 *   · `AdInsightDaily` — lo que Meta reporta (gasto, impresiones, compras píxel).
 *   · `DailyPnl` con scope `:<campaignId>` — lo que pasó de verdad (entregas,
 *     dinero cobrado), calculado por el job de inteligencia.
 *
 * Cruzarlas aquí es lo que produce la columna que nadie más te da.
 */

export interface CampaignRow {
  id: string
  externalId: string
  name: string
  status: string | null
  spendCents: number
  impressions: number
  clicks: number
  purchases: number
  purchaseValueCents: number
  ctr: number | null
  cpcCents: number | null
  reportedRoas: number | null
  deliveredCount: number
  revenueConfirmedCents: number
  realRoas: number | null
  realCpaCents: number | null
}

export interface CampaignTotals {
  spendCents: number
  purchases: number
  reportedRoas: number | null
  realRoas: number | null
  /** Cuánto infla el reporte de Meta respecto de lo cobrado, de 0 a 1. */
  inflation: number | null
}

export async function loadCampaigns(
  orgId: string,
  days = 30,
): Promise<{ campaigns: CampaignRow[]; totals: CampaignTotals; lastSyncedAt: Date | null }> {
  const since = new Date(Date.now() - days * 86_400_000)

  const [campaigns, insights, pnl, latest] = await Promise.all([
    db.campaign.findMany({
      where: { orgId },
      select: { id: true, externalId: true, name: true, status: true },
    }),
    db.adInsightDaily.groupBy({
      by: ['entityExternalId'],
      where: { orgId, level: 'CAMPAIGN', date: { gte: since } },
      _sum: {
        spendCents: true,
        impressions: true,
        clicks: true,
        purchases: true,
        purchaseValueCents: true,
      },
    }),
    db.dailyPnl.groupBy({
      by: ['campaignId'],
      where: { orgId, date: { gte: since }, campaignId: { not: null } },
      _sum: { deliveredCount: true, revenueConfirmedCents: true },
    }),
    db.adInsightDaily.findFirst({
      where: { orgId },
      orderBy: { syncedAt: 'desc' },
      select: { syncedAt: true },
    }),
  ])

  const insightByExternalId = new Map(insights.map((i) => [i.entityExternalId, i._sum]))
  const pnlByCampaignId = new Map(pnl.map((p) => [p.campaignId as string, p._sum]))

  const rows: CampaignRow[] = campaigns.map((campaign) => {
    const metrics = insightByExternalId.get(campaign.externalId)
    const real = pnlByCampaignId.get(campaign.id)

    const spendCents = metrics?.spendCents ?? 0
    const impressions = metrics?.impressions ?? 0
    const clicks = metrics?.clicks ?? 0
    const purchaseValueCents = metrics?.purchaseValueCents ?? 0
    const revenueConfirmedCents = real?.revenueConfirmedCents ?? 0
    const deliveredCount = real?.deliveredCount ?? 0

    return {
      id: campaign.id,
      externalId: campaign.externalId,
      name: campaign.name,
      status: campaign.status,
      spendCents,
      impressions,
      clicks,
      purchases: metrics?.purchases ?? 0,
      purchaseValueCents,
      ctr: impressions > 0 ? clicks / impressions : null,
      cpcCents: clicks > 0 ? Math.round(spendCents / clicks) : null,
      reportedRoas: spendCents > 0 ? purchaseValueCents / spendCents : null,
      deliveredCount,
      revenueConfirmedCents,
      realRoas: spendCents > 0 ? revenueConfirmedCents / spendCents : null,
      // CPA sobre entregas reales, no sobre compras del píxel: es lo que de
      // verdad te costó cada venta cobrada.
      realCpaCents: deliveredCount > 0 ? Math.round(spendCents / deliveredCount) : null,
    }
  })

  const spendCents = rows.reduce((sum, r) => sum + r.spendCents, 0)
  const reportedValue = rows.reduce((sum, r) => sum + r.purchaseValueCents, 0)
  const realValue = rows.reduce((sum, r) => sum + r.revenueConfirmedCents, 0)
  const reportedRoas = spendCents > 0 ? reportedValue / spendCents : null
  const realRoas = spendCents > 0 ? realValue / spendCents : null

  return {
    campaigns: rows.sort((a, b) => b.spendCents - a.spendCents),
    totals: {
      spendCents,
      purchases: rows.reduce((sum, r) => sum + r.purchases, 0),
      reportedRoas,
      realRoas,
      inflation:
        reportedRoas && realRoas !== null && reportedRoas > 0
          ? (reportedRoas - realRoas) / reportedRoas
          : null,
    },
    lastSyncedAt: latest?.syncedAt ?? null,
  }
}
