'use client'

import { useState, useTransition } from 'react'
import { Button, Panel } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { updateColumns } from './actions'
import type { ColumnDef } from './columns'

/**
 * Selector de columnas.
 *
 * Cada opción muestra su explicación al lado. Es donde el usuario aprende la
 * diferencia entre «Compras Meta» y «Entregadas» —la distinción que da sentido
 * a toda la pantalla— sin tener que ir a leer documentación.
 *
 * La preferencia se guarda por persona: el dueño y el media buyer no miran lo
 * mismo, y una preferencia de organización haría que uno le cambiara la vista
 * al otro.
 */
export function ColumnPicker({
  columns,
  selected,
}: {
  columns: ColumnDef[]
  selected: string[]
}) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<string[]>(selected)
  const [pending, start] = useTransition()

  function toggle(key: string) {
    setChosen((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  return (
    <div className="relative">
      <Button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Icon name="Columns" className="size-3.5" />
        Columnas
        <span className="figure text-[11px] text-ink-3">{selected.length}</span>
      </Button>

      {open && (
        <>
          {/* Capa para cerrar al hacer clic fuera, sin atrapar el teclado. */}
          <div
            className="fixed inset-0 z-10"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div className="absolute right-0 z-20 mt-2 w-[420px]">
            <Panel className="max-h-[70vh] overflow-y-auto">
              <h3 className="eyebrow mb-3">Qué mostrar en la tabla</h3>

              <ul className="space-y-3">
                {columns.map((column) => (
                  <li key={column.key}>
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 ${
                        column.fixed ? 'opacity-60' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                        checked={column.fixed || chosen.includes(column.key)}
                        disabled={column.fixed}
                        onChange={() => toggle(column.key)}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium text-ink">
                          {column.label}
                          {column.fixed && (
                            <span className="ml-2 text-[11px] font-normal text-ink-3">
                              siempre visible
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">
                          {column.help}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>

              <div className="mt-5 flex items-center gap-3 border-t border-rule-soft pt-4">
                <Button
                  variant="primary"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await updateColumns(chosen)
                      setOpen(false)
                    })
                  }
                >
                  <Icon name="Check" className="size-3.5" />
                  {pending ? 'Guardando…' : 'Aplicar'}
                </Button>
                <Button variant="quiet" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
