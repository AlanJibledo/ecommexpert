import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFreePrompt, buildImagePrompt, sanitizeClaims } from '@/modules/creative/domain/prompt'
import { PRESETS } from '@/modules/creative/domain/presets'
import { imageProvider } from '@/modules/creative/providers'
import { detectPaymentMode } from '@/modules/funnelish/module'
import { MetaClient, extractPurchases, extractPurchaseValueCents } from '@/modules/meta-ads/client'
import { normalizeProduct } from '@/modules/dropi/client'
import { normalizeName, scoreProduct } from '@/modules/research/domain/scoring'
import { formatMetric } from '@/modules/research/domain/catalog'
import { missingMetrics, verdictFor } from '@/modules/research/domain/verdict'
import { buildStudyPrompt, parseStudy } from '@/modules/research/domain/study'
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

describe('research · del score a una decisión', () => {
  it('sin ninguna señal dice que faltan datos, no que el producto sea malo', () => {
    // Es la diferencia que antes no se veía: un 0 por ignorancia y un 0 por
    // evidencia en contra piden cosas opuestas.
    const verdict = verdictFor(scoreProduct({ days_since_first_seen: 0 }))
    expect(verdict.key).toBe('SIN_DATOS')
    expect(verdict.label).toBe('Faltan datos')
  })

  it('la falta de evidencia gana sobre un score alto', () => {
    // Con una sola señal el score se reescala y puede salir alto. Anunciarlo
    // como «pruébalo» sería convertir la ignorancia en confianza.
    const unaSolaSenal = scoreProduct({ ad_age_days: 40 })
    expect(unaSolaSenal.score).toBeGreaterThan(60)
    expect(unaSolaSenal.confidence).toBe('baja')
    expect(verdictFor(unaSolaSenal).key).toBe('SIN_DATOS')
  })

  it('con evidencia suficiente y score alto recomienda probarlo', () => {
    const solido = scoreProduct({
      ad_age_days: 45,
      advertiser_count: 9,
      active_ads: 30,
      stock_velocity: 25,
      trend_slope: 40,
      trend_index: 70,
    })
    expect(solido.confidence).toBe('alta')
    expect(verdictFor(solido).key).toBe('PROBAR')
  })

  it('con evidencia suficiente y señales flojas no lo recomienda', () => {
    const flojo = scoreProduct({
      ad_age_days: 2,
      advertiser_count: 0,
      active_ads: 0,
      stock_velocity: 0,
      trend_slope: -80,
      trend_index: 3,
    })
    expect(flojo.confidence).toBe('alta')
    expect(verdictFor(flojo).key).toBe('FLOJO')
  })
})

describe('research · qué le falta al producto', () => {
  it('ordena por lo que más movería la aguja', () => {
    // La antigüedad del anuncio pesa 0.32 y el interés de búsqueda 0.04: decir
    // «te faltan seis datos» sin priorizarlos es no decir nada.
    const faltantes = missingMetrics(scoreProduct({ trend_index: 50 }))
    expect(faltantes[0].key).toBe('ad_age_days')
    expect(faltantes[0].share).toBeGreaterThan(faltantes[1].share)
  })

  it('no lista lo que ya está cargado', () => {
    const faltantes = missingMetrics(scoreProduct({ ad_age_days: 30 }))
    expect(faltantes.map((f) => f.key)).not.toContain('ad_age_days')
  })

  it('marca cuáles puede cargar una persona a mano', () => {
    const faltantes = missingMetrics(scoreProduct({}))
    expect(faltantes.find((f) => f.key === 'ad_age_days')?.manual).toBe(true)
    // La rotación la calcula el sistema al escanear: ofrecerla en el formulario
    // manual sería invitar a inventar un número.
    expect(faltantes.find((f) => f.key === 'stock_velocity')?.manual).toBe(false)
  })
})

