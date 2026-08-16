import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { isSingleUserMode } from '@/core/auth/mode'
import { DEPARTMENT_LABEL } from '@/core/registry/registry'
import { ROLE_LABEL } from '@/core/rbac'
import { registry } from '@/modules'
import { Icon } from '@/ui/icon'
import { ThemeToggle } from '@/ui/theme-toggle'
import { NavLink } from './nav-link'
import { UserMenu } from './user-menu'

/**
 * Cascarón de la aplicación.
 *
 * El sidebar no lleva fondo propio ni tarjetas: se separa del contenido con una
 * sola regla vertical. Los departamentos se anuncian con un rótulo en
 * versalitas y aire, que es como se agrupa en un documento impreso — y por eso
 * no se lee como una plantilla.
 *
 * Ninguna ruta está escrita a mano: sale de `registry.navigation()` filtrada por
 * los permisos del rol.
 */
/**
 * Todo lo que cuelga de aquí se renderiza por petición.
 *
 * Antes lo garantizaba `cookies()`, que vuelve dinámica cualquier página que lo
 * toque. En modo de un solo usuario no se lee ninguna cookie, así que Next
 * intentaba prerenderizar estas pantallas en el build y pegarle a una base de
 * datos que ahí no existe. Se declara explícito en lugar de depender de un
 * efecto secundario.
 */
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const session = await getSession()
  if (!session) {
    // En modo de un solo usuario no hay a dónde iniciar sesión: lo que falta es
    // la organización. Se manda a crearla en vez de a una pantalla de login que
    // no serviría de nada.
    redirect(isSingleUserMode() ? '/bienvenida' : '/login')
  }

  const groups = registry.navigation()

  return (
    <div className="flex min-h-screen">
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>

      <aside
        aria-label="Navegación principal"
        className="sticky top-0 flex h-screen w-[228px] shrink-0 flex-col border-r border-rule"
      >
        <div className="flex items-center justify-between px-4 pb-5 pt-5">
          <Link href="/" className="min-w-0">
            <div className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
              E-CommExpert
            </div>
            <div className="mt-0.5 truncate text-[12px] text-ink-3">{session.org.name}</div>
          </Link>
          <ThemeToggle />
        </div>

        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {groups.map((group, groupIndex) => {
            const visible = group.entries.filter(
              (entry) => !entry.requires || session.permissions.has(entry.requires),
            )
            if (!visible.length) return null

            return (
              <div
                key={group.department}
                className="animate-fade mb-5"
                style={{ ['--i' as string]: groupIndex }}
              >
                <div className="eyebrow px-3 pb-2">{DEPARTMENT_LABEL[group.department]}</div>
                <div className="space-y-px">
                  {visible.map((entry) => (
                    <NavLink
                      key={`${entry.moduleId}:${entry.path}`}
                      href={`/${entry.path}`}
                      label={entry.label}
                      icon={entry.icon}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </nav>

        <div className="border-t border-rule px-2 py-2">
          <Link
            href="/configuracion"
            className="flex items-center gap-2.5 rounded-sm py-1.5 pl-3 pr-2 text-[13px] text-ink-2 transition-colors duration-[130ms] hover:bg-sunken hover:text-ink"
          >
            <Icon name="SlidersHorizontal" className="size-[17px] text-ink-3" />
            Configuración
          </Link>
          <UserMenu
            name={session.user.name}
            role={ROLE_LABEL[session.actor.role]}
            canSignOut={!session.implicit}
          />
        </div>
      </aside>

      <main id="contenido" className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1400px] px-8 py-8">{children}</div>
      </main>
    </div>
  )
}
