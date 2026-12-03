import { describe, expect, it } from 'vitest'
import { AUDIT_SECTIONS, ALL_QUESTIONS, TOTAL_QUESTIONS, auditCategoryRisk } from '../lib/audit'
import {
  IncompleteAuditError,
  answerQuestion,
  buildAuditRecord,
  buildAuditSession,
  buildReview,
  clearAnswer,
  isAnswered,
  isComplete,
  sanitiseAnswers,
  validateAudit,
} from '../lib/auditSession'
import { calculateRisk } from '../lib/riskEngine'
import type { AuditAnswerMap, CategoryId } from '../types'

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

const firstQuestion = ALL_QUESTIONS[0]
const firstSection = AUDIT_SECTIONS[0]

describe('initial questionnaire state', () => {
  it('starts empty, incomplete and unmeasured', () => {
    const session = buildAuditSession({})

    expect(session.progress).toEqual({ answered: 0, total: TOTAL_QUESTIONS, percent: 0 })
    expect(session.complete).toBe(false)
    expect(session.assessment.hasData).toBe(false)
    expect(session.answers).toEqual({})

    for (const section of session.sections) {
      expect(section.answered).toBe(0)
      expect(section.complete).toBe(false)
      expect(section.assessed).toBe(false)
      expect(section.risk).toBeNull()
    }
  })

  it('points at the first unanswered question for resume', () => {
    const session = buildAuditSession({})
    expect(session.firstUnansweredId).toBe(firstQuestion.id)
    expect(session.firstUnansweredSection).toBe(firstSection.id)
  })

  it('derives one view per configured section, in questionnaire order', () => {
    const session = buildAuditSession({})
    expect(session.sections.map((s) => s.id)).toEqual(AUDIT_SECTIONS.map((s) => s.id))
  })
})

describe('selecting an answer', () => {
  it('adds the answer without mutating the input map', () => {
    const before: AuditAnswerMap = {}
    const after = answerQuestion(before, firstQuestion.id, firstQuestion.options[0].id)

    expect(after).not.toBe(before)
    expect(before).toEqual({})
    expect(after[firstQuestion.id]).toBe(firstQuestion.options[0].id)
    expect(isAnswered(after, firstQuestion.id)).toBe(true)
  })

  it('rejects unknown questions and unknown options', () => {
    const before = answersAt('best', firstSection.id)
    expect(answerQuestion(before, 'no-such-question', 'x')).toBe(before)
    expect(answerQuestion(before, firstQuestion.id, 'no-such-option')).toBe(before)
  })

  it('ignores re-selecting the same option (referential equality preserved)', () => {
    const before = answerQuestion({}, firstQuestion.id, firstQuestion.options[0].id)
    expect(answerQuestion(before, firstQuestion.id, firstQuestion.options[0].id)).toBe(before)
  })

  it('increases reported progress', () => {
    const one = answerQuestion({}, firstQuestion.id, firstQuestion.options[0].id)
    expect(buildAuditSession(one).progress.answered).toBe(1)
    expect(buildAuditSession(one).progress.percent).toBe(
      Math.round((1 / TOTAL_QUESTIONS) * 100),
    )
  })
})

describe('changing an answer', () => {
  it('replaces the previous choice for that question only', () => {
    const other = ALL_QUESTIONS[1]
    let answers = answerQuestion({}, firstQuestion.id, firstQuestion.options[0].id)
    answers = answerQuestion(answers, other.id, other.options[0].id)
    answers = answerQuestion(answers, firstQuestion.id, firstQuestion.options[1].id)

    expect(Object.keys(answers).sort()).toEqual([firstQuestion.id, other.id].sort())
    expect(answers[firstQuestion.id]).toBe(firstQuestion.options[1].id)
    expect(answers[other.id]).toBe(other.options[0].id)
  })

  it('clearing an answer returns the question to unmeasured', () => {
    const answered = answerQuestion({}, firstQuestion.id, firstQuestion.options[0].id)
    const cleared = clearAnswer(answered, firstQuestion.id)

    expect(cleared).not.toBe(answered)
    expect(answered[firstQuestion.id]).toBe(firstQuestion.options[0].id)
    expect(isAnswered(cleared, firstQuestion.id)).toBe(false)
    expect(clearAnswer(cleared, firstQuestion.id)).toBe(cleared)
  })
})

describe('progress and validation', () => {
  it('counts answered questions across sections', () => {
    const answers = answerQuestion({}, firstQuestion.id, firstQuestion.options[0].id)
    const progress = buildAuditSession(answers).progress
    expect(progress.answered).toBe(1)
    expect(progress.total).toBe(TOTAL_QUESTIONS)
  })

  it('reports 100% only when every question is answered', () => {
    const complete = buildAuditSession(answersAt('worst'))
    expect(complete.progress.percent).toBe(100)
    expect(complete.complete).toBe(true)
    expect(isComplete(answersAt('best'))).toBe(true)
  })

  it('lists missing question ids in questionnaire order', () => {
    const answers = answersAt('best', firstSection.id)
    const validation = validateAudit(answers)

    expect(validation.ok).toBe(false)
    expect(validation.answered).toBe(firstSection.questions.length)
    expect(validation.missing).toHaveLength(TOTAL_QUESTIONS - firstSection.questions.length)
    expect(validation.missing[0]).toBe(ALL_QUESTIONS[firstSection.questions.length].id)
  })

  it('drops stale answers that no longer match the questionnaire', () => {
    const dirty: AuditAnswerMap = {
      [firstQuestion.id]: 'removed-option',
      'removed-question': 'x',
      [ALL_QUESTIONS[1].id]: ALL_QUESTIONS[1].options[0].id,
    }
    const clean = sanitiseAnswers(dirty)

    expect(clean).toEqual({ [ALL_QUESTIONS[1].id]: ALL_QUESTIONS[1].options[0].id })
    expect(isAnswered(dirty, firstQuestion.id)).toBe(false)
  })

  it('does not let a stale answer inflate progress', () => {
    const session = buildAuditSession({ [firstQuestion.id]: 'removed-option' })
    expect(session.progress.answered).toBe(0)
  })
})

