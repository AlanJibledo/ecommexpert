import Link from 'next/link'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { RECENCY_FACTOR_KEY, formatMetric, metricByKey } from '@/modules/research/domain/catalog'
import type { ScoreResult } from '@/modules/research/domain/scoring'
import { missingMetrics, verdictFor } from '@/modules/research/domain/verdict'
import { ensureResearchConfig } from '@/modules/research/module'
import { Empty, Metric, MetricRow, Note, Panel, Section, Tag, count } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { Icon } from '@/ui/icon'
import { SyncButton } from '../sync-button'
import { AddToRadarForm } from './add-form'
import { PulseFeed } from './pulse-feed'

/**
 * Radar de productos.
 *
 * La pregunta que contesta esta pantalla no es «¿cuál es el score?» sino **«¿qué
 * hago con este producto?»**. Por eso la primera columna después del nombre es un
 * veredicto en español —«Vale la pena probarlo», «Faltan datos»— y el número va
 * detrás, como respaldo.
 *
 * Y por eso la columna «Le falta» existe: un score bajo por ignorancia y un score
 * bajo por evidencia en contra piden cosas opuestas, y antes se veían igual.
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

export default async function ResearchPage() {
  const session = await requirePageAccess('research.view')
  await ensureResearchConfig(session.org.id)

  const [sources, candidates, signalsBySource] = await Promise.all([
    db.researchSourceConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: { label: 'asc' },
    }),
    db.researchProduct.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ score: 'desc' }, { lastSeenAt: 'desc' }],
      take: 200,
      include: { _count: { select: { signals: true } } },
    }),
    // Cuántos datos ha aportado cada fuente de verdad. Una fuente encendida que
    // nunca aportó nada es ruido en la pantalla, y sólo se sabe contando.
    db.researchSignal.groupBy({
      by: ['sourceKey'],
      where: { orgId: session.org.id },
      _count: { _all: true },
    }),
  ])

  const sourceLabels = Object.fromEntries(sources.map((s) => [s.key, s.label]))
  const activeSources = sources.filter((s) => s.enabled)
  const signalCount = Object.fromEntries(signalsBySource.map((r) => [r.sourceKey, r._count._all]))

  const withVerdict = candidates.map((candidate) => {
    const breakdown = candidate.scoreBreakdown as ScoreResult | null
    return { candidate, breakdown, verdict: verdictFor(breakdown) }
  })

  const tally = (key: string) => withVerdict.filter((c) => c.verdict.key === key).length

  const addPanel = (
    <Panel className="max-w-md" index={0}>
      <h3 className="eyebrow mb-1">Añadir productos al radar</h3>
      <p className="mb-4 text-[12px] leading-relaxed text-ink-3">
        No hace falta conectar ningún proveedor. Escribe los productos que quieres investigar y
        después carga en su ficha lo que veas en la Biblioteca de Anuncios, TikTok o donde mires.
      </p>
      <AddToRadarForm />
    </Panel>
  )

  return (
    <>
      <PageHeader
        title="Radar de productos"
        subtitle="Qué vale la pena probar, y en qué se basa esa opinión"
        actions={<SyncButton jobType="research.scan.catalog" label="Escanear mi catálogo" />}
      />

      {candidates.length === 0 ? (
        <>
          <Empty title="El radar está vacío">
            Empieza escribiendo los productos que traes en la cabeza. El radar no necesita ningún
            proveedor conectado para funcionar: los datos los puedes cargar tú.
          </Empty>
          <div className="mt-8">{addPanel}</div>
        </>
      ) : (
        <>
          <MetricRow>
            <Metric
              label="Vale la pena probar"
              value={count(tally('PROBAR'))}
              tone="positive"
              note="Evidencia suficiente y score alto"
              index={0}
            />
            <Metric
              label="Para vigilar"
              value={count(tally('VIGILAR'))}
              note="Tienen algo, pero no basta"
              index={1}
            />
            <Metric
              label="Faltan datos"
              value={count(tally('SIN_DATOS'))}
              tone="caution"
              note="No se puede opinar todavía"
              index={2}
            />
            <Metric
              label="En prueba"
              value={count(candidates.filter((c) => c.status === 'TESTING').length)}
              note={`${candidates.filter((c) => c.status === 'WINNER').length} ganadores`}
              index={3}
            />
          </MetricRow>

          <div className="mt-10">
            <Section
              title="Cómo se arma el score"
              actions={
                <Link
                  href="/research/fuentes"
                  className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                >
                  Ajustar fuentes y pesos
                </Link>
              }
              index={4}
            >
              {/* Explicar el modelo en una línea antes de mostrar números. Sin
                  esto, «fuente», «señal» y «factor» son tres palabras que suenan
                  a lo mismo. */}
              <p className="mb-5 max-w-2xl text-[13px] leading-relaxed text-ink-2">
                Una <strong className="font-medium text-ink">fuente</strong> te da un{' '}
                <strong className="font-medium text-ink">dato</strong> (por ejemplo: «lleva 24 días
                anunciándose»), y cada dato mueve el{' '}
                <strong className="font-medium text-ink">score</strong> según lo que pese. Si un dato
                falta, no penaliza: el score se calcula sobre lo que sí sabes y la columna «Le falta»
                te dice qué cargar para que valga más.
              </p>

              {activeSources.length === 0 ? (
                <Note tone="caution">
                  No hay ninguna fuente activa: el radar no puede puntuar nada. Enciende al menos
                  una en «De dónde salen los datos».
                </Note>
              ) : (
                <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  {activeSources.map((source) => (
                    <li key={source.id}>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[13px] font-medium text-ink">{source.label}</span>
                        <span className="figure text-[11px] text-ink-3">
                          {signalCount[source.key]
                            ? `${count(signalCount[source.key])} datos`
                            : 'sin datos aún'}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] leading-snug text-ink-3">
                        {source.description}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <div className="mt-10">
            <Section title="Candidatos" index={5}>
              <Table label="Productos del radar con el veredicto, el score y lo que les falta">
                <THead>
                  <Th width="44px">{''}</Th>
                  <Th>Producto</Th>
                  <Th>Qué hacer</Th>
                  <Th align="right">Score</Th>
                  <Th>Por qué</Th>
                  <Th>Le falta</Th>
                  <Th align="center">Estado</Th>
                </THead>
                <TBody>
                  {withVerdict.map(({ candidate, breakdown, verdict }, i) => {
                    // La novedad queda fuera: siempre tiene valor porque se
                    // calcula, así que ganaba esta columna en todo producto sin
                    // datos y respondía «por qué» con «porque es nuevo aquí».
                    const best = (breakdown?.components ?? [])
                      .filter(
                        (c) =>
                          c.key !== RECENCY_FACTOR_KEY && c.raw !== null && c.contribution > 0,
                      )
                      .sort((a, b) => b.contribution - a.contribution)[0]
                    const faltan = missingMetrics(breakdown)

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
                            <div className="grid size-8 place-items-center rounded-xs bg-sunken">
                              <Icon name="Package" className="size-4 text-ink-3" />
                            </div>
                          )}
                        </Td>
                        <Td tone="strong">
                          <Link
                            href={`/research/${candidate.id}`}
                            className="block max-w-[30ch] truncate font-medium underline decoration-transparent underline-offset-4 transition-colors hover:decoration-rule"
                          >
                            {candidate.name}
                          </Link>
                          <span className="text-[11px] text-ink-3">
                            {candidate.category ?? 'Sin categoría'} · {candidate._count.signals}{' '}
                            {candidate._count.signals === 1 ? 'dato' : 'datos'}
                          </span>
                        </Td>
                        <Td>
                          <Tag tone={verdict.tone}>{verdict.label}</Tag>
                        </Td>
                        <Td align="right">
                          <div className="flex items-center justify-end gap-2.5">
                            <span
                              className={`figure font-medium ${
                                verdict.key === 'PROBAR'
                                  ? 'text-positive'
                                  : verdict.key === 'VIGILAR'
                                    ? 'text-caution'
                                    : 'text-ink-3'
                              }`}
                            >
                              {candidate.score}
                            </span>
                            <Bar
                              value={candidate.score}
                              max={100}
                              tone={verdict.key === 'PROBAR' ? 'positive' : 'accent'}
                              index={i}
                            />
                          </div>
                        </Td>
                        <Td tone="dim">
                          {best ? (
                            <span className="text-[12px]">
                              <span className="text-ink-2">
                                {metricByKey(best.key)?.short ?? best.label}:
                              </span>{' '}
                              <span className="figure text-ink">
                                {formatMetric(best.key, best.raw ?? 0)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[12px] text-ink-3">Sin datos todavía</span>
                          )}
                        </Td>
                        <Td tone="dim">
                          {/* Sin desglose no se sabe qué falta, y decir «nada»
                              sería mentir justo en la fila que ya avisa de que
                              faltan datos. */}
                          {!breakdown ? (
                            <Link
                              href={`/research/${candidate.id}#cargar`}
                              className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                            >
                              Todo: aún no tiene datos
                            </Link>
                          ) : faltan.length === 0 ? (
                            <span className="text-[12px] text-positive">Nada, está completo</span>
                          ) : (
                            <Link
                              href={`/research/${candidate.id}#cargar`}
                              className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                            >
                              {faltan[0].label}
                              <span className="figure text-ink-3">
                                {' '}
                                ({faltan[0].share.toFixed(0)}%)
                              </span>
                              {faltan.length > 1 && (
                                <span className="text-ink-3"> +{faltan.length - 1}</span>
                              )}
                            </Link>
                          )}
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

          <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_28rem]">
            <PulseFeed sourceLabels={sourceLabels} />
            {addPanel}
          </div>
        </>
      )}
    </>
  )
}
