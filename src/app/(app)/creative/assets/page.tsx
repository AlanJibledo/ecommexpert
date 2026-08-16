import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { registry } from '@/modules'
import { Empty, Metric, MetricRow, Section, Tag, count, money, stagger } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'

/**
 * Biblioteca de creativos.
 *
 * Sólo los derivados listos para subir a Meta —los tres formatos y el video—,
 * nunca la imagen maestra: la maestra es un artefacto intermedio y mezclarla
 * con lo publicable hace que la gente suba el archivo equivocado.
 *
 * Rejilla sin tarjetas: la imagen es el contenido y no necesita marco.
 */
export default async function AssetsPage() {
  const session = await requirePageAccess('creative.view')
  const seesCosts = can(registry, session.actor.role, 'creative.costs')

  const assets = await db.asset.findMany({
    where: { orgId: session.org.id, format: { not: 'MASTER' } },
    orderBy: { createdAt: 'desc' },
    take: 120,
    include: {
      generation: {
        select: {
          provider: true,
          costCents: true,
          product: { select: { name: true } },
          brief: { select: { angle: true } },
        },
      },
    },
  })

  const storage = getStorage()
  const totalCostCents = assets.reduce((sum, a) => sum + (a.generation?.costCents ?? 0), 0)
  const videos = assets.filter((a) => a.kind === 'VIDEO').length

  return (
    <>
      <PageHeader
        title="Biblioteca"
        subtitle={`${assets.length} piezas listas para subir · la imagen maestra no se muestra`}
      />

      {assets.length === 0 ? (
        <Empty title="La biblioteca está vacía">
          Genera tu primer juego de creativos desde el Estudio Creativo. Cada encargo produce los
          tres formatos de Meta a partir de una sola imagen maestra.
        </Empty>
      ) : (
        <>
          <MetricRow>
            <Metric
              label="Piezas"
              value={count(assets.length)}
              note={`${videos} videos`}
              index={0}
            />
            <Metric
              label="Productos cubiertos"
              value={count(
                new Set(assets.map((a) => a.generation?.product?.name).filter(Boolean)).size,
              )}
              index={1}
            />
            <Metric
              label="Peso total"
              value={`${(assets.reduce((s, a) => s + a.bytes, 0) / 1_048_576).toFixed(1)} MB`}
              index={2}
            />
            {seesCosts && (
              <Metric
                label="Costo de generación"
                value={money(totalCostCents, 'USD')}
                index={3}
              />
            )}
          </MetricRow>

          <div className="mt-8">
            <Section index={4}>
              <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {assets.map((asset, i) => (
                  <figure
                    key={asset.id}
                    className="animate-rise group"
                    style={stagger(Math.min(i, 12))}
                  >
                    <a
                      href={storage.url(asset.storageKey)}
                      target="_blank"
                      rel="noreferrer noopener"
                      download
                      className="block overflow-hidden rounded-xs ring-1 ring-rule transition-[transform,box-shadow] duration-[220ms] ease-[var(--ease-out-soft)] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(20,20,20,0.10)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={storage.url(asset.storageKey)}
                        alt={`${asset.generation?.product?.name ?? 'Creativo'} · ${asset.format}`}
                        className="aspect-[4/5] w-full bg-sunken object-cover"
                      />
                    </a>
                    <figcaption className="mt-2">
                      <div className="truncate text-[12px] text-ink">
                        {asset.generation?.product?.name ?? 'Sin producto'}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <Tag tone={asset.kind === 'VIDEO' ? 'accent' : 'neutral'}>
                          {asset.format.replace('VIDEO_', '').replace(/_/g, ':').toLowerCase()}
                        </Tag>
                        <span className="figure text-[11px] text-ink-3">
                          {asset.width}×{asset.height}
                        </span>
                      </div>
                      {asset.generation?.brief?.angle && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-ink-3">
                          {asset.generation.brief.angle}
                        </p>
                      )}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Section>
          </div>
        </>
      )}
    </>
  )
}
