'use client'

import { useMemo, useState, useTransition } from 'react'
import { computeQuote, type QuoteInput } from '@/modules/pricing/domain/quote'
import { Button, Note, Panel, Section, Tag, inputClass, money, percent } from '@/ui/primitives'
import { Icon } from '@/ui/icon'
import { deleteQuote, saveQuote } from './actions'

/**
 * Cotizador.
 *
 * Conserva la estructura, el acomodo de contenedores y la terminología del
 * cotizador original —«Costos del Producto», «Precio de Venta Recomendado»,
 * «Métricas de Facebook», «Métricas de Logística», «Ofertas Adicionales»,
 * «Resumen General»—, porque son los términos con los que ya se piensa el
 * negocio y cambiarlos obligaría a reaprender una herramienta que ya se usa.
 *
 * Lo que sí cambia respecto del original:
 *   · Los supuestos se prellenan con datos reales de la operación y cada uno
 *     dice si está medido o es genérico.
 *   · Las cotizaciones se guardan en la organización, no en `localStorage`.
 *   · El flete de devoluciones se reparte igual en todas las fórmulas; el
 *     original usaba dos definiciones distintas en sitios distintos.
 *
 * Todo el cálculo es local y síncrono: probar «¿y si bajo el margen a 15%?»
 * diez veces seguidas tiene que ser instantáneo.
 */

export interface SavedQuote {
  name: string
  input: QuoteInput
}

export interface QuoterProps {
  initial: QuoteInput
  provenance: Record<string, string>
  products: { id: string; name: string; costCents: number | null }[]
  saved: SavedQuote[]
  showMargins: boolean
}

const toUnits = (cents: number) => String(cents / 100)
const toCents = (value: string) => Math.round((Number(value) || 0) * 100)
const toPct = (rate: number) => String(Math.round(rate * 1000) / 10)
const fromPct = (value: string) => (Number(value) || 0) / 100
const num = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 })

