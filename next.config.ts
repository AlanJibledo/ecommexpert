import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  /**
   * `pg` y el adaptador de Prisma se dejan FUERA del empaquetado.
   *
   * Ambos hacen `require('net')`, `require('tls')` y `require('util/types')` en
   * tiempo de ejecución. Al intentar empaquetarlos, el bundler busca esos
   * módulos de Node y falla con siete errores de «module not found» que no
   * apuntan a la causa. Declararlos externos los deja resolverse en el runtime
   * de Node, que es donde de verdad viven.
   */
  serverExternalPackages: ['pg', '@prisma/adapter-pg'],
}

export default nextConfig
