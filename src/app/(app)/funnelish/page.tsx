import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { Badge, Card, Empty, Stat } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'

/**
 * Bitácora de webhooks entrantes.
 *
 * No es una pantalla decorativa: cuando un cliente jura que vendió y el tablero
 * no lo muestra, la respuesta está aquí. Se ve si el evento llegó, si la firma
 * era válida y si el procesamiento falló — con el payload crudo guardado para
 * reprocesar sin haber perdido nada.
 */
export default async function FunnelishPage() {
  const session = await requirePageAccess('funnelish.view')

  const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
  const webhookUrl = `${appUrl}/api/webhooks/funnelish/${session.org.id}`

  const events = await db.webhookEvent.findMany({
    where: { orgId: session.org.id },
    orderBy: { receivedAt: 'desc' },
    take: 100,
  })

  const invalidas = events.filter((e) => !e.signatureValid).length
  const conError = events.filter((e) => e.error !== null && e.signatureValid).length
  const procesadas = events.filter((e) => e.processedAt !== null).length

  return (
    <div className="px-6 py-5">
      <PageHeader
        title="Órdenes entrantes"
        subtitle="Últimos 100 eventos recibidos por webhook"
      />

      <Card className="mb-4" title="URL del webhook" hint="Regístrala en Funnelish como webhook saliente de órdenes">
        <code className="block break-all rounded border border-line-soft bg-canvas px-3 py-2 font-mono text-[11px] text-ink">
          {webhookUrl}
        </code>
        <p className="mt-2 text-[11px] text-ink-faint">
          El secreto de firma se carga en Configuración. Los eventos con firma inválida se
          guardan igual y se rechazan con 401: así puedes ver si alguien está tocando la puerta
          con la llave equivocada.
        </p>
      </Card>

      {events.length === 0 ? (
        <Empty title="Todavía no llega ningún evento">
          En cuanto Funnelish dispare el primer webhook aparecerá aquí, aunque falle. Nada se
          descarta en silencio.
        </Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Recibidos" value={events.length} />
            <Stat label="Procesados" value={procesadas} tone="good" />
            <Stat
              label="Con error"
              value={conError}
              tone={conError > 0 ? 'bad' : 'good'}
              sub="Firma válida pero falló al procesar"
            />
            <Stat
              label="Firma inválida"
              value={invalidas}
              tone={invalidas > 0 ? 'warn' : 'good'}
              sub="Rechazados con 401"
            />
          </div>

          <Card>
            <Table>
              <THead>
                <Th>Recibido</Th>
                <Th>Origen</Th>
                <Th>Evento</Th>
                <Th>Id externo</Th>
                <Th align="center">Firma</Th>
                <Th align="center">Estado</Th>
                <Th>Detalle</Th>
              </THead>
              <TBody>
                {events.map((event) => (
                  <Tr key={event.id}>
                    <Td numeric tone="dim">
                      {event.receivedAt.toLocaleString('es-MX', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Td>
                    <Td className="text-ink">{event.source}</Td>
                    <Td tone="dim">{event.eventType}</Td>
                    <Td className="font-mono text-[11px]">{event.externalId ?? '—'}</Td>
                    <Td align="center">
                      <Badge tone={event.signatureValid ? 'good' : 'bad'}>
                        {event.signatureValid ? 'válida' : 'inválida'}
                      </Badge>
                    </Td>
                    <Td align="center">
                      <Badge
                        tone={event.processedAt ? 'good' : event.error ? 'bad' : 'warn'}
                      >
                        {event.processedAt ? 'procesado' : event.error ? 'falló' : 'pendiente'}
                      </Badge>
                    </Td>
                    <Td tone="dim">
                      <span className="block max-w-[40ch] truncate">{event.error ?? '—'}</span>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}