describe('research · los números se leen en español', () => {
  it('pone la unidad y pluraliza', () => {
    expect(formatMetric('ad_age_days', 1)).toBe('1 día')
    expect(formatMetric('ad_age_days', 24)).toBe('24 días')
    expect(formatMetric('advertiser_count', 8)).toBe('8 tiendas')
  })

  it('pluraliza la primera palabra en unidades compuestas', () => {
    expect(formatMetric('stock_velocity', 4.25)).toBe('4.3 unidades/día')
    expect(formatMetric('stock_velocity', 1)).toBe('1 unidad/día')
  })

  it('los índices sin unidad salen pelados y los porcentajes con signo', () => {
    expect(formatMetric('trend_index', 70)).toBe('70')
    expect(formatMetric('own_delivery_rate', 82)).toBe('82%')
  })

  it('una métrica desconocida no revienta', () => {
    expect(formatMetric('inventada_por_el_cliente', 12)).toBe('12')
  })
})

describe('research · una fuente apagada no cuenta', () => {
  it('el motor pondera por la confianza que recibe', () => {
    // El filtrado de fuentes apagadas vive en `rescoreCandidate`, que descarta
    // sus señales antes de puntuar. Esto fija la otra mitad del contrato.
    const plena = scoreProduct(
      { ad_age_days: 30 },
      { signalSources: { ad_age_days: 'manual' }, sourceTrust: { manual: 1 } },
    )
    const aMedias = scoreProduct(
      { ad_age_days: 30 },
      { signalSources: { ad_age_days: 'manual' }, sourceTrust: { manual: 0.5 } },
    )
    expect(aMedias.score).toBeLessThan(plena.score)
  })
})

describe('creative · con foto propia se ordena quitar el fondo', () => {
  const base = {
    productName: 'Lámpara de luna 3D',
    country: 'MX',
    language: 'es-MX',
    palette: 'crema',
  }

  it('pide extraer el producto y descartar el fondo original', () => {
    // Sin esta orden el modelo trata la referencia como una edición y conserva
    // la mesa, la mano y la marca de agua de la foto del proveedor: sale la
    // misma foto con otra luz, que es justo lo que parecía «no funciona».
    const prompt = PRESETS.find((p) => p.key === 'studio_clean')!.prompt({
      ...base,
      hasReference: true,
    })
    expect(prompt).toMatch(/descarta por completo el fondo original/)
    expect(prompt).toMatch(/marca de agua/)
    expect(prompt).toMatch(/Recorta por la silueta real/)
  })

  it('no inventa un recorte cuando no hay foto de referencia', () => {
    const prompt = PRESETS.find((p) => p.key === 'studio_clean')!.prompt({
      ...base,
      hasReference: false,
    })
    expect(prompt).not.toMatch(/descarta por completo el fondo original/)
    expect(prompt).toMatch(/Lámpara de luna 3D/)
  })

  it('limpiar es quitar suciedad, nunca rediseñar el objeto', () => {
    for (const preset of PRESETS) {
      const prompt = preset.prompt({ ...base, hasReference: true })
      expect(prompt).toMatch(/no cambies su forma, color, proporciones/)
    }
  })
})

describe('creative · nunca sustituir el modelo en silencio', () => {
  const original = process.env.AI_PROVIDER_MODE
  afterEach(() => {
    process.env.AI_PROVIDER_MODE = original
  })

  it('en modo simulado, pedir un modelo real falla en vez de devolver el marcador', () => {
    // La web y el worker son procesos distintos con copias distintas del
    // entorno. Sustituir en silencio hacía que la pantalla anunciara «Nano
    // Banana» y el worker guardara un marcador como generación exitosa.
    process.env.AI_PROVIDER_MODE = 'mock'
    expect(() => imageProvider('gemini')).toThrow(/modo simulado/)
    expect(() => imageProvider('openai')).toThrow(/reinicia TAMBIÉN el worker/)
  })

  it('el simulado sí corre cuando se pide por su nombre', () => {
    process.env.AI_PROVIDER_MODE = 'mock'
    expect(imageProvider('mock').key).toBe('mock')
  })

  it('en modo real devuelve el proveedor pedido', () => {
    process.env.AI_PROVIDER_MODE = 'live'
    expect(imageProvider('gemini').key).toBe('gemini')
    expect(imageProvider('openai').key).toBe('openai')
  })

  it('un proveedor inventado no cae al simulado', () => {
    process.env.AI_PROVIDER_MODE = 'live'
    expect(() => imageProvider('inventado')).toThrow(/desconocido/)
  })
})

