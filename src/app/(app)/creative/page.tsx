import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { spentTodayCents, dailyCapCents } from '@/core/usage/budget'
import { isLiveMode } from '@/modules/creative/providers'
import { registry } from '@/modules'
import { Badge, Card, Empty, money } from '@/ui/primitives'
import { GenerateForm } from './generate-form'

/**
 * Estudio Creativo. Izquierda: el encargo. Derecha: lo que ya salió.
 *
 * Las generaciones en curso se muestran con su estado real (en cola, corriendo,
 * fallida) en vez de un spinner mentiroso: si el proveedor está tardando cuatro
 * minutos, el usuario debe poder verlo y no quedarse adivinando.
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
    <div className="px-6 py-5">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-base font-semibold text-ink">Estudio Creativo</h1>
          <p className="mt-0.5 text-xs text-ink-faint">
            De la foto del proveedor a los tres formatos de Meta, en una pasada.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isLiveMode() && <Badge tone="warn">Modo simulado</Badge>}
          {seesCosts && (
            <Badge tone={cap > 0 && spent >= cap ? 'bad' : 'neutral'}>
              Hoy: {money(spent, 'USD')} {cap > 0 ? `/ ${money(cap, 'USD')}` : '(sin tope)'}
            </Badge>
          )}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <Card title="Nuevo encargo" hint="Se encola y se procesa en segundo plano">
          {!canGenerate ? (
            <p className="text-xs text-ink-faint">
              Tu rol puede ver la biblioteca pero no generar creativos.
            </p>
          ) : products.length === 0 ? (
            <Empty title="No hay productos todavía">
              Conecta Dropi en Configuración para importar tu catálogo, o crea un producto manual.
            </Empty>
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
        </Card>

        <div className="space-y-3">
          {generations.length === 0 ? (
            <Empty title="Aún no has generado nada">
              El primer encargo aparecerá aquí con sus tres formatos listos para descargar.
            </Empty>
          ) : (
            generations.map((generation) => {
              const params = generation.params as { warnings?: string[]; style?: string }
              return (
                <Card
                  key={generation.id}
                  title={generation.product?.name ?? 'Producto eliminado'}
                  hint={`${generation.kind === 'VIDEO' ? 'Video' : 'Imágenes'} · ${generation.provider} · ${generation.createdAt.toLocaleString('es-MX')}`}
                  actions={
                    <div className="flex items-center gap-2">
                      {seesCosts && generation.costCents > 0 && (
                        <span className="numeric text-xs text-ink-faint">
                          {money(generation.costCents, 'USD')}
                        </span>
                      )}
                      <StatusBadge status={generation.status} />
                    </div>
                  }
                >
                  {generation.status === 'FAILED' && (
                    <p className="rounded border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">
                      {generation.error ?? 'Falló sin detalle.'}
                    </p>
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
                            alt={`${generation.product?.name ?? 'Creativo'} en formato ${asset.format}`}
                            className="h-32 w-auto rounded border border-line object-cover transition-opacity group-hover:opacity-80"
                          />
                          <div className="mt-1 text-[10px] text-ink-faint">
                            {asset.format.replace(/_/g, ' ').toLowerCase()} · {asset.width}×
                            {asset.height}
                          </div>
                        </a>
                      ))}
                    </div>
                  )}

                  {params.warnings?.length ? (
                    <ul className="mt-3 space-y-1 text-[11px] text-warn">
                      {params.warnings.map((warning) => (
                        <li key={warning}>· {warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; tone: 'neutral' | 'good' | 'bad' | 'accent' }> = {
    QUEUED: { label: 'En cola', tone: 'neutral' },
    RUNNING: { label: 'Generando', tone: 'accent' },
    SUCCEEDED: { label: 'Listo', tone: 'good' },
    FAILED: { label: 'Falló', tone: 'bad' },
    CANCELLED: { label: 'Cancelado', tone: 'neutral' },
  }
  const entry = map[status] ?? { label: status, tone: 'neutral' as const }
  return <Badge tone={entry.tone}>{entry.label}</Badge>
}
