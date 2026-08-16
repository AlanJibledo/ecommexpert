import { describe, expect, it } from 'vitest'
import { breakEvenCpaCents, computePnl, type PnlOrder } from '@/modules/intelligence/domain/pnl'

/**
 * El P&L es donde vive el dinero. Estas pruebas fijan las reglas de negocio que
 * no pueden cambiar por accidente en un refactor.
 */

function codOrder(overrides: Partial<PnlOrder> = {}): PnlOrder {
  return {
    paymentMode: 'COD',
    totalCents: 59_900,
    shippingCents: 0,
    discountCents: 0,
    lines: [{ quantity: 1, unitPriceCents: 59_900, unitCostCents: 18_000 }],
    shipments: [{ status: 'DELIVERED', shippingCostCents: 9_900, codCollectedCents: 59_900 }],
    ...overrides,
  }
}

describe('computePnl · COD', () => {
  it('no cuenta como ingreso una orden que sigue en tránsito', () => {
    const result = computePnl({
      adSpendCents: 10_000,
      orders: [
        codOrder({
          shipments: [{ status: 'IN_TRANSIT', shippingCostCents: 9_900, codCollectedCents: null }],
        }),
      ],
    })

    expect(result.revenueProjectedCents).toBe(59_900) // Meta ya la cuenta
    expect(result.revenueConfirmedCents).toBe(0) // el banco no
    expect(result.cogsCents).toBe(0) // el producto aún puede volver
    expect(result.shippingCents).toBe(9_900) // el flete de ida ya se pagó
  })

  it('cuenta ingreso y costo sólo al entregar', () => {
    const result = computePnl({ adSpendCents: 10_000, orders: [codOrder()] })

    expect(result.revenueConfirmedCents).toBe(59_900)
    expect(result.cogsCents).toBe(18_000)
    expect(result.netProfitCents).toBe(59_900 - 18_000 - 9_900 - 0 - 10_000)
  })

  it('en una devolución cobra el flete de ida y el de regreso, pero no la mercancía', () => {
    const result = computePnl({
      adSpendCents: 0,
      orders: [
        codOrder({
          shipments: [{ status: 'RETURNED', shippingCostCents: 9_900, codCollectedCents: null }],
        }),
      ],
    })

    expect(result.revenueConfirmedCents).toBe(0)
    expect(result.cogsCents).toBe(0) // el producto regresó al proveedor
    expect(result.shippingCents).toBe(9_900)
    expect(result.returnCostCents).toBe(9_900)
    expect(result.netProfitCents).toBe(-19_800)
  })

  it('respeta lo realmente cobrado cuando difiere del total (descuento en la puerta)', () => {
    const result = computePnl({
      adSpendCents: 0,
      orders: [
        codOrder({
          shipments: [{ status: 'DELIVERED', shippingCostCents: 0, codCollectedCents: 50_000 }],
        }),
      ],
    })
    expect(result.revenueConfirmedCents).toBe(50_000)
  })
})

describe('computePnl · prepago', () => {
  it('cuenta ingreso y costo al momento de la orden', () => {
    const result = computePnl({
      adSpendCents: 0,
      orders: [codOrder({ paymentMode: 'PREPAID', shipments: [] })],
    })
    expect(result.revenueConfirmedCents).toBe(59_900)
    expect(result.cogsCents).toBe(18_000)
  })
})

describe('computePnl · los dos ROAS', () => {
  it('expone la brecha entre lo que reporta Meta y lo que entró al banco', () => {
    // 10 órdenes, 7 entregadas: el caso normal de LATAM.
    const orders: PnlOrder[] = [
      ...Array.from({ length: 7 }, () => codOrder()),
      ...Array.from({ length: 3 }, () =>
        codOrder({
          shipments: [{ status: 'RETURNED', shippingCostCents: 9_900, codCollectedCents: null }],
        }),
      ),
    ]

    const result = computePnl({ adSpendCents: 300_000, orders })

    expect(result.deliveryRate).toBeCloseTo(0.7, 5)
    expect(result.projectedRoas).toBeCloseTo(599_000 / 300_000, 5)
    expect(result.realRoas).toBeCloseTo(419_300 / 300_000, 5)
    // La lección del negocio: el ROAS real es ~30% menor que el reportado.
    expect(result.realRoas!).toBeLessThan(result.projectedRoas!)
  })

  it('devuelve null en vez de dividir entre cero cuando no hubo gasto', () => {
    const result = computePnl({ adSpendCents: 0, orders: [codOrder()] })
    expect(result.realRoas).toBeNull()
    expect(result.projectedRoas).toBeNull()
  })

  it('deja la efectividad en null mientras nada se ha resuelto', () => {
    const result = computePnl({
      adSpendCents: 0,
      orders: [
        codOrder({
          shipments: [{ status: 'IN_TRANSIT', shippingCostCents: 0, codCollectedCents: null }],
        }),
      ],
    })
    expect(result.deliveryRate).toBeNull()
  })
})

describe('breakEvenCpaCents', () => {
  it('baja el CPA máximo conforme empeora la efectividad de entrega', () => {
    const base = {
      averageTicketCents: 59_900,
      averageCostCents: 18_000,
      averageShippingCents: 9_900,
    }
    const bueno = breakEvenCpaCents({ ...base, deliveryRate: 0.85 })
    const malo = breakEvenCpaCents({ ...base, deliveryRate: 0.55 })

    expect(bueno).toBeGreaterThan(malo)
    // Con 85% de entrega: (599-180-99)*0.85 − 99*0.15 = 272 − 14.85 ≈ $257
    expect(bueno).toBe(Math.round(32_000 * 0.85 - 9_900 * 0.15))
  })

  it('nunca devuelve un CPA negativo', () => {
    expect(
      breakEvenCpaCents({
        averageTicketCents: 20_000,
        averageCostCents: 18_000,
        averageShippingCents: 9_900,
        deliveryRate: 0.5,
      }),
    ).toBe(0)
  })
})
