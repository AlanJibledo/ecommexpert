import { NextResponse } from 'next/server'
import { db } from '@/core/db'
import { readCredential } from '@/core/credentials/service'
import { registry } from '@/modules'

/**
 * Puerta única de webhooks: /api/webhooks/<slug>/<orgId>
 *
 * El slug se resuelve contra el registro, así que un módulo nuevo que declare
 * un webhook queda expuesto aquí sin tocar el enrutador.
 *
 * Orden deliberado de las operaciones:
 *   1. Leer el cuerpo CRUDO (la firma se calcula sobre los bytes exactos).
 *   2. Guardar el evento SIEMPRE, válido o no.
 *   3. Verificar la firma. Si falla, se responde 401 pero el evento ya quedó
 *      guardado: los intentos fallidos son justo lo que quieres poder auditar.
 *   4. Procesar. Si el handler revienta, se guarda el error y se responde 500
 *      para que el proveedor reintente.
 *
 * Se responde 200 a los duplicados en vez de error: para el proveedor, "ya lo
 * tenía" es éxito, y devolverle un 4xx lo haría reintentar para siempre.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string; orgId: string }> },
) {
  const { slug, orgId } = await params

  const webhook = registry.webhook(slug)
  if (!webhook) return new NextResponse('Webhook desconocido', { status: 404 })

  const org = await db.organization.findUnique({ where: { id: orgId }, select: { id: true } })
  if (!org) return new NextResponse('Organización desconocida', { status: 404 })

  const rawBody = await request.text()
  const headers: Record<string, string> = {}
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })

  let payload: unknown
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return new NextResponse('Cuerpo no es JSON válido', { status: 400 })
  }

  const externalId =
    (payload as { id?: string | number })?.id != null
      ? String((payload as { id: string | number }).id)
      : null

  const credentials = await readCredential(orgId, webhook.moduleId)
  const secret = credentials?.webhookSecret ?? null
  const signatureValid = await webhook.verifySignature({ rawBody, headers, secret })

  // Idempotencia: si ya lo procesamos, se confirma y no se vuelve a aplicar.
  if (externalId) {
    const previous = await db.webhookEvent.findUnique({
      where: { orgId_source_externalId: { orgId, source: slug, externalId } },
      select: { id: true, processedAt: true },
    })
    if (previous?.processedAt) {
      return NextResponse.json({ ok: true, duplicate: true })
    }
  }

  const event = await db.webhookEvent.upsert({
    where: {
      orgId_source_externalId: { orgId, source: slug, externalId: externalId ?? crypto.randomUUID() },
    },
    create: {
      orgId,
      source: slug,
      eventType: String((payload as { event?: string })?.event ?? 'unknown'),
      externalId,
      signatureValid,
      payload: payload as never,
    },
    update: { signatureValid, payload: payload as never, error: null },
  })

  if (!signatureValid) {
    await db.webhookEvent.update({
      where: { id: event.id },
      data: { error: 'Firma inválida o secreto no configurado' },
    })
    return new NextResponse('Firma inválida', { status: 401 })
  }

  try {
    await webhook.handler(payload, { orgId, eventId: event.id })
    await db.webhookEvent.update({
      where: { id: event.id },
      data: { processedAt: new Date(), error: null },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await db.webhookEvent.update({
      where: { id: event.id },
      data: { error: message.slice(0, 1000) },
    })
    // 500 a propósito: que el proveedor reintente. El payload ya está a salvo.
    return new NextResponse(`Error al procesar: ${message}`, { status: 500 })
  }
}
