import { db } from '@/core/db'

/**
 * Tope de gasto por organización.
 *
 * En un SaaS donde el cliente pone su propia llave de OpenAI, un bug en un lote
 * puede quemarle cientos de dólares en minutos y la culpa es nuestra. Todo
 * generador debe pedir permiso ANTES de llamar al proveedor y registrar el
 * costo DESPUÉS.
 *
 * Heredado de raptor (budget.js/cost.js), ahora por organización y persistido.
 */

export class SpendCapReached extends Error {
  constructor(
    public readonly spentCents: number,
    public readonly capCents: number,
  ) {
    super(
      `Tope de gasto diario alcanzado: $${(spentCents / 100).toFixed(2)} de $${(capCents / 100).toFixed(2)}. ` +
        'Súbelo en Configuración → Gasto o espera al reinicio de mañana.',
    )
    this.name = 'SpendCapReached'
  }
}

function startOfToday(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export async function spentTodayCents(orgId: string): Promise<number> {
  const result = await db.usageRecord.aggregate({
    where: { orgId, createdAt: { gte: startOfToday() } },
    _sum: { costCents: true },
  })
  return result._sum.costCents ?? 0
}

export async function dailyCapCents(orgId: string): Promise<number> {
  const setting = await db.orgSetting.findUnique({
    where: { orgId_key: { orgId, key: 'spend.dailyCapCents' } },
  })
  if (setting && typeof setting.value === 'number') return setting.value
  return Number(process.env.DEFAULT_DAILY_SPEND_CAP_CENTS ?? '500')
}

/**
 * Verifica que quepa un gasto estimado. Se llama ANTES de pegarle al proveedor.
 * Un cap de 0 significa "sin tope" — decisión explícita del dueño, no default.
 */
export async function assertBudget(orgId: string, estimatedCents: number): Promise<void> {
  const cap = await dailyCapCents(orgId)
  if (cap <= 0) return
  const spent = await spentTodayCents(orgId)
  if (spent + estimatedCents > cap) throw new SpendCapReached(spent, cap)
}

export async function recordUsage(params: {
  orgId: string
  moduleId: string
  provider: string
  model?: string
  units?: number
  costCents: number
  refType?: string
  refId?: string
}): Promise<void> {
  await db.usageRecord.create({
    data: {
      orgId: params.orgId,
      moduleId: params.moduleId,
      provider: params.provider,
      model: params.model ?? null,
      units: params.units ?? 1,
      costCents: params.costCents,
      refType: params.refType ?? null,
      refId: params.refId ?? null,
    },
  })
}
