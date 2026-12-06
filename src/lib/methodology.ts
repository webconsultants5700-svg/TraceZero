/**
 * Methodology — the published scoring model, in one pure module.
 *
 * This module owns NO scoring logic. Every number on the methodology page is
 * read from the modules that actually compute a score:
 *
 *   • category weights  → `CATEGORY_META` in lib/audit.ts (30 / 25 / 20 / 15 / 10)
 *   • sub-signal weights → `SUB_SIGNAL_WEIGHTS` in lib/riskEngine.ts
 *   • risk bands         → `LEVEL_META` / `levelForScore` in lib/levels.ts
 *
 * There is deliberately no second copy of the weights here: the page renders
 * these functions, so the published methodology can never drift from the code
 * that computes a real score. `__tests__/methodology.test.ts` asserts this
 * non-drift property.
 */
import { CATEGORY_META } from './audit'
import { MODEL_VERSION, SUB_SIGNAL_WEIGHTS } from './riskEngine'
import { LEVEL_META } from './levels'
import { SELF_REPORTED_NOTE } from './report'
import type { CategoryId, RiskLevel } from '../types'

/** Re-exported so the page and report share one disclaimer sentence. */
export { SELF_REPORTED_NOTE }

/** The engine's model version, surfaced on the page. */
export const METHODOLOGY_MODEL_VERSION = MODEL_VERSION

/** Fixed display order — highest weight first, matching the risk engine. */
export const METHODOLOGY_CATEGORY_ORDER: readonly CategoryId[] = [
  'password_security',
  'username_exposure',
  'public_footprint',
  'privacy_config',
  'security_practices',
]

export const SCORING_FORMULA =
  'overall score = Σ(categoryRisk × categoryWeight) ÷ Σ(assessedWeight) × 100'

export const UNMEASURED_POLICY =
  'An area with no evidence carries risk null — not zero — and is dropped from both the numerator and the denominator. Coverage reports the share of the 100-point model that is actually backed by evidence.'

export type MethodologySource = 'audit' | 'password' | 'footprint'

export interface SubSignalMethodology {
  id: string
  label: string
  /** Relative weight within its category (percent; sums to 100 per category). */
  weight: number
  /** Where this signal's evidence comes from. */
  source: MethodologySource
}

export interface CategoryMethodology {
  id: CategoryId
  label: string
  short: string
  /** Model weight (percent; sums to 100 across the five categories). */
  weight: number
  description: string
  subSignals: SubSignalMethodology[]
}

/**
 * Sub-signal structure mirrors `buildSignals()` in lib/riskEngine.ts. Weights
 * are read straight from `SUB_SIGNAL_WEIGHTS` — the same constants the engine
 * multiplies by — so a published sub-signal weight is the engine's weight.
 */
const SUBSIGNALS: Record<CategoryId, readonly SubSignalMethodology[]> = {
  password_security: [
    {
      id: 'password.audit',
      label: 'Password hygiene (self-reported)',
      source: 'audit',
      weight: SUB_SIGNAL_WEIGHTS.passwordAudit,
    },
    {
      id: 'password.breach',
      label: 'Breach-corpus exposure',
      source: 'password',
      weight: SUB_SIGNAL_WEIGHTS.passwordBreach,
    },
    {
      id: 'password.strength',
      label: 'Estimated password strength',
      source: 'password',
      weight: SUB_SIGNAL_WEIGHTS.passwordStrength,
    },
  ],
  username_exposure: [
    {
      id: 'username.audit',
      label: 'Username hygiene (self-reported)',
      source: 'audit',
      weight: SUB_SIGNAL_WEIGHTS.usernameAudit,
    },
    {
      id: 'username.spread',
      label: 'Handle reuse across platforms',
      source: 'footprint',
      weight: SUB_SIGNAL_WEIGHTS.usernameSpread,
    },
  ],
  public_footprint: [
    {
      id: 'footprint.audit',
      label: 'Profile visibility (self-reported)',
      source: 'audit',
      weight: SUB_SIGNAL_WEIGHTS.footprintAudit,
    },
    {
      id: 'footprint.visibility',
      label: 'Identity-linkable public profiles',
      source: 'footprint',
      weight: SUB_SIGNAL_WEIGHTS.footprintVisibility,
    },
  ],
  privacy_config: [
    {
      id: 'privacy_config.audit',
      label: 'Privacy configuration (self-reported)',
      source: 'audit',
      weight: 100,
    },
  ],
  security_practices: [
    {
      id: 'security_practices.audit',
      label: 'Security practices (self-reported)',
      source: 'audit',
      weight: 100,
    },
  ],
}

