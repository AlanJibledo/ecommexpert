import { z } from 'zod'
import { db } from '@/core/db'
import type { JobContext, ModuleManifest } from '@/core/registry/types'
import { BUILT_IN_FACTORS, BUILT_IN_SOURCES, type FactorDefinition } from './domain/catalog'
import { normalizeName, scoreProduct, type Signals } from './domain/scoring'

/**
 * Producto · Investigación de mercado.
 *
 * ── Cómo está construido y por qué ──────────────────────────────────────────
 *
 * La API oficial de la Biblioteca de Anuncios de Meta (`ads_archive`) sólo
 * devuelve anuncios políticos y de temas sociales. Los comerciales —los de
 * dropshipping— se ven en la web pero NO se exponen por API. Cualquier
 * herramienta que prometa «espiar anuncios de Meta por API» está raspando.
 *
 * Por eso este módulo se construyó al revés que un spy tool:
 *
 *   · El MOTOR DE SCORING es nuestro, funciona con las señales que haya y
 *     explica siempre cómo llegó al número.
 *   · Las FUENTES son configurables: cada organización enciende las que quiere,
 *     les pone la confianza que merecen y añade las suyas. Cada una declara su
 *     limitación real en la interfaz.
 *   · Los FACTORES del score llevan peso ajustable: hay negocios donde la
 *     rotación del catálogo dice más que la antigüedad del anuncio.
 *
 * Un producto sin evidencia sale con 0 y confianza baja. Nunca con 100.
 */

const VELOCITY_WINDOW_DAYS = 14

// ─────────────────────────────────────────────────────────────────────────────
// Configuración por organización
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Copia el catálogo de fábrica a la organización la primera vez.
 *
 * Se hace con `createMany`+`skipDuplicates` para que sea idempotente: llamarlo
 * en cada visita a la pantalla no duplica ni pisa lo que el usuario ya ajustó.
 */
export async function ensureResearchConfig(orgId: string): Promise<void> {
  await db.researchSourceConfig.createMany({
    data: BUILT_IN_SOURCES.map((s) => ({
      orgId,
      key: s.key,
      label: s.label,
      description: s.description,
      kind: s.kind,
      enabled: s.enabled,
      trust: s.trust,
      caveat: s.caveat ?? null,
      builtIn: true,
    })),
    skipDuplicates: true,
  })

  await db.researchFactorConfig.createMany({
    data: BUILT_IN_FACTORS.map((f) => ({
      orgId,
      key: f.key,
      label: f.label,
      description: f.description,
      weight: f.weight,
      enabled: f.enabled,
      sourceKey: f.sourceKey ?? null,
      builtIn: true,
    })),
    skipDuplicates: true,
  })
}

/** Factores efectivos: la definición de fábrica con el peso que puso el cliente. */
export async function loadFactors(orgId: string): Promise<FactorDefinition[]> {
  const rows = await db.researchFactorConfig.findMany({ where: { orgId } })
  const byKey = new Map(rows.map((r) => [r.key, r]))

  const builtIn = BUILT_IN_FACTORS.map((f) => {
    const row = byKey.get(f.key)
    return row ? { ...f, weight: row.weight, enabled: row.enabled } : f
  })

  // Factores que creó el cliente: no tienen forma de normalización declarada en
  // código, así que se tratan como índice 0-100, que es lo más predecible.
  const custom = rows
    .filter((r) => !r.builtIn)
    .map<FactorDefinition>((r) => ({
      key: r.key,
      label: r.label,
      description: r.description,
      weight: r.weight,
      enabled: r.enabled,
      sourceKey: r.sourceKey ?? undefined,
      shape: 'index',
    }))

  return [...builtIn, ...custom]
}

export async function loadSourceTrust(orgId: string): Promise<Record<string, number>> {
  const rows = await db.researchSourceConfig.findMany({
    where: { orgId, enabled: true },
    select: { key: true, trust: true },
  })
  return Object.fromEntries(rows.map((r) => [r.key, r.trust]))
}

// ─────────────────────────────────────────────────────────────────────────────
// Scoring
// ─────────────────────────────────────────────────────────────────────────────

/** Recalcula el score de un candidato desde sus señales más recientes. */
export async function rescoreCandidate(
  researchProductId: string,
  cached?: { factors: FactorDefinition[]; sourceTrust: Record<string, number> },
): Promise<number> {
  const candidate = await db.researchProduct.findUnique({
    where: { id: researchProductId },
    include: { signals: { orderBy: { capturedAt: 'desc' }, take: 300 } },
  })
  if (!candidate) return 0

  const config = cached ?? {
    factors: await loadFactors(candidate.orgId),
    sourceTrust: await loadSourceTrust(candidate.orgId),
  }

  // De cada métrica se toma la observación más reciente, y se recuerda de qué
  // fuente vino para poder decir en qué se basó el score.
  const latest = new Map<string, { value: number; sourceKey: string }>()
  for (const signal of candidate.signals) {
    if (!latest.has(signal.metric)) {
      latest.set(signal.metric, { value: signal.value, sourceKey: signal.sourceKey })
    }
  }

  const signals: Signals = {}
  const signalSources: Record<string, string> = {}
  for (const [metric, observation] of latest) {
    signals[metric] = observation.value
    signalSources[metric] = observation.sourceKey
  }
  signals.days_since_first_seen = Math.floor(
    (Date.now() - candidate.firstSeenAt.getTime()) / 86_400_000,
  )

  const result = scoreProduct(signals, {
    factors: config.factors,
    signalSources,
    sourceTrust: config.sourceTrust,
  })

  await db.researchProduct.update({
    where: { id: candidate.id },
    data: { score: result.score, scoreBreakdown: result as never },
  })
  return result.score
}

