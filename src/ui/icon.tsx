import {
  Images,
  LayoutDashboard,
  Megaphone,
  Package,
  Radar,
  Settings,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Truck,
  type LucideIcon,
} from 'lucide-react'

/**
 * Mapa explícito de iconos.
 *
 * Los manifiestos declaran el icono por nombre (string), pero importar por
 * nombre en tiempo de ejecución arrastraría toda la librería al bundle. Este
 * mapa mantiene el manifiesto declarativo y el bundle chico; si un módulo pide
 * un icono que no está aquí, cae en uno neutro en vez de romper la navegación.
 */
const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  TrendingUp,
  Megaphone,
  Sparkles,
  Images,
  Radar,
  Package,
  Truck,
  ShoppingCart,
  Settings,
}

export function Icon({ name, className }: { name: string; className?: string }) {
  const Component = ICONS[name] ?? LayoutDashboard
  return <Component className={className} aria-hidden />
}
