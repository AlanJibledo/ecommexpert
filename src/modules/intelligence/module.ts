import { db } from '@/core/db'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import {
  allocate,
  computePnl,
  splitOrderByProduct,
  type PnlOrderWithProducts,
  type PnlResult,
} from './domain/pnl'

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
 *
 * Por cada día se escriben tres cortes, distinguidos por `scope`:
 *   · "ALL:ALL"          — el total del día
 *   · ":<campaignId>"    — por campaña (el gasto es medido, no repartido)
 *   · "<productId>:"     — por producto (el gasto se reparte, ver abajo)
 */

function dayBounds(date: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  return { start, end: new Date(start.getTime() + 86_400_000) }
}

async function writeRow(params: {
  orgId: string
  date: Date
  scope: string
  productId: string | null
  campaignId: string | null
  result: PnlResult
}): Promise<void> {
  const { orgId, date, scope, productId, campaignId, result } = params
  const values = {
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
  }

  await db.dailyPnl.upsert({
    where: { orgId_date_scope: { orgId, date, scope } },
    create: { orgId, date, scope, productId, campaignId, ...values },
    update: { ...values, productId, campaignId, computedAt: new Date() },
  })
}

export async function recomputeDay(orgId: string, date: Date): Promise<void> {
  const { start, end } = dayBounds(date)

  const orders = await db.order.findMany({
    where: { orgId, placedAt: { gte: start, lt: end }, status: { not: 'CANCELLED' } },
    include: { lines: true, shipments: true },
  })

  // Gasto por campaña, medido. Nivel CAMPAIGN para no contar dos veces.
  const insights = await db.adInsightDaily.findMany({
    where: { orgId, level: 'CAMPAIGN', date: start },
    select: { entityExternalId: true, spendCents: true },
  })
  const spendByCampaignExternalId = new Map(
    insights.map((i) => [i.entityExternalId, i.spendCents]),
  )
  const totalSpendCents = insights.reduce((sum, i) => sum + i.spendCents, 0)

  // Atribución: la orden trae el id del anuncio en `utmContent`; de ahí se sube
  // a conjunto y a campaña. Las órdenes sin UTM reconocible quedan fuera del
  // corte por campaña —y eso se ve en la pantalla— en vez de repartirse a ojo.
  const ads = await db.ad.findMany({
    where: { orgId },
    select: { externalId: true, adSet: { select: { campaign: { select: { id: true, externalId: true } } } } },
  })
  const campaignByAdExternalId = new Map(
    ads.map((ad) => [ad.externalId, ad.adSet.campaign]),
  )

  const toPnlOrder = (order: (typeof orders)[number]): PnlOrderWithProducts => ({
    paymentMode: order.paymentMode,
    totalCents: order.totalCents,
    shippingCents: order.shippingCents,
    discountCents: order.discountCents,
    lines: order.lines.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      unitCostCents: l.unitCostCents,
    })),
    shipments: order.shipments.map((s) => ({
      status: s.status,
      shippingCostCents: s.shippingCostCents,
      codCollectedCents: s.codCollectedCents,
    })),
  })

  const all = orders.map(toPnlOrder)

  // ── Total del día ──────────────────────────────────────────────────────────
  await writeRow({
    orgId,
    date: start,
    scope: 'ALL:ALL',
    productId: null,
    campaignId: null,
    result: computePnl({ adSpendCents: totalSpendCents, orders: all }),
  })

  // ── Por campaña ────────────────────────────────────────────────────────────
  const ordersByCampaignId = new Map<string, PnlOrderWithProducts[]>()
  const campaignExternalIdById = new Map<string, string>()

  for (const order of orders) {
    const campaign = order.utmContent ? campaignByAdExternalId.get(order.utmContent) : undefined
    if (!campaign) continue
    campaignExternalIdById.set(campaign.id, campaign.externalId)
    const list = ordersByCampaignId.get(campaign.id) ?? []
    list.push(toPnlOrder(order))
    ordersByCampaignId.set(campaign.id, list)
  }

  // Toda campaña con gasto entra, aunque no haya vendido nada: una campaña que
  // quemó presupuesto sin órdenes es exactamente lo que hay que ver.
  const campaignsWithSpend = await db.campaign.findMany({
    where: { orgId, externalId: { in: [...spendByCampaignExternalId.keys()] } },
    select: { id: true, externalId: true },
  })
  for (const campaign of campaignsWithSpend) {
    campaignExternalIdById.set(campaign.id, campaign.externalId)
    if (!ordersByCampaignId.has(campaign.id)) ordersByCampaignId.set(campaign.id, [])
  }

  for (const [campaignId, campaignOrders] of ordersByCampaignId) {
    const externalId = campaignExternalIdById.get(campaignId)
    await writeRow({
      orgId,
      date: start,
      scope: `:${campaignId}`,
      productId: null,
      campaignId,
      result: computePnl({
        adSpendCents: externalId ? (spendByCampaignExternalId.get(externalId) ?? 0) : 0,
        orders: campaignOrders,
      }),
    })
  }

  // ── Por producto ───────────────────────────────────────────────────────────
  // Meta reporta gasto por anuncio, nunca por producto, así que el gasto por
  // producto es una ASIGNACIÓN. Pero no una a ojo: baja por el camino que sí
  // conocemos, campaña → órdenes → producto.
  //
  // Para cada campaña se reparte SU gasto medido entre los productos que esa
  // campaña vendió, en proporción al ingreso proyectado. Cuando una campaña
  // vende un solo producto —lo normal en dropshipping— la asignación coincide
  // exactamente con la medición, y las dos tablas de la pantalla cuadran.
  //
  // Se reparte por ingreso proyectado y no por confirmado a propósito: usar el
  // confirmado castigaría dos veces al producto con mala entrega, cargándole
  // además más gasto publicitario del que provocó.
  const ordersByProductId = new Map<string, PnlOrderWithProducts[]>()
  const spendAccumulator = new Map<string, number>()

  const attachProduct = (part: { productId: string; order: ReturnType<typeof splitOrderByProduct>[number]['order'] }) => {
    const list = ordersByProductId.get(part.productId) ?? []
    list.push({
      ...part.order,
      lines: part.order.lines.map((l) => ({ ...l, productId: part.productId })),
    })
    ordersByProductId.set(part.productId, list)
  }

  // Primero las órdenes atribuidas, campaña por campaña.
  const seen = new Set<string>()
  for (const [campaignId, campaignOrders] of ordersByCampaignId) {
    const externalId = campaignExternalIdById.get(campaignId)
    const campaignSpend = externalId ? (spendByCampaignExternalId.get(externalId) ?? 0) : 0

    const projectedByProduct = new Map<string, number>()
    for (const order of campaignOrders) {
      for (const part of splitOrderByProduct(order)) {
        projectedByProduct.set(
          part.productId,
          (projectedByProduct.get(part.productId) ?? 0) + part.order.totalCents,
        )
      }
    }

    const ids = [...projectedByProduct.keys()]
    const shares = allocate(campaignSpend, ids.map((id) => projectedByProduct.get(id) ?? 0))
    ids.forEach((id, i) => spendAccumulator.set(id, (spendAccumulator.get(id) ?? 0) + shares[i]))
  }

  // Después TODAS las órdenes —atribuidas o no— para que el ingreso por producto
  // sea completo. El gasto de las no atribuidas simplemente no existe.
  for (const order of orders) {
    const key = order.id
    if (seen.has(key)) continue
    seen.add(key)
    for (const part of splitOrderByProduct(toPnlOrder(order))) attachProduct(part)
  }

  for (const productId of ordersByProductId.keys()) {
    await writeRow({
      orgId,
      date: start,
      scope: `${productId}:`,
      productId,
      campaignId: null,
      result: computePnl({
        adSpendCents: spendAccumulator.get(productId) ?? 0,
        orders: ordersByProductId.get(productId) ?? [],
      }),
    })
  }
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
