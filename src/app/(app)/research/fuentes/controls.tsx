'use client'

import { useActionState, useTransition } from 'react'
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
      {enabled ? 'Activa' : 'Apagada'}
    </label>
  )
}

export function TrustSlider({ sourceKey, trust }: { sourceKey: string; trust: number }) {
  const [pending, start] = useTransition()
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={`trust-${sourceKey}`} className="sr-only">
        Confianza de la fuente
      </label>
      <input
        id={`trust-${sourceKey}`}
        type="range"
        min={0}
        max={1}
        step={0.05}
        defaultValue={trust}
        disabled={pending}
        onChange={(e) => {
          const value = Number(e.target.value)
          start(() => void setSourceTrust(sourceKey, value))
        }}
        className="w-28 accent-[var(--color-accent)]"
      />
      <span className="figure w-10 text-[12px] text-ink-2">{Math.round(trust * 100)}%</span>
    </div>
  )
}

export function FactorControls({
  factorKey,
  weight,
  enabled,
  builtIn,
}: {
  factorKey: string
  weight: number
  enabled: boolean
  builtIn: boolean
}) {
  const [pending, start] = useTransition()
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
        <span className="sr-only">Activar factor</span>
      </label>

      <label htmlFor={`weight-${factorKey}`} className="sr-only">
        Peso del factor
      </label>
      <input
        id={`weight-${factorKey}`}
        type="range"
        min={0.01}
        max={0.5}
        step={0.01}
        defaultValue={weight}
        disabled={pending || !enabled}
        onChange={(e) => {
          const value = Number(e.target.value)
          start(() => void setFactorWeight(factorKey, value))
        }}
        className="w-28 accent-[var(--color-accent)] disabled:opacity-40"
      />
      <span className="figure w-10 text-right text-[12px] text-ink-2">{weight.toFixed(2)}</span>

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
      <Field id="src-label" label="Nombre de la fuente">
        <input
          {...fieldProps('src-label', {})}
          name="label"
          required
          className={inputClass}
          placeholder="Grupo de WhatsApp de proveedores"
        />
      </Field>
      <Field id="src-desc" label="Qué observa" help="Se muestra al lado del score.">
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
      <Field id="fac-label" label="Nombre del factor">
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
        label="Qué mide"
        help="Se interpreta como un índice de 0 a 100."
      >
        <input
          {...fieldProps('fac-desc', { help: true })}
          name="description"
          className={inputClass}
          placeholder="Videos orgánicos del producto en la última semana"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="fac-weight" label="Peso" help="0.01 a 0.5">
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
        <Field id="fac-source" label="Fuente que lo alimenta">
          <select {...fieldProps('fac-source', {})} name="sourceKey" className={inputClass}>
            <option value="">Sin fuente</option>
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

export function KindTag({ kind }: { kind: 'AUTOMATIC' | 'MANUAL' | 'EXTERNAL' }) {
  const map = {
    AUTOMATIC: { label: 'Automática', tone: 'positive' as const },
    MANUAL: { label: 'Manual', tone: 'neutral' as const },
    EXTERNAL: { label: 'Externa', tone: 'caution' as const },
  }
  return <Tag tone={map[kind].tone}>{map[kind].label}</Tag>
}
