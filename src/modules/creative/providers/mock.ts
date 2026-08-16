import sharp from 'sharp'
import type {
  ImageProvider,
  ImageRequest,
  ImageResult,
  VideoHandle,
  VideoPoll,
  VideoProvider,
  VideoRequest,
} from './types'

/**
 * Proveedores falsos. No es un stub de pruebas: es el modo por defecto en
 * desarrollo (AI_PROVIDER_MODE=mock).
 *
 * Devuelven imágenes reales, del tamaño correcto, con el prompt escrito encima,
 * para poder construir y demostrar toda la interfaz sin gastar un peso. Es la
 * misma decisión que ya tomó raptor y fue la correcta.
 */

function hashHue(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360
  return h
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function wrap(text: string, perLine: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if ((current + ' ' + word).trim().length > perLine) {
      lines.push(current.trim())
      current = word
      if (lines.length === maxLines) break
    } else {
      current += ' ' + word
    }
  }
  if (lines.length < maxLines && current.trim()) lines.push(current.trim())
  return lines
}

async function placeholder(req: ImageRequest, tag: string): Promise<Buffer> {
  const hue = hashHue(req.prompt)
  const fontSize = Math.max(16, Math.round(req.width / 26))
  const lines = wrap(req.prompt, Math.round(req.width / (fontSize * 0.52)), 6)
  const startY = req.height / 2 - ((lines.length - 1) * fontSize * 1.4) / 2

  const svg = `<svg width="${req.width}" height="${req.height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${hue} 70% 55%)"/>
        <stop offset="100%" stop-color="hsl(${(hue + 60) % 360} 70% 35%)"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="${fontSize * 1.6}" font-family="Helvetica,Arial,sans-serif"
          font-size="${Math.round(fontSize * 0.7)}" fill="rgba(255,255,255,.75)"
          text-anchor="middle" letter-spacing="2">${escapeXml(tag)}</text>
    ${lines
      .map(
        (line, i) =>
          `<text x="50%" y="${startY + i * fontSize * 1.4}" font-family="Helvetica,Arial,sans-serif"
             font-size="${fontSize}" font-weight="600" fill="#fff" text-anchor="middle">${escapeXml(line)}</text>`,
      )
      .join('\n')}
    <text x="50%" y="${req.height - fontSize}" font-family="Helvetica,Arial,sans-serif"
          font-size="${Math.round(fontSize * 0.65)}" fill="rgba(255,255,255,.7)"
          text-anchor="middle">${req.width}×${req.height}</text>
  </svg>`

  return sharp(Buffer.from(svg)).png().toBuffer()
}

export const mockImageProvider: ImageProvider = {
  key: 'mock',
  label: 'Simulado (sin costo)',
  nativeSizes: [
    { width: 1024, height: 1024 },
    { width: 1024, height: 1536 },
    { width: 1536, height: 1024 },
  ],
  supportsReference: true,
  supportsMask: true,

  async generate(req: ImageRequest): Promise<ImageResult> {
    const started = Date.now()
    // Si hay referencia, se compone encima para que se note que el modo mock
    // sí está recibiendo la foto real del producto.
    let data = await placeholder(req, 'SIMULADO')
    if (req.reference) {
      const inset = Math.round(Math.min(req.width, req.height) * 0.4)
      const thumb = await sharp(req.reference.data)
        .resize(inset, inset, { fit: 'inside' })
        .png()
        .toBuffer()
      data = await sharp(data)
        .composite([{ input: thumb, gravity: 'south' }])
        .png()
        .toBuffer()
    }
    return {
      data,
      mimeType: 'image/png',
      model: 'mock-image-v1',
      costCents: 0,
      latencyMs: Date.now() - started,
    }
  },
}

/** Video simulado: un MP4 no se puede fabricar con sharp, así que devuelve un
 *  PNG animable como marcador y lo declara honestamente en el mimeType. */
export const mockVideoProvider: VideoProvider = {
  key: 'mock',
  label: 'Simulado (sin costo)',
  maxDurationSeconds: 10,

  async start(req: VideoRequest): Promise<VideoHandle> {
    return {
      externalJobId: `mock_${Buffer.from(req.prompt).toString('base64url').slice(0, 16)}`,
      model: 'mock-video-v1',
      estimatedCostCents: 0,
    }
  },

  async poll(handle: VideoHandle): Promise<VideoPoll> {
    const data = await placeholder(
      { prompt: `video simulado · ${handle.externalJobId}`, width: 1080, height: 1920 },
      'VIDEO SIMULADO',
    )
    return { status: 'succeeded', data, mimeType: 'image/png', costCents: 0 }
  },
}
