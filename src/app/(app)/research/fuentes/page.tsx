import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { ensureResearchConfig } from '@/modules/research/module'
import { Note, Panel, Section, Tag } from '@/ui/primitives'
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
 * Fuentes y factores del radar.
 *
 * Es la respuesta completa a «¿en qué se basa esta predicción?». Cada fuente
 * dice qué observa, de qué tipo es y —cuando la tiene— cuál es su limitación
 * real. Cada factor dice qué mide y cuánto pesa, con el peso movible.
 *
 * Que las limitaciones estén escritas aquí y no escondidas en la documentación
 * es deliberado: el usuario decide encender una fuente frágil sabiendo que es
 * frágil, no descubriéndolo cuando deje de funcionar.
 */
export default async function FuentesPage() {
  const session = await requirePageAccess('research.manage')
  await ensureResearchConfig(session.org.id)

  const [sources, factors] = await Promise.all([
    db.researchSourceConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ builtIn: 'desc' }, { label: 'asc' }],
    }),
    db.researchFactorConfig.findMany({
      where: { orgId: session.org.id },
      orderBy: [{ weight: 'desc' }, { label: 'asc' }],
    }),
  ])

  const enabledFactors = factors.filter((f) => f.enabled)
  const totalWeight = enabledFactors.reduce((sum, f) => sum + f.weight, 0)
  const activeSources = sources.filter((s) => s.enabled).length

  return (
    <>
      <PageHeader
        title="Fuentes y factores"
        subtitle={`${activeSources} de ${sources.length} fuentes activas · ${enabledFactors.length} factores en el score`}
      />

      <div className="mb-10 max-w-3xl">
        <Note>
          El score de un producto es la suma ponderada de los factores activos que tienen dato,
          reescalada sobre el peso disponible. Un producto sin ninguna señal de evidencia vale{' '}
          <strong className="font-medium">0</strong>, nunca 100. La confianza que ves junto a cada
          score dice qué fracción del peso total tenía dato.
        </Note>
      </div>

      <div className="space-y-12">
        <Section
          title="Fuentes de señal"
          note="De dónde puede venir la información. Apaga las que no uses: sus factores dejan de contar y el score se reescala sobre el resto."
          index={0}
        >
          <ul className="divide-y divide-rule-soft">
            {sources.map((source) => (
              <li key={source.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 max-w-2xl">
                    <h3 className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
                      {source.label}
                      <KindTag kind={source.kind} />
                      {!source.builtIn && <Tag tone="accent">Tuya</Tag>}
                    </h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                      {source.description}
                    </p>
                    {source.caveat && (
                      <div className="mt-2">
                        <Note tone="caution">{source.caveat}</Note>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-6">
                    <div className="text-right">
                      <div className="eyebrow mb-1.5">Confianza</div>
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
          title="Factores del score"
          note={`Cuánto pesa cada señal. Los pesos se normalizan, así que no tienen que sumar 1 — ahora suman ${totalWeight.toFixed(2)}.`}
          index={2}
        >
          <ul className="divide-y divide-rule-soft">
            {factors.map((factor) => (
              <li key={factor.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                <div className="min-w-0 max-w-2xl">
                  <h3 className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
                    {factor.label}
                    {!factor.builtIn && <Tag tone="accent">Tuyo</Tag>}
                    {factor.enabled && totalWeight > 0 && (
                      <span className="figure text-[11px] font-normal text-ink-3">
                        {Math.round((factor.weight / totalWeight) * 100)}% del score
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                    {factor.description}
                  </p>
                  {factor.sourceKey && (
                    <p className="mt-1 text-[12px] text-ink-3">
                      Lo alimenta:{' '}
                      {sources.find((s) => s.key === factor.sourceKey)?.label ?? factor.sourceKey}
                      {sources.find((s) => s.key === factor.sourceKey)?.enabled === false && (
                        <span className="text-caution"> · fuente apagada, no aportará dato</span>
                      )}
                    </p>
                  )}
                </div>

                <FactorControls
                  factorKey={factor.key}
                  weight={factor.weight}
                  enabled={factor.enabled}
                  builtIn={factor.builtIn}
                />
              </li>
            ))}
          </ul>

          <div className="mt-8 max-w-md">
            <Panel index={3}>
              <h3 className="eyebrow mb-4">Añadir un factor propio</h3>
              <AddFactorForm sources={sources.map((s) => ({ key: s.key, label: s.label }))} />
            </Panel>
          </div>
        </Section>
      </div>
    </>
  )
}