describe('skipped questions are unmeasured, never safe', () => {
  it('leaves an unanswered category unassessed with no risk value', () => {
    const session = buildAuditSession({})
    const section = session.sections.find((s) => s.id === firstSection.id)
    expect(section?.assessed).toBe(false)
    expect(section?.risk).toBeNull()
    expect(auditCategoryRisk(firstSection.id, {}).assessed).toBe(false)
  })

  it('scores a partially answered category from the answered questions only', () => {
    // Worst answer on exactly one question must yield risk 1, not 1/count.
    const question = firstSection.questions[0]
    const worst = [...question.options].sort((a, b) => b.risk - a.risk)[0]
    const answers = { [question.id]: worst.id }

    const result = auditCategoryRisk(firstSection.id, answers)
    expect(result.assessed).toBe(true)
    expect(result.answered).toBe(1)
    expect(result.risk).toBeCloseTo(worst.risk, 10)

    const session = buildAuditSession(answers)
    const section = session.sections.find((s) => s.id === firstSection.id)
    expect(section?.risk).toBeCloseTo(worst.risk, 10)
  })

  it('keeps a skipped question out of the review as answered', () => {
    const review = buildReview({})
    expect(review).toHaveLength(TOTAL_QUESTIONS)
    expect(review.every((item) => !item.answered && item.answerLabel === null && item.risk === null)).toBe(true)
  })
})

describe('live category risk', () => {
  it('mirrors auditCategoryRisk for every section', () => {
    const answers = answersAt('worst')
    const session = buildAuditSession(answers)

    for (const section of AUDIT_SECTIONS) {
      const direct = auditCategoryRisk(section.id, answers)
      const view = session.sections.find((s) => s.id === section.id)
      expect(view?.assessed).toBe(direct.assessed)
      expect(view?.answered).toBe(direct.answered)
      expect(view?.total).toBe(direct.total)
      expect(view?.risk).toBeCloseTo(direct.risk, 10)
    }
  })

  it('delegates the overall assessment to calculateRisk', () => {
    const answers = answersAt('worst')
    const session = buildAuditSession(answers)
    const direct = calculateRisk({ answers })

    expect(session.assessment.score).toBe(direct.score)
    expect(session.assessment.level).toBe(direct.level)
    expect(session.assessment.coverage).toBeCloseTo(direct.coverage, 10)
  })

  it('improves as a risky answer is corrected', () => {
    const question = firstSection.questions[0]
    const sorted = [...question.options].sort((a, b) => a.risk - b.risk)
    const worst = buildAuditSession({ [question.id]: sorted[sorted.length - 1].id })
    const better = buildAuditSession({ [question.id]: sorted[0].id })

    const worstRisk = worst.sections.find((s) => s.id === firstSection.id)?.risk ?? 0
    const betterRisk = better.sections.find((s) => s.id === firstSection.id)?.risk ?? 0
    expect(betterRisk).toBeLessThan(worstRisk)
  })
})

describe('completing and saving an audit', () => {
  it('refuses to build a record from an incomplete questionnaire', () => {
    const answers = answersAt('best', firstSection.id)
    expect(() => buildAuditRecord(answers)).toThrow(IncompleteAuditError)

    try {
      buildAuditRecord(answers)
    } catch (error) {
      const incomplete = error as IncompleteAuditError
      expect(incomplete).toBeInstanceOf(Error)
      expect(incomplete.missing).toHaveLength(TOTAL_QUESTIONS - firstSection.questions.length)
    }
  })

  it('builds a record compatible with AuditRecord', () => {
    const answers = answersAt('best')
    const now = new Date('2026-03-01T10:00:00.000Z')
    const record = buildAuditRecord(answers, { now })
    const expected = calculateRisk({ answers })

    expect(record.id.startsWith('audit_')).toBe(true)
    expect(record.completedAt).toBe('2026-03-01T10:00:00.000Z')
    expect(Number.isNaN(Date.parse(record.completedAt))).toBe(false)
    expect(record.answers).toEqual(answers)
    expect(record.score).toBe(expected.score)
    expect(record.level).toBe(expected.level)
    expect(record.coverage).toBeCloseTo(expected.coverage, 10)
  })

  it('sanitises answers before persisting them', () => {
    const answers = { ...answersAt('best'), 'removed-question': 'x' }
    const record = buildAuditRecord(answers, { now: new Date('2026-03-01T10:00:00.000Z') })

    expect('removed-question' in record.answers).toBe(false)
    expect(Object.keys(record.answers)).toHaveLength(TOTAL_QUESTIONS)
  })

  it('generates distinct ids', () => {
    const answers = answersAt('best')
    const a = buildAuditRecord(answers)
    const b = buildAuditRecord(answers)
    expect(a.id).not.toBe(b.id)
  })

  it('reports a fully answered session as complete with no resume target', () => {
    const session = buildAuditSession(answersAt('worst'))
    expect(session.complete).toBe(true)
    expect(session.firstUnansweredId).toBeNull()
    expect(session.firstUnansweredSection).toBeNull()
  })
})
