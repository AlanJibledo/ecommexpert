import Link from 'next/link'
import { requireSession } from '@/lib/session'
import { ROLE_DESCRIPTION, ROLE_LABEL } from '@/core/rbac'
import { registry } from '@/modules'
import { Card } from '@/ui/primitives'

/**
 * Pantalla de acceso denegado.
 *
 * Dice tres cosas concretas —qué permiso falta, qué rol traes y qué sí puedes
 * hacer— en vez del clásico «no autorizado» que deja al usuario sin siguiente
 * paso más que escribirle a alguien.
 */
export default async function SinAccesoPage({
  searchParams,
}: {
  searchParams: Promise<{ permiso?: string }>
}) {
  const session = await requireSession()
  const { permiso } = await searchParams

  const definition = permiso ? registry.permissions().find((p) => p.key === permiso) : undefined

  return (
    <div className="px-6 py-5">
      <div className="max-w-xl">
        <h1 className="text-base font-semibold text-ink">No tienes acceso a esta sección</h1>
        <p className="mt-1 text-xs text-ink-faint">
          No es un error: el sistema hizo lo que debía.
        </p>

        <Card className="mt-4">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-ink-faint">Permiso que hace falta</dt>
              <dd className="mt-0.5 text-ink">
                {definition ? definition.label : (permiso ?? 'desconocido')}
                {definition && (
                  <p className="mt-0.5 text-xs text-ink-dim">{definition.description}</p>
                )}
                <code className="mt-1 block font-mono text-[11px] text-ink-faint">{permiso}</code>
              </dd>
            </div>

            <div className="border-t border-line-soft pt-3">
              <dt className="text-xs text-ink-faint">Tu rol</dt>
              <dd className="mt-0.5 text-ink">
                {ROLE_LABEL[session.actor.role]}
                <p className="mt-0.5 text-xs text-ink-dim">
                  {ROLE_DESCRIPTION[session.actor.role]}
                </p>
              </dd>
            </div>

            {definition && definition.defaultRoles.length > 0 && (
              <div className="border-t border-line-soft pt-3">
                <dt className="text-xs text-ink-faint">Roles que sí lo tienen</dt>
                <dd className="mt-0.5 text-ink">
                  {['Dueño', ...definition.defaultRoles.map((r) => ROLE_LABEL[r])].join(' · ')}
                </dd>
              </div>
            )}
          </dl>

          <p className="mt-4 text-xs text-ink-dim">
            Si necesitas este acceso, pídeselo al dueño de la organización: puede cambiar tu rol
            desde la administración del equipo.
          </p>
        </Card>

        <Link
          href="/"
          className="mt-4 inline-block text-xs text-accent underline underline-offset-2"
        >
          Volver al tablero
        </Link>
      </div>
    </div>
  )
}
