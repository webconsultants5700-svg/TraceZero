/**
 * Privacy-audit session derivation.
 *
 * The /audit page owns presentation only. Everything that can be got wrong —
 * which answers are valid, what progress means, which questions are still
 * unmeasured, what an `AuditRecord` contains — lives here as pure functions so
 * it can be tested without a DOM.
 *
 * Invariants:
 *
 *  1. An unanswered (or invalid) question is *unmeasured*. It is never mapped to
 *     a risk of 0 and never counted as a safe answer. `auditCategoryRisk()` and
 *     `calculateRisk()` already enforce this by renormalising over answered
 *     questions only; this module must not undo it by inventing a default.
 *  2. Answers are keyed by `AuditQuestion.id` and valued by `AuditOption.id`,
 *     exactly as `src/types.ts` types `AuditAnswerMap`. Nothing else is stored.
 *  3. Draft maps are immutable. Every mutator returns either a new object or the
 *     original reference unchanged, never a mutated input.
 *  4. `buildAuditRecord()` refuses to produce a record from an incomplete
 *     questionnaire. A partial draft is not a completed audit.
 */
import {
  AUDIT_SECTIONS,
  CATEGORY_META,
  TOTAL_QUESTIONS,
  auditCategoryRisk,
  auditProgress,
  findOption,
} from './audit'
import { calculateRisk } from './riskEngine'
import { createId } from './crypto'
import type {
  AuditAnswerMap,
  AuditRecord,
  CategoryId,
  RiskAssessment,
} from '../types'

/** One section as the navigation and progress UI needs it. */
export interface AuditSectionView {
  id: CategoryId
  label: string
  /** Compact label for the section rail. */
  short: string
  blurb: string
  /** Configured model weight (percent). Display only — never recomputed here. */
  weight: number
  answered: number
  total: number
  complete: boolean
  assessed: boolean
  /** 0..1 measured risk for this section, or null when nothing was answered. */
  risk: number | null
}

export interface AuditProgressView {
  answered: number
  total: number
  percent: number
}

export interface AuditSession {
  /** Validated answers only; unknown questions/options are dropped. */
  answers: AuditAnswerMap
  progress: AuditProgressView
  sections: AuditSectionView[]
  /** Live assessment built from draft answers alone (no password/scan evidence). */
  assessment: RiskAssessment
  /** True only when every question has a valid answer. */
  complete: boolean
  firstUnansweredId: string | null
  firstUnansweredSection: CategoryId | null
}

export interface AuditValidation {
  ok: boolean
  answered: number
  total: number
  /** Unanswered question ids, in questionnaire order. */
  missing: string[]
}

export class IncompleteAuditError extends Error {
  readonly missing: readonly string[]

  constructor(missing: readonly string[]) {
    super(`Cannot complete the audit: ${missing.length} of ${TOTAL_QUESTIONS} question(s) unanswered`)
    this.name = 'IncompleteAuditError'
    this.missing = missing
  }
}

/** A question is answered only if its stored option actually exists. */
export function isAnswered(answers: AuditAnswerMap, questionId: string): boolean {
  const optionId = answers[questionId]
  return typeof optionId === 'string' && findOption(questionId, optionId) !== undefined
}

/**
 * Drop entries that are not valid (questionId, optionId) pairs.
 *
 * Draft maps are mutated only through this module, but the record written to
 * state is still sanitised: a stale option id from an older questionnaire
 * revision must never be persisted as evidence.
 */
export function sanitiseAnswers(answers: AuditAnswerMap): AuditAnswerMap {
  const clean: AuditAnswerMap = {}
  for (const [questionId, optionId] of Object.entries(answers)) {
    if (typeof optionId !== 'string') continue
    if (findOption(questionId, optionId) === undefined) continue
    clean[questionId] = optionId
  }
  return clean
}

/** Immutable set. Invalid ids, or re-selecting the same option, return the input. */
export function answerQuestion(
  answers: AuditAnswerMap,
  questionId: string,
  optionId: string,
): AuditAnswerMap {
  if (findOption(questionId, optionId) === undefined) return answers
  if (answers[questionId] === optionId) return answers
  return { ...answers, [questionId]: optionId }
}

