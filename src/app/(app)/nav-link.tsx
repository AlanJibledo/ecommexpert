'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from '@/ui/icon'

/**
 * Entrada de navegación.
 *
 * El estado activo se comunica con el propio icono —de contorno a sólido— más
 * una barra fina a la izquierda. Nada de rectángulo de color de fondo: en un
 * menú de doce entradas, doce fondos posibles es ruido, y el peso del icono ya
 * dice lo que hay que decir.
 */
export function NavLink({ href, label, icon }: { href: string; label: string; icon: string }) {
  const pathname = usePathname()
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href)

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex items-center gap-2.5 rounded-sm py-1.5 pl-3 pr-2 text-[13px]
        transition-colors duration-[130ms] ease-[var(--ease-out-soft)]
        ${active ? 'text-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink'}`}
    >
      <span
        aria-hidden
        className={`absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-ink
          transition-[opacity,transform] duration-[220ms] ease-[var(--ease-out-soft)]
          ${active ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'}`}
      />
      <Icon
        name={icon}
        weight={active ? 'fill' : 'regular'}
        className={`size-[17px] shrink-0 transition-colors duration-[130ms] ${
          active ? 'text-ink' : 'text-ink-3 group-hover:text-ink-2'
        }`}
      />
      <span className={`truncate ${active ? 'font-medium' : ''}`}>{label}</span>
    </Link>
  )
}
