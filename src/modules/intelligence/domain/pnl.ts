import type { PaymentMode, ShipmentStatus } from '@/generated/prisma/enums'

/**
 * Reconstrucción del P&L diario. Lógica pura y testeable: aquí vive la única
 * definición de "cuánto gané" que usa todo el sistema.
 *
 * ── El problema que resuelve ────────────────────────────────────────────────
 *
 * En COD, el ROAS de Meta miente. Meta cuenta una compra cuando el cliente
 * llena el formulario del checkout; el dinero entra —si entra— entre 3 y 15
 * días después, cuando el paquete se entrega. Con una efectividad de entrega
 * del 65% (normal en LATAM), un ROAS reportado de 2.0 es en realidad 1.3, y la
 * diferencia entre esos dos números es la diferencia entre escalar y quebrar.
 *
 * Por eso se calculan DOS ingresos:
 *   · `revenueProjected`  — el valor de las órdenes tomadas. Es lo que ve Meta.
 *   · `revenueConfirmed`  — el dinero realmente cobrado. Es lo que ve tu banco.
 *
 * Y el costo de producto se cuenta cuando se incurre de verdad: en prepago al
 * momento de la orden, en COD sólo al entregar. Contar el costo de un paquete
 * devuelto como si fuera venta infla las pérdidas y hace pausar campañas sanas.
 */

export interface PnlOrderLine {
  quantity: number
  unitPriceCents: number
  unitCostCents: number | null
}

export interface PnlShipment {
  status: ShipmentStatus
  shippingCostCents: number
  codCollectedCents: number | null
}

export interface PnlOrder {
  paymentMode: PaymentMode
  totalCents: number
  shippingCents: number
  discountCents: number
  lines: PnlOrderLine[]
  /** Puede haber cero (aún sin guía) o varias (envío partido). */
  shipments: PnlShipment[]
}

export interface PnlInputs {
  adSpendCents: number
  orders: PnlOrder[]
}

export interface PnlResult {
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
  /** entregados / (entregados + devueltos). null si nada se ha resuelto aún. */
  deliveryRate: number | null
  /** Ingreso confirmado / gasto publicitario. El ROAS que sí puedes gastarte. */
  realRoas: number | null
  /** Ingreso proyectado / gasto. El que reporta Meta. Se muestra para contrastar. */
  projectedRoas: number | null
}

const DELIVERED: ShipmentStatus[] = ['DELIVERED']
const RETURNED: ShipmentStatus[] = ['RETURNED']

function cogsOf(order: PnlOrder): number {
  return order.lines.reduce((sum, line) => sum + (line.unitCostCents ?? 0) * line.quantity, 0)
}

export function computePnl(input: PnlInputs): PnlResult {
  let ordersCount = 0
  let deliveredCount = 0
  let returnedCount = 0
  let revenueProjectedCents = 0
  let revenueConfirmedCents = 0
  let cogsCents = 0
  let shippingCents = 0
  let returnCostCents = 0

  for (const order of input.orders) {
    ordersCount++
    revenueProjectedCents += order.totalCents

    const delivered = order.shipments.filter((s) => DELIVERED.includes(s.status))
    const returned = order.shipments.filter((s) => RETURNED.includes(s.status))
    deliveredCount += delivered.length
    returnedCount += returned.length

    // Flete de ida: se paga por todo lo que se despachó, entregado o no.
    shippingCents += order.shipments.reduce((sum, s) => sum + s.shippingCostCents, 0)

    // Flete de regreso: en la práctica el transportista cobra las dos piernas.
    // Se aproxima con el mismo costo de ida por cada devolución.
    returnCostCents += returned.reduce((sum, s) => sum + s.shippingCostCents, 0)

    if (order.paymentMode === 'PREPAID') {
      // El dinero ya entró al tomar la orden.
      revenueConfirmedCents += order.totalCents
      cogsCents += cogsOf(order)
      continue
    }

    // COD: sólo cuenta lo entregado.
    if (delivered.length > 0) {
      const collected = delivered.reduce(
        (sum, s) => sum + (s.codCollectedCents ?? order.totalCents),
        0,
      )
      revenueConfirmedCents += collected
      cogsCents += cogsOf(order)
    }
    // Si está en tránsito no suma nada todavía: ni ingreso ni costo de producto.
    // Si se devolvió, el producto vuelve al proveedor: tampoco hay costo de
    // mercancía, sólo el flete perdido, ya contado arriba.
  }

  const netProfitCents =
    revenueConfirmedCents - cogsCents - shippingCents - returnCostCents - input.adSpendCents

  const resolved = deliveredCount + returnedCount

  return {
    adSpendCents: input.adSpendCents,
    ordersCount,
    deliveredCount,
    returnedCount,
    revenueProjectedCents,
    revenueConfirmedCents,
    cogsCents,
    shippingCents,
    returnCostCents,
    netProfitCents,
    deliveryRate: resolved > 0 ? deliveredCount / resolved : null,
    realRoas: input.adSpendCents > 0 ? revenueConfirmedCents / input.adSpendCents : null,
    projectedRoas: input.adSpendCents > 0 ? revenueProjectedCents / input.adSpendCents : null,
  }
}

/**
 * Punto de equilibrio: cuánto puedes pagar por una orden antes de perder dinero,
 * dada tu efectividad de entrega. Es el número que un media buyer necesita ver
 * antes de subir presupuesto, y casi ningún panel lo muestra.
 */
export function breakEvenCpaCents(params: {
  averageTicketCents: number
  averageCostCents: number
  averageShippingCents: number
  deliveryRate: number
}): number {
  const { averageTicketCents, averageCostCents, averageShippingCents, deliveryRate } = params
  if (deliveryRate <= 0) return 0
  // Margen esperado por orden TOMADA = margen por entrega × probabilidad de
  // entrega − flete perdido en las que se devuelven.
  const marginPerDelivered = averageTicketCents - averageCostCents - averageShippingCents
  const lostFreight = averageShippingCents * (1 - deliveryRate)
  return Math.max(0, Math.round(marginPerDelivered * deliveryRate - lostFreight))
}
