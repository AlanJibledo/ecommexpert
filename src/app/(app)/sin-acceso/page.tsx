import Link from 'next/link'
import { requireSession } from '@/lib/session'
import { ROLE_DESCRIPTION, ROLE_LABEL } from '@/core/rbac'
import { registry } from '@/modules'
import { Panel } from '@/ui/primitives'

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
    <div className="animate-rise max-w-xl">
        <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">No tienes acceso a esta sección</h1>
        <p className="mt-1.5 text-[13px] text-ink-3">
          No es un error: el sistema hizo lo que debía.
        </p>

        <Panel className="mt-5">
          <dl className="space-y-3 text-[13px]">
            <div>
              <dt className="text-[12px] text-ink-3">Permiso que hace falta</dt>
              <dd className="mt-0.5 text-ink">
                {definition ? definition.label : (permiso ?? 'desconocido')}
                {definition && (
                  <p className="mt-0.5 text-[12px] text-ink-2">{definition.description}</p>
                )}
                <code className="mt-1 block figure text-[11px] text-ink-3">{permiso}</code>
              </dd>
            </div>

            <div className="border-t border-rule-soft pt-3">
              <dt className="text-[12px] text-ink-3">Tu rol</dt>
              <dd className="mt-0.5 text-ink">
                {ROLE_LABEL[session.actor.role]}
                <p className="mt-0.5 text-[12px] text-ink-2">
                  {ROLE_DESCRIPTION[session.actor.role]}
                </p>
              </dd>
            </div>

            {definition && definition.defaultRoles.length > 0 && (
              <div className="border-t border-rule-soft pt-3">
                <dt className="text-[12px] text-ink-3">Roles que sí lo tienen</dt>
                <dd className="mt-0.5 text-ink">
                  {['Dueño', ...definition.defaultRoles.map((r) => ROLE_LABEL[r])].join(' · ')}
                </dd>
              </div>
            )}
          </dl>

          <p className="mt-4 text-[12px] text-ink-2">
            Si necesitas este acceso, pídeselo al dueño de la organización: puede cambiar tu rol
            desde la administración del equipo.
          </p>
        </Panel>

        <Link
          href="/"
          className="mt-5 inline-block text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
        >
          Volver al tablero
        </Link>
    </div>
  )
}
