/**
 * Cotizador: en cuánto vender un producto.
 *
 * Portado del cotizador de E-CommExpert, con la misma matemática pero con dos
 * cambios deliberados que se explican abajo.
 *
 * ── La idea ─────────────────────────────────────────────────────────────────
 *
 * El precio no se pone «a ojo» ni multiplicando el costo por tres. Se DESPEJA
 * del margen que quieres, contando todo lo que se te va por unidad entregada:
 * producto, flete, fulfillment, el flete de las que se devuelven, la comisión
 * del cobro contra entrega, y —la parte que casi nadie mete— lo que cuesta
 * conseguir esa entrega en anuncios.
 *
 *   k     = entregas efectivas que produce cada peso de publicidad
 *   CPA   = 1 / k
 *   costo = producto + flete + fulfillment + flete de devoluciones + CPA
 *   precio = costo / (1 − %COD − margen)
 *
 * El denominador es la clave: el COD y el margen se cobran SOBRE el precio, así
 * que no se pueden sumar al costo, hay que despejarlos.
 */

export interface QuoteCosts {
  /** Lo que te cuesta el producto al proveedor. */
  productCents: number
  /** Flete de ida. */
  shippingCents: number
  /** Bodega, empaque, manejo. */
  fulfillmentCents: number
  /** Comisión del cobro contra entrega, como fracción del precio (0.05 = 5%). */
  codRate: number
}

export interface QuoteFunnel {
  /** Costo por mil impresiones, en centavos. */
  cpmCents: number
  /** Clics / impresiones. */
  ctr: number
  /** Visitas que sí cargan la página. */
  pageLoadRate: number
  /** Visitas que compran. */
  conversionRate: number
}

export interface QuoteLogistics {
  /** Órdenes que llegan a despacharse. */
  dispatchRate: number
  /** Despachos que vuelven. */
  returnRate: number
}

export interface QuoteOffer {
  label: string
  priceCents: number
  costCents: number
  /** Fracción de compradores que la toman. */
  takeRate: number
}

export interface QuoteInput {
  costs: QuoteCosts
  funnel: QuoteFunnel
  logistics: QuoteLogistics
  /** Margen que quieres, como fracción del precio (0.2 = 20%). */
  targetMargin: number
  /** Presupuesto publicitario del periodo, en centavos. Sólo proyecta volumen. */
  adBudgetCents: number
  offers: QuoteOffer[]
  includeOffers: boolean
}

export interface QuoteResult {
  /** Null cuando el margen pedido es imposible con esos costos. */
  recommendedPriceCents: number | null
  /** Por qué es imposible, cuando lo es. */
  impossibleReason: string | null

  /** Costo de anuncios por cada entrega efectiva. */
  cpaCents: number | null
  /** Flete perdido en devoluciones, repartido entre las entregas que sí llegan. */
  returnCostPerDeliveryCents: number | null
  unitCostCents: number | null

  /** Proyección con el presupuesto indicado. */
  projection: {
    impressions: number
    clicks: number
    visits: number
    orders: number
    dispatched: number
    returned: number
    delivered: number
    revenueCents: number
    offersRevenueCents: number
    totalRevenueCents: number
    totalCostsCents: number
    profitCents: number
    marginRate: number | null
    roas: number | null
    breakEvenRoas: number | null
    aovCents: number | null
    contributionPerUnitCents: number | null
  }
}

const safeDiv = (a: number, b: number): number | null => (b === 0 ? null : a / b)

