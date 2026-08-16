import { clsx } from 'clsx'
import type { ReactNode } from 'react'

/**
 * Tabla densa, con desplazamiento horizontal propio.
 *
 * El contenedor scrollea por su cuenta a propósito: una tabla ancha nunca debe
 * hacer que la página entera se mueva de lado. La cabecera queda fija al hacer
 * scroll vertical para que las columnas no se pierdan en listas largas.
 */

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('overflow-x-auto rounded-lg border border-line', className)}>
      <table className="w-full min-w-max text-sm">{children}</table>
    </div>
  )
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="sticky top-0 z-10 bg-surface-2 text-ink-dim">
      <tr>{children}</tr>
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
      className={clsx(
        'whitespace-nowrap px-3 py-2 text-[11px] font-medium uppercase tracking-wide',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        align === 'left' && 'text-left',
      )}
      style={width ? { width } : undefined}
      scope="col"
    >
      {children}
    </th>
  )
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

export function Tr({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <tr
      className={clsx(
        'border-t border-line-soft transition-colors hover:bg-surface-2/60',
        muted && 'opacity-55',
      )}
    >
      {children}
    </tr>
  )
}

export function Td({
  children,
  align = 'left',
  numeric,
  tone,
  className,
}: {
  children: ReactNode
  align?: 'left' | 'right' | 'center'
  numeric?: boolean
  tone?: 'good' | 'bad' | 'warn' | 'dim'
  className?: string
}) {
  return (
    <td
      className={clsx(
        'px-3 py-2 align-middle',
        numeric && 'numeric',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        tone === 'good' && 'text-good',
        tone === 'bad' && 'text-bad',
        tone === 'warn' && 'text-warn',
        tone === 'dim' && 'text-ink-faint',
        !tone && 'text-ink-dim',
        className,
      )}
    >
      {children}
    </td>
  )
}

/** Barra proporcional dentro de una celda. Compara de un vistazo sin gráfica. */
export function Bar({ value, max, tone = 'accent' }: { value: number; max: number; tone?: 'accent' | 'good' | 'bad' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const color = { accent: 'bg-accent', good: 'bg-good', bad: 'bg-bad' }[tone]
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-line" aria-hidden>
      <div className={clsx('h-full rounded-full', color)} style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Encabezado de página, idéntico en todas las pantallas. */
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
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-base font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-ink-faint">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}
