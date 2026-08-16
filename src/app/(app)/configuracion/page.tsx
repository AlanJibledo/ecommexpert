import { requireSession } from '@/lib/session'
import { credentialSummaries } from '@/core/credentials/service'
import { DEPARTMENT_LABEL } from '@/core/registry/registry'
import { registry } from '@/modules'
import { Badge, Card } from '@/ui/primitives'
import { CredentialCard } from './credential-card'

/**
 * Configuración → Conexiones.
 *
 * Esta pantalla NO tiene una sola referencia a OpenAI, Meta, Dropi o Funnelish.
 * Recorre `registry.credentials()` y dibuja lo que cada módulo declaró. Agregar
 * un conector nuevo hace que aparezca aquí, con sus campos, su validación, su
 * enlace de documentación y su botón de probar conexión — sin tocar este
 * archivo. Era el requisito central del sistema y así se cumple.
 */
export default async function ConfiguracionPage() {
  const session = await requireSession()
  const canManage = session.actor.role === 'OWNER' || session.actor.role === 'ADMIN'

  const summaries = await credentialSummaries(registry, session.org.id)
  const appUrl = process.env.APP_URL ?? 'http://localhost:3000'

  // Se agrupan por módulo para que el orden de la pantalla siga al del sidebar.
  const byModule = registry.all().map((module) => ({
    module,
    credentials: summaries.filter((c) => c.moduleId === module.id),
  }))

  const configured = summaries.filter((c) => c.status === 'OK').length
  const broken = summaries.filter((c) => c.status === 'INVALID' || c.status === 'EXPIRED')

  return (
    <div className="px-6 py-5">
      <header className="mb-5">
        <h1 className="text-base font-semibold text-ink">Configuración</h1>
        <p className="mt-0.5 text-xs text-ink-faint">
          Pega aquí las llaves de cada herramienta. {configured} de {summaries.length} conexiones
          verificadas.
        </p>
      </header>

      {!canManage && (
        <div className="mb-4">
          <Badge tone="warn">
            Tu rol puede ver estas conexiones pero no modificarlas
          </Badge>
        </div>
      )}

      {broken.length > 0 && (
        <Card
          className="mb-4 border-bad/30"
          title="Conexiones con problemas"
          hint="Mientras estén así, los módulos que dependen de ellas no traen datos."
        >
          <ul className="space-y-1 text-xs text-ink-dim">
            {broken.map((c) => (
              <li key={c.key}>
                <span className="text-ink">{c.label}</span> — {c.lastError ?? 'sin detalle'}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="space-y-6">
        {byModule.map(({ module, credentials }) => {
          if (!credentials.length) return null
          return (
            <div key={module.id}>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-sm font-medium text-ink">{module.label}</h2>
                <span className="text-[10px] uppercase tracking-wider text-ink-faint">
                  {DEPARTMENT_LABEL[module.department]}
                </span>
                {module.experimental && <Badge tone="warn">Experimental</Badge>}
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {credentials.map((credential) => (
                  <CredentialCard
                    key={credential.key}
                    credential={credential}
                    readOnly={!canManage}
                    webhookUrl={
                      module.webhooks?.length
                        ? `${appUrl}/api/webhooks/${module.webhooks[0].slug}/${session.org.id}`
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <Card className="mt-6" title="Cómo se guardan tus llaves">
        <ul className="space-y-1.5 text-xs text-ink-dim">
          <li>
            Se cifran con AES-256-GCM antes de tocar la base de datos, con una llave maestra que
            vive fuera de ella.
          </li>
          <li>
            Nunca vuelven al navegador: sólo ves los últimos cuatro caracteres y el estado de la
            última verificación.
          </li>
          <li>
            Cada cambio queda registrado en la bitácora con quién y cuándo — el valor, nunca.
          </li>
        </ul>
      </Card>
    </div>
  )
}