export function categoryMethodologies(): CategoryMethodology[] {
  return METHODOLOGY_CATEGORY_ORDER.map((id) => {
    const meta = CATEGORY_META[id]
    return {
      id,
      label: meta.label,
      short: meta.short,
      weight: meta.weight,
      description: meta.description,
      subSignals: SUBSIGNALS[id].map((signal) => ({ ...signal })),
    }
  })
}

export interface RiskBandMethodology {
  level: RiskLevel
  label: string
  /** Inclusive lower bound. */
  min: number
  /** Inclusive upper bound (100 for the top band). */
  max: number
  /** Human-readable range, e.g. "25–49". */
  range: string
  blurb: string
  hex: string
}

/** Documented band boundaries; tests assert these match `levelForScore()`. */
export const RISK_BAND_EDGES: Record<Exclude<RiskLevel, 'low'>, number> = {
  moderate: 25,
  high: 50,
  critical: 75,
}

export function riskBands(): RiskBandMethodology[] {
  const bands: ReadonlyArray<{ level: RiskLevel; min: number; max: number }> = [
    { level: 'low', min: 0, max: 24 },
    { level: 'moderate', min: 25, max: 49 },
    { level: 'high', min: 50, max: 74 },
    { level: 'critical', min: 75, max: 100 },
  ]
  return bands.map(({ level, min, max }) => {
    const meta = LEVEL_META[level]
    return {
      level,
      label: meta.label,
      min,
      max,
      range: max === 100 ? `${min}–100` : `${min}–${max}`,
      blurb: meta.blurb,
      hex: meta.hex,
    }
  })
}

export type DataSourceKind = 'breach-corpus' | 'profile-api' | 'manual-links' | 'self-reported'

export interface DataSourceMethodology {
  name: string
  kind: DataSourceKind
  purpose: string
  /** Exactly what leaves the browser for this source. */
  transmitted: string
  limitation: string
  url?: string
}

export function dataSources(): DataSourceMethodology[] {
  return [
    {
      name: 'Have I Been Pwned — Pwned Passwords (range API)',
      kind: 'breach-corpus',
      purpose: 'Determines whether a password has appeared in a known breach corpus.',
      transmitted:
        'Only the first 5 characters of the SHA-1 hash, using the k-anonymity range protocol. The password and its full hash never leave the device.',
      limitation: 'A negative result is not proof of strength, and the corpus is necessarily incomplete.',
      url: 'https://haveibeenpwned.com/API/v3#PwnedPasswords',
    },
    {
      name: 'GitHub public REST API',
      kind: 'profile-api',
      purpose: 'Confirms whether a username exists on GitHub and reads its public profile.',
      transmitted:
        'The username only, over an unauthenticated CORS request (60 requests/hour/IP).',
      limitation:
        'Rate-limited, and the only platform endpoint queryable from a browser. Every other platform is delivered as a manual verification link.',
      url: 'https://docs.github.com/en/rest',
    },
    {
      name: 'Platform catalog — manual verification links',
      kind: 'manual-links',
      purpose: 'Covers the ~20 platforms with no browser-friendly public API.',
      transmitted:
        'Nothing. A link opens the public profile page in a new tab; the user adjudicates presence or absence.',
      limitation:
        'Results are self-attested until confirmed. Automated endpoints answer for GitHub only.',
    },
    {
      name: 'Privacy audit — self-reported questionnaire',
      kind: 'self-reported',
      purpose:
        'Measures password hygiene, username hygiene, profile visibility, privacy configuration and security practices.',
      transmitted:
        'Nothing. Answers are held in memory and never leave the browser.',
      limitation: SELF_REPORTED_NOTE,
    },
  ]
}

export function limitations(): string[] {
  return [
    SELF_REPORTED_NOTE,
    'A breach-corpus absence is not proof of strength: a password absent from Pwned Passwords may still be weak or exposed in an unreported breach.',
    'Only GitHub can be checked automatically; the remaining platforms are manual links, so a username scan is partly self-attested.',
    'The score is a point-in-time snapshot of the newest evidence. It does not monitor continuously.',
    UNMEASURED_POLICY,
  ]
}