/** Immutable delete. Absent question returns the input unchanged. */
export function clearAnswer(answers: AuditAnswerMap, questionId: string): AuditAnswerMap {
  if (!(questionId in answers)) return answers
  const next = { ...answers }
  delete next[questionId]
  return next
}

/** First unanswered question in questionnaire order — the "finish the audit" jump target. */
export function firstUnanswered(
  answers: AuditAnswerMap,
): { questionId: string; section: CategoryId } | null {
  for (const section of AUDIT_SECTIONS) {
    for (const question of section.questions) {
      if (!isAnswered(answers, question.id)) {
        return { questionId: question.id, section: section.id }
      }
    }
  }
  return null
}

export function validateAudit(answers: AuditAnswerMap): AuditValidation {
  const missing: string[] = []
  for (const section of AUDIT_SECTIONS) {
    for (const question of section.questions) {
      if (!isAnswered(answers, question.id)) missing.push(question.id)
    }
  }
  return {
    ok: missing.length === 0,
    answered: TOTAL_QUESTIONS - missing.length,
    total: TOTAL_QUESTIONS,
    missing,
  }
}

export function buildAuditSession(answers: AuditAnswerMap): AuditSession {
  const clean = sanitiseAnswers(answers)
  const progress = auditProgress(clean)
  const assessment = calculateRisk({ answers: clean })

  const sections: AuditSectionView[] = AUDIT_SECTIONS.map((section) => {
    // Audit-only per-category measure (0..1). The engine's `CategoryScore.risk`
    // is on a 0..100 scale and folds in password/scan evidence, so it is not the
    // right value for a questionnaire preview.
    const counts = auditCategoryRisk(section.id, clean)
    const meta = CATEGORY_META[section.id]
    return {
      id: section.id,
      label: section.label,
      short: meta.short,
      blurb: section.blurb,
      weight: meta.weight,
      answered: counts.answered,
      total: counts.total,
      complete: counts.answered === counts.total,
      assessed: counts.assessed,
      risk: counts.assessed ? counts.risk : null,
    }
  })

  const next = firstUnanswered(clean)

  return {
    answers: clean,
    progress,
    sections,
    assessment,
    complete: progress.answered === TOTAL_QUESTIONS,
    firstUnansweredId: next?.questionId ?? null,
    firstUnansweredSection: next?.section ?? null,
  }
}

/**
 * Build the record saved through `addAudit()`.
 *
 * Throws `IncompleteAuditError` rather than writing a partial questionnaire to
 * history as if it were a finished assessment. The page checks
 * `validateAudit()` first so the user sees a review prompt instead of an error;
 * the throw is the backstop for any future caller.
 */
export function buildAuditRecord(
  answers: AuditAnswerMap,
  options: { id?: string; now?: Date } = {},
): AuditRecord {
  const validation = validateAudit(answers)
  if (!validation.ok) throw new IncompleteAuditError(validation.missing)

  const clean = sanitiseAnswers(answers)
  const assessment = calculateRisk({ answers: clean })

  return {
    id: options.id ?? createId('audit'),
    completedAt: (options.now ?? new Date()).toISOString(),
    answers: clean,
    score: assessment.score,
    level: assessment.level,
    coverage: assessment.coverage,
  }
}

/** Every question in questionnaire order, for the review screen. */
export interface ReviewQuestion {
  id: string
  prompt: string
  section: CategoryId
  sectionLabel: string
  answered: boolean
  /** Selected option label, or null when unanswered. */
  answerLabel: string | null
  risk: number | null
}

export function buildReview(answers: AuditAnswerMap): ReviewQuestion[] {
  const clean = sanitiseAnswers(answers)
  const out: ReviewQuestion[] = []
  for (const section of AUDIT_SECTIONS) {
    for (const question of section.questions) {
      const option = findOption(question.id, clean[question.id])
      out.push({
        id: question.id,
        prompt: question.prompt,
        section: section.id,
        sectionLabel: section.label,
        answered: option !== undefined,
        answerLabel: option?.label ?? null,
        risk: option?.risk ?? null,
      })
    }
  }
  return out
}

/** Guard for callers that only need the yes/no. */
export function isComplete(answers: AuditAnswerMap): boolean {
  return validateAudit(answers).ok
}
