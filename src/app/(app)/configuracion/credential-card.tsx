'use client'

import { useActionState, useState, useTransition } from 'react'
import type { CredentialSummary } from '@/core/credentials/service'
import { Badge, Button, Card, Field, inputClass } from '@/ui/primitives'
import { removeCredential, saveCredential, testCredential, type CredentialFormState } from './actions'

/**
 * Tarjeta de un conector. Los campos se dibujan desde el manifiesto: este
 * componente no sabe qué es OpenAI ni qué es Dropi, sólo qué campos le pidieron.
 */

const STATUS: Record<
  CredentialSummary['status'],
  { label: string; tone: 'neutral' | 'good' | 'bad' | 'warn' }
> = {
  UNSET: { label: 'Sin configurar', tone: 'neutral' },
  OK: { label: 'Verificado', tone: 'good' },
  INVALID: { label: 'No funciona', tone: 'bad' },
  EXPIRED: { label: 'Caducado', tone: 'warn' },
}

export function CredentialCard({
  credential,
  readOnly,
  webhookUrl,
}: {
  credential: CredentialSummary
  readOnly: boolean
  webhookUrl?: string
}) {
  const [state, action, saving] = useActionState<CredentialFormState, FormData>(saveCredential, {})
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null)
  const [testing, startTest] = useTransition()

  const status = STATUS[credential.status]

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {credential.label}
          <Badge tone={status.tone}>{status.label}</Badge>
          {credential.required && <Badge tone="warn">Requerido</Badge>}
        </span>
      }
      hint={credential.description}
      actions={
        credential.configured && !readOnly ? (
          <div className="flex gap-2">
            <Button
              type="button"
              disabled={testing}
              onClick={() =>
                startTest(async () => setTestResult(await testCredential(credential.key)))
              }
            >
              {testing ? 'Probando…' : 'Probar conexión'}
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void removeCredential(credential.key)}
            >
              Borrar
            </Button>
          </div>
        ) : null
      }
    >
      <form action={action} className="space-y-3">
        <input type="hidden" name="providerKey" value={credential.key} />

        {credential.fields.map((field) => (
          <Field
            key={field.name}
            label={field.label}
            help={
              field.type === 'secret' && credential.configured
                ? `Guardado: ${credential.hint ?? '••••'}. Déjalo vacío para no cambiarlo.`
                : field.help
            }
            error={state.fieldErrors?.[field.name]}
          >
            <input
              name={field.name}
              type={field.type === 'secret' ? 'password' : 'text'}
              autoComplete="off"
              disabled={readOnly}
              placeholder={field.placeholder}
              className={inputClass}
            />
          </Field>
        ))}

        {webhookUrl && (
          <div className="rounded border border-line-soft bg-surface-2 px-3 py-2">
            <div className="text-[11px] font-medium text-ink-dim">
              Registra esta URL en el proveedor
            </div>
            <code className="mt-1 block break-all font-mono text-[11px] text-ink">{webhookUrl}</code>
          </div>
        )}

        {state.message && (
          <p
            className={`rounded border px-3 py-2 text-xs ${
              state.ok ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'
            }`}
          >
            {state.message}
          </p>
        )}

        {testResult && (
          <p
            className={`rounded border px-3 py-2 text-xs ${
              testResult.ok
                ? 'border-good/30 bg-good/10 text-good'
                : 'border-bad/30 bg-bad/10 text-bad'
            }`}
          >
            {testResult.detail}
          </p>
        )}

        {credential.lastError && !state.message && !testResult && (
          <p className="rounded border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">
            Último error: {credential.lastError}
          </p>
        )}

        {!readOnly && (
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Guardando…' : credential.configured ? 'Actualizar' : 'Guardar'}
            </Button>
            {credential.docsUrl && (
              <a
                href={credential.docsUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-xs text-ink-faint underline underline-offset-2 hover:text-ink-dim"
              >
                ¿Dónde consigo esto?
              </a>
            )}
          </div>
        )}
      </form>
    </Card>
  )
}
