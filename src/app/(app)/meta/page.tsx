import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { Empty, Metric, MetricRow, Note, Section, Tag, count, money, percent } from '@/ui/primitives'
import { PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { ColumnPicker } from './column-picker'
import { META_COLUMNS, cellValue, loadColumnPreference } from './columns'
import { loadCampaigns } from './data'

/**
 * Campañas de Meta.
 *
 * Lo que esta pantalla hace y el Ads Manager no: poner lado a lado el ROAS que
 * Meta reporta y el que resulta de las entregas reales.
 *
 * Dos decisiones de claridad, porque la tabla es densa por naturaleza:
 *   · Arriba, en prosa, se explica la diferencia entre los dos números. Nadie
 *     debería tener que deducirla de los encabezados.
 *   · Cada columna trae su explicación en el selector, que es donde el usuario
 *     va cuando no entiende una.
 */
export default async function MetaPage() {
  const session = await requirePageAccess('meta.view')
  const seesSpend = can(registry, session.actor.role, 'meta.spend')

  const [{ campaigns, totals, lastSyncedAt }, chosen] = await Promise.all([
    loadCampaigns(session.org.id),
    loadColumnPreference(session.user.id, session.org.id),
  ])

  // Las columnas financieras se caen para quien no tiene el permiso, aunque las
  // tenga elegidas: la preferencia no puede saltarse el RBAC.
  const available = META_COLUMNS.filter((c) => !c.financial || seesSpend)
  const visible = available.filter((c) => c.fixed || chosen.includes(c.key))

  const fmt = { money, percent }

  return (
    <>
      <PageHeader
        title="Campañas"
        subtitle={
          lastSyncedAt
            ? `Últimos 30 días · sincronizado ${lastSyncedAt.toLocaleString('es-MX')}`
            : 'Últimos 30 días'
        }
        actions={
          <>
            <ColumnPicker columns={available} selected={visible.map((c) => c.key)} />
            <SyncButton jobType="meta.sync.insights" label="Sincronizar Meta" />
          </>
        }
      />

      {campaigns.length === 0 ? (
        /* Dos vacíos distintos que antes decían lo mismo. Culpar al token
           cuando el token es válido y la sincronización ya corrió manda a
           revisar Configuración durante media hora para nada. `lastSyncedAt`
           es justo lo que los separa. */
        lastSyncedAt ? (
          <Empty title="La sincronización corrió, pero no trajo campañas">
            La última fue el {lastSyncedAt.toLocaleString('es-MX')}. Tu token funciona: si no
            aparece nada, es que esa cuenta publicitaria no tiene campañas con actividad en los
            últimos 30 días, o que el token ve una cuenta distinta a la que estás mirando en el
            Administrador de Anuncios.
          </Empty>
        ) : (
          <Empty title="Todavía no has sincronizado Meta">
            Carga el token con permiso <code className="font-mono">ads_read</code> en Configuración
            y pulsa «Sincronizar Meta». Los insights se guardan por día, así que después puedes
            reconstruir cualquier rango sin volver a pedirle nada a Meta.
          </Empty>
        )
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
                  totals.inflation === null
                    ? 'neutral'
                    : totals.inflation > 0.25
                      ? 'negative'
                      : 'caution'
                }
                note="Cuánto infla el reporte de Meta"
                index={3}
              />
            </MetricRow>
          )}

          <div className="mt-6 max-w-3xl">
            <Note>
              <strong className="font-medium">Cómo leer esta tabla.</strong> Meta cuenta una
              «compra» cuando alguien llena el checkout. En contra entrega, entre el 30% y el 40%
              de esas compras nunca llegan a cobrarse porque el paquete se devuelve. Por eso aquí
              verás dos versiones de cada número: la que reporta Meta y la que sale de tus entregas
              reales. La columna <strong className="font-medium">Infla</strong> es la distancia
              entre las dos — y es la que te dice si tu problema está en los anuncios o en la
              logística.
            </Note>
          </div>

          <div className="mt-8">
            <Section title="Campañas" index={4}>
              <Table label="Campañas de Meta con su rendimiento reportado y el resultado real de entregas">
                <THead>
                  {visible.map((column) => (
                    <Th key={column.key} align={column.align}>
                      {column.label}
                    </Th>
                  ))}
                </THead>
                <TBody>
                  {campaigns.map((row, i) => (
                    <Tr key={row.id} muted={row.status !== 'ACTIVE'} index={i}>
                      {visible.map((column) => {
                        if (column.key === 'name') {
                          return (
                            <Td key={column.key} tone="strong">
                              <span className="block max-w-[32ch] truncate font-medium">
                                {row.name}
                              </span>
                              <span className="figure text-[11px] text-ink-3">
                                {row.externalId}
                              </span>
                            </Td>
                          )
                        }

                        if (column.key === 'status') {
                          return (
                            <Td key={column.key} align="center">
                              <Tag tone={row.status === 'ACTIVE' ? 'positive' : 'neutral'}>
                                {row.status === 'ACTIVE' ? 'Activa' : (row.status ?? 'Sin estado')}
                              </Tag>
                            </Td>
                          )
                        }

                        // El ROAS real y la brecha se colorean; el resto es dato
                        // neutro. Colorear todo sería no destacar nada.
                        const tone =
                          column.key === 'roasReal'
                            ? row.realRoas === null
                              ? 'dim'
                              : row.realRoas >= 1.6
                                ? 'positive'
                                : row.realRoas >= 1
                                  ? 'caution'
                                  : 'negative'
                            : column.key === 'gap'
                              ? 'caution'
                              : column.key === 'delivered' || column.key === 'revenue'
                                ? 'strong'
                                : 'dim'

                        return (
                          <Td key={column.key} align={column.align} figure tone={tone}>
                            {cellValue(column.key, row, fmt)}
                          </Td>
                        )
                      })}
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
