import {
  AUDIT_SECTIONS,
  CATEGORY_META,
  answerRisk,
  riskyAnswerFindings,
  severityForRisk,
} from './audit'
import type {
  AuditAnswerMap,
  CategoryId,
  CategoryScore,
  Finding,
  FootprintScan,
  PasswordCheck,
  Recommendation,
  RiskAssessment,
  RiskLevel,
  PlatformResult,
} from '../types'

/**
 * TraceZero risk engine.
 *
 * Model shape (all weights are visible in this file and surfaced in the UI):
 *
 *   overall score = Σ(categoryRisk × categoryWeight) / Σ(assessedWeight) × 100
 *
 * A category is the weighted mean of its *measured* sub-signals only. A
 * sub-signal whose evidence is missing has `risk: null` and is dropped from the
 * mean with the remaining weights renormalised.
 *
 * The invariant that matters: an unmeasured area contributes NOTHING. It is not
 * scored as zero, because "we never asked" is not "you are safe". `coverage`
 * reports how much of the 100-point model is actually backed by evidence, and
 * the UI is expected to show it whenever coverage < 1.
 *
 * Impact figures are computed, not estimated: `evaluate()` is re-run with the
 * single signal or answer zeroed and the score difference is reported.
 */

export const MODEL_VERSION = '1.0.0'

/** Fixed display/iteration order — highest weight first, matching CATEGORY_META. */
export const CATEGORY_ORDER: readonly CategoryId[] = [
  'password_security',
  'username_exposure',
  'public_footprint',
  'privacy_config',
  'security_practices',
]

/**
 * Sub-signal weights, relative *within* their category.
 *
 * Exported so `lib/methodology.ts` can publish the real weights instead of a
 * hand-maintained copy. Scoring behaviour is unchanged by the export.
 */
export const SUB_SIGNAL_WEIGHTS = {
  passwordAudit: 55,
  passwordBreach: 25,
  passwordStrength: 20,
  usernameAudit: 50,
  usernameSpread: 50,
  footprintAudit: 50,
  footprintVisibility: 50,
} as const

const W = SUB_SIGNAL_WEIGHTS

/** Summed identity-linkage sensitivity at which visibility risk saturates. */
const SENSITIVITY_FULL_EXPOSURE = 2.5
/** Confirmed profiles at which cross-platform correlation risk saturates. */
const CORRELATION_FULL = 4

export interface RiskInput {
  answers: AuditAnswerMap
  password?: PasswordCheck | null
  footprint?: FootprintScan | null
}

type Source = 'audit' | 'password' | 'footprint'

interface SubSignal {
  id: string
  category: CategoryId
  label: string
  /** 0..1 (higher = more risk), or null when there is no evidence. */
  risk: number | null
  weight: number
  evidence: string
  source: Source
}

interface Mods {
  zeroQuestions: ReadonlySet<string>
  zeroSignals: ReadonlySet<string>
}

const NO_MODS: Mods = { zeroQuestions: new Set(), zeroSignals: new Set() }

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n))
const pct = (n: number): string => `${Math.round(n * 100)}%`

export function levelForScore(score: number): RiskLevel {
  if (score >= 75) return 'critical'
  if (score >= 50) return 'high'
  if (score >= 25) return 'moderate'
  return 'low'
}

/** Frequency in the Pwned Passwords corpus → 0..1 risk. */
function breachRisk(occurrences: number): number {
  if (occurrences <= 0) return 0
  if (occurrences <= 10) return 0.8
  if (occurrences <= 100) return 0.92
  return 1
}

/**
 * Weighted mean of answered audit questions in one category.
 *
 * Mirrors `auditCategoryRisk()` in audit.ts, with two additions: questions can
 * be zeroed (for impact simulation) and the denominator counts only answered
 * questions, so a partly-completed section is not diluted toward zero.
 * `__tests__/riskEngine.test.ts` asserts parity with auditCategoryRisk.
 */
