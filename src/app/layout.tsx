import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { IBM_Plex_Mono, Instrument_Sans } from 'next/font/google'
import './globals.css'

/**
 * Tipografía: una sans de interfaz y una monoespaciada para las cifras.
 *
 * Instrument Sans tiene una caja alta compacta y formas algo estrechas: rinde
 * bien en etiquetas densas sin verse como la sans genérica de todos los
 * paneles. IBM Plex Mono se reserva para números, códigos y rótulos en
 * versalitas — en una cabina de operación las cifras se comparan en columna, y
 * ahí una tabular gana siempre.
 */
const sans = Instrument_Sans({
  variable: '--font-instrument',
  subsets: ['latin'],
  display: 'swap',
})

const mono = IBM_Plex_Mono({
  variable: '--font-plex-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'E-CommExpert',
  description:
    'Cabina de operación para dropshipping: creativos, campañas, logística y rentabilidad real.',
}

/** Nombre de la cookie que guarda el tema. Lo comparten servidor e interruptor. */
export const THEME_COOKIE = 'ecx-theme'

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  /**
   * El tema se resuelve en el SERVIDOR, desde una cookie.
   *
   * La versión anterior usaba un script en línea que leía `localStorage` antes
   * del primer pintado. Funcionaba, pero React 19 avisa —con razón— de que un
   * `<script>` dentro del árbol de componentes no se ejecuta en las
   * navegaciones de cliente, y `next/script` no lo arregla porque sigue siendo
   * un script en el árbol.
   *
   * Con la cookie el HTML ya sale con el tema puesto: cero destello, cero
   * script y cero aviso. Y el servidor sabe qué está viendo el usuario, que es
   * como debió ser desde el principio.
   */
  const theme = (await cookies()).get(THEME_COOKIE)?.value === 'dark' ? 'dark' : 'light'

  return (
    <html
      lang="es"
      data-theme={theme}
      className={`${sans.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      {/*
        `suppressHydrationWarning` en <html> y <body>, y sólo ahí: las
        extensiones del navegador —gestores de contraseñas, grabadores de
        sesión, traductores— inyectan atributos en estos dos nodos antes de que
        React hidrate. No se propaga a los hijos, así que una discrepancia real
        dentro de la aplicación sigue avisando.
      */}
      <body className="min-h-full font-sans text-ink antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}
