import { db } from '@/core/db'
import { getSession } from '@/lib/session'

/**
 * Flujo de pulsos del radar, por Server-Sent Events.
 *
 * Cada señal nueva que entra —una lectura de stock, una observación cargada a
 * mano, un dato de una fuente externa— sale por aquí en cuanto se escribe. Es
 * la diferencia entre un tablero que hay que recargar y uno que late.
 *
 * Por qué SSE y no WebSocket: el tráfico va en una sola dirección, SSE va sobre
 * HTTP normal (sin infraestructura extra) y el navegador reconecta solo. Un
 * WebSocket aquí sería complejidad sin beneficio.
 *
 * Por qué sondeo a la base y no escucha de Postgres: `LISTEN/NOTIFY` exige una
 * conexión dedicada por proceso y no sobrevive a un pool serverless. Una
 * consulta indexada cada 4 segundos sobre `(orgId, capturedAt)` cuesta menos
 * que esa complejidad, y el usuario no distingue 4 segundos de instantáneo.
 */

/**
 * Runtime de Node explícito: el adaptador de Postgres usa `net`, `tls` y `dns`,
 * que no existen en el runtime de Edge. Sin esta línea el build falla con siete
 * errores de módulo no encontrado que no dicen nada de la causa real.
 */
export const runtime = 'nodejs'

/** Nunca se cachea: es un flujo abierto, no una respuesta. */
export const dynamic = 'force-dynamic'

const POLL_MS = 4_000
const HEARTBEAT_MS = 25_000

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return new Response('No autorizado', { status: 401 })

  const orgId = session.org.id
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false
      // Se arranca desde "ahora": el flujo muestra lo que pasa a partir de que
      // lo abres, no un volcado del histórico.
      let cursor = new Date()

      const send = (event: string, data: unknown) => {
        if (closed) return
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }

      const close = () => {
        if (closed) return
        closed = true
        clearInterval(poll)
        clearInterval(heartbeat)
        try {
          controller.close()
        } catch {
          // El cliente ya cerró: no hay nada que hacer.
        }
      }

      const poll = setInterval(async () => {
        if (closed) return
        try {
          const signals = await db.researchSignal.findMany({
            where: { orgId, capturedAt: { gt: cursor } },
            orderBy: { capturedAt: 'asc' },
            take: 40,
            include: { product: { select: { id: true, name: true, score: true } } },
          })

          if (signals.length > 0) {
            cursor = signals[signals.length - 1].capturedAt
            for (const signal of signals) {
              send('pulse', {
                id: signal.id,
                sourceKey: signal.sourceKey,
                metric: signal.metric,
                value: signal.value,
                note: signal.note,
                capturedAt: signal.capturedAt.toISOString(),
                product: signal.product
                  ? { id: signal.product.id, name: signal.product.name, score: signal.product.score }
                  : null,
              })
            }
          }
        } catch (error) {
          send('error', { message: error instanceof Error ? error.message : 'error desconocido' })
        }
      }, POLL_MS)

      // Latido: mantiene viva la conexión frente a proxies que cortan por
      // inactividad, y le dice al cliente que el canal sigue abierto.
      const heartbeat = setInterval(() => send('heartbeat', { at: Date.now() }), HEARTBEAT_MS)

      request.signal.addEventListener('abort', close)
      send('ready', { at: Date.now() })
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Evita que un proxy intermedio acumule el flujo en un búfer.
      'X-Accel-Buffering': 'no',
    },
  })
}
