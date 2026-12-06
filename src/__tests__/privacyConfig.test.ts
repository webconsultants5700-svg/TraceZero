import { describe, expect, it } from 'vitest'
import { AUDIT_SECTIONS, CATEGORY_META, auditCategoryRisk } from '../lib/audit'
import { buildAuditRecord, IncompleteAuditError } from '../lib/auditSession'
import {
  DEVICE_SETTING_IDS,
  PLATFORM_SETTING_IDS,
  PRIVACY_AREAS,
  PRIVACY_CONFIG_WEIGHT,
  PRIVACY_PROVENANCE_NOTE,
  isPlatformSetting,
  provenanceFor,
  scorePrivacyConfig,
} from '../lib/privacyConfig'
import type { AuditAnswerMap } from '../types'

const SECTION = (() => {
  const found = AUDIT_SECTIONS.find((s) => s.id === 'privacy_config')
  if (!found) throw new Error('privacy_config section is missing from AUDIT_SECTIONS')
  return found
})()

const SECTION_IDS = SECTION.questions.map((question) => question.id)

/** Best (lowest-risk) or worst (highest-risk) legal answer for each question. */
function answersAt(pick: 'best' | 'worst', only?: string[]): AuditAnswerMap {
  const out: AuditAnswerMap = {}
  for (const question of SECTION.questions) {
    if (only && !only.includes(question.id)) continue
    const sorted = [...question.options].sort((a, b) => a.risk - b.risk)
    out[question.id] = pick === 'best' ? sorted[0].id : sorted[sorted.length - 1].id
  }
  return out
}

describe('area grouping is grounded in the real questionnaire', () => {
  it('groups every platform question exactly once, in questionnaire order', () => {
    const grouped = PRIVACY_AREAS.flatMap((area) => area.questionIds)
    expect(new Set(grouped).size).toBe(grouped.length)
    expect(grouped).toEqual([...PLATFORM_SETTING_IDS])
  })

  it('maps every area question id to an existing pcx- question', () => {
    for (const id of PRIVACY_AREAS.flatMap((area) => area.questionIds)) {
      expect(SECTION_IDS).toContain(id)
      expect(id.startsWith('pcx-')).toBe(true)
      expect(isPlatformSetting(id)).toBe(true)
    }
  })

  it('covers all ten platform settings: visibility, search, discoverability, contact, profile fields, location, third-party, data sharing, tagging, history', () => {
    expect(PLATFORM_SETTING_IDS).toEqual([
      'pcx-visibility',
      'pcx-search',
      'pcx-discoverability',
      'pcx-contact',
      'pcx-profile-fields',
      'pcx-location',
      'pcx-thirdparty',
      'pcx-datasharing',
      'pcx-tagging',
      'pcx-audience',
    ])
  })

  it('treats the five device/browser questions as the device subtotal', () => {
    expect(DEVICE_SETTING_IDS).toEqual([
      'pc-browser',
      'pc-tracking',
      'pc-permissions',
      'pc-email',
      'pc-oauth',
    ])
    expect(DEVICE_SETTING_IDS.every((id) => !id.startsWith('pcx-'))).toBe(true)
  })

  it('partitions the whole section with no gaps or overlaps', () => {
    const both = [...DEVICE_SETTING_IDS, ...PLATFORM_SETTING_IDS].sort()
    expect(both).toEqual([...SECTION_IDS].sort())
    expect(DEVICE_SETTING_IDS.length + PLATFORM_SETTING_IDS.length).toBe(SECTION_IDS.length)
  })

  it('reads the category weight from CATEGORY_META instead of re-declaring it', () => {
    expect(PRIVACY_CONFIG_WEIGHT).toBe(CATEGORY_META.privacy_config.weight)
    expect(PRIVACY_CONFIG_WEIGHT).toBe(15)
  })
})

