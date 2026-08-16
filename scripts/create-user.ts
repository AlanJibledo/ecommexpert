import 'dotenv/config'
import { db } from '@/core/db'
import { hashPassword, passwordProblems } from '@/core/auth/password'
import type { Role } from '@/generated/prisma/enums'

/**
 * Alta de usuarios desde la terminal.
 *
 * Existe porque todavía no hay pantalla de equipo, y porque para ver el RBAC de
 * verdad hace falta entrar con roles distintos: leer la tabla de permisos no es
 * lo mismo que descubrir que como MEDIA_BUYER simplemente no existe el menú de
 * rentabilidad.
 *
 *   npm run user:create -- correo@ejemplo.com "Contraseña123" MEDIA_BUYER [slug-org]
 *
 * Si el usuario ya existe, actualiza su rol y su contraseña.
 */

const ROLES: Role[] = ['OWNER', 'ADMIN', 'MEDIA_BUYER', 'OPERATIONS', 'ANALYST', 'VIEWER']

async function main(): Promise<void> {
  const [email, password, role, slug = 'demo'] = process.argv.slice(2)

  if (!email || !password || !role) {
    throw new Error(
      'Uso: npm run user:create -- <correo> <contraseña> <ROL> [slug-organización]\n' +
        `  Roles: ${ROLES.join(' · ')}`,
    )
  }
  if (!ROLES.includes(role as Role)) {
    throw new Error(`Rol desconocido "${role}". Válidos: ${ROLES.join(', ')}`)
  }

  const problems = passwordProblems(password)
  if (problems.length) throw new Error(`Contraseña débil:\n  · ${problems.join('\n  · ')}`)

  const org = await db.organization.findUnique({ where: { slug } })
  if (!org) throw new Error(`No existe la organización "${slug}". Corre antes: npm run db:seed`)

  const normalized = email.trim().toLowerCase()
  const passwordHash = await hashPassword(password)

  const user = await db.user.upsert({
    where: { email: normalized },
    create: { email: normalized, name: normalized.split('@')[0], passwordHash },
    update: { passwordHash },
  })

  await db.membership.upsert({
    where: { userId_orgId: { userId: user.id, orgId: org.id } },
    create: { userId: user.id, orgId: org.id, role: role as Role },
    update: { role: role as Role },
  })

  process.stdout.write(`\n  ✓ ${normalized} · ${role} · organización "${org.name}"\n\n`)
}

main()
  .catch((error) => {
    process.stderr.write(`\n  ${error.message}\n\n`)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
