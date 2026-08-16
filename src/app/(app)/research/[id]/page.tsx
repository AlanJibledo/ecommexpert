import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import {
  MANUAL_METRICS,
  formatMetric,
  metricByKey,
} from '@/modules/research/domain/catalog'
import type { ScoreResult } from '@/modules/research/domain/scoring'
import { verdictFor } from '@/modules/research/domain/verdict'
import { loadFactors } from '@/modules/research/module'
import { Note, Panel, Section, Tag, count } from '@/ui/primitives'
import { Bar, PageHeader, TBody, Table, Td, THead, Th, Tr } from '@/ui/table'
import { Icon } from '@/ui/icon'
import { ObservationForm, RemoveButton, StatusPicker } from './controls'

/**
 * Ficha de un candidato.
 *
 * Aquí se contesta «¿de dónde salió este número?» sin que nadie tenga que
 * creerse nada: cada factor aparece con su peso, el dato que tiene, cuánto sumó
 * y —si le falta— el botón para cargarlo.
 *
 * Es también el único sitio donde se cargan datos a mano, que es lo que hace que
 * el radar funcione sin conectar ningún proveedor.
 */
export default async function CandidatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ metrica?: string }>
}) {
  const session = await requirePageAccess('research.view')
  const { id } = await params
  const { metrica } = await searchParams

  const candidate = await db.researchProduct.findFirst({
    where: { id, orgId: session.org.id },
    include: {
      signals: { orderBy: { capturedAt: 'desc' }, take: 40 },
    },
  })
  if (!candidate) notFound()

  const [sources, factors] = await Promise.all([
    db.researchSourceConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ enabled: 'desc' }, { label: 'asc' }],
      select: { key: true, label: true, enabled: true },
    }),
    loadFactors(session.org.id),
  ])

  const sourceLabels = Object.fromEntries(sources.map((s) => [s.key, s.label]))
  const breakdown = candidate.scoreBreakdown as ScoreResult | null
  const verdict = verdictFor(breakdown)
  const canManage = can(registry, session.actor.role, 'research.manage')

  // Qué fuente alimenta normalmente cada métrica, para preseleccionarla.
  const defaultSourceByMetric = Object.fromEntries(
    factors.filter((f) => f.sourceKey).map((f) => [f.key, f.sourceKey as string]),
  )

  const components = breakdown?.components ?? []
  const totalWeight = components.reduce((sum, c) => sum + c.weight, 0)

  return (
    <>
      <div className="mb-4">
        <Link
          href="/research"
          className="inline-flex items-center gap-1.5 text-[12px] text-ink-2 transition-colors hover:text-ink"
        >
          <Icon name="ArrowLeft" className="size-3.5" />
          Radar de productos
        </Link>
      </div>

      <PageHeader
        title={candidate.name}
        subtitle={`${candidate.category ?? 'Sin categoría'} · en el radar desde ${candidate.firstSeenAt.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}`}
      />

      {/* El veredicto arriba y en palabras. El número lo respalda, no al revés. */}
      <div className="mb-10 flex flex-wrap items-center gap-x-8 gap-y-4 border-b border-rule pb-6">
        <div>
          <div className="eyebrow">Qué hacer</div>
          <div className="mt-2">
            <Tag tone={verdict.tone}>
              <span className="text-[15px]">{verdict.label}</span>
            </Tag>
          </div>
          <p className="mt-2 max-w-md text-[12px] leading-relaxed text-ink-3">{verdict.detail}</p>
        </div>

        <div className="border-l border-rule pl-8">
          <div className="eyebrow">Score</div>
          <div className="figure mt-2 text-[26px] leading-none font-medium text-ink">
            {candidate.score}
            <span className="text-[14px] text-ink-3">/100</span>
          </div>
          <div className="mt-2 text-[12px] text-ink-3">
            {count(candidate.signals.length)} {candidate.signals.length === 1 ? 'dato' : 'datos'}{' '}
            cargados
          </div>
        </div>

        {canManage && (
          <div className="border-l border-rule pl-8">
            <div className="eyebrow mb-2">Estado</div>
            <StatusPicker productId={candidate.id} status={candidate.status} />
          </div>
        )}
      </div>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-12">
          <Section
            title="De dónde sale el score"
            note="Cada fila es un factor. Los que no tienen dato no restan: el score se reparte entre los que sí lo tienen."
            index={0}
          >
            <Table label="Desglose del score por factor">
              <THead>
                <Th>Factor</Th>
                <Th align="right">Peso</Th>
                <Th align="right">Tu dato</Th>
                <Th align="right">Suma</Th>
                <Th>Fuente</Th>
              </THead>
              <TBody>
                {components.map((component, i) => {
                  const metric = metricByKey(component.key)
                  const share = totalWeight > 0 ? (component.weight / totalWeight) * 100 : 0
                  const hasData = component.raw !== null

                  return (
                    <Tr key={component.key} muted={!hasData} index={i}>
                      <Td tone="strong">
                        <span className="font-medium">{metric?.short ?? component.label}</span>
                        {component.note && (
                          <span className="block text-[11px] leading-snug text-ink-3">
                            {component.note}
                          </span>
                        )}
                      </Td>
                      <Td align="right" figure tone="dim">
                        {share.toFixed(0)}%
                      </Td>
                      <Td align="right" figure>
                        {hasData ? (
                          formatMetric(component.key, component.raw as number)
                        ) : canManage && metric?.manual ? (
                          <Link
                            href={`?metrica=${component.key}#cargar`}
                            className="text-[12px] text-accent underline decoration-accent/40 underline-offset-4"
                          >
                            cargar
                          </Link>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </Td>
                      <Td align="right">
                        {hasData ? (
                          <div className="flex items-center justify-end gap-2.5">
                            <span className="figure text-ink-2">
                              +{component.contribution.toFixed(0)}
                            </span>
                            <Bar value={component.contribution} max={35} tone="accent" index={i} />
                          </div>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </Td>
                      <Td tone="dim">
                        {/* «Novedad en el radar» no está en el catálogo de
                            métricas porque no se observa: se calcula. Sin este
                            orden decía «la cargas tú» de un número que nadie
                            puede cargar. */}
                        <span className="text-[12px]">
                          {metric?.manual
                            ? (sourceLabels[defaultSourceByMetric[component.key]] ?? 'La cargas tú')
                            : 'Automática'}
                        </span>
                      </Td>
                    </Tr>
                  )
                })}
              </TBody>
            </Table>

            {breakdown && breakdown.contributingSources.length === 0 && (
              <div className="mt-4">
                <Note tone="caution">
                  Este producto no tiene ni un dato, así que su score es 0. No significa que sea
                  malo: significa que todavía no sabemos nada de él.
                </Note>
              </div>
            )}
          </Section>

          <Section
            title="Datos cargados"
            note="Lo más reciente de cada métrica es lo que cuenta para el score; el historial queda para ver cómo se movió."
            index={1}
          >
            {candidate.signals.length === 0 ? (
              <p className="py-8 text-[13px] text-ink-3">
                Todavía no hay ningún dato. Carga el primero en el panel de la derecha.
              </p>
            ) : (
              <ul className="divide-y divide-rule-soft">
                {candidate.signals.map((signal) => (
                  <li key={signal.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
                    <span className="figure shrink-0 text-[11px] text-ink-3">
                      {signal.capturedAt.toLocaleDateString('es-MX', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                    <span className="text-[13px] text-ink-2">
                      {metricByKey(signal.metric)?.short ?? signal.metric}
                    </span>
                    <span className="figure text-[13px] font-medium text-ink">
                      {formatMetric(signal.metric, signal.value)}
                    </span>
                    <span className="text-[11px] text-ink-3">
                      {sourceLabels[signal.sourceKey] ?? signal.sourceKey}
                    </span>
                    {signal.note && (
                      <span className="w-full text-[11px] leading-snug text-ink-3">
                        {signal.note}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        {canManage && (
          <div className="space-y-6">
            <Panel className="scroll-mt-8" index={2}>
              <h2 id="cargar" className="eyebrow mb-1 scroll-mt-8">
                Cargar un dato
              </h2>
              <p className="mb-5 text-[12px] leading-relaxed text-ink-3">
                Miras el número donde sea —Meta, TikTok, un spy tool, tu proveedor— y lo escribes
                aquí. El score se recalcula al guardar.
              </p>
              <ObservationForm
                productId={candidate.id}
                metrics={MANUAL_METRICS}
                sources={sources}
                defaultSourceByMetric={defaultSourceByMetric}
                initialMetric={metrica}
              />
            </Panel>

            <div className="flex justify-end">
              <RemoveButton productId={candidate.id} name={candidate.name} />
            </div>
          </div>
        )}
      </div>
    </>
  )
}
