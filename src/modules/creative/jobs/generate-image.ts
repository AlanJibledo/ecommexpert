import sharp from 'sharp'
import { db } from '@/core/db'
import { readCredential } from '@/core/credentials/service'
import { getStorage } from '@/core/ports/local-storage'
import { assertBudget, recordUsage } from '@/core/usage/budget'
import type { AssetFormat } from '@/generated/prisma/enums'
import { META_FORMATS, cropTo, extendWithBlur, prepareOutpaint } from '../domain/formats'
import {
  buildFreePrompt,
  buildImagePrompt,
  buildPresetPrompt,
  type CreativeStyle,
} from '../domain/prompt'
import { imageProvider, isLiveMode, ProviderError } from '../providers'

/**
 * Job: genera un juego completo de creativos a partir de un producto.
 *
 * Una maestra 2:3 → tres formatos de Meta. El costo de IA es de UNA generación
 * (más una segunda opcional si el 9:16 se hace con outpainting), no de tres.
 *
 * Orden deliberado: se valida presupuesto ANTES de llamar al proveedor y se
 * registra el consumo INMEDIATAMENTE después. Si el proceso muere en medio de
 * los recortes, el gasto ya quedó contabilizado — nunca al revés.
 */

export interface GenerateImagePayload {
  generationId: string
}

/** Descarga la foto del producto para usarla como referencia. */
async function fetchReference(url: string): Promise<{ data: Buffer; mimeType: string } | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) return null
    const raw = Buffer.from(await response.arrayBuffer())
    // Se normaliza a PNG: los proveedores rechazan WebP y algunos JPEG raros.
    const data = await sharp(raw).png().toBuffer()
    return { data, mimeType: 'image/png' }
  } catch {
    return null // sin referencia se sigue adelante, pero el prompt lo sabrá
  }
}

async function saveAsset(params: {
  orgId: string
  generationId: string
  data: Buffer
  format: AssetFormat
  width: number
  height: number
  mimeType: string
  sourceAssetId?: string
}) {
  const storage = getStorage()
  const key = `${params.orgId}/creative/${params.generationId}/${params.format.toLowerCase()}.png`
  const stored = await storage.put(key, params.data, params.mimeType)

  return db.asset.create({
    data: {
      orgId: params.orgId,
      generationId: params.generationId,
      kind: 'IMAGE',
      format: params.format,
      width: params.width,
      height: params.height,
      mimeType: params.mimeType,
      storageKey: stored.key,
      bytes: stored.bytes,
      sha256: stored.sha256,
      sourceAssetId: params.sourceAssetId ?? null,
    },
  })
}