// ─────────────────────────────────────────────────────────────────────────────
// Jobs
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Toma una foto del catálogo de Dropi y la convierte en señales.
 *
 * La rotación se calcula comparando el stock actual contra la observación más
 * vieja dentro de la ventana: stock que baja rápido es producto que se vende.
 */
export async function scanDropiCatalogJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ observed: number; scored: number }> {
  const orgId = ctx.orgId ?? (payload as { orgId?: string })?.orgId
  if (!orgId) throw new Error('research.scan.dropi necesita orgId')

  await ensureResearchConfig(orgId)

  const source = await db.researchSourceConfig.findUnique({
    where: { orgId_key: { orgId, key: 'dropi_catalog' } },
  })
  if (source && !source.enabled) return { observed: 0, scored: 0 }

  const [factors, sourceTrust] = await Promise.all([loadFactors(orgId), loadSourceTrust(orgId)])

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
          orgId,
          researchProductId: candidate.id,
          sourceKey: 'dropi_catalog',
          metric: 'stock',
          value: product.stock,
        },
      })
      observed++

      const oldest = await db.researchSignal.findFirst({
        where: {
          researchProductId: candidate.id,
          sourceKey: 'dropi_catalog',
          metric: 'stock',
          capturedAt: { gte: since },
        },
        orderBy: { capturedAt: 'asc' },
      })

      if (oldest && oldest.value > product.stock) {
        const elapsedDays = Math.max(1, (Date.now() - oldest.capturedAt.getTime()) / 86_400_000)
        await db.researchSignal.create({
          data: {
            orgId,
            researchProductId: candidate.id,
            sourceKey: 'dropi_catalog',
            metric: 'stock_velocity',
            value: (oldest.value - product.stock) / elapsedDays,
          },
        })
      }
    }

    await rescoreCandidate(candidate.id, { factors, sourceTrust })
    scored++
  }

  return { observed, scored }
}

/** Recalcula todos los candidatos. Se dispara al cambiar pesos o confianzas. */
export async function rescoreAllJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ rescored: number }> {
  const orgId = ctx.orgId ?? (payload as { orgId?: string })?.orgId
  if (!orgId) throw new Error('research.rescore necesita orgId')

  const [factors, sourceTrust] = await Promise.all([loadFactors(orgId), loadSourceTrust(orgId)])
  const candidates = await db.researchProduct.findMany({ where: { orgId }, select: { id: true } })

  for (const candidate of candidates) {
    await rescoreCandidate(candidate.id, { factors, sourceTrust })
  }
  return { rescored: candidates.length }
}

export const researchModule: ModuleManifest = {
  id: 'research',
  label: 'Investigación de producto',
  description: 'Detecta qué productos están funcionando, con un score explicable.',
  department: 'PRODUCTO',
  dependsOn: ['dropi'],

  nav: [
    { path: 'research', label: 'Radar de productos', icon: 'Binoculars', order: 10, requires: 'research.view' },
    { path: 'research/fuentes', label: 'Fuentes y factores', icon: 'SlidersHorizontal', order: 11, requires: 'research.manage' },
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
      label: 'Gestionar fuentes, factores y candidatos',
      description:
        'Encender fuentes, ajustar pesos del score, cargar señales y marcar ganadores.',
      defaultRoles: ['ADMIN', 'ANALYST'],
    },
  ],

  credentials: [
    {
      key: 'spy_tool',
      label: 'Spy tool externo (opcional)',
      description:
        'Credenciales de Minea, PiPiAds o Dropispy con tu propia suscripción. La fuente debe activarse además en Fuentes y factores.',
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
          schema: z.string().min(8, 'Se ve demasiado corto'),
        },
      ],
      verify: async (values) => {
        if (!values.provider || !values.sessionToken) {
          return { ok: false, detail: 'Faltan la herramienta o el token de sesión.' }
        }
        return {
          ok: false,
          detail:
            'Credenciales guardadas, pero el conector automático no está habilitado: estas herramientas no publican API estable y la integración implicaría raspar su web. Mientras tanto puedes cargar sus señales a mano desde el radar.',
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
    {
      type: 'research.rescore',
      label: 'Recalcular todos los scores',
      maxAttempts: 2,
      timeoutMs: 300_000,
      handler: rescoreAllJob,
    },
  ],
}
