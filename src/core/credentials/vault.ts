import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Bóveda de secretos: AES-256-GCM, un IV nuevo por escritura.
 *
 * GCM y no CBC porque además de cifrar autentica: si alguien altera un byte del
 * ciphertext en la base de datos, el descifrado falla en vez de devolver basura.
 *
 * La llave maestra vive fuera de la base (variable de entorno hoy, KMS mañana).
 * `keyVersion` se guarda con cada registro para poder rotar la llave: los
 * secretos viejos se siguen leyendo con la llave vieja mientras se re-cifran.
 */

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12

export interface SealedSecret {
  ciphertext: Buffer
  iv: Buffer
  authTag: Buffer
  keyVersion: number
}

export class VaultKeyError extends Error {}

function loadMasterKey(): { key: Buffer; version: number } {
  const raw = process.env.CREDENTIALS_MASTER_KEY
  if (!raw) {
    throw new VaultKeyError(
      'Falta CREDENTIALS_MASTER_KEY. Genera una con: openssl rand -base64 32',
    )
  }
  const key = Buffer.from(raw, 'base64')
  if (key.byteLength !== KEY_BYTES) {
    throw new VaultKeyError(
      `CREDENTIALS_MASTER_KEY debe ser de ${KEY_BYTES} bytes en base64; recibí ${key.byteLength}.`,
    )
  }
  return { key, version: Number(process.env.CREDENTIALS_KEY_VERSION ?? '1') }
}

export function seal(plaintext: string): SealedSecret {
  const { key, version } = loadMasterKey()
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion: version }
}

export function open(sealed: SealedSecret): string {
  const { key } = loadMasterKey()
  const decipher = createDecipheriv(ALGORITHM, key, sealed.iv)
  decipher.setAuthTag(sealed.authTag)
  return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString('utf8')
}

/** Los últimos 4 caracteres, para mostrar el secreto sin revelarlo. */
export function hintOf(plaintext: string): string {
  return plaintext.length <= 4 ? '••••' : `••••${plaintext.slice(-4)}`
}

/**
 * Comparación en tiempo constante. Se usa para validar firmas de webhooks:
 * un `===` normal filtra información por el tiempo que tarda en fallar.
 */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.byteLength !== bufB.byteLength) return false
  return timingSafeEqual(bufA, bufB)
}
