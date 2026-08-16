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

// ─────────────────────────────────────────────────────────────────────────────
// Reparto para el desglose por producto y por campaña
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reparte una cantidad entera entre varias partes según sus pesos, por el
 * método del resto mayor.
 *
 * Existe por una razón concreta: si cada parte se redondea por separado, la suma
 * de las partes no da el total. En un tablero eso significa que la utilidad de
 * los productos sumada no cuadra con la utilidad del periodo, y el usuario deja
 * de creerle a la pantalla —con razón—. Aquí la suma siempre cuadra al centavo.
 */
export function allocate(totalCents: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum <= 0 || weights.length === 0) {
    // Sin pesos no hay reparto justo posible: todo al primero es arbitrario,
    // así que se reparte en partes iguales.
    const base = Math.floor(totalCents / Math.max(1, weights.length))
    const result = weights.map(() => base)
    let left = totalCents - base * weights.length
    for (let i = 0; left > 0; i = (i + 1) % result.length, left--) result[i]++
    return result
  }

  const exact = weights.map((w) => (totalCents * w) / sum)
  const floors = exact.map(Math.floor)
  let remainder = totalCents - floors.reduce((a, b) => a + b, 0)

  const order = exact
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac)

  for (const { index } of order) {
    if (remainder <= 0) break
    floors[index]++
    remainder--
  }
  return floors
}

export interface PnlOrderLineWithProduct extends PnlOrderLine {
  productId: string | null
}

export interface PnlOrderWithProducts extends Omit<PnlOrder, 'lines'> {
  lines: PnlOrderLineWithProduct[]
}

/**
 * Parte una orden multiproducto en una orden sintética por producto.
 *
 * El flete y el efectivo cobrado se reparten en proporción al valor de cada
 * producto dentro de la orden: es un envío físico, no se puede duplicar su
 * costo en cada producto ni cargárselo entero a uno.
 *
 * Las órdenes de un solo producto —la mayoría en dropshipping— pasan intactas.
 */
export function splitOrderByProduct(
  order: PnlOrderWithProducts,
): { productId: string; order: PnlOrder }[] {
  const groups = new Map<string, PnlOrderLineWithProduct[]>()
  for (const line of order.lines) {
    if (!line.productId) continue // sin producto identificado no se puede atribuir
    const list = groups.get(line.productId) ?? []
    list.push(line)
    groups.set(line.productId, list)
  }
  if (groups.size === 0) return []

  const entries = [...groups.entries()]
  const values = entries.map(([, lines]) =>
    lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0),
  )

  const totals = allocate(order.totalCents, values)
  const shippings = allocate(order.shippingCents, values)
  const discounts = allocate(order.discountCents, values)

  return entries.map(([productId, lines], i) => ({
    productId,
    order: {
      paymentMode: order.paymentMode,
      totalCents: totals[i],
      shippingCents: shippings[i],
      discountCents: discounts[i],
      lines,
      shipments: order.shipments.map<PnlShipment>((shipment) => ({
        status: shipment.status,
        // El costo del envío se reparte una sola vez entre los productos.
        shippingCostCents: allocate(shipment.shippingCostCents, values)[i],
        codCollectedCents:
          shipment.codCollectedCents === null
            ? null
            : allocate(shipment.codCollectedCents, values)[i],
      })),
    },
  }))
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
