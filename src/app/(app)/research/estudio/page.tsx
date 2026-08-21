import { db } from '@/core/db'
import { requirePageAccess } from '@/lib/session'
import { PageHeader } from '@/ui/table'
import { StudyForm } from './form'

/**
 * Estudio rápido de producto.
 *
 * Sustituye a veinte perillas de configuración por tres campos. Lo que se
 * pierde —afinar pesos— nadie lo hacía; lo que se gana es poder descartar
 * quince productos en una tarde.
 */
export default async function EstudioPage() {
  const session = await requirePageAccess('research.manage')

  const conCosto = await db.product.count({
    where: { orgId: session.org.id, costCents: { not: null } },
  })

  return (
    <>
      <PageHeader
        title="Estudiar un producto"
        subtitle="Dime qué producto traes y te digo qué puede salir mal antes de que gastes"
      />
      <StudyForm costsKnown={conCosto > 0} />
    </>
  )
}
