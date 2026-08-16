import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Badge, Card, Empty, Stat, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { loadCampaigns } from './data'

/**
 * Campañas de Meta.
 *
 * Lo que esta pantalla hace y el Ads Manager no: poner lado a lado el ROAS que
 * Meta reporta y el que resulta de las entregas reales. La columna «infla» es la
 * razón de ser del módulo.
 */
export default async function MetaPage() {
  const session = await requirePageAccess('meta.view')
  const seesSpend = can(registry, session.actor.role, 'meta.spend')

  const { campaigns, totals, lastSyncedAt } = await loadCampaigns(session.org.id)

  return (
    <div className="px-6 py-5">
      <PageHeader
        title="Campañas"
        subtitle={
          lastSyncedAt
            ? `Últimos 30 días · última sincronización ${lastSyncedAt.toLocaleString('es-MX')}`
            : 'Últimos 30 días'
        }
        actions={<SyncButton jobType="meta.sync.insights" label="Sincronizar Meta" />}
      />

      {campaigns.length === 0 ? (
        <Empty title="Todavía no hay métricas de Meta">
          Carga el token con permiso <code className="font-mono">ads_read</code> en{' '}
          <span className="text-ink-dim">Configuración → Conexiones</span> y sincroniza. Los
          insights se guardan por día, así que después puedes reconstruir cualquier rango sin
          volver a pedirle nada a Meta.
        </Empty>
      ) : (
        <>
          {seesSpend && (
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Gasto" value={money(totals.spendCents)} sub="Últimos 30 días" />
              <Stat
                label="ROAS que reporta Meta"
                value={totals.reportedRoas ? totals.reportedRoas.toFixed(2) : '—'}
                sub={`${totals.purchases} compras según el píxel`}
              />
              <Stat
                label="ROAS real"
                value={totals.realRoas ? totals.realRoas.toFixed(2) : '—'}
                tone={
                  totals.realRoas === null
                    ? 'neutral'
                    : totals.realRoas >= 1.6
                      ? 'good'
                      : totals.realRoas >= 1
                        ? 'warn'
                        : 'bad'
                }
                sub="Sobre dinero efectivamente cobrado"
              />
              <Stat
                label="Diferencia"
                value={percent(totals.inflation)}
                tone={totals.inflation === null ? 'neutral' : totals.inflation > 0.25 ? 'bad' : 'warn'}
                sub="Cuánto infla el reporte de Meta"
              />
            </div>
          )}

          <Card
            title="Campañas"
            hint="«Compras Meta» son las del píxel al llenar el checkout. «Entregadas» son las que de verdad llegaron y se cobraron."
          >
            <Table>
              <THead>
                <Th>Campaña</Th>
                <Th align="center">Estado</Th>
                {seesSpend && <Th align="right">Gasto</Th>}
                <Th align="right">CTR</Th>
                <Th align="right">Compras Meta</Th>
                <Th align="right">Entregadas</Th>
                {seesSpend && <Th align="right">CPA real</Th>}
                {seesSpend && <Th align="right">ROAS Meta</Th>}
                {seesSpend && <Th align="right">ROAS real</Th>}
              </THead>
              <TBody>
                {campaigns.map((campaign) => (
                  <Tr key={campaign.id} muted={campaign.status !== 'ACTIVE'}>
                    <Td className="text-ink">
                      <span className="block max-w-[30ch] truncate">{campaign.name}</span>
                      <span className="font-mono text-[10px] text-ink-faint">
                        {campaign.externalId}
                      </span>
                    </Td>
                    <Td align="center">
                      <Badge tone={campaign.status === 'ACTIVE' ? 'good' : 'neutral'}>
                        {campaign.status === 'ACTIVE' ? 'Activa' : (campaign.status ?? 'Sin estado')}
                      </Badge>
                    </Td>
                    {seesSpend && (
                      <Td align="right" numeric>
                        {money(campaign.spendCents)}
                      </Td>
                    )}
                    <Td align="right" numeric tone="dim">
                      {percent(campaign.ctr, 2)}
                    </Td>
                    <Td align="right" numeric tone="dim">
                      {campaign.purchases}
                    </Td>
                    <Td align="right" numeric>
                      {campaign.deliveredCount}
                    </Td>
                    {seesSpend && (
                      <Td align="right" numeric>
                        {campaign.realCpaCents ? money(campaign.realCpaCents) : '—'}
                      </Td>
                    )}
                    {seesSpend && (
                      <Td align="right" numeric tone="dim">
                        {campaign.reportedRoas ? campaign.reportedRoas.toFixed(2) : '—'}
                      </Td>
                    )}
                    {seesSpend && (
                      <Td
                        align="right"
                        numeric
                        tone={
                          campaign.realRoas === null
                            ? 'dim'
                            : campaign.realRoas >= 1.6
                              ? 'good'
                              : campaign.realRoas >= 1
                                ? 'warn'
                                : 'bad'
                        }
                      >
                        {campaign.realRoas ? campaign.realRoas.toFixed(2) : '—'}
                      </Td>
                    )}
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}
