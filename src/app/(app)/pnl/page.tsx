import { requirePageAccess } from '@/lib/session'
import { Empty, Note, Section, Tag, money, percent } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { loadPnlBreakdown, type PnlRow } from './data'

/**
 * Rentabilidad. Dos cortes de la misma verdad: por producto y por campaña.
 *
 * La diferencia entre ambos NO es cosmética y la pantalla la declara:
 *   · Por campaña, el gasto publicitario está MEDIDO (Meta lo reporta así).
 *   · Por producto, el gasto BAJA POR SU CAMPAÑA: se reparte el gasto medido de
 *     cada campaña entre los productos que vendió.
 *
 * Callarse esa distinción sería la clase de detalle que hace que alguien mate
 * un producto rentable.
 */
export default async function PnlPage() {
  const session = await requirePageAccess('intelligence.financials')
  const { byProduct, byCampaign, unattributedOrders } = await loadPnlBreakdown(session.org.id)

  const hasData = byProduct.length > 0 || byCampaign.length > 0

  return (
    <>
      <PageHeader
        title="Rentabilidad"
        subtitle="Últimos 30 días · después de mercancía, fletes, devoluciones y anuncios"
        actions={<SyncButton jobType="intelligence.recompute" label="Recalcular" />}
      />

      {!hasData ? (
        <Empty title="Todavía no hay rentabilidad que desglosar">
          Hacen falta órdenes con productos identificados y gasto publicitario sincronizado.
          Conecta Meta, Funnelish y Dropi en Configuración.
        </Empty>
      ) : (
        <div className="space-y-12">
          <Section
            title="Por producto"
            note="El gasto baja por su campaña: se reparte el gasto medido de cada campaña entre los productos que vendió. Si una campaña vende un solo producto, coincide con la tabla de abajo."
            index={0}
          >
            <BreakdownTable rows={byProduct} firstColumn="Producto" />
          </Section>

          <Section
            title="Por campaña"
            note="Aquí el gasto sí está medido: Meta lo reporta por campaña. Las órdenes se atribuyen por el id de anuncio que viaja en el UTM del checkout."
            actions={
              unattributedOrders > 0 ? (
                <Tag tone="caution">{unattributedOrders} órdenes sin atribuir</Tag>
              ) : (
                <Tag tone="positive">Todas las órdenes atribuidas</Tag>
              )
            }
            index={1}
          >
            <BreakdownTable rows={byCampaign} firstColumn="Campaña" />
            {unattributedOrders > 0 && (
              <div className="mt-4 max-w-2xl">
                <Note tone="caution">
                  Esas órdenes llegaron sin un <code className="font-mono">utm_content</code>{' '}
                  reconocible, así que no se pueden asignar a ninguna campaña. Revisa que el
                  checkout de Funnelish esté pasando el id del anuncio.
                </Note>
              </div>
            )}
          </Section>
        </div>
      )}
    </>
  )
}

function BreakdownTable({ rows, firstColumn }: { rows: PnlRow[]; firstColumn: string }) {
  if (!rows.length) return <p className="text-[13px] text-ink-3">Sin datos en el periodo.</p>

  const maxRevenue = Math.max(...rows.map((r) => r.revenueConfirmedCents), 1)

  return (
    <Table label={`Rentabilidad por ${firstColumn.toLowerCase()}: órdenes, entrega, ingreso cobrado, gasto, costos, utilidad, margen y ROAS real`}>
      <THead>
        <Th>{firstColumn}</Th>
        <Th align="right">Órdenes</Th>
        <Th align="right">Entrega</Th>
        <Th align="right">Ingreso cobrado</Th>
        <Th align="right">Anuncios</Th>
        <Th align="right">Mercancía + fletes</Th>
        <Th align="right">Utilidad</Th>
        <Th align="right">Margen</Th>
        <Th align="right">ROAS real</Th>
      </THead>
      <TBody>
        {rows.map((row, i) => (
          <Tr key={row.id} index={i}>
            <Td tone="strong">
              <div className="flex items-center gap-3">
                <span className="max-w-[24ch] truncate font-medium">{row.name}</span>
                <Bar
                  value={row.revenueConfirmedCents}
                  max={maxRevenue}
                  tone={row.netProfitCents >= 0 ? 'positive' : 'negative'}
                  index={i}
                />
              </div>
            </Td>
            <Td align="right" figure>
              {row.ordersCount}
            </Td>
            <Td
              align="right"
              figure
              tone={
                row.deliveryRate === null
                  ? 'dim'
                  : row.deliveryRate >= 0.75
                    ? 'positive'
                    : row.deliveryRate >= 0.6
                      ? 'caution'
                      : 'negative'
              }
            >
              {percent(row.deliveryRate, 0)}
            </Td>
            <Td align="right" figure tone="strong">
              {money(row.revenueConfirmedCents)}
            </Td>
            <Td align="right" figure tone="dim">
              {money(row.adSpendCents)}
            </Td>
            <Td align="right" figure tone="dim">
              {money(row.cogsCents + row.shippingCents + row.returnCostCents)}
            </Td>
            <Td align="right" figure tone={row.netProfitCents >= 0 ? 'positive' : 'negative'}>
              {money(row.netProfitCents)}
            </Td>
            <Td
              align="right"
              figure
              tone={row.marginPct !== null && row.marginPct < 0 ? 'negative' : undefined}
            >
              {percent(row.marginPct, 0)}
            </Td>
            {/* El ROAS se colorea según la UTILIDAD, no según un umbral fijo.
                Un ROAS de 2.4 que pierde dinero no puede pintarse de verde: es
                exactamente la métrica que engaña a quien escala una campaña
                que no da. Si hay pérdida, el número se muestra en rojo aunque
                el ROAS «se vea bien». */}
            <Td
              align="right"
              figure
              tone={
                row.realRoas === null
                  ? 'dim'
                  : row.netProfitCents > 0
                    ? 'positive'
                    : row.netProfitCents === 0
                      ? 'caution'
                      : 'negative'
              }
            >
              {row.realRoas ? row.realRoas.toFixed(2) : '—'}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  )
}
