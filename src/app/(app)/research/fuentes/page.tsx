import Link from 'next/link'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { metricByKey } from '@/modules/research/domain/catalog'
import { ensureResearchConfig } from '@/modules/research/module'
import { Note, Panel, Section, Tag, count } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import {
  AddFactorForm,
  AddSourceForm,
  FactorControls,
  KindTag,
  RemoveSourceButton,
  SourceToggle,
  TrustSlider,
} from './controls'

/**
 * De dónde salen los datos.
 *
 * Antes se llamaba «Fuentes y factores» y esa era buena parte del problema:
 * mezclaba dos decisiones distintas bajo dos palabras que suenan igual. Ahora la
 * pantalla dice primero cómo encaja todo —fuente da dato, dato mueve score— y
 * luego separa la decisión de negocio («¿le creo a esto?») de la de modelo
 * («¿cuánto pesa?»).
 *
 * Que las limitaciones estén escritas aquí y no escondidas en la documentación
 * es deliberado: el usuario decide encender una fuente frágil sabiendo que es
 * frágil, no descubriéndolo cuando deje de funcionar.
 */
export default async function FuentesPage() {
  const session = await requirePageAccess('research.manage')
  await ensureResearchConfig(session.org.id)

  const [sources, factors, signalsBySource] = await Promise.all([
    db.researchSourceConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ enabled: 'desc' }, { builtIn: 'desc' }, { label: 'asc' }],
    }),
    db.researchFactorConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ weight: 'desc' }, { label: 'asc' }],
    }),
    db.researchSignal.groupBy({
      by: ['sourceKey'],
      where: { orgId: session.org.id },
      _count: { _all: true },
    }),
  ])

  const signalCount = Object.fromEntries(signalsBySource.map((r) => [r.sourceKey, r._count._all]))
  const enabledFactors = factors.filter((f) => f.enabled)
  const totalWeight = enabledFactors.reduce((sum, f) => sum + f.weight, 0)
  const activeSources = sources.filter((s) => s.enabled).length

  return (
    <>
      <PageHeader
        title="De dónde salen los datos"
        subtitle={`${activeSources} de ${sources.length} fuentes encendidas · ${enabledFactors.length} cosas que cuentan para el score`}
      />

      <div className="mb-12 max-w-3xl space-y-3">
        <p className="text-[14px] leading-relaxed text-ink-2">
          Una <strong className="font-medium text-ink">fuente</strong> es de dónde sacas la
          información. Cada fuente te da <strong className="font-medium text-ink">datos</strong>{' '}
          —«lleva 24 días anunciándose», «lo venden 8 tiendas»— y cada dato mueve el{' '}
          <strong className="font-medium text-ink">score</strong> según lo que decidas que pese.
        </p>
        <Note>
          Un producto sin ningún dato vale <strong className="font-medium">0</strong>, nunca 100. Si
          le faltan datos, el score se calcula sólo con lo que sí sabes y el radar te avisa de que
          la opinión es floja. Los datos se cargan desde la ficha de cada producto en el{' '}
          <Link href="/research" className="underline decoration-rule underline-offset-4">
            radar
          </Link>
          .
        </Note>
      </div>

      <div className="space-y-14">
        <Section
          title="Fuentes"
          note="Apaga las que no uses: sus datos dejan de contar y el score se reparte entre las demás."
          index={0}
        >
          <ul className="divide-y divide-rule-soft">
            {sources.map((source) => (
              <li key={source.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 max-w-2xl">
                    <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] font-medium text-ink">
                      {source.label}
                      <KindTag kind={source.kind} />
                      {!source.builtIn && <Tag tone="accent">Tuya</Tag>}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                      {source.description}
                    </p>
                    <p className="mt-1.5 text-[12px] text-ink-3">
                      {signalCount[source.key]
                        ? `Te ha dado ${count(signalCount[source.key])} datos hasta ahora.`
                        : 'Todavía no te ha dado ningún dato.'}
                    </p>
                    {source.caveat && (
                      <div className="mt-2.5">
                        <Note tone="caution">{source.caveat}</Note>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-6">
                    <div>
                      <div className="eyebrow mb-1.5">Cuánto le crees</div>
                      <TrustSlider sourceKey={source.key} trust={source.trust} />
                    </div>
                    <SourceToggle sourceKey={source.key} enabled={source.enabled} />
                    {!source.builtIn && <RemoveSourceButton sourceKey={source.key} />}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-8 max-w-md">
            <Panel index={1}>
              <h3 className="eyebrow mb-4">Añadir una fuente propia</h3>
              <AddSourceForm />
            </Panel>
          </div>
        </Section>

        <Section
          title="Qué cuenta para el score"
          note="Cada dato mueve el score según lo que pese. Ajusta la barra y el reparto se recalcula solo."
          index={2}
        >
          <ul className="divide-y divide-rule-soft">
            {factors.map((factor) => {
              const metric = metricByKey(factor.key)
              const feeder = sources.find((s) => s.key === factor.sourceKey)
              return (
                <li key={factor.id} className="flex flex-wrap items-start justify-between gap-4 py-5">
                  <div className="min-w-0 max-w-2xl">
                    <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] font-medium text-ink">
                      {metric?.short ?? factor.label}
                      {!factor.builtIn && <Tag tone="accent">Tuyo</Tag>}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                      {factor.description}
                    </p>
                    {metric?.howTo && (
                      <p className="mt-1.5 text-[12px] leading-snug text-ink-3">
                        <span className="text-ink-2">Dónde se saca:</span> {metric.howTo}
                      </p>
                    )}
                    {feeder && feeder.enabled === false && (
                      <p className="mt-1.5 text-[12px] text-caution">
                        «{feeder.label}» está apagada, así que este factor nunca recibirá dato.
                      </p>
                    )}
                  </div>

                  <FactorControls
                    factorKey={factor.key}
                    weight={factor.weight}
                    enabled={factor.enabled}
                    builtIn={factor.builtIn}
                    otherWeight={totalWeight - (factor.enabled ? factor.weight : 0)}
                  />
                </li>
              )
            })}
          </ul>

          <div className="mt-8 max-w-md">
            <Panel index={3}>
              <h3 className="eyebrow mb-1">Añadir algo que cuente</h3>
              <p className="mb-4 text-[12px] leading-relaxed text-ink-3">
                Lo tendrás que cargar tú desde la ficha de cada producto: el sistema no puede leer
                solo algo que acabas de inventar.
              </p>
              <AddFactorForm sources={sources.map((s) => ({ key: s.key, label: s.label }))} />
            </Panel>
          </div>
        </Section>
      </div>
    </>
  )
}
