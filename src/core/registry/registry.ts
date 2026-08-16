import type { Department } from '@/generated/prisma/enums'
import type {
  CredentialDef,
  JobDef,
  ModuleManifest,
  NavEntry,
  PermissionDef,
  WebhookDef,
} from './types'

/**
 * El registro valida los manifiestos al arrancar y falla ruidosamente si dos
 * módulos pisan el mismo identificador.
 *
 * Se prefiere reventar en el arranque a descubrir en producción que dos módulos
 * declararon el permiso "reports.view" y uno le está dando acceso al otro.
 */

export class ManifestError extends Error {}

export interface DepartmentGroup {
  department: Department
  entries: (NavEntry & { moduleId: string })[]
}

export class ModuleRegistry {
  private readonly byIdMap = new Map<string, ModuleManifest>()

  constructor(manifests: ModuleManifest[]) {
    this.validate(manifests)
    for (const m of manifests) this.byIdMap.set(m.id, m)
  }

  private validate(manifests: ModuleManifest[]): void {
    const seen = <T>(items: T[], key: (i: T) => string, what: string) => {
      const used = new Map<string, string>()
      for (const item of items) {
        const k = key(item)
        if (used.has(k)) {
          throw new ManifestError(`${what} duplicado: "${k}" (ya lo declaró otro módulo)`)
        }
        used.set(k, k)
      }
    }

    seen(manifests, (m) => m.id, 'id de módulo')
    seen(
      manifests.flatMap((m) => m.permissions),
      (p) => p.key,
      'permiso',
    )
    seen(
      manifests.flatMap((m) => m.credentials ?? []),
      (c) => c.key,
      'credencial',
    )
    seen(
      manifests.flatMap((m) => m.jobs ?? []),
      (j) => j.type,
      'tipo de job',
    )
    seen(
      manifests.flatMap((m) => m.webhooks ?? []),
      (w) => w.slug,
      'slug de webhook',
    )

    // Los permisos deben llevar el prefijo de su módulo. Evita que un módulo
    // declare permisos que pertenecen conceptualmente a otro.
    for (const m of manifests) {
      for (const p of m.permissions) {
        if (!p.key.startsWith(`${m.id}.`)) {
          throw new ManifestError(
            `El permiso "${p.key}" del módulo "${m.id}" debe empezar con "${m.id}."`,
          )
        }
      }
      for (const j of m.jobs ?? []) {
        if (!j.type.startsWith(`${m.id}.`)) {
          throw new ManifestError(
            `El job "${j.type}" del módulo "${m.id}" debe empezar con "${m.id}."`,
          )
        }
      }
    }

    const ids = new Set(manifests.map((m) => m.id))
    for (const m of manifests) {
      for (const dep of m.dependsOn ?? []) {
        if (!ids.has(dep)) {
          throw new ManifestError(`El módulo "${m.id}" depende de "${dep}", que no está registrado`)
        }
      }
    }
  }

  all(): ModuleManifest[] {
    return [...this.byIdMap.values()]
  }

  byId(id: string): ModuleManifest | undefined {
    return this.byIdMap.get(id)
  }

  permissions(): PermissionDef[] {
    return this.all().flatMap((m) => m.permissions)
  }

  credentials(): (CredentialDef & { moduleId: string })[] {
    return this.all().flatMap((m) => (m.credentials ?? []).map((c) => ({ ...c, moduleId: m.id })))
  }

  credential(key: string): (CredentialDef & { moduleId: string }) | undefined {
    return this.credentials().find((c) => c.key === key)
  }

  jobs(): (JobDef & { moduleId: string })[] {
    return this.all().flatMap((m) => (m.jobs ?? []).map((j) => ({ ...j, moduleId: m.id })))
  }

  job(type: string): (JobDef & { moduleId: string }) | undefined {
    return this.jobs().find((j) => j.type === type)
  }

  webhook(slug: string): (WebhookDef & { moduleId: string }) | undefined {
    return this.all()
      .flatMap((m) => (m.webhooks ?? []).map((w) => ({ ...w, moduleId: m.id })))
      .find((w) => w.slug === slug)
  }

  /** Navegación agrupada por departamento, ya ordenada. Alimenta el sidebar. */
  navigation(): DepartmentGroup[] {
    const groups = new Map<Department, (NavEntry & { moduleId: string })[]>()
    for (const m of this.all()) {
      const list = groups.get(m.department) ?? []
      list.push(...m.nav.map((n) => ({ ...n, moduleId: m.id })))
      groups.set(m.department, list)
    }
    return [...groups.entries()]
      .map(([department, entries]) => ({
        department,
        entries: entries.sort((a, b) => a.order - b.order),
      }))
      .sort((a, b) => DEPARTMENT_ORDER[a.department] - DEPARTMENT_ORDER[b.department])
  }
}

export const DEPARTMENT_ORDER: Record<Department, number> = {
  DIRECCION: 1,
  MARKETING: 2,
  PRODUCTO: 3,
  OPERACIONES: 4,
  FINANZAS: 5,
}

export const DEPARTMENT_LABEL: Record<Department, string> = {
  DIRECCION: 'Dirección',
  MARKETING: 'Marketing',
  PRODUCTO: 'Producto',
  OPERACIONES: 'Operaciones',
  FINANZAS: 'Finanzas',
}
