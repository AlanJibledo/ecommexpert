/**
 * Puerto de almacenamiento de binarios (imágenes y videos generados).
 *
 * Hoy escribe en disco local. Cuando toque desplegar, se implementa el mismo
 * contrato contra S3/R2/Supabase Storage y ningún módulo se entera: todos
 * hablan con `StoragePort`, nunca con `fs`.
 */
export interface StoredObject {
  key: string
  bytes: number
  sha256: string
}

export interface StoragePort {
  /** Guarda un binario bajo una clave lógica y devuelve su huella. */
  put(key: string, data: Buffer, contentType: string): Promise<StoredObject>
  get(key: string): Promise<Buffer>
  /** URL servible por el navegador. En local es una ruta a nuestro propio endpoint. */
  url(key: string): string
  delete(key: string): Promise<void>
  exists(key: string): Promise<boolean>
}
