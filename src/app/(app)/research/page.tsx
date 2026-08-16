import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import type { ScoreResult } from '@/modules/research/domain/scoring'
import { Badge, Card, Empty, Stat } from '@/ui/primitives'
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
  WINNER: 'good',
  DISCARDED: 'neutral',
} as const

const CONFIDENCE_TONE = { alta: 'good', media: 'warn', baja: 'bad' } as const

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
    <div className="px-6 py-5">
      <PageHeader
        title="Radar de productos"
        subtitle={`${candidates.length} candidatos · score explicable, no un oráculo`}
        actions={<SyncButton jobType="research.scan.dropi" label="Escanear catálogo" />}
      />

      {candidates.length === 0 ? (
        <Empty title="El radar está vacío">
          Sincroniza el catálogo de Dropi para que entren los productos con su rotación real, o
          carga candidatos a mano. Ojo: la API oficial de la Biblioteca de Anuncios de Meta sólo
          expone anuncios políticos, así que las señales de espionaje publicitario se cargan
          manualmente o con un conector externo bajo tu responsabilidad.
        </Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Candidatos" value={candidates.length} />
            <Stat
              label="Score ≥ 70"
              value={candidates.filter((c) => c.score >= 70).length}
              tone="good"
              sub="Vale la pena probarlos"
            />
            <Stat
              label="Confianza alta"
              value={conAltaConfianza}
              sub={`${candidates.length - conAltaConfianza} con pocas señales`}
            />
            <Stat
              label="En prueba"
              value={candidates.filter((c) => c.status === 'TESTING').length}
              sub={`${candidates.filter((c) => c.status === 'WINNER').length} ganadores`}
            />
          </div>

          <Card hint="El score se reescala sobre las señales disponibles: pocos datos bajan la confianza, no el número.">
            <Table>
              <THead>
                <Th width="56px">Foto</Th>
                <Th>Producto</Th>
                <Th align="right">Score</Th>
                <Th align="center">Confianza</Th>
                <Th>Qué lo empuja</Th>
                <Th align="right">Señales</Th>
                <Th align="center">Estado</Th>
              </THead>
              <TBody>
                {candidates.map((candidate) => {
                  const breakdown = candidate.scoreBreakdown as ScoreResult | null
                  const top = (breakdown?.components ?? [])
                    .filter((c) => c.raw !== null && c.contribution > 0)
                    .sort((a, b) => b.contribution - a.contribution)
                    .slice(0, 2)

                  return (
                    <Tr key={candidate.id} muted={candidate.status === 'DISCARDED'}>
                      <Td>
                        {candidate.imageUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={candidate.imageUrl}
                            alt=""
                            className="size-9 rounded border border-line object-cover"
                          />
                        ) : (
                          <div className="grid size-9 place-items-center rounded border border-dashed border-line text-[9px] text-ink-faint">
                            sin
                          </div>
                        )}
                      </Td>
                      <Td className="text-ink">
                        <span className="block max-w-[32ch] truncate">{candidate.name}</span>
                        <span className="text-[10px] text-ink-faint">
                          {candidate.category ?? 'Sin categoría'}
                        </span>
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-2">
                          <span
                            className={`numeric font-semibold ${
                              candidate.score >= 70
                                ? 'text-good'
                                : candidate.score >= 45
                                  ? 'text-warn'
                                  : 'text-ink-dim'
                            }`}
                          >
                            {candidate.score}
                          </span>
                          <Bar
                            value={candidate.score}
                            max={100}
                            tone={candidate.score >= 70 ? 'good' : 'accent'}
                          />
                        </div>
                      </Td>
                      <Td align="center">
                        <Badge tone={CONFIDENCE_TONE[breakdown?.confidence ?? 'baja']}>
                          {breakdown?.confidence ?? 'baja'}
                        </Badge>
                      </Td>
                      <Td tone="dim">
                        {top.length === 0 ? (
                          '—'
                        ) : (
                          <ul className="space-y-0.5">
                            {top.map((component) => (
                              <li key={component.key} className="text-[11px]">
                                <span className="text-ink-dim">{component.label}:</span>{' '}
                                <span className="numeric">{component.raw}</span>
                                <span className="text-ink-faint">
                                  {' '}
                                  (+{component.contribution.toFixed(0)} pts)
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </Td>
                      <Td align="right" numeric tone="dim">
                        {candidate._count.signals}
                      </Td>
                      <Td align="center">
                        <Badge tone={STATUS_TONE[candidate.status]}>
                          {STATUS_LABEL[candidate.status]}
                        </Badge>
                      </Td>
                    </Tr>
                  )
                })}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}
