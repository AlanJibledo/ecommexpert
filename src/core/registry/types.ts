import type { z } from 'zod'
import type { Department, Role } from '@/generated/prisma/enums'

/**
 * El contrato que todo módulo declara. El kernel no conoce ningún módulo por
 * nombre: lee estos manifiestos y con ellos arma el sidebar, la pantalla de
 * Configuración, la tabla de permisos y el calendario de jobs.
 *
 * Consecuencia práctica: agregar un departamento o un conector nuevo es crear
 * un `module.ts`. No se toca la UI de configuración, ni el RBAC, ni el worker.
 */

// ── Navegación ───────────────────────────────────────────────────────────────

export interface NavEntry {
  /** Ruta bajo /app, p.ej. "creative" → /app/creative */
  path: string
  label: string
  /** Nombre de un icono de lucide-react. */
  icon: string
  order: number
  /** Sin este permiso, la entrada no se dibuja. */
  requires?: string
}

// ── Permisos ─────────────────────────────────────────────────────────────────

export interface PermissionDef {
  /** Identificador estable: "<moduleId>.<verbo>", p.ej. "creative.generate". */
  key: string
  label: string
  description: string
  /** Roles que lo tienen por defecto. El OWNER siempre lo tiene todo. */
  defaultRoles: Role[]
  /**
   * Marca los permisos que exponen dinero: costo de proveedor, márgenes,
   * gasto publicitario. Se usan para ocultar columnas, no sólo páginas.
   */
  financial?: boolean
}

// ── Credenciales ─────────────────────────────────────────────────────────────

export interface CredentialField {
  name: string
  label: string
  /** `secret` se cifra y nunca se devuelve al navegador. `text` viaja en claro. */
  type: 'secret' | 'text'
  placeholder?: string
  help?: string
  schema: z.ZodType<string>
}

export interface VerifyResult {
  ok: boolean
  detail: string
}

export interface CredentialDef {
  /** Único en todo el sistema, p.ej. "openai", "meta", "dropi". */
  key: string
  label: string
  description: string
  docsUrl?: string
  fields: CredentialField[]
  /** Sin esto, el módulo no funciona en absoluto. */
  required: boolean
  /**
   * Llamada real y barata a la API para el botón "Probar conexión".
   * Nunca debe generar costo ni escribir nada del lado del proveedor.
   */
  verify(values: Record<string, string>): Promise<VerifyResult>
}

// ── Preferencias por organización ────────────────────────────────────────────

export interface SettingDef {
  key: string
  label: string
  description?: string
  type: 'boolean' | 'string' | 'number' | 'enum'
  options?: { value: string; label: string }[]
  default: unknown
  /** Sólo estos roles pueden cambiarla. */
  editableBy?: Role[]
}

// ── Trabajos ─────────────────────────────────────────────────────────────────

export interface JobContext {
  orgId: string | null
  jobId: string
  attempt: number
  signal: AbortSignal
}

export interface JobDef {
  /** Tipo único: "<moduleId>.<accion>", p.ej. "meta.sync.insights". */
  type: string
  label: string
  /** Expresión cron para jobs periódicos. Si falta, sólo se encola a mano. */
  schedule?: string
  maxAttempts?: number
  /** Milisegundos antes de abortar el intento. */
  timeoutMs?: number
  handler(payload: unknown, ctx: JobContext): Promise<unknown>
}

// ── Webhooks entrantes ───────────────────────────────────────────────────────

export interface WebhookDef {
  /** Slug de la URL: /api/webhooks/<slug>/<orgId> */
  slug: string
  label: string
  /** Valida la firma del proveedor antes de procesar nada. */
  verifySignature(req: {
    rawBody: string
    headers: Record<string, string>
    secret: string | null
  }): Promise<boolean>
  handler(payload: unknown, ctx: { orgId: string; eventId: string }): Promise<void>
}

// ── El manifiesto ────────────────────────────────────────────────────────────

export interface ModuleManifest {
  id: string
  label: string
  description: string
  department: Department
  /** Módulos que deben estar presentes para que éste funcione. */
  dependsOn?: string[]
  /** Marca los módulos experimentales o de riesgo (ver spy tools en el spec). */
  experimental?: boolean
  nav: NavEntry[]
  permissions: PermissionDef[]
  credentials?: CredentialDef[]
  settings?: SettingDef[]
  jobs?: JobDef[]
  webhooks?: WebhookDef[]
}
