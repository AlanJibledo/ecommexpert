import { clsx } from 'clsx'
import type { ReactNode } from 'react'

/** Piezas compartidas. Deliberadamente pocas: densidad y consistencia primero. */

export function Card({
  title,
  hint,
  actions,
  children,
  className,
}: {
  title?: ReactNode
  hint?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={clsx(
        'rounded-lg border border-line bg-surface',
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 border-b border-line-soft px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'neutral' | 'good' | 'bad' | 'warn'
}) {
  const toneClass = {
    neutral: 'text-ink',
    good: 'text-good',
    bad: 'text-bad',
    warn: 'text-warn',
  }[tone]

  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">{label}</div>
      <div className={clsx('numeric mt-1 text-2xl font-semibold', toneClass)}>{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-dim">{sub}</div>}
    </div>
  )
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'accent'
}) {
  const toneClass = {
    neutral: 'border-line bg-surface-2 text-ink-dim',
    good: 'border-good/30 bg-good/10 text-good',
    bad: 'border-bad/30 bg-bad/10 text-bad',
    warn: 'border-warn/30 bg-warn/10 text-warn',
    accent: 'border-accent/30 bg-accent/10 text-accent',
  }[tone]

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium',
        toneClass,
      )}
    >
      {children}
    </span>
  )
}

export function Button({
  children,
  variant = 'default',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
}) {
  const variantClass = {
    default: 'border-line bg-surface-2 text-ink hover:bg-line',
    primary: 'border-accent bg-accent text-white hover:brightness-110',
    ghost: 'border-transparent bg-transparent text-ink-dim hover:bg-surface-2 hover:text-ink',
    danger: 'border-bad/40 bg-bad/10 text-bad hover:bg-bad/20',
  }[variant]

  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium',
        'transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variantClass,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function Field({
  label,
  help,
  error,
  children,
}: {
  label: string
  help?: ReactNode
  error?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink-dim">{label}</span>
      {children}
      {help && !error && <span className="mt-1 block text-[11px] text-ink-faint">{help}</span>}
      {error && <span className="mt-1 block text-[11px] text-bad">{error}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded-md border border-line bg-canvas px-3 py-1.5 text-sm text-ink ' +
  'placeholder:text-ink-faint focus:border-accent focus:outline-none'

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <p className="text-sm font-medium text-ink-dim">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-xs text-ink-faint">{children}</div>}
    </div>
  )
}

/** Centavos → texto de dinero. Un solo lugar para no tener formatos distintos. */
export function money(cents: number, currency = 'MXN'): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100)
}

export function percent(value: number | null, digits = 1): string {
  if (value === null || Number.isNaN(value)) return '—'
  return `${(value * 100).toFixed(digits)}%`
}
