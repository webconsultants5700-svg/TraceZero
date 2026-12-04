import { lookupGithubUser } from './github'
import { isValidGithubUsername } from './github'
import { PLATFORMS, platformResult, validateUsername, type PlatformDef } from './platforms'
import type { FootprintScan, FootprintSummary, PlatformResult } from '../types'

/**
 * Footprint scan orchestration.
 *
 * A scan consults every platform in the catalog. Only GitHub can be verified by
 * an API call; the rest are delivered as manual verification links with an
 * explicit "unverified" status until the user adjudicates them.
 */

export interface ScanProgress {
  completed: number
  total: number
  current: string
}

export interface ScanOptions {
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onProgress?: (progress: ScanProgress) => void
  /** Restrict the scan to these catalog ids. Omit to consult the whole catalog. */
  platformIds?: readonly string[]
}

export class FootprintScanError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FootprintScanError'
  }
}

/**
 * Cancellation is a rejection, not a short scan.
 *
 * A partial scan is indistinguishable from a complete scan that found nothing,
 * so a cancelled run must never be handed back as evidence. Callers detect the
 * abort by catching `FootprintScanError`.
 */
function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new FootprintScanError('Scan cancelled before it finished.')
}

/**
 * Status counts split by who supplied the evidence.
 *
 * `confirmed` is deliberately API-only. The Phase 0 review flagged the old
 * behaviour, where `summary.confirmed` was `confirmed + self_reported`, as a
 * dishonesty bug: a user ticking "I have an account here" would be rendered as
 * a server-verified finding on the dashboard. The two counts are now separate
 * everywhere, and `method` remains the second check on each individual result.
 */
export interface FootprintBreakdown {
  /** API returned HTTP 200 for this handle. */
  confirmed: number
  /** The user asserted the account exists. Not independently verified. */
  selfReported: number
  /** API returned HTTP 404. Server-verified absence. */
  verifiedAbsent: number
  /** The user asserted the account does not exist. Self-attested. */
  reportedAbsent: number
  /** A verification link exists; nobody has checked it. */
  unverified: number
  /** An automated check was attempted but could not complete. */
  inconclusive: number
}

export function breakdown(results: readonly PlatformResult[]): FootprintBreakdown {
  const count = (predicate: (result: PlatformResult) => boolean) => results.filter(predicate).length
  return {
    confirmed: count((r) => r.status === 'confirmed' && r.method === 'api'),
    selfReported: count((r) => r.status === 'self_reported' && r.method === 'manual'),
    verifiedAbsent: count((r) => r.status === 'not_found' && r.method === 'api'),
    reportedAbsent: count((r) => r.status === 'not_found' && r.method === 'manual'),
    unverified: count((r) => r.status === 'manual'),
    inconclusive: count((r) => r.status === 'unavailable'),
  }
}

export function summarise(results: PlatformResult[]): FootprintSummary {
  const counts = breakdown(results)
  // Existing accounts, whatever the source. The summary never merges them into
  // `confirmed`; callers that need verification provenance use `breakdown`.

  const weightPresent = results
    .filter((r) => r.status === 'confirmed' || r.status === 'self_reported')
    .reduce((sum, r) => sum + r.sensitivity, 0)
  const weightTotal = results.reduce((sum, r) => sum + r.sensitivity, 0)

  return {
    totalPlatforms: results.length,
    automated: results.filter((r) => r.method === 'api').length,
    confirmed: counts.confirmed,
    selfReported: counts.selfReported,
    notFound: counts.verifiedAbsent + counts.reportedAbsent,
    unavailable: counts.inconclusive,
    manual: counts.unverified,
    exposureIndex: weightTotal > 0 ? Math.round((weightPresent / weightTotal) * 100) : 0,
  }
}

function githubFacts(profile: {
  name: string | null
  company: string | null
  location: string | null
  publicRepos: number
  followers: number
  createdAt: string
}): Record<string, string> {
  const facts: Record<string, string> = {
    'Public repositories': String(profile.publicRepos),
    Followers: String(profile.followers),
  }
  if (profile.name) facts['Display name'] = profile.name
  if (profile.company) facts.Company = profile.company
  if (profile.location) facts.Location = profile.location
  if (profile.createdAt) {
    const created = new Date(profile.createdAt)
    if (!Number.isNaN(created.getTime())) {
      facts['Account created'] = created.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    }
  }
  return facts
}

