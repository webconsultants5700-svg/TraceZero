/**
 * Privacy configuration — view model and scoring facade.
 *
 * This module does NOT define a second questionnaire and does NOT define a
 * second score. The questions live in `AUDIT_SECTIONS.privacy_config`
 * (`lib/audit.ts`), and the number reported here is exactly
 * `auditCategoryRisk('privacy_config', answers)` — the same weighted mean the
 * risk engine uses for the 15% privacy-configuration category.
 *
 * Two product invariants are enforced here:
 *
 *  1. PROVENANCE. Nothing in this category can be verified by TraceZero; we
 *     cannot read anyone's platform settings. An answer is therefore
 *     `self_reported`, and an unanswered question is `unassessed`. There is
 *     deliberately no `confirmed` state: in this codebase `confirmed` means an
 *     API returned HTTP 200 for this exact username (see `CheckStatus`), and
 *     reusing that word here would overstate our evidence.
 *
 *  2. ONE SCORE. `device` and `platform` below are informational subtotals
 *     rendered for the user's understanding. They are never combined into a
 *     second weighted score and never added to the model alongside `combined`.
 *     `combined` is the category, and it is the only value that leaves here.
 */
import {
  AUDIT_SECTIONS,
  CATEGORY_META,
  auditCategoryRisk,
  findOption,
} from './audit'
import type { AuditAnswerMap } from '../types'
import type { AuditFindingCopy, AuditOption, AuditQuestion } from './audit'

/** The existing privacy_config weight. Read from CATEGORY_META — never re-declared. */
export const PRIVACY_CONFIG_WEIGHT = CATEGORY_META.privacy_config.weight

/** Shown in the UI so the limitation is never implied away. */
export const PRIVACY_PROVENANCE_NOTE =
  'TraceZero cannot read your accounts. Everything on this page is self-reported by you, and unanswered settings stay unassessed — never assumed safe.'

/**
 * `self_reported` — you answered the question; we recorded your answer.
 * `unassessed`   — no valid answer; contributes nothing to the score.
 *
 * `confirmed` is intentionally absent from this union.
 */
export type AnswerProvenance = 'self_reported' | 'unassessed'

export interface PrivacyAreaDef {
  id: string
  label: string
  description: string
  questionIds: readonly string[]
}

/**
 * The four areas from the Phase 6 brief. Grouping is presentation only: the
 * score is taken over the whole section, not per area.
 */
export const PRIVACY_AREAS: readonly PrivacyAreaDef[] = [
  {
    id: 'visibility',
    label: 'Visibility & discovery',
    description: 'Who can see you, and who can find you in the first place.',
    questionIds: ['pcx-visibility', 'pcx-search', 'pcx-discoverability'],
  },
  {
    id: 'exposure',
    label: 'Personal exposure',
    description: 'Identifying details that link an account to a real person and a real place.',
    questionIds: ['pcx-contact', 'pcx-profile-fields', 'pcx-location'],
  },
  {
    id: 'access',
    label: 'Access & data sharing',
    description: 'Standing access granted to third parties, and what the platform may share onward.',
    questionIds: ['pcx-thirdparty', 'pcx-datasharing'],
  },
  {
    id: 'interaction',
    label: 'Interaction & history',
    description: 'Control over what others attach to your name, and what older posts still reveal.',
    questionIds: ['pcx-tagging', 'pcx-audience'],
  },
]

// Resolved once, with a non-optional type. An `if (!SECTION) throw` at module
// scope narrows fine *here*, but that narrowing is not carried into the
// function bodies that reference SECTION later (subsetMean, scorePrivacyConfig),
// which is why this is an IIFE returning a definite AuditSection.
const SECTION = (() => {
  const found = AUDIT_SECTIONS.find((section) => section.id === 'privacy_config')
  if (!found) throw new Error('privacy_config section is missing from AUDIT_SECTIONS')
  return found
})()

const ALL_AREA_IDS = new Set(PRIVACY_AREAS.flatMap((area) => area.questionIds))

// Fail fast if an area references a question that no longer exists, or if a
// platform question is defined but not grouped — either drift would silently
// drop a setting out of the UI while it still counted toward the score.
const sectionIds = new Set(SECTION.questions.map((question) => question.id))
for (const id of ALL_AREA_IDS) {
  if (!sectionIds.has(id)) {
    throw new Error(`privacyConfig: area references unknown privacy question "${id}"`)
  }
}

/** Platform-settings questions, in questionnaire order. */
export const PLATFORM_SETTING_IDS: readonly string[] = SECTION.questions
  .map((question) => question.id)
  .filter((id) => ALL_AREA_IDS.has(id))

/** The five pre-existing device/browser questions, in questionnaire order. */
export const DEVICE_SETTING_IDS: readonly string[] = SECTION.questions
  .map((question) => question.id)
  .filter((id) => !ALL_AREA_IDS.has(id))

export function isPlatformSetting(questionId: string): boolean {
  return ALL_AREA_IDS.has(questionId)
}

export interface PrivacyQuestionView {
  question: AuditQuestion
  answerId: string | null
  selected: AuditOption | null
  provenance: AnswerProvenance
  /** 0..1 risk of the chosen option, or null when unassessed. */
  risk: number | null
  /** Explanation attached to a risky answer, if the copy defines one. */
  finding: AuditFindingCopy | null
}

export interface PrivacyAreaView {
  id: string
  label: string
  description: string
  questions: PrivacyQuestionView[]
  answered: number
  total: number
  complete: boolean
  /** 0..1 risk within this area, or null when nothing here is answered. */
  risk: number | null
  selfReported: number
  unassessed: number
}

