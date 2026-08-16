import { cookies } from 'next/headers'
import { cache } from 'react'
import { db } from '@/core/db'
import type { Actor } from '@/core/rbac'
import { isSingleUserMode } from './mode'
import { SESSION_COOKIE, readSession } from './session'

/**
 * Resolución del actor de la request: quién es, en qué organización está y con
 * qué rol.
 *
 * Nota de fronteras: este archivo vive en el kernel, así que NO conoce el
 * registro de módulos ni puede calcular permisos —eso lo hace `@/lib/session`,
 * que sí es capa de composición.
 *
 * `cache()` de React lo memoiza por request: diez componentes pueden llamarlo y
 * sólo se pega una vez a la base.
 */

export interface RawSession {
  actor: Actor
  user: { id: string; name: string; email: string }
  org: { id: string; name: string; slug: string }
  /** true cuando la sesión no vino de un login sino del modo de un solo usuario. */
  implicit: boolean
}

const SELECT = {
  user: { select: { id: true, name: true, email: true } },
  org: { select: { id: true, name: true, slug: true } },
} as const

export const getRawSession = cache(async (): Promise<RawSession | null> => {
  // ── Modo de un solo usuario ────────────────────────────────────────────────
  // Se resuelve a la membresía de dueño más antigua. Si no hay ninguna, no se
  // inventa una sesión: la aplicación mandará a crear la organización.
  if (isSingleUserMode()) {
    const owner = await db.membership.findFirst({
      where: { role: 'OWNER' },
      orderBy: { createdAt: 'asc' },
      include: SELECT,
    })
    if (!owner) return null

    return {
      actor: { userId: owner.userId, orgId: owner.orgId, role: owner.role },
      user: owner.user,
      org: owner.org,
      implicit: true,
    }
  }

  // ── Modo normal: cookie firmada ────────────────────────────────────────────
  const store = await cookies()
  const payload = await readSession(store.get(SESSION_COOKIE)?.value)
  if (!payload) return null

  const membership = await db.membership.findUnique({
    where: { userId_orgId: { userId: payload.userId, orgId: payload.orgId } },
    include: SELECT,
  })
  // La membresía pudo revocarse después de emitir la cookie.
  if (!membership) return null

  return {
    actor: { userId: membership.userId, orgId: membership.orgId, role: membership.role },
    user: membership.user,
    org: membership.org,
    implicit: false,
  }
})

export class NotAuthenticated extends Error {
  constructor() {
    super('Sesión no iniciada')
    this.name = 'NotAuthenticated'
  }
}
