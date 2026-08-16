'use client'

import { useActionState } from 'react'
import { Button, Field, Note, fieldProps, inputClass } from '@/ui/primitives'
import { login, type LoginState } from './actions'

/**
 * Entrada.
 *
 * Una columna estrecha centrada sobre el papel, sin ilustración ni degradado.
 * El formulario es la única caja de la pantalla, y por eso se ve como lo que
 * es: la puerta.
 */
export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {})

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="animate-rise w-full max-w-[340px]">
        <div className="mb-8">
          <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">E-CommExpert</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">
            Creativos, campañas, logística y rentabilidad real en un solo lugar.
          </p>
        </div>

        <form
          action={action}
          className="space-y-4 rounded-md border border-rule bg-raised p-6 shadow-[0_1px_2px_rgba(20,20,20,0.03)]"
        >
          <Field id="login-email" label="Correo">
            <input
              {...fieldProps('login-email', {})}
              name="email"
              type="email"
              autoComplete="email"
              required
              className={inputClass}
              placeholder="tu@correo.com"
            />
          </Field>

          <Field id="login-password" label="Contraseña">
            <input
              {...fieldProps('login-password', {})}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </Field>

          <div role="alert" aria-live="assertive">
            {state.error && <Note tone="negative">{state.error}</Note>}
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={pending}>
            {pending ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>
      </div>
    </div>
  )
}
