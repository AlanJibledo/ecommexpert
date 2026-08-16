import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { Empty, Metric, MetricRow, Note, Section, Tag, count } from '@/ui/primitives'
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
    <>
      <PageHeader title="Órdenes entrantes" subtitle="Últimos 100 eventos recibidos por webhook" />

      <Section title="URL del webhook" note="Regístrala en Funnelish como webhook saliente de órdenes." index={0}>
        <code className="figure block break-all rounded-sm bg-sunken px-3 py-2.5 text-[12px] text-ink">
          {webhookUrl}
        </code>
        <div className="mt-3 max-w-2xl">
          <Note>
            El secreto de firma se carga en Configuración. Los eventos con firma inválida se
            guardan igual y se rechazan con 401: así puedes ver si alguien está tocando la puerta
            con la llave equivocada.
          </Note>
        </div>
      </Section>

      <div className="mt-10">
        {events.length === 0 ? (
          <Empty title="Todavía no llega ningún evento">
            En cuanto Funnelish dispare el primer webhook aparecerá aquí, aunque falle. Nada se
            descarta en silencio.
          </Empty>
        ) : (
          <>
            <MetricRow>
              <Metric label="Recibidos" value={count(events.length)} index={0} />
              <Metric label="Procesados" value={count(procesadas)} tone="positive" index={1} />
              <Metric
                label="Con error"
                value={count(conError)}
                tone={conError > 0 ? 'negative' : 'positive'}
                note="Firma válida pero falló al procesar"
                index={2}
              />
              <Metric
                label="Firma inválida"
                value={count(invalidas)}
                tone={invalidas > 0 ? 'caution' : 'positive'}
                note="Rechazados con 401"
                index={3}
              />
            </MetricRow>

            <div className="mt-8">
              <Section index={4}>
                <Table label="Eventos de webhook recibidos con su firma y estado de procesamiento">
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
                    {events.map((event, i) => (
                      <Tr key={event.id} index={i}>
                        <Td figure tone="dim">
                          {event.receivedAt.toLocaleString('es-MX', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Td>
                        <Td tone="strong">{event.source}</Td>
                        <Td tone="dim">{event.eventType}</Td>
                        <Td figure>{event.externalId ?? '—'}</Td>
                        <Td align="center">
                          <Tag tone={event.signatureValid ? 'positive' : 'negative'}>
                            {event.signatureValid ? 'válida' : 'inválida'}
                          </Tag>
                        </Td>
                        <Td align="center">
                          <Tag tone={event.processedAt ? 'positive' : event.error ? 'negative' : 'caution'}>
                            {event.processedAt ? 'procesado' : event.error ? 'falló' : 'pendiente'}
                          </Tag>
                        </Td>
                        <Td tone="dim">
                          <span className="block max-w-[42ch] truncate">{event.error ?? '—'}</span>
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </Section>
            </div>
          </>
        )}
      </div>
    </>
  )
}
