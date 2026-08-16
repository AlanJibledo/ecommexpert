import type { PaymentMode, ShipmentStatus } from '@/generated/prisma/enums'

/**
 * Forma de los filtros y su lectura desde la URL.
 *
 * Vive separado de `data.ts` a propósito: los componentes de cliente necesitan
 * estas constantes, y `data.ts` importa la base de datos. Un import de valor
 * desde el cliente hacia ese módulo arrastra el driver de Postgres al
 * navegador — el build lo caza, pero cuesta media hora entender por qué.
 */

export const PAGE_SIZES = [25, 50, 100] as const
export type PageSize = (typeof PAGE_SIZES)[number]

export interface OrderFilters {
  /** Texto libre: id de orden, cliente, teléfono, guía, ciudad o producto. */
  q?: string
  status?: ShipmentStatus | 'SIN_GUIA'
  paymentMode?: PaymentMode
  /** Días hacia atrás. */
  days: number
  page: number
  pageSize: PageSize
}

export function parseOrderFilters(params: Record<string, string | undefined>): OrderFilters {
  const days = Number(params.dias)
  const page = Number(params.pagina)
  const pageSize = Number(params.tam)

  return {
    q: params.q?.trim() || undefined,
    status: (params.estado as OrderFilters['status']) || undefined,
    paymentMode: (params.cobro as PaymentMode) || undefined,
    days: [7, 30, 90, 365].includes(days) ? days : 30,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(pageSize) ? (pageSize as PageSize) : 25,
  }
}
