/**
 * Username footprint — Phase 5.
 *
 * No test here touches the network. `runFootprintScan` accepts a `fetchImpl`,
 * and every request is answered by a hand-built Response-like object, so the
 * GitHub adapter's handling of 200/404/403/429/500, malformed bodies and hard
 * network failures is exercised deterministically.
 *
 * The assertions that matter most are the provenance ones: an API `confirmed`
 * and a user `self_reported` result must stay distinguishable in the summary,
 * in the breakdown, and in the risk engine's inputs.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  FootprintScanError,
  applyManualVerdict,
  breakdown,
  runFootprintScan,
  summarise,
  type ScanProgress,
} from '../lib/footprint'
import { PLATFORMS } from '../lib/platforms'
import { calculateRisk } from '../lib/riskEngine'
import { withFootprintScan, withUpdatedFootprintScan, INITIAL_STATE } from '../state/appStateCore'
import type { FootprintScan, PlatformResult } from '../types'

/* ------------------------------------------------------------------ fixtures */

interface FakeOptions {
  status?: number
  body?: unknown
  /** When set, `response.json()` rejects — simulates a truncated body. */
  malformedJson?: boolean
  headers?: Record<string, string>
}

function fakeResponse({
  status = 200,
  body = undefined,
  malformedJson = false,
  headers = {},
}: FakeOptions): Response {
  const map = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => map.get(name.toLowerCase()) ?? null },
    json: async () => {
      if (malformedJson) throw new SyntaxError('Unexpected token < in JSON')
      return body
    },
  } as unknown as Response
}

function stubFetch(response: Response | Error) {
  const calls: string[] = []
  const impl = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    if (response instanceof Error) throw response
    return response
  }) as unknown as typeof fetch
  return { impl, calls }
}

const GITHUB_PROFILE = {
  login: 'octocat',
  name: 'The Octocat',
  bio: 'Mascot',
  company: 'GitHub',
  location: 'San Francisco',
  public_repos: 8,
  followers: 12000,
  created_at: '2011-01-25T18:44:36Z',
  html_url: 'https://github.com/octocat',
  avatar_url: 'https://avatars.example/octocat.png',
}

/** Scan restricted to GitHub, with a stubbed transport. */
async function scanGithub(response: Response | Error, username = 'octocat') {
  const { impl, calls } = stubFetch(response)
  const scan = await runFootprintScan(username, { platformIds: ['github'], fetchImpl: impl })
  return { scan, calls }
}

function resultIn(scan: FootprintScan, platformId: string): PlatformResult {
  const found = scan.results.find((result) => result.platformId === platformId)
  if (!found) throw new Error(`no result for ${platformId}`)
  return found
}

function category(id: string, assessment: ReturnType<typeof calculateRisk>) {
  const found = assessment.categories.find((entry) => entry.id === id)
  if (!found) throw new Error(`no category ${id}`)
  return found
}

/* --------------------------------------------------- GitHub adapter: success */

describe('GitHub lookup — success', () => {
  it('records an API-confirmed result with real facts', async () => {
    const { scan, calls } = await scanGithub(fakeResponse({ body: GITHUB_PROFILE }))

    expect(calls).toHaveLength(1)
    expect(calls[0]).toBe('https://api.github.com/users/octocat')

    const github = resultIn(scan, 'github')
    expect(github.status).toBe('confirmed')
    expect(github.method).toBe('api')
    expect(github.profileUrl).toBe('https://github.com/octocat')
    expect(github.facts?.['Public repositories']).toBe('8')
    expect(github.facts?.['Display name']).toBe('The Octocat')
    expect(scan.verified).toBe(true)

    expect(scan.summary.confirmed).toBe(1)
    expect(scan.summary.selfReported).toBe(0)
    expect(scan.summary.automated).toBe(1)
  })

  it('normalises a leading @ and lowercases nothing it was not given', async () => {
    const { scan, calls } = await scanGithub(fakeResponse({ body: GITHUB_PROFILE }), '@octocat')
    expect(scan.username).toBe('octocat')
    expect(calls[0]).toBe('https://api.github.com/users/octocat')
  })

  it('treats 404 as verified absence, not as a failure', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 404 }))

    const github = resultIn(scan, 'github')
    expect(github.status).toBe('not_found')
    expect(github.method).toBe('api')
    expect(github.detail).toContain('404')
    expect(github.facts).toBeNull()

    expect(scan.verified).toBe(true)
    expect(scan.summary.confirmed).toBe(0)
    expect(scan.summary.notFound).toBe(1)
    expect(scan.summary.unavailable).toBe(0)
  })
})

