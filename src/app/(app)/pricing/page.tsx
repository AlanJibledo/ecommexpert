import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { can } from '@/core/rbac'
import { registry } from '@/modules'
import { quoteDefaultsFor } from '@/modules/pricing/module'
import { PageHeader } from '@/ui/table'
import { Quoter } from './quoter'

/**
 * Cotizador.
 *
 * Los supuestos se calculan en el servidor a partir de datos reales de la
 * organización; a partir de ahí el cálculo es local e instantáneo.
 */
export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ producto?: string }>
}) {
  const session = await requirePageAccess('pricing.view')
  const showMargins = can(registry, session.actor.role, 'pricing.margins')
  const { producto } = await searchParams

  const [defaults, products] = await Promise.all([
    quoteDefaultsFor(session.org.id, producto),
    db.product.findMany({
      where: { orgId: session.org.id, active: true },
      orderBy: { name: 'asc' },
      take: 300,
      select: { id: true, name: true, costCents: true },
    }),
  ])

  const { provenance, ...initial } = defaults

  return (
    <>
      <PageHeader
        title="Cotizador"
        subtitle="En cuánto vender, despejado del margen que quieres y de lo que de verdad cuesta entregar"
      />
      <Quoter
        initial={initial}
        provenance={provenance}
        products={products}
        selectedProductId={producto}
        showMargins={showMargins}
      />
    </>
  )
}
