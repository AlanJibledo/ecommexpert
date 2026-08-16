'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/ui/icon'
import { Tag } from '@/ui/primitives'

/**
 * Pulsos en vivo del radar.
 *
 * Cada señal que entra aparece arriba con un destello. No es adorno: cuando
 * escaneas el catálogo o cargas observaciones, ver latir el flujo es lo que te
 * dice que el sistema está trabajando y de qué fuente viene cada dato.
 *
 * Se conecta por SSE, que reconecta solo si se cae la red. El indicador de
 * estado dice la verdad —«en vivo», «reconectando», «sin conexión»— en lugar de
 * fingir que todo va bien.
 */

interface Pulse {
  id: string
  sourceKey: string
  metric: string
  value: number
  note: string | null
  capturedAt: string
  product: { id: string; name: string; score: number } | null
}

type Status = 'connecting' | 'live' | 'reconnecting'

const MAX_PULSES = 24

export function PulseFeed({ sourceLabels }: { sourceLabels: Record<string, string> }) {
  const [pulses, setPulses] = useState<Pulse[]>([])
  const [status, setStatus] = useState<Status>('connecting')
  const [lastBeat, setLastBeat] = useState<number | null>(null)
  const sourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    const source = new EventSource('/api/research/pulse')
    sourceRef.current = source

    source.addEventListener('ready', () => setStatus('live'))
    source.addEventListener('heartbeat', () => {
      setStatus('live')
      setLastBeat(Date.now())
    })
    source.addEventListener('pulse', (event) => {
      const pulse = JSON.parse((event as MessageEvent).data) as Pulse
      setPulses((prev) => [pulse, ...prev].slice(0, MAX_PULSES))
      setLastBeat(Date.now())
    })
    // El navegador reintenta solo; aquí sólo se refleja el estado real.
    source.onerror = () => setStatus('reconnecting')

    return () => {
      source.close()
      sourceRef.current = null
    }
  }, [])

  const statusTone = status === 'live' ? 'positive' : status === 'connecting' ? 'neutral' : 'caution'
  const statusLabel =
    status === 'live' ? 'En vivo' : status === 'connecting' ? 'Conectando…' : 'Reconectando…'

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4 border-b border-rule pb-2">
        <h2 className="eyebrow flex items-center gap-2">
          <span className="relative flex size-2">
            {status === 'live' && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-60" />
            )}
            <span
              className={`relative inline-flex size-2 rounded-full ${
                status === 'live' ? 'bg-positive' : 'bg-ink-3'
              }`}
            />
          </span>
          Pulsos del radar
        </h2>
        <div className="flex items-center gap-3">
          <Tag tone={statusTone}>{statusLabel}</Tag>
          {lastBeat && (
            <span className="figure text-[11px] text-ink-3">
              {new Date(lastBeat).toLocaleTimeString('es-MX')}
            </span>
          )}
        </div>
      </div>

      {/* Región viva y educada: los pulsos se anuncian sin interrumpir lo que
          esté leyendo quien usa lector de pantalla. */}
      <ul role="log" aria-live="polite" aria-label="Señales entrantes del radar" className="space-y-0">
        {pulses.length === 0 ? (
          <li className="py-6 text-[13px] text-ink-3">
            Sin señales todavía. Pulsa «Escanear catálogo» o carga una observación y verás
            aparecer los pulsos aquí en cuanto entren.
          </li>
        ) : (
          pulses.map((pulse, i) => (
            <li
              key={pulse.id}
              className="animate-rise flex items-baseline gap-3 border-b border-rule-soft py-2 text-[12px]"
              style={{ ['--i' as string]: Math.min(i, 6) }}
            >
              <Icon name="Pulse" className="size-3.5 shrink-0 text-ink-3" />
              <span className="figure shrink-0 text-ink-3">
                {new Date(pulse.capturedAt).toLocaleTimeString('es-MX', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink-2">
                <span className="text-ink">{pulse.product?.name ?? 'Sin producto'}</span>
                {' · '}
                {pulse.metric}
                {' = '}
                <span className="figure text-ink">
                  {Number.isInteger(pulse.value) ? pulse.value : pulse.value.toFixed(2)}
                </span>
                {pulse.note && <span className="text-ink-3"> · {pulse.note}</span>}
              </span>
              <span className="shrink-0 text-ink-3">
                {sourceLabels[pulse.sourceKey] ?? pulse.sourceKey}
              </span>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}
