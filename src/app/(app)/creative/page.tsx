import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { dailyCapCents, spentTodayCents } from '@/core/usage/budget'
import { isLiveMode } from '@/modules/creative/providers'
import { registry } from '@/modules'
import { Empty, Note, Panel, Section, Tag, money, stagger } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import { GenerateForm } from './generate-form'

/**
 * Estudio Creativo. Izquierda: el encargo. Derecha: lo que ya salió.
 *
 * El formulario sí va en un `Panel` —es un contenedor de verdad, con bordes que
 * delimitan una tarea—. Los resultados no: son una lista, y encajonar cada
 * generación haría que la página se leyera como un muro de tarjetas.
 *
 * Las generaciones en curso muestran su estado real (en cola, generando,
 * fallida) en vez de un spinner mentiroso: si el proveedor está tardando cuatro
 * minutos, el usuario debe poder verlo.
 */
export default async function CreativePage() {
  const session = await requirePageAccess('creative.view')
  const seesCosts = can(registry, session.actor.role, 'creative.costs')
  const canGenerate = can(registry, session.actor.role, 'creative.generate')

  const [products, generations, spent, cap] = await Promise.all([
    db.product.findMany({
      where: { orgId: session.org.id, active: true },
      orderBy: { name: 'asc' },
      take: 300,
      select: { id: true, name: true, imageUrls: true },
    }),
    db.generation.findMany({
      where: { orgId: session.org.id },
      orderBy: { createdAt: 'desc' },
      take: 12,
      include: {
        product: { select: { name: true } },
        assets: { orderBy: { format: 'asc' } },
      },
    }),
    spentTodayCents(session.org.id),
    dailyCapCents(session.org.id),
  ])

  const storage = getStorage()

  return (
    <>
      <PageHeader
        title="Estudio Creativo"
        subtitle="De la foto del proveedor a los tres formatos de Meta, en una pasada"
        actions={
          <div className="flex items-center gap-4">
            {!isLiveMode() && <Tag tone="caution">Modo simulado</Tag>}
            {seesCosts && (
              <span className="figure text-[12px] text-ink-3">
                Hoy {money(spent, 'USD')}
                {cap > 0 ? ` / ${money(cap, 'USD')}` : ' · sin tope'}
              </span>
            )}
          </div>
        }
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
        <div>
          <Panel index={0}>
            <h2 className="eyebrow mb-4">Nuevo encargo</h2>
            {!canGenerate ? (
              <p className="text-[13px] text-ink-3">
                Tu rol puede ver la biblioteca pero no generar creativos.
              </p>
            ) : products.length === 0 ? (
              <p className="text-[13px] text-ink-3">
                No hay productos todavía. Conecta Dropi para importar tu catálogo.
              </p>
            ) : (
              <GenerateForm
                mockMode={!isLiveMode()}
                products={products.map((p) => ({
                  id: p.id,
                  name: p.name,
                  hasImage: p.imageUrls.length > 0,
                }))}
              />
            )}
          </Panel>
        </div>

        <Section title="Generaciones recientes" index={1}>
          {generations.length === 0 ? (
            <Empty title="Aún no has generado nada">
              El primer encargo aparecerá aquí con sus tres formatos listos para descargar.
            </Empty>
          ) : (
            <ul className="divide-y divide-rule-soft">
              {generations.map((generation, i) => {
                const params = generation.params as { warnings?: string[] }
                return (
                  <li
                    key={generation.id}
                    className="animate-rise py-5 first:pt-0"
                    style={stagger(Math.min(i, 8))}
                  >
                    <div className="mb-3 flex items-baseline justify-between gap-4">
                      <div className="min-w-0">
                        <h3 className="truncate text-[14px] font-medium text-ink">
                          {generation.product?.name ?? 'Producto eliminado'}
                        </h3>
                        <p className="mt-0.5 text-[12px] text-ink-3">
                          {generation.kind === 'VIDEO' ? 'Video' : 'Imágenes'} ·{' '}
                          {generation.provider} · {generation.createdAt.toLocaleString('es-MX')}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-4">
                        {seesCosts && generation.costCents > 0 && (
                          <span className="figure text-[12px] text-ink-3">
                            {money(generation.costCents, 'USD')}
                          </span>
                        )}
                        <StatusTag status={generation.status} />
                      </div>
                    </div>

                    {generation.status === 'FAILED' && (
                      <Note tone="negative">{generation.error ?? 'Falló sin detalle.'}</Note>
                    )}

                    {generation.assets.length > 0 && (
                      <div className="flex flex-wrap gap-3">
                        {generation.assets.map((asset) => (
                          <a
                            key={asset.id}
                            href={storage.url(asset.storageKey)}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="group block"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={storage.url(asset.storageKey)}
                              alt={`${generation.product?.name ?? 'Creativo'} · ${asset.format}`}
                              className="h-28 w-auto rounded-xs object-cover ring-1 ring-rule transition-[opacity,transform] duration-[220ms] ease-[var(--ease-out-soft)] group-hover:-translate-y-0.5 group-hover:opacity-90"
                            />
                            <div className="eyebrow mt-1.5">
                              {asset.format.replace(/_/g, ' ').toLowerCase()}
                            </div>
                          </a>
                        ))}
                      </div>
                    )}

                    {params.warnings?.length ? (
                      <div className="mt-3 space-y-1.5">
                        {params.warnings.map((warning) => (
                          <Note key={warning} tone="caution">
                            {warning}
                          </Note>
                        ))}
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      </div>
    </>
  )
}

function StatusTag({ status }: { status: string }) {
  const map: Record<
    string,
    { label: string; tone: 'neutral' | 'positive' | 'negative' | 'accent' }
  > = {
    QUEUED: { label: 'En cola', tone: 'neutral' },
    RUNNING: { label: 'Generando', tone: 'accent' },
    SUCCEEDED: { label: 'Listo', tone: 'positive' },
    FAILED: { label: 'Falló', tone: 'negative' },
    CANCELLED: { label: 'Cancelado', tone: 'neutral' },
  }
  const entry = map[status] ?? { label: status, tone: 'neutral' as const }
  return <Tag tone={entry.tone}>{entry.label}</Tag>
}
