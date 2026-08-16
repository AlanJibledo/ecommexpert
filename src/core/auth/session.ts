import { SignJWT, jwtVerify } from 'jose'

/**
 * Sesión en cookie firmada (JWT HS256), sin tabla de sesiones.
 *
 * Se eligió esto sobre Auth.js a propósito: no necesitamos OAuth todavía, y una
 * dependencia menos en la ruta crítica del login vale más que los proveedores
 * sociales que nadie ha pedido. Migrar a Auth.js después es contenido, no
 * arquitectura: el resto del sistema sólo consume `getActor()`.
 *
 * La cookie guarda userId + orgId. El ROL NO se guarda: se lee de la base en
 * cada request. Si el dueño degrada a alguien, el cambio surte efecto de
 * inmediato en vez de esperar a que expire un token.
 */

export const SESSION_COOKIE = 'dshq_session'
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14 // 14 días

export interface SessionPayload {
  userId: string
  orgId: string
}

function secret(): Uint8Array {
  const value = process.env.APP_SECRET
  if (!value || value.length < 16) {
    throw new Error('APP_SECRET falta o es demasiado corto. Genera uno: openssl rand -base64 32')
  }
  return new TextEncoder().encode(value)
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(secret())
}

export async function readSession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret())
    if (typeof payload.userId !== 'string' || typeof payload.orgId !== 'string') return null
    return { userId: payload.userId, orgId: payload.orgId }
  } catch {
    return null // token vencido, alterado o firmado con otro secreto
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_MAX_AGE_SECONDS,
}
