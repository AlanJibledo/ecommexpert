import {
  ArrowClockwise,
  ArrowLeft,
  Binoculars,
  Broadcast,
  Calculator,
  CaretLeft,
  CaretRight,
  Check,
  Columns,
  DownloadSimple,
  FilmSlate,
  FunnelSimple,
  Info,
  MagnifyingGlass,
  Plus,
  Pulse,
  Trash,
  ImagesSquare,
  MegaphoneSimple,
  MoonStars,
  Package,
  ShoppingCartSimple,
  SignOut,
  Sparkle,
  SlidersHorizontal,
  SquaresFour,
  Sun,
  TrendUp,
  Truck,
} from '@phosphor-icons/react/dist/ssr'
import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react/dist/lib/types'

/**
 * Iconografía: Phosphor, en peso `regular` por defecto y `fill` cuando el
 * elemento está activo.
 *
 * Se eligió sobre el set anterior por una razón concreta: Phosphor publica el
 * mismo icono en seis pesos, así que el estado activo de la navegación puede
 * comunicarse con el propio icono —de contorno a sólido— en vez de con un
 * fondo de color. Menos ruido, mejor señal.
 *
 * Se importa desde `/dist/ssr` para que sean componentes de servidor: sin esa
 * ruta, cada icono arrastraría el runtime de cliente a páginas que no lo
 * necesitan.
 */
const ICONS: Record<string, PhosphorIcon> = {
  SquaresFour,
  Broadcast,
  Calculator,
  CaretLeft,
  CaretRight,
  Check,
  Columns,
  DownloadSimple,
  FilmSlate,
  FunnelSimple,
  Info,
  MagnifyingGlass,
  Plus,
  Pulse,
  Trash,
  TrendUp,
  ArrowLeft,
  MegaphoneSimple,
  Sparkle,
  ImagesSquare,
  Binoculars,
  Package,
  Truck,
  ShoppingCartSimple,
  SlidersHorizontal,
  SignOut,
  ArrowClockwise,
  Sun,
  MoonStars,
}

export type { IconWeight }

export function Icon({
  name,
  className,
  weight = 'regular',
}: {
  name: string
  className?: string
  weight?: IconWeight
}) {
  const Glyph = ICONS[name] ?? SquaresFour
  return <Glyph className={className} weight={weight} aria-hidden />
}
