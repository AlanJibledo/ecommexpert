'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/ui/primitives'
import { triggerSync, type SyncResult } from './sync-actions'

/**
 * Botón de "Sincronizar ahora".
 *
 * Muestra el resultado en línea en vez de un toast: si falta una credencial, el
 * mensaje debe quedarse en pantalla hasta que el usuario lo lea y actúe.
 */
export function SyncButton({ jobType, label = 'Sincronizar ahora' }: { jobType: string; label?: string }) {
  const [result, setResult] = useState<SyncResult | null>(null)
  const [pending, start] = useTransition()

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setResult(await triggerSync(jobType)))}
      >
        {pending ? 'Encolando…' : label}
      </Button>
      {result && (
        <p className={`max-w-xs text-right text-[11px] ${result.ok ? 'text-good' : 'text-bad'}`}>
          {result.message}
        </p>
      )}
    </div>
  )
}
