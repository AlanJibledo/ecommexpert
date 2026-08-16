'use server'

import { revalidatePath } from 'next/cache'
import { requireSession } from '@/lib/session'
import {
  deleteCredential,
  verifyCredential,
  writeCredential,
} from '@/core/credentials/service'
import { registry } from '@/modules'

/**
 * Acciones de la pantalla de Configuración.
 *
 * Ninguna conoce a OpenAI, Meta ni Dropi: reciben una clave de proveedor,
 * buscan su definición en el registro y validan los campos con el schema Zod
 * que el propio módulo declaró. Un conector nuevo funciona aquí sin tocar este
 * archivo.
 */

/** La bóveda es cosa del dueño y del administrador. Nadie más, ningún módulo. */
function assertCanManage(role: string): void {
  if (role !== 'OWNER' && role !== 'ADMIN') {
    throw new Error('Sólo el dueño o un administrador pueden cambiar las conexiones.')
  }
}

export interface CredentialFormState {
  ok?: boolean
  message?: string
  fieldErrors?: Record<string, string>
}

export async function saveCredential(
  _prev: CredentialFormState,
  formData: FormData,
): Promise<CredentialFormState> {
  const session = await requireSession()
  assertCanManage(session.actor.role)

  const providerKey = String(formData.get('providerKey') ?? '')
  const def = registry.credential(providerKey)
  if (!def) return { ok: false, message: `No existe el conector "${providerKey}".` }

  const values: Record<string, string> = {}
  const fieldErrors: Record<string, string> = {}

  for (const field of def.fields) {
    const raw = String(formData.get(field.name) ?? '').trim()
    // Un campo secreto vacío significa "no lo cambies", no "bórralo".
    if (!raw && field.type === 'secret') continue

    const parsed = field.schema.safeParse(raw)
    if (!parsed.success) {
      fieldErrors[field.name] = parsed.error.issues[0]?.message ?? 'Valor inválido'
      continue
    }
    values[field.name] = parsed.data
  }

  if (Object.keys(fieldErrors).length) {
    return { ok: false, message: 'Revisa los campos marcados.', fieldErrors }
  }
  if (!Object.keys(values).length) {
    return { ok: false, message: 'No escribiste ningún valor.' }
  }

  await writeCredential({
    orgId: session.org.id,
    moduleId: def.moduleId,
    providerKey,
    values,
    actorUserId: session.user.id,
    hintField: def.fields.find((f) => f.type === 'secret')?.name,
  })

  // Se verifica de inmediato: guardar una llave que no sirve y enterarse tres
  // días después, cuando el sync falle en silencio, es peor que no guardarla.
  const result = await verifyCredential(registry, session.org.id, providerKey)

  revalidatePath('/configuracion')
  return {
    ok: result.ok,
    message: result.ok ? `Guardado y verificado. ${result.detail}` : `Guardado, pero: ${result.detail}`,
  }
}

export async function testCredential(providerKey: string): Promise<{ ok: boolean; detail: string }> {
  const session = await requireSession()
  assertCanManage(session.actor.role)
  const result = await verifyCredential(registry, session.org.id, providerKey)
  revalidatePath('/configuracion')
  return result
}

export async function removeCredential(providerKey: string): Promise<void> {
  const session = await requireSession()
  assertCanManage(session.actor.role)
  await deleteCredential(session.org.id, providerKey, session.user.id)
  revalidatePath('/configuracion')
}
