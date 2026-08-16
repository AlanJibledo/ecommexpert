import { describe, expect, it } from 'vitest'
import { ManifestError, ModuleRegistry } from '@/core/registry/registry'
import { can, permissionsOf } from '@/core/rbac'
import type { ModuleManifest } from '@/core/registry/types'
import { registry } from '@/modules'

/**
 * El registro es el punto único de fallo del diseño: si deja pasar dos módulos
 * con el mismo permiso, uno le da acceso al otro sin que nadie se entere.
 * Por eso valida al arrancar y por eso estas pruebas existen.
 */

function manifest(overrides: Partial<ModuleManifest> & { id: string }): ModuleManifest {
  return {
    label: overrides.id,
    description: '',
    department: 'MARKETING',
    nav: [],
    permissions: [],
    ...overrides,
  } as ModuleManifest
}

describe('ModuleRegistry · validación', () => {
  it('rechaza dos módulos con el mismo id', () => {
    expect(() => new ModuleRegistry([manifest({ id: 'a' }), manifest({ id: 'a' })])).toThrow(
      ManifestError,
    )
  })

  it('rechaza dos módulos que declaren el mismo permiso', () => {
    const permission = {
      key: 'shared.view',
      label: '',
      description: '',
      defaultRoles: [] as never[],
    }
    expect(
      () =>
        new ModuleRegistry([
          manifest({ id: 'shared', permissions: [permission] }),
          manifest({ id: 'otro', permissions: [permission] }),
        ]),
    ).toThrow(/permiso duplicado/i)
  })

  it('exige que los permisos lleven el prefijo de su módulo', () => {
    expect(
      () =>
        new ModuleRegistry([
          manifest({
            id: 'ventas',
            permissions: [
              { key: 'marketing.view', label: '', description: '', defaultRoles: [] },
            ],
          }),
        ]),
    ).toThrow(/debe empezar con "ventas\."/)
  })

  it('rechaza una dependencia que no está registrada', () => {
    expect(() => new ModuleRegistry([manifest({ id: 'a', dependsOn: ['fantasma'] })])).toThrow(
      /depende de "fantasma"/,
    )
  })
})

describe('registro real del sistema', () => {
  it('arranca sin conflictos', () => {
    expect(registry.all().length).toBeGreaterThan(0)
  })

  it('agrupa la navegación por departamento y en orden', () => {
    const groups = registry.navigation()
    expect(groups[0].department).toBe('DIRECCION')
    for (const group of groups) {
      const orders = group.entries.map((e) => e.order)
      expect([...orders].sort((a, b) => a - b)).toEqual(orders)
    }
  })

  it('no repite claves de credencial entre módulos', () => {
    const keys = registry.credentials().map((c) => c.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('RBAC derivado de los manifiestos', () => {
  it('el dueño puede todo, incluso permisos que ningún rol lista', () => {
    for (const permission of registry.permissions()) {
      expect(can(registry, 'OWNER', permission.key)).toBe(true)
    }
  })

  it('un permiso desconocido se deniega, nunca se concede por omisión', () => {
    expect(can(registry, 'ADMIN', 'modulo.inventado')).toBe(false)
  })

  it('el media buyer ve el gasto publicitario pero no el costo de proveedor', () => {
    expect(can(registry, 'MEDIA_BUYER', 'meta.spend')).toBe(true)
    expect(can(registry, 'MEDIA_BUYER', 'dropi.costs')).toBe(false)
    expect(can(registry, 'MEDIA_BUYER', 'intelligence.financials')).toBe(false)
  })

  it('operaciones ve la logística pero no el gasto en anuncios', () => {
    expect(can(registry, 'OPERATIONS', 'dropi.view')).toBe(true)
    expect(can(registry, 'OPERATIONS', 'meta.spend')).toBe(false)
  })

  it('el observador no tiene ningún permiso financiero', () => {
    const financial = registry.permissions().filter((p) => p.financial)
    expect(financial.length).toBeGreaterThan(0)
    for (const permission of financial) {
      expect(can(registry, 'VIEWER', permission.key)).toBe(false)
    }
  })

  it('permissionsOf devuelve el conjunto completo de un rol', () => {
    const owner = permissionsOf(registry, 'OWNER')
    const viewer = permissionsOf(registry, 'VIEWER')
    expect(owner.size).toBeGreaterThan(viewer.size)
  })
})
