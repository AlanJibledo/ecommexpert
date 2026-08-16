import { db } from '@/core/db'
import type { OrderFilters } from './filter-schema'

export * from './filter-schema'

/**
 * Carga de órdenes con filtros y paginación en el SERVIDOR.
 *
 * Filtrar y paginar en el cliente obliga a traer las 40.000 órdenes del año
 * para mostrar 25. Aquí el filtro va a la consulta y sólo viaja la página que
 * se ve.
 *
 * Los conteos de la cabecera se calculan sobre el FILTRO aplicado, no sobre la
 * página: si buscas «Jalisco», la efectividad de entrega que ves es la de
 * Jalisco. Calcularla sobre los 25 visibles sería un número sin significado.
 */

/** Traduce los filtros a un `where` de Prisma. Un solo lugar, sin duplicar. */
function buildWhere(orgId: string, filters: OrderFilters) {
  const since = new Date(Date.now() - filters.days * 86_400_000)

  const where: Record<string, unknown> = {
    orgId,
    placedAt: { gte: since },
  }

  if (filters.q) {
    const q = filters.q
    where.OR = [
      { externalId: { contains: q, mode: 'insensitive' } },
      { customerName: { contains: q, mode: 'insensitive' } },
      { customerPhone: { contains: q } },
      { customerEmail: { contains: q, mode: 'insensitive' } },
      { city: { contains: q, mode: 'insensitive' } },
      { state: { contains: q, mode: 'insensitive' } },
      { shipments: { some: { trackingCode: { contains: q, mode: 'insensitive' } } } },
      { lines: { some: { name: { contains: q, mode: 'insensitive' } } } },
    ]
  }

  if (filters.paymentMode) where.paymentMode = filters.paymentMode

  if (filters.status === 'SIN_GUIA') {
    // «Sin guía» no es un estado de envío: es la ausencia de envío. Se consulta
    // como tal para que el filtro signifique lo que dice.
    where.shipments = { none: {} }
  } else if (filters.status) {
    where.shipments = { some: { status: filters.status } }
  }

  return where
}

export async function loadOrders(orgId: string, filters: OrderFilters) {
  const where = buildWhere(orgId, filters)

  const [orders, total, statusGroups, paymentGroups] = await Promise.all([
    db.order.findMany({
      where: where as never,
      orderBy: { placedAt: 'desc' },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      include: {
        lines: { select: { name: true, quantity: true } },
        shipments: { orderBy: { createdAt: 'asc' } },
      },
    }),
    db.order.count({ where: where as never }),
    // Conteos por estado sobre el filtro, para la cabecera y para los chips.
    db.shipment.groupBy({
      by: ['status'],
      where: { orgId, order: { is: where as never } },
      _count: { _all: true },
    }),
    db.order.groupBy({
      by: ['paymentMode'],
      where: where as never,
      _count: { _all: true },
    }),
  ])

  const byStatus = Object.fromEntries(
    statusGroups.map((g) => [g.status, g._count._all]),
  ) as Record<string, number>

  const delivered = byStatus.DELIVERED ?? 0
  const returned = byStatus.RETURNED ?? 0
  const resolved = delivered + returned

  // Dinero en la calle: COD despachado y sin resolver, dentro del filtro. Se
  // compone con AND en vez de esparcir el `where` para no pisar la condición de
  // envíos que el propio filtro pudo poner.
  const inFlight = await db.order.aggregate({
    where: {
      AND: [
        where as never,
        { paymentMode: 'COD' },
        { shipments: { some: { status: { notIn: ['DELIVERED', 'RETURNED', 'CANCELLED'] } } } },
      ],
    },
    _sum: { totalCents: true },
  })

  return {
    orders,
    total,
    pageCount: Math.max(1, Math.ceil(total / filters.pageSize)),
    byStatus,
    byPaymentMode: Object.fromEntries(
      paymentGroups.map((g) => [g.paymentMode, g._count._all]),
    ) as Record<string, number>,
    delivered,
    returned,
    deliveryRate: resolved > 0 ? delivered / resolved : null,
    pendientes: (byStatus.PENDING ?? 0) + (byStatus.INCIDENT ?? 0),
    enCamino:
      (byStatus.IN_TRANSIT ?? 0) + (byStatus.OUT_FOR_DELIVERY ?? 0) + (byStatus.PICKED_UP ?? 0),
    enRiesgoCents: inFlight._sum.totalCents ?? 0,
  }
}