/* ------------------------------------------------- GitHub adapter: failures */

describe('GitHub lookup — failures never fabricate evidence', () => {
  it('reports a rate limit as unavailable and surfaces the reset hint', async () => {
    const reset = Math.floor(Date.now() / 1000) + 600
    const { scan } = await scanGithub(
      fakeResponse({
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
      }),
    )

    const github = resultIn(scan, 'github')
    expect(github.status).toBe('unavailable')
    expect(github.detail).toContain('rate limit')
    expect(scan.verified).toBe(false)
    expect(scan.summary.unavailable).toBe(1)
    expect(scan.summary.confirmed).toBe(0)
    expect(scan.summary.notFound).toBe(0)
  })

  it('treats HTTP 429 the same way', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 429 }))
    expect(resultIn(scan, 'github').status).toBe('unavailable')
    expect(scan.summary.unavailable).toBe(1)
  })

  it('reports a network failure without inventing a result', async () => {
    const { scan } = await scanGithub(new TypeError('Failed to fetch'))

    const github = resultIn(scan, 'github')
    expect(github.status).toBe('unavailable')
    expect(github.detail).toContain('unreachable')
    expect(github.facts).toBeNull()
    expect(scan.summary.confirmed).toBe(0)
    expect(scan.summary.notFound).toBe(0)
  })

  it('rejects an unreadable body instead of guessing', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 200, malformedJson: true }))
    expect(resultIn(scan, 'github').status).toBe('unavailable')
    expect(scan.summary.confirmed).toBe(0)
  })

  it('rejects a payload that is not an object', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 200, body: null }))
    expect(resultIn(scan, 'github').status).toBe('unavailable')
    expect(scan.summary.confirmed).toBe(0)
  })

  it('rejects an object with no login field', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 200, body: { name: 'Ghost' } }))
    const github = resultIn(scan, 'github')
    expect(github.status).toBe('unavailable')
    expect(github.detail).toContain('login')
    expect(github.facts).toBeNull()
  })

  it('reports an unexpected HTTP status as unavailable', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 500 }))
    expect(resultIn(scan, 'github').detail).toContain('HTTP 500')
    expect(scan.verified).toBe(false)
  })

  it('does not query the API for a handle GitHub could never issue', async () => {
    const { impl, calls } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))
    // Dots are legal in the shared validator but not in a GitHub login.
    const scan = await runFootprintScan('first.last', { platformIds: ['github'], fetchImpl: impl })

    expect(calls).toHaveLength(0)
    const github = resultIn(scan, 'github')
    expect(github.status).toBe('unavailable')
    expect(github.detail).toContain('Not a valid GitHub username')
    expect(scan.summary.confirmed).toBe(0)
  })
})

/* ------------------------------------------------- platform catalogue honesty */

describe('platform catalogue', () => {
  it('only ever queries GitHub, even across the whole catalogue', async () => {
    const { impl, calls } = stubFetch(fakeResponse({ status: 404 }))
    const scan = await runFootprintScan('octocat', { fetchImpl: impl })

    expect(calls).toHaveLength(1)
    expect(scan.results).toHaveLength(PLATFORMS.length)

    const automated = scan.results.filter((result) => result.method === 'api')
    expect(automated.map((result) => result.platformId)).toEqual(['github'])
  })

  it('marks every non-automated platform as unverified rather than absent', async () => {
    const { impl } = stubFetch(fakeResponse({ status: 404 }))
    const scan = await runFootprintScan('octocat', { fetchImpl: impl })

    const manual = scan.results.filter((result) => result.method === 'manual')
    expect(manual.length).toBeGreaterThan(0)
    expect(manual.every((result) => result.status === 'manual')).toBe(true)
    expect(scan.summary.manual).toBe(manual.length)
    // `unverified` is a breakdown field, not a summary field; reading it off the
    // summary is a mistake the type system now prevents.
    expect('unverified' in scan.summary).toBe(false)
  })

  it('refuses an empty platform selection', async () => {
    await expect(runFootprintScan('octocat', { platformIds: [] })).rejects.toBeInstanceOf(
      FootprintScanError,
    )
  })
})

