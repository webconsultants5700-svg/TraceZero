/**
 * Reports & intelligence history — pure report-building logic.
 *
 * This module owns NO scoring of its own. A report is a view over the existing
 * dashboard derivation (`lib/dashboard.ts`), which already selects the newest
 * completed audit / password check / footprint scan and hands them to the one
 * risk engine (`lib/riskEngine.ts`). Draft answers never reach `buildDashboard`,
 * so they can never reach a report.
 *
 * Three invariants are enforced here on top of that:
 *
 *  1. COMPLETED ONLY. `buildReport` returns `null` unless at least one completed
 *     record exists. `auditAnswers` is always the completed record's answers —
 *     never `draftAnswers`.
 *  2. UNASSESSED IS NOT ZERO. `categoryBreakdown` projects the engine's
 *     `CategoryScore.risk` (which defaults to 0 for unassessed categories) into
 *     `risk: null`, so an unmeasured area can never be read as "0 risk".
 *  3. NO SECRETS. The engine embeds the 5-character SHA-1 `prefix` (a fragment
 *     of a password hash) into its evidence strings. That prefix is redacted
 *     from the exported assessment, and the password section carries only the
 *     verdict — never a hash, a prefix, a plaintext password or any internal
 *     signal. `jsPDF` is intentionally not imported here, so these functions
 *     stay testable under the node-only vitest environment.
 */
import type {
  AppState,
  CategoryScore,
  PasswordCheck,
  PasswordReportSummary,
  ReportCategoryRow,
  RiskAssessment,
  TraceZeroReport,
} from '../types'
import { buildDashboard } from './dashboard'

export const REPORT_SCHEMA = 'tracezero.report'
export const REPORT_SCHEMA_VERSION = 1
export const REPORT_APP_NAME = 'TraceZero'
export const REPORT_APP_VERSION = '1.0.0'

export const SELF_REPORTED_NOTE =
  'Audit answers are self-reported and have not been independently verified by TraceZero.'

export const REPORT_LIMITATIONS: readonly string[] = [
  SELF_REPORTED_NOTE,
  'An area with no evidence is excluded from the score, never counted as zero risk.',
  'Password and username results are point-in-time and may change after this report is generated.',
  'The password breach check matches only a SHA-1 prefix range and never transmits the password.',
  'Coverage below 100% means the score understates the full picture.',
]

export const REPORT_DISCLOSURES: readonly string[] = [
  'All processing happens in your browser; TraceZero stores nothing and receives no report data.',
  'This export contains no plaintext passwords, password hashes, or secrets of any kind.',
]

/** Visual replacement for a redacted hash fragment. */
const REDACTED_HASH_PREFIX = '\u2022\u2022\u2022\u2022\u2022' // "•••••"

/** A completed assessment exists only when a saved record does — drafts are not records. */
export function hasCompletedAssessment(state: AppState): boolean {
  return (
    state.audits.length > 0 ||
    state.passwordChecks.length > 0 ||
    state.footprintScans.length > 0
  )
}

/**
 * Redact the password verdict to metadata that cannot identify the password.
 * Excludes `prefix` (SHA-1 fragment), `id` and the internal `entropyScore`.
 */
export function summarisePassword(check: PasswordCheck): PasswordReportSummary {
  return {
    checkedAt: check.checkedAt,
    breached: check.breached,
    occurrences: check.occurrences,
    strengthBits: check.strengthBits,
    strengthLabel: check.strengthLabel,
  }
}

/**
 * Null-safe category breakdown. Unassessed categories get `risk: null` rather
 * than the engine's `0` default, making "not measured" impossible to confuse
 * with "no risk".
 */
export function categoryBreakdown(categories: readonly CategoryScore[]): ReportCategoryRow[] {
  return categories.map((category) => ({
    id: category.id,
    label: category.label,
    weight: category.weight,
    assessed: category.assessed,
    risk: category.assessed ? category.risk : null,
    appliedWeight: category.appliedWeight,
  }))
}

/**
 * Strip the known hash prefix from every evidence string in the assessment.
 * The only place the engine embeds a password-derived value is the
 * `password.breach` evidence line (`... SHA-1 prefix ${prefix}.`).
 */
function redactAssessment(assessment: RiskAssessment, prefix: string | null): RiskAssessment {
  if (!prefix) return assessment
  return {
    ...assessment,
    categories: assessment.categories.map((category) => ({
      ...category,
      evidence: category.evidence.map((line) => line.split(prefix).join(REDACTED_HASH_PREFIX)),
    })),
  }
}

