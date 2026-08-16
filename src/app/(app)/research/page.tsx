import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import type { ScoreResult } from '@/modules/research/domain/scoring'
import { Empty, Metric, MetricRow, Section, Tag, count } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'

/**
 * Radar de productos.
 *
 * El score nunca se muestra solo: siempre con su confianza y con el desglose de
 * qué señal aportó cuánto. Un número de 0 a 100 sin explicación es un oráculo, y
 * nadie debería apostar presupuesto publicitario a un oráculo.
 */

const STATUS_LABEL = {
  WATCHING: 'En observación',
  TESTING: 'En prueba',
  WINNER: 'Ganador',
  DISCARDED: 'Descartado',
} as const

const STATUS_TONE = {
  WATCHING: 'neutral',
  TESTING: 'accent',
  WINNER: 'positive',
  DISCARDED: 'neutral',
} as const

const CONFIDENCE_TONE = { alta: 'positive', media: 'caution', baja: 'negative' } as const

export default async function ResearchPage() {
  const session = await requirePageAccess('research.view')

  const candidates = await db.researchProduct.findMany({
    where: { orgId: session.org.id },
    orderBy: [{ score: 'desc' }, { lastSeenAt: 'desc' }],
    take: 200,
    include: { _count: { select: { signals: true } } },
  })

  const conAltaConfianza = candidates.filter(
    (c) => (c.scoreBreakdown as ScoreResult | null)?.confidence === 'alta',
  ).length

  return (
    <>
      <PageHeader
        title="Radar de productos"
        subtitle={`${candidates.length} candidatos · score explicable, no un oráculo`}
        actions={<SyncButton jobType="research.scan.dropi" label="Escanear catálogo" />}
      />

      {candidates.length === 0 ? (
        <Empty title="El radar está vacío">
          Sincroniza el catálogo de Dropi para que entren los productos con su rotación real, o
          carga candidatos a mano. La API oficial de la Biblioteca de Anuncios de Meta sólo expone
          anuncios políticos, así que las señales de espionaje publicitario se cargan a mano.
        </Empty>
      ) : (
        <>
          <MetricRow>
            <Metric label="Candidatos" value={count(candidates.length)} index={0} />
            <Metric
              label="Score ≥ 70"
              value={count(candidates.filter((c) => c.score >= 70).length)}
              tone="positive"
              note="Vale la pena probarlos"
              index={1}
            />
            <Metric
              label="Confianza alta"
              value={count(conAltaConfianza)}
              note={`${candidates.length - conAltaConfianza} con pocas señales`}
              index={2}
            />
            <Metric
              label="En prueba"
              value={count(candidates.filter((c) => c.status === 'TESTING').length)}
              note={`${candidates.filter((c) => c.status === 'WINNER').length} ganadores`}
              index={3}
            />
          </MetricRow>

          <div className="mt-8">
            <Section
              note="Un candidato sin señales de evidencia vale 0, no 100: la novedad en el radar aporta como mucho tres puntos."
              index={4}
            >
              <Table>
                <THead>
                  <Th width="44px">{''}</Th>
                  <Th>Producto</Th>
                  <Th align="right">Score</Th>
                  <Th align="center">Confianza</Th>
                  <Th>Qué lo empuja</Th>
                  <Th align="right">Señales</Th>
                  <Th align="center">Estado</Th>
                </THead>
                <TBody>
                  {candidates.map((candidate, i) => {
                    const breakdown = candidate.scoreBreakdown as ScoreResult | null
                    const top = (breakdown?.components ?? [])
                      .filter((c) => c.raw !== null && c.contribution > 0)
                      .sort((a, b) => b.contribution - a.contribution)
                      .slice(0, 2)

                    return (
                      <Tr key={candidate.id} muted={candidate.status === 'DISCARDED'} index={i}>
                        <Td>
                          {candidate.imageUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={candidate.imageUrl}
                              alt=""
                              className="size-8 rounded-xs object-cover ring-1 ring-rule"
                            />
                          ) : (
                            <div className="size-8 rounded-xs bg-sunken" />
                          )}
                        </Td>
                        <Td tone="strong">
                          <span className="block max-w-[34ch] truncate font-medium">
                            {candidate.name}
                          </span>
                          <span className="text-[11px] text-ink-3">
                            {candidate.category ?? 'Sin categoría'}
                          </span>
                        </Td>
                        <Td align="right">
                          <div className="flex items-center justify-end gap-2.5">
                            <span
                              className={`figure font-medium ${
                                candidate.score >= 70
                                  ? 'text-positive'
                                  : candidate.score >= 45
                                    ? 'text-caution'
                                    : 'text-ink-3'
                              }`}
                            >
                              {candidate.score}
                            </span>
                            <Bar
                              value={candidate.score}
                              max={100}
                              tone={candidate.score >= 70 ? 'positive' : 'accent'}
                              index={i}
                            />
                          </div>
                        </Td>
                        <Td align="center">
                          <Tag tone={CONFIDENCE_TONE[breakdown?.confidence ?? 'baja']}>
                            {breakdown?.confidence ?? 'baja'}
                          </Tag>
                        </Td>
                        <Td tone="dim">
                          {top.length === 0 ? (
                            <span className="text-ink-3">Sin evidencia todavía</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {top.map((component) => (
                                <li key={component.key} className="text-[12px]">
                                  <span className="text-ink-2">{component.label}:</span>{' '}
                                  <span className="figure">{component.raw}</span>
                                  <span className="text-ink-3">
                                    {' '}
                                    +{component.contribution.toFixed(0)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Td>
                        <Td align="right" figure tone="dim">
                          {candidate._count.signals}
                        </Td>
                        <Td align="center">
                          <Tag tone={STATUS_TONE[candidate.status]}>
                            {STATUS_LABEL[candidate.status]}
                          </Tag>
                        </Td>
                      </Tr>
                    )
                  })}
                </TBody>
              </Table>
            </Section>
          </div>
        </>
      )}
    </>
  )
}
