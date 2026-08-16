import { createHmac } from 'node:crypto'
import { z } from 'zod'
import { db } from '@/core/db'
import { safeEqual } from '@/core/credentials/vault'
import type { ModuleManifest } from '@/core/registry/types'

/**
 * Ventas · Funnelish — recepción de órdenes por webhook.
 *
 * Dos decisiones que sostienen todo lo demás:
 *
 *  1. El payload crudo se guarda SIEMPRE en `WebhookEvent`, aunque el
 *     procesamiento falle. Si mañana hay un bug en la normalización, se
 *     reprocesa desde ahí sin haber perdido una sola venta.
 *  2. La idempotencia es por (org, source, externalId). Funnelish reintenta los
 *     webhooks que no responden 2xx a tiempo; sin esto, cada reintento sería
 *     una orden duplicada y un P&L inflado.
 */

interface FunnelishOrder {
  id?: string | number
  order_id?: string | number
  total?: number | string
  subtotal?: number | string
  shipping?: number | string
  discount?: number | string
  currency?: string
  payment_method?: string
  created_at?: string
  customer?: { name?: string; email?: string; phone?: string }
  shipping_address?: { country?: string; state?: string; city?: string }
  items?: { product_id?: string | number; sku?: string; name?: string; quantity?: number; price?: number | string }[]
  custom_fields?: Record<string, string>
  utm_source?: string
  utm_campaign?: string
  utm_content?: string
}

