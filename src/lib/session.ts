import { redirect } from 'next/navigation'
import { NotAuthenticated, getRawSession, type RawSession } from '@/core/auth/context'
import { assertCan, can, permissionsOf } from '@/core/rbac'
import { registry } from '@/modules'

/**
 * Capa de composición de la sesión: une el kernel (quién eres) con el registro
 * de módulos (qué puedes hacer). Vive fuera de `core/` justo porque necesita
 * conocer a ambos, y así el kernel sigue sin depender de los módulos.
 *
 * Es la puerta que usan páginas y acciones. Nadie llama a `getRawSession`
 * directamente salvo este archivo.
 */

export interface SessionContext extends RawSession {
  permissions: Set<string>
}

export async function getSession(): Promise<SessionContext | null> {
  const raw = await getRawSession()
  if (!raw) return null
  return { ...raw, permissions: permissionsOf(registry, raw.actor.role) }
}

/** Para páginas y acciones que exigen sesión. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getSession()
  if (!session) throw new NotAuthenticated()
  return session
}

/**
 * Guardia de PÁGINA: si falta el permiso, manda a una pantalla que lo explica.
 *
 * Un 500 genérico ante una falta de permiso es un error de producto: el usuario
 * cree que algo se rompió, escribe pidiendo soporte, y nadie se entera de que en
 * realidad el sistema hizo bien su trabajo. Aquí se le dice qué permiso le falta
 * y a quién pedírselo.
 *
 * Ojo: esto NO reemplaza al guardia de las acciones. La navegación oculta y esta
 * redirección son comodidad; la barrera real es `requirePermission`, que se
 * aplica en cada acción y en cada consulta.
 */
export async function requirePageAccess(permission: string): Promise<SessionContext> {
  const session = await requireSession()
  if (!can(registry, session.actor.role, permission)) {
    redirect(`/sin-acceso?permiso=${encodeURIComponent(permission)}`)
  }
  return session
}

/** Sesión + permiso en una sola llamada. Es el guardia de las acciones: lanza. */
export async function requirePermission(permission: string): Promise<SessionContext> {
  const session = await requireSession()
  assertCan(registry, session.actor.role, permission)
  return session
}

export { NotAuthenticated }
