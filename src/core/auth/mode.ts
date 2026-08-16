/**
 * Modo de autenticación.
 *
 * `single-user` salta el inicio de sesión y resuelve siempre al dueño de la
 * organización. Existe para trabajar solo, en local, sin escribir una
 * contraseña cada vez.
 *
 * NO se borró nada de la autenticación ni del RBAC: siguen intactos y se
 * reactivan poniendo `AUTH_MODE=multi-user`. Borrarlos habría sido tirar la
 * pieza que este producto necesita el día que entre la segunda persona.
 *
 * ── La salvaguarda ─────────────────────────────────────────────────────────
 *
 * En modo de un solo usuario CUALQUIERA que llegue a la URL entra como dueño:
 * ve la bóveda de credenciales, los márgenes y la facturación. En localhost eso
 * es una comodidad; expuesto a internet es una filtración.
 *
 * Por eso arrancar en producción con este modo es un error duro, no un aviso.
 * Para el caso legítimo —una demo detrás de una VPN— existe la vía explícita
 * `ALLOW_SINGLE_USER_IN_PRODUCTION=yes-i-know`, que obliga a escribir que sabes
 * lo que haces.
 */

export type AuthMode = 'single-user' | 'multi-user'

export function authMode(): AuthMode {
  const mode = process.env.AUTH_MODE === 'multi-user' ? 'multi-user' : 'single-user'

  // Durante el build no hay nadie a quien exponer: la comprobación reventaría
  // la compilación sin protegerte de nada. El guardia vigila al servidor en
  // marcha, que es donde vive el riesgo.
  const building = process.env.NEXT_PHASE === 'phase-production-build'

  if (mode === 'single-user' && process.env.NODE_ENV === 'production' && !building) {
    if (process.env.ALLOW_SINGLE_USER_IN_PRODUCTION !== 'yes-i-know') {
      throw new Error(
        'AUTH_MODE=single-user en producción deja la aplicación abierta: cualquiera que llegue a la URL ' +
          'entra como dueño y ve la bóveda de credenciales. Pon AUTH_MODE=multi-user, o —si de verdad ' +
          'está detrás de una VPN— ALLOW_SINGLE_USER_IN_PRODUCTION=yes-i-know.',
      )
    }
  }

  return mode
}

export function isSingleUserMode(): boolean {
  return authMode() === 'single-user'
}
