import { describe, expect, it } from 'vitest'
import { computeQuote, type QuoteInput } from '@/modules/pricing/domain/quote'

/**
 * El cotizador decide precios. Estas pruebas fijan la matemática para que un
 * refactor no cambie en silencio en cuánto vendes.
 */

function input(overrides: Partial<QuoteInput> = {}): QuoteInput {
  return {
    costs: { productCents: 18_000, shippingCents: 9_900, fulfillmentCents: 0, codRate: 0.05 },
    funnel: { cpmCents: 8_000, ctr: 0.03, pageLoadRate: 0.8, conversionRate: 0.03 },
    logistics: { dispatchRate: 0.8, returnRate: 0.3 },
    targetMargin: 0.2,
    adBudgetCents: 1_000_000,
    offers: [],
    includeOffers: false,
    ...overrides,
  }
}

describe('computeQuote · precio recomendado', () => {
  it('cubre todos los costos y deja el margen pedido', () => {
    const result = computeQuote(input())
    const price = result.recommendedPriceCents!

    expect(price).toBeGreaterThan(0)
    // El precio despejado debe cumplir: precio × (1 − COD − margen) = costo unitario.
    expect(price * (1 - 0.05 - 0.2)).toBeCloseTo(result.unitCostCents!, 0)
  })

  it('sube el precio cuando empeoran las devoluciones', () => {
    const bueno = computeQuote(input({ logistics: { dispatchRate: 0.8, returnRate: 0.1 } }))
    const malo = computeQuote(input({ logistics: { dispatchRate: 0.8, returnRate: 0.45 } }))
    expect(malo.recommendedPriceCents!).toBeGreaterThan(bueno.recommendedPriceCents!)
  })

  it('sube el precio cuando sube el CPM', () => {
    const barato = computeQuote(input({ funnel: { ...input().funnel, cpmCents: 4_000 } }))
    const caro = computeQuote(input({ funnel: { ...input().funnel, cpmCents: 16_000 } }))
    expect(caro.recommendedPriceCents!).toBeGreaterThan(barato.recommendedPriceCents!)
  })

  it('reparte el flete perdido entre las entregas que sí llegan', () => {
    // 30% de devoluciones: por cada 70 entregas hay 30 fletes perdidos.
    const result = computeQuote(input())
    expect(result.returnCostPerDeliveryCents).toBe(Math.round((0.3 * 9_900) / 0.7))
  })

  it('avisa en vez de devolver un número absurdo cuando el margen es imposible', () => {
    const result = computeQuote(input({ targetMargin: 0.96 }))
    expect(result.recommendedPriceCents).toBeNull()
    expect(result.impossibleReason).toMatch(/margen/i)
  })

  it('avisa cuando todo se devuelve', () => {
    const result = computeQuote(input({ logistics: { dispatchRate: 0.8, returnRate: 1 } }))
    expect(result.recommendedPriceCents).toBeNull()
    expect(result.impossibleReason).toMatch(/100% de devoluciones/i)
  })

  it('no revienta con un embudo en cero', () => {
    const result = computeQuote(
      input({ funnel: { cpmCents: 8_000, ctr: 0, pageLoadRate: 0.8, conversionRate: 0.03 } }),
    )
    expect(result.recommendedPriceCents).toBeNull()
    expect(result.impossibleReason).toBeTruthy()
  })
})

describe('computeQuote · proyección', () => {
  it('el embudo se encadena en el orden correcto', () => {
    const result = computeQuote(input())
    const p = result.projection
    expect(p.clicks).toBeLessThan(p.impressions)
    expect(p.visits).toBeLessThan(p.clicks)
    expect(p.orders).toBeLessThan(p.visits)
    expect(p.delivered).toBeLessThan(p.dispatched)
    expect(p.dispatched + 0.001).toBeGreaterThanOrEqual(p.delivered + p.returned)
  })

  it('vender al precio recomendado deja aproximadamente el margen pedido', () => {
    const result = computeQuote(input({ targetMargin: 0.25 }))
    // La proyección incluye el presupuesto completo como costo, así que el
    // margen resultante ronda el objetivo sin ser idéntico.
    expect(result.projection.marginRate!).toBeGreaterThan(0.1)
    expect(result.projection.marginRate!).toBeLessThan(0.4)
  })

  it('las ofertas sólo cuentan si se activan', () => {
    const offers = [{ label: 'Upsell', priceCents: 20_000, costCents: 5_000, takeRate: 0.3 }]
    const sin = computeQuote(input({ offers, includeOffers: false }))
    const con = computeQuote(input({ offers, includeOffers: true }))

    expect(sin.projection.offersRevenueCents).toBe(0)
    expect(con.projection.offersRevenueCents).toBeGreaterThan(0)
    expect(con.projection.totalRevenueCents).toBeGreaterThan(sin.projection.totalRevenueCents)
  })

  it('el ROAS de equilibrio es mayor que 1 cuando hay costos', () => {
    const result = computeQuote(input())
    expect(result.projection.breakEvenRoas!).toBeGreaterThan(1)
  })
})
