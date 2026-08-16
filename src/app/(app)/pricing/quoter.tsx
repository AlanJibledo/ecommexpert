'use client'

import { useMemo, useState } from 'react'
import { computeQuote, type QuoteInput } from '@/modules/pricing/domain/quote'
import { Field, Note, Panel, Section, Tag, fieldProps, inputClass, money, percent } from '@/ui/primitives'

/**
 * Cotizador interactivo.
 *
 * Todo el cálculo es síncrono y local: cada tecla recalcula sin ida al servidor,
 * porque probar «¿y si bajo el margen a 15%?» diez veces seguidas tiene que ser
 * instantáneo. La lógica vive en `domain/quote.ts` y está probada aparte.
 *
 * Los supuestos que vienen de datos reales llevan su procedencia a la vista: la
 * diferencia entre «esto lo medí yo» y «esto es un supuesto genérico» cambia por
 * completo cuánto te puedes fiar del precio que sale.
 */

export interface QuoterProps {
  initial: QuoteInput
  provenance: Record<string, string>
  products: { id: string; name: string; costCents: number | null }[]
  selectedProductId?: string
  showMargins: boolean
}

/** Centavos ↔ unidades, para que el usuario escriba pesos y no centavos. */
const toUnits = (cents: number) => (cents / 100).toString()
const toCents = (value: string) => Math.round((Number(value) || 0) * 100)
const toPercentInput = (rate: number) => (rate * 100).toString()
const fromPercentInput = (value: string) => (Number(value) || 0) / 100

