import Link from 'next/link'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { registry } from '@/modules'
import { Empty, Metric, MetricRow, Note, Section, count, money } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import { Gallery, type GalleryAsset } from './gallery'

/**
 * Biblioteca de creativos.
 *
 * Por defecto sólo los derivados listos para subir a Meta, nunca la maestra: es
 * un artefacto intermedio y mezclarla con lo publicable hace que la gente suba
 * el archivo equivocado. Con `?maestras=1` se ven todas, porque a veces la
 * maestra es justo la que quieres bajar.
 *
 * Rejilla sin tarjetas: la imagen es el contenido y no necesita marco.
 */
export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ maestras?: string }>
}) {
  const session = await requirePageAccess('creative.view')
  const seesCosts = can(registry, session.actor.role, 'creative.costs')
  const canDelete = can(registry, session.actor.role, 'creative.generate')
  const { maestras } = await searchParams
  const showMasters = maestras === '1'

  const assets = await db.asset.findMany({
    where: {
      orgId: session.org.id,
      ...(showMasters ? {} : { format: { not: 'MASTER' } }),
    },
    orderBy: { createdAt: 'desc' },
    take: 120,
    include: {
      generation: {
        select: {
          provider: true,
          model: true,
          costCents: true,
          product: { select: { name: true } },
          upload: { select: { filename: true } },
          brief: { select: { angle: true } },
        },
      },
    },
  })

  const storage = getStorage()
  // El costo se cuenta por generación, no por pieza: los tres recortes salen de
  // una sola llamada al modelo y sumarlo tres veces triplicaría la factura.
  const totalCostCents = [
    ...new Map(
      assets.filter((a) => a.generationId).map((a) => [a.generationId!, a.generation!.costCents]),
    ).values(),
  ].reduce((sum, cents) => sum + cents, 0)
  const videos = assets.filter((a) => a.kind === 'VIDEO').length
  const simulated = assets.filter((a) => a.generation?.model?.startsWith('mock')).length

  const gallery: GalleryAsset[] = assets.map((asset) => ({
    id: asset.id,
    url: storage.url(asset.storageKey),
    format: asset.format,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
    productName: asset.generation?.product?.name ?? asset.generation?.upload?.filename ?? null,
    angle: asset.generation?.brief?.angle ?? null,
    model: asset.generation?.model ?? null,
    kind: asset.kind,
    createdAt: asset.createdAt.toISOString(),
  }))

  return (
    <>
      <PageHeader
        title="Biblioteca"
        subtitle={
          showMasters
            ? `${assets.length} piezas, incluidas las maestras`
            : `${assets.length} piezas listas para subir · las maestras están ocultas`
        }
        actions={
          <Link
            href={showMasters ? '/creative/assets' : '/creative/assets?maestras=1'}
            className="text-[12px] text-ink-2 underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
          >
            {showMasters ? 'Ocultar maestras' : 'Ver también las maestras'}
          </Link>
        }
      />

      {assets.length === 0 ? (
        <Empty title="La biblioteca está vacía">
          Genera tu primer creativo desde el Estudio Creativo. Ahí eliges qué recortes quieres, y
          sólo se producen esos.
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

          {simulated > 0 && (
            <div className="mt-8 max-w-2xl">
              <Note tone="caution">
                {simulated} de estas piezas son simulaciones: no las produjo ningún modelo, son
                marcadores con el prompt escrito encima. Van marcadas una por una para que no se
                confundan con creativos reales.
              </Note>
            </div>
          )}

          <div className="mt-8">
            <Section index={4}>
              <Gallery assets={gallery} canDelete={canDelete} />
            </Section>
          </div>
        </>
      )}
    </>
  )
}
