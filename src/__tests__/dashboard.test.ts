import { describe, expect, it } from 'vitest'
import { AUDIT_SECTIONS } from '../lib/audit'
import { buildDashboard, CATEGORY_ACTIONS } from '../lib/dashboard'
import type {
  AppState,
  AuditAnswerMap,
  CategoryId,
  FootprintScan,
  PasswordCheck,
} from '../types'

// --------------------------------------------------------------- fixtures

function emptyState(): AppState {
  return {
    schemaVersion: 1,
    settings: { displayName: '', reducedMotion: 'auto', retentionDays: 0 },
    footprintScans: [],
    passwordChecks: [],
    audits: [],
    snapshots: [],
    draftAnswers: {},
  }
}

function answersFor(sectionId: CategoryId, pick: 'best' | 'worst'): AuditAnswerMap {
  const out: AuditAnswerMap = {}
  const section = AUDIT_SECTIONS.find((s) => s.id === sectionId)
  if (!section) throw new Error(`no audit section ${sectionId}`)
  for (const question of section.questions) {
    const sorted = [...question.options].sort((a, b) => a.risk - b.risk)
    out[question.id] = pick === 'best' ? sorted[0].id : sorted[sorted.length - 1].id
  }
  return out
}

function passwordCheck(overrides: Partial<PasswordCheck> = {}): PasswordCheck {
  return {
    id: 'pw_1',
    checkedAt: '2026-01-01T00:00:00.000Z',
    breached: false,
    occurrences: 0,
    prefix: 'ABCDE',
    strengthBits: 95,
    strengthLabel: 'excellent',
    entropyScore: 95,
    ...overrides,
  }
}

function scan(overrides: Partial<FootprintScan> = {}): FootprintScan {
  return {
    id: 'scan_1',
    username: 'tester',
    startedAt: '2026-01-02T00:00:00.000Z',
    finishedAt: '2026-01-02T00:00:05.000Z',
    results: [],
    summary: {
      totalPlatforms: 0,
      automated: 0,
      confirmed: 0,
      selfReported: 0,
      notFound: 0,
      unavailable: 0,
      manual: 0,
      exposureIndex: 0,
    },
    verified: false,
    ...overrides,
  }
}

// ------------------------------------------------------------------ tests

describe('buildDashboard — empty state', () => {
  it('reports no data and never promotes an unassessed area to a measured 0', () => {
    const model = buildDashboard(emptyState())

    expect(model.assessment.hasData).toBe(false)
    expect(model.assessment.coverage).toBe(0)
    expect(model.assessment.score).toBe(0)
    expect(model.assessedCount).toBe(0)
    expect(model.totalCategories).toBe(5)
    expect(model.lastUpdated).toBeNull()
    expect(model.activity).toEqual([])

    for (const category of model.assessment.categories) {
      expect(category.assessed).toBe(false)
      expect(category.appliedWeight).toBe(0)
    }
  })

  it('invents no findings, recommendations or activity from nothing', () => {
    const model = buildDashboard(emptyState())
    // A missing measurement must not fabricate issues, but it also must not
    // claim the user is clean — the UI keys that decision off hasData.
    expect(model.assessment.recommendations).toEqual([])
    expect(model.activity).toHaveLength(0)
  })
})

describe('buildDashboard — partial evidence', () => {
  it('marks only the password area assessed when only a password check exists', () => {
    const state = { ...emptyState(), passwordChecks: [passwordCheck()] }
    const model = buildDashboard(state)
    const byId = Object.fromEntries(model.assessment.categories.map((c) => [c.id, c]))

    expect(model.assessment.hasData).toBe(true)
    expect(byId.password_security.assessed).toBe(true)
    expect(byId.username_exposure.assessed).toBe(false)
    expect(byId.public_footprint.assessed).toBe(false)
    expect(byId.privacy_config.assessed).toBe(false)
    expect(byId.security_practices.assessed).toBe(false)

    // Coverage is genuinely partial, not silently rounded up to "complete".
    expect(model.assessment.coverage).toBeGreaterThan(0)
    expect(model.assessment.coverage).toBeLessThan(1)
    expect(model.assessedCount).toBe(1)
  })

  it('measures a single audit category without claiming the others', () => {
    const state = {
      ...emptyState(),
      audits: [
        {
          id: 'audit_1',
          completedAt: '2026-01-03T00:00:00.000Z',
          answers: answersFor('privacy_config', 'worst'),
          score: 0,
          level: 'low' as const,
          coverage: 0,
        },
      ],
    }
    const model = buildDashboard(state)
    const byId = Object.fromEntries(model.assessment.categories.map((c) => [c.id, c]))

    expect(byId.privacy_config.assessed).toBe(true)
    expect(byId.password_security.assessed).toBe(false)
    expect(byId.security_practices.assessed).toBe(false)
    expect(model.assessment.coverage).toBeLessThan(1)
  })

  it('excludes draft answers — an unfinished questionnaire is not evidence', () => {
    const state = {
      ...emptyState(),
      draftAnswers: answersFor('privacy_config', 'worst'),
    }
    const model = buildDashboard(state)
    expect(model.assessment.hasData).toBe(false)
    expect(model.assessment.categories.every((c) => !c.assessed)).toBe(true)
  })
})

describe('buildDashboard — activity', () => {
  it('orders recorded evidence newest first and fabricates no extra rows', () => {
    const state = {
      ...emptyState(),
      passwordChecks: [passwordCheck({ checkedAt: '2026-01-01T00:00:00.000Z' })],
      footprintScans: [scan({ finishedAt: '2026-02-01T00:00:00.000Z' })],
    }
    const model = buildDashboard(state)

    expect(model.activity).toHaveLength(2)
    expect(model.activity[0].kind).toBe('footprint')
    expect(model.activity[1].kind).toBe('password')
    // Each row links to a real route.
    const routes = new Set(['/password', '/username', '/audit', '/reports'])
    for (const item of model.activity) expect(routes.has(item.href)).toBe(true)
  })
})

describe('CATEGORY_ACTIONS', () => {
  it('points every category at a real, implemented route', () => {
    const known = new Set(['/password', '/username', '/audit'])
    for (const action of Object.values(CATEGORY_ACTIONS)) {
      expect(known.has(action.to)).toBe(true)
      expect(action.label.length).toBeGreaterThan(0)
    }
  })
})
