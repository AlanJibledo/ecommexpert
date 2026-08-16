import { db } from '@/core/db'
import { breakEvenCpaCents } from '@/modules/intelligence/domain/pnl'

/**
 * Carga y agrega los datos del tablero.
 *
 * Vive fuera del componente a propósito: leer el reloj es una operación impura
 * y el cuerpo de un componente debe poder ejecutarse dos veces con el mismo
 * resultado. Aquí, además, la agregación queda testeable por separado del JSX.
 */

export interface DashboardData {
  points: { date: string; confirmado: number; proyectado: number; gasto: number }[]
  totals: {
    adSpend: number
    orders: number
    delivered: number
    returned: number
    projected: number
    confirmed: number
    cogs: number
    shipping: number
    returnCost: number
    profit: number
  }
  deliveryRate: number | null
  realRoas: number | null
  projectedRoas: number | null
  breakEvenCents: number | null
  hasData: boolean
}

export async function loadDashboard(orgId: string, days = 30): Promise<DashboardData> {
  const since = new Date(Date.now() - days * 86_400_000)

  const rows = await db.dailyPnl.findMany({
    where: { orgId, date: { gte: since }, scope: 'ALL:ALL' },
    orderBy: { date: 'asc' },
  })

  const totals = rows.reduce(
    (acc, r) => ({
      adSpend: acc.adSpend + r.adSpendCents,
      orders: acc.orders + r.ordersCount,
      delivered: acc.delivered + r.deliveredCount,
      returned: acc.returned + r.returnedCount,
      projected: acc.projected + r.revenueProjectedCents,
      confirmed: acc.confirmed + r.revenueConfirmedCents,
      cogs: acc.cogs + r.cogsCents,
      shipping: acc.shipping + r.shippingCents,
      returnCost: acc.returnCost + r.returnCostCents,
      profit: acc.profit + r.netProfitCents,
    }),
    {
      adSpend: 0,
      orders: 0,
      delivered: 0,
      returned: 0,
      projected: 0,
      confirmed: 0,
      cogs: 0,
      shipping: 0,
      returnCost: 0,
      profit: 0,
    },
  )

  const resolved = totals.delivered + totals.returned
  const deliveryRate = resolved > 0 ? totals.delivered / resolved : null

  return {
    points: rows.map((r) => ({
      date: r.date.toISOString().slice(5, 10),
      confirmado: r.revenueConfirmedCents / 100,
      proyectado: r.revenueProjectedCents / 100,
      gasto: r.adSpendCents / 100,
    })),
    totals,
    deliveryRate,
    realRoas: totals.adSpend > 0 ? totals.confirmed / totals.adSpend : null,
    projectedRoas: totals.adSpend > 0 ? totals.projected / totals.adSpend : null,
    breakEvenCents:
      deliveryRate && totals.orders > 0
        ? breakEvenCpaCents({
            averageTicketCents: Math.round(totals.projected / totals.orders),
            averageCostCents: totals.delivered > 0 ? Math.round(totals.cogs / totals.delivered) : 0,
            averageShippingCents: Math.round(totals.shipping / totals.orders),
            deliveryRate,
          })
        : null,
    hasData: rows.length > 0,
  }
}
