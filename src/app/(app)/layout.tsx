import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { DEPARTMENT_LABEL } from '@/core/registry/registry'
import { ROLE_LABEL } from '@/core/rbac'
import { registry } from '@/modules'
import { Icon } from '@/ui/icon'

/**
 * Cascarón de la aplicación.
 *
 * El sidebar NO tiene ninguna ruta escrita a mano: se arma con
 * `registry.navigation()` y se filtra por los permisos del rol. Un módulo nuevo
 * aparece aquí solo; un usuario sin permiso ni siquiera ve que existe.
 */
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const session = await getSession()
  if (!session) redirect('/login')

  const groups = registry.navigation()

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-surface">
        <div className="border-b border-line px-4 py-4">
          <div className="text-sm font-semibold tracking-tight text-ink">Dropship HQ</div>
          <div className="mt-0.5 truncate text-xs text-ink-faint">{session.org.name}</div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {groups.map((group) => {
            const visible = group.entries.filter(
              (entry) => !entry.requires || session.permissions.has(entry.requires),
            )
            if (!visible.length) return null

            return (
              <div key={group.department} className="mb-4">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                  {DEPARTMENT_LABEL[group.department]}
                </div>
                {visible.map((entry) => (
                  <Link
                    key={`${entry.moduleId}:${entry.path}`}
                    href={`/${entry.path}`}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-dim transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    <Icon name={entry.icon} className="size-4 shrink-0" />
                    <span className="truncate">{entry.label}</span>
                  </Link>
                ))}
              </div>
            )
          })}
        </nav>

        <div className="border-t border-line px-2 py-2">
          <Link
            href="/configuracion"
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-dim transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="Settings" className="size-4" />
            Configuración
          </Link>
          <div className="mt-2 px-2 pb-1">
            <div className="truncate text-xs text-ink">{session.user.name}</div>
            <div className="text-[11px] text-ink-faint">{ROLE_LABEL[session.actor.role]}</div>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 bg-canvas">{children}</main>
    </div>
  )
}
