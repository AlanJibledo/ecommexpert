'use client'

import { useActionState, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Field, Note, fieldProps, inputClass } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import type { MetricDefinition } from '@/modules/research/domain/catalog'
import {
  addObservation,
  removeCandidate,
  setCandidateStatus,
  type RadarState,
} from '../actions'

/**
 * Cargar un dato a mano.
 *
 * El corazón del módulo: es lo que permite usar la Biblioteca de Anuncios de
 * Meta, TikTok Creative Center o un spy tool sin raspar nada. Miras el número
 * con tus ojos, lo escribes aquí, y el score se mueve.
 *
 * La instrucción de DÓNDE sacar cada número se muestra al elegir la métrica, no
 * escondida en un tooltip. «Tiendas distintas que lo venden» sin decir dónde
 * contarlas es una casilla que se queda vacía para siempre.
 */
export function ObservationForm({
  productId,
  metrics,
  sources,
  defaultSourceByMetric,
  initialMetric,
}: {
  productId: string
  metrics: MetricDefinition[]
  sources: { key: string; label: string; enabled: boolean }[]
  defaultSourceByMetric: Record<string, string>
  initialMetric?: string
}) {
  const [state, action, pending] = useActionState<RadarState, FormData>(addObservation, {})
  const first = metrics[0]
  const [metricKey, setMetricKey] = useState(
    initialMetric && metrics.some((m) => m.key === initialMetric) ? initialMetric : first.key,
  )

  const metric = metrics.find((m) => m.key === metricKey) ?? first

  // La fuente que normalmente alimenta esta métrica va preseleccionada, PERO
  // sólo si está encendida: preseleccionar una fuente apagada haría que el dato
  // se guardara sin contar para el score, que es exactamente la confusión que
  // este módulo tenía que quitar.
  const natural = defaultSourceByMetric[metric.key]
  const suggested = sources.find((s) => s.key === natural)?.enabled ? natural : 'manual'

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="researchProductId" value={productId} />

      <Field id="obs-metric" label="Qué dato traes">
        <select
          {...fieldProps('obs-metric', {})}
          name="metric"
          value={metricKey}
          onChange={(e) => setMetricKey(e.target.value)}
          className={inputClass}
        >
          {metrics.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>

      {metric.howTo && (
        <div className="flex gap-2 border-l-2 border-l-rule py-1 pl-3">
          <Icon name="Info" className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
          <p className="text-[12px] leading-relaxed text-ink-2">{metric.howTo}</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="obs-value"
          label="Valor"
          help={`De ${metric.min} a ${metric.max}${metric.unit ? ` · en ${metric.unit}s` : ''}`}
        >
          <input
            {...fieldProps('obs-value', { help: true })}
            key={metric.key}
            name="value"
            type="number"
            required
            step="any"
            min={metric.min}
            max={metric.max}
            className={inputClass}
          />
        </Field>

        <Field id="obs-source" label="De dónde lo sacaste">
          <select
            {...fieldProps('obs-source', {})}
            key={`src-${metric.key}`}
            name="sourceKey"
            defaultValue={suggested}
            className={inputClass}
          >
            {sources.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
                {s.enabled ? '' : ' (apagada)'}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field id="obs-note" label="Nota" help="Opcional. El enlace, la fecha, lo que te ayude a recordar.">
        <input
          {...fieldProps('obs-note', { help: true })}
          name="note"
          className={inputClass}
          placeholder="Biblioteca de anuncios, búsqueda «lámpara luna»"
        />
      </Field>

      <div role="status" aria-live="polite" className="empty:hidden">
        {state.error && <Note tone="negative">{state.error}</Note>}
        {state.ok && <Note tone="positive">{state.ok}</Note>}
      </div>

      <Button type="submit" variant="primary" disabled={pending}>
        <Icon name="Plus" className="size-3.5" />
        {pending ? 'Guardando…' : 'Guardar dato'}
      </Button>
    </form>
  )
}

const STATUSES = [
  { key: 'WATCHING', label: 'En observación' },
  { key: 'TESTING', label: 'En prueba' },
  { key: 'WINNER', label: 'Ganador' },
  { key: 'DISCARDED', label: 'Descartado' },
] as const

export function StatusPicker({ productId, status }: { productId: string; status: string }) {
  const [pending, start] = useTransition()

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Estado del producto">
      {STATUSES.map((s) => {
        const active = s.key === status
        return (
          <button
            key={s.key}
            type="button"
            disabled={pending}
            aria-pressed={active}
            onClick={() => start(() => void setCandidateStatus(productId, s.key))}
            className={`min-h-9 rounded-sm border px-3 text-[13px] font-medium transition-colors duration-[130ms] disabled:opacity-45 ${
              active
                ? 'border-ink bg-ink text-paper'
                : 'border-field bg-raised text-ink-2 hover:border-ink-2 hover:text-ink'
            }`}
          >
            {s.label}
          </button>
        )
      })}
    </div>
  )
}

export function RemoveButton({ productId, name }: { productId: string; name: string }) {
  const [pending, start] = useTransition()
  const [armed, setArmed] = useState(false)
  const router = useRouter()

  // Confirmación en dos toques en vez de `confirm()`: el diálogo nativo del
  // navegador no es estilable ni anunciable de forma consistente, y esto deja
  // ver lo que se va a borrar mientras se decide.
  if (!armed) {
    return (
      <Button type="button" variant="quiet" onClick={() => setArmed(true)}>
        <Icon name="Trash" className="size-3.5" />
        Quitar del radar
      </Button>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-[12px] text-ink-2">¿Quitar «{name}» y sus datos?</span>
      <Button
        type="button"
        variant="danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await removeCandidate(productId)
            router.push('/research')
          })
        }
      >
        {pending ? 'Quitando…' : 'Sí, quitar'}
      </Button>
      <Button type="button" variant="quiet" onClick={() => setArmed(false)}>
        Cancelar
      </Button>
    </div>
  )
}
