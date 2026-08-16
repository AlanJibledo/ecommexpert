import { db } from '@/core/db'
import type { CampaignRow } from './data'

/**
 * Catálogo de columnas de la tabla de campañas.
 *
 * Cada columna trae su EXPLICACIÓN, y no como adorno: la mitad del valor de
 * esta pantalla es que alguien entienda por qué «Compras Meta» y «Entregadas»
 * no coinciden. Una tabla de nueve siglas sin glosario obliga a preguntar.
 *
 * `financial: true` marca las que exponen dinero: se ocultan a quien no tiene
 * el permiso, aunque las tenga elegidas.
 */

export interface ColumnDef {
  key: string
  label: string
  /** Qué es, en una frase que un media buyer entienda. */
  help: string
  align: 'left' | 'right' | 'center'
  financial?: boolean
  /** No se puede quitar: sin ella la fila no se identifica. */
  fixed?: boolean
}

export const META_COLUMNS: ColumnDef[] = [
  {
    key: 'name',
    label: 'Campaña',
    help: 'Nombre en Meta y su identificador.',
    align: 'left',
    fixed: true,
  },
  { key: 'status', label: 'Estado', help: 'Si está activa o pausada en Meta.', align: 'center' },
  {
    key: 'spend',
    label: 'Gasto',
    help: 'Lo que llevas gastado en el periodo. Medido por Meta.',
    align: 'right',
    financial: true,
  },
  {
    key: 'impressions',
    label: 'Impresiones',
    help: 'Cuántas veces se mostró el anuncio.',
    align: 'right',
  },
  {
    key: 'clicks',
    label: 'Clics',
    help: 'Clics en el anuncio.',
    align: 'right',
  },
  {
    key: 'ctr',
    label: 'CTR',
    help: 'Clics entre impresiones. Mide si el creativo llama la atención.',
    align: 'right',
  },
  {
    key: 'cpc',
    label: 'CPC',
    help: 'Cuánto te cuesta cada clic.',
    align: 'right',
    financial: true,
  },
  {
    key: 'purchases',
    label: 'Compras Meta',
    help: 'Compras que cuenta el píxel cuando alguien llena el checkout. NO son ventas cobradas: en contra entrega, muchas de estas nunca se entregan.',
    align: 'right',
  },
  {
    key: 'delivered',
    label: 'Entregadas',
    help: 'Órdenes de esta campaña que de verdad llegaron al cliente y se cobraron. Esta es tu venta real.',
    align: 'right',
  },
  {
    key: 'cpaReported',
    label: 'CPA Meta',
    help: 'Gasto entre las compras del píxel. Es el número optimista.',
    align: 'right',
    financial: true,
  },
  {
    key: 'cpaReal',
    label: 'CPA real',
    help: 'Gasto entre las entregas reales. Es lo que de verdad te costó cada venta cobrada.',
    align: 'right',
    financial: true,
  },
  {
    key: 'roasReported',
    label: 'ROAS Meta',
    help: 'Valor de compra del píxel entre el gasto. El que ves en el Ads Manager.',
    align: 'right',
    financial: true,
  },
  {
    key: 'roasReal',
    label: 'ROAS real',
    help: 'Dinero efectivamente cobrado entre el gasto. El único que puedes gastarte.',
    align: 'right',
    financial: true,
  },
  {
    key: 'gap',
    label: 'Infla',
    help: 'Cuánto exagera el reporte de Meta frente a lo cobrado. Si esto crece, tu problema es de entregas, no de anuncios.',
    align: 'right',
    financial: true,
  },
  {
    key: 'revenue',
    label: 'Ingreso cobrado',
    help: 'Dinero que entró de las órdenes de esta campaña.',
    align: 'right',
    financial: true,
  },
]

/** Lo que se ve si nadie ha elegido nada: lo esencial y la comparación clave. */
export const DEFAULT_COLUMNS = [
  'name',
  'status',
  'spend',
  'ctr',
  'purchases',
  'delivered',
  'cpaReal',
  'roasReported',
  'roasReal',
  'gap',
]

const PREFERENCE_KEY = 'meta.columns'

export async function loadColumnPreference(userId: string, orgId: string): Promise<string[]> {
  const row = await db.userPreference.findUnique({
    where: { userId_orgId_key: { userId, orgId, key: PREFERENCE_KEY } },
  })
  if (!row || !Array.isArray(row.value)) return DEFAULT_COLUMNS

  // Se filtran claves que ya no existen: una preferencia guardada hace meses no
  // debe romper la tabla cuando se retira una columna.
  const known = new Set(META_COLUMNS.map((c) => c.key))
  const chosen = (row.value as unknown[]).filter(
    (k): k is string => typeof k === 'string' && known.has(k),
  )
  return chosen.length > 0 ? chosen : DEFAULT_COLUMNS
}

export async function saveColumnPreference(
  userId: string,
  orgId: string,
  columns: string[],
): Promise<void> {
  const known = new Set(META_COLUMNS.map((c) => c.key))
  const clean = columns.filter((k) => known.has(k))
  // Las fijas siempre entran, aunque el cliente mande una lista sin ellas.
  const fixed = META_COLUMNS.filter((c) => c.fixed).map((c) => c.key)
  const value = [...new Set([...fixed, ...clean])]

  await db.userPreference.upsert({
    where: { userId_orgId_key: { userId, orgId, key: PREFERENCE_KEY } },
    create: { userId, orgId, key: PREFERENCE_KEY, value },
    update: { value },
  })
}

/** Valor de una celda, ya formateado. Un solo lugar para no repetir formato. */
export function cellValue(
  column: string,
  row: CampaignRow,
  fmt: { money: (c: number) => string; percent: (v: number | null, d?: number) => string },
): string {
  switch (column) {
    case 'spend':
      return fmt.money(row.spendCents)
    case 'impressions':
      return row.impressions.toLocaleString('es-MX')
    case 'clicks':
      return row.clicks.toLocaleString('es-MX')
    case 'ctr':
      return fmt.percent(row.ctr, 2)
    case 'cpc':
      return row.cpcCents ? fmt.money(row.cpcCents) : '—'
    case 'purchases':
      return row.purchases.toLocaleString('es-MX')
    case 'delivered':
      return row.deliveredCount.toLocaleString('es-MX')
    case 'cpaReported':
      return row.purchases > 0 ? fmt.money(Math.round(row.spendCents / row.purchases)) : '—'
    case 'cpaReal':
      return row.realCpaCents ? fmt.money(row.realCpaCents) : '—'
    case 'roasReported':
      return row.reportedRoas ? row.reportedRoas.toFixed(2) : '—'
    case 'roasReal':
      return row.realRoas ? row.realRoas.toFixed(2) : '—'
    case 'gap':
      return row.reportedRoas && row.realRoas !== null && row.reportedRoas > 0
        ? fmt.percent((row.reportedRoas - row.realRoas) / row.reportedRoas, 0)
        : '—'
    case 'revenue':
      return fmt.money(row.revenueConfirmedCents)
    default:
      return '—'
  }
}
