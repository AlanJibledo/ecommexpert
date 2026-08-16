import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Badge, Card, Empty, Stat, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../../sync-button'

/**
 * Catálogo importado de Dropi.
 *
 * El costo de proveedor y el margen se ocultan tras `dropi.costs`: un media
 * buyer no necesita saber cuánto te cuesta el producto, y en un SaaS multi-tenant
 * esa columna es justo la que no quieres filtrar.
 */
export default async function CatalogPage() {
  const session = await requirePageAccess('dropi.view')
  const seesCosts = can(registry, session.actor.role, 'dropi.costs')

  const products = await db.product.findMany({
    where: { orgId: session.org.id },
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    take: 500,
  })

  const activos = products.filter((p) => p.active)
  const sinFoto = products.filter((p) => p.imageUrls.length === 0).length
  const sinCosto = products.filter((p) => p.costCents === null).length

  return (
    <div className="px-6 py-5">
      <PageHeader
        title="Catálogo"
        subtitle={`${products.length} productos · fuente: Dropi y altas manuales`}
        actions={<SyncButton jobType="dropi.sync.catalog" label="Sincronizar catálogo" />}
      />

      {products.length === 0 ? (
        <Empty title="El catálogo está vacío">
          Carga la credencial de Dropi en <span className="text-ink-dim">Configuración →
          Conexiones</span> y pulsa «Sincronizar catálogo». La importación es idempotente:
          puedes repetirla sin duplicar nada.
        </Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Activos" value={activos.length} sub={`${products.length - activos.length} inactivos`} />
            <Stat
              label="Sin foto"
              value={sinFoto}
              tone={sinFoto > 0 ? 'warn' : 'good'}
              sub="El Estudio Creativo los necesita"
            />
            {seesCosts && (
              <Stat
                label="Sin costo cargado"
                value={sinCosto}
                tone={sinCosto > 0 ? 'warn' : 'good'}
                sub="Sin costo no hay utilidad calculable"
              />
            )}
            <Stat
              label="Sin stock"
              value={products.filter((p) => (p.stock ?? 0) <= 0).length}
              sub="Riesgo de vender lo que no hay"
            />
          </div>

          <Card>
            <Table>
              <THead>
                <Th width="56px">Foto</Th>
                <Th>Producto</Th>
                <Th>Categoría</Th>
                <Th align="right">Precio</Th>
                {seesCosts && <Th align="right">Costo</Th>}
                {seesCosts && <Th align="right">Margen</Th>}
                <Th align="right">Stock</Th>
                <Th align="center">Estado</Th>
              </THead>
              <TBody>
                {products.map((product) => {
                  const margen =
                    product.priceCents && product.costCents
                      ? (product.priceCents - product.costCents) / product.priceCents
                      : null

                  return (
                    <Tr key={product.id} muted={!product.active}>
                      <Td>
                        {product.imageUrls[0] ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={product.imageUrls[0]}
                            alt=""
                            className="size-9 rounded border border-line object-cover"
                          />
                        ) : (
                          <div className="grid size-9 place-items-center rounded border border-dashed border-line text-[9px] text-ink-faint">
                            sin
                          </div>
                        )}
                      </Td>
                      <Td className="text-ink">
                        <div className="max-w-[36ch] truncate">{product.name}</div>
                        {product.sku && (
                          <div className="font-mono text-[10px] text-ink-faint">{product.sku}</div>
                        )}
                      </Td>
                      <Td tone="dim">{product.category ?? '—'}</Td>
                      <Td align="right" numeric>
                        {product.priceCents ? money(product.priceCents, product.currency) : '—'}
                      </Td>
                      {seesCosts && (
                        <Td align="right" numeric tone="dim">
                          {product.costCents ? money(product.costCents, product.currency) : '—'}
                        </Td>
                      )}
                      {seesCosts && (
                        <Td
                          align="right"
                          numeric
                          tone={margen === null ? 'dim' : margen >= 0.6 ? 'good' : margen >= 0.4 ? 'warn' : 'bad'}
                        >
                          {percent(margen, 0)}
                        </Td>
                      )}
                      <Td align="right" numeric tone={(product.stock ?? 0) <= 0 ? 'bad' : undefined}>
                        {product.stock ?? '—'}
                      </Td>
                      <Td align="center">
                        {product.active ? (
                          <Badge tone="good">Activo</Badge>
                        ) : (
                          <Badge>Inactivo</Badge>
                        )}
                      </Td>
                    </Tr>
                  )
                })}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}
