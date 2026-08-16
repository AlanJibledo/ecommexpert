import bcrypt from 'bcryptjs'

/**
 * bcrypt con coste 12: ~250ms por hash en un Mac M-series. Suficientemente
 * lento para que un ataque de diccionario no valga la pena, suficientemente
 * rápido para no bloquear un login.
 */
const COST = 12

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST)
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

/**
 * Reglas mínimas. Deliberadamente no exige símbolos raros: la longitud aporta
 * mucha más entropía que obligar a poner un "!" al final.
 */
export function passwordProblems(plain: string): string[] {
  const problems: string[] = []
  if (plain.length < 10) problems.push('Debe tener al menos 10 caracteres.')
  if (!/[a-zA-Z]/.test(plain)) problems.push('Debe incluir al menos una letra.')
  if (!/[0-9]/.test(plain)) problems.push('Debe incluir al menos un número.')
  return problems
}
