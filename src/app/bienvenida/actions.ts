'use server'

import { redirect } from 'next/navigation'
import { db } from '@/core/db'
import { hashPassword, passwordProblems } from '@/core/auth/password'
import { isSingleUserMode } from '@/core/auth/mode'
import { ensureResearchConfig } from '@/modules/research/module'

/**
 * Alta inicial: crea la organización y su dueño.
 *
 * Sustituye a la siembra de demostración. El sistema arranca VACÍO —sin
 * productos inventados, sin campañas de ejemplo, sin órdenes falsas— y se llena
 * con datos reales en cuanto conectas Meta, Dropi y Funnelish.
 */

export interface SetupState {
  error?: string
}

export async function createWorkspace(
  _prev: SetupState,
  formData: FormData,
): Promise<SetupState> {
  // Sólo se puede usar mientras no exista ninguna organización: es un alta
  // inicial, no un formulario de registro abierto.
  const existing = await db.organization.count()
  if (existing > 0) {
    return { error: 'Ya existe una organización. Esta pantalla es sólo para el primer arranque.' }
  }

  const orgName = String(formData.get('orgName') ?? '').trim()
  const name = String(formData.get('name') ?? '').trim()
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')

  if (!orgName) return { error: 'Ponle nombre a tu operación.' }
  if (!name) return { error: 'Escribe tu nombre.' }
  if (!email.includes('@')) return { error: 'Escribe un correo válido.' }

  // En modo de un solo usuario no se pide contraseña: no hay login que
  // proteger. Se guarda el hash de un valor aleatorio para que la cuenta quede
  // bien formada el día que se active el modo multi-usuario.
  const singleUser = isSingleUserMode()
  if (!singleUser) {
    const problems = passwordProblems(password)
    if (problems.length) return { error: problems.join(' ') }
  }

  const slug =
    orgName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'operacion'

  const passwordHash = await hashPassword(
    singleUser ? `${crypto.randomUUID()}${crypto.randomUUID()}` : password,
  )

  const org = await db.organization.create({ data: { name: orgName, slug } })
  const user = await db.user.create({ data: { email, name, passwordHash } })
  await db.membership.create({ data: { userId: user.id, orgId: org.id, role: 'OWNER' } })

  // El radar necesita su catálogo de fuentes y factores desde el minuto uno.
  await ensureResearchConfig(org.id)

  redirect('/')
}