/**
 * Build the exportable report from completed records only.
 *
 * Returns `null` when no completed assessment exists (an empty state, not a
 * zero score). The assessment itself comes from `buildDashboard`, so it is the
 * exact same weighted model the dashboard renders — never a parallel engine.
 */
export function buildReport(state: AppState, now: Date = new Date()): TraceZeroReport | null {
  if (!hasCompletedAssessment(state)) return null

  const model = buildDashboard(state)
  const { assessment, latestAudit, latestScan, latestPassword } = model

  return {
    schema: REPORT_SCHEMA,
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    assessmentDate: model.lastUpdated,
    app: {
      name: REPORT_APP_NAME,
      version: REPORT_APP_VERSION,
      processing: 'client-side',
    },
    subject: {
      label: state.settings.displayName.trim() || 'Anonymous',
      username: latestScan?.username ?? null,
    },
    assessment: redactAssessment(assessment, latestPassword?.prefix ?? null),
    categoryBreakdown: categoryBreakdown(assessment.categories),
    footprint: latestScan,
    password: latestPassword ? summarisePassword(latestPassword) : null,
    auditAnswers: latestAudit?.answers ?? {},
    limitations: [...REPORT_LIMITATIONS],
    disclosures: [...REPORT_DISCLOSURES],
  }
}

/** Stable, indented JSON for the `.json` download. */
export function serialiseReportJson(report: TraceZeroReport): string {
  return JSON.stringify(report, null, 2)
}

export interface ReportPdfLine {
  text: string
  /** 1 = title, 2 = section heading, 0 = body. */
  level: 0 | 1 | 2
}

/**
 * The text content of the PDF, as a flat list of styled lines.
 *
 * The page renders these with jsPDF, so the testable guarantee "no secret ever
 * reaches the PDF" reduces to "no secret reaches these lines" — testable here
 * without a DOM or jsPDF.
 */
export function reportPdfLines(report: TraceZeroReport): ReportPdfLine[] {
  const { assessment, categoryBreakdown, subject } = report
  const lines: ReportPdfLine[] = []

  lines.push({ text: 'TraceZero Privacy Report', level: 1 })
  lines.push({ text: `Generated ${report.generatedAt}`, level: 0 })
  if (report.assessmentDate) {
    lines.push({ text: `Assessment evidence as of ${report.assessmentDate}`, level: 0 })
  }
  lines.push({ text: '', level: 0 })

  lines.push({ text: 'Overall', level: 2 })
  lines.push({ text: `Score: ${assessment.score}/100 risk (${assessment.level} band)`, level: 0 })
  lines.push({ text: `Protection: ${assessment.protection}/100`, level: 0 })
  lines.push({ text: `Evidence coverage: ${Math.round(assessment.coverage * 100)}% of the model`, level: 0 })
  lines.push({ text: '', level: 0 })

  lines.push({ text: 'Category breakdown', level: 2 })
  for (const row of categoryBreakdown) {
    if (row.assessed && row.risk !== null) {
      lines.push({ text: `${row.label} (${row.weight}% weight): ${row.risk}/100 risk`, level: 0 })
    } else {
      lines.push({ text: `${row.label} (${row.weight}% weight): not assessed — excluded, not zero risk`, level: 0 })
    }
  }
  lines.push({ text: '', level: 0 })

  lines.push({ text: `Findings (${assessment.findings.length})`, level: 2 })
  if (assessment.findings.length === 0) {
    lines.push({ text: 'No findings in the measured areas.', level: 0 })
  } else {
    for (const finding of assessment.findings) {
      lines.push({ text: `- [${finding.severity}] ${finding.title}`, level: 0 })
      lines.push({ text: `  ${finding.recommendation}`, level: 0 })
    }
  }
  lines.push({ text: '', level: 0 })

  lines.push({ text: `Recommendations (${assessment.recommendations.length})`, level: 2 })
  if (assessment.recommendations.length === 0) {
    lines.push({ text: 'No recommendations.', level: 0 })
  } else {
    for (const recommendation of assessment.recommendations) {
      lines.push({ text: `- [${recommendation.priority}] ${recommendation.title} — ${recommendation.action}`, level: 0 })
    }
  }
  lines.push({ text: '', level: 0 })

  lines.push({ text: 'Provenance & disclosures', level: 2 })
  for (const item of report.limitations) lines.push({ text: `- ${item}`, level: 0 })
  for (const item of report.disclosures) lines.push({ text: `- ${item}`, level: 0 })
  lines.push({ text: '', level: 0 })

  lines.push({
    text: `Subject: ${subject.label}${subject.username ? ` (@${subject.username})` : ''}`,
    level: 0,
  })
  lines.push({ text: 'Reported by TraceZero, generated entirely in the browser.', level: 0 })

  return lines
}
