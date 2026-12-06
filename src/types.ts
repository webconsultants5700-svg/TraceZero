/**
 * TraceZero — shared domain types.
 *
 * Important product invariant: no type in this file is allowed to reference a
 * raw password. Password checks are represented by metadata only.
 */

export type RiskLevel = 'low' | 'moderate' | 'high' | 'critical'

export type Severity = 'info' | 'low' | 'moderate' | 'high' | 'critical'

export type CategoryId =
  | 'password_security'
  | 'username_exposure'
  | 'public_footprint'
  | 'privacy_config'
  | 'security_practices'

export type PlatformCategory =
  | 'developer'
  | 'social'
  | 'creative'
  | 'professional'
  | 'community'
  | 'gaming'

/** How a platform result was produced. Only `api` results can be server-verified. */
export type CheckMethod = 'api' | 'manual'

/**
 * confirmed      — an API returned HTTP 200 for this exact username (server-verified)
 * not_found      — an API returned HTTP 404 (server-verified absence)
 * self_reported  — the user opened the manual link and asserted the account exists
 * manual         — a verification link is provided, nobody has checked it yet
 * unavailable    — an automated check was attempted but could not complete
 */
export type CheckStatus = 'confirmed' | 'not_found' | 'self_reported' | 'manual' | 'unavailable'

export interface PlatformResult {
  platformId: string
  name: string
  category: PlatformCategory
  status: CheckStatus
  /** Always present: the URL a human can open to verify with their own eyes. */
  profileUrl: string
  method: CheckMethod
  /** Human-readable context. Never fabricated — states exactly what happened. */
  detail: string | null
  checkedAt: string
  /** Identity-linkage weight of the platform (0..1). See lib/platforms.ts. */
  sensitivity: number
  /** Structured public facts, only when an API genuinely returned them. */
  facts: Record<string, string> | null
}

export interface FootprintSummary {
  totalPlatforms: number
  /** Results produced by an automated platform adapter. */
  automated: number
  /**
   * API-verified only: an endpoint returned HTTP 200 for this exact handle.
   * Self-attested verdicts are counted separately in `selfReported` and must
   * never be presented as independently verified.
   */
  confirmed: number
  /** User-asserted accounts. Evidence is real, but it is not server-verified. */
  selfReported: number
  /** HTTP 404 from an API, plus accounts the user marked as not found. */
  notFound: number
  /** Automated checks that were attempted but could not complete. */
  unavailable: number
  /** Links nobody has adjudicated yet. Unknown, never "safe". */
  manual: number
  /** 0..100 sensitivity-weighted share of consulted platforms where the username exists. */
  exposureIndex: number
}

export interface FootprintScan {
  id: string
  username: string
  startedAt: string
  finishedAt: string
  results: PlatformResult[]
  summary: FootprintSummary
  /** True when at least one automated endpoint answered (200 or 404). */
  verified: boolean
}

export type StrengthLabel = 'very weak' | 'weak' | 'fair' | 'strong' | 'excellent'

/**
 * Metadata about a password exposure check. Deliberately excludes any value
 * derived from the full password (no hash, no suffix, no length).
 */
export interface PasswordCheck {
  id: string
  checkedAt: string
  breached: boolean
  occurrences: number
  /** The 5-character SHA-1 prefix that was sent over the wire. Shown in the UI. */
  prefix: string
  strengthBits: number
  strengthLabel: StrengthLabel
  /** Local-only strength signals used by the risk engine after the input is cleared. */
  entropyScore: number
}

export type AuditAnswerMap = Record<string, string>

export interface AssessmentSnapshot {
  id: string
  at: string
  score: number
  protection: number
  level: RiskLevel
  coverage: number
  hasData: boolean
  categories: { id: CategoryId; risk: number; assessed: boolean }[]
  trigger: 'audit' | 'footprint' | 'password' | 'manual'
}

