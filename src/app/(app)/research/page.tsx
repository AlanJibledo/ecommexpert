import Link from 'next/link'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import type { ScoreResult } from '@/modules/research/domain/scoring'
import { ensureResearchConfig } from '@/modules/research/module'
import { Empty, Metric, MetricRow, Note, Section, Tag, count } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { SyncButton } from '../sync-button'
import { PulseFeed } from './pulse-feed'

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
  await ensureResearchConfig(session.org.id)

  const sources = await db.researchSourceConfig.findMany({
    where: { orgId: session.org.id },
    orderBy: { label: 'asc' },
  })
  const sourceLabels = Object.fromEntries(sources.map((s) => [s.key, s.label]))
  const activeSources = sources.filter((s) => s.enabled)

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

          {/* En qué se basa el radar. Va arriba y no escondido: un score sin
              sus fuentes a la vista es un oráculo. */}
          <div className="mt-10">
            <Section
              title="En qué se basa"
              note="Sólo cuentan las fuentes activas. Las apagadas no aportan señal y el score se reescala sobre el resto."
              actions={
                <Link
                  href="/research/fuentes"
                  className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                >
                  Configurar fuentes y factores
                </Link>
              }
              index={4}
            >
              {activeSources.length === 0 ? (
                <Note tone="caution">
                  No hay ninguna fuente activa: el radar no puede puntuar nada. Enciende al menos
                  una en Fuentes y factores.
                </Note>
              ) : (
                <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  {activeSources.map((source) => (
                    <li key={source.id}>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[13px] font-medium text-ink">{source.label}</span>
                        <span className="figure text-[11px] text-ink-3">
                          confianza {Math.round(source.trust * 100)}%
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-snug text-ink-3">
                        {source.description}
                      </p>
                      {source.caveat && (
                        <p className="mt-1 text-[11px] leading-snug text-caution">
                          {source.caveat}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <div className="mt-10">
            <PulseFeed sourceLabels={sourceLabels} />
          </div>

          <div className="mt-10">
            <Section
              title="Candidatos"
              note="Un candidato sin señales de evidencia vale 0, no 100: la novedad en el radar aporta como mucho tres puntos."
              actions={
                <Link
                  href="/research/fuentes"
                  className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                >
                  Fuentes y factores
                </Link>
              }
              index={5}
            >
              <Table label="Candidatos del radar con su score, confianza y señales">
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
