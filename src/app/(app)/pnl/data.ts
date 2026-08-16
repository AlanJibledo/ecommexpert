import { db } from '@/core/db'

/**
 * Agregación del P&L por producto y por campaña sobre una ventana de días.
 *
 * Lee las filas ya calculadas por el job (`DailyPnl`, distinguidas por `scope`)
 * y sólo las suma. Vive fuera del componente porque lee el reloj.
 */

export interface PnlRow {
  id: string
  name: string
  adSpendCents: number
  ordersCount: number
  deliveredCount: number
  returnedCount: number
  revenueProjectedCents: number
  revenueConfirmedCents: number
  cogsCents: number
  shippingCents: number
  returnCostCents: number
  netProfitCents: number
  deliveryRate: number | null
  realRoas: number | null
  marginPct: number | null
}

function empty(id: string, name: string): PnlRow {
  return {
    id,
    name,
    adSpendCents: 0,
    ordersCount: 0,
    deliveredCount: 0,
    returnedCount: 0,
    revenueProjectedCents: 0,
    revenueConfirmedCents: 0,
    cogsCents: 0,
    shippingCents: 0,
    returnCostCents: 0,
    netProfitCents: 0,
    deliveryRate: null,
    realRoas: null,
    marginPct: null,
  }
}

function finish(row: PnlRow): PnlRow {
  const resolved = row.deliveredCount + row.returnedCount
  return {
    ...row,
    deliveryRate: resolved > 0 ? row.deliveredCount / resolved : null,
    realRoas: row.adSpendCents > 0 ? row.revenueConfirmedCents / row.adSpendCents : null,
    marginPct:
      row.revenueConfirmedCents > 0 ? row.netProfitCents / row.revenueConfirmedCents : null,
  }
}

export async function loadPnlBreakdown(
  orgId: string,
  days = 30,
): Promise<{ byProduct: PnlRow[]; byCampaign: PnlRow[]; unattributedOrders: number }> {
  const since = new Date(Date.now() - days * 86_400_000)

  const rows = await db.dailyPnl.findMany({
    where: { orgId, date: { gte: since }, scope: { not: 'ALL:ALL' } },
    include: {
      product: { select: { id: true, name: true } },
      campaign: { select: { id: true, name: true } },
    },
  })

  const products = new Map<string, PnlRow>()
  const campaigns = new Map<string, PnlRow>()

  for (const row of rows) {
    const target = row.productId ? products : row.campaignId ? campaigns : null
    if (!target) continue

    const id = row.productId ?? row.campaignId!
    const name = row.product?.name ?? row.campaign?.name ?? 'Sin nombre'
    const acc = target.get(id) ?? empty(id, name)

    acc.adSpendCents += row.adSpendCents
    acc.ordersCount += row.ordersCount
    acc.deliveredCount += row.deliveredCount
    acc.returnedCount += row.returnedCount
    acc.revenueProjectedCents += row.revenueProjectedCents
    acc.revenueConfirmedCents += row.revenueConfirmedCents
    acc.cogsCents += row.cogsCents
    acc.shippingCents += row.shippingCents
    acc.returnCostCents += row.returnCostCents
    acc.netProfitCents += row.netProfitCents

    target.set(id, acc)
  }

  // Órdenes que no se pudieron atribuir a ninguna campaña: si este número crece,
  // el problema está en los UTM del checkout, no en el tablero. Mejor mostrarlo
  // que dejar que la suma por campaña no cuadre con el total sin explicación.
  const totalOrders = await db.order.count({
    where: { orgId, placedAt: { gte: since }, status: { not: 'CANCELLED' } },
  })
  const attributed = [...campaigns.values()].reduce((sum, r) => sum + r.ordersCount, 0)

  const sortByProfit = (a: PnlRow, b: PnlRow) => b.netProfitCents - a.netProfitCents

  return {
    byProduct: [...products.values()].map(finish).sort(sortByProfit),
    byCampaign: [...campaigns.values()].map(finish).sort(sortByProfit),
    unattributedOrders: Math.max(0, totalOrders - attributed),
  }
}