export function Quoter({ initial, provenance, products, saved, showMargins }: QuoterProps) {
  const [input, setInput] = useState<QuoteInput>(initial)
  const [name, setName] = useState('')
  const [selected, setSelected] = useState('')
  const [feedback, setFeedback] = useState<{ ok?: boolean; message?: string } | null>(null)
  const [pending, start] = useTransition()

  const result = useMemo(() => computeQuote(input), [input])
  const p = result.projection

  const set = <K extends keyof QuoteInput>(key: K, value: QuoteInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: value }))
  const setCost = (key: keyof QuoteInput['costs'], value: number) =>
    setInput((prev) => ({ ...prev, costs: { ...prev.costs, [key]: value } }))
  const setFunnel = (key: keyof QuoteInput['funnel'], value: number) =>
    setInput((prev) => ({ ...prev, funnel: { ...prev.funnel, [key]: value } }))
  const setLog = (key: keyof QuoteInput['logistics'], value: number) =>
    setInput((prev) => ({ ...prev, logistics: { ...prev.logistics, [key]: value } }))
  const setOffer = (index: number, patch: Partial<QuoteInput['offers'][number]>) =>
    setInput((prev) => ({
      ...prev,
      offers: prev.offers.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    }))

  function load(quoteName: string) {
    setSelected(quoteName)
    const quote = saved.find((q) => q.name === quoteName)
    if (!quote) return
    setInput(quote.input)
    setName(quote.name)
    setFeedback({ ok: true, message: `«${quote.name}» cargado.` })
  }

  return (
    <div className="space-y-10">
      {/* ── Barra de productos guardados ──────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3 border-b border-rule pb-4">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="q-name" className="eyebrow mb-1.5 block">
            Nombre del producto
          </label>
          <input
            id="q-name"
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Faja de maternidad"
          />
        </div>

        <div className="min-w-[200px]">
          <label htmlFor="q-saved" className="eyebrow mb-1.5 block">
            Productos guardados
          </label>
          <select
            id="q-saved"
            className={inputClass}
            value={selected}
            onChange={(e) => load(e.target.value)}
          >
            <option value="">— Elegir —</option>
            {saved.map((quote) => (
              <option key={quote.name} value={quote.name}>
                {quote.name}
              </option>
            ))}
          </select>
        </div>

        <Button
          variant="primary"
          disabled={pending}
          onClick={() => start(async () => setFeedback(await saveQuote(name, input)))}
        >
          <Icon name="Check" className="size-3.5" />
          Guardar
        </Button>

        {selected && (
          <Button
            variant="quiet"
            className="text-negative hover:bg-negative-weak"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setFeedback(await deleteQuote(selected))
                setSelected('')
              })
            }
          >
            <Icon name="Trash" className="size-3.5" />
            Eliminar
          </Button>
        )}

        <div role="status" aria-live="polite" className="ml-auto pb-2 empty:hidden">
          {feedback?.message && (
            <span className={`text-[12px] ${feedback.ok ? 'text-positive' : 'text-negative'}`}>
              {feedback.message}
            </span>
          )}
        </div>
      </div>

      {/* ── Costos del producto + Precio recomendado ──────────────────── */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <Panel index={0}>
          <h2 className="eyebrow mb-1">Costos del Producto</h2>
          <p className="mb-4 text-[12px] text-ink-3">
            Estos son los únicos datos que necesitas dar tú.
          </p>

          <div className="space-y-3">
            {products.length > 0 && (
              <Row label="Producto del catálogo">
                <select
                  className={inputClass}
                  onChange={(e) => {
                    const product = products.find((x) => x.id === e.target.value)
                    if (product?.costCents) setCost('productCents', product.costCents)
                    if (product) setName(product.name)
                  }}
                  defaultValue=""
                >
                  <option value="">Cotización libre</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </Row>
            )}

            {showMargins && (
              <Row label="Costo del Producto" hint={provenance.productCents}>
                <Money value={input.costs.productCents} onChange={(v) => setCost('productCents', v)} />
              </Row>
            )}
            <Row label="Costo del Envío" hint={provenance.shippingCents}>
              <Money value={input.costs.shippingCents} onChange={(v) => setCost('shippingCents', v)} />
            </Row>
            <Row label="Costo del Fulfillment">
              <Money
                value={input.costs.fulfillmentCents}
                onChange={(v) => setCost('fulfillmentCents', v)}
              />
            </Row>
            <Row label="% Costo del COD" hint="Cobro contra entrega">
              <Pct value={input.costs.codRate} onChange={(v) => setCost('codRate', v)} />
            </Row>
          </div>
        </Panel>

        <Panel index={1} className="flex flex-col justify-center text-center">
          <h2 className="eyebrow mb-5 text-left">Precio de Venta Recomendado</h2>

          <div className="mb-5 flex items-center justify-center gap-3 text-[13px] text-ink-2">
            <label htmlFor="q-margin">Margen de ganancia que quieres:</label>
            <input
              id="q-margin"
              type="number"
              min={0}
              max={99}
              className={`${inputClass} figure w-20 text-center`}
              value={toPct(input.targetMargin)}
              onChange={(e) => set('targetMargin', fromPct(e.target.value))}
            />
            <span>%</span>
          </div>

          <div
            className={`figure text-[46px] leading-none font-medium ${
              result.recommendedPriceCents === null ? 'text-negative' : 'text-positive'
            }`}
            aria-live="polite"
          >
            {result.recommendedPriceCents === null ? '—' : money(result.recommendedPriceCents)}
          </div>

          <p className="mx-auto mt-4 max-w-xl text-[12px] leading-relaxed text-ink-3">
            {result.impossibleReason ??
              `Con ${percent(input.targetMargin, 0)} de margen, CPM ${money(input.funnel.cpmCents)}, CTR ${percent(input.funnel.ctr, 2)}, conversión ${percent(input.funnel.conversionRate, 2)}, despachos ${percent(input.logistics.dispatchRate, 0)} y devoluciones ${percent(input.logistics.returnRate, 0)}. Costo de ads por entrega: ${result.cpaCents === null ? '—' : money(result.cpaCents)}.`}
          </p>
        </Panel>
      </div>

      {/* ── Métricas de referencia ────────────────────────────────────── */}
      <details open className="group">
        <summary className="cursor-pointer text-[13px] text-ink-2 transition-colors hover:text-ink">
          Ver / editar métricas de referencia (Facebook y Logística)
        </summary>

        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <Panel index={2}>
            <h2 className="eyebrow mb-4">Métricas de Facebook</h2>
            <div className="space-y-3">
              <Row label="Presupuesto (Ads)" hint="Sólo para proyectar volumen de ventas">
                <Money value={input.adBudgetCents} onChange={(v) => set('adBudgetCents', v)} />
              </Row>
              <Row label="CPM" hint={provenance.cpmCents ?? 'Costo por mil impresiones'}>
                <Money value={input.funnel.cpmCents} onChange={(v) => setFunnel('cpmCents', v)} />
              </Row>
              <Row label="CTR %" hint={provenance.ctr ?? 'Clics / impresiones'}>
                <Pct value={input.funnel.ctr} onChange={(v) => setFunnel('ctr', v)} step={0.01} />
              </Row>
              <Row label="Velocidad de Carga %" hint="Visitas que sí cargan">
                <Pct
                  value={input.funnel.pageLoadRate}
                  onChange={(v) => setFunnel('pageLoadRate', v)}
                />
              </Row>
              <Row label="% de Conversión" hint={provenance.conversionRate}>
                <Pct
                  value={input.funnel.conversionRate}
                  onChange={(v) => setFunnel('conversionRate', v)}
                  step={0.01}
                />
              </Row>
            </div>
          </Panel>

          <Panel index={3}>
            <h2 className="eyebrow mb-4">Métricas de Logística (Dropi)</h2>
            <div className="space-y-3">
              <Row label="% de Despachos" hint={provenance.dispatchRate}>
                <Pct value={input.logistics.dispatchRate} onChange={(v) => setLog('dispatchRate', v)} />
              </Row>
              <Row label="% de Devoluciones" hint={provenance.returnRate}>
                <Pct value={input.logistics.returnRate} onChange={(v) => setLog('returnRate', v)} />
              </Row>
            </div>

            <dl className="mt-5 space-y-2 border-t border-rule-soft pt-4 text-[13px]">
              <Strip label="Pedidos Enviados" value={num(p.dispatched)} />
              <Strip label="Devoluciones" value={num(p.returned)} />
              <Strip label="Entregas Efectivas" value={num(p.delivered)} strong />
            </dl>
          </Panel>
        </div>
      </details>

      {/* ── Ofertas adicionales ───────────────────────────────────────── */}
      <Panel index={4}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="eyebrow mb-1">Ofertas Adicionales</h2>
            <p className="text-[12px] text-ink-3">
              Es una suposición — actívala sólo si quieres ver qué pasaría si sí hay ventas de
              estas ofertas.
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={input.includeOffers}
              onChange={(e) => set('includeOffers', e.target.checked)}
            />
            Incluir ofertas en el Resumen General
          </label>
        </div>

        <div className="grid gap-6 sm:grid-cols-3">
          {input.offers.map((offer, index) => (
            <div key={offer.label} className="space-y-2.5">
              <h3 className="text-[13px] font-medium text-ink">{offer.label}</h3>
              <Row label="Precio" compact>
                <Money value={offer.priceCents} onChange={(v) => setOffer(index, { priceCents: v })} />
              </Row>
              <Row label="Costo" compact>
                <Money value={offer.costCents} onChange={(v) => setOffer(index, { costCents: v })} />
              </Row>
              <Row label="% de compra" compact>
                <Pct value={offer.takeRate} onChange={(v) => setOffer(index, { takeRate: v })} />
              </Row>
              <div className="flex items-baseline justify-between border-t border-rule-soft pt-2 text-[12px]">
                <span className="text-ink-3">Ganancia:</span>
                <span
                  className={`figure ${offer.priceCents - offer.costCents >= 0 ? 'text-positive' : 'text-negative'}`}
                >
                  {money(offer.priceCents - offer.costCents)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* ── Resumen general ───────────────────────────────────────────── */}
      <Section
        title="Resumen General"
        note="Proyección usando el precio recomendado y el presupuesto de arriba."
        index={5}
      >
        <dl className="grid gap-x-8 gap-y-6 border-b border-rule pb-6 sm:grid-cols-3 lg:grid-cols-6">
          <Big label="Ingresos Totales" value={money(p.totalRevenueCents)} />
          {showMargins && <Big label="Costos Totales" value={money(p.totalCostsCents)} />}
          {showMargins && (
            <Big
              label="Profit Bruto"
              value={money(p.profitCents)}
              tone={p.profitCents >= 0 ? 'positive' : 'negative'}
            />
          )}
          {showMargins && <Big label="Margen Bruto Real" value={percent(p.marginRate, 1)} />}
          <Big label="ROAS Real" value={p.roas ? p.roas.toFixed(2) : '—'} />
          <Big
            label="Breakeven ROAS"
            value={p.breakEvenRoas ? p.breakEvenRoas.toFixed(2) : '—'}
          />
        </dl>

        <dl className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <Strip label="Entregas Efectivas" value={num(p.delivered)} />
          <Strip label="AOV (ticket promedio)" value={p.aovCents ? money(p.aovCents) : '—'} />
          <Strip
            label="CPA Real (ads por entrega)"
            value={result.cpaCents === null ? '—' : money(result.cpaCents)}
          />
          <Strip
            label="Margen post gastos (por unidad)"
            value={
              p.contributionPerUnitCents === null ? '—' : money(p.contributionPerUnitCents)
            }
          />
        </dl>
      </Section>

      {/* ── Procedencia de los supuestos ──────────────────────────────── */}
      <Section title="De dónde salen los supuestos" index={6}>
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
  )
}

// ── Piezas ───────────────────────────────────────────────────────────────────

function Row({
  label,
  hint,
  compact,
  children,
}: {
  label: string
  hint?: string
  compact?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={compact ? '' : 'border-b border-rule-soft pb-3 last:border-0 last:pb-0'}>
      <label className="mb-1.5 block text-[13px] text-ink">
        {label}
        {hint && <span className="ml-2 text-[11px] text-ink-3">{hint}</span>}
      </label>
      {children}
    </div>
  )
}

function Money({ value, onChange }: { value: number; onChange: (cents: number) => void }) {
  return (
    <input
      type="number"
      min={0}
      step="0.01"
      className={`${inputClass} figure`}
      value={toUnits(value)}
      onChange={(e) => onChange(toCents(e.target.value))}
    />
  )
}

function Pct({
  value,
  onChange,
  step = 0.1,
}: {
  value: number
  onChange: (rate: number) => void
  step?: number
}) {
  return (
    <input
      type="number"
      min={0}
      max={100}
      step={step}
      className={`${inputClass} figure`}
      value={toPct(value)}
      onChange={(e) => onChange(fromPct(e.target.value))}
    />
  )
}

function Big({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd
        className={`figure mt-2 text-[22px] leading-none font-medium ${
          tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'
        }`}
      >
        {value}
      </dd>
    </div>
  )
}

function Strip({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={`text-[13px] ${strong ? 'text-ink' : 'text-ink-2'}`}>{label}</dt>
      <dd className={`figure text-[13px] ${strong ? 'font-medium text-ink' : 'text-ink'}`}>
        {value}
      </dd>
    </div>
  )
}