function auditRisk(
  category: CategoryId,
  answers: AuditAnswerMap,
  zeroed: ReadonlySet<string>,
): { risk: number | null; answered: number; total: number } {
  const section = AUDIT_SECTIONS.find((s) => s.id === category)
  if (!section) return { risk: null, answered: 0, total: 0 }

  let weighted = 0
  let weightSum = 0
  let answered = 0

  for (const question of section.questions) {
    const risk = zeroed.has(question.id) ? 0 : answerRisk(question.id, answers)
    if (risk === null) continue
    answered += 1
    weighted += risk * question.weight
    weightSum += question.weight
  }

  return {
    risk: weightSum > 0 ? clamp01(weighted / weightSum) : null,
    answered,
    total: section.questions.length,
  }
}

/** Accounts the user owns on the scanned handle — API-confirmed or self-attested. */
function presentAccounts(scan: FootprintScan | null | undefined): PlatformResult[] {
  if (!scan) return []
  return scan.results.filter((r) => r.status === 'confirmed' || r.status === 'self_reported')
}

/**
 * Whether a scan produced any adjudicable evidence at all.
 *
 * This is the guard against the classic "unknown scored as safe" bug: a scan
 * where GitHub rate-limited and every other platform is a manual link tells us
 * nothing, and must yield risk: null rather than risk: 0.
 */
function scanHasEvidence(scan: FootprintScan | null | undefined): boolean {
  if (!scan) return false
  return scan.verified || presentAccounts(scan).length > 0
}

