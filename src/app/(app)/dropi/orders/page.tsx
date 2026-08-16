import { requirePageAccess } from '@/lib/session'
import type { ShipmentStatus } from '@/generated/prisma/enums'
import { Empty, Metric, MetricRow, Section, Tag, count, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { loadOrders, parseOrderFilters } from './data'
import { OrderFilters as Filters, Pagination } from './filters'

/**
 * Órdenes y su estado de envío.
 *
 * La pantalla se organiza alrededor de la pregunta que de verdad importa en
 * COD: *¿qué está detenido?* Por eso lo entregado se apaga —ya no hay nada que
 * hacer con ello— y lo que pide acción conserva el color.
 */

const STATUS_LABEL: Record<ShipmentStatus, string> = {
  PENDING: 'Sin guía',
  GUIDE_GENERATED: 'Guía generada',
  PICKED_UP: 'Recolectado',
  IN_TRANSIT: 'En tránsito',
  OUT_FOR_DELIVERY: 'En reparto',
  DELIVERED: 'Entregado',
  INCIDENT: 'Novedad',
  RETURNED: 'Devuelto',
  CANCELLED: 'Cancelado',
}

const STATUS_TONE: Record<
  ShipmentStatus,
  'neutral' | 'positive' | 'negative' | 'caution' | 'accent'
> = {
  PENDING: 'caution',
  GUIDE_GENERATED: 'neutral',
  PICKED_UP: 'neutral',
  IN_TRANSIT: 'accent',
  OUT_FOR_DELIVERY: 'accent',
  DELIVERED: 'positive',
  INCIDENT: 'caution',
  RETURNED: 'negative',
  CANCELLED: 'neutral',
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const session = await requirePageAccess('dropi.view')
  const filters = parseOrderFilters(await searchParams)

  const {
    orders,
    total,
    pageCount,
    delivered,
    returned,
    deliveryRate,
    pendientes,
    enCamino,
    enRiesgoCents,
  } = await loadOrders(session.org.id, filters)

  return (
    <>
      <PageHeader
        title="Órdenes y envíos"
        subtitle="Los conteos de arriba se calculan sobre el filtro aplicado, no sobre la página"
      />

      <Filters total={total} />

      {orders.length === 0 ? (
        <Empty title={total === 0 ? 'No han llegado órdenes' : 'Ninguna orden coincide con el filtro'}>
          {total === 0
            ? 'Las órdenes entran solas por el webhook de Funnelish. La URL para registrar está en Configuración.'
            : 'Prueba a ampliar el periodo o a limpiar los filtros.'}
        </Empty>
      ) : (
        <>
          <MetricRow>
            <Metric
              label="Requieren acción"
              value={count(pendientes)}
              tone={pendientes > 0 ? 'caution' : 'positive'}
              note="Sin guía o con novedad"
              index={0}
            />
            <Metric label="En camino" value={count(enCamino)} note="Aún sin resolver" index={1} />
            <Metric
              label="Efectividad de entrega"
              value={percent(deliveryRate)}
              tone={
                deliveryRate === null
                  ? 'neutral'
                  : deliveryRate >= 0.75
                    ? 'positive'
                    : deliveryRate >= 0.6
                      ? 'caution'
                      : 'negative'
              }
              note={`${delivered} entregadas · ${returned} devueltas`}
              index={2}
            />
            <Metric
              label="Dinero en la calle"
              value={money(enRiesgoCents)}
              note="COD despachado, todavía sin cobrar"
              index={3}
            />
          </MetricRow>

          <div className="mt-8">
            <Section index={4}>
              <Table label="Órdenes con cliente, destino, producto, total, modo de cobro y estado de envío">
                <THead>
                  <Th>Orden</Th>
                  <Th>Cliente</Th>
                  <Th>Destino</Th>
                  <Th>Producto</Th>
                  <Th align="right">Total</Th>
                  <Th align="center">Cobro</Th>
                  <Th align="center">Envío</Th>
                  <Th align="right">Fecha</Th>
                </THead>
                <TBody>
                  {orders.map((order, i) => {
                    const shipment = order.shipments.at(-1)
                    const status = shipment?.status ?? 'PENDING'
                    const resuelta = status === 'DELIVERED' || status === 'CANCELLED'

                    return (
                      <Tr key={order.id} muted={resuelta} index={i}>
                        <Td figure tone="strong">
                          {order.externalId}
                          {shipment?.trackingCode && (
                            <div className="text-[11px] text-ink-3">{shipment.trackingCode}</div>
                          )}
                        </Td>
                        <Td>{order.customerName ?? '—'}</Td>
                        <Td tone="dim">
                          {[order.city, order.state].filter(Boolean).join(', ') || order.country}
                        </Td>
                        <Td tone="dim">
                          <span className="block max-w-[30ch] truncate">
                            {order.lines.map((l) => `${l.quantity}× ${l.name}`).join(' · ') || '—'}
                          </span>
                        </Td>
                        <Td align="right" figure tone="strong">
                          {money(order.totalCents, order.currency)}
                        </Td>
                        <Td align="center">
                          <Tag tone={order.paymentMode === 'COD' ? 'caution' : 'positive'}>
                            {order.paymentMode === 'COD' ? 'Contra entrega' : 'Pagado'}
                          </Tag>
                        </Td>
                        <Td align="center">
                          <Tag tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Tag>
                        </Td>
                        <Td align="right" figure tone="dim">
                          {order.placedAt.toLocaleDateString('es-MX', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </Td>
                      </Tr>
                    )
                  })}
                </TBody>
              </Table>
              <Pagination page={filters.page} pageCount={pageCount} />
            </Section>
          </div>
        </>
      )}
    </>
  )
}
