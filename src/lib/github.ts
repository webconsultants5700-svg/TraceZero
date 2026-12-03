/**
 * GitHub public account lookup — the one platform endpoint that is genuinely
 * queryable from a browser (CORS-enabled, unauthenticated, 60 req/hour/IP).
 *
 * Every failure mode is reported as `unavailable` rather than being guessed at.
 */

const API_ROOT = 'https://api.github.com'
const TIMEOUT_MS = 10_000

/** Mirrors GitHub's own username rules. */
export const GITHUB_USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

export function isValidGithubUsername(value: string): boolean {
  return GITHUB_USERNAME_RE.test(value)
}

export interface GithubProfile {
  login: string
  name: string | null
  bio: string | null
  company: string | null
  location: string | null
  publicRepos: number
  followers: number
  createdAt: string
  profileUrl: string
  avatarUrl: string | null
}

export type GithubLookupResult =
  | { status: 'confirmed'; profile: GithubProfile }
  | { status: 'not_found' }
  | { status: 'unavailable'; reason: string }

export interface GithubOptions {
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export async function lookupGithubUser(username: string, opts: GithubOptions = {}): Promise<GithubLookupResult> {
  if (!isValidGithubUsername(username)) {
    return { status: 'unavailable', reason: 'Not a valid GitHub username format, so no API request was made.' }
  }

  const fetchImpl = opts.fetchImpl ?? globalThis.fetch?.bind(globalThis)
  if (!fetchImpl) return { status: 'unavailable', reason: 'This browser cannot make network requests.' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? TIMEOUT_MS)
  const onAbort = () => controller.abort()
  opts.signal?.addEventListener('abort', onAbort)

  let response: Response
  try {
    response = await fetchImpl(`${API_ROOT}/users/${encodeURIComponent(username)}`, {
      method: 'GET',
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    })
  } catch {
    return {
      status: 'unavailable',
      reason: 'GitHub API unreachable (offline, blocked, or CORS restricted). Verify manually.',
    }
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }

  if (response.status === 404) return { status: 'not_found' }

  if (response.status === 403 || response.status === 429) {
    let resetHint = ''
    const remaining = response.headers.get('x-ratelimit-remaining')
    const reset = response.headers.get('x-ratelimit-reset')
    if (reset) {
      const at = Number.parseInt(reset, 10)
      if (Number.isFinite(at)) {
        resetHint = ` Resets at ${new Date(at * 1000).toLocaleTimeString()}.`
      }
    } else if (remaining === '0') {
      resetHint = ' Hourly quota exhausted.'
    }
    return {
      status: 'unavailable',
      reason: `GitHub rate limit reached (60 unauthenticated requests/hour).${resetHint} Use the manual link.`,
    }
  }

  if (!response.ok) {
    return { status: 'unavailable', reason: `GitHub API returned HTTP ${response.status}. Verify manually.` }
  }

  let raw: unknown
  try {
    raw = await response.json()
  } catch {
    return { status: 'unavailable', reason: 'GitHub returned an unreadable response.' }
  }

  if (typeof raw !== 'object' || raw === null) {
    return { status: 'unavailable', reason: 'GitHub returned an unexpected payload.' }
  }

  const data = raw as Record<string, unknown>
  const login = asString(data.login)
  if (!login) return { status: 'unavailable', reason: 'GitHub returned a payload without a login field.' }

  return {
    status: 'confirmed',
    profile: {
      login,
      name: asString(data.name),
      bio: asString(data.bio),
      company: asString(data.company),
      location: asString(data.location),
      publicRepos: asNumber(data.public_repos),
      followers: asNumber(data.followers),
      createdAt: asString(data.created_at) ?? '',
      profileUrl: asString(data.html_url) ?? `https://github.com/${login}`,
      avatarUrl: asString(data.avatar_url),
    },
  }
}
