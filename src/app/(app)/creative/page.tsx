import Link from 'next/link'
import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { getStorage } from '@/core/ports/local-storage'
import { dailyCapCents, spentTodayCents } from '@/core/usage/budget'
import { studioReadiness } from '@/modules/creative/readiness'
import { registry } from '@/modules'
import { Empty, Note, Section, Tag, money, stagger } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import { Studio } from './studio'

/**
 * Estudio Creativo.
 *
 * Ya no exige tener Dropi conectado: la foto se sube desde el equipo. El
 * catálogo sigue disponible como atajo cuando existe, pero dejó de ser un
 * requisito para usar el módulo.
 */
export default async function CreativePage() {
  const session = await requirePageAccess('creative.view')
  const seesCosts = can(registry, session.actor.role, 'creative.costs')
  const canGenerate = can(registry, session.actor.role, 'creative.generate')

  const storage = getStorage()

  const [uploads, products, generations, spent, cap, providerSetting, readiness] =
    await Promise.all([
      db.upload.findMany({
        where: { orgId: session.org.id },
        orderBy: { createdAt: 'desc' },
        take: 24,
      }),
      db.product.findMany({
        where: { orgId: session.org.id, active: true },
        orderBy: { name: 'asc' },
        take: 60,
        select: { id: true, name: true, imageUrls: true },
      }),
      db.generation.findMany({
        where: { orgId: session.org.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          product: { select: { name: true } },
          upload: { select: { filename: true } },
          assets: { orderBy: { format: 'asc' } },
        },
      }),
      spentTodayCents(session.org.id),
      dailyCapCents(session.org.id),
      db.orgSetting.findUnique({
        where: {
          orgId_key: {
            orgId: session.org.id,
            key: 'creative.defaultImageProvider',
          },
        },
      }),
      studioReadiness(session.org.id),
    ])

  const defaultProvider =
    typeof providerSetting?.value === 'string' ? providerSetting.value : 'openai'

  return (
    <>
      <PageHeader
        title="Estudio Creativo"
        subtitle="Sube tu foto, dile al modelo qué hacer con ella y saca tus formatos de Meta"
        actions={
          <div className="flex items-center gap-4">
            {!readiness.anyReady && <Tag tone="caution">Modo simulado</Tag>}
            {seesCosts && (
              <span className="figure text-[12px] text-ink-3">
                Hoy {money(spent, 'USD')}
                {cap > 0 ? ` / ${money(cap, 'USD')}` : ' · sin tope'}
              </span>
            )}
          </div>
        }
      />

      {/* Arriba y con los pasos exactos. Antes esto era una nota pequeña al
          final de un panel con scroll, y quien elegía «OpenAI» se llevaba un
          marcador simulado creyendo que el modelo lo había hecho mal. */}
      {canGenerate && !readiness.anyReady && (
        <div className="mb-10 border-l-2 border-l-caution py-1 pl-4">
          <h2 className="text-[14px] font-medium text-ink">
            Ningún modelo real está activo: todo lo que generes será una simulación
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-2">
            La simulación devuelve un marcador con el prompt escrito encima. No limpia el producto,
            no quita el fondo y no rediseña nada: no llama a ningún modelo. Para generar de verdad
            hacen falta las dos cosas:
          </p>
          <ol className="mt-3 max-w-2xl list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink-2 marker:text-ink-3">
            <li>
              Poner <code className="font-mono text-[12px] text-ink">AI_PROVIDER_MODE=live</code> en
              el archivo <code className="font-mono text-[12px] text-ink">.env</code> y reiniciar el
              servidor. Es la guarda que evita facturar por descuido.
            </li>
            <li>
              Cargar tu llave de OpenAI o de Google Gemini en{' '}
              <Link
                href="/configuracion"
                className="underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
              >
                Configuración → Conexiones
              </Link>
              .
            </li>
          </ol>
          {readiness.live && (
            <p className="mt-3 max-w-2xl text-[12px] text-ink-3">
              El modo real ya está encendido; sólo falta la llave.
            </p>
          )}
        </div>
      )}

      {!canGenerate ? (
        <Note>Tu rol puede ver la biblioteca pero no generar creativos.</Note>
      ) : (
        <Studio
          recentUploads={uploads.map((u) => ({
            id: u.id,
            filename: u.filename,
            width: u.width,
            height: u.height,
            bytes: u.bytes,
            url: storage.url(u.storageKey),
          }))}
          products={products.map((p) => ({
            id: p.id,
            name: p.name,
            imageUrl: p.imageUrls[0] ?? null,
          }))}
          providers={readiness.providers}
          defaultProvider={defaultProvider}
          spentTodayCents={spent}
          capCents={cap}
          seesCosts={seesCosts}
        />
      )}

      <div className="mt-14">
        <Section title="Generaciones recientes" index={0}>
          {generations.length === 0 ? (
            <Empty title="Aún no has generado nada">
              Sube una foto, escribe qué quieres que haga el modelo con ella y pulsa «Generar». Lo
              que salga aparece aquí y en la Biblioteca.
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
                          {generation.product?.name ?? generation.upload?.filename ?? 'Sin origen'}
                        </h3>
                        <p className="mt-0.5 text-[12px] text-ink-3">
                          {generation.presetKey ?? generation.kind} · {generation.provider} ·{' '}
                          {generation.createdAt.toLocaleString('es-MX')}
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
                              alt={`Creativo en formato ${asset.format}`}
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