function buildSignals(input: RiskInput, mods: Mods): SubSignal[] {
  const { answers, password, footprint } = input
  const signals: SubSignal[] = []

  // ---------------------------------------------------------- password
  const pwAudit = auditRisk('password_security', answers, mods.zeroQuestions)
  signals.push({
    id: 'password.audit',
    category: 'password_security',
    label: 'Password hygiene (self-reported)',
    risk: pwAudit.risk,
    weight: W.passwordAudit,
    evidence:
      pwAudit.risk === null
        ? 'Not assessed — no password-hygiene questions were answered.'
        : `${pwAudit.answered}/${pwAudit.total} password questions answered; self-reported risk ${pct(pwAudit.risk)}.`,
    source: 'audit',
  })

  const breach = password ? breachRisk(password.occurrences) : null
  signals.push({
    id: 'password.breach',
    category: 'password_security',
    label: 'Breach-corpus exposure',
    risk: mods.zeroSignals.has('password.breach') ? 0 : breach,
    weight: W.passwordBreach,
    evidence: password
      ? password.breached
        ? `Appears ${password.occurrences.toLocaleString()} time(s) in Pwned Passwords, matched locally against SHA-1 prefix ${password.prefix}.`
        : `Absent from Pwned Passwords. Only SHA-1 prefix ${password.prefix} left the device, alongside ${password.strengthBits}-bit local strength.`
      : 'No breach check has been run for this password.',
    source: 'password',
  })

  signals.push({
    id: 'password.strength',
    category: 'password_security',
    label: 'Estimated password strength',
    risk: password
      ? mods.zeroSignals.has('password.strength')
        ? 0
        : clamp01(1 - password.entropyScore / 100)
      : null,
    weight: W.passwordStrength,
    evidence: password
      ? `Estimated ${password.strengthBits} bits of entropy (${password.strengthLabel}), computed locally and never transmitted.`
      : 'No locally-computed strength estimate on record.',
    source: 'password',
  })

  // ---------------------------------------------------------- username
  const unAudit = auditRisk('username_exposure', answers, mods.zeroQuestions)
  signals.push({
    id: 'username.audit',
    category: 'username_exposure',
    label: 'Username hygiene (self-reported)',
    risk: unAudit.risk,
    weight: W.usernameAudit,
    evidence:
      unAudit.risk === null
        ? 'Not assessed — no username questions were answered.'
        : `${unAudit.answered}/${unAudit.total} username questions answered; self-reported risk ${pct(unAudit.risk)}.`,
    source: 'audit',
  })

  const present = presentAccounts(footprint)
  const hasEvidence = scanHasEvidence(footprint)
  const spreadRisk = hasEvidence
    ? clamp01(
        ((footprint?.summary.exposureIndex ?? 0) / 100) * 0.75 +
          Math.min(1, present.length / CORRELATION_FULL) * 0.25,
      )
    : null

  signals.push({
    id: 'username.spread',
    category: 'username_exposure',
    label: 'Handle reuse across platforms',
    risk: mods.zeroSignals.has('username.spread') ? 0 : spreadRisk,
    weight: W.usernameSpread,
    evidence: !footprint
      ? 'No username scan has been run.'
      : !hasEvidence
        ? 'Scan produced no verified or self-attested results, so exposure is unknown rather than zero.'
        : `${present.length} account(s) found on this handle (${footprint.summary.exposureIndex}% sensitivity-weighted exposure). ${footprint.summary.automated} platform(s) could be checked automatically; ${footprint.summary.manual} remain manual.`,
    source: 'footprint',
  })

  // --------------------------------------------------------- footprint
  const fpAudit = auditRisk('public_footprint', answers, mods.zeroQuestions)
  signals.push({
    id: 'footprint.audit',
    category: 'public_footprint',
    label: 'Profile visibility (self-reported)',
    risk: fpAudit.risk,
    weight: W.footprintAudit,
    evidence:
      fpAudit.risk === null
        ? 'Not assessed — no footprint questions were answered.'
        : `${fpAudit.answered}/${fpAudit.total} footprint questions answered; self-reported risk ${pct(fpAudit.risk)}.`,
    source: 'audit',
  })

  const totalSensitivity = present.reduce((sum, r) => sum + r.sensitivity, 0)
  const visibilityRisk = hasEvidence
    ? clamp01(totalSensitivity / SENSITIVITY_FULL_EXPOSURE)
    : null

  signals.push({
    id: 'footprint.visibility',
    category: 'public_footprint',
    label: 'Identity-linkable public profiles',
    risk: mods.zeroSignals.has('footprint.visibility') ? 0 : visibilityRisk,
    weight: W.footprintVisibility,
    evidence: !footprint
      ? 'No account scan has been run.'
      : !hasEvidence
        ? 'Scan produced no adjudicable results, so visibility is unknown rather than low.'
        : `${present.length} account(s) with combined identity-linkage weight ${totalSensitivity.toFixed(2)} (saturation at ${SENSITIVITY_FULL_EXPOSURE}).`,
    source: 'footprint',
  })

  // ------------------------------------- audit-only categories
  for (const category of ['privacy_config', 'security_practices'] as const) {
    const result = auditRisk(category, answers, mods.zeroQuestions)
    signals.push({
      id: `${category}.audit`,
      category,
      label: `${CATEGORY_META[category].label} (self-reported)`,
      risk: result.risk,
      weight: 100,
      evidence:
        result.risk === null
          ? `Not assessed — no ${CATEGORY_META[category].label.toLowerCase()} questions were answered.`
          : `${result.answered}/${result.total} questions answered; self-reported risk ${pct(result.risk)}.`,
      source: 'audit',
    })
  }

  return signals
}

interface Evaluation {
  score: number
  coverage: number
  assessedWeight: number
  categories: CategoryScore[]
  perCategory: Map<CategoryId, number | null>
  signals: SubSignal[]
}

