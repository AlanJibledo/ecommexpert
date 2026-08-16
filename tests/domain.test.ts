import { describe, expect, it } from 'vitest'
import { buildImagePrompt, sanitizeClaims } from '@/modules/creative/domain/prompt'
import { detectPaymentMode } from '@/modules/funnelish/module'
import { extractPurchases, extractPurchaseValueCents } from '@/modules/meta-ads/client'
import { normalizeProduct } from '@/modules/dropi/client'
import { normalizeName, scoreProduct } from '@/modules/research/domain/scoring'
import { cronMatches } from '../worker/cron'

describe('prompt · claims prohibidos por Meta', () => {
  it('quita promesas que provocan rechazo del anuncio', () => {
    const { clean, removed } = sanitizeClaims('Cura el dolor con resultados garantizados')
    expect(removed.length).toBeGreaterThan(0)
    expect(clean.toLowerCase()).not.toContain('cura')
    expect(clean.toLowerCase()).not.toContain('resultados garantizados')
  })

  it('deja intacto un texto legítimo', () => {
    const text = 'Alivia la tensión de la espalda al trabajar sentado'
    expect(sanitizeClaims(text).clean).toBe(text)
  })
})

describe('prompt · fidelidad del producto', () => {
  const base = {
    productName: 'Corrector de postura',
    style: 'lifestyle' as const,
    angle: 'dolor de espalda en oficinistas',
    country: 'MX',
    language: 'es-MX',
  }

  it('con referencia exige no modificar el producto', () => {
    const { prompt } = buildImagePrompt({ ...base, hasReference: true })
    expect(prompt).toMatch(/EXACTAMENTE como es/)
    expect(prompt).toMatch(/No cambies su forma, color/)
  })

  it('siempre incluye la guarda de composición para que los recortes no corten nada', () => {
    const { prompt } = buildImagePrompt({ ...base, hasReference: false })
    expect(prompt).toMatch(/70% central/)
    expect(prompt).toMatch(/1:1, 4:5 y 9:16/)
  })

  it('avisa cuando tuvo que limpiar el ángulo', () => {
    const { warnings } = buildImagePrompt({
      ...base,
      angle: 'cura el dolor de espalda',
      hasReference: true,
    })
    expect(warnings.join(' ')).toMatch(/Se quitó del ángulo/)
  })
})

describe('funnelish · detección de modo de cobro', () => {
  it('reconoce las variantes de contra entrega', () => {
    for (const method of ['COD', 'cash on delivery', 'Contra Entrega', 'contraentrega', 'efectivo']) {
      expect(detectPaymentMode(method, 'PREPAID')).toBe('COD')
    }
  })

  it('reconoce los pagos anticipados', () => {
    for (const method of ['Credit Card', 'stripe', 'PayPal', 'tarjeta', 'Mercado Pago']) {
      expect(detectPaymentMode(method, 'COD')).toBe('PREPAID')
    }
  })

  it('cae al modo configurado por la organización cuando no reconoce el método', () => {
    expect(detectPaymentMode('metodo-raro-nuevo', 'COD')).toBe('COD')
    expect(detectPaymentMode(undefined, 'PREPAID')).toBe('PREPAID')
  })
})

describe('meta · extracción de compras del arreglo actions', () => {
  it('encuentra la compra bajo cualquiera de sus nombres', () => {
    expect(extractPurchases([{ action_type: 'purchase', value: '12' }])).toBe(12)
    expect(
      extractPurchases([{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '7' }]),
    ).toBe(7)
  })

  it('ignora acciones que no son compras', () => {
    expect(
      extractPurchases([
        { action_type: 'link_click', value: '900' },
        { action_type: 'landing_page_view', value: '400' },
      ]),
    ).toBe(0)
  })

  it('convierte el valor de compra a centavos', () => {
    expect(extractPurchaseValueCents([{ action_type: 'purchase', value: '1234.56' }])).toBe(123_456)
  })

  it('devuelve 0 cuando Meta no manda el campo', () => {
    expect(extractPurchases(undefined)).toBe(0)
    expect(extractPurchaseValueCents(undefined)).toBe(0)
  })
})

describe('dropi · normalización defensiva del catálogo', () => {
  it('acepta los nombres de campo alternativos entre países', () => {
    const product = normalizeProduct({
      product_id: 991,
      title: 'Organizador extensible',
      sale_price: '449.00',
      price: '135.00',
      images: [{ url: 'https://ejemplo.com/a.jpg' }, 'https://ejemplo.com/b.jpg'],
      stock: 40,
    })

    expect(product).not.toBeNull()
    expect(product!.externalId).toBe('991')
    expect(product!.priceCents).toBe(44_900)
    expect(product!.costCents).toBe(13_500)
    expect(product!.imageUrls).toEqual(['https://ejemplo.com/a.jpg', 'https://ejemplo.com/b.jpg'])
  })

  it('descarta filas sin id o sin nombre en vez de guardar basura', () => {
    expect(normalizeProduct({ name: 'Sin id' })).toBeNull()
    expect(normalizeProduct({ id: 1 })).toBeNull()
  })

  it('conserva el payload crudo para poder reprocesar', () => {
    const raw = { id: 1, name: 'X', campo_desconocido: 'valor' }
    expect(normalizeProduct(raw)!.raw).toEqual(raw)
  })
})