describe('meta · la jerarquía se lee de la Graph API', () => {
  const client = new MetaClient({ accessToken: 'x' })

  // Se sustituye `fetch` para no llamar a Meta: lo que se prueba es que el
  // cliente agote la paginación y normalice, no la red.
  const respond = (pages: Record<string, unknown>[]) => {
    let i = 0
    globalThis.fetch = (async () => ({
      ok: true,
      json: async () => pages[Math.min(i++, pages.length - 1)],
    })) as unknown as typeof fetch
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sigue el cursor hasta agotar las páginas', async () => {
    // Una cuenta con muchas campañas devuelve la primera página y un cursor.
    // Quedarse ahí pierde campañas en silencio: sin error y sin aviso.
    respond([
      { data: [{ id: '1', name: 'Uno' }], paging: { cursors: { after: 'A' }, next: 'url' } },
      { data: [{ id: '2', name: 'Dos' }], paging: { cursors: { after: 'B' } } },
    ])
    const campaigns = await client.campaigns('act_1')
    expect(campaigns.map((c) => c.externalId)).toEqual(['1', '2'])
  })

  it('no confunde el cursor de la última página con otra más', async () => {
    // `after` viene SIEMPRE, también en la última página. Sólo `next` dice que
    // hay siguiente; mirar `after` daría un bucle infinito.
    respond([{ data: [{ id: '1', name: 'Uno' }], paging: { cursors: { after: 'A' } } }])
    expect(await client.campaigns('act_1')).toHaveLength(1)
  })

  it('descarta conjuntos y anuncios huérfanos en vez de inventarles padre', async () => {
    respond([{ data: [{ id: 's1', name: 'Sin campaña' }] }])
    expect(await client.adSets('act_1')).toEqual([])

    respond([{ data: [{ id: 'a1', name: 'Sin conjunto' }] }])
    expect(await client.ads('act_1')).toEqual([])
  })

  it('el presupuesto diario ya viene en centavos y no se vuelve a multiplicar', async () => {
    respond([
      { data: [{ id: 's1', name: 'Conjunto', campaign_id: 'c1', daily_budget: '15000' }] },
    ])
    const [adSet] = await client.adSets('act_1')
    expect(adSet.dailyBudgetCents).toBe(15_000)
  })

  it('un nombre ausente cae al id en vez de quedar vacío', async () => {
    respond([{ data: [{ id: '120250784695300481' }] }])
    expect((await client.campaigns('act_1'))[0].name).toBe('120250784695300481')
  })
})

describe('creative · instrucción libre', () => {
  const base = {
    productName: 'Cepillo para perros',
    country: 'MX',
    language: 'es-MX',
    hasReference: true,
  }

  it('conserva la instrucción de la persona', () => {
    const { prompt } = buildFreePrompt({
      ...base,
      instruction: 'Ponlo sobre mármol blanco con una planta detrás',
    })
    expect(prompt).toContain('Ponlo sobre mármol blanco con una planta detrás')
  })

  it('los guardarraíles van SIEMPRE, aunque la instrucción no los pida', () => {
    // Son lo que hace que la imagen sirva para vender. Dejarlos al criterio de
    // quien escribe es cómo se acaba con el fondo del catálogo intacto.
    const { prompt } = buildFreePrompt({ ...base, instruction: 'hazlo bonito' })
    expect(prompt).toMatch(/descarta por completo el fondo original/)
    expect(prompt).toMatch(/no cambies su forma, color, proporciones/)
    expect(prompt).toMatch(/1:1, 4:5 y 9:16/)
  })

  it('limpia las promesas que hacen que Meta rechace el anuncio, y avisa', () => {
    // Antes los textos venían de campos acotados; ahora el texto es libre, así
    // que esta es la única barrera antes de una cuenta restringida.
    const { prompt, warnings } = buildFreePrompt({
      ...base,
      instruction: 'Di que cura la artritis con resultados garantizados',
    })
    expect(prompt.toLowerCase()).not.toContain('cura la artritis')
    expect(warnings.join(' ')).toMatch(/Se quitó de tu instrucción/)
  })

  it('sin referencia no pide un recorte que no puede hacer', () => {
    const { prompt } = buildFreePrompt({ ...base, hasReference: false, instruction: 'en estudio' })
    expect(prompt).not.toMatch(/descarta por completo el fondo original/)
    expect(prompt).toContain('Cepillo para perros')
  })

  it('una instrucción que queda vacía tras limpiar no genera un prompt roto', () => {
    const { prompt, warnings } = buildFreePrompt({ ...base, instruction: '   ' })
    expect(prompt).toContain('Cepillo para perros')
    expect(warnings.join(' ')).toMatch(/quedó vacía/)
  })
})

