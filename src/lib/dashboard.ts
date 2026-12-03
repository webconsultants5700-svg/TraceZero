/**
 * Dashboard derivation.
 *
 * The dashboard owns no scoring logic of its own: it selects the newest piece
 * of evidence per source and hands it to `calculateRisk`. This file exists so
 * that selection, activity ordering and empty-state decisions are testable
 * without mounting React.
 */
import type {
  AppState,
  AuditRecord,
  CategoryId,
  FootprintScan,
  PasswordCheck,
  RiskAssessment,
  Severity,
} from '../types'
import { calculateRisk } from './riskEngine'

export type ActivityKind = 'password' | 'footprint' | 'audit'

export interface DashboardActivity {
  id: string
  kind: ActivityKind
  at: string
  title: string
  detail: string
  href: string
}

export interface DashboardModel {
  assessment: RiskAssessment
  latestAudit: AuditRecord | null
  latestScan: FootprintScan | null
  latestPassword: PasswordCheck | null
  activity: DashboardActivity[]
  /** Categories with real evidence behind them. */
  assessedCount: number
  totalCategories: number
  /** Newest evidence timestamp, or null when nothing has been recorded. */
  lastUpdated: string | null
}

/** Where each area is actually measured, for "Not assessed" call-to-action. */
export const CATEGORY_ACTIONS: Record<CategoryId, { to: string; label: string }> = {
  password_security: { to: '/password', label: 'Check a password' },
  username_exposure: { to: '/username', label: 'Scan a username' },
  public_footprint: { to: '/username', label: 'Scan a username' },
  privacy_config: { to: '/audit', label: 'Open the audit' },
  security_practices: { to: '/audit', label: 'Open the audit' },
}

export const SEVERITY_TONE: Record<Severity, 'neutral' | 'low' | 'moderate' | 'high' | 'critical'> = {
  info: 'neutral',
  low: 'low',
  moderate: 'moderate',
  high: 'high',
  critical: 'critical',
}

export const SEVERITY_LABEL: Record<Severity, string> = {
  info: 'Info',
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  critical: 'Critical',
}

/** Newest record by its own timestamp; unparseable timestamps are ignored. */
function newest<T>(items: readonly T[], at: (item: T) => string): T | null {
  let best: T | null = null
  let bestTime = Number.NEGATIVE_INFINITY
  for (const item of items) {
    const time = Date.parse(at(item))
    if (!Number.isNaN(time) && time > bestTime) {
      best = item
      bestTime = time
    }
  }
  return best
}

function passwordActivity(check: PasswordCheck): DashboardActivity {
  return {
    id: `password:${check.id}`,
    kind: 'password',
    at: check.checkedAt,
    title: 'Password exposure check',
    detail: check.breached
      ? `Seen ${check.occurrences.toLocaleString()} time(s) in the Pwned Passwords corpus.`
      : `Not present in the Pwned Passwords corpus. Locally rated ${check.strengthLabel}.`,
    href: '/password',
  }
}

function footprintActivity(scan: FootprintScan): DashboardActivity {
  const { confirmed, totalPlatforms } = scan.summary
  return {
    id: `footprint:${scan.id}`,
    kind: 'footprint',
    at: scan.finishedAt,
    title: `Username scan · @${scan.username}`,
    detail: scan.verified
      ? `${confirmed} confirmed profile(s) across ${totalPlatforms} platform(s) checked.`
      : `No automated endpoint answered; ${totalPlatforms} platform(s) left for manual review.`,
    href: '/username',
  }
}

function auditActivity(record: AuditRecord): DashboardActivity {
  return {
    id: `audit:${record.id}`,
    kind: 'audit',
    at: record.completedAt,
    title: 'Privacy audit completed',
    detail: `${record.score}/100 risk · ${Math.round(record.coverage * 100)}% of the model measured.`,
    href: '/audit',
  }
}

/** Most recent evidence first. Snapshots are excluded: they summarise the same events. */
function buildActivity(state: AppState): DashboardActivity[] {
  const items: DashboardActivity[] = [
    ...state.passwordChecks.map(passwordActivity),
    ...state.footprintScans.map(footprintActivity),
    ...state.audits.map(auditActivity),
  ]

  return items
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 6)
}

export function buildDashboard(state: AppState): DashboardModel {
  const latestAudit = newest(state.audits, (record) => record.completedAt)
  const latestScan = newest(state.footprintScans, (scan) => scan.finishedAt)
  const latestPassword = newest(state.passwordChecks, (check) => check.checkedAt)

  // Draft answers are deliberately ignored: an incomplete questionnaire is not evidence.
  const assessment: RiskAssessment = calculateRisk({
    answers: latestAudit?.answers ?? {},
    password: latestPassword,
    footprint: latestScan,
  })

  const timestamps = [latestAudit?.completedAt, latestScan?.finishedAt, latestPassword?.checkedAt]
    .flatMap((value) => {
      if (!value) return []
      const time = Date.parse(value)
      return Number.isNaN(time) ? [] : [time]
    })
    .sort((a, b) => b - a)

  return {
    assessment,
    latestAudit,
    latestScan,
    latestPassword,
    activity: buildActivity(state),
    assessedCount: assessment.categories.filter((category) => category.assessed).length,
    totalCategories: assessment.categories.length,
    lastUpdated: timestamps.length > 0 ? new Date(timestamps[0]).toISOString() : null,
  }
}
