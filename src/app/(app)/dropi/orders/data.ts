import { db } from '@/core/db'

/**
 * Carga de órdenes con su último envío y los conteos que encabezan la pantalla.
 *
 * Fuera del componente porque lee el reloj para acotar la ventana, y porque los
 * agregados se prueban mejor sin JSX de por medio.
 */
export async function loadOrders(orgId: string, days = 30, take = 250) {
  const since = new Date(Date.now() - days * 86_400_000)

  const orders = await db.order.findMany({
    where: { orgId, placedAt: { gte: since } },
    orderBy: { placedAt: 'desc' },
    take,
    include: {
      lines: { select: { name: true, quantity: true } },
      shipments: { orderBy: { createdAt: 'asc' } },
    },
  })

  const shipments = orders.flatMap((o) => o.shipments)
  const counts = shipments.reduce<Record<string, number>>((acc, s) => {
    acc[s.status] = (acc[s.status] ?? 0) + 1
    return acc
  }, {})

  const delivered = counts.DELIVERED ?? 0
  const returned = counts.RETURNED ?? 0
  const resolved = delivered + returned

  return {
    orders,
    delivered,
    returned,
    deliveryRate: resolved > 0 ? delivered / resolved : null,
    pendientes: (counts.PENDING ?? 0) + (counts.INCIDENT ?? 0),
    enCamino: (counts.IN_TRANSIT ?? 0) + (counts.OUT_FOR_DELIVERY ?? 0) + (counts.PICKED_UP ?? 0),
    // Dinero que todavía no es tuyo: COD despachado y sin resolver.
    enRiesgoCents: orders
      .filter(
        (o) =>
          o.paymentMode === 'COD' &&
          o.shipments.some((s) => !['DELIVERED', 'RETURNED', 'CANCELLED'].includes(s.status)),
      )
      .reduce((sum, o) => sum + o.totalCents, 0),
  }
}
