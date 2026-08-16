import { clsx } from 'clsx'
import type { CSSProperties, ReactNode } from 'react'

/**
 * Primitivas del sistema.
 *
 * Regla que las gobierna: **la jerarquía la hace el espacio, no la caja.**
 * `Section` no dibuja ningún rectángulo —sólo un rótulo, una regla y aire—, y
 * es lo que se usa el 90% de las veces. `Panel` existe para lo poco que de
 * verdad es un contenedor: un formulario, un diálogo, algo que se puede cerrar.
 *
 * Si te ves envolviendo cada bloque en un `Panel`, el problema es el layout, no
 * la primitiva.
 */

type Stagger = { style?: CSSProperties }

/** Índice de escalonado para las animaciones de entrada. */
export function stagger(index: number): CSSProperties {
  return { ['--i' as string]: index }
}

// ── Agrupación ────────────────────────────────────────────────────────────────

export function Section({
  title,
  note,
  actions,
  children,
  className,
  index = 0,
}: {
  title?: ReactNode
  note?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  index?: number
}) {
  return (
    <section className={clsx('animate-rise', className)} style={stagger(index)}>
      {(title || actions) && (
        <div className="mb-3 flex items-end justify-between gap-6 border-b border-rule pb-2">
          <div className="min-w-0">
            {title && <h2 className="eyebrow">{title}</h2>}
            {note && <p className="mt-1.5 max-w-2xl text-[13px] leading-snug text-ink-2">{note}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Contenedor de verdad: formularios y diálogos. Úsalo con moderación. */
export function Panel({
  children,
  className,
  index = 0,
  ...rest
}: { children: ReactNode; className?: string; index?: number } & Stagger) {
  return (
    <div
      className={clsx(
        'animate-rise rounded-md border border-rule bg-raised p-5',
        'shadow-[0_1px_2px_rgba(20,20,20,0.03)]',
        className,
      )}
      style={{ ...stagger(index), ...rest.style }}
    >
      {children}
    </div>
  )
}

// ── Cifras ────────────────────────────────────────────────────────────────────

/**
 * Una cifra destacada. Sin caja: se separa de la siguiente con una regla
 * vertical, que es lo que hace un panel de instrumentos.
 */
export function Metric({
  label,
  value,
  note,
  tone = 'neutral',
  index = 0,
}: {
  label: string
  value: ReactNode
  note?: ReactNode
  tone?: 'neutral' | 'positive' | 'negative' | 'caution'
  index?: number
}) {
  const toneClass = {
    neutral: 'text-ink',
    positive: 'text-positive',
    negative: 'text-negative',
    caution: 'text-caution',
  }[tone]

  return (
    <div className="animate-rise min-w-0 px-5 first:pl-0 last:pr-0" style={stagger(index)}>
      <div className="eyebrow">{label}</div>
      <div className={clsx('figure mt-2 text-[26px] leading-none font-medium', toneClass)}>
        {value}
      </div>
      {note && <div className="mt-2 text-[12px] leading-snug text-ink-3">{note}</div>}
    </div>
  )
}

/** Fila de cifras con reglas verticales entre ellas. */
export function MetricRow({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-y-6 divide-rule border-b border-rule pb-6 sm:grid-cols-4 sm:divide-x">
      {children}
    </div>
  )
}

// ── Señales ───────────────────────────────────────────────────────────────────

export function Tag({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'positive' | 'negative' | 'caution' | 'accent'
}) {
  const toneClass = {
    neutral: 'text-ink-2 before:bg-ink-3',
    positive: 'text-positive before:bg-positive',
    negative: 'text-negative before:bg-negative',
    caution: 'text-caution before:bg-caution',
    accent: 'text-accent before:bg-accent',
  }[tone]

  // Un punto de color y texto, en vez de la píldora con fondo de siempre.
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium',
        'before:size-1.5 before:rounded-full before:content-[""]',
        toneClass,
      )}
    >
      {children}
    </span>
  )
}

// ── Acciones ──────────────────────────────────────────────────────────────────

export function Button({
  children,
  variant = 'default',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'quiet' | 'danger'
}) {
  const variantClass = {
    default:
      'border-field bg-raised text-ink hover:border-ink-2 hover:bg-sunken active:translate-y-px',
    primary:
      'border-ink bg-ink text-paper hover:opacity-90 active:translate-y-px',
    quiet:
      'border-transparent bg-transparent text-ink-2 hover:bg-sunken hover:text-ink active:translate-y-px',
    danger:
      'border-negative/30 bg-transparent text-negative hover:bg-negative-weak active:translate-y-px',
  }[variant]

  return (
    <button
      className={clsx(
        // min-h-9 (36px): por encima del mínimo de 24×24 que exige WCAG 2.2 y
        // cómodo para tocar sin inflar la densidad de la interfaz.
        'inline-flex min-h-9 items-center justify-center gap-2 rounded-sm border px-3 py-1.5',
        'text-[13px] font-medium',
        'transition-[background-color,border-color,opacity,transform] duration-[130ms] ease-[var(--ease-out-soft)]',
        'disabled:pointer-events-none disabled:opacity-45',
        variantClass,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

// ── Formularios ───────────────────────────────────────────────────────────────

/**
 * Campo de formulario.
 *
 * `id` es obligatorio y no opcional a propósito: de él se derivan los ids de la
 * ayuda y del error para conectarlos con `aria-describedby`. Sin esa conexión,
 * un lector de pantalla anuncia el campo y se calla: el usuario oye «API key»
 * pero no «debe empezar con sk-», ni el mensaje de error cuando falla
 * (WCAG 3.3.1 y 3.3.2).
 *
 * El children recibe las props de accesibilidad ya calculadas mediante
 * `fieldProps`, para que ningún llamador tenga que acordarse de ponerlas.
 */
export function fieldProps(id: string, options: { help?: unknown; error?: unknown }) {
  const described = [options.help ? `${id}-help` : null, options.error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ')
  return {
    id,
    'aria-invalid': options.error ? (true as const) : undefined,
    'aria-describedby': described || undefined,
  }
}

export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string
  label: string
  help?: ReactNode
  error?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="block">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink">
        {label}
      </label>
      {children}
      {help && !error && (
        <span id={`${id}-help`} className="mt-1.5 block text-[12px] text-ink-3">
          {help}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className="mt-1.5 block text-[12px] text-negative">
          {error}
        </span>
      )}
    </div>
  )
}

export const inputClass = clsx(
  // `border-field` y no `border-rule`: el contorno de un control necesita 3:1
  // contra el fondo (WCAG 1.4.11) y la regla decorativa da 1.25:1.
  'w-full rounded-sm border border-field bg-paper px-3 py-2 text-[13px] text-ink',
  'placeholder:text-ink-3',
  'transition-[border-color,box-shadow] duration-[130ms] ease-[var(--ease-out-soft)]',
  'hover:border-ink-2',
  'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25',
  'disabled:cursor-not-allowed disabled:opacity-60',
  'aria-invalid:border-negative',
)

// ── Estados vacíos y avisos ───────────────────────────────────────────────────

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="animate-fade border-y border-rule py-14 text-center">
      <p className="text-[14px] font-medium text-ink">{title}</p>
      {children && (
        <div className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-ink-3">
          {children}
        </div>
      )}
    </div>
  )
}

export function Note({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'positive' | 'negative' | 'caution'
}) {
  const toneClass = {
    neutral: 'border-l-rule text-ink-2',
    positive: 'border-l-positive text-positive',
    negative: 'border-l-negative text-negative',
    caution: 'border-l-caution text-caution',
  }[tone]

  // Barra lateral en vez de recuadro con fondo: menos peso, misma señal.
  return (
    <p className={clsx('animate-fade border-l-2 py-1 pl-3 text-[12px] leading-relaxed', toneClass)}>
      {children}
    </p>
  )
}

// ── Formato ───────────────────────────────────────────────────────────────────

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

export function count(value: number): string {
  return new Intl.NumberFormat('es-MX').format(value)
}
