import { logout } from '@/app/login/actions'
import { Icon } from '@/ui/icon'

/**
 * Pie del sidebar: quién eres, con qué sombrero, y cómo salir.
 *
 * El rol se muestra siempre y no como adorno: en un sistema donde lo que ves
 * depende de tu rol, tenerlo a la vista evita la pregunta «¿por qué a mí no me
 * aparece rentabilidad?».
 */
export function UserMenu({
  name,
  role,
  canSignOut,
}: {
  name: string
  role: string
  /** false en modo de un solo usuario: no hubo login, no hay de dónde salir. */
  canSignOut: boolean
}) {
  return (
    <div className="mt-1 flex items-center justify-between gap-2 rounded-sm px-3 py-2">
      <div className="min-w-0">
        <div className="truncate text-[13px] text-ink">{name}</div>
        <div className="eyebrow mt-0.5">{role}</div>
      </div>
      {canSignOut && (
      <form action={logout}>
        <button
          type="submit"
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="grid size-7 place-items-center rounded-sm text-ink-3 transition-colors duration-[130ms] hover:bg-sunken hover:text-ink"
        >
          <Icon name="SignOut" className="size-4" />
        </button>
      </form>
      )}
    </div>
  )
}
