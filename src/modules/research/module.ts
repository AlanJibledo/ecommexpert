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
 *
 * ── El radar NO depende de ningún proveedor ─────────────────────────────────
 *
 * La primera versión sólo sabía entrar productos escaneando el catálogo de
 * Dropi: sin Dropi conectado el radar quedaba vacío para siempre, aunque la
 * pantalla dijera que se podían cargar candidatos a mano. Ahora hay dos vías,
 * y la manual es de primera clase:
 *
 *   · `addCandidates` mete productos por nombre, sin conectar nada.
 *   · `recordObservation` carga el número que miraste tú.
 *   · `scanCatalogJob` observa el catálogo entero —Dropi, otro feed o productos
 *     manuales— y es un extra, no el requisito.
 */

const VELOCITY_WINDOW_DAYS = 14

/** Fuente que alimenta la rotación. Genérica: cualquier catálogo, no sólo Dropi. */
export const CATALOG_SOURCE_KEY = 'catalog_rotation'

// ─────────────────────────────────────────────────────────────────────────────
// Configuración por organización
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Copia el catálogo de fábrica a la organización y mantiene los textos al día.
 *
 * La primera versión sólo hacía `createMany`+`skipDuplicates`, y eso dejaba los
 * textos congelados en la versión del día en que se creó la organización: al
 * reescribir las descripciones para que se entendieran, la pantalla seguía
 * mostrando las viejas.
 *
 * La regla que separa qué se pisa y qué no:
 *
 *   · El TEXTO es nuestro (rótulo, descripción, limitación, tipo). Se sincroniza.
 *   · El AJUSTE es del cliente (encendida, confianza, peso). No se toca jamás.
 *
 * En régimen normal no hay nada que actualizar, así que el coste es una lectura.
 */