describe('research · scoring', () => {
  it('premia mucho más un anuncio de 30 días que uno de 3', () => {
    const viejo = scoreProduct({ ad_age_days: 30, advertiser_count: 6 })
    const nuevo = scoreProduct({ ad_age_days: 3, advertiser_count: 6 })
    expect(viejo.score).toBeGreaterThan(nuevo.score)
  })

  it('castiga un mercado saturado de anunciantes', () => {
    const sano = scoreProduct({ ad_age_days: 30, advertiser_count: 10 })
    const saturado = scoreProduct({ ad_age_days: 30, advertiser_count: 80 })
    expect(saturado.score).toBeLessThan(sano.score)
  })

  it('baja la confianza cuando faltan señales, sin hundir el score', () => {
    const pocas = scoreProduct({ ad_age_days: 30 })
    expect(pocas.confidence).toBe('baja')
    expect(pocas.missing.length).toBeGreaterThan(0)
    // Con una sola señal fuerte el score sigue siendo alto: la incertidumbre se
    // comunica con la confianza, no falseando el número.
    expect(pocas.score).toBeGreaterThan(50)
  })

  it('siempre explica de dónde salió el número', () => {
    const result = scoreProduct({ ad_age_days: 21, trend_index: 60 })
    expect(result.components.length).toBeGreaterThan(0)
    expect(result.components.every((c) => typeof c.contribution === 'number')).toBe(true)
  })

  it('mantiene el score dentro de 0 a 100', () => {
    const extremo = scoreProduct({
      ad_age_days: 9999,
      active_ads: 9999,
      advertiser_count: 1,
      trend_index: 100,
      trend_slope: 100,
      stock_velocity: 9999,
      days_since_first_seen: 0,
    })
    expect(extremo.score).toBeLessThanOrEqual(100)
    expect(extremo.score).toBeGreaterThanOrEqual(0)
  })
})

describe('research · deduplicación por nombre', () => {
  it('reconoce el mismo producto escrito de dos maneras', () => {
    expect(normalizeName('Corrector de Postura Ajustable')).toBe(
      normalizeName('corrector postura ajustable'),
    )
  })

  it('ignora acentos y signos', () => {
    expect(normalizeName('Lámpara LED — 2 en 1!')).toBe(normalizeName('lampara led 2 en 1'))
  })
})

describe('worker · cron', () => {
  const at = (hour: number, minute: number) => new Date(2026, 7, 16, hour, minute)

  it('acepta la hora exacta', () => {
    expect(cronMatches('15 * * * *', at(9, 15))).toBe(true)
    expect(cronMatches('15 * * * *', at(9, 16))).toBe(false)
  })

  it('entiende los pasos', () => {
    expect(cronMatches('0 */6 * * *', at(12, 0))).toBe(true)
    expect(cronMatches('0 */6 * * *', at(13, 0))).toBe(false)
  })

  it('entiende listas y rangos', () => {
    expect(cronMatches('0 9,17 * * *', at(17, 0))).toBe(true)
    expect(cronMatches('0 9-11 * * *', at(10, 0))).toBe(true)
    expect(cronMatches('0 9-11 * * *', at(12, 0))).toBe(false)
  })

  it('rechaza expresiones mal formadas en vez de ignorarlas', () => {
    expect(() => cronMatches('* * *', at(0, 0))).toThrow()
    expect(() => cronMatches('abc * * * *', at(0, 0))).toThrow()
  })

  it('acepta los horarios que declaran los módulos de este sistema', () => {
    for (const schedule of ['0 */6 * * *', '15 * * * *', '45 * * * *', '30 3 * * *']) {
      expect(() => cronMatches(schedule, at(3, 30))).not.toThrow()
    }
  })
})

describe('research · el score no puede inventarse evidencia', () => {
  it('un candidato sin ninguna señal real vale 0, no 100', () => {
    // Antes, "novedad en el radar" bastaba para llegar a 100: siempre está
    // disponible porque se calcula, no se observa. Un producto del que no
    // sabemos nada debe decir que no sabemos nada.
    const result = scoreProduct({ days_since_first_seen: 0 })
    expect(result.score).toBe(0)
    expect(result.confidence).toBe('baja')
  })

  it('la novedad sola nunca supera a la evidencia real', () => {
    const nuevoSinEvidencia = scoreProduct({ days_since_first_seen: 1 })
    const probadoYViejoEnRadar = scoreProduct({ ad_age_days: 30, days_since_first_seen: 120 })
    expect(probadoYViejoEnRadar.score).toBeGreaterThan(nuevoSinEvidencia.score)
  })

  it('la novedad aporta como mucho unos pocos puntos', () => {
    const conNovedad = scoreProduct({ ad_age_days: 30, days_since_first_seen: 0 })
    const sinNovedad = scoreProduct({ ad_age_days: 30, days_since_first_seen: 365 })
    expect(conNovedad.score - sinNovedad.score).toBeLessThanOrEqual(4)
    expect(conNovedad.score).toBeGreaterThanOrEqual(sinNovedad.score)
  })
})
