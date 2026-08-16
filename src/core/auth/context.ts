import { cookies } from 'next/headers'
import { cache } from 'react'
import { db } from '@/core/db'
import type { Actor } from '@/core/rbac'
import { SESSION_COOKIE, readSession } from './session'

/**
 * Resolución del actor de la request: quién es, en qué organización está y con
 * qué rol.
 *
 * Nota de fronteras: este archivo vive en el kernel, así que NO conoce el
 * registro de módulos ni puede calcular permisos —eso lo hace `@/lib/session`,
 * que sí es capa de composición. La dependencia va en un solo sentido y
 * `npm run validate:boundaries` lo verifica.
 *
 * `cache()` de React lo memoiza por request: diez componentes pueden llamarlo y
 * sólo se pega una vez a la base.
 */

export interface RawSession {
  actor: Actor
  user: { id: string; name: string; email: string }
  org: { id: string; name: string; slug: string }
}

export const getRawSession = cache(async (): Promise<RawSession | null> => {
  const store = await cookies()
  const payload = await readSession(store.get(SESSION_COOKIE)?.value)
  if (!payload) return null

  const membership = await db.membership.findUnique({
    where: { userId_orgId: { userId: payload.userId, orgId: payload.orgId } },
    include: {
      user: { select: { id: true, name: true, email: true } },
      org: { select: { id: true, name: true, slug: true } },
    },
  })
  // La membresía pudo revocarse después de emitir la cookie.
  if (!membership) return null

  return {
    actor: { userId: membership.userId, orgId: membership.orgId, role: membership.role },
    user: membership.user,
    org: membership.org,
  }
})

export class NotAuthenticated extends Error {
  constructor() {
    super('Sesión no iniciada')
    this.name = 'NotAuthenticated'
  }
}
