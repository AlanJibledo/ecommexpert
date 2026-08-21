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

  // Las tres que un dropshipper usa de verdad. El resto —externas sin API,
  // feeds de terceros— se pliega: estaban al mismo nivel visual que éstas y
  // convertían la pantalla en veinte perillas para contestar «¿esto vende?».
  const PRINCIPALES = ['manual', 'catalog_rotation', 'own_sales']
  const principales = PRINCIPALES.map((k) => sources.find((s) => s.key === k)).filter(
    (s): s is (typeof sources)[number] => Boolean(s),
  )
  const resto = sources.filter((s) => !PRINCIPALES.includes(s.key))
  const enabledFactors = factors.filter((f) => f.enabled)
  const totalWeight = enabledFactors.reduce((sum, f) => sum + f.weight, 0)
  const activeSources = sources.filter((s) => s.enabled).length

  return (
    <>
      <PageHeader
        title="De dónde salen los datos"
        subtitle={`${activeSources} de ${sources.length} fuentes encendidas · ${enabledFactors.length} cosas que cuentan para el score`}
      />

      <div className="mb-10 max-w-2xl">
        <p className="text-[14px] leading-relaxed text-ink-2">
          De aquí saca el radar sus datos. Enciende las que uses y olvídate: los pesos ya vienen
          puestos y moverlos no mejora la respuesta a «¿esto vende?».
        </p>
        <div className="mt-3">
          <Note>
            ¿Buscas una respuesta rápida sobre un producto concreto? Eso está en{' '}
            <Link href="/research/estudio" className="underline decoration-rule underline-offset-4">
              Estudiar un producto
            </Link>
            .
          </Note>
        </div>
      </div>

      <div className="space-y-14">
        <Section title="De dónde salen los datos" index={0}>
          <ul className="divide-y divide-rule-soft">
            {principales.map((source) => (
              <li key={source.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div className="min-w-0 max-w-2xl">
                  <h3 className="text-[14px] font-medium text-ink">{source.label}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                    {source.description}
                  </p>
                  <p className="mt-1.5 text-[12px] text-ink-3">
                    {signalCount[source.key]
                      ? `Te ha dado ${count(signalCount[source.key])} datos.`
                      : 'Todavía no te ha dado ningún dato.'}
                  </p>
                </div>
                <SourceToggle sourceKey={source.key} enabled={source.enabled} />
              </li>
            ))}
          </ul>

          {/* Todo lo que antes competía por atención al mismo nivel. Sigue
              disponible: sólo dejó de ser lo primero que ves. */}
          <details className="mt-8">
            <summary className="cursor-pointer text-[13px] text-ink-2 transition-colors hover:text-ink">
              Avanzado · otras fuentes, confianza y pesos del score
            </summary>

            <div className="mt-6 space-y-12">
              <div>
                <h3 className="eyebrow mb-3 border-b border-rule pb-2">Otras fuentes</h3>
                <ul className="divide-y divide-rule-soft">
                  {resto.map((source) => (
                    <li key={source.id} className="py-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 max-w-2xl">
                          <h4 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] font-medium text-ink">
                            {source.label}
                            <KindTag kind={source.kind} />
                            {!source.builtIn && <Tag tone="accent">Tuya</Tag>}
                          </h4>
                          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                            {source.description}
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
                <div className="mt-6 max-w-md">
                  <Panel>
                    <h4 className="eyebrow mb-4">Añadir una fuente propia</h4>
                    <AddSourceForm />
                  </Panel>
                </div>
              </div>

              <div>
                <h3 className="eyebrow mb-3 border-b border-rule pb-2">
                  Cuánto pesa cada dato en el score
                </h3>
                <ul className="divide-y divide-rule-soft">
                  {factors.map((factor) => {
                    const metric = metricByKey(factor.key)
                    const feeder = sources.find((s) => s.key === factor.sourceKey)
                    return (
                      <li
                        key={factor.id}
                        className="flex flex-wrap items-start justify-between gap-4 py-5"
                      >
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
                              «{feeder.label}» está apagada, así que este factor nunca recibirá
                              dato.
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
                      Lo tendrás que cargar tú desde la ficha de cada producto: el sistema no puede
                      leer solo algo que acabas de inventar.
                    </p>
                    <AddFactorForm sources={sources.map((s) => ({ key: s.key, label: s.label }))} />
                  </Panel>
                </div>
              </div>
            </div>
          </details>
        </Section>
      </div>
    </>
  )
}
