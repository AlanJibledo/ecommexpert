import { NotAuthenticated, getRawSession, type RawSession } from '@/core/auth/context'
import { assertCan, permissionsOf } from '@/core/rbac'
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

/** Sesión + permiso en una sola llamada. Es el guardia estándar de toda acción. */
export async function requirePermission(permission: string): Promise<SessionContext> {
  const session = await requireSession()
  assertCan(registry, session.actor.role, permission)
  return session
}

export { NotAuthenticated }
