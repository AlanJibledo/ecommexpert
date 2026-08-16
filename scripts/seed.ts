import 'dotenv/config'
import { db } from '@/core/db'
import { hashPassword } from '@/core/auth/password'
import { recomputeDay } from '@/modules/intelligence/module'

/**
 * Siembra de desarrollo.
 *
 * Crea una organización con datos que se parecen a una operación COD real de
 * LATAM —incluida una efectividad de entrega del 68%, que es lo normal y no lo
 * ideal— para que el tablero muestre desde el primer minuto el problema que
 * este sistema existe para resolver, en vez de números redondos de demostración.
 *
 * Es idempotente: correrla dos veces no duplica nada.
 */

const EMAIL = 'demo@dropshiphq.local'
const PASSWORD = 'DropshipHQ2026'

const PRODUCTS = [
  {
    externalId: 'demo-1',
    name: 'Corrector de postura ajustable',
    description: 'Faja de neopreno con tirantes ajustables para corregir la postura al sentarse.',
    category: 'Salud',
    priceCents: 59900,
    costCents: 18000,
    stock: 240,
    imageUrls: ['https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=1200&q=80'],
  },
  {
    externalId: 'demo-2',
    name: 'Lámpara de escritorio con carga inalámbrica',
    description: 'Lámpara LED regulable con base de carga inalámbrica para teléfono.',
    category: 'Hogar',
    priceCents: 74900,
    costCents: 24500,
    stock: 96,
    imageUrls: ['https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=1200&q=80'],
  },
  {
    externalId: 'demo-3',
    name: 'Organizador de cocina extensible',
    description: 'Estante de acero extensible para aprovechar el espacio bajo el fregadero.',
    category: 'Hogar',
    priceCents: 44900,
    costCents: 13500,
    stock: 412,
    imageUrls: ['https://images.unsplash.com/photo-1556909212-d5b604d0c90d?w=1200&q=80'],
  },
]

async function main(): Promise<void> {
  const org = await db.organization.upsert({
    where: { slug: 'demo' },
    create: { name: 'Operación Demo', slug: 'demo' },
    update: {},
  })

  const user = await db.user.upsert({
    where: { email: EMAIL },
    create: { email: EMAIL, name: 'Alan (demo)', passwordHash: await hashPassword(PASSWORD) },
    update: {},
  })

  await db.membership.upsert({
    where: { userId_orgId: { userId: user.id, orgId: org.id } },
    create: { userId: user.id, orgId: org.id, role: 'OWNER' },
    update: { role: 'OWNER' },
  })

  await db.orgSetting.upsert({
    where: { orgId_key: { orgId: org.id, key: 'funnelish.defaultPaymentMode' } },
    create: { orgId: org.id, key: 'funnelish.defaultPaymentMode', value: 'COD' },
    update: {},
  })

  const products = []
  for (const product of PRODUCTS) {
    products.push(
      await db.product.upsert({
        where: {
          orgId_source_externalId: {
            orgId: org.id,
            source: 'DROPI',
            externalId: product.externalId,
          },
        },
        create: { orgId: org.id, source: 'DROPI', currency: 'MXN', ...product },
        update: product,
      }),
    )
  }

  // ── 30 días de operación simulada ──────────────────────────────────────────
  // Números elegidos para que el tablero cuente la verdad incómoda: el ROAS que
  // reporta Meta se ve sano, y la utilidad real apenas sobrevive.
  const DAYS = 30
  const ORDERS_PER_DAY = 14
  const DELIVERY_RATE = 0.68

  for (let d = DAYS - 1; d >= 0; d--) {
    const day = new Date(Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate(),
    ) - d * 86_400_000)

    // Gasto publicitario del día: entre $2,400 y $3,600 MXN.
    const spendCents = 240_000 + ((d * 37) % 12) * 10_000

    await db.adInsightDaily.upsert({
      where: {
        orgId_level_entityExternalId_date: {
          orgId: org.id,
          level: 'CAMPAIGN',
          entityExternalId: 'demo-campaign-1',
          date: day,
        },
      },
      create: {
        orgId: org.id,
        level: 'CAMPAIGN',
        entityExternalId: 'demo-campaign-1',
        date: day,
        spendCents,
        impressions: 42_000 + d * 300,
        clicks: 780 + d * 5,
        reach: 31_000,
        purchases: ORDERS_PER_DAY,
        purchaseValueCents: ORDERS_PER_DAY * 59_900,
        currency: 'MXN',
      },
      update: { spendCents },
    })

    for (let i = 0; i < ORDERS_PER_DAY; i++) {
      const product = products[(d + i) % products.length]
      const externalId = `demo-order-${d}-${i}`

      const order = await db.order.upsert({
        where: {
          orgId_source_externalId: { orgId: org.id, source: 'FUNNELISH', externalId },
        },
        create: {
          orgId: org.id,
          source: 'FUNNELISH',
          externalId,
          paymentMode: 'COD',
          status: 'CONFIRMED',
          customerName: `Cliente ${d}-${i}`,
          country: 'MX',
          state: ['Jalisco', 'CDMX', 'Nuevo León', 'Puebla'][(d + i) % 4],
          totalCents: product.priceCents ?? 59_900,
          shippingCents: 0,
          currency: 'MXN',
          utmContent: 'demo-ad-1',
          placedAt: day,
        },
        update: {},
      })

      const lineCount = await db.orderLine.count({ where: { orderId: order.id } })
      if (lineCount === 0) {
        await db.orderLine.create({
          data: {
            orderId: order.id,
            productId: product.id,
            name: product.name,
            quantity: 1,
            unitPriceCents: product.priceCents ?? 59_900,
            unitCostCents: product.costCents ?? 18_000,
          },
        })
      }

      // Los envíos de los últimos 4 días siguen en tránsito: así el tablero
      // muestra el retraso real entre "vendí" y "cobré".
      const inTransit = d < 4
      // Sorteo determinista pero bien repartido DENTRO de cada día. Un módulo
      // simple sobre (d*14+i) hacía que días completos salieran con cero
      // entregas: la gráfica se veía como sierra en vez de como una operación.
      const roll = (d * 31 + i * 17 + 7) % 100
      const delivered = !inTransit && roll < DELIVERY_RATE * 100

      const shipmentExternalId = `demo-ship-${d}-${i}`
      const existing = await db.shipment.findUnique({
        where: { orgId_externalId: { orgId: org.id, externalId: shipmentExternalId } },
      })
      if (!existing) {
        await db.shipment.create({
          data: {
            orgId: org.id,
            orderId: order.id,
            externalId: shipmentExternalId,
            carrier: 'Paquetería Demo',
            status: inTransit ? 'IN_TRANSIT' : delivered ? 'DELIVERED' : 'RETURNED',
            shippingCostCents: 9_900,
            codCollectedCents: delivered ? (product.priceCents ?? 59_900) : null,
            deliveredAt: delivered ? new Date(day.getTime() + 3 * 86_400_000) : null,
            returnedAt: !inTransit && !delivered ? new Date(day.getTime() + 6 * 86_400_000) : null,
          },
        })
      }
    }

    await recomputeDay(org.id, day)
  }

  process.stdout.write(
    [
      '',
      '  Siembra lista.',
      '',
      `  Organización : ${org.name}`,
      `  Correo       : ${EMAIL}`,
      `  Contraseña   : ${PASSWORD}`,
      '',
      '  Entra en http://localhost:3000 y cambia la contraseña antes de usar esto con datos reales.',
      '',
    ].join('\n'),
  )
}

main()
  .catch((error) => {
    process.stderr.write(`\n  La siembra falló: ${error.message}\n\n`)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