describe('unanswered is never treated as safe', () => {
  it('reports an empty answer set as unassessed with no risk', () => {
    const score = scorePrivacyConfig({})

    expect(score.hasData).toBe(false)
    expect(score.complete).toBe(false)
    expect(score.combined.assessed).toBe(false)
    expect(score.combined.risk).toBeNull()
    expect(score.combined.score).toBe(0)
    expect(score.combined.answered).toBe(0)
    expect(score.combined.total).toBe(SECTION_IDS.length)
    expect(score.provenance).toEqual({ selfReported: 0, unassessed: SECTION_IDS.length })
    expect(score.device.assessed).toBe(false)
    expect(score.platform.assessed).toBe(false)
    expect(score.areas.every((area) => !area.complete && area.risk === null)).toBe(true)
  })

  it('does not dilute a single risky answer across the unanswered questions', () => {
    const question = SECTION.questions.find((q) => q.id === 'pcx-visibility')
    if (!question) throw new Error('pcx-visibility missing')
    const worst = [...question.options].sort((a, b) => b.risk - a.risk)[0]

    const score = scorePrivacyConfig({ [question.id]: worst.id })
    const direct = auditCategoryRisk('privacy_config', { [question.id]: worst.id })

    // Renormalised over answered questions only — risk is the option's own
    // risk, not worst.risk / 15. Unanswered settings contribute nothing.
    expect(score.combined.assessed).toBe(true)
    expect(score.combined.answered).toBe(1)
    expect(score.combined.risk).toBeCloseTo(direct.risk, 10)
    expect(score.combined.risk).toBeCloseTo(worst.risk, 10)
  })

  it('keeps a partial answer set incomplete and counts the rest as unassessed', () => {
    const score = scorePrivacyConfig(answersAt('best', ['pcx-visibility', 'pcx-search']))

    expect(score.hasData).toBe(true)
    expect(score.complete).toBe(false)
    expect(score.combined.answered).toBe(2)
    expect(score.provenance.selfReported).toBe(2)
    expect(score.provenance.unassessed).toBe(SECTION_IDS.length - 2)
  })

  it('provenanceFor distinguishes self-reported from unassessed', () => {
    expect(provenanceFor({}, 'pcx-visibility')).toBe('unassessed')
    expect(provenanceFor({ 'pcx-visibility': 'public' }, 'pcx-visibility')).toBe('self_reported')
    expect(provenanceFor({ 'pcx-visibility': 'no-such-option' }, 'pcx-visibility')).toBe('unassessed')
    expect(provenanceFor({ 'pcx-visibility': 'public' }, 'not-a-question')).toBe('unassessed')
  })
})

describe('draft vs completed', () => {
  it('distinguishes a partial draft from a completed category', () => {
    const draft = scorePrivacyConfig(answersAt('best', ['pcx-visibility']))
    expect(draft.hasData).toBe(true)
    expect(draft.complete).toBe(false)
    expect(draft.provenance.unassessed).toBeGreaterThan(0)

    const completed = scorePrivacyConfig(answersAt('best'))
    expect(completed.hasData).toBe(true)
    expect(completed.complete).toBe(true)
    expect(completed.provenance.unassessed).toBe(0)
    expect(completed.combined.answered).toBe(SECTION_IDS.length)
  })

  it('reports the completed category through the single risk-engine call site', () => {
    const answers = answersAt('worst')
    const score = scorePrivacyConfig(answers)
    const direct = auditCategoryRisk('privacy_config', answers)

    expect(score.combined.assessed).toBe(true)
    expect(score.combined.risk).toBeCloseTo(direct.risk, 10)
    expect(score.combined.score).toBe(Math.round(direct.risk * 100))
  })

  it('never lets a privacy-only draft become a saved record on its own', () => {
    // A fully-answered privacy_config category is still not a completed audit:
    // buildAuditRecord requires the whole questionnaire, so a category draft
    // can never be persisted as evidence by mistake.
    const privacyOnly = answersAt('best')
    expect(() => buildAuditRecord(privacyOnly)).toThrow(IncompleteAuditError)
  })
})

describe('provenance copy', () => {
  it('ships a note that never implies verification or safety-by-default', () => {
    expect(PRIVACY_PROVENANCE_NOTE).toMatch(/self-reported/i)
    expect(PRIVACY_PROVENANCE_NOTE).toMatch(/unassessed/i)
    expect(PRIVACY_PROVENANCE_NOTE).toMatch(/never assumed safe/i)
  })
})
