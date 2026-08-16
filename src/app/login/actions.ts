'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { db } from '@/core/db'
import { verifyPassword } from '@/core/auth/password'
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/core/auth/session'

export interface LoginState {
  error?: string
}

/**
 * Inicio de sesión.
 *
 * El mensaje de error es el mismo para "no existe el correo" y "contraseña
 * incorrecta": distinguirlos le regala a un atacante una lista de correos
 * válidos.
 */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')

  if (!email || !password) return { error: 'Escribe tu correo y tu contraseña.' }

  const user = await db.user.findUnique({
    where: { email },
    include: { memberships: { orderBy: { createdAt: 'asc' }, take: 1 } },
  })

  const valid = user ? await verifyPassword(password, user.passwordHash) : false
  if (!user || !valid) return { error: 'Correo o contraseña incorrectos.' }

  const membership = user.memberships[0]
  if (!membership) return { error: 'Tu usuario no pertenece a ninguna organización.' }

  const token = await signSession({ userId: user.id, orgId: membership.orgId })
  ;(await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions)

  redirect('/')
}

export async function logout(): Promise<void> {
  ;(await cookies()).delete(SESSION_COOKIE)
  redirect('/login')
}
