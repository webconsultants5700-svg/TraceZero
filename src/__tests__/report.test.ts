import { describe, expect, it } from 'vitest'
import {
  REPORT_SCHEMA,
  REPORT_SCHEMA_VERSION,
  SELF_REPORTED_NOTE,
  buildReport,
  categoryBreakdown,
  hasCompletedAssessment,
  reportPdfLines,
  serialiseReportJson,
  summarisePassword,
} from '../lib/report'
import { INITIAL_STATE } from '../state/appStateCore'
import type { AppState, AuditRecord, PasswordCheck } from '../types'

function stateWith(overrides: Partial<AppState>): AppState {
  return { ...INITIAL_STATE, ...overrides }
}

const completedAudit: AuditRecord = {
  id: 'audit_1',
  completedAt: '2026-12-05T10:00:00.000Z',
  answers: { 'pw-manager': 'all', 'pw-unique': 'all' },
  score: 12,
  level: 'low',
  coverage: 0.3,
}

/** Sentinel that must never appear in any export — a stand-in for a hash prefix. */
const SENTINEL = 'H45HFRA6'

const passwordCheck: PasswordCheck = {
  id: 'pw_1',
  checkedAt: '2026-12-05T09:00:00.000Z',
  breached: true,
  occurrences: 42,
  prefix: SENTINEL,
  strengthBits: 30,
  strengthLabel: 'weak',
  entropyScore: 12,
}

describe('buildReport — empty state and drafts', () => {
  it('returns null when no completed assessment exists', () => {
    expect(buildReport(INITIAL_STATE)).toBeNull()
  })

  it('treats a draft-only state as having no completed assessment', () => {
    const draftOnly = stateWith({
      draftAnswers: { 'pw-manager': 'all', 'pcx-visibility': 'public' },
    })
    expect(buildReport(draftOnly)).toBeNull()
  })

  it('never leaks draft answers into the report', () => {
    const state = stateWith({
      audits: [completedAudit],
      draftAnswers: { 'pw-mfa': 'none' },
    })
    const report = buildReport(state)!
    expect(report.auditAnswers['pw-mfa']).toBeUndefined()
    expect(report.auditAnswers).toEqual(completedAudit.answers)
  })

  it('hasCompletedAssessment reflects completed records, not drafts', () => {
    expect(hasCompletedAssessment(INITIAL_STATE)).toBe(false)
    expect(hasCompletedAssessment(stateWith({ draftAnswers: { 'pw-manager': 'all' } }))).toBe(false)
    expect(hasCompletedAssessment(stateWith({ audits: [completedAudit] }))).toBe(true)
    expect(hasCompletedAssessment(stateWith({ passwordChecks: [passwordCheck] }))).toBe(true)
  })
})

describe('buildReport — schema and structure', () => {
  it('emits schema, schemaVersion, generatedAt and assessment date', () => {
    const state = stateWith({ audits: [completedAudit] })
    const report = buildReport(state, new Date('2026-12-06T12:00:00.000Z'))!

    expect(report.schema).toBe(REPORT_SCHEMA)
    expect(report.schemaVersion).toBe(REPORT_SCHEMA_VERSION)
    expect(report.generatedAt).toBe('2026-12-06T12:00:00.000Z')
    expect(report.assessmentDate).toBe(completedAudit.completedAt)
    expect(report.app).toEqual({
      name: 'TraceZero',
      version: '1.0.0',
      processing: 'client-side',
    })
  })

  it('uses the completed audit answers as the exported answer map', () => {
    const report = buildReport(stateWith({ audits: [completedAudit] }))!
    expect(report.auditAnswers).toEqual(completedAudit.answers)
  })
})

describe('category breakdown — assessed vs unassessed', () => {
  it('reports unassessed categories with null risk, never zero', () => {
    const report = buildReport(stateWith({ audits: [completedAudit] }))!
    const assessed = report.categoryBreakdown.filter((row) => row.assessed)
    const unassessed = report.categoryBreakdown.filter((row) => !row.assessed)

    expect(assessed.length).toBeGreaterThan(0)
    expect(unassessed.length).toBeGreaterThan(0)

    for (const row of unassessed) {
      expect(row.risk).toBeNull()
    }
    for (const row of assessed) {
      expect(typeof row.risk).toBe('number')
      expect(row.risk).toBeGreaterThanOrEqual(0)
      expect(row.risk).toBeLessThanOrEqual(100)
    }
  })

  it('projects engine CategoryScore risk into a null-safe row', () => {
    const rows = categoryBreakdown([
      {
        id: 'privacy_config',
        label: 'Privacy configuration',
        weight: 15,
        appliedWeight: 0,
        risk: 0, // engine default for unassessed
        assessed: false,
        evidence: [],
        sources: [],
      },
    ])
    expect(rows[0].assessed).toBe(false)
    expect(rows[0].risk).toBeNull()
  })
})

describe('secrets are never exported', () => {
  it('drops the hash prefix, record id and entropy score from the password summary', () => {
    const report = buildReport(stateWith({ passwordChecks: [passwordCheck] }))!
    expect(report.password).toEqual({
      checkedAt: passwordCheck.checkedAt,
      breached: true,
      occurrences: 42,
      strengthBits: 30,
      strengthLabel: 'weak',
    })
    const summary = summarisePassword(passwordCheck) as unknown as Record<string, unknown>
    expect('prefix' in summary).toBe(false)
    expect('id' in summary).toBe(false)
    expect('entropyScore' in summary).toBe(false)
  })

  it('keeps the hash prefix out of the JSON export', () => {
    const report = buildReport(stateWith({ passwordChecks: [passwordCheck] }))!
    const json = serialiseReportJson(report)
    expect(json).not.toContain(SENTINEL)
    expect(json).not.toContain('"prefix"')
  })

  it('keeps the hash prefix out of the PDF content', () => {
    const report = buildReport(stateWith({ passwordChecks: [passwordCheck] }))!
    const text = reportPdfLines(report)
      .map((line) => line.text)
      .join('\n')
    expect(text).not.toContain(SENTINEL)
  })

  it('redacts the prefix from the password category evidence', () => {
    const report = buildReport(stateWith({ passwordChecks: [passwordCheck] }))!
    const category = report.assessment.categories.find((c) => c.id === 'password_security')
    expect(category).toBeDefined()
    expect(category!.evidence.join(' ')).not.toContain(SENTINEL)
  })
})

describe('reportPdfLines include the required report content', () => {
  it('lists score, band, coverage, categories, findings and the self-reported note', () => {
    const report = buildReport(stateWith({ audits: [completedAudit] }))!
    const text = reportPdfLines(report)
      .map((line) => line.text)
      .join('\n')

    expect(text).toContain('TraceZero Privacy Report')
    expect(text).toContain('Score:')
    expect(text).toContain('Evidence coverage:')
    expect(text).toContain('Category breakdown')
    expect(text).toContain('not assessed')
    expect(text).toContain('Findings')
    expect(text).toContain('Recommendations')
    expect(text).toContain(SELF_REPORTED_NOTE)
  })
})
