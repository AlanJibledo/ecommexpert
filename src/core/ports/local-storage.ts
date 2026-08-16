import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { StoragePort, StoredObject } from './storage'

/**
 * Adaptador local del StoragePort.
 *
 * Las claves son rutas lógicas tipo `org_abc/creative/gen_123/master.png`.
 * Se normalizan para que una clave maliciosa no pueda escribir fuera de la raíz.
 */
export class LocalStorage implements StoragePort {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    const normalized = path
      .normalize(key)
      .replace(/^(\.\.[/\\])+/, '')
      .replace(/^[/\\]+/, '')
    const full = path.resolve(this.root, normalized)
    if (!full.startsWith(path.resolve(this.root))) {
      throw new Error(`Clave de almacenamiento inválida: ${key}`)
    }
    return full
  }

  async put(key: string, data: Buffer): Promise<StoredObject> {
    const full = this.resolve(key)
    await mkdir(path.dirname(full), { recursive: true })
    await writeFile(full, data)
    return {
      key,
      bytes: data.byteLength,
      sha256: createHash('sha256').update(data).digest('hex'),
    }
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolve(key))
  }

  url(key: string): string {
    return `/api/storage/${key.split('/').map(encodeURIComponent).join('/')}`
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true })
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolve(key))
      return true
    } catch {
      return false
    }
  }
}

let cached: StoragePort | undefined

/** Selecciona el adaptador según STORAGE_DRIVER. Hoy sólo hay uno. */
export function getStorage(): StoragePort {
  if (cached) return cached
  const driver = process.env.STORAGE_DRIVER ?? 'local'
  if (driver !== 'local') {
    throw new Error(
      `STORAGE_DRIVER="${driver}" no está implementado todavía. Implementa StoragePort y regístralo aquí.`,
    )
  }
  cached = new LocalStorage(process.env.STORAGE_LOCAL_PATH ?? './storage')
  return cached
}
