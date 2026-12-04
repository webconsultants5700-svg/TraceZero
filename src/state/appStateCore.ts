/**
 * Pure state transitions for the in-memory application state.
 *
 * Extracted from `appState.tsx` so they can be tested under the project's
 * node-only vitest environment, without mounting React or a DOM. The React
 * context in `appState.tsx` is a thin shell over these functions.
 *
 * Invariants (unchanged from the original provider):
 *
 *  1. Memory-only. Nothing here touches storage, cookies or the network.
 *  2. Never mutate. Every function returns a new `AppState`, or the original
 *     reference when nothing changed.
 *  3. History is capped by `HISTORY_LIMIT`, newest first.
 *  4. Draft answers are never evidence. They are excluded from scoring until
 *     `buildAuditRecord()` turns a complete questionnaire into an `AuditRecord`.
 */
import type {
  AppState,
  AuditAnswerMap,
  AuditRecord,
  FootprintScan,
  PasswordCheck,
} from '../types'
import { answerQuestion, clearAnswer } from '../lib/auditSession'

/** Older history has no analytical value for this product and costs memory. */
export const HISTORY_LIMIT = 25

export const INITIAL_STATE: AppState = {
  schemaVersion: 1,
  settings: {
    displayName: '',
    reducedMotion: 'auto',
    retentionDays: 0,
  },
  footprintScans: [],
  passwordChecks: [],
  audits: [],
  snapshots: [],
  draftAnswers: {},
}

export function prepend<T>(items: readonly T[], item: T): T[] {
  return [item, ...items].slice(0, HISTORY_LIMIT)
}

export function withPasswordCheck(state: AppState, check: PasswordCheck): AppState {
  return { ...state, passwordChecks: prepend(state.passwordChecks, check) }
}

export function withFootprintScan(state: AppState, scan: FootprintScan): AppState {
  return { ...state, footprintScans: prepend(state.footprintScans, scan) }
}

/**
 * Replace a stored scan in place, keyed by id.
 *
 * Manual verification edits an existing scan. Appending it again via
 * `withFootprintScan` would create a duplicate history row for every verdict
 * click, so that path is deliberately separate. An unknown id is ignored.
 */
export function withUpdatedFootprintScan(state: AppState, scan: FootprintScan): AppState {
  if (!state.footprintScans.some((existing) => existing.id === scan.id)) return state
  return {
    ...state,
    footprintScans: state.footprintScans.map((existing) =>
      existing.id === scan.id ? scan : existing,
    ),
  }
}

/** Append to audit history. Draft answers are handled separately — see `clearDraft`. */
export function withAudit(state: AppState, record: AuditRecord): AppState {
  return { ...state, audits: prepend(state.audits, record) }
}

/** Set or replace one draft answer. Invalid ids return the state unchanged. */
export function withDraftAnswer(
  state: AppState,
  questionId: string,
  optionId: string,
): AppState {
  const draftAnswers: AuditAnswerMap = answerQuestion(state.draftAnswers, questionId, optionId)
  if (draftAnswers === state.draftAnswers) return state
  return { ...state, draftAnswers }
}

/** Remove one draft answer, leaving the question unmeasured again. */
export function withoutDraftAnswer(state: AppState, questionId: string): AppState {
  const draftAnswers = clearAnswer(state.draftAnswers, questionId)
  if (draftAnswers === state.draftAnswers) return state
  return { ...state, draftAnswers }
}

/** Drop the whole draft, e.g. after a completed audit is saved. */
export function clearDraft(state: AppState): AppState {
  if (Object.keys(state.draftAnswers).length === 0) return state
  return { ...state, draftAnswers: {} }
}
