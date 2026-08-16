'use client'

import { use, useActionState } from 'react'
import { Button, Field, Note, fieldProps, inputClass } from '@/ui/primitives'
import { createWorkspace, type SetupState } from './actions'

/**
 * Primer arranque.
 *
 * Es la única pantalla que crea datos por su cuenta, y sólo crea lo
 * imprescindible: la organización y su dueño. Nada de productos de ejemplo ni
 * campañas inventadas — un tablero que estrena con números falsos enseña a
 * desconfiar de él.
 */
export default function BienvenidaPage({
  searchParams,
}: {
  searchParams: Promise<{ multiusuario?: string }>
}) {
  const [state, action, pending] = useActionState<SetupState, FormData>(createWorkspace, {})
  // En Next 16 `searchParams` es una promesa: leerla directo funciona por
  // compatibilidad pero avisa, y dejará de funcionar.
  const askPassword = use(searchParams).multiusuario === '1'

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="animate-rise w-full max-w-[380px]">
        <div className="mb-8">
          <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">E-CommExpert</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">
            Vamos a crear tu operación. Es lo único que hace falta: el sistema arranca vacío y se
            llena con tus datos reales en cuanto conectes Meta, Dropi y Funnelish.
          </p>
        </div>

        <form
          action={action}
          className="space-y-4 rounded-md border border-rule bg-raised p-6 shadow-[0_1px_2px_rgba(20,20,20,0.03)]"
        >
          <Field id="setup-org" label="Nombre de tu operación" help="Puedes cambiarlo después.">
            <input
              {...fieldProps('setup-org', { help: true })}
              name="orgName"
              required
              className={inputClass}
              placeholder="Mi tienda"
            />
          </Field>

          <Field id="setup-name" label="Tu nombre">
            <input
              {...fieldProps('setup-name', {})}
              name="name"
              required
              className={inputClass}
              placeholder="Alan"
            />
          </Field>

          <Field id="setup-email" label="Tu correo">
            <input
              {...fieldProps('setup-email', {})}
              name="email"
              type="email"
              required
              className={inputClass}
              placeholder="tu@correo.com"
            />
          </Field>

          {askPassword && (
            <Field
              id="setup-password"
              label="Contraseña"
              help="Mínimo 10 caracteres, con letras y números."
            >
              <input
                {...fieldProps('setup-password', { help: true })}
                name="password"
                type="password"
                autoComplete="new-password"
                className={inputClass}
              />
            </Field>
          )}

          <div role="alert" aria-live="assertive">
            {state.error && <Note tone="negative">{state.error}</Note>}
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={pending}>
            {pending ? 'Creando…' : 'Crear mi operación'}
          </Button>
        </form>

        {!askPassword && (
          <p className="mt-4 text-[12px] leading-relaxed text-ink-3">
            Estás en <strong className="font-medium text-ink-2">modo de un solo usuario</strong>: no
            hay inicio de sesión y entras directo. Cuando entre alguien más al equipo, pon{' '}
            <code className="font-mono">AUTH_MODE=multi-user</code> en el archivo{' '}
            <code className="font-mono">.env</code> y el login vuelve, con los roles ya listos.
          </p>
        )}
      </div>
    </div>
  )
}
