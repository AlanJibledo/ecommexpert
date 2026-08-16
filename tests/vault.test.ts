import { beforeEach, describe, expect, it } from 'vitest'
import { hintOf, open, safeEqual, seal, VaultKeyError } from '@/core/credentials/vault'

/**
 * La bóveda guarda las llaves de API de los clientes. Estas pruebas verifican
 * las tres propiedades que importan: que el ciclo sea reversible, que un
 * ciphertext alterado NO se descifre en silencio, y que una llave maestra mal
 * puesta falle ruidosamente en vez de cifrar con algo débil.
 */

const VALID_KEY = Buffer.alloc(32, 7).toString('base64')

beforeEach(() => {
  process.env.CREDENTIALS_MASTER_KEY = VALID_KEY
  process.env.CREDENTIALS_KEY_VERSION = '1'
})

describe('seal / open', () => {
  it('devuelve exactamente lo que se guardó', () => {
    const secret = JSON.stringify({ apiKey: 'sk-proj-abc123', imageModel: 'gpt-image-1' })
    expect(open(seal(secret))).toBe(secret)
  })

  it('produce un ciphertext distinto cada vez, aunque el secreto sea el mismo', () => {
    // Si dos secretos iguales produjeran el mismo ciphertext, quien mirara la
    // base sabría qué clientes comparten llave. El IV aleatorio lo impide.
    const a = seal('mismo-secreto')
    const b = seal('mismo-secreto')
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false)
    expect(a.iv.equals(b.iv)).toBe(false)
  })

  it('rechaza un ciphertext alterado en vez de devolver basura', () => {
    const sealed = seal('sk-proj-abc123')
    sealed.ciphertext[0] ^= 0xff
    expect(() => open(sealed)).toThrow()
  })

  it('rechaza un authTag alterado', () => {
    const sealed = seal('sk-proj-abc123')
    sealed.authTag[0] ^= 0xff
    expect(() => open(sealed)).toThrow()
  })

  it('no descifra con otra llave maestra', () => {
    const sealed = seal('sk-proj-abc123')
    process.env.CREDENTIALS_MASTER_KEY = Buffer.alloc(32, 9).toString('base64')
    expect(() => open(sealed)).toThrow()
  })

  it('guarda la versión de llave para poder rotarla después', () => {
    process.env.CREDENTIALS_KEY_VERSION = '3'
    expect(seal('x').keyVersion).toBe(3)
  })
})

describe('llave maestra mal configurada', () => {
  it('falla si no existe', () => {
    delete process.env.CREDENTIALS_MASTER_KEY
    expect(() => seal('x')).toThrow(VaultKeyError)
  })

  it('falla si no mide 32 bytes', () => {
    process.env.CREDENTIALS_MASTER_KEY = Buffer.alloc(16, 1).toString('base64')
    expect(() => seal('x')).toThrow(/32 bytes/)
  })
})

describe('hintOf', () => {
  it('muestra sólo los últimos cuatro caracteres', () => {
    expect(hintOf('sk-proj-abcdef1234')).toBe('••••1234')
  })

  it('no revela nada de un secreto muy corto', () => {
    expect(hintOf('ab')).toBe('••••')
  })
})

describe('safeEqual', () => {
  it('compara correctamente', () => {
    expect(safeEqual('firma-a', 'firma-a')).toBe(true)
    expect(safeEqual('firma-a', 'firma-b')).toBe(false)
  })

  it('no revienta con longitudes distintas', () => {
    expect(safeEqual('corta', 'una-firma-mucho-mas-larga')).toBe(false)
  })
})
