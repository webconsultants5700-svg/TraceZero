import type { CheckStatus, PlatformCategory, PlatformResult } from '../types'

/**
 * Platform catalog.
 *
 * HONESTY MODEL — read this before adding an entry.
 * Browsers can only check an endpoint directly if that endpoint sends permissive
 * CORS headers. GitHub's public API does. Almost nothing else does: X, Instagram,
 * Facebook, LinkedIn, Reddit, TikTok and friends all block cross-origin reads
 * (and several require auth or a login wall). Attempting a `no-cors` fetch and
 * inferring existence from the opaque response would produce guesses, which this
 * product refuses to do.
 *
 * So: exactly one platform is server-verified (`automated: true`). Every other
 * platform ships a precise deep link plus a self-attestation control. The UI
 * labels which is which, always.
 *
 * `sensitivity` is an identity-linkage weight: how strongly a confirmed account
 * ties the username to a real person or to behavioural history. Used by the risk
 * engine, documented on the Methodology page.
 */
export interface PlatformDef {
  id: string
  name: string
  category: PlatformCategory
  sensitivity: number
  automated: boolean
  /** 'profile' = direct profile URL, 'search' = platform search page. */
  linkKind: 'profile' | 'search'
  url: (username: string) => string
  note?: string
}

export const PLATFORM_CATEGORY_LABELS: Record<PlatformCategory, string> = {
  developer: 'Code & packages',
  social: 'Social',
  professional: 'Professional & portfolio',
  community: 'Community',
  creative: 'Creative & publishing',
  gaming: 'Gaming & streaming',
}

const clean = (u: string) => encodeURIComponent(u)

export const PLATFORMS: PlatformDef[] = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'developer',
    sensitivity: 0.75,
    automated: true,
    linkKind: 'profile',
    url: (u) => `https://github.com/${clean(u)}`,
    note: 'Server-verified through the public GitHub REST API.',
  },
  {
    id: 'gitlab',
    name: 'GitLab',
    category: 'developer',
    sensitivity: 0.65,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://gitlab.com/${clean(u)}`,
  },
  {
    id: 'codeberg',
    name: 'Codeberg',
    category: 'developer',
    sensitivity: 0.4,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://codeberg.org/${clean(u)}`,
  },
  {
    id: 'npm',
    name: 'npm',
    category: 'developer',
    sensitivity: 0.5,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.npmjs.com/~${clean(u)}`,
    note: 'npm profile URLs replace dots and underscores; a miss here is not proof of absence.',
  },
  {
    id: 'pypi',
    name: 'PyPI',
    category: 'developer',
    sensitivity: 0.4,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://pypi.org/user/${clean(u)}/`,
  },
  {
    id: 'x',
    name: 'X',
    category: 'social',
    sensitivity: 0.85,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://x.com/${clean(u)}`,
    note: 'May require a login to view.',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'social',
    sensitivity: 0.85,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.instagram.com/${clean(u)}/`,
    note: 'Often shows a login wall to logged-out visitors.',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    category: 'social',
    sensitivity: 0.95,
    automated: false,
    linkKind: 'search',
    url: (u) => `https://www.facebook.com/search/top?q=${clean(u)}`,
    note: 'Profile URLs are numeric or vanity, so this opens a name search.',
  },
  {
    id: 'reddit',
    name: 'Reddit',
    category: 'social',
    sensitivity: 0.7,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.reddit.com/user/${clean(u)}/`,
    note: 'Comment and post history is publicly readable.',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    category: 'social',
    sensitivity: 0.7,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.tiktok.com/@${clean(u)}`,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'social',
    sensitivity: 0.6,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.youtube.com/@${clean(u)}`,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'social',
    sensitivity: 0.65,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://t.me/${clean(u)}`,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    category: 'social',
    sensitivity: 0.55,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.pinterest.com/${clean(u)}/`,
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    category: 'professional',
    sensitivity: 1,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.linkedin.com/in/${clean(u)}/`,
    note: 'Vanity URLs differ from usernames; this is the most common public pattern.',
  },
  {
    id: 'behance',
    name: 'Behance',
    category: 'professional',
    sensitivity: 0.7,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.behance.net/${clean(u)}`,
  },
  {
    id: 'dribbble',
    name: 'Dribbble',
    category: 'professional',
    sensitivity: 0.6,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://dribbble.com/${clean(u)}`,
  },
  {
    id: 'medium',
    name: 'Medium',
    category: 'professional',
    sensitivity: 0.65,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://medium.com/@${clean(u)}`,
  },
  {
    id: 'keybase',
    name: 'Keybase',
    category: 'community',
    sensitivity: 0.8,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://keybase.io/${clean(u)}`,
    note: 'Links cryptographic identities and often other social accounts.',
  },
  {
    id: 'hackernews',
    name: 'Hacker News',
    category: 'community',
    sensitivity: 0.5,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://news.ycombinator.com/user?id=${clean(u)}`,
    note: 'Usernames are case-sensitive on Hacker News.',
  },
  {
    id: 'devto',
    name: 'DEV Community',
    category: 'community',
    sensitivity: 0.55,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://dev.to/${clean(u)}`,
  },
  {
    id: 'steam',
    name: 'Steam',
    category: 'gaming',
    sensitivity: 0.5,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://steamcommunity.com/id/${clean(u)}`,
    note: 'Only matches accounts that set a custom URL.',
  },
  {
    id: 'twitch',
    name: 'Twitch',
    category: 'gaming',
    sensitivity: 0.55,
    automated: false,
    linkKind: 'profile',
    url: (u) => `https://www.twitch.tv/${clean(u)}`,
  },
]

export const PLATFORM_BY_ID: Record<string, PlatformDef> = Object.fromEntries(
  PLATFORMS.map((p) => [p.id, p]),
)

export const AUTOMATED_PLATFORMS = PLATFORMS.filter((p) => p.automated)

export function platformResult(
  def: PlatformDef,
  username: string,
  status: CheckStatus,
  detail: string | null,
  facts: Record<string, string> | null = null,
): PlatformResult {
  return {
    platformId: def.id,
    name: def.name,
    category: def.category,
    status,
    profileUrl: def.url(username),
    method: def.automated ? 'api' : 'manual',
    detail,
    checkedAt: new Date().toISOString(),
    sensitivity: def.sensitivity,
    facts,
  }
}

/** Basic shaping so odd characters never reach a URL unescaped. */
export function sanitiseUsername(input: string): string {
  return input.trim().replace(/^@+/, '')
}

export function validateUsername(input: string): { ok: true; value: string } | { ok: false; reason: string } {
  const value = sanitiseUsername(input)
  if (!value) return { ok: false, reason: 'Enter a username to scan.' }
  if (value.length < 2) return { ok: false, reason: 'Usernames are at least 2 characters.' }
  if (value.length > 39) return { ok: false, reason: 'Usernames are at most 39 characters.' }
  if (!/^[A-Za-z0-9._-]+$/.test(value)) {
    return { ok: false, reason: 'Use only letters, numbers, dots, underscores and hyphens.' }
  }
  if (/^[._-]/.test(value)) return { ok: false, reason: 'Usernames do not start with a separator.' }
  return { ok: true, value }
}
