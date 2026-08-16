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
 * El estado vive en el DOM, no en React: el script del `<head>` ya escribió
 * `data-theme` antes del primer pintado. Por eso se lee con
 * `useSyncExternalStore` —la forma correcta de suscribirse a un sistema
 * externo— en vez de copiarlo a un estado local dentro de un efecto, que
 * provocaría un render en cascada y un parpadeo.
 */

type Theme = 'light' | 'dark'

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
  // En el servidor siempre 'light': coincide con el atributo que se sirve en el
  // HTML, así que no hay discrepancia de hidratación.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme)

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('dshq-theme', next)
    } catch {
      // Modo privado o almacenamiento bloqueado: el cambio vale para esta sesión.
    }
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
