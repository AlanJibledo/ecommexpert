import 'dotenv/config'
import { db } from '@/core/db'
import { hashPassword } from '@/core/auth/password'
import { recomputeDay } from '@/modules/intelligence/module'
import { rescoreCandidate, scanDropiCatalogJob } from '@/modules/research/module'
import { normalizeName } from '@/modules/research/domain/scoring'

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

  // ── Jerarquía de Meta ──────────────────────────────────────────────────────
  // Una cuenta, una campaña por producto y un anuncio por campaña. Los anuncios
  // llevan el mismo id que el `utmContent` de las órdenes: ese es el hilo que
  // conecta gasto publicitario con venta real.
  const adAccount = await db.adAccount.upsert({
    where: { orgId_externalId: { orgId: org.id, externalId: 'act_demo_1' } },
    create: {
      orgId: org.id,
      externalId: 'act_demo_1',
      name: 'Cuenta principal MX',
      currency: 'MXN',
      timezone: 'America/Mexico_City',
    },
    update: {},
  })

  const campaigns = []
  for (const [index, product] of products.entries()) {
    const campaign = await db.campaign.upsert({
      where: { orgId_externalId: { orgId: org.id, externalId: `camp_${index + 1}` } },
      create: {
        orgId: org.id,
        adAccountId: adAccount.id,
        externalId: `camp_${index + 1}`,
        name: `${product.name} · conversión`,
        objective: 'OUTCOME_SALES',
        status: 'ACTIVE',
      },
      update: {},
    })

    const adSet = await db.adSet.upsert({
      where: { orgId_externalId: { orgId: org.id, externalId: `adset_${index + 1}` } },
      create: {
        orgId: org.id,
        campaignId: campaign.id,
        externalId: `adset_${index + 1}`,
        name: 'Amplio · MX · 25-55',
        status: 'ACTIVE',
        dailyBudgetCents: 90_000,
      },
      update: {},
    })

    await db.ad.upsert({
      where: { orgId_externalId: { orgId: org.id, externalId: `ad_${index + 1}` } },
      create: {
        orgId: org.id,
        adSetId: adSet.id,
        externalId: `ad_${index + 1}`,
        name: `${product.name} · UGC 9:16`,
        status: 'ACTIVE',
      },
      update: {},
    })

    campaigns.push({ campaign, product, index })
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

    // Gasto del día repartido entre las campañas, con pesos distintos para que
    // el desglose por campaña tenga algo que decir: una gana, una empata y una
    // pierde. Un demo donde todo rinde igual no enseña a leer el tablero.
    const WEIGHTS = [0.45, 0.33, 0.22]
    // Gasto calibrado contra los márgenes de los tres productos para que el
    // demo tenga un ganador claro, uno apenas rentable y uno que pierde. Un
    // tablero donde todo está en rojo no deja ver si los colores discriminan.
    const dailySpendCents = 150_000 + ((d * 37) % 12) * 8_000

    for (const { campaign, index } of campaigns) {
      const spendCents = Math.round(dailySpendCents * WEIGHTS[index % WEIGHTS.length])
      const ordersForCampaign = Math.round(ORDERS_PER_DAY * WEIGHTS[index % WEIGHTS.length])

      const metrics = {
        spendCents,
        impressions: Math.round((42_000 + d * 300) * WEIGHTS[index % WEIGHTS.length]),
        clicks: Math.round((780 + d * 5) * WEIGHTS[index % WEIGHTS.length]),
        reach: Math.round(31_000 * WEIGHTS[index % WEIGHTS.length]),
        purchases: ordersForCampaign,
        purchaseValueCents: ordersForCampaign * 59_900,
        currency: 'MXN',
      }

      // El mismo dato en los tres niveles: así la pantalla de campañas puede
      // bajar de campaña a conjunto a anuncio sin volver a pedirle nada a Meta.
      for (const [level, externalId] of [
        ['CAMPAIGN', campaign.externalId],
        ['ADSET', `adset_${index + 1}`],
        ['AD', `ad_${index + 1}`],
      ] as const) {
        await db.adInsightDaily.upsert({
          where: {
            orgId_level_entityExternalId_date: {
              orgId: org.id,
              level,
              entityExternalId: externalId,
              date: day,
            },
          },
          create: { orgId: org.id, level, entityExternalId: externalId, date: day, ...metrics },
          update: metrics,
        })
      }
    }

    for (let i = 0; i < ORDERS_PER_DAY; i++) {
      // El producto se elige con los mismos pesos que el gasto, para que la
      // atribución campaña → anuncio → orden sea coherente.
      const productIndex = i < 6 ? 0 : i < 11 ? 1 : 2
      const product = products[productIndex]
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
          utmSource: 'facebook',
          utmCampaign: `camp_${productIndex + 1}`,
          // El id del anuncio: el hilo que conecta gasto con venta.
          utmContent: `ad_${productIndex + 1}`,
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

  // ── Radar de productos ─────────────────────────────────────────────────────
  // Candidatos con perfiles de señal deliberadamente distintos, para que el
  // score se vea trabajando: uno maduro y probado, uno recién detectado, y uno
  // saturado de competencia que el motor debe castigar aunque tenga muchos
  // anuncios activos.
  const CANDIDATES = [
    {
      name: 'Cepillo alisador iónico',
      signals: { ad_age_days: 47, advertiser_count: 9, active_ads: 24, trend_slope: 18, stock_velocity: 12 },
    },
    {
      name: 'Proyector de estrellas para recámara',
      signals: { ad_age_days: 9, advertiser_count: 3, active_ads: 5, trend_slope: 64 },
    },
    {
      name: 'Mini aspiradora para auto',
      signals: { ad_age_days: 61, advertiser_count: 78, active_ads: 190, trend_slope: -22, stock_velocity: 4 },
    },
  ]

  for (const candidate of CANDIDATES) {
    const normalized = normalizeName(candidate.name)
    const row = await db.researchProduct.upsert({
      where: { orgId_normalizedName: { orgId: org.id, normalizedName: normalized } },
      create: { orgId: org.id, name: candidate.name, normalizedName: normalized, category: 'Descubrimiento' },
      update: { lastSeenAt: new Date() },
    })

    for (const [metric, value] of Object.entries(candidate.signals)) {
      const already = await db.researchSignal.findFirst({
        where: { researchProductId: row.id, metric },
      })
      if (!already) {
        await db.researchSignal.create({
          data: {
            researchProductId: row.id,
            // Estas señales vendrían de la Biblioteca de Anuncios o de un spy
            // tool; aquí se cargan a mano porque ninguna de esas fuentes es
            // accesible por API (ver sección 8 del spec).
            source: metric === 'stock_velocity' ? 'DROPI_CATALOG' : 'META_AD_LIBRARY',
            metric,
            value,
          },
        })
      }
    }

    await rescoreCandidate(row.id)
  }

  // Los productos del catálogo también entran al radar con su rotación real.
  await scanDropiCatalogJob(
    { orgId: org.id },
    { orgId: org.id, jobId: 'seed', attempt: 1, signal: new AbortController().signal },
  )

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
