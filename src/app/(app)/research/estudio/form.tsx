'use client'

import Link from 'next/link'
import { useActionState, useRef, useState } from 'react'
import {
  VEREDICTO_LABEL,
  VEREDICTO_TONE,
  type ProductStudy,
} from '@/modules/research/domain/study'
import { Button, Field, Note, Panel, Section, Tag, fieldProps, inputClass } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { runStudy, type StudyState } from './actions'

/**
 * Estudio rápido de producto.
 *
 * Un formulario de tres campos, dos de ellos opcionales. Es deliberado: la
 * pantalla que sustituye tenía veinte controles para contestar «¿esto vende?»,
 * y la respuesta a esa pregunta no mejora porque muevas un peso de 0.32 a 0.35.
 *
 * La foto pesa de verdad aunque sea opcional: el modelo mira el objeto y detecta
 * lo que el texto calla —que es frágil, que es de cristal, que se parece a un
 * dispositivo médico—, y eso es justo lo que hace que un producto sea imposible.
 */
export function StudyForm({ costsKnown }: { costsKnown: boolean }) {
  const [state, action, pending] = useActionState<StudyState, FormData>(runStudy, {})
  const [uploadId, setUploadId] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function upload(file: File | undefined) {
    if (!file) return
    setUploading(true)
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await fetch('/api/uploads', { method: 'POST', body })
      const json = (await response.json()) as { upload?: { id: string; url: string } }
      if (json.upload) {
        setUploadId(json.upload.id)
        setPreview(json.upload.url)
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <form action={action} className="space-y-5">
          <input type="hidden" name="uploadId" value={uploadId} />

          <Field id="es-nombre" label="¿Qué producto?">
            <input
              {...fieldProps('es-nombre', {})}
              name="nombre"
              required
              className={inputClass}
              placeholder="Cepillo quita pelo para perros"
            />
          </Field>

          <Field
            id="es-desc"
            label="Cuéntame más"
            help="Opcional, pero cuanto más concreto seas menos tiene que suponer."
          >
            <textarea
              {...fieldProps('es-desc', { help: true })}
              name="descripcion"
              rows={4}
              className={`${inputClass} resize-y font-sans leading-relaxed`}
              placeholder="Es de silicona, se limpia con un botón, lo vi en TikTok a $350"
            />
          </Field>

          <div>
            <div className="mb-1.5 text-[13px] font-medium text-ink">Foto</div>
            <p className="mb-2.5 text-[12px] leading-snug text-ink-3">
              Opcional, pero pesa: el modelo ve si es frágil, si es de cristal o si parece un
              aparato médico — cosas que el texto suele callar y que hunden un producto.
            </p>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
            <div className="flex items-center gap-3">
              <Button type="button" disabled={uploading} onClick={() => inputRef.current?.click()}>
                <Icon name="Plus" className="size-3.5" />
                {uploading ? 'Subiendo…' : preview ? 'Cambiar foto' : 'Añadir foto'}
              </Button>
              {preview && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={preview}
                  alt="Foto del producto a estudiar"
                  className="size-14 rounded-xs object-cover ring-1 ring-rule"
                />
              )}
            </div>
          </div>

          <div role="status" aria-live="polite" className="empty:hidden">
            {state.error && (
              <div className="space-y-1.5">
                <Note tone="negative">{state.error}</Note>
                {state.fix && <Note tone="caution">{state.fix}</Note>}
              </div>
            )}
          </div>

          <Button type="submit" variant="primary" disabled={pending}>
            <Icon name="Binoculars" className="size-3.5" />
            {pending ? 'Analizando…' : 'Estudiar'}
          </Button>

          <p className="text-[11px] leading-relaxed text-ink-3">
            Tarda unos segundos. Al terminar, el producto queda en el radar con este análisis
            pegado.
            {costsKnown ? ' El costo de tu catálogo se usa para anclar el rango de precio.' : ''}
          </p>
        </form>
      </div>

      <div>
        {pending && (
          <p className="animate-fade text-[13px] text-ink-2">Pensando en qué puede salir mal…</p>
        )}
        {state.study && <StudyReport study={state.study} productId={state.productId} />}
        {!pending && !state.study && (
          <div className="border-l-2 border-l-rule pl-4">
            <p className="max-w-lg text-[13px] leading-relaxed text-ink-2">
              Esto es el <strong className="font-medium text-ink">juicio de un modelo</strong>, no
              datos de mercado. No existe ninguna API que diga qué está en tendencia, así que
              cualquier herramienta que lo prometa está raspando o inventando.
            </p>
            <p className="mt-2 max-w-lg text-[13px] leading-relaxed text-ink-2">
              Para lo que sí sirve, y mucho: descartar rápido. Qué te va a rechazar Meta, qué se
              rompe en el envío, qué no aguanta el CPA. Eso evita quemar presupuesto en un producto
              imposible, y se sabe en treinta segundos.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

const GRAVEDAD_TONE = { alta: 'negative', media: 'caution', baja: 'neutral' } as const

function StudyReport({ study, productId }: { study: ProductStudy; productId?: string }) {
  return (
    <div className="animate-rise space-y-10">
      <div>
        <Tag tone={VEREDICTO_TONE[study.veredicto]}>
          <span className="text-[15px]">{VEREDICTO_LABEL[study.veredicto]}</span>
        </Tag>
        <p className="mt-2.5 max-w-xl text-[14px] leading-relaxed text-ink">{study.porQue}</p>
        <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-ink-2">{study.resumen}</p>
        {productId && (
          <Link
            href={`/research/${productId}`}
            className="mt-3 inline-block text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
          >
            Ya está en tu radar · ver su ficha
          </Link>
        )}
      </div>

      {study.riesgos.length > 0 && (
        <Section title="Lo que puede salir mal" index={0}>
          <ul className="divide-y divide-rule-soft">
            {study.riesgos.map((riesgo) => (
              <li key={riesgo.titulo} className="py-3">
                <h3 className="flex flex-wrap items-center gap-2.5 text-[13px] font-medium text-ink">
                  {riesgo.titulo}
                  <Tag tone={GRAVEDAD_TONE[riesgo.gravedad]}>{riesgo.gravedad}</Tag>
                </h3>
                <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-2">
                  {riesgo.detalle}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="A quién le vendes" index={1}>
        <p className="max-w-xl text-[13px] leading-relaxed text-ink">{study.publico.quien}</p>
        <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-ink-2">
          {study.publico.dolor}
        </p>
      </Section>

      {study.angulos.length > 0 && (
        <Section title="Ángulos que puedes probar" index={2}>
          <ul className="divide-y divide-rule-soft">
            {study.angulos.map((angulo) => (
              <li key={angulo.titulo} className="py-3">
                <h3 className="text-[13px] font-medium text-ink">{angulo.titulo}</h3>
                <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-2">
                  {angulo.detalle}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="A cuánto venderlo" index={3}>
        <Panel className="max-w-md">
          <div className="figure text-[26px] leading-none font-medium text-ink">
            ${study.precio.minMxn.toLocaleString('es-MX')} – $
            {study.precio.maxMxn.toLocaleString('es-MX')}
            <span className="ml-1.5 text-[13px] text-ink-3">MXN</span>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{study.precio.razon}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{study.precio.margen}</p>
          <Link
            href="/pricing"
            className="mt-4 inline-block text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
          >
            Comprobarlo en el cotizador
          </Link>
        </Panel>
      </Section>

      {/* El autor del juicio, siempre visible: un análisis sin firma se lee como
          un hecho, y esto es una opinión bien informada, no una medición. */}
      <p className="text-[11px] text-ink-3">
        Juicio de {study.modelo ?? 'el modelo'}, no una medición de mercado. Confírmalo con datos
        reales antes de meterle presupuesto.
      </p>
    </div>
  )
}