export interface AuditRecord {
  id: string
  completedAt: string
  answers: AuditAnswerMap
  score: number
  level: RiskLevel
  coverage: number
}

export interface Finding {
  id: string
  category: CategoryId
  severity: Severity
  title: string
  detail: string
  /** Concrete, non-generic advice. */
  recommendation: string
  /** Where the signal came from, so the user can audit our reasoning. */
  source: 'audit' | 'password-api' | 'footprint-api' | 'local'
}

export interface Recommendation {
  id: string
  priority: 'now' | 'soon' | 'later'
  title: string
  action: string
  /** Estimated risk-score points recoverable (transparent, shown in UI). */
  impact: number
  category: CategoryId
}

export interface CategoryScore {
  id: CategoryId
  label: string
  /** Configured weight in the model (percent). */
  weight: number
  /** Weight actually used after excluding unassessed categories. */
  appliedWeight: number
  /** 0..100 — higher means more risk. */
  risk: number
  assessed: boolean
  /** Plain-language reasons behind the number. */
  evidence: string[]
  /** Signals contributing, for the methodology page. */
  sources: ('audit' | 'password' | 'footprint')[]
}

export interface RiskAssessment {
  score: number
  protection: number
  level: RiskLevel
  /** Share of model weight backed by real evidence (0..1). */
  coverage: number
  hasData: boolean
  categories: CategoryScore[]
  findings: Finding[]
  recommendations: Recommendation[]
  computedAt: string
}

export type ReducedMotionPref = 'auto' | 'on' | 'off'

export interface Settings {
  displayName: string
  reducedMotion: ReducedMotionPref
  /** Auto-purge local history older than this many days. 0 = keep everything. */
  retentionDays: number
}

export interface AppState {
  schemaVersion: number
  settings: Settings
  footprintScans: FootprintScan[]
  passwordChecks: PasswordCheck[]
  audits: AuditRecord[]
  snapshots: AssessmentSnapshot[]
  draftAnswers: AuditAnswerMap
}

export interface ReportSubject {
  label: string
  username: string | null
}

/**
 * Redacted password metadata for reports and exports.
 *
 * Deliberately excludes the 5-character SHA-1 `prefix` (a fragment of a
 * password hash), the record `id`, and the internal `entropyScore`. A report
 * carries only the verdict — never anything derived from the password value.
 */
export interface PasswordReportSummary {
  checkedAt: string
  breached: boolean
  occurrences: number
  strengthBits: number
  strengthLabel: StrengthLabel
}

/**
 * Category row for the report's "assessed vs unassessed" breakdown.
 *
 * `risk` is null when a category carried no evidence, so an unmeasured area can
 * never be mistaken for a zero-risk result. This is a view over the risk
 * engine's `CategoryScore` output — not a second scoring model.
 */
export interface ReportCategoryRow {
  id: CategoryId
  label: string
  weight: number
  assessed: boolean
  /** 0..100 risk, or null when the category was not assessed (never 0). */
  risk: number | null
  appliedWeight: number
}

export interface TraceZeroReport {
  /** Stable schema identifier, e.g. 'tracezero.report'. */
  schema: string
  /** Incremented on any breaking change to this export's shape. */
  schemaVersion: number
  generatedAt: string
  /** Newest completed evidence timestamp, or null when nothing is on record. */
  assessmentDate: string | null
  app: { name: string; version: string; processing: 'client-side' }
  subject: ReportSubject
  /** Engine output with the hash prefix redacted from evidence strings. */
  assessment: RiskAssessment
  /** Null-safe category breakdown: unassessed areas have risk null, never 0. */
  categoryBreakdown: ReportCategoryRow[]
  footprint: FootprintScan | null
  /** Redacted password verdict — no prefix, hash or internal signals. */
  password: PasswordReportSummary | null
  /** Completed audit answers only. Drafts are never exported. */
  auditAnswers: AuditAnswerMap
  limitations: string[]
  disclosures: string[]
}
