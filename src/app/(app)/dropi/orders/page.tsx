import { requirePageAccess } from '@/lib/session'
import type { ShipmentStatus } from '@/generated/prisma/enums'
import { Badge, Card, Empty, Stat, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { loadOrders } from './data'

/**
 * Órdenes y su estado de envío.
 *
 * La pantalla se organiza alrededor de la pregunta que de verdad importa en COD:
 * *¿qué está detenido?* Por eso las novedades y las devoluciones van arriba y en
 * color, y lo entregado se apaga: ya no hay nada que hacer con ello.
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

const STATUS_TONE: Record<ShipmentStatus, 'neutral' | 'good' | 'bad' | 'warn' | 'accent'> = {
  PENDING: 'warn',
  GUIDE_GENERATED: 'neutral',
  PICKED_UP: 'neutral',
  IN_TRANSIT: 'accent',
  OUT_FOR_DELIVERY: 'accent',
  DELIVERED: 'good',
  INCIDENT: 'warn',
  RETURNED: 'bad',
  CANCELLED: 'neutral',
}

/** Estados que requieren que alguien haga algo hoy. */
const NEEDS_ACTION: ShipmentStatus[] = ['PENDING', 'INCIDENT']

export default async function OrdersPage() {
  const session = await requirePageAccess('dropi.view')

  const { orders, delivered, returned, deliveryRate, pendientes, enCamino, enRiesgoCents } =
    await loadOrders(session.org.id)

  return (
    <div className="px-6 py-5">
      <PageHeader title="Órdenes y envíos" subtitle="Últimos 30 días · máximo 250 órdenes" />

      {orders.length === 0 ? (
        <Empty title="No han llegado órdenes">
          Las órdenes entran solas por el webhook de Funnelish. La URL para registrar está en{' '}
          <span className="text-ink-dim">Configuración → Conexiones</span>.
        </Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Requieren acción"
              value={pendientes}
              tone={pendientes > 0 ? 'warn' : 'good'}
              sub="Sin guía o con novedad"
            />
            <Stat label="En camino" value={enCamino} sub="Aún sin resolver" />
            <Stat
              label="Efectividad de entrega"
              value={percent(deliveryRate)}
              tone={
                deliveryRate === null
                  ? 'neutral'
                  : deliveryRate >= 0.75
                    ? 'good'
                    : deliveryRate >= 0.6
                      ? 'warn'
                      : 'bad'
              }
              sub={`${delivered} entregadas · ${returned} devueltas`}
            />
            <Stat
              label="Dinero en la calle"
              value={money(enRiesgoCents)}
              sub="COD despachado, todavía sin cobrar"
            />
          </div>

          <Card>
            <Table>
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
                {orders.map((order) => {
                  const shipment = order.shipments.at(-1)
                  const status = shipment?.status ?? 'PENDING'
                  const resuelta = status === 'DELIVERED' || status === 'CANCELLED'

                  return (
                    <Tr key={order.id} muted={resuelta}>
                      <Td className="font-mono text-[11px] text-ink">
                        {order.externalId}
                        {shipment?.trackingCode && (
                          <div className="text-[10px] text-ink-faint">{shipment.trackingCode}</div>
                        )}
                      </Td>
                      <Td>{order.customerName ?? '—'}</Td>
                      <Td tone="dim">
                        {[order.city, order.state].filter(Boolean).join(', ') || order.country}
                      </Td>
                      <Td tone="dim">
                        <span className="block max-w-[28ch] truncate">
                          {order.lines.map((l) => `${l.quantity}× ${l.name}`).join(' · ') || '—'}
                        </span>
                      </Td>
                      <Td align="right" numeric className="text-ink">
                        {money(order.totalCents, order.currency)}
                      </Td>
                      <Td align="center">
                        <Badge tone={order.paymentMode === 'COD' ? 'warn' : 'good'}>
                          {order.paymentMode === 'COD' ? 'Contra entrega' : 'Pagado'}
                        </Badge>
                      </Td>
                      <Td align="center">
                        <Badge tone={STATUS_TONE[status]}>
                          {STATUS_LABEL[status]}
                          {NEEDS_ACTION.includes(status) ? ' ⚠' : ''}
                        </Badge>
                      </Td>
                      <Td align="right" numeric tone="dim">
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
          </Card>
        </>
      )}
    </div>
  )
}
