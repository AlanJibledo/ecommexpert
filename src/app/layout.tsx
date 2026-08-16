import type { Metadata } from 'next'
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

/**
 * Aplica el tema guardado ANTES del primer pintado.
 *
 * Sin esto, quien elige oscuro ve un destello blanco en cada carga. Es un
 * script mínimo y síncrono a propósito: cualquier solución en React llega
 * demasiado tarde.
 */
const themeScript = `
(function () {
  try {
    var saved = localStorage.getItem('ecx-theme');
    var theme = saved || 'light';
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();
`

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    /**
     * `suppressHydrationWarning` en <html> y <body>, y sólo ahí.
     *
     * Dos cosas tocan estos elementos antes de que React hidrate:
     *   · El script del tema, que escribe `data-theme` para evitar el destello.
     *   · Las extensiones del navegador —gestores de contraseñas, grabadores de
     *     sesión, traductores— que inyectan sus propios atributos.
     *
     * En ambos casos la discrepancia es real pero inofensiva, y no hay forma de
     * evitarla desde el código. La supresión se aplica ÚNICAMENTE al atributo de
     * estos dos nodos: no se propaga a los hijos, así que una discrepancia de
     * verdad dentro de la aplicación sigue avisando.
     */
    <html
      lang="es"
      data-theme="light"
      className={`${sans.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full font-sans text-ink antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}
