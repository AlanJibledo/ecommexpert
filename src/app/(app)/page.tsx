import { requireSession } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import {
  Empty,
  Metric,
  MetricRow,
  Note,
  Section,
  count,
  money,
  percent,
  stagger,
} from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import { loadDashboard } from './dashboard-data'
import { ProfitChart } from './profit-chart'

/**
 * Tablero. Lee de `DailyPnl` (precalculado por job), nunca recalcula al render.
 *
 * Composición: una fila de cifras separadas por reglas verticales, la gráfica a
 * dos tercios y el desglose del periodo a uno. Sin tarjetas: el aire y las
 * reglas hacen la agrupación.
 */
export default async function DashboardPage() {
  const session = await requireSession()
  const seesMoney = can(registry, session.actor.role, 'intelligence.financials')

  const { points, totals, deliveryRate, realRoas, projectedRoas, breakEvenCents, hasData } =
    await loadDashboard(session.org.id)

  return (
    <>
      <PageHeader title="Tablero" subtitle={`Últimos 30 días · ${session.org.name}`} />

      {!hasData ? (
        <Empty title="Todavía no hay datos que mostrar">
          El tablero se llena solo en cuanto conectes Meta, Funnelish y Dropi en Configuración.
          Mientras tanto, el Estudio Creativo ya funciona en modo simulado.
        </Empty>
      ) : (
        <>
          <MetricRow>
            <Metric label="Órdenes" value={count(totals.orders)} index={0} />
            <Metric
              label="Efectividad de entrega"
              value={percent(deliveryRate)}
              note={`${totals.delivered} entregadas · ${totals.returned} devueltas`}
              tone={
                deliveryRate === null
                  ? 'neutral'
                  : deliveryRate >= 0.75
                    ? 'positive'
                    : deliveryRate >= 0.6
                      ? 'caution'
                      : 'negative'
              }
              index={1}
            />
            {seesMoney && (
              <>
                <Metric
                  label="Utilidad neta"
                  value={money(totals.profit)}
                  tone={totals.profit >= 0 ? 'positive' : 'negative'}
                  note={`Después de ${money(totals.adSpend)} en anuncios`}
                  index={2}
                />
                <Metric
                  label="ROAS real"
                  value={realRoas ? realRoas.toFixed(2) : '—'}
                  tone={
                    realRoas === null
                      ? 'neutral'
                      : realRoas >= 1.6
                        ? 'positive'
                        : realRoas >= 1
                          ? 'caution'
                          : 'negative'
                  }
                  note={
                    projectedRoas && realRoas
                      ? `Meta reporta ${projectedRoas.toFixed(2)} · infla ${(((projectedRoas - realRoas) / projectedRoas) * 100).toFixed(0)}%`
                      : undefined
                  }
                  index={3}
                />
              </>
            )}
          </MetricRow>

          {seesMoney ? (
            <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Section
                title="Ingreso confirmado vs. proyectado"
                note="Lo que cobró tu banco contra lo que Meta cree que vendiste. Si las dos líneas se abren, estás escalando sobre un número que no existe."
                index={4}
              >
                <ProfitChart data={points} />
              </Section>

              <Section title="Desglose del periodo" index={5}>
                <dl className="text-[13px]">
                  <Row label="Ingreso confirmado" value={money(totals.confirmed)} />
                  <Row label="Costo de mercancía" value={`− ${money(totals.cogs)}`} />
                  <Row label="Fletes" value={`− ${money(totals.shipping)}`} />
                  <Row label="Devoluciones" value={`− ${money(totals.returnCost)}`} />
                  <Row label="Anuncios" value={`− ${money(totals.adSpend)}`} />
                  <Row
                    label="Utilidad neta"
                    value={money(totals.profit)}
                    strong
                    tone={totals.profit >= 0 ? 'positive' : 'negative'}
                  />
                </dl>

                {breakEvenCents !== null && (
                  <div className="mt-7 border-t border-rule pt-4">
                    <div className="eyebrow">Punto de equilibrio por orden</div>
                    <div className="figure mt-2 text-[26px] leading-none font-medium text-ink">
                      {money(breakEvenCents)}
                    </div>
                    <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
                      Con tu efectividad actual, pagar más que esto por cada orden tomada es
                      perder dinero.
                    </p>
                  </div>
                )}
              </Section>
            </div>
          ) : (
            <div className="mt-6 max-w-lg">
              <Note>
                Tu rol no incluye acceso a cifras financieras. Ves el volumen y la efectividad de
                entrega, no el margen.
              </Note>
            </div>
          )}
        </>
      )}
    </>
  )
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string
  value: string
  strong?: boolean
  tone?: 'positive' | 'negative'
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 border-b py-2.5 ${
        strong ? 'border-transparent pt-4' : 'border-rule-soft'
      }`}
      style={stagger(0)}
    >
      <dt className={strong ? 'font-medium text-ink' : 'text-ink-2'}>{label}</dt>
      <dd
        className={`figure ${strong ? 'text-[15px] font-medium' : ''} ${
          tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink'
        }`}
      >
        {value}
      </dd>
    </div>
  )
}