/* ---------------------------------------------------------- manual verdicts */

describe('manual verification', () => {
  async function manualScan() {
    const { impl } = stubFetch(fakeResponse({ status: 404 }))
    return runFootprintScan('octocat', { platformIds: ['x'], fetchImpl: impl })
  }

  it('starts every manual platform as unverified', async () => {
    const scan = await manualScan()
    const x = resultIn(scan, 'x')
    expect(x.status).toBe('manual')
    expect(x.method).toBe('manual')
    expect(scan.summary.manual).toBe(1)
    expect(scan.summary.confirmed).toBe(0)
  })

  it('records a "found" verdict as self-reported, never as confirmed', async () => {
    const scan = await manualScan()
    const next = applyManualVerdict(scan, 'x', 'found')
    const x = resultIn(next, 'x')

    expect(x.status).toBe('self_reported')
    expect(x.method).toBe('manual')
    expect(x.detail).toContain('Self-attested')
    expect(next.summary.selfReported).toBe(1)
    expect(next.summary.confirmed).toBe(0)
    expect(next.verified).toBe(false)
  })

  it('records a "not found" verdict as self-attested absence', async () => {
    const scan = await manualScan()
    const next = applyManualVerdict(scan, 'x', 'absent')
    const x = resultIn(next, 'x')

    expect(x.status).toBe('not_found')
    expect(x.method).toBe('manual')
    expect(next.summary.notFound).toBe(1)

    const counts = breakdown(next.results)
    expect(counts.reportedAbsent).toBe(1)
    expect(counts.verifiedAbsent).toBe(0)
    expect(counts.confirmed).toBe(0)
  })

  it('returns a platform to unverified on reset', async () => {
    const scan = await manualScan()
    const found = applyManualVerdict(scan, 'x', 'found')
    const reset = applyManualVerdict(found, 'x', 'reset')

    expect(resultIn(reset, 'x').status).toBe('manual')
    expect(reset.summary.selfReported).toBe(0)
    expect(reset.summary.manual).toBe(1)
  })

  it('refuses to overwrite an API-derived result', async () => {
    const { scan } = await scanGithub(fakeResponse({ body: GITHUB_PROFILE }))
    const next = applyManualVerdict(scan, 'github', 'found')

    const github = resultIn(next, 'github')
    expect(github.status).toBe('confirmed')
    expect(github.method).toBe('api')
    expect(next.summary.confirmed).toBe(1)
    expect(next.summary.selfReported).toBe(0)
  })

  it('is pure: the input scan is not mutated', async () => {
    const scan = await manualScan()
    const before = JSON.stringify(scan)
    applyManualVerdict(scan, 'x', 'found')
    expect(JSON.stringify(scan)).toBe(before)
  })

  it('ignores an unknown platform id', async () => {
    const scan = await manualScan()
    const next = applyManualVerdict(scan, 'not-a-platform', 'found')
    expect(next.summary.selfReported).toBe(0)
    expect(next.results).toHaveLength(scan.results.length)
  })
})

/* ------------------------------------------------------- counts and summary */

describe('confirmed versus self-reported counts', () => {
  it('keeps an API confirmation and a user report in separate buckets', async () => {
    const { impl } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))
    const scan = await runFootprintScan('octocat', { platformIds: ['github', 'x'], fetchImpl: impl })
    const after = applyManualVerdict(scan, 'x', 'found')

    // Two accounts exist, but only one is independently verified.
    expect(after.summary.confirmed).toBe(1)
    expect(after.summary.selfReported).toBe(1)

    const counts = breakdown(after.results)
    expect(counts.confirmed).toBe(1)
    expect(counts.selfReported).toBe(1)

    // The exposure index counts both, because both are accounts the handle owns.
    expect(after.summary.exposureIndex).toBe(100)
  })

  it('never merges self-reported accounts into the confirmed total', () => {
    const summary = summarise([
      {
        platformId: 'x',
        name: 'X',
        category: 'social',
        status: 'self_reported',
        profileUrl: 'https://x.com/octocat',
        method: 'manual',
        detail: null,
        checkedAt: '2026-01-01T00:00:00.000Z',
        sensitivity: 0.85,
        facts: null,
      },
    ])

    expect(summary.confirmed).toBe(0)
    expect(summary.selfReported).toBe(1)
    expect(summary.exposureIndex).toBe(100)
  })

  it('separates API absence from self-attested absence in the breakdown', () => {
    const base = {
      name: 'P',
      category: 'social' as const,
      profileUrl: 'https://example.test/u',
      detail: null,
      checkedAt: '2026-01-01T00:00:00.000Z',
      sensitivity: 0.5,
      facts: null,
    }
    const counts = breakdown([
      { ...base, platformId: 'a', status: 'not_found', method: 'api' },
      { ...base, platformId: 'b', status: 'not_found', method: 'manual' },
      { ...base, platformId: 'c', status: 'manual', method: 'manual' },
      { ...base, platformId: 'd', status: 'unavailable', method: 'api' },
    ])

    expect(counts.verifiedAbsent).toBe(1)
    expect(counts.reportedAbsent).toBe(1)
    expect(counts.unverified).toBe(1)
    expect(counts.inconclusive).toBe(1)
  })
})