export async function generateImageJob(payload: GenerateImagePayload): Promise<{
  assetIds: string[]
  costCents: number
  warnings: string[]
}> {
  const generation = await db.generation.findUnique({
    where: { id: payload.generationId },
    include: { brief: true, product: true, upload: true },
  })
  if (!generation) throw new Error(`No existe la generación ${payload.generationId}`)

  const { orgId } = generation
  const params = generation.params as {
    style?: CreativeStyle
    hook?: string
    support?: string
    price?: string
    badge?: string
    paletteKey?: string
    productName?: string
    referenceUrl?: string
    formats?: AssetFormat[]
    /** Instrucción escrita a mano. Gana sobre el diseño preestablecido. */
    instruction?: string
  }

  await db.generation.update({
    where: { id: generation.id },
    data: { status: 'RUNNING' },
  })

  try {
    const provider = imageProvider(generation.provider)

    // La imagen de partida puede venir de tres sitios, en este orden: una foto
    // subida desde el equipo, una URL explícita, o la foto del catálogo. La
    // subida manda porque es la que el usuario acaba de elegir.
    let reference: { data: Buffer; mimeType: string } | null = null
    let referenceOrigin: string | null = null

    if (generation.upload) {
      reference = {
        data: await getStorage().get(generation.upload.storageKey),
        mimeType: generation.upload.mimeType,
      }
      referenceOrigin = generation.upload.filename
    } else {
      const referenceUrl = params.referenceUrl ?? generation.product?.imageUrls[0]
      if (referenceUrl) {
        reference = await fetchReference(referenceUrl)
        referenceOrigin = referenceUrl
      }
    }

    const productName =
      generation.product?.name ?? params.productName ?? 'el producto de la imagen'

    // Tres orígenes de prompt, en orden de precedencia: lo que escribió la
    // persona, un diseño preestablecido, o el genérico por estilo.
    const built = params.instruction
      ? buildFreePrompt({
          instruction: params.instruction,
          productName,
          productDescription: generation.product?.description,
          country: generation.brief?.targetCountry ?? 'MX',
          language: generation.brief?.language ?? 'es-MX',
          hasReference: Boolean(reference),
        })
      : generation.presetKey
        ? buildPresetPrompt({
            presetKey: generation.presetKey,
            productName,
            productDescription: generation.product?.description,
            hook: params.hook,
            support: params.support,
            price: params.price,
            badge: params.badge,
            paletteKey: params.paletteKey ?? 'neutral',
            country: generation.brief?.targetCountry ?? 'MX',
            language: generation.brief?.language ?? 'es-MX',
            hasReference: Boolean(reference),
          })
        : buildImagePrompt({
            productName,
            productDescription: generation.product?.description,
            style: params.style ?? 'studio',
            angle: generation.brief?.angle ?? 'beneficio principal del producto',
            hook: params.hook,
            country: generation.brief?.targetCountry ?? 'MX',
            language: generation.brief?.language ?? 'es-MX',
            hasReference: Boolean(reference),
          })

    const { prompt } = built
    const warnings = [...built.warnings]

    if (referenceOrigin && !reference) {
      warnings.push('No se pudo leer la imagen de referencia; se generó sin ella.')
    }

    // Estimación conservadora para el tope: maestra + posible outpaint.
    await assertBudget(orgId, isLiveMode() ? 40 : 0)

    const master = await provider.generate(
      { prompt, reference: reference ?? undefined, width: 1024, height: 1536, fidelity: 'high' },
      (await readCredential(orgId, provider.key)) ?? {},
    )

    let costCents = master.costCents
    await recordUsage({
      orgId,
      moduleId: 'creative',
      provider: provider.key,
      model: master.model,
      costCents: master.costCents,
      refType: 'generation',
      refId: generation.id,
    })

    const masterAsset = await saveAsset({
      orgId,
      generationId: generation.id,
      data: master.data,
      format: 'MASTER',
      width: 1024,
      height: 1536,
      mimeType: master.mimeType,
    })

    const wanted = params.formats ?? (['SQUARE_1_1', 'PORTRAIT_4_5', 'STORY_9_16'] as AssetFormat[])
    const assetIds = [masterAsset.id]

    for (const format of wanted) {
      const spec = META_FORMATS[format as keyof typeof META_FORMATS]
      if (!spec) continue

      let data: Buffer

      if (format === 'STORY_9_16' && provider.supportsMask) {
        // Outpainting real: la IA extiende el fondo hacia arriba y abajo.
        try {
          const { canvas, mask } = await prepareOutpaint(master.data, spec.width, spec.height)
          const extended = await provider.generate(
            {
              prompt: `Extiende esta imagen hacia arriba y hacia abajo continuando el mismo fondo, ` +
                `misma iluminación y mismo estilo. No agregues objetos, personas ni texto nuevos.`,
              reference: { data: canvas, mimeType: 'image/png' },
              mask,
              width: spec.width,
              height: spec.height,
              fidelity: 'high',
            },
            (await readCredential(orgId, provider.key)) ?? {},
          )
          costCents += extended.costCents
          await recordUsage({
            orgId,
            moduleId: 'creative',
            provider: provider.key,
            model: extended.model,
            costCents: extended.costCents,
            refType: 'generation',
            refId: generation.id,
          })
          data = await sharp(extended.data).resize(spec.width, spec.height, { fit: 'cover' }).png().toBuffer()
        } catch (error) {
          // El outpainting es un lujo: si falla, el anuncio igual sale.
          warnings.push(
            `El 9:16 se armó con fondo desenfocado porque el outpainting falló: ${(error as Error).message}`,
          )
          data = await extendWithBlur(master.data, spec.width, spec.height)
        }
      } else if (format === 'STORY_9_16') {
        data = await extendWithBlur(master.data, spec.width, spec.height)
      } else {
        data = await cropTo(master.data, spec.width, spec.height)
      }

      const asset = await saveAsset({
        orgId,
        generationId: generation.id,
        data,
        format,
        width: spec.width,
        height: spec.height,
        mimeType: 'image/png',
        sourceAssetId: masterAsset.id,
      })
      assetIds.push(asset.id)
    }

    await db.generation.update({
      where: { id: generation.id },
      data: {
        status: 'SUCCEEDED',
        costCents,
        model: master.model,
        latencyMs: master.latencyMs,
        params: { ...params, prompt, warnings } as never,
      },
    })

    return { assetIds, costCents, warnings }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await db.generation.update({
      where: { id: generation.id },
      data: { status: 'FAILED', error: message.slice(0, 1000) },
    })
    // Los errores reintentables se propagan para que la cola aplique backoff;
    // los definitivos también, pero la cola los marcará DEAD tras los intentos.
    if (error instanceof ProviderError && !error.retryable) {
      throw new Error(`${message} (no se reintentará: es un error de configuración)`)
    }
    throw error
  }
}