export async function runFootprintScan(usernameInput: string, options: ScanOptions = {}): Promise<FootprintScan> {
  const validation = validateUsername(usernameInput)
  if (!validation.ok) throw new FootprintScanError(validation.reason)
  const username = validation.value

  const startedAt = new Date().toISOString()
  const requested = options.platformIds ? new Set(options.platformIds) : null
  const catalog = requested ? PLATFORMS.filter((def) => requested.has(def.id)) : PLATFORMS
  if (catalog.length === 0) {
    throw new FootprintScanError('Select at least one platform to scan.')
  }

  const total = catalog.length
  let completed = 0

  const results: PlatformResult[] = []

  for (const def of catalog) {
    throwIfAborted(options.signal)
    options.onProgress?.({ completed, total, current: def.name })

    if (def.automated) {
      const result = await resolveAutomated(def, username, options)
      // github.ts reports an aborted request as `unavailable`; the signal decides
      // whether the scan was cancelled, not the shape of the lookup result.
      throwIfAborted(options.signal)
      results.push(result)
    } else {
      results.push(
        platformResult(
          def,
          username,
          'manual',
          def.note ? `Manual check. ${def.note}` : 'Manual check — open the link to verify.',
        ),
      )
    }
    completed += 1
  }

  // Invariant: the loop above only exits normally when every platform was
  // checked. If it did not, the run was cut short and must not be returned.
  if (completed !== total) {
    throw new FootprintScanError('Scan cancelled before it finished.')
  }

  // "Done" is a claim that every platform was checked. Only make it when true.
  options.onProgress?.({ completed: total, total, current: 'Done' })

  const finishedAt = new Date().toISOString()
  return {
    id: `scan_${Date.now().toString(36)}${Math.random().toString(16).slice(2, 8)}`,
    username,
    startedAt,
    finishedAt,
    results,
    summary: summarise(results),
    verified: results.some((r) => r.method === 'api' && (r.status === 'confirmed' || r.status === 'not_found')),
  }
}

async function resolveAutomated(
  def: PlatformDef,
  username: string,
  options: ScanOptions,
): Promise<PlatformResult> {
  if (def.id !== 'github') {
    return platformResult(def, username, 'unavailable', 'No automated adapter exists for this platform.')
  }

  if (!isValidGithubUsername(username)) {
    return platformResult(
      def,
      username,
      'unavailable',
      'Not a valid GitHub username, so the API was not queried. Use the manual link.',
    )
  }

  const lookup = await lookupGithubUser(username, {
    signal: options.signal,
    fetchImpl: options.fetchImpl,
  })

  if (lookup.status === 'confirmed') {
    const p = lookup.profile
    const descriptor = p.name ? `Confirmed account: ${p.name}` : 'Confirmed account'
    return platformResult(
      def,
      username,
      'confirmed',
      `${descriptor} — ${p.publicRepos} public repositories, ${p.followers} followers.`,
      githubFacts(p),
    )
  }

  if (lookup.status === 'not_found') {
    return platformResult(def, username, 'not_found', 'GitHub returned HTTP 404: no account with this username.')
  }

  return platformResult(def, username, 'unavailable', lookup.reason)
}

/** Apply a user's manual verdict to one platform inside a scan. */
export function applyManualVerdict(
  scan: FootprintScan,
  platformId: string,
  verdict: 'found' | 'absent' | 'reset',
): FootprintScan {
  const status: PlatformResult['status'] =
    verdict === 'found' ? 'self_reported' : verdict === 'absent' ? 'not_found' : 'manual'

  const results = scan.results.map((result) => {
    if (result.platformId !== platformId || result.method === 'api') return result
    return {
      ...result,
      status,
      detail:
        verdict === 'found'
          ? 'You marked this account as existing. Self-attested, not API-verified.'
          : verdict === 'absent'
            ? 'You marked this account as not found. Self-attested.'
            : 'Manual check — open the link to verify.',
      checkedAt: new Date().toISOString(),
    }
  })

  return { ...scan, results, summary: summarise(results), finishedAt: new Date().toISOString() }
}
