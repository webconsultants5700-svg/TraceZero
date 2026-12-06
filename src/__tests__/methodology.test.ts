import { describe, expect, it } from 'vitest'
import { CATEGORY_META } from '../lib/audit'
import { SUB_SIGNAL_WEIGHTS, levelForScore } from '../lib/riskEngine'
import { LEVEL_META, LEVEL_ORDER } from '../lib/levels'
import {
  METHODOLOGY_MODEL_VERSION,
  RISK_BAND_EDGES,
  SCORING_FORMULA,
  SELF_REPORTED_NOTE,
  UNMEASURED_POLICY,
  categoryMethodologies,
  dataSources,
  limitations,
  riskBands,
} from '../lib/methodology'
import { REPORT_SCHEMA_VERSION } from '../lib/report'

describe('category weights — published equals engine', () => {
  it('lists the five categories in fixed order, weights 30/25/20/15/10', () => {
    const categories = categoryMethodologies()
    expect(categories.map((c) => c.id)).toEqual([
      'password_security',
      'username_exposure',
      'public_footprint',
      'privacy_config',
      'security_practices',
    ])
    expect(categories.map((c) => c.weight)).toEqual([30, 25, 20, 15, 10])
  })

  it('category weights sum to 100', () => {
    const categories = categoryMethodologies()
    expect(categories.reduce((sum, c) => sum + c.weight, 0)).toBe(100)
  })

  it('reads category weights, labels and descriptions straight from CATEGORY_META', () => {
    for (const category of categoryMethodologies()) {
      const meta = CATEGORY_META[category.id]
      expect(category.weight).toBe(meta.weight)
      expect(category.label).toBe(meta.label)
      expect(category.description).toBe(meta.description)
    }
  })
})

describe('sub-signal weights — published equals engine', () => {
  it('password sub-signals match SUB_SIGNAL_WEIGHTS exactly', () => {
    const categories = categoryMethodologies()
    const password = categories.find((c) => c.id === 'password_security')!
    expect(password.subSignals.map((s) => s.weight)).toEqual([
      SUB_SIGNAL_WEIGHTS.passwordAudit,
      SUB_SIGNAL_WEIGHTS.passwordBreach,
      SUB_SIGNAL_WEIGHTS.passwordStrength,
    ])
  })

  it('username and footprint sub-signals match SUB_SIGNAL_WEIGHTS exactly', () => {
    const categories = categoryMethodologies()
    const username = categories.find((c) => c.id === 'username_exposure')!
    const footprint = categories.find((c) => c.id === 'public_footprint')!
    expect(username.subSignals.map((s) => s.weight)).toEqual([
      SUB_SIGNAL_WEIGHTS.usernameAudit,
      SUB_SIGNAL_WEIGHTS.usernameSpread,
    ])
    expect(footprint.subSignals.map((s) => s.weight)).toEqual([
      SUB_SIGNAL_WEIGHTS.footprintAudit,
      SUB_SIGNAL_WEIGHTS.footprintVisibility,
    ])
  })

  it('every category sub-signal weights sum to 100', () => {
    for (const category of categoryMethodologies()) {
      expect(category.subSignals.reduce((sum, s) => sum + s.weight, 0)).toBe(100)
    }
  })

  it('audit-only categories carry a single 100% self-reported signal', () => {
    for (const id of ['privacy_config', 'security_practices'] as const) {
      const category = categoryMethodologies().find((c) => c.id === id)!
      expect(category.subSignals).toHaveLength(1)
      expect(category.subSignals[0].weight).toBe(100)
      expect(category.subSignals[0].source).toBe('audit')
    }
  })
})

describe('risk bands — published equals engine', () => {
  it('publishes four bands in ascending order, 0..100', () => {
    const bands = riskBands()
    expect(bands.map((b) => b.level)).toEqual(LEVEL_ORDER)
    expect(bands[0].min).toBe(0)
    expect(bands[bands.length - 1].max).toBe(100)
  })

  it('band edges match levelForScore() exactly', () => {
    expect(levelForScore(24)).toBe('low')
    expect(levelForScore(25)).toBe('moderate')
    expect(levelForScore(49)).toBe('moderate')
    expect(levelForScore(50)).toBe('high')
    expect(levelForScore(74)).toBe('high')
    expect(levelForScore(75)).toBe('critical')

    expect(RISK_BAND_EDGES.moderate).toBe(25)
    expect(RISK_BAND_EDGES.high).toBe(50)
    expect(RISK_BAND_EDGES.critical).toBe(75)
  })

  it('band labels and blurbs come from LEVEL_META', () => {
    for (const band of riskBands()) {
      expect(band.label).toBe(LEVEL_META[band.level].label)
      expect(band.blurb).toBe(LEVEL_META[band.level].blurb)
    }
  })
})

describe('data sources and limitations', () => {
  it('documents HIBP, GitHub, manual links and the self-reported audit', () => {
    const names = dataSources().map((d) => d.name).join(' | ')
    expect(names).toContain('Have I Been Pwned')
    expect(names).toContain('GitHub')
    expect(names).toContain('manual verification links')
    expect(names).toContain('self-reported questionnaire')
  })

  it('documents k-anonymity for the breach check', () => {
    const hibp = dataSources().find((d) => d.kind === 'breach-corpus')
    expect(hibp).toBeDefined()
    expect(hibp!.transmitted).toContain('5')
    expect(hibp!.transmitted.toLowerCase()).toContain('never leave the device')
  })

  it('limitations include the self-reported disclaimer and the unmeasured policy', () => {
    const text = limitations().join(' ')
    expect(text).toContain(SELF_REPORTED_NOTE)
    expect(text).toContain(UNMEASURED_POLICY)
  })

  it('the unmeasured policy states "null, not zero"', () => {
    expect(UNMEASURED_POLICY).toContain('null')
    expect(UNMEASURED_POLICY).toContain('not zero')
  })

  it('ships a formula string and a model version consistent with the report schema', () => {
    expect(SCORING_FORMULA).toContain('×')
    expect(METHODOLOGY_MODEL_VERSION).toBe('1.0.0')
    expect(REPORT_SCHEMA_VERSION).toBe(1)
  })
})
