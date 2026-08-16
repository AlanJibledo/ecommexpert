'use server'

import { revalidatePath } from 'next/cache'
import { requirePermission } from '@/lib/session'
import { saveColumnPreference } from './columns'

/** Guarda qué columnas quiere ver ESTA persona en la tabla de campañas. */
export async function updateColumns(columns: string[]): Promise<void> {
  const session = await requirePermission('meta.view')
  await saveColumnPreference(session.user.id, session.org.id, columns)
  revalidatePath('/meta')
}