export async function ensureResearchConfig(orgId: string): Promise<void> {
  const [sources, factors] = await Promise.all([
    db.researchSourceConfig.findMany({
      where: { orgId, builtIn: true },
      select: { key: true, label: true, description: true, caveat: true, kind: true },
    }),
    db.researchFactorConfig.findMany({
      where: { orgId, builtIn: true },
      select: { key: true, label: true, description: true, sourceKey: true },
    }),
  ])

  const existingSources = new Map(sources.map((s) => [s.key, s]))
  const existingFactors = new Map(factors.map((f) => [f.key, f]))

  const newSources = BUILT_IN_SOURCES.filter((s) => !existingSources.has(s.key))
  const newFactors = BUILT_IN_FACTORS.filter((f) => !existingFactors.has(f.key))

  if (newSources.length > 0) {
    await db.researchSourceConfig.createMany({
      data: newSources.map((s) => ({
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
  }

  if (newFactors.length > 0) {
    await db.researchFactorConfig.createMany({
      data: newFactors.map((f) => ({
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

  const staleSources = BUILT_IN_SOURCES.filter((s) => {
    const row = existingSources.get(s.key)
    return (
      row &&
      (row.label !== s.label ||
        row.description !== s.description ||
        row.caveat !== (s.caveat ?? null) ||
        row.kind !== s.kind)
    )
  })

  const staleFactors = BUILT_IN_FACTORS.filter((f) => {
    const row = existingFactors.get(f.key)
    return (
      row &&
      (row.label !== f.label ||
        row.description !== f.description ||
        row.sourceKey !== (f.sourceKey ?? null))
    )
  })

  await Promise.all([
    ...staleSources.map((s) =>
      db.researchSourceConfig.update({
        where: { orgId_key: { orgId, key: s.key } },
        data: {
          label: s.label,
          description: s.description,
          caveat: s.caveat ?? null,
          kind: s.kind,
        },
      }),
    ),
    ...staleFactors.map((f) =>
      db.researchFactorConfig.update({
        where: { orgId_key: { orgId, key: f.key } },
        data: { label: f.label, description: f.description, sourceKey: f.sourceKey ?? null },
      }),
    ),
  ])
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
  //
  // Las señales de fuentes APAGADAS se descartan aquí, antes de puntuar. Si se
  // dejaran pasar contarían con confianza 1 —`loadSourceTrust` sólo devuelve las
  // encendidas y el motor asume 1 cuando no encuentra la clave—, así que apagar
  // una fuente no cambiaba nada y la interfaz mentía al decir que no cuenta.
  //
  // Descartar y no puntuar a cero: un dato que decidiste ignorar no es evidencia
  // en contra del producto, es evidencia que no estás mirando.
  const latest = new Map<string, { value: number; sourceKey: string }>()
  for (const signal of candidate.signals) {
    if (!(signal.sourceKey in config.sourceTrust)) continue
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
// Entrada manual — la vía que no necesita conectar nada
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Mete productos al radar por nombre.
 *
 * Acepta una lista porque la forma real de arrancar es pegar los diez productos
 * que traes en la cabeza, no teclearlos uno por uno. Deduplica contra lo que ya
 * existe usando el mismo nombre canónico que usa el escaneo de catálogo, así que
 * añadir a mano un producto que luego aparece en el catálogo no lo duplica.
 */
export async function addCandidates(
  orgId: string,
  names: string[],
  options: { category?: string | null; imageUrl?: string | null } = {},
): Promise<{ created: number; existing: number }> {
  await ensureResearchConfig(orgId)

  // La configuración se lee una vez y se reutiliza: un producto nuevo se puntúa
  // al entrar para que nazca con su desglose. Sin eso, la ficha no sabe qué
  // factores le faltan —no hay desglose que mirar— y la tabla llegaba a decir
  // «no le falta nada» de un producto sin un solo dato.
  const config = {
    factors: await loadFactors(orgId),
    sourceTrust: await loadSourceTrust(orgId),
  }

  const seen = new Set<string>()
  let created = 0
  let existing = 0

  for (const raw of names) {
    const name = raw.trim()
    if (!name) continue

    const normalized = normalizeName(name)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)

    const before = await db.researchProduct.findUnique({
      where: { orgId_normalizedName: { orgId, normalizedName: normalized } },
      select: { id: true },
    })

    const candidate = await db.researchProduct.upsert({
      where: { orgId_normalizedName: { orgId, normalizedName: normalized } },
      create: {
        orgId,
        name,
        normalizedName: normalized,
        category: options.category || null,
        imageUrl: options.imageUrl || null,
      },
      update: { lastSeenAt: new Date() },
    })

    if (before) existing++
    else {
      created++
      await rescoreCandidate(candidate.id, config)
    }
  }

  return { created, existing }
}

/**
 * Guarda un número que miró una persona y recalcula el score.
 *
 * Recalcular aquí y no en un job es deliberado: quien acaba de cargar la
 * antigüedad de un anuncio quiere ver moverse el score en la misma pantalla. Es
 * una operación de milisegundos sobre un solo producto.
 */
export async function recordObservation(
  orgId: string,
  input: {
    researchProductId: string
    metric: string
    value: number
    sourceKey: string
    note?: string | null
  },
): Promise<number> {
  const candidate = await db.researchProduct.findFirst({
    where: { id: input.researchProductId, orgId },
    select: { id: true },
  })
  if (!candidate) throw new Error('Ese producto no está en tu radar')

  await db.researchSignal.create({
    data: {
      orgId,
      researchProductId: candidate.id,
      sourceKey: input.sourceKey,
      metric: input.metric,
      value: input.value,
      note: input.note?.trim() || null,
    },
  })

  return rescoreCandidate(candidate.id)
}

// ─────────────────────────────────────────────────────────────────────────────
// Jobs
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Toma una foto del catálogo y la convierte en señales.
 *
 * Mira TODOS los productos activos, vengan de Dropi, de Funnelish o cargados a
 * mano. Antes filtraba por `source: 'DROPI'` y ese filtro era justamente lo que
 * ataba el radar a un proveedor concreto.
 *
 * La rotación se calcula comparando el stock actual contra la observación más
 * vieja dentro de la ventana: stock que baja rápido es producto que se vende.
 */
export async function scanCatalogJob(
  payload: unknown,
  ctx: JobContext,
): Promise<{ observed: number; scored: number }> {
  const orgId = ctx.orgId ?? (payload as { orgId?: string })?.orgId
  if (!orgId) throw new Error('research.scan.catalog necesita orgId')

  await ensureResearchConfig(orgId)

  const source = await db.researchSourceConfig.findUnique({
    where: { orgId_key: { orgId, key: CATALOG_SOURCE_KEY } },
  })
  if (source && !source.enabled) return { observed: 0, scored: 0 }

  const [factors, sourceTrust] = await Promise.all([loadFactors(orgId), loadSourceTrust(orgId)])

  const products = await db.product.findMany({
    where: { orgId, active: true },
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
          sourceKey: CATALOG_SOURCE_KEY,
          metric: 'stock',
          value: product.stock,
        },
      })
      observed++

      const oldest = await db.researchSignal.findFirst({
        where: {
          researchProductId: candidate.id,
          sourceKey: CATALOG_SOURCE_KEY,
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
            sourceKey: CATALOG_SOURCE_KEY,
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
  // Sin `dependsOn`: el radar funciona con productos cargados a mano. El
  // catálogo de un proveedor lo enriquece, no lo habilita.

  nav: [
    { path: 'research/estudio', label: 'Estudiar un producto', icon: 'Binoculars', order: 9, requires: 'research.manage' },
    { path: 'research', label: 'Radar de productos', icon: 'Broadcast', order: 10, requires: 'research.view' },
    { path: 'research/fuentes', label: 'De dónde salen los datos', icon: 'SlidersHorizontal', order: 11, requires: 'research.manage' },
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
            'Credenciales guardadas, pero el conector automático no está habilitado: estas herramientas no publican API estable y la integración implicaría raspar su web. Lo que sí funciona hoy: abre la ficha de un producto en el radar y carga el número que veas en la herramienta.',
        }
      },
    },
  ],

  jobs: [
    {
      type: 'research.scan.catalog',
      label: 'Escanear catálogo y recalcular scores',
      schedule: '30 3 * * *', // diario de madrugada: la rotación se mide por días
      maxAttempts: 3,
      timeoutMs: 600_000,
      handler: scanCatalogJob,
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
