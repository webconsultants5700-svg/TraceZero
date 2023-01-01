import { describe, expect, it, vi } from 'vitest'
import { checkPasswordExposure, PwnedCheckError } from '../lib/pwned'

/**
 * Fixtures use the canonical SHA-1 of "password", so this suite also proves
 * the local hashing path produces the same digest as a reference implementation.
 */
const PASSWORD = 'password'
const SHA1 = '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8'
const PREFIX = SHA1.slice(0, 5)
const SUFFIX = SHA1.slice(5)

/** `count` syntactically valid bucket rows that cannot collide with SUFFIX. */
function decoyRows(count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const suffix = (index + 1).toString(16).toUpperCase().padStart(35, '0')
    return `${suffix}:${index + 1}`
  })
}

function okFetch(body: string) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } }),
  )
}

function asFetch(mock: unknown): typeof fetch {
  return mock as typeof fetch
}

describe('checkPasswordExposure — k-anonymity protocol', () => {
  it('sends only the 5-character prefix and matches the suffix locally', async () => {
    const mock = okFetch([`${SUFFIX}:9544822`, ...decoyRows(3)].join('\r\n'))
    const result = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })

    const [url] = mock.mock.calls[0] as [string]
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`)
    expect(url).not.toContain(SUFFIX)

    expect(result.breached).toBe(true)
    expect(result.occurrences).toBe(9544822)
    expect(result.prefix).toBe(PREFIX)
    expect(result.bucketSize).toBe(4)
    expect(result.checkedAt).toEqual(expect.any(String))
  })

  it('reports the size of the whole bucket even when the match is the first row', async () => {
    const mock = okFetch([`${SUFFIX}:12`, ...decoyRows(9)].join('\n'))
    const result = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })
    expect(result.breached).toBe(true)
    expect(result.bucketSize).toBe(10)
  })

  it('reports a clean miss without inventing occurrences', async () => {
    const mock = okFetch(decoyRows(12).join('\r\n'))
    const result = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })
    expect(result.breached).toBe(false)
    expect(result.occurrences).toBe(0)
    expect(result.bucketSize).toBe(12)
  })

  it('treats zero-count padding rows as noise, not as hits', async () => {
    const mock = okFetch([`${SUFFIX}:0`, ...decoyRows(2)].join('\r\n'))
    const result = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })
    expect(result.breached).toBe(false)
    expect(result.occurrences).toBe(0)
  })

  it('never returns password-derived material beyond the public prefix', async () => {
    const mock = okFetch([`${SUFFIX}:5`].join('\r\n'))
    const result = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })
    const serialised = JSON.stringify(result)
    expect(serialised).not.toContain(PASSWORD)
    expect(serialised).not.toContain(SUFFIX)
    expect(serialised).not.toContain(SHA1)
    expect(Object.keys(result).sort()).toEqual(
      ['breached', 'bucketSize', 'checkedAt', 'occurrences', 'prefix'].sort(),
    )
  })

  it('requests uniform-size responses and a private, uncached request', async () => {
    const mock = okFetch(decoyRows(1).join('\r\n'))
    await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) })
    const init = (mock.mock.calls[0] as [string, RequestInit])[1]
    expect((init.headers as Record<string, string>)['Add-Padding']).toBe('true')
    expect(init.credentials).toBe('omit')
    expect(init.cache).toBe('no-store')
    expect(init.referrerPolicy).toBe('no-referrer')
  })
})

describe('checkPasswordExposure — typed failures', () => {
  it('rejects an empty password without touching the network', async () => {
    const mock = okFetch('')
    await expect(checkPasswordExposure('', { fetchImpl: asFetch(mock) })).rejects.toMatchObject({
      kind: 'empty',
    })
    expect(mock).not.toHaveBeenCalled()
  })

  it('surfaces rate limiting as its own kind', async () => {
    const mock = vi.fn(async () => new Response('', { status: 429 }))
    await expect(
      checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) }),
    ).rejects.toMatchObject({ kind: 'rate-limit', status: 429 })
  })

  it('surfaces other HTTP failures with their status', async () => {
    const mock = vi.fn(async () => new Response('', { status: 503 }))
    await expect(
      checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) }),
    ).rejects.toMatchObject({ kind: 'http', status: 503 })
  })

  it('falls back to an unpadded request, then reports a network failure', async () => {
    const mock = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    const error = await checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) }).catch((e) => e)

    expect(error).toBeInstanceOf(PwnedCheckError)
    expect(error.kind).toBe('network')
    expect(mock).toHaveBeenCalledTimes(2)
    const firstInit = (mock.mock.calls[0] as unknown as [string, RequestInit])[1]
    const secondInit = (mock.mock.calls[1] as unknown as [string, RequestInit])[1]
    expect((firstInit.headers as Record<string, string>)['Add-Padding']).toBe('true')
    expect((secondInit.headers as Record<string, string>)['Add-Padding']).toBeUndefined()
  })

  it('honours an already-aborted signal before any request', async () => {
    const mock = okFetch(decoyRows(1).join('\r\n'))
    const controller = new AbortController()
    controller.abort()
    await expect(
      checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock), signal: controller.signal }),
    ).rejects.toMatchObject({ kind: 'aborted' })
    expect(mock).not.toHaveBeenCalled()
  })

  it('rejects a bucket with no parsable rows', async () => {
    const mock = okFetch('garbage\nstill-not-a-row')
    await expect(
      checkPasswordExposure(PASSWORD, { fetchImpl: asFetch(mock) }),
    ).rejects.toMatchObject({ kind: 'parse' })
  })
})
