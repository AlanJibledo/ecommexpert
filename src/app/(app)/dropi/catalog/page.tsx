import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Empty, Metric, MetricRow, Section, Tag, count, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../../sync-button'

/**
 * Catálogo importado de Dropi.
 *
 * El costo de proveedor y el margen se ocultan tras `dropi.costs`: un media
 * buyer no necesita saber cuánto te cuesta el producto, y en un SaaS
 * multi-tenant esa columna es justo la que no quieres filtrar.
 */
export default async function CatalogPage() {
  const session = await requirePageAccess('dropi.view')
  const seesCosts = can(registry, session.actor.role, 'dropi.costs')

  const products = await db.product.findMany({
    where: { orgId: session.org.id },
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    take: 500,
  })

  const activos = products.filter((p) => p.active).length
  const sinFoto = products.filter((p) => p.imageUrls.length === 0).length
  const sinCosto = products.filter((p) => p.costCents === null).length
  const sinStock = products.filter((p) => (p.stock ?? 0) <= 0).length

  return (
    <>
      <PageHeader
        title="Catálogo"
        subtitle={`${products.length} productos · Dropi y altas manuales`}
        actions={<SyncButton jobType="dropi.sync.catalog" label="Sincronizar catálogo" />}
      />

      {products.length === 0 ? (
        <Empty title="El catálogo está vacío">
          Carga la credencial de Dropi en Configuración y pulsa «Sincronizar catálogo». La
          importación es idempotente: puedes repetirla sin duplicar nada.
        </Empty>
      ) : (
        <>
          <MetricRow>
            <Metric
              label="Activos"
              value={count(activos)}
              note={`${products.length - activos} inactivos`}
              index={0}
            />
            <Metric
              label="Sin foto"
              value={count(sinFoto)}
              tone={sinFoto > 0 ? 'caution' : 'positive'}
              note="El Estudio Creativo las necesita"
              index={1}
            />
            {seesCosts && (
              <Metric
                label="Sin costo cargado"
                value={count(sinCosto)}
                tone={sinCosto > 0 ? 'caution' : 'positive'}
                note="Sin costo no hay utilidad calculable"
                index={2}
              />
            )}
            <Metric
              label="Sin stock"
              value={count(sinStock)}
              tone={sinStock > 0 ? 'negative' : 'positive'}
              note="Riesgo de vender lo que no hay"
              index={3}
            />
          </MetricRow>

          <div className="mt-8">
            <Section index={4}>
              <Table label="Catálogo de productos con precio, stock y estado">
                <THead>
                  <Th width="44px">{''}</Th>
                  <Th>Producto</Th>
                  <Th>Categoría</Th>
                  <Th align="right">Precio</Th>
                  {seesCosts && <Th align="right">Costo</Th>}
                  {seesCosts && <Th align="right">Margen</Th>}
                  <Th align="right">Stock</Th>
                  <Th align="center">Estado</Th>
                </THead>
                <TBody>
                  {products.map((product, i) => {
                    const margen =
                      product.priceCents && product.costCents
                        ? (product.priceCents - product.costCents) / product.priceCents
                        : null

                    return (
                      <Tr key={product.id} muted={!product.active} index={i}>
                        <Td>
                          {product.imageUrls[0] ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={product.imageUrls[0]}
                              alt=""
                              className="size-8 rounded-xs object-cover ring-1 ring-rule"
                            />
                          ) : (
                            <div className="size-8 rounded-xs bg-sunken" />
                          )}
                        </Td>
                        <Td tone="strong">
                          <div className="max-w-[38ch] truncate font-medium">{product.name}</div>
                          {product.sku && (
                            <div className="figure text-[11px] text-ink-3">{product.sku}</div>
                          )}
                        </Td>
                        <Td tone="dim">{product.category ?? '—'}</Td>
                        <Td align="right" figure>
                          {product.priceCents ? money(product.priceCents, product.currency) : '—'}
                        </Td>
                        {seesCosts && (
                          <Td align="right" figure tone="dim">
                            {product.costCents ? money(product.costCents, product.currency) : '—'}
                          </Td>
                        )}
                        {seesCosts && (
                          <Td
                            align="right"
                            figure
                            tone={
                              margen === null
                                ? 'dim'
                                : margen >= 0.6
                                  ? 'positive'
                                  : margen >= 0.4
                                    ? 'caution'
                                    : 'negative'
                            }
                          >
                            {percent(margen, 0)}
                          </Td>
                        )}
                        <Td
                          align="right"
                          figure
                          tone={(product.stock ?? 0) <= 0 ? 'negative' : undefined}
                        >
                          {product.stock ?? '—'}
                        </Td>
                        <Td align="center">
                          <Tag tone={product.active ? 'positive' : 'neutral'}>
                            {product.active ? 'Activo' : 'Inactivo'}
                          </Tag>
                        </Td>
                      </Tr>
                    )
                  })}
                </TBody>
              </Table>
            </Section>
          </div>
        </>
      )}
    </>
  )
}
