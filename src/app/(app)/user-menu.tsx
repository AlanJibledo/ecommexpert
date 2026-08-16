import { logout } from '@/app/login/actions'

/**
 * Pie del sidebar: quién eres, con qué sombrero, y cómo salir.
 *
 * El rol se muestra siempre y no como adorno: en un sistema donde lo que ves
 * depende de tu rol, tener a la vista cuál traes puesto evita la pregunta
 * «¿por qué a mí no me aparece rentabilidad?».
 */
export function UserMenu({ name, role }: { name: string; role: string }) {
  return (
    <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-2">
      <div className="min-w-0">
        <div className="truncate text-xs text-ink">{name}</div>
        <div className="text-[11px] text-ink-faint">{role}</div>
      </div>
      <form action={logout}>
        <button
          type="submit"
          className="rounded px-2 py-1 text-[11px] text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          Salir
        </button>
      </form>
    </div>
  )
}