export function computeQuote(input: QuoteInput): QuoteResult {
  const { costs, funnel, logistics, targetMargin, adBudgetCents, offers, includeOffers } = input

  const deliveryRate = logistics.dispatchRate * (1 - logistics.returnRate)

  // Entregas efectivas por cada centavo de publicidad.
  const k =
    (1000 / (funnel.cpmCents || Number.POSITIVE_INFINITY)) *
    funnel.ctr *
    funnel.pageLoadRate *
    funnel.conversionRate *
    deliveryRate

  const cpaCents = k > 0 && Number.isFinite(k) ? 1 / k : null

  // Flete de las devoluciones repartido entre las entregas que SÍ llegaron: por
  // cada 100 despachos con 30% de devolución, 70 entregas cargan con 30 fletes
  // perdidos. Dividir entre los despachos en vez de entre las entregas
  // subestima este costo — el cotizador original lo hacía de las dos formas en
  // sitios distintos y aquí se unifica en la correcta.
  const returnCostPerDeliveryCents =
    logistics.returnRate < 1
      ? (logistics.returnRate * costs.shippingCents) / (1 - logistics.returnRate)
      : null

  const unitCostCents =
    cpaCents !== null && returnCostPerDeliveryCents !== null
      ? costs.productCents +
        costs.shippingCents +
        costs.fulfillmentCents +
        returnCostPerDeliveryCents +
        cpaCents
      : null

  const denominator = 1 - costs.codRate - targetMargin

  let recommendedPriceCents: number | null = null
  let impossibleReason: string | null = null

  if (unitCostCents === null) {
    impossibleReason =
      logistics.returnRate >= 1
        ? 'Con 100% de devoluciones no hay entrega que cobrar.'
        : 'Con estas métricas de embudo no se genera ninguna entrega.'
  } else if (denominator <= 0) {
    impossibleReason = `El margen (${(targetMargin * 100).toFixed(0)}%) más la comisión COD (${(costs.codRate * 100).toFixed(0)}%) suman 100% o más del precio: no queda nada para cubrir costos. Baja el margen objetivo.`
  } else {
    recommendedPriceCents = Math.round(unitCostCents / denominator)
  }

  // ── Proyección de volumen con el presupuesto ───────────────────────────────
  const price = recommendedPriceCents ?? 0
  const impressions = funnel.cpmCents > 0 ? (adBudgetCents / funnel.cpmCents) * 1000 : 0
  const clicks = impressions * funnel.ctr
  const visits = clicks * funnel.pageLoadRate
  const orders = visits * funnel.conversionRate
  const dispatched = orders * logistics.dispatchRate
  const returned = dispatched * logistics.returnRate
  const delivered = dispatched - returned

  const revenueCents = delivered * price

  const activeOffers = includeOffers ? offers : []
  const offersRevenueCents = activeOffers.reduce(
    (sum, o) => sum + Math.ceil(o.takeRate * delivered) * o.priceCents,
    0,
  )
  const offersCostCents = activeOffers.reduce(
    (sum, o) => sum + Math.ceil(o.takeRate * delivered) * o.costCents,
    0,
  )

  const totalRevenueCents = revenueCents + offersRevenueCents
  const codCostCents = totalRevenueCents * costs.codRate

  const totalCostsCents =
    delivered * costs.productCents +
    offersCostCents +
    delivered * costs.shippingCents +
    returned * costs.shippingCents +
    delivered * costs.fulfillmentCents +
    codCostCents +
    adBudgetCents

  const profitCents = totalRevenueCents - totalCostsCents
  const aovCents = safeDiv(totalRevenueCents, delivered)

  // Margen de contribución por unidad: lo que deja cada entrega antes de
  // anuncios. Es el número contra el que se compara el CPA.
  const contributionPerUnitCents =
    aovCents === null || returnCostPerDeliveryCents === null
      ? null
      : aovCents -
        (costs.productCents +
          costs.shippingCents +
          costs.fulfillmentCents +
          returnCostPerDeliveryCents +
          aovCents * costs.codRate)

  return {
    recommendedPriceCents,
    impossibleReason,
    cpaCents: cpaCents === null ? null : Math.round(cpaCents),
    returnCostPerDeliveryCents:
      returnCostPerDeliveryCents === null ? null : Math.round(returnCostPerDeliveryCents),
    unitCostCents: unitCostCents === null ? null : Math.round(unitCostCents),
    projection: {
      impressions,
      clicks,
      visits,
      orders,
      dispatched,
      returned,
      delivered,
      revenueCents: Math.round(revenueCents),
      offersRevenueCents: Math.round(offersRevenueCents),
      totalRevenueCents: Math.round(totalRevenueCents),
      totalCostsCents: Math.round(totalCostsCents),
      profitCents: Math.round(profitCents),
      marginRate: safeDiv(profitCents, totalRevenueCents),
      roas: safeDiv(totalRevenueCents, adBudgetCents),
      breakEvenRoas:
        contributionPerUnitCents === null || aovCents === null || contributionPerUnitCents <= 0
          ? null
          : aovCents / contributionPerUnitCents,
      aovCents: aovCents === null ? null : Math.round(aovCents),
      contributionPerUnitCents:
        contributionPerUnitCents === null ? null : Math.round(contributionPerUnitCents),
    },
  }
}

/** Valores de arranque razonables para LATAM. Se sobrescriben con datos reales. */
export const DEFAULT_QUOTE: Omit<QuoteInput, 'costs'> = {
  funnel: { cpmCents: 8_000, ctr: 0.03, pageLoadRate: 0.8, conversionRate: 0.03 },
  logistics: { dispatchRate: 0.8, returnRate: 0.3 },
  targetMargin: 0.2,
  adBudgetCents: 1_000_000,
  offers: [
    { label: 'Envío prioritario', priceCents: 0, costCents: 0, takeRate: 0.4 },
    { label: 'Upsell', priceCents: 0, costCents: 0, takeRate: 0.2 },
    { label: 'Downsell', priceCents: 0, costCents: 0, takeRate: 0.1 },
  ],
  includeOffers: false,
}
