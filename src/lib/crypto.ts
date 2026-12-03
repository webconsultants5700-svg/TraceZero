/**
 * Hashing primitives for the Pwned Passwords k-anonymity protocol.
 *
 * Why SHA-1? The Pwned Passwords range API is keyed by SHA-1 for historical
 * reasons. SHA-1 is *not* used here as a password-storage KDF — it is used as
 * a lookup key, and only the first 5 hex characters ever leave the browser.
 * Nothing is persisted.
 */

export class CryptoUnavailableError extends Error {
  constructor() {
    super('Web Crypto is unavailable in this context')
    this.name = 'CryptoUnavailableError'
  }
}

export function webCryptoAvailable(): boolean {
  return (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof globalThis.crypto.subtle.digest === 'function'
  )
}

export function toHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out.toUpperCase()
}

/** SHA-1 of the UTF-8 bytes of `value`, uppercase hex. */
export async function sha1Hex(value: string): Promise<string> {
  if (!webCryptoAvailable()) throw new CryptoUnavailableError()
  const data = new TextEncoder().encode(value)
  const digest = await globalThis.crypto.subtle.digest('SHA-1', data)
  return toHex(new Uint8Array(digest))
}

export interface HashParts {
  /** First 5 uppercase hex chars — the only part allowed to leave the device. */
  prefix: string
  /** Remaining 35 uppercase hex chars — compared locally, never transmitted. */
  suffix: string
}

export async function sha1Parts(value: string): Promise<HashParts> {
  const hash = await sha1Hex(value)
  return { prefix: hash.slice(0, 5), suffix: hash.slice(5) }
}

/** Non-cryptographic 128-bit-ish random id, safe for record keys only. */
export function createId(prefix = 'tz'): string {
  const bytes = new Uint8Array(8)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${prefix}_${Date.now().toString(36)}${hex}`
}
