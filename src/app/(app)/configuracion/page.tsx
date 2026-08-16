import { requireSession } from '@/lib/session'
import { credentialSummaries } from '@/core/credentials/service'
import { registry } from '@/modules'
import { Note, Section, Tag } from '@/ui/primitives'
import { PageHeader } from '@/ui/table'
import { CredentialCard } from './credential-card'

/**
 * Configuración → Conexiones.
 *
 * Esta pantalla NO tiene una sola referencia a OpenAI, Meta, Dropi o Funnelish.
 * Recorre `registry.credentials()` y dibuja lo que cada módulo declaró. Un
 * conector nuevo aparece aquí con sus campos, su validación, su enlace de
 * documentación y su botón de probar conexión — sin tocar este archivo. Era el
 * requisito central del sistema y así se cumple.
 */
export default async function ConfiguracionPage() {
  const session = await requireSession()
  const canManage = session.actor.role === 'OWNER' || session.actor.role === 'ADMIN'

  const summaries = await credentialSummaries(registry, session.org.id)
  const appUrl = process.env.APP_URL ?? 'http://localhost:3000'

  const byModule = registry.all().map((module) => ({
    module,
    credentials: summaries.filter((c) => c.moduleId === module.id),
  }))

  const configured = summaries.filter((c) => c.status === 'OK').length
  const broken = summaries.filter((c) => c.status === 'INVALID' || c.status === 'EXPIRED')

  return (
    <>
      <PageHeader
        title="Configuración"
        subtitle={`Pega aquí las llaves de cada herramienta · ${configured} de ${summaries.length} conexiones verificadas`}
        actions={
          !canManage ? <Tag tone="caution">Sólo lectura para tu rol</Tag> : undefined
        }
      />

      {broken.length > 0 && (
        <div className="mb-10 max-w-2xl space-y-2">
          <h2 className="eyebrow">Conexiones con problemas</h2>
          {broken.map((c) => (
            <Note key={c.key} tone="negative">
              <span className="font-medium">{c.label}</span> — {c.lastError ?? 'sin detalle'}
            </Note>
          ))}
        </div>
      )}

      <div className="space-y-12">
        {byModule.map(({ module, credentials }, moduleIndex) => {
          if (!credentials.length) return null
          return (
            <Section
              key={module.id}
              // El departamento no se repite aquí: ya lo dice el sidebar, y el
              // propio nombre del módulo lo lleva ("Marketing · Meta Ads").
              title={
                <span className="flex items-center gap-2.5">
                  {module.label}
                  {module.experimental && <Tag tone="caution">Experimental</Tag>}
                </span>
              }
              index={moduleIndex}
            >
              <div className="grid gap-5 lg:grid-cols-2">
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
            </Section>
          )
        })}
      </div>

      <div className="mt-14 max-w-2xl border-t border-rule pt-6">
        <h2 className="eyebrow mb-3">Cómo se guardan tus llaves</h2>
        <ul className="space-y-2 text-[13px] leading-relaxed text-ink-2">
          <li>
            Se cifran con AES-256-GCM antes de tocar la base de datos, con una llave maestra que
            vive fuera de ella.
          </li>
          <li>
            Nunca vuelven al navegador: sólo ves los últimos cuatro caracteres y el estado de la
            última verificación.
          </li>
          <li>Cada cambio queda registrado en la bitácora con quién y cuándo — el valor, nunca.</li>
        </ul>
      </div>
    </>
  )
}
