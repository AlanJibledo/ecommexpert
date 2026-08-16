import { db } from '@/core/db'
import type { ModuleManifest } from '@/core/registry/types'
import { DEFAULT_QUOTE, type QuoteInput } from './domain/quote'

/**
 * Operaciones · Cotizador.
 *
 * Responde a la pregunta con la que empieza cualquier producto: **¿en cuánto lo
 * vendo?** Despeja el precio del margen objetivo contando todo lo que se va por
 * unidad entregada, incluido el costo de conseguir esa entrega en anuncios.
 *
 * Lo que aporta estar DENTRO del sistema y no ser una hoja aparte: los supuestos
 * no se escriben a mano. El costo sale del catálogo de Dropi, la efectividad de
 * entrega de tus envíos reales y el CPM y el CTR de tus campañas de Meta. Un
 * cotizador con los números de otro no sirve para decidir el precio del tuyo.
 */

export interface QuoteDefaults extends QuoteInput {
  /** De dónde salió cada supuesto, para poder mostrarlo en la interfaz. */
  provenance: Record<string, string>
}

/**
 * Arma los valores de partida mezclando la realidad de la organización con los
 * valores por defecto. Cada campo declara su procedencia: el usuario debe poder
 * distinguir «esto lo medí yo» de «esto es un supuesto genérico».
 */
export async function quoteDefaultsFor(
  orgId: string,
  productId?: string,
): Promise<QuoteDefaults> {
  const provenance: Record<string, string> = {}

  // ── Costos: del catálogo ───────────────────────────────────────────────────
  let productCents = 0
  if (productId) {
    const product = await db.product.findFirst({
      where: { id: productId, orgId },
      select: { costCents: true },
    })
    if (product?.costCents) {
      productCents = product.costCents
      provenance.productCents = 'Costo de proveedor del catálogo'
    }
  }

  // ── Flete y efectividad: de tus envíos reales ──────────────────────────────
  const since = new Date(Date.now() - 90 * 86_400_000)
  const shipments = await db.shipment.findMany({
    where: { orgId, createdAt: { gte: since } },
    select: { status: true, shippingCostCents: true },
  })

  let shippingCents = 9_900
  let dispatchRate = DEFAULT_QUOTE.logistics.dispatchRate
  let returnRate = DEFAULT_QUOTE.logistics.returnRate

  if (shipments.length > 0) {
    const withCost = shipments.filter((s) => s.shippingCostCents > 0)
    if (withCost.length > 0) {
      shippingCents = Math.round(
        withCost.reduce((sum, s) => sum + s.shippingCostCents, 0) / withCost.length,
      )
      provenance.shippingCents = `Promedio de ${withCost.length} envíos reales (90 días)`
    }

    const delivered = shipments.filter((s) => s.status === 'DELIVERED').length
    const returned = shipments.filter((s) => s.status === 'RETURNED').length
    if (delivered + returned > 0) {
      returnRate = returned / (delivered + returned)
      provenance.returnRate = `${delivered + returned} envíos resueltos (90 días)`
    }

    const cancelled = shipments.filter((s) => s.status === 'CANCELLED').length
    if (shipments.length > 0) {
      dispatchRate = (shipments.length - cancelled) / shipments.length
      provenance.dispatchRate = `${shipments.length} envíos creados (90 días)`
    }
  }

  // ── Embudo: de tus campañas ────────────────────────────────────────────────
  const insights = await db.adInsightDaily.aggregate({
    where: { orgId, level: 'CAMPAIGN', date: { gte: since } },
    _sum: { spendCents: true, impressions: true, clicks: true, purchases: true },
  })

  const funnel = { ...DEFAULT_QUOTE.funnel }
  const impressions = insights._sum.impressions ?? 0
  const clicks = insights._sum.clicks ?? 0
  const spend = insights._sum.spendCents ?? 0
  const purchases = insights._sum.purchases ?? 0

  if (impressions > 0 && spend > 0) {
    funnel.cpmCents = Math.round((spend / impressions) * 1000)
    provenance.cpmCents = 'CPM real de tus campañas (90 días)'
  }
  if (impressions > 0 && clicks > 0) {
    funnel.ctr = clicks / impressions
    provenance.ctr = 'CTR real de tus campañas (90 días)'
  }
  if (clicks > 0 && purchases > 0) {
    funnel.conversionRate = Math.min(1, purchases / clicks)
    provenance.conversionRate = 'Conversión real sobre clics (90 días)'
  }

  const codSetting = await db.orgSetting.findUnique({
    where: { orgId_key: { orgId, key: 'pricing.codRate' } },
  })

  return {
    costs: {
      productCents,
      shippingCents,
      fulfillmentCents: 0,
      codRate: typeof codSetting?.value === 'number' ? codSetting.value : 0.05,
    },
    funnel,
    logistics: { dispatchRate, returnRate },
    targetMargin: DEFAULT_QUOTE.targetMargin,
    adBudgetCents: DEFAULT_QUOTE.adBudgetCents,
    offers: DEFAULT_QUOTE.offers,
    includeOffers: false,
    provenance,
  }
}

export const pricingModule: ModuleManifest = {
  id: 'pricing',
  label: 'Operaciones · Cotizador',
  description: 'Calcula en cuánto vender un producto despejando el precio del margen objetivo.',
  department: 'OPERACIONES',
  dependsOn: ['dropi'],

  nav: [
    { path: 'pricing', label: 'Cotizador', icon: 'Calculator', order: 5, requires: 'pricing.view' },
  ],

  permissions: [
    {
      key: 'pricing.view',
      label: 'Usar el cotizador',
      description: 'Calcular precios de venta a partir de costos y métricas.',
      defaultRoles: ['ADMIN', 'OPERATIONS', 'ANALYST', 'MEDIA_BUYER'],
    },
    {
      key: 'pricing.margins',
      label: 'Ver costos y márgenes en el cotizador',
      description: 'El costo de proveedor y el margen resultante.',
      defaultRoles: ['ADMIN', 'OPERATIONS'],
      financial: true,
    },
  ],

  settings: [
    {
      key: 'pricing.codRate',
      label: 'Comisión de cobro contra entrega',
      description: 'Fracción del precio que se lleva la paquetería por cobrar. 0.05 = 5%.',
      type: 'number',
      default: 0.05,
      editableBy: ['OWNER', 'ADMIN'],
    },
  ],
}
