'use client'

import { useActionState } from 'react'
import { Button, Field, Note, fieldProps, inputClass } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { addToRadar, type RadarState } from './actions'

/**
 * Añadir productos al radar sin conectar nada.
 *
 * Es un textarea y no un input porque así es como empieza de verdad una sesión
 * de investigación: traes seis o siete nombres apuntados y los pegas de golpe.
 * Un campo de uno en uno convierte dos minutos de trabajo en diez.
 */
export function AddToRadarForm() {
  const [state, action, pending] = useActionState<RadarState, FormData>(addToRadar, {})

  return (
    <form action={action} className="space-y-3">
      <Field
        id="radar-names"
        label="Productos"
        help="Uno por línea. Puedes pegar una lista entera."
      >
        <textarea
          {...fieldProps('radar-names', { help: true })}
          name="names"
          required
          rows={4}
          className={`${inputClass} resize-y font-sans`}
          placeholder={'Lámpara de luna 3D\nProyector de estrellas\nCepillo alisador iónico'}
        />
      </Field>

      <Field id="radar-category" label="Categoría" help="Opcional. Se aplica a todos los de la lista.">
        <input
          {...fieldProps('radar-category', { help: true })}
          name="category"
          className={inputClass}
          placeholder="Hogar"
        />
      </Field>

      <div role="status" aria-live="polite" className="empty:hidden">
        {state.error && <Note tone="negative">{state.error}</Note>}
        {state.ok && <Note tone="positive">{state.ok}</Note>}
      </div>

      <Button type="submit" variant="primary" disabled={pending}>
        <Icon name="Plus" className="size-3.5" />
        {pending ? 'Añadiendo…' : 'Añadir al radar'}
      </Button>
    </form>
  )
}