describe('empty and failed scans', () => {
  it('an empty result set has zeroed counts and no exposure', () => {
    const summary = summarise([])
    expect(summary.totalPlatforms).toBe(0)
    expect(summary.confirmed).toBe(0)
    expect(summary.selfReported).toBe(0)
    expect(summary.exposureIndex).toBe(0)
    expect(breakdown([])).toEqual({
      confirmed: 0,
      selfReported: 0,
      verifiedAbsent: 0,
      reportedAbsent: 0,
      unverified: 0,
      inconclusive: 0,
    })
  })

})

describe('cancellation', () => {
  it('an aborted scan rejects instead of returning a partial scan', async () => {
    const controller = new AbortController()
    const { impl, calls } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))
    controller.abort()

    const scan = runFootprintScan('octocat', {
      platformIds: ['github', 'x'],
      fetchImpl: impl,
      signal: controller.signal,
    })

    // A partial scan looks exactly like a complete scan that found nothing, so it
    // must not be returned as evidence.
    await expect(scan).rejects.toBeInstanceOf(FootprintScanError)
    await expect(scan).rejects.toThrow(/cancel/i)
    expect(calls).toHaveLength(0)
  })

  it('never emits the final Done update, and never records the aborted lookup', async () => {
    const controller = new AbortController()
    const progress: ScanProgress[] = []
    // Abort while the GitHub request is in flight, so the signal is already set
    // by the time `resolveAutomated` returns.
    const impl = (async () => {
      controller.abort()
      return fakeResponse({ body: GITHUB_PROFILE })
    }) as unknown as typeof fetch

    await expect(
      runFootprintScan('octocat', {
        platformIds: ['github', 'x'],
        fetchImpl: impl,
        signal: controller.signal,
        onProgress: (update) => progress.push({ ...update }),
      }),
    ).rejects.toBeInstanceOf(FootprintScanError)

    expect(progress.map((update) => update.current)).not.toContain('Done')
    // The next platform was never started.
    expect(progress.map((update) => update.current)).not.toContain('X')
    // Nothing was ever reported as finished.
    expect(progress.every((update) => update.completed < update.total)).toBe(true)
  })

  it('still emits Done once when every platform is checked', async () => {
    const progress: ScanProgress[] = []
    const { impl } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))

    await runFootprintScan('octocat', {
      platformIds: ['github', 'x'],
      fetchImpl: impl,
      onProgress: (update) => progress.push({ ...update }),
    })

    expect(progress.at(-1)).toEqual({ completed: 2, total: 2, current: 'Done' })
  })
})

/* --------------------------------------------------------- state transitions */

describe('state transitions', () => {
  it('appends a scan once and replaces it in place on verdict', async () => {
    const { impl } = stubFetch(fakeResponse({ status: 404 }))
    const scan = await runFootprintScan('octocat', { platformIds: ['x'], fetchImpl: impl })

    const added = withFootprintScan(INITIAL_STATE, scan)
    expect(added.footprintScans).toHaveLength(1)

    const updated = applyManualVerdict(scan, 'x', 'found')
    const replaced = withUpdatedFootprintScan(added, updated)

    expect(replaced.footprintScans).toHaveLength(1)
    expect(replaced.footprintScans[0].summary.selfReported).toBe(1)
  })

  it('ignores an unknown scan id', () => {
    const state = withFootprintScan(INITIAL_STATE, {
      id: 'known',
      username: 'octocat',
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:00:01.000Z',
      results: [],
      summary: summarise([]),
      verified: false,
    })
    const unchanged = withUpdatedFootprintScan(state, { ...state.footprintScans[0], id: 'other' })
    expect(unchanged).toBe(state)
  })
})

