import { describe, expect, it } from 'vitest'
import {
  allocate,
  breakEvenCpaCents,
  computePnl,
  splitOrderByProduct,
  type PnlOrder,
  type PnlOrderWithProducts,
} from '@/modules/intelligence/domain/pnl'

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

describe('allocate · reparto sin perder centavos', () => {
  it('la suma de las partes siempre da el total', () => {
    for (const total of [100, 999, 1_000_001, 7, 0]) {
      for (const weights of [[1, 1, 1], [3, 1], [5, 4, 3, 2, 1], [1]]) {
        expect(allocate(total, weights).reduce((a, b) => a + b, 0)).toBe(total)
      }
    }
  })

  it('reparte en proporción a los pesos', () => {
    expect(allocate(1000, [3, 1])).toEqual([750, 250])
  })

  it('con un total indivisible da los centavos sobrantes al de mayor resto', () => {
    // 10 entre tres partes iguales: 4/3/3, no 3/3/3 perdiendo un centavo.
    const result = allocate(10, [1, 1, 1])
    expect(result.reduce((a, b) => a + b, 0)).toBe(10)
    expect(Math.max(...result) - Math.min(...result)).toBeLessThanOrEqual(1)
  })

  it('sin pesos reparte en partes iguales en vez de dárselo todo al primero', () => {
    const result = allocate(9, [0, 0, 0])
    expect(result.reduce((a, b) => a + b, 0)).toBe(9)
    expect(Math.max(...result) - Math.min(...result)).toBeLessThanOrEqual(1)
  })
})

describe('splitOrderByProduct', () => {
  const multi: PnlOrderWithProducts = {
    paymentMode: 'COD',
    totalCents: 100_000,
    shippingCents: 0,
    discountCents: 0,
    lines: [
      { productId: 'a', quantity: 1, unitPriceCents: 75_000, unitCostCents: 20_000 },
      { productId: 'b', quantity: 1, unitPriceCents: 25_000, unitCostCents: 8_000 },
    ],
    shipments: [{ status: 'DELIVERED', shippingCostCents: 10_000, codCollectedCents: 100_000 }],
  }

  it('parte la orden en una por producto', () => {
    const parts = splitOrderByProduct(multi)
    expect(parts.map((p) => p.productId).sort()).toEqual(['a', 'b'])
  })

  it('reparte el flete en proporción al valor, sin duplicarlo', () => {
    const parts = splitOrderByProduct(multi)
    const fletes = parts.map((p) => p.order.shipments[0].shippingCostCents)
    expect(fletes.reduce((a, b) => a + b, 0)).toBe(10_000)
    expect(fletes).toEqual([7_500, 2_500])
  })

  it('la suma de las utilidades por producto cuadra con la de la orden completa', () => {
    const completa = computePnl({
      adSpendCents: 0,
      orders: [{ ...multi, lines: multi.lines.map(({ ...l }) => l) } as PnlOrder],
    })
    const porProducto = splitOrderByProduct(multi).map((p) =>
      computePnl({ adSpendCents: 0, orders: [p.order] }),
    )
    const sumaProductos = porProducto.reduce((sum, r) => sum + r.netProfitCents, 0)

    expect(sumaProductos).toBe(completa.netProfitCents)
  })

  it('ignora líneas sin producto identificado en vez de inventarles uno', () => {
    const parts = splitOrderByProduct({
      ...multi,
      lines: [{ productId: null, quantity: 1, unitPriceCents: 100_000, unitCostCents: 30_000 }],
    })
    expect(parts).toEqual([])
  })

  it('deja intacta una orden de un solo producto', () => {
    const parts = splitOrderByProduct({
      ...multi,
      lines: [{ productId: 'a', quantity: 1, unitPriceCents: 100_000, unitCostCents: 30_000 }],
    })
    expect(parts).toHaveLength(1)
    expect(parts[0].order.totalCents).toBe(100_000)
    expect(parts[0].order.shipments[0].shippingCostCents).toBe(10_000)
  })
})
