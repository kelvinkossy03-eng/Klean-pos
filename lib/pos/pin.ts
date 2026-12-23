import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(pin, salt, KEY_LENGTH)
  return `scrypt$${salt}$${derived.toString('hex')}`
}

export function verifyPin(pin: string, stored: string | null | undefined): boolean {
  if (!stored) return false
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  try {
    const expected = Buffer.from(hash, 'hex')
    const derived = scryptSync(pin, salt, KEY_LENGTH)
    return expected.length === derived.length && timingSafeEqual(expected, derived)
  } catch {
    return false
  }
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin)
}
