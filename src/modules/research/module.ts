import { z } from 'zod'
import { db } from '@/core/db'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import { normalizeName, scoreProduct, type SignalKey, type Signals } from './domain/scoring'

/**
 * Producto · Investigación de mercado.
 *
 * ── Lo que hay que saber antes de leer el código ────────────────────────────
 *
 * La API oficial de la Biblioteca de Anuncios de Meta (`ads_archive`) sólo
 * devuelve anuncios políticos y de temas sociales. Los anuncios comerciales
 * —los de dropshipping— se ven en la web de la Biblioteca pero NO se exponen
 * por API. Cualquier herramienta que prometa "espiar anuncios de Meta por API"
 * está raspando la web, con lo que eso implica: se rompe seguido y va contra
 * los términos de Meta.
 *
 * Por eso este módulo se construye al revés que un spy tool:
 *
 *   · El MOTOR DE SCORING es nuestro, funciona con las señales que haya y
 *     explica siempre cómo llegó al número. Es la parte que da valor.
 *   · Las señales legítimas y estables (rotación del catálogo de Dropi,
 *     entrada manual de candidatos) están implementadas y no dependen de nadie.
 *   · Los conectores de descubrimiento externo son ADAPTADORES OPCIONALES,
 *     marcados como experimentales, que cada organización habilita bajo su
 *     propia responsabilidad y con su propia suscripción.
 *
 * Un producto con pocas señales no sale con score bajo: sale con score de lo
 * que se sabe y confianza "baja". Mentir con precisión falsa sería peor.
 */

const VELOCITY_WINDOW_DAYS = 14

/**
 * Toma una foto del catálogo de Dropi y la convierte en señales.
 *
 * La rotación se calcula comparando el stock actual contra la observación más
 * vieja dentro de la ventana. Stock que baja rápido = producto que se vende.
 */
export async function scanDropiCatalogJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ observed: number; scored: number }> {
  const orgId = ctx.orgId ?? (payload as { orgId?: string })?.orgId
  if (!orgId) throw new Error('research.scan.dropi necesita orgId')

  const products = await db.product.findMany({
    where: { orgId, source: 'DROPI', active: true },
    select: { id: true, name: true, category: true, stock: true, imageUrls: true },
  })

  const since = new Date(Date.now() - VELOCITY_WINDOW_DAYS * 86_400_000)
  let observed = 0
  let scored = 0

  for (const product of products) {
    const normalized = normalizeName(product.name)

    const candidate = await db.researchProduct.upsert({
      where: { orgId_normalizedName: { orgId, normalizedName: normalized } },
      create: {
        orgId,
        name: product.name,
        normalizedName: normalized,
        category: product.category,
        imageUrl: product.imageUrls[0] ?? null,
      },
      update: { lastSeenAt: new Date(), imageUrl: product.imageUrls[0] ?? undefined },
    })

    if (product.stock !== null) {
      await db.researchSignal.create({
        data: {
          researchProductId: candidate.id,
          source: 'DROPI_CATALOG',
          metric: 'stock',
          value: product.stock,
        },
      })
      observed++

      const oldest = await db.researchSignal.findFirst({
        where: {
          researchProductId: candidate.id,
          source: 'DROPI_CATALOG',
          metric: 'stock',
          capturedAt: { gte: since },
        },
        orderBy: { capturedAt: 'asc' },
      })

      if (oldest && oldest.value > product.stock) {
        const elapsedDays = Math.max(
          1,
          (Date.now() - oldest.capturedAt.getTime()) / 86_400_000,
        )
        await db.researchSignal.create({
          data: {
            researchProductId: candidate.id,
            source: 'DROPI_CATALOG',
            metric: 'stock_velocity',
            value: (oldest.value - product.stock) / elapsedDays,
          },
        })
      }
    }

    await rescoreCandidate(candidate.id)
    scored++
  }

  return { observed, scored }
}

/** Recalcula el score de un candidato desde sus señales más recientes. */
export async function rescoreCandidate(researchProductId: string): Promise<number> {
  const candidate = await db.researchProduct.findUnique({
    where: { id: researchProductId },
    include: { signals: { orderBy: { capturedAt: 'desc' }, take: 200 } },
  })
  if (!candidate) return 0

  // De cada métrica se toma la observación más reciente.
  const latest = new Map<string, number>()
  for (const signal of candidate.signals) {
    if (!latest.has(signal.metric)) latest.set(signal.metric, signal.value)
  }

  const signals: Signals = {}
  for (const key of [
    'ad_age_days',
    'active_ads',
    'advertiser_count',
    'trend_index',
    'trend_slope',
    'stock_velocity',
  ] as SignalKey[]) {
    const value = latest.get(key)
    if (value !== undefined) signals[key] = value
  }
  signals.days_since_first_seen = Math.floor(
    (Date.now() - candidate.firstSeenAt.getTime()) / 86_400_000,
  )

  const result = scoreProduct(signals)
  await db.researchProduct.update({
    where: { id: candidate.id },
    data: { score: result.score, scoreBreakdown: result as never },
  })
  return result.score
}

export const researchModule: ModuleManifest = {
  id: 'research',
  label: 'Investigación de producto',
  description: 'Detecta qué productos están funcionando, con un score explicable.',
  department: 'PRODUCTO',
  dependsOn: ['dropi'],

  nav: [
    { path: 'research', label: 'Radar de productos', icon: 'Binoculars', order: 10, requires: 'research.view' },
  ],

  permissions: [
    {
      key: 'research.view',
      label: 'Ver el radar de productos',
      description: 'Candidatos, señales y scores.',
      defaultRoles: ['ADMIN', 'ANALYST', 'MEDIA_BUYER', 'VIEWER'],
    },
    {
      key: 'research.manage',
      label: 'Gestionar candidatos',
      description: 'Agregar candidatos, marcarlos como ganador o descartarlos.',
      defaultRoles: ['ADMIN', 'ANALYST'],
    },
  ],

  credentials: [
    {
      key: 'spy_tool',
      label: 'Spy tool externo (opcional)',
      description:
        '⚠️ Experimental. Ninguna de estas herramientas publica una API estable; la integración raspa su web con tu sesión, puede romperse sin aviso y suele ir contra sus términos de servicio. El radar funciona sin esto.',
      required: false,
      fields: [
        {
          name: 'provider',
          label: 'Herramienta',
          type: 'text',
          placeholder: 'minea | pipiads | dropispy',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
        {
          name: 'sessionToken',
          label: 'Token de sesión',
          type: 'secret',
          help: 'Tu propia suscripción. No compartas credenciales de terceros.',
          schema: z.string().optional().default('') as unknown as z.ZodType<string>,
        },
      ],
      verify: async (values) => {
        if (!values.provider || !values.sessionToken) {
          return { ok: false, detail: 'Faltan la herramienta o el token de sesión.' }
        }
        return {
          ok: false,
          detail:
            'Conector no habilitado: se activa por organización tras aceptar el riesgo de raspado. Mientras tanto, el radar sigue funcionando con Dropi y con los candidatos que cargues a mano.',
        }
      },
    },
  ],

  jobs: [
    {
      type: 'research.scan.dropi',
      label: 'Escanear catálogo y recalcular scores',
      schedule: '30 3 * * *', // diario de madrugada: la rotación se mide por días
      maxAttempts: 3,
      timeoutMs: 600_000,
      handler: scanDropiCatalogJob,
    },
  ],
}
