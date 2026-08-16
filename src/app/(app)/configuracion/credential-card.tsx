'use client'

import { useActionState, useState, useTransition } from 'react'
import type { CredentialSummary } from '@/core/credentials/service'
import { Button, Field, Note, Panel, Tag, fieldProps, inputClass } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { removeCredential, saveCredential, testCredential, type CredentialFormState } from './actions'

/**
 * Tarjeta de un conector. Aquí el recuadro sí está justificado: es un
 * formulario con estado propio, y necesita un borde que diga dónde empieza y
 * dónde acaba la tarea.
 *
 * Los campos se dibujan desde el manifiesto: este componente no sabe qué es
 * OpenAI ni qué es Dropi, sólo qué campos le pidieron.
 */

const STATUS: Record<
  CredentialSummary['status'],
  { label: string; tone: 'neutral' | 'positive' | 'negative' | 'caution' }
> = {
  UNSET: { label: 'Sin configurar', tone: 'neutral' },
  OK: { label: 'Verificado', tone: 'positive' },
  INVALID: { label: 'No funciona', tone: 'negative' },
  EXPIRED: { label: 'Caducado', tone: 'caution' },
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
    <Panel className="flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-4 border-b border-rule-soft pb-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
            {credential.label}
            <Tag tone={status.tone}>{status.label}</Tag>
            {credential.required && <Tag tone="caution">Requerido</Tag>}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{credential.description}</p>
        </div>
        {credential.configured && !readOnly && (
          <div className="flex shrink-0 gap-1.5">
            <Button
              type="button"
              variant="quiet"
              disabled={testing}
              onClick={() =>
                startTest(async () => setTestResult(await testCredential(credential.key)))
              }
            >
              <Icon
                name="ArrowClockwise"
                className={`size-3.5 ${testing ? 'animate-spin' : ''}`}
              />
              {testing ? 'Probando' : 'Probar'}
            </Button>
            <Button
              type="button"
              variant="quiet"
              className="text-negative hover:bg-negative-weak"
              onClick={() => void removeCredential(credential.key)}
            >
              Borrar
            </Button>
          </div>
        )}
      </div>

      <form action={action} className="flex flex-1 flex-col gap-3.5">
        <input type="hidden" name="providerKey" value={credential.key} />

        {credential.fields.map((field) => {
          // Id único en toda la página: varios conectores declaran un campo
          // llamado "apiKey" y un id repetido rompe la asociación de la
          // etiqueta con su campo.
          const fieldId = `${credential.key}-${field.name}`
          const help =
            field.type === 'secret' && credential.configured
              ? `Guardado: ${credential.hint ?? '••••'}. Déjalo vacío para no cambiarlo.`
              : field.help
          const error = state.fieldErrors?.[field.name]

          return (
          <Field
            key={field.name}
            id={fieldId}
            label={field.label}
            help={help}
            error={error}
          >
            <input
              {...fieldProps(fieldId, { help, error })}
              name={field.name}
              type={field.type === 'secret' ? 'password' : 'text'}
              autoComplete="off"
              disabled={readOnly}
              placeholder={field.placeholder}
              className={inputClass}
            />
          </Field>
          )
        })}

        {webhookUrl && (
          <div>
            <div className="eyebrow mb-1.5">Registra esta URL en el proveedor</div>
            <code className="figure block break-all rounded-sm bg-sunken px-2.5 py-2 text-[11px] text-ink">
              {webhookUrl}
            </code>
          </div>
        )}

        {/* Región viva: el resultado de guardar o probar llega de forma asíncrona
            y sin esto un lector de pantalla nunca lo anunciaría (WCAG 4.1.3). */}
        <div role="status" aria-live="polite" className="empty:hidden">
          {state.message && <Note tone={state.ok ? 'positive' : 'negative'}>{state.message}</Note>}
          {testResult && (
            <Note tone={testResult.ok ? 'positive' : 'negative'}>{testResult.detail}</Note>
          )}
        </div>
        {credential.lastError && !state.message && !testResult && (
          <Note tone="negative">Último error: {credential.lastError}</Note>
        )}

        {!readOnly && (
          <div className="mt-auto flex items-center gap-4 pt-1">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Guardando…' : credential.configured ? 'Actualizar' : 'Guardar'}
            </Button>
            {credential.docsUrl && (
              <a
                href={credential.docsUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-[12px] text-ink-3 underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-3"
              >
                ¿Dónde consigo esto?
              </a>
            )}
          </div>
        )}
      </form>
    </Panel>
  )
}
