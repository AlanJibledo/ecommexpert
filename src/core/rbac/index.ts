import type { Role } from '@/generated/prisma/enums'
import type { ModuleRegistry } from '@/core/registry/registry'

/**
 * RBAC derivado de los manifiestos.
 *
 * No hay ninguna lista de permisos escrita a mano en el kernel: cada módulo
 * declara los suyos con los roles que los tienen por defecto, y aquí sólo se
 * resuelve la pregunta "¿este rol puede hacer esto?".
 *
 * OWNER es la única excepción cableada: siempre puede todo. Si no, agregar un
 * módulo nuevo dejaría al dueño de la cuenta sin acceso a su propia herramienta.
 */

export class PermissionDenied extends Error {
  constructor(public readonly permission: string) {
    super(`Permiso denegado: ${permission}`)
    this.name = 'PermissionDenied'
  }
}

export interface Actor {
  userId: string
  orgId: string
  role: Role
}

export function can(registry: ModuleRegistry, role: Role, permission: string): boolean {
  if (role === 'OWNER') return true
  const def = registry.permissions().find((p) => p.key === permission)
  if (!def) return false // permiso desconocido = denegado. Nunca "por defecto sí".
  return def.defaultRoles.includes(role)
}

export function assertCan(registry: ModuleRegistry, role: Role, permission: string): void {
  if (!can(registry, role, permission)) throw new PermissionDenied(permission)
}

/** Todos los permisos efectivos de un rol. Útil para mandarlos al cliente una vez. */
export function permissionsOf(registry: ModuleRegistry, role: Role): Set<string> {
  const all = registry.permissions()
  if (role === 'OWNER') return new Set(all.map((p) => p.key))
  return new Set(all.filter((p) => p.defaultRoles.includes(role)).map((p) => p.key))
}

/**
 * ¿Puede este rol ver cifras de dinero? Se pregunta por permiso, no por rol,
 * para que un MEDIA_BUYER pueda ver gasto publicitario sin ver el margen del
 * producto: son dos permisos financieros distintos.
 */
export function canSeeFinancials(registry: ModuleRegistry, role: Role): boolean {
  return registry
    .permissions()
    .filter((p) => p.financial)
    .some((p) => can(registry, role, p.key))
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: 'Dueño',
  ADMIN: 'Administrador',
  MEDIA_BUYER: 'Media Buyer',
  OPERATIONS: 'Operaciones',
  ANALYST: 'Analista',
  VIEWER: 'Observador',
}

export const ROLE_DESCRIPTION: Record<Role, string> = {
  OWNER: 'Control total, incluida la bóveda de credenciales y la facturación.',
  ADMIN: 'Todo salvo facturación y eliminar la organización.',
  MEDIA_BUYER: 'Meta Ads y Estudio Creativo. Ve gasto publicitario, no el margen del producto.',
  OPERATIONS: 'Órdenes, envíos y novedades de Dropi. No ve gasto publicitario.',
  ANALYST: 'Investigación de producto y tableros en lectura.',
  VIEWER: 'Sólo lectura, sin cifras financieras.',
}