function money(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : 0
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/**
 * COD o prepago. Funnelish nombra los métodos de forma distinta según la
 * pasarela, así que se detecta por palabras clave y, si no se reconoce, se cae
 * al modo configurado por la organización — nunca se adivina en silencio.
 */
export function detectPaymentMode(method: string | undefined, fallback: 'COD' | 'PREPAID'): 'COD' | 'PREPAID' {
  if (!method) return fallback
  const normalized = method.toLowerCase()
  if (/cod|cash|contra ?entrega|contraentrega|efectivo/.test(normalized)) return 'COD'
  if (/card|tarjeta|stripe|paypal|paid|prepaid|mercado ?pago/.test(normalized)) return 'PREPAID'
  return fallback
}

export async function processFunnelishOrder(
  orgId: string,
  order: FunnelishOrder,
  fallbackMode: 'COD' | 'PREPAID',
): Promise<{ orderId: string; created: boolean }> {
  const externalId = String(order.id ?? order.order_id ?? '')
  if (!externalId) throw new Error('El webhook de Funnelish llegó sin id de orden')

  const existing = await db.order.findUnique({
    where: { orgId_source_externalId: { orgId, source: 'FUNNELISH', externalId } },
    select: { id: true },
  })

  const data = {
    paymentMode: detectPaymentMode(order.payment_method, fallbackMode),
    customerName: order.customer?.name ?? null,
    customerEmail: order.customer?.email ?? null,
    customerPhone: order.customer?.phone ?? null,
    country: order.shipping_address?.country ?? 'MX',
    state: order.shipping_address?.state ?? null,
    city: order.shipping_address?.city ?? null,
    totalCents: money(order.total),
    shippingCents: money(order.shipping),
    discountCents: money(order.discount),
    currency: order.currency ?? 'MXN',
    utmSource: order.utm_source ?? order.custom_fields?.utm_source ?? null,
    utmCampaign: order.utm_campaign ?? order.custom_fields?.utm_campaign ?? null,
    // utm_content lleva el ad id de Meta: es el hilo que conecta gasto con venta.
    utmContent: order.utm_content ?? order.custom_fields?.utm_content ?? null,
    placedAt: order.created_at ? new Date(order.created_at) : new Date(),
    raw: order as never,
  }

  const saved = await db.order.upsert({
    where: { orgId_source_externalId: { orgId, source: 'FUNNELISH', externalId } },
    create: { orgId, source: 'FUNNELISH', externalId, ...data },
    update: data,
  })

  // Las líneas se reemplazan enteras: es más simple y seguro que reconciliar,
  // y una orden tiene pocas líneas.
  await db.orderLine.deleteMany({ where: { orderId: saved.id } })
  for (const item of order.items ?? []) {
    const product = item.product_id
      ? await db.product.findFirst({
          where: { orgId, externalId: String(item.product_id) },
          select: { id: true, costCents: true },
        })
      : null

    await db.orderLine.create({
      data: {
        orderId: saved.id,
        productId: product?.id ?? null,
        sku: item.sku ?? null,
        name: item.name ?? 'Producto',
        quantity: item.quantity ?? 1,
        unitPriceCents: money(item.price),
        // El costo se congela al momento de la venta: el P&L histórico no debe
        // moverse cuando el proveedor cambie precios mañana.
        unitCostCents: product?.costCents ?? null,
      },
    })
  }

  return { orderId: saved.id, created: !existing }
}

export const funnelishModule: ModuleManifest = {
  id: 'funnelish',
  label: 'Ventas · Funnelish',
  description: 'Recibe las órdenes del checkout por webhook y las normaliza.',
  department: 'OPERACIONES',

  nav: [{ path: 'funnelish', label: 'Órdenes entrantes', icon: 'ShoppingCartSimple', order: 20, requires: 'funnelish.view' }],

  permissions: [
    {
      key: 'funnelish.view',
      label: 'Ver órdenes entrantes',
      description: 'Lectura del flujo de webhooks y las órdenes normalizadas.',
      defaultRoles: ['ADMIN', 'OPERATIONS', 'MEDIA_BUYER', 'ANALYST'],
    },
    {
      key: 'funnelish.replay',
      label: 'Reprocesar webhooks',
      description: 'Volver a procesar eventos guardados tras corregir un error.',
      defaultRoles: ['ADMIN'],
    },
  ],

  credentials: [
    {
      key: 'funnelish',
      label: 'Funnelish',
      description:
        'Secreto para validar la firma de los webhooks. La URL a registrar aparece abajo una vez guardado.',
      docsUrl: 'https://funnelish.com',
      required: false,
      fields: [
        {
          name: 'webhookSecret',
          label: 'Secreto del webhook',
          type: 'secret',
          help: 'El mismo valor que configures en Funnelish al crear el webhook saliente.',
          schema: z.string().min(8, 'Usa al menos 8 caracteres'),
        },
        {
          name: 'apiKey',
          label: 'API key (opcional)',
          type: 'secret',
          help: 'Sólo si quieres además consultar órdenes históricas.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      // No hay endpoint público que validar sin API key: se comprueba la forma
      // del secreto y se le dice al usuario qué falta, en vez de fingir un ping.
      verify: async (values) => {
        if (!values.webhookSecret || values.webhookSecret.length < 8) {
          return { ok: false, detail: 'El secreto del webhook es demasiado corto.' }
        }
        return {
          ok: true,
          detail:
            'Secreto guardado. La conexión se confirma sola cuando llegue el primer webhook firmado correctamente.',
        }
      },
    },
  ],

  settings: [
    {
      key: 'funnelish.defaultPaymentMode',
      label: 'Modo de cobro por defecto',
      description:
        'Se usa cuando el método de pago del checkout no se puede clasificar automáticamente.',
      type: 'enum',
      options: [
        { value: 'COD', label: 'Contra entrega (COD)' },
        { value: 'PREPAID', label: 'Pago anticipado' },
      ],
      default: 'COD',
      editableBy: ['OWNER', 'ADMIN'],
    },
  ],

  webhooks: [
    {
      slug: 'funnelish',
      label: 'Órdenes de Funnelish',
      async verifySignature({ rawBody, headers, secret }) {
        if (!secret) return false
        const provided =
          headers['x-funnelish-signature'] ?? headers['x-webhook-signature'] ?? headers['x-signature']
        if (!provided) return false
        const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
        return safeEqual(provided.replace(/^sha256=/, ''), expected)
      },
      async handler(payload, ctx) {
        const body = payload as { data?: FunnelishOrder; order?: FunnelishOrder } & FunnelishOrder
        const order = body.data ?? body.order ?? body

        const setting = await db.orgSetting.findUnique({
          where: { orgId_key: { orgId: ctx.orgId, key: 'funnelish.defaultPaymentMode' } },
        })
        const fallback = (setting?.value === 'PREPAID' ? 'PREPAID' : 'COD') as 'COD' | 'PREPAID'

        await processFunnelishOrder(ctx.orgId, order, fallback)
      },
    },
  ],
}
