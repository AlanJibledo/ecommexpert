import { db } from '@/core/db'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import { computePnl, type PnlOrder } from './domain/pnl'

/**
 * Dirección · Inteligencia.
 *
 * No tiene credenciales propias: se alimenta de lo que los demás módulos ya
 * trajeron. Es la consecuencia de que Meta, Funnelish y Dropi estén conectados,
 * no un conector más.
 *
 * El P&L se persiste en `DailyPnl` en vez de calcularse al render: un tablero
 * que recalcula tres meses de historia en cada visita tarda segundos y castiga
 * a la base. El job lo recalcula por día y la pantalla sólo lee.
 */

function dayBounds(date: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  return { start, end: new Date(start.getTime() + 86_400_000) }
}

export async function recomputeDay(orgId: string, date: Date): Promise<void> {
  const { start, end } = dayBounds(date)

  const spend = await db.adInsightDaily.aggregate({
    where: { orgId, level: 'CAMPAIGN', date: start },
    _sum: { spendCents: true },
  })

  const orders = await db.order.findMany({
    where: { orgId, placedAt: { gte: start, lt: end }, status: { not: 'CANCELLED' } },
    include: { lines: true, shipments: true },
  })

  const inputs: PnlOrder[] = orders.map((order) => ({
    paymentMode: order.paymentMode,
    totalCents: order.totalCents,
    shippingCents: order.shippingCents,
    discountCents: order.discountCents,
    lines: order.lines.map((l) => ({
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      unitCostCents: l.unitCostCents,
    })),
    shipments: order.shipments.map((s) => ({
      status: s.status,
      shippingCostCents: s.shippingCostCents,
      codCollectedCents: s.codCollectedCents,
    })),
  }))

  const result = computePnl({ adSpendCents: spend._sum.spendCents ?? 0, orders: inputs })

  // scope "ALL:ALL": esta fila es el total del día. El desglose por producto y
  // por campaña se agrega en la siguiente etapa, con la misma función pura
  // filtrando las órdenes y un scope distinto.
  await db.dailyPnl.upsert({
    where: { orgId_date_scope: { orgId, date: start, scope: 'ALL:ALL' } },
    create: {
      orgId,
      date: start,
      scope: 'ALL:ALL',
      adSpendCents: result.adSpendCents,
      ordersCount: result.ordersCount,
      deliveredCount: result.deliveredCount,
      returnedCount: result.returnedCount,
      revenueProjectedCents: result.revenueProjectedCents,
      revenueConfirmedCents: result.revenueConfirmedCents,
      cogsCents: result.cogsCents,
      shippingCents: result.shippingCents,
      returnCostCents: result.returnCostCents,
      netProfitCents: result.netProfitCents,
      deliveryRate: result.deliveryRate,
    },
    update: {
      adSpendCents: result.adSpendCents,
      ordersCount: result.ordersCount,
      deliveredCount: result.deliveredCount,
      returnedCount: result.returnedCount,
      revenueProjectedCents: result.revenueProjectedCents,
      revenueConfirmedCents: result.revenueConfirmedCents,
      cogsCents: result.cogsCents,
      shippingCents: result.shippingCents,
      returnCostCents: result.returnCostCents,
      netProfitCents: result.netProfitCents,
      deliveryRate: result.deliveryRate,
      computedAt: new Date(),
    },
  })
}

export async function recomputePnlJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ days: number }> {
  const input = (payload ?? {}) as { orgId?: string; days?: number }
  const orgId = ctx.orgId ?? input.orgId
  if (!orgId) throw new Error('intelligence.recompute necesita orgId')

  // 30 días hacia atrás: en COD una orden de hace tres semanas todavía puede
  // cambiar de estado, y con ella el P&L de aquel día.
  const days = input.days ?? 30
  for (let i = 0; i < days; i++) {
    await recomputeDay(orgId, new Date(Date.now() - i * 86_400_000))
  }
  return { days }
}

export const intelligenceModule: ModuleManifest = {
  id: 'intelligence',
  label: 'Inteligencia',
  description: 'KPIs, rentabilidad real y gráficas. Se alimenta de Meta, Funnelish y Dropi.',
  department: 'DIRECCION',
  dependsOn: ['meta', 'funnelish', 'dropi'],

  nav: [
    { path: '', label: 'Tablero', icon: 'LayoutDashboard', order: 1, requires: 'intelligence.view' },
    { path: 'pnl', label: 'Rentabilidad', icon: 'TrendingUp', order: 2, requires: 'intelligence.financials' },
  ],

  permissions: [
    {
      key: 'intelligence.view',
      label: 'Ver el tablero',
      description: 'KPIs operativos: órdenes, entregas, efectividad.',
      defaultRoles: ['ADMIN', 'MEDIA_BUYER', 'OPERATIONS', 'ANALYST', 'VIEWER'],
    },
    {
      key: 'intelligence.financials',
      label: 'Ver rentabilidad',
      description: 'Utilidad neta, margen, costo de mercancía y ROAS real.',
      defaultRoles: ['ADMIN'],
      financial: true,
    },
  ],

  jobs: [
    {
      type: 'intelligence.recompute',
      label: 'Recalcular P&L diario',
      schedule: '45 * * * *', // media hora después del sync de Meta
      maxAttempts: 3,
      timeoutMs: 600_000,
      handler: recomputePnlJob,
    },
  ],
}
