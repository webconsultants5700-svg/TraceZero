import { describe, expect, it } from 'vitest'
import { AUDIT_SECTIONS, auditCategoryRisk } from '../lib/audit'
import { CATEGORY_ORDER, calculateRisk, emptyAssessment, levelForScore } from '../lib/riskEngine'
import type {
  AuditAnswerMap,
  CategoryId,
  FootprintScan,
  PlatformResult,
  PasswordCheck,
} from '../types'

// --------------------------------------------------------------- fixtures

/** Best (lowest-risk) or worst (highest-risk) legal answer for every question. */
function answersAt(pick: 'best' | 'worst', only?: CategoryId): AuditAnswerMap {
  const out: AuditAnswerMap = {}
  for (const section of AUDIT_SECTIONS) {
    if (only && section.id !== only) continue
    for (const question of section.questions) {
      const sorted = [...question.options].sort((a, b) => a.risk - b.risk)
      out[question.id] = pick === 'best' ? sorted[0].id : sorted[sorted.length - 1].id
    }
  }
  return out
}

function password(overrides: Partial<PasswordCheck> = {}): PasswordCheck {
  return {
    id: 'pw_test',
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

function result(overrides: Partial<PlatformResult> = {}): PlatformResult {
  return {
    platformId: 'github',
    name: 'GitHub',
    category: 'developer',
    status: 'not_found',
    profileUrl: 'https://github.com/example',
    method: 'api',
    detail: null,
    checkedAt: '2026-01-01T00:00:00.000Z',
    sensitivity: 0.75,
    facts: null,
    ...overrides,
  }
}

function scan(results: PlatformResult[], verified: boolean): FootprintScan {
  const present = results.filter((r) => r.status === 'confirmed' || r.status === 'self_reported')
  const weightPresent = present.reduce((s, r) => s + r.sensitivity, 0)
  const weightTotal = results.reduce((s, r) => s + r.sensitivity, 0)
  return {
    id: 'scan_test',
    username: 'example',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    results,
    summary: {
      totalPlatforms: results.length,
      automated: results.filter((r) => r.method === 'api').length,
      confirmed: results.filter((r) => r.status === 'confirmed' && r.method === 'api').length,
      selfReported: results.filter((r) => r.status === 'self_reported' && r.method === 'manual').length,
      notFound: results.filter((r) => r.status === 'not_found').length,
      unavailable: results.filter((r) => r.status === 'unavailable').length,
      manual: results.filter((r) => r.status === 'manual').length,
      exposureIndex: weightTotal > 0 ? Math.round((weightPresent / weightTotal) * 100) : 0,
    },
    verified,
  }
}

// ------------------------------------------------------------- invariants

describe('risk engine — baseline behaviour', () => {
  it('reports no data rather than a reassuring zero', () => {
    const report = emptyAssessment()
    expect(report.hasData).toBe(false)
    expect(report.coverage).toBe(0)
    expect(report.score).toBe(0)
    expect(report.findings).toHaveLength(0)
    expect(report.recommendations).toHaveLength(0)
  })

  it('keeps protection as the exact complement of score', () => {
    for (const pick of ['best', 'worst'] as const) {
      const report = calculateRisk({ answers: answersAt(pick) })
      expect(report.protection).toBe(100 - report.score)
    }
  })

  it('scores a fully safe audit as low with full coverage', () => {
    const report = calculateRisk({ answers: answersAt('best') })
    expect(report.hasData).toBe(true)
    expect(report.coverage).toBe(1)
    expect(report.score).toBeLessThan(25)
    expect(report.level).toBe('low')
  })

  it('scores a fully risky audit as critical', () => {
    const report = calculateRisk({ answers: answersAt('worst') })
    expect(report.coverage).toBe(1)
    expect(report.score).toBeGreaterThanOrEqual(75)
    expect(report.level).toBe('critical')
  })

  it('always produces a score inside 0..100', () => {
    const inputs = [
      { answers: {} },
      { answers: answersAt('best') },
      { answers: answersAt('worst') },
      { answers: answersAt('worst'), password: password({ breached: true, occurrences: 99999, entropyScore: 0 }) },
    ]
    for (const input of inputs) {
      const report = calculateRisk(input)
      expect(report.score).toBeGreaterThanOrEqual(0)
      expect(report.score).toBeLessThanOrEqual(100)
    }
  })
})

describe('risk engine — aggregation parity', () => {
  it('reproduces auditCategoryRisk() when audit is the only evidence', () => {
    const answers = answersAt('worst')
    const report = calculateRisk({ answers })
    for (const category of report.categories) {
      const expected = auditCategoryRisk(category.id, answers)
      expect(category.assessed).toBe(expected.assessed)
      expect(category.risk).toBe(Math.round(expected.risk * 100))
    }
  })

  it('matches per-category audit ratings for a single answered area', () => {
    for (const category of CATEGORY_ORDER) {
      const answers = answersAt('worst', category)
      const report = calculateRisk({ answers })
      const scored = report.categories.find((c) => c.id === category)!
      expect(scored.risk).toBe(Math.round(auditCategoryRisk(category, answers).risk * 100))
      expect(scored.assessed).toBe(true)
    }
  })
})

describe('risk engine — unmeasured is not safe', () => {
  it('never awards points for an area that was never assessed', () => {
    const answers = answersAt('best', 'password_security')
    const report = calculateRisk({ answers })

    expect(report.coverage).toBeCloseTo(0.3, 5)
    const unassessed = report.categories.filter((c) => !c.assessed).map((c) => c.id)
    expect(unassessed).toContain('privacy_config')
    expect(unassessed).toContain('security_practices')

    // Every unassessed category contributes nothing rather than 0 risk points.
    for (const category of report.categories.filter((c) => !c.assessed)) {
      expect(category.appliedWeight).toBe(0)
      expect(category.evidence.join(' ')).toMatch(/not assessed/i)
    }
  })

  it('surfaces a coverage warning instead of implying completeness', () => {
    const report = calculateRisk({ answers: answersAt('best', 'password_security') })
    const gap = report.findings.find((f) => f.id === 'coverage.gap')
    expect(gap).toBeDefined()
    expect(gap!.severity).toBe('info')
    expect(gap!.detail).toMatch(/excluded from the score/i)
  })

  it('treats a scan with no adjudicable evidence as unknown exposure', () => {
    const blind = scan(
      [
        result({ status: 'unavailable', detail: 'rate limited' }),
        result({ platformId: 'gitlab', name: 'GitLab', method: 'manual', status: 'manual', sensitivity: 0.65 }),
      ],
      false,
    )
    const report = calculateRisk({ answers: {}, footprint: blind })

    const username = report.categories.find((c) => c.id === 'username_exposure')!
    const footprint = report.categories.find((c) => c.id === 'public_footprint')!
    expect(username.assessed).toBe(false)
    expect(footprint.assessed).toBe(false)
    expect(username.risk).toBe(0) // display placeholder...
    expect(username.evidence.join(' ')).toMatch(/unknown rather than zero/i)
    expect(report.hasData).toBe(false)
  })

  it('does not claim accounts exist when nothing was confirmed', () => {
    const blind = scan([result({ status: 'manual', method: 'manual' })], false)
    const report = calculateRisk({ answers: {}, footprint: blind })
    expect(report.findings.some((f) => f.id === 'username.spread')).toBe(false)
    expect(report.findings.some((f) => f.id === 'footprint.visibility')).toBe(false)
  })
})

describe('risk engine — live evidence', () => {
  it('raises the score when the password is breached', () => {
    const clean = calculateRisk({ answers: answersAt('best'), password: password({ breached: false, occurrences: 0 }) })
    const breached = calculateRisk({
      answers: answersAt('best'),
      password: password({ breached: true, occurrences: 4200, entropyScore: 40, strengthBits: 40, strengthLabel: 'weak' }),
    })
    expect(breached.score).toBeGreaterThan(clean.score)
    const finding = breached.findings.find((f) => f.id === 'password.breach')
    expect(finding).toBeDefined()
    expect(finding!.severity).toBe('critical')
    expect(finding!.detail).toMatch(/credential-stuffing/i)
  })

  it('reports computed impact that actually reproduces the score delta', () => {
    const breachedInput = {
      answers: answersAt('best'),
      password: password({ breached: true, occurrences: 4200, entropyScore: 40, strengthBits: 40, strengthLabel: 'weak' as const }),
    }
    const withBreach = calculateRisk(breachedInput)
    const recommendation = withBreach.recommendations.find((r) => r.id === 'rec.password.breach')!

    // Removing the breach signal must reproduce exactly the advertised impact.
    const withoutBreach = calculateRisk({
      ...breachedInput,
      password: password({ breached: false, occurrences: 0, entropyScore: 40, strengthBits: 40, strengthLabel: 'weak' }),
    })
    expect(withBreach.score - withoutBreach.score).toBe(recommendation.impact)
    expect(recommendation.impact).toBeGreaterThan(0)
  })

  it('flags a weak-but-unbreached password honestly', () => {
    const report = calculateRisk({
      answers: answersAt('best'),
      password: password({ breached: false, occurrences: 0, entropyScore: 20, strengthBits: 24, strengthLabel: 'very weak' }),
    })
    const finding = report.findings.find((f) => f.id === 'password.strength')
    expect(finding).toBeDefined()
    expect(finding!.source).toBe('local')
    expect(finding!.detail).toMatch(/not in any known breach corpus/i)
    expect(report.findings.some((f) => f.id === 'password.breach')).toBe(false)
  })

  it('orders recommendations by descending impact', () => {
    const report = calculateRisk({
      answers: answersAt('worst'),
      password: password({ breached: true, occurrences: 500, entropyScore: 15, strengthBits: 20, strengthLabel: 'very weak' }),
    })
    const impacts = report.recommendations.map((r) => r.impact)
    expect(impacts).toEqual([...impacts].sort((a, b) => b - a))
    expect(report.recommendations[0].priority).toBe('now')
  })

  it('counts a confirmed footprint and explains the correlation', () => {
    const found = scan(
      [
        result({ status: 'confirmed' }),
        result({ platformId: 'gitlab', name: 'GitLab', category: 'developer', status: 'self_reported', method: 'manual', sensitivity: 0.65 }),
      ],
      true,
    )
    const report = calculateRisk({ answers: {}, footprint: found })
    const finding = report.findings.find((f) => f.id === 'username.spread')
    expect(finding).toBeDefined()
    expect(finding!.detail).toMatch(/same handle/i)
    expect(report.categories.find((c) => c.id === 'username_exposure')!.assessed).toBe(true)
  })
})

describe('levelForScore', () => {
  it('maps score bands to levels at the boundaries', () => {
    expect(levelForScore(0)).toBe('low')
    expect(levelForScore(24)).toBe('low')
    expect(levelForScore(25)).toBe('moderate')
    expect(levelForScore(49)).toBe('moderate')
    expect(levelForScore(50)).toBe('high')
    expect(levelForScore(74)).toBe('high')
    expect(levelForScore(75)).toBe('critical')
    expect(levelForScore(100)).toBe('critical')
  })
})