function evaluate(input: RiskInput, mods: Mods): Evaluation {
  const signals = buildSignals(input, mods)
  const perCategory = new Map<CategoryId, number | null>()
  const rawCategories: { id: CategoryId; risk: number | null; evidence: string[]; sources: Source[] }[] = []

  let assessedWeight = 0
  let weightedRisk = 0

  for (const id of CATEGORY_ORDER) {
    const own = signals.filter((s) => s.category === id)
    const measured = own.filter((s): s is SubSignal & { risk: number } => s.risk !== null)

    let risk: number | null = null
    if (measured.length > 0) {
      const weightSum = measured.reduce((sum, s) => sum + s.weight, 0)
      risk =
        weightSum > 0
          ? clamp01(measured.reduce((sum, s) => sum + s.risk * s.weight, 0) / weightSum)
          : null
    }

    perCategory.set(id, risk)

    if (risk !== null) {
      const meta = CATEGORY_META[id]
      assessedWeight += meta.weight
      weightedRisk += risk * meta.weight
    }

    const sources: Source[] = []
    for (const s of measured) if (!sources.includes(s.source)) sources.push(s.source)

    // Evidence includes *unmeasured* sub-signals on purpose: a category must be
    // able to explain what is missing, not just render blank.
    const evidence = [
      ...measured.map((s) => s.evidence),
      ...own.filter((s) => s.risk === null).map((s) => s.evidence),
    ]

    rawCategories.push({ id, risk, evidence, sources })
  }

  const score = assessedWeight > 0 ? Math.round((weightedRisk / assessedWeight) * 100) : 0
  const coverage = assessedWeight / 100

  const categories: CategoryScore[] = rawCategories.map(({ id, risk, evidence, sources }) => {
    const meta = CATEGORY_META[id]
    return {
      id,
      label: meta.label,
      weight: meta.weight,
      // Share of the *assessed* model this category actually carries.
      appliedWeight: assessedWeight > 0 && risk !== null ? Math.round((meta.weight / assessedWeight) * 100) : 0,
      risk: risk === null ? 0 : Math.round(risk * 100),
      assessed: risk !== null,
      evidence,
      sources,
    }
  })

  return { score, coverage, assessedWeight, categories, perCategory, signals }
}

// ------------------------------------------------------------- findings

interface DraftFinding {
  id: string
  category: CategoryId
  severity: Severity_
  title: string
  detail: string
  recommendation: string
  source: Finding['source']
  impact: number
}

type Severity_ = Finding['severity']

const SEVERITY_RANK: Record<Severity_, number> = {
  info: 0,
  low: 1,
  moderate: 2,
  high: 3,
  critical: 4,
}