export function Quoter({ initial, provenance, products, selectedProductId, showMargins }: QuoterProps) {
  const [input, setInput] = useState<QuoteInput>(initial)
  const [productId, setProductId] = useState(selectedProductId ?? '')

  const result = useMemo(() => computeQuote(input), [input])

  const set = <K extends keyof QuoteInput>(key: K, value: QuoteInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: value }))

  const setCost = (key: keyof QuoteInput['costs'], value: number) =>
    setInput((prev) => ({ ...prev, costs: { ...prev.costs, [key]: value } }))
  const setFunnel = (key: keyof QuoteInput['funnel'], value: number) =>
    setInput((prev) => ({ ...prev, funnel: { ...prev.funnel, [key]: value } }))
  const setLogistics = (key: keyof QuoteInput['logistics'], value: number) =>
    setInput((prev) => ({ ...prev, logistics: { ...prev.logistics, [key]: value } }))

  function pickProduct(id: string) {
    setProductId(id)
    const product = products.find((p) => p.id === id)
    if (product?.costCents) setCost('productCents', product.costCents)
  }

  const price = result.recommendedPriceCents

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      {/* ── Entradas ────────────────────────────────────────────────────── */}
      <div className="space-y-6">
        <Panel index={0}>
          <h2 className="eyebrow mb-4">Costos por unidad</h2>
          <div className="space-y-3.5">
            <Field id="q-product" label="Producto" help="Al elegirlo se carga su costo de proveedor.">
              <select
                {...fieldProps('q-product', {})}
                className={inputClass}
                value={productId}
                onChange={(e) => pickProduct(e.target.value)}
              >
                <option value="">Sin producto (cotización libre)</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>

            {showMargins && (
              <Field
                id="q-cost"
                label="Costo del producto"
                help={provenance.productCents ?? 'Lo que te cobra el proveedor.'}
              >
                <input
                  {...fieldProps('q-cost', { help: true })}
                  type="number"
                  min={0}
                  step="0.01"
                  className={inputClass}
                  value={toUnits(input.costs.productCents)}
                  onChange={(e) => setCost('productCents', toCents(e.target.value))}
                />
              </Field>
            )}

            <Field
              id="q-shipping"
              label="Costo del envío"
              help={provenance.shippingCents ?? 'Flete de ida.'}
            >
              <input
                {...fieldProps('q-shipping', { help: true })}
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={toUnits(input.costs.shippingCents)}
                onChange={(e) => setCost('shippingCents', toCents(e.target.value))}
              />
            </Field>

            <Field id="q-fulfillment" label="Fulfillment" help="Bodega, empaque, manejo.">
              <input
                {...fieldProps('q-fulfillment', { help: true })}
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={toUnits(input.costs.fulfillmentCents)}
                onChange={(e) => setCost('fulfillmentCents', toCents(e.target.value))}
              />
            </Field>

            <Field
              id="q-cod"
              label="Comisión COD (%)"
              help="Lo que se lleva la paquetería por cobrar contra entrega."
            >
              <input
                {...fieldProps('q-cod', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.1"
                className={inputClass}
                value={toPercentInput(input.costs.codRate)}
                onChange={(e) => setCost('codRate', fromPercentInput(e.target.value))}
              />
            </Field>
          </div>
        </Panel>

        <Panel index={1}>
          <h2 className="eyebrow mb-4">Logística</h2>
          <div className="space-y-3.5">
            <Field
              id="q-dispatch"
              label="% de despachos"
              help={provenance.dispatchRate ?? 'Órdenes que llegan a salir de bodega.'}
            >
              <input
                {...fieldProps('q-dispatch', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.1"
                className={inputClass}
                value={toPercentInput(input.logistics.dispatchRate)}
                onChange={(e) => setLogistics('dispatchRate', fromPercentInput(e.target.value))}
              />
            </Field>
            <Field
              id="q-returns"
              label="% de devoluciones"
              help={provenance.returnRate ?? 'De lo despachado, cuánto vuelve.'}
            >
              <input
                {...fieldProps('q-returns', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.1"
                className={inputClass}
                value={toPercentInput(input.logistics.returnRate)}
                onChange={(e) => setLogistics('returnRate', fromPercentInput(e.target.value))}
              />
            </Field>
          </div>
        </Panel>

        <Panel index={2}>
          <h2 className="eyebrow mb-4">Embudo de Meta</h2>
          <div className="space-y-3.5">
            <Field id="q-cpm" label="CPM" help={provenance.cpmCents ?? 'Costo por mil impresiones.'}>
              <input
                {...fieldProps('q-cpm', { help: true })}
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={toUnits(input.funnel.cpmCents)}
                onChange={(e) => setFunnel('cpmCents', toCents(e.target.value))}
              />
            </Field>
            <Field id="q-ctr" label="CTR (%)" help={provenance.ctr ?? 'Clics sobre impresiones.'}>
              <input
                {...fieldProps('q-ctr', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.01"
                className={inputClass}
                value={toPercentInput(input.funnel.ctr)}
                onChange={(e) => setFunnel('ctr', fromPercentInput(e.target.value))}
              />
            </Field>
            <Field id="q-load" label="Carga de página (%)" help="Visitas que sí abren la página.">
              <input
                {...fieldProps('q-load', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.1"
                className={inputClass}
                value={toPercentInput(input.funnel.pageLoadRate)}
                onChange={(e) => setFunnel('pageLoadRate', fromPercentInput(e.target.value))}
              />
            </Field>
            <Field
              id="q-conv"
              label="Conversión (%)"
              help={provenance.conversionRate ?? 'Visitas que compran.'}
            >
              <input
                {...fieldProps('q-conv', { help: true })}
                type="number"
                min={0}
                max={100}
                step="0.01"
                className={inputClass}
                value={toPercentInput(input.funnel.conversionRate)}
                onChange={(e) => setFunnel('conversionRate', fromPercentInput(e.target.value))}
              />
            </Field>
          </div>
        </Panel>
      </div>

      {/* ── Resultado ───────────────────────────────────────────────────── */}
      <div className="space-y-10">
        <Section title="Precio de venta recomendado" index={3}>
          <div className="flex flex-wrap items-end gap-8">
            <div>
              <div
                className={`figure text-[52px] leading-none font-medium ${
                  price === null ? 'text-negative' : 'text-ink'
                }`}
                aria-live="polite"
              >
                {price === null ? '—' : money(price)}
              </div>
              <p className="mt-3 max-w-md text-[12px] leading-relaxed text-ink-3">
                Despejado de un margen objetivo del {percent(input.targetMargin, 0)}, contando
                producto, flete, fulfillment, el flete perdido en devoluciones, la comisión COD y{' '}
                {result.cpaCents !== null ? money(result.cpaCents) : '—'} de anuncios por cada
                entrega.
              </p>
            </div>

            <div className="w-40">
              <Field id="q-margin" label="Margen objetivo (%)">
                <input
                  {...fieldProps('q-margin', {})}
                  type="number"
                  min={0}
                  max={99}
                  step="1"
                  className={inputClass}
                  value={toPercentInput(input.targetMargin)}
                  onChange={(e) => set('targetMargin', fromPercentInput(e.target.value))}
                />
              </Field>
            </div>
          </div>

          {result.impossibleReason && (
            <div className="mt-4 max-w-xl">
              <Note tone="negative">{result.impossibleReason}</Note>
            </div>
          )}

          <dl className="mt-7 grid gap-x-8 gap-y-3 border-t border-rule pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Figure
              label="Costo de anuncios por entrega"
              value={result.cpaCents === null ? '—' : money(result.cpaCents)}
              note="Lo que cuesta conseguir una entrega efectiva"
            />
            <Figure
              label="Flete perdido en devoluciones"
              value={
                result.returnCostPerDeliveryCents === null
                  ? '—'
                  : money(result.returnCostPerDeliveryCents)
              }
              note="Repartido entre las entregas que sí llegan"
            />
            {showMargins && (
              <Figure
                label="Costo total por unidad"
                value={result.unitCostCents === null ? '—' : money(result.unitCostCents)}
                note="Todo lo anterior sumado"
              />
            )}
            <Figure
              label="Entrega efectiva"
              value={percent(
                input.logistics.dispatchRate * (1 - input.logistics.returnRate),
                0,
              )}
              note="Despachos × (1 − devoluciones)"
            />
          </dl>
        </Section>

        <Section
          title="Proyección con presupuesto"
          note="Qué pasaría si gastas este presupuesto vendiendo al precio recomendado."
          actions={
            <div className="w-44">
              <Field id="q-budget" label="Presupuesto">
                <input
                  {...fieldProps('q-budget', {})}
                  type="number"
                  min={0}
                  step="100"
                  className={inputClass}
                  value={toUnits(input.adBudgetCents)}
                  onChange={(e) => set('adBudgetCents', toCents(e.target.value))}
                />
              </Field>
            </div>
          }
          index={4}
        >
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Figure
              label="Entregas efectivas"
              value={Math.round(result.projection.delivered).toLocaleString('es-MX')}
              note={`${Math.round(result.projection.orders)} órdenes · ${Math.round(result.projection.returned)} devueltas`}
            />
            <Figure label="Ingresos" value={money(result.projection.totalRevenueCents)} />
            {showMargins && (
              <Figure label="Costos" value={money(result.projection.totalCostsCents)} />
            )}
            {showMargins && (
              <Figure
                label="Utilidad"
                value={money(result.projection.profitCents)}
                tone={result.projection.profitCents >= 0 ? 'positive' : 'negative'}
                note={percent(result.projection.marginRate, 0) + ' de margen'}
              />
            )}
            <Figure
              label="ROAS proyectado"
              value={result.projection.roas ? result.projection.roas.toFixed(2) : '—'}
            />
            <Figure
              label="ROAS de equilibrio"
              value={
                result.projection.breakEvenRoas ? result.projection.breakEvenRoas.toFixed(2) : '—'
              }
              note="Por debajo de esto, pierdes"
            />
          </dl>
        </Section>

        <Section title="De dónde salen los supuestos" index={5}>
          {Object.keys(provenance).length === 0 ? (
            <Note tone="caution">
              Ningún supuesto viene de datos tuyos todavía: todos son valores genéricos de
              referencia. Conecta Meta y Dropi y sincroniza para que el cotizador use tu CPM, tu
              CTR y tu efectividad de entrega reales.
            </Note>
          ) : (
            <ul className="space-y-2">
              {Object.entries(provenance).map(([key, source]) => (
                <li key={key} className="flex items-baseline gap-3 text-[13px]">
                  <Tag tone="positive">medido</Tag>
                  <span className="text-ink-2">{source}</span>
                </li>
              ))}
              <li className="flex items-baseline gap-3 pt-1 text-[13px]">
                <Tag tone="caution">supuesto</Tag>
                <span className="text-ink-3">
                  Lo que no aparece arriba es un valor de referencia genérico, no tuyo.
                </span>
              </li>
            </ul>
          )}
        </Section>
      </div>
    </div>
  )
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string
  value: string
  note?: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd
        className={`figure mt-1.5 text-[19px] leading-none font-medium ${
          tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'
        }`}
      >
        {value}
      </dd>
      {note && <p className="mt-1.5 text-[11px] leading-snug text-ink-3">{note}</p>}
    </div>
  )
}
