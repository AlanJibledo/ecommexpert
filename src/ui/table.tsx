import { clsx } from 'clsx'
import type { ReactNode } from 'react'
import { stagger } from './primitives'

/**
 * Tabla sin caja.
 *
 * La versión anterior envolvía cada tabla en un rectángulo con borde: eso hace
 * que la página se lea como una pila de tarjetas en vez de como un documento.
 * Aquí la tabla se apoya en reglas de 1px y en el aire, la cabecera se pega al
 * hacer scroll, y sólo la zona de datos —no la página— se desplaza en
 * horizontal.
 */

export function Table({
  children,
  className,
  label,
}: {
  children: ReactNode
  className?: string
  /** Descripción de la tabla. Se rinde como `<caption>` sólo para lectores. */
  label?: string
}) {
  return (
    // `tabIndex` y `role="region"`: si la tabla desborda, quien navega con
    // teclado debe poder desplazarla sin ratón (WCAG 2.1.1).
    <div
      className={clsx('-mx-1 overflow-x-auto px-1 focus-visible:outline-2', className)}
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      {/* `min-w-full` y no `min-w-max`: con max-content la tabla se declara más
          ancha que el contenedor aunque quepa, y aparece una barra de
          desplazamiento fantasma. Así sólo desplaza cuando de verdad no cabe. */}
      <table className="w-full min-w-full border-collapse text-[13px]">
        {label && <caption className="sr-only">{label}</caption>}
        {children}
      </table>
    </div>
  )
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="sticky top-0 z-10 bg-paper">
      <tr className="border-b border-rule">{children}</tr>
    </thead>
  )
}

export function Th({
  children,
  align = 'left',
  width,
}: {
  children: ReactNode
  align?: 'left' | 'right' | 'center'
  width?: string
}) {
  return (
    <th
      scope="col"
      className={clsx(
        'eyebrow whitespace-nowrap px-3 pb-2 pt-1 font-normal',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        align === 'left' && 'text-left',
      )}
      style={width ? { width } : undefined}
    >
      {children}
    </th>
  )
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

export function Tr({
  children,
  muted,
  index = 0,
}: {
  children: ReactNode
  muted?: boolean
  index?: number
}) {
  return (
    <tr
      className={clsx(
        'animate-fade border-b border-rule-soft',
        'transition-colors duration-[130ms] ease-[var(--ease-out-soft)] hover:bg-sunken',
        muted && 'opacity-50',
      )}
      style={stagger(Math.min(index, 12))}
    >
      {children}
    </tr>
  )
}

export function Td({
  children,
  align = 'left',
  figure,
  tone,
  className,
}: {
  children: ReactNode
  align?: 'left' | 'right' | 'center'
  /** Formato de cifra: monoespaciada y tabular. */
  figure?: boolean
  tone?: 'positive' | 'negative' | 'caution' | 'dim' | 'strong'
  className?: string
}) {
  return (
    <td
      className={clsx(
        'px-3 py-2.5 align-middle',
        figure && 'figure',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        tone === 'positive' && 'text-positive',
        tone === 'negative' && 'text-negative',
        tone === 'caution' && 'text-caution',
        tone === 'dim' && 'text-ink-3',
        tone === 'strong' && 'text-ink',
        !tone && 'text-ink-2',
        className,
      )}
    >
      {children}
    </td>
  )
}

/**
 * Barra proporcional dentro de una celda. Se dibuja al entrar, de izquierda a
 * derecha: el movimiento comunica la magnitud antes de que se lea el número.
 */
export function Bar({
  value,
  max,
  tone = 'accent',
  index = 0,
}: {
  value: number
  max: number
  tone?: 'accent' | 'positive' | 'negative'
  index?: number
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const color = {
    accent: 'bg-accent',
    positive: 'bg-positive',
    negative: 'bg-negative',
  }[tone]

  return (
    <span className="inline-block h-[3px] w-20 overflow-hidden rounded-full bg-rule align-middle" aria-hidden>
      <span
        className={clsx('animate-sweep block h-full rounded-full', color)}
        style={{ width: `${pct}%`, ...stagger(Math.min(index, 12)) }}
      />
    </span>
  )
}

/**
 * Encabezado de página. El título va en grande y sin adornos; el contexto,
 * debajo y en gris. Ninguna caja.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="animate-rise mb-7 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}
