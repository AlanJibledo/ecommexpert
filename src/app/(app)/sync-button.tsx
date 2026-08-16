'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { triggerSync, type SyncResult } from './sync-actions'

/**
 * Botón de «Sincronizar ahora».
 *
 * El icono gira mientras la petición está en vuelo —una señal de progreso que
 * no miente, porque se detiene cuando la respuesta llega— y el resultado se
 * queda en pantalla en vez de desvanecerse: si falta una credencial, el mensaje
 * debe seguir ahí hasta que el usuario actúe.
 */
export function SyncButton({
  jobType,
  label = 'Sincronizar ahora',
}: {
  jobType: string
  label?: string
}) {
  const [result, setResult] = useState<SyncResult | null>(null)
  const [pending, start] = useTransition()

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setResult(await triggerSync(jobType)))}
      >
        <Icon name="ArrowClockwise" className={`size-3.5 ${pending ? 'animate-spin' : ''}`} />
        {pending ? 'Encolando…' : label}
      </Button>
      {/* Región viva: sin esto, quien usa lector de pantalla pulsa el botón y no
          se entera de si faltaba una credencial (WCAG 4.1.3). */}
      <div role="status" aria-live="polite" className="empty:hidden">
        {result && (
          <p
            className={`animate-fade max-w-[34ch] text-right text-[12px] leading-snug ${
              result.ok ? 'text-positive' : 'text-negative'
            }`}
          >
            {result.message}
          </p>
        )}
      </div>
    </div>
  )
}
