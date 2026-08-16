import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'

/**
 * Cliente Prisma único por proceso, creado de forma perezosa.
 *
 * Perezoso a propósito: importar un módulo NO debe abrir una conexión. Sin esto,
 * cualquier prueba de lógica pura que importe un manifiesto —que a su vez
 * importa un job, que importa la base— exigiría un Postgres corriendo. La
 * conexión se crea en la primera consulta real.
 *
 * El cache global evita que las recargas de Next en desarrollo abran un pool
 * nuevo cada vez y dejen a Postgres sin conexiones en minutos.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

function client(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma

  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('Falta DATABASE_URL. Copia .env.example a .env.')
  }

  const instance = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
  if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = instance
  return instance
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const instance = client()
    const value = Reflect.get(instance, property, receiver)
    // Los métodos del cliente (`$transaction`, `$disconnect`) necesitan su
    // `this`; los delegados de modelo (`db.user`) son objetos y no.
    return typeof value === 'function' ? value.bind(instance) : value
  },
})