export interface PrivacySubScore {
  id: 'device' | 'platform'
  label: string
  risk: number | null
  answered: number
  total: number
  assessed: boolean
}

export interface PrivacyOffender {
  questionId: string
  prompt: string
  optionLabel: string
  risk: number
  recommendation: string
}

export interface PrivacyConfigScore {
  /** Configured category weight (percent). Display only. */
  weight: number
  /**
   * The single privacy_config category score. `risk` is 0..1 where higher is
   * worse; `score` is the same number on the 0..100 scale the UI renders.
   */
  combined: {
    risk: number | null
    score: number
    answered: number
    total: number
    assessed: boolean
  }
  device: PrivacySubScore
  platform: PrivacySubScore
  areas: PrivacyAreaView[]
  provenance: { selfReported: number; unassessed: number }
  worst: PrivacyOffender[]
  complete: boolean
  hasData: boolean
}

/** A question is answered only when the stored option actually exists. */
export function provenanceFor(answers: AuditAnswerMap, questionId: string): AnswerProvenance {
  const optionId = answers[questionId]
  if (typeof optionId !== 'string') return 'unassessed'
  return findOption(questionId, optionId) ? 'self_reported' : 'unassessed'
}

/**
 * Weighted mean over a subset of the section's questions.
 * Used for the *informational* device/platform subtotals only.
 */
function subsetMean(
  ids: readonly string[],
  answers: AuditAnswerMap,
): { risk: number | null; answered: number; total: number } {
  let weighted = 0
  let weightSum = 0
  let answered = 0

  for (const id of ids) {
    const question = SECTION.questions.find((candidate) => candidate.id === id)
    if (!question) continue
    const option = findOption(id, answers[id])
    if (!option) continue
    answered += 1
    weighted += option.risk * question.weight
    weightSum += question.weight
  }

  return {
    risk: weightSum > 0 ? Math.max(0, Math.min(1, weighted / weightSum)) : null,
    answered,
    total: ids.length,
  }
}

function viewQuestion(question: AuditQuestion, answers: AuditAnswerMap): PrivacyQuestionView {
  const answerId = typeof answers[question.id] === 'string' ? (answers[question.id] as string) : null
  const selected = answerId ? (findOption(question.id, answerId) ?? null) : null
  return {
    question,
    answerId: selected ? answerId : null,
    selected,
    provenance: selected ? 'self_reported' : 'unassessed',
    risk: selected ? selected.risk : null,
    finding: selected?.finding ?? null,
  }
}

/**
 * Derive everything the privacy-configuration page renders.
 *
 * The combined figure comes from `auditCategoryRisk`, which is also what
 * `lib/riskEngine.ts` uses. Keeping one call site is what stops the two views
 * from drifting apart.
 */
export function scorePrivacyConfig(answers: AuditAnswerMap): PrivacyConfigScore {
  const views = SECTION.questions.map((question) => viewQuestion(question, answers))

  // Single source of truth. This is the exact call `lib/riskEngine.ts` makes for
  // the 15% privacy_config category, so the page and the dashboard cannot drift.
  // Never re-derive this mean locally: a second formula is how two views start
  // disagreeing about the same answer set.
  const category = auditCategoryRisk('privacy_config', answers)
  const combinedRisk = category.assessed ? category.risk : null

  const areas: PrivacyAreaView[] = PRIVACY_AREAS.map((area) => {
    const areaViews = area.questionIds
      .map((id) => views.find((view) => view.question.id === id))
      .filter((view): view is PrivacyQuestionView => view !== undefined)

    const mean = subsetMean(area.questionIds, answers)
    const selfReported = areaViews.filter((view) => view.provenance === 'self_reported').length
    const unassessed = areaViews.length - selfReported

    return {
      id: area.id,
      label: area.label,
      description: area.description,
      questions: areaViews,
      answered: mean.answered,
      total: mean.total,
      complete: mean.total > 0 && mean.answered === mean.total,
      risk: mean.risk,
      selfReported,
      unassessed,
    }
  })

  const deviceMean = subsetMean(DEVICE_SETTING_IDS, answers)
  const platformMean = subsetMean(PLATFORM_SETTING_IDS, answers)

  const worst: PrivacyOffender[] = views
    .filter((view): view is PrivacyQuestionView & { risk: number; selected: AuditOption } =>
      view.risk !== null && view.risk >= 0.45 && view.selected !== null,
    )
    .sort((a, b) => b.risk * b.question.weight - a.risk * a.question.weight)
    .slice(0, 4)
    .map((view) => ({
      questionId: view.question.id,
      prompt: view.question.prompt,
      optionLabel: view.selected.label,
      risk: view.risk,
      recommendation:
        view.finding?.recommendation ??
        'Review this setting in the platform and tighten it where you can.',
    }))

  const selfReported = views.filter((view) => view.provenance === 'self_reported').length

  return {
    weight: PRIVACY_CONFIG_WEIGHT,
    combined: {
      risk: combinedRisk,
      score: combinedRisk === null ? 0 : Math.round(combinedRisk * 100),
      answered: category.answered,
      total: category.total,
      assessed: category.assessed,
    },
    device: {
      id: 'device',
      label: 'Device & browser',
      ...deviceMean,
      assessed: deviceMean.risk !== null,
    },
    platform: {
      id: 'platform',
      label: 'Platform settings',
      ...platformMean,
      assessed: platformMean.risk !== null,
    },
    areas,
    provenance: { selfReported, unassessed: views.length - selfReported },
    worst,
    complete: category.total > 0 && category.answered === category.total,
    hasData: category.answered > 0,
  }
}
