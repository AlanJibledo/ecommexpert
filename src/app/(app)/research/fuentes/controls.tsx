'use client'

import { useActionState, useState, useTransition } from 'react'
import { Button, Field, Note, Tag, fieldProps, inputClass } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import {
  addFactor,
  addSource,
  removeCustom,
  setFactorWeight,
  setSourceTrust,
  toggleFactor,
  toggleSource,
  type CustomState,
} from './actions'

/**
 * Controles de fuentes y factores.
 *
 * Cada cambio guarda al instante y encola un recálculo. Sin botón «guardar»: en
 * un panel de ajustes finos, obligarte a confirmar cada movimiento de peso
 * convierte una exploración de dos minutos en una de diez.
 *
 * Los números se muestran en las unidades en las que la gente piensa: la
 * confianza en porcentaje con una palabra al lado, y el peso como «% del score»
 * en vez del 0-1 interno. Nadie sabe qué significa que un factor pese 0.32; todo
 * el mundo entiende que vale un tercio de la nota.
 */

export function SourceToggle({ sourceKey, enabled }: { sourceKey: string; enabled: boolean }) {
  const [pending, start] = useTransition()
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-2">
      <input
        type="checkbox"
        checked={enabled}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked
          start(() => void toggleSource(sourceKey, next))
        }}
        className="size-4 accent-[var(--color-accent)]"
      />
      {enabled ? 'La estoy usando' : 'Apagada'}
    </label>
  )
}

/** Palabra para un nivel de confianza. Un 70% sin adjetivo no dice nada. */
function trustWord(trust: number): string {
  if (trust >= 0.9) return 'Le creo todo'
  if (trust >= 0.7) return 'Le creo bastante'
  if (trust >= 0.4) return 'Con reservas'
  if (trust > 0) return 'Casi no cuenta'
  return 'No cuenta'
}

export function TrustSlider({ sourceKey, trust }: { sourceKey: string; trust: number }) {
  const [pending, start] = useTransition()
  const [shown, setShown] = useState(trust)

  return (
    <div className="flex items-center gap-3">
      <label htmlFor={`trust-${sourceKey}`} className="sr-only">
        Cuánto le crees a esta fuente
      </label>
      <input
        id={`trust-${sourceKey}`}
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={shown}
        disabled={pending}
        onChange={(e) => {
          const value = Number(e.target.value)
          setShown(value)
          start(() => void setSourceTrust(sourceKey, value))
        }}
        className="w-24 accent-[var(--color-accent)]"
      />
      <span className="w-28 shrink-0 text-[12px] text-ink-2">
        <span className="figure">{Math.round(shown * 100)}%</span>
        <span className="block text-[11px] leading-tight text-ink-3">{trustWord(shown)}</span>
      </span>
    </div>
  )
}

export function FactorControls({
  factorKey,
  weight,
  enabled,
  builtIn,
  otherWeight,
}: {
  factorKey: string
  weight: number
  enabled: boolean
  builtIn: boolean
  /** Suma de los pesos de los DEMÁS factores activos, para calcular la parte. */
  otherWeight: number
}) {
  const [pending, start] = useTransition()
  const [shown, setShown] = useState(weight)

  // La parte que le toca a este factor si se queda con este peso. Se calcula en
  // el cliente para que el número se mueva mientras arrastras, no un segundo
  // después de soltar.
  const total = otherWeight + shown
  const share = enabled && total > 0 ? (shown / total) * 100 : 0

  return (
    <div className="flex items-center gap-4">
      <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-2">
        <input
          type="checkbox"
          checked={enabled}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked
            start(() => void toggleFactor(factorKey, next))
          }}
          className="size-4 accent-[var(--color-accent)]"
        />
        <span className="sr-only">Contar este factor en el score</span>
      </label>

      <label htmlFor={`weight-${factorKey}`} className="sr-only">
        Cuánto pesa este factor en el score
      </label>
      <input
        id={`weight-${factorKey}`}
        type="range"
        min={0.01}
        max={0.5}
        step={0.01}
        value={shown}
        disabled={pending || !enabled}
        onChange={(e) => {
          const value = Number(e.target.value)
          setShown(value)
          start(() => void setFactorWeight(factorKey, value))
        }}
        className="w-24 accent-[var(--color-accent)] disabled:opacity-40"
      />
      <span className="w-20 shrink-0 text-right text-[12px] text-ink-2">
        {enabled ? (
          <>
            <span className="figure">{share.toFixed(0)}%</span>
            <span className="block text-[11px] leading-tight text-ink-3">del score</span>
          </>
        ) : (
          <span className="text-[11px] text-ink-3">no cuenta</span>
        )}
      </span>

      {!builtIn && (
        <button
          type="button"
          onClick={() => start(() => void removeCustom('factor', factorKey))}
          className="text-ink-3 transition-colors hover:text-negative"
          aria-label="Eliminar factor"
          title="Eliminar factor"
        >
          <Icon name="Trash" className="size-4" />
        </button>
      )}
    </div>
  )
}

