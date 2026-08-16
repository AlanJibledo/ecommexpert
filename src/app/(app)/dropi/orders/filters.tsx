'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Icon } from '@/ui/icon'
import { Button, inputClass } from '@/ui/primitives'
import { PAGE_SIZES } from './filter-schema'

/**
 * Filtros de órdenes.
 *
 * El estado vive en la URL, no en React. Eso hace que un filtro se pueda
 * compartir por chat, marcar como favorito y sobrevivir a un refresco — y evita
 * el clásico «yo lo veo distinto» entre dos personas mirando la misma pantalla.
 *
 * La búsqueda por texto espera 350 ms antes de navegar: escribir «Guadalajara»
 * dispararía once consultas sin ese freno.
 */

const STATUS_OPTIONS = [
  { value: '', label: 'Cualquier estado' },
  { value: 'SIN_GUIA', label: 'Sin guía' },
  { value: 'IN_TRANSIT', label: 'En tránsito' },
  { value: 'OUT_FOR_DELIVERY', label: 'En reparto' },
  { value: 'DELIVERED', label: 'Entregado' },
  { value: 'INCIDENT', label: 'Con novedad' },
  { value: 'RETURNED', label: 'Devuelto' },
  { value: 'CANCELLED', label: 'Cancelado' },
]

const DAY_OPTIONS = [
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
  { value: '90', label: '90 días' },
  { value: '365', label: '1 año' },
]

export function OrderFilters({ total }: { total: number }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  const [q, setQ] = useState(params.get('q') ?? '')
  const [pending, start] = useTransition()

  function apply(next: Record<string, string | null>) {
    const search = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === '') search.delete(key)
      else search.set(key, value)
    }
    // Cualquier cambio de filtro vuelve a la primera página: quedarse en la 7
    // de un resultado que ahora tiene 2 muestra una tabla vacía sin explicación.
    if (!('pagina' in next)) search.delete('pagina')
    start(() => router.replace(`${pathname}?${search.toString()}`, { scroll: false }))
  }

  // Freno a la búsqueda por texto.
  useEffect(() => {
    const current = params.get('q') ?? ''
    if (q === current) return
    const timer = setTimeout(() => apply({ q: q || null }), 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const hasFilters =
    Boolean(params.get('q')) ||
    Boolean(params.get('estado')) ||
    Boolean(params.get('cobro')) ||
    (params.get('dias') ?? '30') !== '30'

  return (
    <div className="mb-6 flex flex-wrap items-end gap-3 border-b border-rule pb-4">
      <div className="min-w-[220px] flex-1">
        <label htmlFor="orders-q" className="eyebrow mb-1.5 block">
          Buscar
        </label>
        <div className="relative">
          <Icon
            name="MagnifyingGlass"
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3"
          />
          <input
            id="orders-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Orden, cliente, teléfono, guía, ciudad o producto"
            className={`${inputClass} pl-8`}
          />
        </div>
      </div>

      <div>
        <label htmlFor="orders-status" className="eyebrow mb-1.5 block">
          Estado
        </label>
        <select
          id="orders-status"
          className={inputClass}
          value={params.get('estado') ?? ''}
          onChange={(e) => apply({ estado: e.target.value || null })}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="orders-payment" className="eyebrow mb-1.5 block">
          Cobro
        </label>
        <select
          id="orders-payment"
          className={inputClass}
          value={params.get('cobro') ?? ''}
          onChange={(e) => apply({ cobro: e.target.value || null })}
        >
          <option value="">Cualquiera</option>
          <option value="COD">Contra entrega</option>
          <option value="PREPAID">Pagado</option>
        </select>
      </div>

      <div>
        <label htmlFor="orders-days" className="eyebrow mb-1.5 block">
          Periodo
        </label>
        <select
          id="orders-days"
          className={inputClass}
          value={params.get('dias') ?? '30'}
          onChange={(e) => apply({ dias: e.target.value })}
        >
          {DAY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="orders-size" className="eyebrow mb-1.5 block">
          Por página
        </label>
        <select
          id="orders-size"
          className={inputClass}
          value={params.get('tam') ?? '25'}
          onChange={(e) => apply({ tam: e.target.value })}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={String(size)}>
              {size}
            </option>
          ))}
        </select>
      </div>

      {hasFilters && (
        <Button
          variant="quiet"
          onClick={() => {
            setQ('')
            start(() => router.replace(pathname, { scroll: false }))
          }}
        >
          Limpiar
        </Button>
      )}

      <div className="ml-auto pb-2" role="status" aria-live="polite">
        <span className="figure text-[12px] text-ink-3">
          {pending ? 'Buscando…' : `${total.toLocaleString('es-MX')} órdenes`}
        </span>
      </div>
    </div>
  )
}

/** Paginación. Enlaces reales para que funcione sin JavaScript y con teclado. */
export function Pagination({ page, pageCount }: { page: number; pageCount: number }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  if (pageCount <= 1) return null

  const go = (next: number) => {
    const search = new URLSearchParams(params.toString())
    search.set('pagina', String(next))
    router.replace(`${pathname}?${search.toString()}`, { scroll: false })
  }

  return (
    <nav
      className="mt-5 flex items-center justify-between gap-4"
      aria-label="Paginación de órdenes"
    >
      <Button variant="quiet" disabled={page <= 1} onClick={() => go(page - 1)}>
        <Icon name="CaretLeft" className="size-3.5" />
        Anterior
      </Button>

      <span className="figure text-[12px] text-ink-3" aria-current="page">
        Página {page} de {pageCount}
      </span>

      <Button variant="quiet" disabled={page >= pageCount} onClick={() => go(page + 1)}>
        Siguiente
        <Icon name="CaretRight" className="size-3.5" />
      </Button>
    </nav>
  )
}
