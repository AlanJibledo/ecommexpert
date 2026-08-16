import { requirePageAccess } from '@/lib/session'
import { Badge, Card, Empty, money, percent } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { loadPnlBreakdown, type PnlRow } from './data'

/**
 * Rentabilidad. Dos cortes de la misma verdad: por producto y por campaña.
 *
 * La diferencia entre ambos NO es cosmética y la pantalla la declara:
 *   · Por campaña, el gasto publicitario está MEDIDO (Meta lo reporta así).
 *   · Por producto, el gasto está REPARTIDO en proporción al ingreso proyectado,
 *     porque Meta no reporta gasto por producto. Es una asignación.
 *
 * Callarse esa distinción sería la clase de detalle que hace que alguien mate
 * un producto rentable.
 */
export default async function PnlPage() {
  const session = await requirePageAccess('intelligence.financials')
  const { byProduct, byCampaign, unattributedOrders } = await loadPnlBreakdown(session.org.id)

  const hasData = byProduct.length > 0 || byCampaign.length > 0

  return (
    <div className="px-6 py-5">
      <PageHeader
        title="Rentabilidad"
        subtitle="Últimos 30 días · utilidad después de mercancía, fletes, devoluciones y anuncios"
        actions={<SyncButton jobType="intelligence.recompute" label="Recalcular" />}
      />

      {!hasData ? (
        <Empty title="Todavía no hay rentabilidad que desglosar">
          Hacen falta órdenes con productos identificados y gasto publicitario sincronizado.
          Conecta Meta, Funnelish y Dropi en Configuración.
        </Empty>
      ) : (
        <div className="space-y-6">
          <Card
            title="Por producto"
            hint="El gasto baja por su campaña: se reparte el gasto medido de cada campaña entre los productos que vendió. Si una campaña vende un solo producto, coincide con la tabla de abajo."
          >
            <BreakdownTable rows={byProduct} firstColumn="Producto" />
          </Card>

          <Card
            title="Por campaña"
            hint="Aquí el gasto sí está medido: Meta lo reporta por campaña. Las órdenes se atribuyen por el id de anuncio que viaja en el UTM del checkout."
            actions={
              unattributedOrders > 0 ? (
                <Badge tone="warn">{unattributedOrders} órdenes sin atribuir</Badge>
              ) : null
            }
          >
            <BreakdownTable rows={byCampaign} firstColumn="Campaña" />
            {unattributedOrders > 0 && (
              <p className="mt-3 text-[11px] text-ink-faint">
                Esas órdenes llegaron sin un <code className="font-mono">utm_content</code>{' '}
                reconocible, así que no se pueden asignar a ninguna campaña. Revisa que el
                checkout de Funnelish esté pasando el id del anuncio.
              </p>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}

function BreakdownTable({ rows, firstColumn }: { rows: PnlRow[]; firstColumn: string }) {
  if (!rows.length) {
    return <p className="text-xs text-ink-faint">Sin datos en el periodo.</p>
  }

  const maxRevenue = Math.max(...rows.map((r) => r.revenueConfirmedCents), 1)

  return (
    <Table>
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
        {rows.map((row) => (
          <Tr key={row.id}>
            <Td className="text-ink">
              <div className="flex items-center gap-2">
                <span className="max-w-[22ch] truncate">{row.name}</span>
                <Bar
                  value={row.revenueConfirmedCents}
                  max={maxRevenue}
                  tone={row.netProfitCents >= 0 ? 'good' : 'bad'}
                />
              </div>
            </Td>
            <Td align="right" numeric>
              {row.ordersCount}
            </Td>
            <Td
              align="right"
              numeric
              tone={
                row.deliveryRate === null
                  ? 'dim'
                  : row.deliveryRate >= 0.75
                    ? 'good'
                    : row.deliveryRate >= 0.6
                      ? 'warn'
                      : 'bad'
              }
            >
              {percent(row.deliveryRate, 0)}
            </Td>
            <Td align="right" numeric>
              {money(row.revenueConfirmedCents)}
            </Td>
            <Td align="right" numeric tone="dim">
              {money(row.adSpendCents)}
            </Td>
            <Td align="right" numeric tone="dim">
              {money(row.cogsCents + row.shippingCents + row.returnCostCents)}
            </Td>
            <Td align="right" numeric tone={row.netProfitCents >= 0 ? 'good' : 'bad'}>
              {money(row.netProfitCents)}
            </Td>
            <Td align="right" numeric tone={row.marginPct !== null && row.marginPct < 0 ? 'bad' : undefined}>
              {percent(row.marginPct, 0)}
            </Td>
            <Td
              align="right"
              numeric
              tone={row.realRoas === null ? 'dim' : row.realRoas >= 1.6 ? 'good' : row.realRoas >= 1 ? 'warn' : 'bad'}
            >
              {row.realRoas ? row.realRoas.toFixed(2) : '—'}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  )
}