export function RemoveSourceButton({ sourceKey }: { sourceKey: string }) {
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => void removeCustom('source', sourceKey))}
      className="text-ink-3 transition-colors hover:text-negative"
      aria-label="Eliminar fuente"
      title="Eliminar fuente"
    >
      <Icon name="Trash" className="size-4" />
    </button>
  )
}

export function AddSourceForm() {
  const [state, action, pending] = useActionState<CustomState, FormData>(addSource, {})
  return (
    <form action={action} className="space-y-3">
      <Field id="src-label" label="¿Cómo se llama?">
        <input
          {...fieldProps('src-label', {})}
          name="label"
          required
          className={inputClass}
          placeholder="Grupo de WhatsApp de proveedores"
        />
      </Field>
      <Field id="src-desc" label="¿Qué te dice?" help="Se muestra en el radar, junto al score.">
        <input
          {...fieldProps('src-desc', { help: true })}
          name="description"
          className={inputClass}
          placeholder="Productos que los proveedores empiezan a empujar"
        />
      </Field>
      <div role="status" aria-live="polite" className="empty:hidden">
        {state.error && <Note tone="negative">{state.error}</Note>}
        {state.ok && <Note tone="positive">{state.ok}</Note>}
      </div>
      <Button type="submit" disabled={pending}>
        <Icon name="Plus" className="size-3.5" />
        {pending ? 'Creando…' : 'Añadir fuente'}
      </Button>
    </form>
  )
}

export function AddFactorForm({ sources }: { sources: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<CustomState, FormData>(addFactor, {})
  return (
    <form action={action} className="space-y-3">
      <Field id="fac-label" label="¿Qué quieres que cuente?">
        <input
          {...fieldProps('fac-label', {})}
          name="label"
          required
          className={inputClass}
          placeholder="Menciones en TikTok"
        />
      </Field>
      <Field
        id="fac-desc"
        label="¿Cómo lo vas a medir?"
        help="Se interpreta como una nota de 0 a 100: 0 es nada y 100 es lo máximo posible."
      >
        <input
          {...fieldProps('fac-desc', { help: true })}
          name="description"
          className={inputClass}
          placeholder="Videos orgánicos del producto en la última semana"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="fac-weight" label="Peso" help="0.01 poco · 0.5 muchísimo">
          <input
            {...fieldProps('fac-weight', { help: true })}
            name="weight"
            type="number"
            min={0.01}
            max={0.5}
            step={0.01}
            defaultValue={0.1}
            className={inputClass}
          />
        </Field>
        <Field id="fac-source" label="¿De dónde saldrá?">
          <select {...fieldProps('fac-source', {})} name="sourceKey" className={inputClass}>
            <option value="">Lo cargo yo</option>
            {sources.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div role="status" aria-live="polite" className="empty:hidden">
        {state.error && <Note tone="negative">{state.error}</Note>}
        {state.ok && <Note tone="positive">{state.ok}</Note>}
      </div>
      <Button type="submit" disabled={pending}>
        <Icon name="Plus" className="size-3.5" />
        {pending ? 'Creando…' : 'Añadir factor'}
      </Button>
    </form>
  )
}

/**
 * Qué tienes que hacer TÚ con esta fuente. Es la información que más falta hacía:
 * «Externa» no le dice a nadie que el dato hay que teclearlo.
 */
export function KindTag({ kind }: { kind: 'AUTOMATIC' | 'MANUAL' | 'EXTERNAL' }) {
  const map = {
    AUTOMATIC: { label: 'El sistema la lee solo', tone: 'positive' as const },
    MANUAL: { label: 'La cargas tú', tone: 'neutral' as const },
    EXTERNAL: { label: 'Sin API: la cargas tú', tone: 'caution' as const },
  }
  return <Tag tone={map[kind].tone}>{map[kind].label}</Tag>
}