describe('creative · el texto dentro de la imagen se exige bien escrito', () => {
  it('pide ortografía y acentos correctos, y menos texto antes que peor texto', () => {
    // Los modelos de imagen alucinan letras: «ENVIÓ GRATIS» por «ENVÍO GRATIS».
    // En un creativo con precio eso no es un defecto estético, es una pieza que
    // no se puede publicar.
    const { prompt } = buildFreePrompt({
      instruction: 'Añade el titular ENVÍO GRATIS y el precio $599',
      productName: 'Cepillo',
      country: 'MX',
      language: 'es-MX',
      hasReference: true,
    })
    expect(prompt).toMatch(/ortografía y los acentos correctos/)
    expect(prompt).toMatch(/nada de letras inventadas/)
    expect(prompt).toMatch(/pon menos, nunca peor escrito/)
  })
})

describe('research · estudio de producto', () => {
  const base = { nombre: 'Faja moldeadora', pais: 'México', tieneFoto: false }

  it('pide escepticismo, no entusiasmo', () => {
    // «Analiza este producto» a secas produce entusiasmo genérico. Lo útil es
    // lo que va a salir mal.
    const prompt = buildStudyPrompt(base)
    expect(prompt).toMatch(/con escepticismo/)
    expect(prompt).toMatch(/NO es animar/)
    expect(prompt).toMatch(/veredicto por defecto ante la duda es CON_CUIDADO/)
  })

  it('nombra las categorías que Meta castiga', () => {
    const prompt = buildStudyPrompt(base)
    expect(prompt).toMatch(/estética corporal/)
    expect(prompt).toMatch(/contra entrega/)
  })

  it('ancla el precio en tu costo real cuando se conoce', () => {
    expect(buildStudyPrompt({ ...base, costoCents: 12_500 })).toMatch(/125\.00 MXN/)
    expect(buildStudyPrompt(base)).toMatch(/No se conoce el costo/)
  })

  it('rechaza una respuesta sin veredicto válido en vez de mostrar basura', () => {
    expect(parseStudy({ resumen: 'algo', veredicto: 'GENIAL' })).toBeNull()
    expect(parseStudy({ veredicto: 'BUENO' })).toBeNull()
    expect(parseStudy(null)).toBeNull()
    expect(parseStudy('texto')).toBeNull()
  })

  it('sanea un rango de precio invertido o negativo', () => {
    // Un máximo menor que el mínimo es un modelo confundido, no un precio: se
    // muestra vacío antes que al revés.
    const study = parseStudy({
      resumen: 'x',
      veredicto: 'BUENO',
      precio: { minMxn: 500, maxMxn: 100 },
    })
    expect(study?.precio.maxMxn).toBe(0)
    expect(parseStudy({ resumen: 'x', veredicto: 'BUENO', precio: { minMxn: -9 } })?.precio.minMxn).toBe(0)
  })

  it('descarta riesgos sin título y normaliza una gravedad inventada', () => {
    const study = parseStudy({
      resumen: 'x',
      veredicto: 'CON_CUIDADO',
      riesgos: [
        { titulo: '', detalle: 'sin título' },
        { titulo: 'Real', detalle: 'ok', gravedad: 'catastrófica' },
      ],
    })
    expect(study?.riesgos).toHaveLength(1)
    expect(study?.riesgos[0].gravedad).toBe('media')
  })
})
