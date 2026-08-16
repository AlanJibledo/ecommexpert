import { db } from '@/core/db'
import type { ModuleRegistry } from '@/core/registry/registry'
import { hintOf, open, seal } from './vault'

/**
 * Servicio de credenciales por organización.
 *
 * Un registro guarda TODOS los campos de un proveedor como un JSON cifrado en
 * un solo blob (Meta necesita appId + appSecret + token + adAccountId). Cifrar
 * campo por campo multiplicaría los IV sin ganar nada.
 *
 * Regla dura: el valor descifrado nunca sale hacia el navegador. La UI sólo ve
 * el `hint` ("••••a1b2") y el estado de verificación.
 */

export interface CredentialSummary {
  key: string
  moduleId: string
  label: string
  description: string
  docsUrl?: string
  required: boolean
  configured: boolean
  status: 'UNSET' | 'OK' | 'INVALID' | 'EXPIRED'
  hint: string | null
  lastVerifiedAt: Date | null
  lastError: string | null
  fields: { name: string; label: string; type: 'secret' | 'text'; placeholder?: string; help?: string }[]
}

export class MissingCredential extends Error {
  constructor(public readonly providerKey: string) {
    super(
      `Falta la credencial "${providerKey}". Cárgala en Configuración → Conexiones antes de usar este módulo.`,
    )
    this.name = 'MissingCredential'
  }
}

/** Lee y descifra. Devuelve null si no está configurada. Sólo para el servidor. */
export async function readCredential(
  orgId: string,
  providerKey: string,
): Promise<Record<string, string> | null> {
  const row = await db.credential.findUnique({
    where: { orgId_providerKey: { orgId, providerKey } },
  })
  if (!row) return null
  const json = open({
    ciphertext: Buffer.from(row.ciphertext),
    iv: Buffer.from(row.iv),
    authTag: Buffer.from(row.authTag),
    keyVersion: row.keyVersion,
  })
  return JSON.parse(json) as Record<string, string>
}

/** Como readCredential pero lanza si falta. Es lo que usan los jobs. */
export async function requireCredential(
  orgId: string,
  providerKey: string,
): Promise<Record<string, string>> {
  const values = await readCredential(orgId, providerKey)
  if (!values) throw new MissingCredential(providerKey)
  return values
}

export async function writeCredential(params: {
  orgId: string
  moduleId: string
  providerKey: string
  values: Record<string, string>
  actorUserId: string
  /** Campo usado para el hint visible. Normalmente el secreto principal. */
  hintField?: string
}): Promise<void> {
  const { orgId, moduleId, providerKey, values, actorUserId, hintField } = params
  const sealed = seal(JSON.stringify(values))
  const hintSource = hintField ? values[hintField] : Object.values(values)[0]

  // Prisma tipa las columnas Bytes como Uint8Array<ArrayBuffer>; un Buffer de
  // Node puede estar respaldado por SharedArrayBuffer, así que se copia.
  const bytes = {
    ciphertext: new Uint8Array(sealed.ciphertext),
    iv: new Uint8Array(sealed.iv),
    authTag: new Uint8Array(sealed.authTag),
  }

  await db.$transaction([
    db.credential.upsert({
      where: { orgId_providerKey: { orgId, providerKey } },
      create: {
        orgId,
        moduleId,
        providerKey,
        ...bytes,
        keyVersion: sealed.keyVersion,
        hint: hintSource ? hintOf(hintSource) : null,
        status: 'UNSET',
      },
      update: {
        ...bytes,
        keyVersion: sealed.keyVersion,
        hint: hintSource ? hintOf(hintSource) : null,
        status: 'UNSET',
        lastError: null,
        lastVerifiedAt: null,
      },
    }),
    // El valor jamás se escribe en la bitácora, sólo el hecho de que cambió.
    db.auditLog.create({
      data: {
        orgId,
        actorUserId,
        action: 'credential.updated',
        target: providerKey,
        meta: { moduleId, fields: Object.keys(values) },
      },
    }),
  ])
}

export async function deleteCredential(
  orgId: string,
  providerKey: string,
  actorUserId: string,
): Promise<void> {
  await db.$transaction([
    db.credential.deleteMany({ where: { orgId, providerKey } }),
    db.auditLog.create({
      data: { orgId, actorUserId, action: 'credential.deleted', target: providerKey },
    }),
  ])
}

/** Ejecuta el `verify()` del manifiesto y persiste el resultado. */
export async function verifyCredential(
  registry: ModuleRegistry,
  orgId: string,
  providerKey: string,
): Promise<{ ok: boolean; detail: string }> {
  const def = registry.credential(providerKey)
  if (!def) return { ok: false, detail: `No existe un conector con la clave "${providerKey}".` }

  const values = await readCredential(orgId, providerKey)
  if (!values) return { ok: false, detail: 'No hay credencial guardada.' }

  let result: { ok: boolean; detail: string }
  try {
    result = await def.verify(values)
  } catch (error) {
    result = { ok: false, detail: error instanceof Error ? error.message : String(error) }
  }

  await db.credential.update({
    where: { orgId_providerKey: { orgId, providerKey } },
    data: {
      status: result.ok ? 'OK' : 'INVALID',
      lastVerifiedAt: new Date(),
      lastError: result.ok ? null : result.detail.slice(0, 500),
    },
  })
  return result
}

/**
 * Todo lo que la pantalla de Configuración necesita, derivado de los manifiestos
 * + el estado en base. Si mañana agregas un conector, aparece aquí solo.
 */
export async function credentialSummaries(
  registry: ModuleRegistry,
  orgId: string,
): Promise<CredentialSummary[]> {
  const rows = await db.credential.findMany({ where: { orgId } })
  const byKey = new Map(rows.map((r) => [r.providerKey, r]))

  return registry.credentials().map((def) => {
    const row = byKey.get(def.key)
    return {
      key: def.key,
      moduleId: def.moduleId,
      label: def.label,
      description: def.description,
      docsUrl: def.docsUrl,
      required: def.required,
      configured: Boolean(row),
      status: (row?.status ?? 'UNSET') as CredentialSummary['status'],
      hint: row?.hint ?? null,
      lastVerifiedAt: row?.lastVerifiedAt ?? null,
      lastError: row?.lastError ?? null,
      fields: def.fields.map((f) => ({
        name: f.name,
        label: f.label,
        type: f.type,
        placeholder: f.placeholder,
        help: f.help,
      })),
    }
  })
}
