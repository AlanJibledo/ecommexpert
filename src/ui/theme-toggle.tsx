'use client'

import { useSyncExternalStore } from 'react'
import { Icon } from './icon'

/**
 * Interruptor de tema.
 *
 * Claro es el valor por defecto y el que se diseñó primero; el oscuro existe
 * para quien trabaja de noche, con su propia paleta y no una inversión
 * automática.
 *
 * El cambio hace dos cosas a la vez, y las dos hacen falta:
 *
 *   1. Escribe `data-theme` en el DOM al instante, para que la respuesta sea
 *      inmediata sin esperar al servidor.
 *   2. Guarda la cookie, para que el SIGUIENTE render del servidor ya salga con
 *      el tema puesto y no haya destello al recargar.
 *
 * El estado se lee del DOM con `useSyncExternalStore` —la forma correcta de
 * suscribirse a un sistema externo— en vez de copiarlo a un estado local dentro
 * de un efecto, que provocaría un render en cascada.
 */

type Theme = 'light' | 'dark'

const COOKIE = 'ecx-theme'
const ONE_YEAR = 60 * 60 * 24 * 365

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  return () => observer.disconnect()
}

function readTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function ThemeToggle() {
  // En el servidor siempre 'light': coincide con el valor por defecto del
  // layout, así que no hay discrepancia de hidratación.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme)

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.cookie = `${COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
      className="grid size-7 place-items-center rounded-sm text-ink-3 transition-colors duration-[130ms] hover:bg-sunken hover:text-ink"
    >
      <Icon name={theme === 'dark' ? 'Sun' : 'MoonStars'} className="size-4" />
    </button>
  )
}