export function calculateRisk(input: RiskInput): RiskAssessment {
  const base = evaluate(input, NO_MODS)
  const baseline = base.score

  const drafts: DraftFinding[] = []
  const impact = (mods: Mods): number => Math.max(0, Math.round(baseline - evaluate(input, mods).score))

  // 1. Self-reported audit findings — one per risky answer, with its own copy.
  for (const finding of riskyAnswerFindings(input.answers)) {
    drafts.push({
      id: `audit.${finding.questionId}`,
      category: finding.category,
      severity: severityForRisk(finding.risk),
      title: finding.copy.title,
      detail: finding.copy.detail,
      recommendation: finding.copy.recommendation,
      source: 'audit',
      impact: impact({ zeroQuestions: new Set([finding.questionId]), zeroSignals: new Set() }),
    })
  }

  // 2. Live password findings.
  const password = input.password
  if (password?.breached) {
    drafts.push({
      id: 'password.breach',
      category: 'password_security',
      severity: password.occurrences > 100 ? 'critical' : 'high',
      title: `Password found in breach data ${password.occurrences.toLocaleString()} time(s)`,
      detail:
        'This password appears in the Pwned Passwords corpus. Credential-stuffing tools try known breached passwords first, so any account using it should be treated as reachable.',
      recommendation:
        'Change it everywhere it is used, starting with email and banking. Replace it with a generated password stored in a password manager, and enable two-factor authentication.',
      source: 'password-api',
      impact: impact({ zeroQuestions: new Set(), zeroSignals: new Set(['password.breach']) }),
    })
  }

  if (password && !password.breached && password.entropyScore < 60) {
    drafts.push({
      id: 'password.strength',
      category: 'password_security',
      severity: password.entropyScore < 35 ? 'high' : 'moderate',
      title: `Password strength is ${password.strengthLabel} (${password.strengthBits} bits)`,
      detail:
        'The password is not in any known breach corpus, but its estimated entropy is low enough that offline guessing would find it. Absence from a breach list is not proof of strength.',
      recommendation:
        'Use a 16-character passphrase or a password-manager-generated string. Target at least 90 bits of entropy.',
      source: 'local',
      impact: impact({ zeroQuestions: new Set(), zeroSignals: new Set(['password.strength']) }),
    })
  }

  // 3. Live footprint findings.
  const scan = input.footprint
  const present = presentAccounts(scan)
  const hasEvidence = scanHasEvidence(scan)

  if (scan && hasEvidence && present.length >= 2) {
    const names = present.slice(0, 5).map((r) => r.name).join(', ')
    const more = present.length > 5 ? ` and ${present.length - 5} more` : ''
    drafts.push({
      id: 'username.spread',
      category: 'username_exposure',
      severity: present.length >= 4 ? 'high' : 'moderate',
      title: `Handle links ${present.length} accounts into one identity`,
      detail: `The same handle was found on ${names}${more}. Anyone who searches it sees a single, correlatable profile spanning ${present.length} platforms.`,
      recommendation:
        'Use a distinct handle where audiences should not be connected, and keep sensitive platforms on a handle unrelated to your public identity.',
      source: 'footprint-api',
      impact: impact({ zeroQuestions: new Set(), zeroSignals: new Set(['username.spread']) }),
    })
  }

  if (scan && hasEvidence) {
    const totalSensitivity = present.reduce((sum, r) => sum + r.sensitivity, 0)
    if (totalSensitivity >= 0.7) {
      const linkable = present.filter((r) => r.sensitivity >= 0.55)
      drafts.push({
        id: 'footprint.visibility',
        category: 'public_footprint',
        severity: totalSensitivity >= 1.8 ? 'high' : 'moderate',
        title: 'Public profiles are strongly identity-linkable',
        detail: `${linkable.length} found account(s) are on platforms that tie a handle to a real name, employer or behavioural history (combined weight ${totalSensitivity.toFixed(2)}).`,
        recommendation:
          'Strip real names, employers, locations and contact details from public bios. Where a platform allows it, disable search-engine indexing of the profile.',
        source: 'footprint-api',
        impact: impact({ zeroQuestions: new Set(), zeroSignals: new Set(['footprint.visibility']) }),
      })
    }
  }

  // 4. Unmeasured-area advisory — an honesty signal, never a scored risk.
  if (base.assessedWeight > 0 && base.assessedWeight < 100) {
    const missing = base.categories.filter((c) => !c.assessed).map((c) => c.label)
    drafts.push({
      id: 'coverage.gap',
      category: 'privacy_config',
      severity: 'info',
      title: `${missing.length} assessment area(s) not measured`,
      detail: `No evidence exists yet for: ${missing.join(', ')}. These areas are excluded from the score rather than counted as safe, so the current figure understates the full picture.`,
      recommendation: 'Complete the privacy audit to bring all five areas into the score.',
      source: 'audit',
      impact: 0,
    })
  }

  const ordered = drafts.sort(
    (a, b) => b.impact - a.impact || SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
  )

  const findings: Finding[] = ordered.map((d) => ({
    id: d.id,
    category: d.category,
    severity: d.severity,
    title: d.title,
    detail: d.detail,
    recommendation: d.recommendation,
    source: d.source,
  }))

  const recommendations: Recommendation[] = ordered
    .filter((d) => d.impact > 0 || d.severity !== 'info')
    .map((d): Recommendation => ({
      id: `rec.${d.id}`,
      priority: d.impact >= 8 ? 'now' : d.impact >= 4 ? 'soon' : 'later',
      title: d.title,
      action: d.recommendation,
      impact: d.impact,
      category: d.category,
    }))
    .sort((a, b) => b.impact - a.impact)

  const hasData = base.assessedWeight > 0

  return {
    score: base.score,
    protection: 100 - base.score,
    level: levelForScore(base.score),
    coverage: Number(base.coverage.toFixed(2)),
    hasData,
    categories: base.categories,
    findings,
    recommendations,
    computedAt: new Date().toISOString(),
  }
}

/** First-render state. Never rendered as a result — `hasData` is false. */
export function emptyAssessment(): RiskAssessment {
  return calculateRisk({ answers: {} })
}
