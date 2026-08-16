'use client'

import { useActionState } from 'react'
import { STYLE_LABEL } from '@/modules/creative/domain/prompt'
import { Button, Field, inputClass } from '@/ui/primitives'
import { requestGeneration, type GenerateState } from './actions'

export interface ProductOption {
  id: string
  name: string
  hasImage: boolean
}

export function GenerateForm({
  products,
  mockMode,
}: {
  products: ProductOption[]
  mockMode: boolean
}) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(requestGeneration, {})

  return (
    <form action={action} className="space-y-3">
      <Field label="Producto" help="La foto real del proveedor se usa como referencia visual.">
        <select name="productId" required className={inputClass} defaultValue="">
          <option value="" disabled>
            Elige un producto…
          </option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
              {product.hasImage ? '' : ' (sin foto)'}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Ángulo de venta"
        help="Qué problema resuelve, en una frase. Es lo que la imagen debe comunicar."
      >
        <input
          name="angle"
          required
          className={inputClass}
          placeholder="Dolor de espalda de quien pasa 8 horas sentado"
        />
      </Field>

      <Field label="Gancho sobre la imagen (opcional)" help="Texto corto. Máximo 6 palabras.">
        <input name="hook" className={inputClass} placeholder="Adiós al dolor de espalda" />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Estilo">
          <select name="style" className={inputClass} defaultValue="lifestyle">
            {Object.entries(STYLE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Formato">
          <select name="kind" className={inputClass} defaultValue="IMAGE">
            <option value="IMAGE">Imágenes (1:1, 4:5, 9:16)</option>
            <option value="VIDEO">Video vertical</option>
          </select>
        </Field>
      </div>

      {state.message && (
        <p
          className={`rounded border px-3 py-2 text-xs ${
            state.ok ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'
          }`}
        >
          {state.message}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={pending || !products.length}>
        {pending ? 'Encolando…' : 'Generar'}
      </Button>

      {mockMode && (
        <p className="text-[11px] text-ink-faint">
          Modo simulado: se producen imágenes de marcador sin costo. Cambia{' '}
          <code className="font-mono">AI_PROVIDER_MODE=live</code> en el archivo{' '}
          <code className="font-mono">.env</code> para generar de verdad.
        </p>
      )}
    </form>
  )
}
