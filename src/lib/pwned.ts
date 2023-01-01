import { CryptoUnavailableError, sha1Parts, type HashParts } from './crypto'

/**
 * Have I Been Pwned — Pwned Passwords range API, k-anonymity protocol.
 *
 * Protocol (https://haveibeenpwned.com/API/v3#PwnedPasswords):
 *   1. SHA-1 the password locally.
 *   2. Send ONLY the first 5 hex characters.
 *   3. The API returns every hash suffix in that 5-char bucket (~800 entries).
 *   4. Compare locally. The server never learns the password or its full hash.
 *
 * Hard guarantees enforced by this module:
 *   - The password is a function argument only. It is never stored, cached,
 *     logged, queued, or included in any error message.
 *   - The returned object contains no password-derived material except the
 *     5-character prefix that was public to the API anyway.
 */

const RANGE_ENDPOINT = 'https://api.pwnedpasswords.com/range/'
const DEFAULT_TIMEOUT_MS = 12_000

export type PwnedFailureKind = 'empty' | 'crypto' | 'network' | 'http' | 'rate-limit' | 'parse' | 'aborted'

export class PwnedCheckError extends Error {
  readonly kind: PwnedFailureKind
  readonly status?: number

  constructor(kind: PwnedFailureKind, message: string, status?: number) {
    super(message)
    this.name = 'PwnedCheckError'
    this.kind = kind
    this.status = status
  }
}

export interface PwnedResult {
  breached: boolean
  occurrences: number
  /** The 5 hex chars that were transmitted. Surfaced in the UI for transparency. */
  prefix: string
  checkedAt: string
  /** Number of hash suffixes returned in the bucket — proves k-anonymity in the UI. */
  bucketSize: number
}

export interface PwnedOptions {
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

async function requestBucket(
  prefix: string,
  padded: boolean,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  outer?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  outer?.addEventListener('abort', onAbort)

  try {
    const headers: Record<string, string> = { Accept: 'text/plain' }
    // Add-Padding makes every response the same size, at the cost of a CORS
    // preflight. If a proxy rejects the preflight we retry without it.
    if (padded) headers['Add-Padding'] = 'true'
    return await fetchImpl(`${RANGE_ENDPOINT}${prefix}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    })
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', onAbort)
  }
}

export async function checkPasswordExposure(password: string, opts: PwnedOptions = {}): Promise<PwnedResult> {
  if (!password) throw new PwnedCheckError('empty', 'Enter a password to check.')

  const fetchImpl = opts.fetchImpl ?? globalThis.fetch?.bind(globalThis)
  if (!fetchImpl) throw new PwnedCheckError('network', 'This browser cannot make network requests.')

  let parts: HashParts
  try {
    parts = await sha1Parts(password)
  } catch (error) {
    if (error instanceof CryptoUnavailableError) {
      throw new PwnedCheckError(
        'crypto',
        'Web Crypto is unavailable. Open TraceZero over HTTPS or on localhost so the password can be hashed locally.',
      )
    }
    throw new PwnedCheckError('crypto', 'Local hashing failed. No data was transmitted.')
  }

  if (opts.signal?.aborted) throw new PwnedCheckError('aborted', 'Check cancelled.')

  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let response: Response
  try {
    response = await requestBucket(parts.prefix, true, fetchImpl, timeoutMs, opts.signal)
  } catch (firstError) {
    const name = firstError instanceof Error ? firstError.name : ''
    if (name === 'AbortError') {
      throw new PwnedCheckError('aborted', opts.signal?.aborted ? 'Check cancelled.' : 'The request timed out.')
    }
    try {
      response = await requestBucket(parts.prefix, false, fetchImpl, timeoutMs, opts.signal)
    } catch (secondError) {
      const secondName = secondError instanceof Error ? secondError.name : ''
      if (secondName === 'AbortError') {
        throw new PwnedCheckError('aborted', opts.signal?.aborted ? 'Check cancelled.' : 'The request timed out.')
      }
      throw new PwnedCheckError(
        'network',
        'Could not reach api.pwnedpasswords.com. Check your connection, VPN, or content blocker.',
      )
    }
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new PwnedCheckError('rate-limit', 'Have I Been Pwned is rate limiting requests. Try again shortly.', 429)
    }
    throw new PwnedCheckError(
      'http',
      `Pwned Passwords responded with HTTP ${response.status}. Try again later.`,
      response.status,
    )
  }

  let text: string
  try {
    text = await response.text()
  } catch {
    throw new PwnedCheckError('parse', 'The response could not be read. Try again.')
  }

  const lines = text.split(/\r?\n/)
  let occurrences = 0
  let found = false
  let bucketSize = 0

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const sep = line.indexOf(':')
    if (sep === -1) continue
    bucketSize += 1

    // Keep counting after a match: `bucketSize` is the transparency receipt
    // shown in the UI ("N suffixes compared"), so it must be the real size of
    // the bucket, not the position of the match within it.
    if (found) continue
    const suffix = line.slice(0, sep).trim().toUpperCase()
    if (suffix !== parts.suffix) continue
    const parsed = Number.parseInt(line.slice(sep + 1).trim(), 10)
    // Padded entries are emitted with a count of 0 — they are noise, not hits.
    occurrences = Number.isFinite(parsed) ? parsed : 0
    found = occurrences > 0
  }

  if (bucketSize === 0) {
    throw new PwnedCheckError('parse', 'Unexpected response shape from Pwned Passwords.')
  }

  // `password` goes out of scope here. `parts.suffix` is local and discarded.
  return {
    breached: found,
    occurrences,
    prefix: parts.prefix,
    checkedAt: new Date().toISOString(),
    bucketSize,
  }
}