/* ------------------------------------------------------ risk engine plumbing */

describe('risk engine integration', () => {
  const answers = {}

  it('assesses username exposure and public footprint from a confirmed scan', async () => {
    const { scan } = await scanGithub(fakeResponse({ body: GITHUB_PROFILE }))
    const assessment = calculateRisk({ answers, footprint: scan })

    const exposure = category('username_exposure', assessment)
    const footprint = category('public_footprint', assessment)

    expect(exposure.assessed).toBe(true)
    expect(exposure.risk).toBeGreaterThan(0)
    expect(exposure.sources).toContain('footprint')

    expect(footprint.assessed).toBe(true)
    expect(footprint.risk).toBeGreaterThan(0)
  })

  it('counts a self-reported account as evidence but not as verified', async () => {
    const { impl } = stubFetch(fakeResponse({ status: 404 }))
    const scan = await runFootprintScan('octocat', { platformIds: ['x'], fetchImpl: impl })
    const reported = applyManualVerdict(scan, 'x', 'found')
    const assessment = calculateRisk({ answers, footprint: reported })

    expect(reported.summary.confirmed).toBe(0)
    expect(reported.verified).toBe(false)
    // The engine scores presence regardless of provenance; the UI is responsible
    // for labelling it, and the summary keeps the two counts apart.
    expect(category('username_exposure', assessment).assessed).toBe(true)
  })

  it('does not score a fully failed scan as zero risk', async () => {
    const { scan } = await scanGithub(new TypeError('Failed to fetch'))
    const assessment = calculateRisk({ answers, footprint: scan })

    const exposure = category('username_exposure', assessment)
    const footprint = category('public_footprint', assessment)

    expect(exposure.assessed).toBe(false)
    expect(footprint.assessed).toBe(false)
    expect(exposure.evidence.join(' ')).toContain('unknown rather than zero')
    // Nothing was measured, so the overall score must stay 0 with zero coverage.
    expect(assessment.coverage).toBe(0)
    expect(assessment.hasData).toBe(false)
  })

  it('does not score an untouched manual-only scan', async () => {
    const { impl } = stubFetch(fakeResponse({ status: 404 }))
    const scan = await runFootprintScan('octocat', { platformIds: ['x'], fetchImpl: impl })
    const assessment = calculateRisk({ answers, footprint: scan })

    expect(scan.verified).toBe(false)
    expect(category('username_exposure', assessment).assessed).toBe(false)
    expect(category('public_footprint', assessment).assessed).toBe(false)
  })

  it('scores verified absence as a real, measured zero', async () => {
    const { scan } = await scanGithub(fakeResponse({ status: 404 }))
    const assessment = calculateRisk({ answers, footprint: scan })

    const exposure = category('username_exposure', assessment)
    expect(exposure.assessed).toBe(true)
    expect(exposure.risk).toBe(0)
    expect(category('public_footprint', assessment).risk).toBe(0)
  })
})

/* ---------------------------------------------------------------- privacy */

describe('privacy guarantees', () => {
  it('sends the handle only to api.github.com', async () => {
    const { impl, calls } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))
    await runFootprintScan('octocat', { fetchImpl: impl })

    expect(calls.every((url) => url.startsWith('https://api.github.com/'))).toBe(true)
  })

  it('makes no request when GitHub is not selected', async () => {
    const { impl, calls } = stubFetch(fakeResponse({ body: GITHUB_PROFILE }))
    await runFootprintScan('octocat', { platformIds: ['x', 'reddit'], fetchImpl: impl })

    expect(calls).toHaveLength(0)
  })

  it('does not write the username to the console', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})

    try {
      await scanGithub(fakeResponse({ body: GITHUB_PROFILE }))
      expect(log).not.toHaveBeenCalled()
      expect(info).not.toHaveBeenCalled()
      expect(debug).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
      info.mockRestore()
      debug.mockRestore()
    }
  })
})
