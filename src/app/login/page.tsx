'use client'

import { useActionState } from 'react'
import { Button, Field, inputClass } from '@/ui/primitives'
import { login, type LoginState } from './actions'

export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {})

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6">
          <h1 className="text-lg font-semibold tracking-tight text-ink">Dropship HQ</h1>
          <p className="mt-1 text-sm text-ink-faint">
            Creativos, campañas, logística y rentabilidad real en un solo lugar.
          </p>
        </div>

        <form action={action} className="space-y-4 rounded-lg border border-line bg-surface p-5">
          <Field label="Correo">
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              className={inputClass}
              placeholder="tu@correo.com"
            />
          </Field>

          <Field label="Contraseña">
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </Field>

          {state.error && (
            <p className="rounded border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">
              {state.error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" disabled={pending}>
            {pending ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>
      </div>
    </div>
  )
}
