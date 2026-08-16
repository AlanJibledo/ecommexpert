import { requireSession } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Badge, Card, Empty, Stat, money, percent } from '@/ui/primitives'
import { loadDashboard } from './dashboard-data'
import { ProfitChart } from './profit-chart'

/**
 * Tablero. Lee de `DailyPnl` (precalculado por job), nunca recalcula al render.
 *
 * Las cifras financieras se ocultan por permiso, no por rol: un MEDIA_BUYER ve
 * órdenes y efectividad de entrega, pero no el margen.
 */
export default async function DashboardPage() {
  const session = await requireSession()
  const seesMoney = can(registry, session.actor.role, 'intelligence.financials')

  const { points, totals, deliveryRate, realRoas, projectedRoas, breakEvenCents, hasData } =
    await loadDashboard(session.org.id)

  return (
    <div className="px-6 py-5">
      <header className="mb-5">
        <h1 className="text-base font-semibold text-ink">Tablero</h1>
        <p className="mt-0.5 text-xs text-ink-faint">Últimos 30 días · {session.org.name}</p>
      </header>

      {!hasData ? (
        <Empty title="Todavía no hay datos que mostrar">
          El tablero se llena solo en cuanto conectes Meta, Funnelish y Dropi en{' '}
          <span className="text-ink-dim">Configuración → Conexiones</span>. Mientras tanto, el
          Estudio Creativo ya funciona en modo simulado.
        </Empty>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Órdenes" value={totals.orders.toLocaleString('es-MX')} />
            <Stat
              label="Efectividad de entrega"
              value={percent(deliveryRate)}
              sub={`${totals.delivered} entregadas · ${totals.returned} devueltas`}
              tone={
                deliveryRate === null
                  ? 'neutral'
                  : deliveryRate >= 0.75
                    ? 'good'
                    : deliveryRate >= 0.6
                      ? 'warn'
                      : 'bad'
              }
            />
            {seesMoney && (
              <>
                <Stat
                  label="Utilidad neta"
                  value={money(totals.profit)}
                  tone={totals.profit >= 0 ? 'good' : 'bad'}
                  sub={`Gasto en anuncios: ${money(totals.adSpend)}`}
                />
                <Stat
                  label="ROAS real"
                  value={realRoas ? realRoas.toFixed(2) : '—'}
                  tone={
                    realRoas === null ? 'neutral' : realRoas >= 1.6 ? 'good' : realRoas >= 1 ? 'warn' : 'bad'
                  }
                  sub={
                    projectedRoas && realRoas
                      ? `Meta reporta ${projectedRoas.toFixed(2)} · infla ${(((projectedRoas - realRoas) / projectedRoas) * 100).toFixed(0)}%`
                      : undefined
                  }
                />
              </>
            )}
          </div>

          {seesMoney ? (
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <Card
                title="Ingreso confirmado vs. proyectado"
                hint="Lo que cobró tu banco contra lo que Meta cree que vendiste"
                className="lg:col-span-2"
              >
                <ProfitChart data={points} />
              </Card>

              <Card title="Desglose del periodo">
                <dl className="space-y-2 text-sm">
                  <Row label="Ingreso confirmado" value={money(totals.confirmed)} />
                  <Row label="Costo de mercancía" value={`− ${money(totals.cogs)}`} />
                  <Row label="Fletes" value={`− ${money(totals.shipping)}`} />
                  <Row label="Devoluciones" value={`− ${money(totals.returnCost)}`} />
                  <Row label="Anuncios" value={`− ${money(totals.adSpend)}`} />
                  <div className="border-t border-line pt-2">
                    <Row
                      label="Utilidad neta"
                      value={money(totals.profit)}
                      strong
                      tone={totals.profit >= 0 ? 'good' : 'bad'}
                    />
                  </div>
                </dl>

                {breakEvenCents !== null && (
                  <div className="mt-4 rounded border border-line-soft bg-surface-2 px-3 py-2">
                    <div className="text-[11px] uppercase tracking-wide text-ink-faint">
                      Punto de equilibrio por orden
                    </div>
                    <div className="numeric mt-0.5 text-lg font-semibold text-ink">
                      {money(breakEvenCents)}
                    </div>
                    <p className="mt-1 text-[11px] text-ink-faint">
                      Con tu efectividad actual, pagar más que esto por cada orden tomada es perder
                      dinero.
                    </p>
                  </div>
                )}
              </Card>
            </div>
          ) : (
            <div className="mt-4">
              <Badge>Tu rol no incluye acceso a cifras financieras</Badge>
            </div>
          )}
        </>
      )}
    </div>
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
  tone?: 'good' | 'bad'
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? 'text-ink' : 'text-ink-dim'}>{label}</dt>
      <dd
        className={`numeric ${strong ? 'font-semibold' : ''} ${
          tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-ink'
        }`}
      >
        {value}
      </dd>
    </div>
  )
}
