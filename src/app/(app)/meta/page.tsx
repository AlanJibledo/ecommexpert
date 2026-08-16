import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Empty, Metric, MetricRow, Section, Tag, count, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { loadCampaigns } from './data'

/**
 * Campañas de Meta.
 *
 * Lo que esta pantalla hace y el Ads Manager no: poner lado a lado el ROAS que
 * Meta reporta y el que resulta de las entregas reales. La cifra «infla» es la
 * razón de ser del módulo, así que va arriba y en grande.
 */
export default async function MetaPage() {
  const session = await requirePageAccess('meta.view')
  const seesSpend = can(registry, session.actor.role, 'meta.spend')

  const { campaigns, totals, lastSyncedAt } = await loadCampaigns(session.org.id)

  return (
    <>
      <PageHeader
        title="Campañas"
        subtitle={
          lastSyncedAt
            ? `Últimos 30 días · sincronizado ${lastSyncedAt.toLocaleString('es-MX')}`
            : 'Últimos 30 días'
        }
        actions={<SyncButton jobType="meta.sync.insights" label="Sincronizar Meta" />}
      />

      {campaigns.length === 0 ? (
        <Empty title="Todavía no hay métricas de Meta">
          Carga el token con permiso <code className="font-mono">ads_read</code> en Configuración
          y sincroniza. Los insights se guardan por día, así que después puedes reconstruir
          cualquier rango sin volver a pedirle nada a Meta.
        </Empty>
      ) : (
        <>
          {seesSpend && (
            <MetricRow>
              <Metric label="Gasto" value={money(totals.spendCents)} note="Últimos 30 días" index={0} />
              <Metric
                label="ROAS que reporta Meta"
                value={totals.reportedRoas ? totals.reportedRoas.toFixed(2) : '—'}
                note={`${count(totals.purchases)} compras según el píxel`}
                index={1}
              />
              <Metric
                label="ROAS real"
                value={totals.realRoas ? totals.realRoas.toFixed(2) : '—'}
                tone={
                  totals.realRoas === null
                    ? 'neutral'
                    : totals.realRoas >= 1.6
                      ? 'positive'
                      : totals.realRoas >= 1
                        ? 'caution'
                        : 'negative'
                }
                note="Sobre dinero efectivamente cobrado"
                index={2}
              />
              <Metric
                label="Diferencia"
                value={percent(totals.inflation)}
                tone={
                  totals.inflation === null ? 'neutral' : totals.inflation > 0.25 ? 'negative' : 'caution'
                }
                note="Cuánto infla el reporte de Meta"
                index={3}
              />
            </MetricRow>
          )}

          <div className="mt-8">
            <Section
              title="Campañas"
              note="«Compras Meta» son las del píxel al llenar el checkout. «Entregadas» son las que de verdad llegaron y se cobraron."
              index={4}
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
                  {campaigns.map((campaign, i) => (
                    <Tr key={campaign.id} muted={campaign.status !== 'ACTIVE'} index={i}>
                      <Td tone="strong">
                        <span className="block max-w-[32ch] truncate font-medium">
                          {campaign.name}
                        </span>
                        <span className="figure text-[11px] text-ink-3">{campaign.externalId}</span>
                      </Td>
                      <Td align="center">
                        <Tag tone={campaign.status === 'ACTIVE' ? 'positive' : 'neutral'}>
                          {campaign.status === 'ACTIVE' ? 'Activa' : (campaign.status ?? 'Sin estado')}
                        </Tag>
                      </Td>
                      {seesSpend && (
                        <Td align="right" figure>
                          {money(campaign.spendCents)}
                        </Td>
                      )}
                      <Td align="right" figure tone="dim">
                        {percent(campaign.ctr, 2)}
                      </Td>
                      <Td align="right" figure tone="dim">
                        {campaign.purchases}
                      </Td>
                      <Td align="right" figure tone="strong">
                        {campaign.deliveredCount}
                      </Td>
                      {seesSpend && (
                        <Td align="right" figure>
                          {campaign.realCpaCents ? money(campaign.realCpaCents) : '—'}
                        </Td>
                      )}
                      {seesSpend && (
                        <Td align="right" figure tone="dim">
                          {campaign.reportedRoas ? campaign.reportedRoas.toFixed(2) : '—'}
                        </Td>
                      )}
                      {seesSpend && (
                        <Td
                          align="right"
                          figure
                          tone={
                            campaign.realRoas === null
                              ? 'dim'
                              : campaign.realRoas >= 1.6
                                ? 'positive'
                                : campaign.realRoas >= 1
                                  ? 'caution'
                                  : 'negative'
                          }
                        >
                          {campaign.realRoas ? campaign.realRoas.toFixed(2) : '—'}
                        </Td>
                      )}
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Section>
          </div>
        </>
      )}
    </>
  )
}
