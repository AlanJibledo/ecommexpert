import { ModuleRegistry } from '@/core/registry/registry'
import { creativeModule } from './creative/module'
import { dropiModule } from './dropi/module'
import { funnelishModule } from './funnelish/module'
import { intelligenceModule } from './intelligence/module'
import { metaAdsModule } from './meta-ads/module'
import { pricingModule } from './pricing/module'
import { researchModule } from './research/module'

/**
 * Raíz de composición: la ÚNICA lista de módulos del sistema.
 *
 * Agregar un departamento o un conector nuevo son dos líneas: el import y la
 * entrada en este arreglo. El sidebar, la pantalla de Configuración, los
 * permisos y los jobs periódicos salen solos del manifiesto.
 *
 * El kernel (`src/core`) no importa nada de aquí: la dependencia va en un solo
 * sentido y el validador de fronteras lo verifica en CI.
 */
export const registry = new ModuleRegistry([
  intelligenceModule,
  metaAdsModule,
  creativeModule,
  researchModule,
  dropiModule,
  pricingModule,
  funnelishModule,
])

export {
  creativeModule,
  dropiModule,
  funnelishModule,
  intelligenceModule,
  metaAdsModule,
  pricingModule,
  researchModule,
}
