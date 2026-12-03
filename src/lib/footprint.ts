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
}

export class FootprintScanError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FootprintScanError'
  }
}

export function summarise(results: PlatformResult[]): FootprintSummary {
  const confirmed = results.filter((r) => r.status === 'confirmed').length
  const selfReported = results.filter((r) => r.status === 'self_reported').length
  const present = confirmed + selfReported

  const weightPresent = results
    .filter((r) => r.status === 'confirmed' || r.status === 'self_reported')
    .reduce((sum, r) => sum + r.sensitivity, 0)
  const weightTotal = results.reduce((sum, r) => sum + r.sensitivity, 0)

  return {
    totalPlatforms: results.length,
    automated: results.filter((r) => r.method === 'api').length,
    confirmed: present,
    notFound: results.filter((r) => r.status === 'not_found').length,
    unavailable: results.filter((r) => r.status === 'unavailable').length,
    manual: results.filter((r) => r.status === 'manual').length,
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
  const total = PLATFORMS.length
  let completed = 0

  const results: PlatformResult[] = []

  for (const def of PLATFORMS) {
    if (options.signal?.aborted) break
    options.onProgress?.({ completed, total, current: def.name })

    if (def.automated) {
      results.push(await resolveAutomated(def, username, options))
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
