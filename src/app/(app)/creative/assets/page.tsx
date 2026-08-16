import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { registry } from '@/modules'
import { Badge, Card, Empty, Stat, money } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'

/**
 * Biblioteca de creativos.
 *
 * Se muestran sólo los derivados listos para subir a Meta —los tres formatos y
 * el video—, no la imagen maestra: la maestra es un artefacto intermedio y
 * mezclarla con lo publicable hace que la gente suba el archivo equivocado.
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
          model: true,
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
    <div className="px-6 py-5">
      <PageHeader
        title="Biblioteca"
        subtitle={`${assets.length} piezas listas para subir · la imagen maestra no se muestra`}
      />

      {assets.length === 0 ? (
        <Empty title="La biblioteca está vacía">
          Genera tu primer juego de creativos desde el{' '}
          <span className="text-ink-dim">Estudio Creativo</span>. Cada encargo produce los tres
          formatos de Meta a partir de una sola imagen maestra.
        </Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Piezas" value={assets.length} sub={`${videos} videos`} />
            <Stat
              label="Productos cubiertos"
              value={new Set(assets.map((a) => a.generation?.product?.name).filter(Boolean)).size}
            />
            <Stat
              label="Peso total"
              value={`${(assets.reduce((s, a) => s + a.bytes, 0) / 1_048_576).toFixed(1)} MB`}
            />
            {seesCosts && (
              <Stat label="Costo de generación" value={money(totalCostCents, 'USD')} />
            )}
          </div>

          <Card>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {assets.map((asset) => (
                <figure key={asset.id} className="group">
                  <a
                    href={storage.url(asset.storageKey)}
                    target="_blank"
                    rel="noreferrer noopener"
                    download
                    className="block overflow-hidden rounded border border-line"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={storage.url(asset.storageKey)}
                      alt={`${asset.generation?.product?.name ?? 'Creativo'} · ${asset.format}`}
                      className="aspect-[4/5] w-full bg-surface-2 object-cover transition-opacity group-hover:opacity-80"
                    />
                  </a>
                  <figcaption className="mt-1.5 space-y-1">
                    <div className="truncate text-[11px] text-ink">
                      {asset.generation?.product?.name ?? 'Sin producto'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge tone={asset.kind === 'VIDEO' ? 'accent' : 'neutral'}>
                        {asset.format.replace('VIDEO_', '').replace(/_/g, ':').toLowerCase()}
                      </Badge>
                      <span className="text-[10px] text-ink-faint">
                        {asset.width}×{asset.height}
                      </span>
                    </div>
                    {asset.generation?.brief?.angle && (
                      <p className="line-clamp-2 text-[10px] text-ink-faint">
                        {asset.generation.brief.angle}
                      </p>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
