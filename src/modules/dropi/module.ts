import { z } from 'zod'
import { db } from '@/core/db'
import { readCredential, requireCredential } from '@/core/credentials/service'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import { DropiClient, type DropiConfig } from './client'

/**
 * Operaciones · Dropi — catálogo, órdenes y envíos.
 *
 * En el MVP sólo está viva la sincronización de catálogo: es lo que el Estudio
 * Creativo necesita para tomar la foto real del producto. Órdenes y envíos ya
 * tienen su modelo de datos y su lugar en el manifiesto, y se activan en la
 * siguiente etapa.
 */

function configFrom(values: Record<string, string>): DropiConfig {
  return {
    baseUrl: values.baseUrl || 'https://api.dropi.mx',
    apiKey: values.apiKey,
    authScheme: (values.authScheme as 'header' | 'bearer') || 'header',
    productsPath: values.productsPath || undefined,
    ordersPath: values.ordersPath || undefined,
  }
}

/** Sincroniza el catálogo completo. Idempotente: upsert por (org, source, externalId). */
export async function syncCatalogJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ created: number; updated: number; pages: number }> {
  const orgId = ctx.orgId ?? (payload as { orgId?: string })?.orgId
  if (!orgId) throw new Error('syncCatalog necesita orgId')

  const client = new DropiClient(configFrom(await requireCredential(orgId, 'dropi')))

  let page = 1
  let created = 0
  let updated = 0
  const MAX_PAGES = 100 // cortafuegos: si la paginación no termina, no giramos para siempre

  while (page <= MAX_PAGES) {
    const { items, hasMore } = await client.products(page)
    for (const item of items) {
      const existing = await db.product.findUnique({
        where: {
          orgId_source_externalId: { orgId, source: 'DROPI', externalId: item.externalId },
        },
        select: { id: true },
      })

      await db.product.upsert({
        where: {
          orgId_source_externalId: { orgId, source: 'DROPI', externalId: item.externalId },
        },
        create: {
          orgId,
          source: 'DROPI',
          externalId: item.externalId,
          sku: item.sku,
          name: item.name,
          description: item.description,
          category: item.category,
          priceCents: item.priceCents,
          costCents: item.costCents,
          currency: item.currency,
          imageUrls: item.imageUrls,
          stock: item.stock,
          active: item.active,
          raw: item.raw as never,
        },
        update: {
          name: item.name,
          description: item.description,
          category: item.category,
          priceCents: item.priceCents,
          costCents: item.costCents,
          imageUrls: item.imageUrls,
          stock: item.stock,
          active: item.active,
          raw: item.raw as never,
        },
      })
      if (existing) updated++
      else created++
    }
    if (!hasMore) break
    page++
  }

  return { created, updated, pages: page }
}

export const dropiModule: ModuleManifest = {
  id: 'dropi',
  label: 'Operaciones · Dropi',
  description: 'Catálogo de proveedores, órdenes y estados de envío.',
  department: 'OPERACIONES',

  nav: [
    { path: 'dropi/catalog', label: 'Catálogo', icon: 'Package', order: 10, requires: 'dropi.view' },
    { path: 'dropi/orders', label: 'Órdenes y envíos', icon: 'Truck', order: 11, requires: 'dropi.view' },
  ],

  permissions: [
    {
      key: 'dropi.view',
      label: 'Ver catálogo, órdenes y envíos',
      description: 'Lectura de la operación logística.',
      defaultRoles: ['ADMIN', 'OPERATIONS', 'MEDIA_BUYER', 'ANALYST', 'VIEWER'],
    },
    {
      key: 'dropi.sync',
      label: 'Forzar sincronización',
      description: 'Disparar a mano la importación del catálogo o de las órdenes.',
      defaultRoles: ['ADMIN', 'OPERATIONS'],
    },
    {
      key: 'dropi.costs',
      label: 'Ver costo de proveedor',
      description: 'El precio que te cobra el proveedor por producto. Revela tu margen.',
      defaultRoles: ['ADMIN', 'OPERATIONS'],
      financial: true,
    },
  ],

  credentials: [
    {
      key: 'dropi',
      label: 'Dropi',
      description: 'Catálogo, órdenes y estados de envío. Las rutas varían por país.',
      docsUrl: 'https://dropi.mx',
      required: false,
      fields: [
        {
          name: 'apiKey',
          label: 'Llave de integración',
          type: 'secret',
          help: 'Te la entrega el soporte de Dropi para tu cuenta.',
          schema: z.string().min(8, 'Se ve demasiado corta'),
        },
        {
          name: 'baseUrl',
          label: 'URL base',
          type: 'text',
          placeholder: 'https://api.dropi.mx',
          help: 'Cámbiala según tu país: .mx, .co, .ec',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'authScheme',
          label: 'Esquema de autenticación',
          type: 'text',
          placeholder: 'header',
          help: '"header" envía dropi-integration-key; "bearer" envía Authorization.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'productsPath',
          label: 'Ruta de productos',
          type: 'text',
          placeholder: '/products',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: async (values) => new DropiClient(configFrom(values)).ping(),
    },
  ],

  jobs: [
    {
      type: 'dropi.sync.catalog',
      label: 'Sincronizar catálogo',
      schedule: '0 */6 * * *', // cada 6 horas: el catálogo no cambia tan rápido
      maxAttempts: 3,
      timeoutMs: 300_000,
      handler: syncCatalogJob,
    },
  ],
}

/** Helper para la UI: ¿esta organización ya conectó Dropi? */
export async function dropiConfigured(orgId: string): Promise<boolean> {
  return (await readCredential(orgId, 'dropi')) !== null
}
