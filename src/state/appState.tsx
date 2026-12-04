/**
 * In-memory application state.
 *
 * Deliberately memory-only for now: no `localStorage`, no cookies, no network
 * persistence. Reloading clears everything. Persistence (with an explicit
 * retention setting) is a separate decision that should not be made silently
 * inside a dashboard step.
 *
 * Feature screens will call the `add*` / draft actions; the dashboard only reads.
 * The transitions themselves live in `appStateCore.ts` so they stay testable
 * without a DOM.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { AppState, AuditRecord, FootprintScan, PasswordCheck } from '../types'
import { buildDashboard, type DashboardModel } from '../lib/dashboard'
import {
  INITIAL_STATE,
  clearDraft,
  withAudit,
  withDraftAnswer,
  withFootprintScan,
  withPasswordCheck,
  withUpdatedFootprintScan,
  withoutDraftAnswer,
} from './appStateCore'

interface AppStateContextValue {
  state: AppState
  addPasswordCheck: (check: PasswordCheck) => void
  addFootprintScan: (scan: FootprintScan) => void
  /** Replace an existing scan, e.g. after a manual verdict. No duplicate row. */
  updateFootprintScan: (scan: FootprintScan) => void
  addAudit: (record: AuditRecord) => void
  /** Set or replace a draft audit answer. Invalid question/option ids are ignored. */
  setDraftAnswer: (questionId: string, optionId: string) => void
  /** Return one question to the unmeasured state. */
  clearDraftAnswer: (questionId: string) => void
  /** Drop the entire draft (used once a completed audit is saved). */
  resetDraft: () => void
}

const AppStateContext = createContext<AppStateContextValue | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(INITIAL_STATE)

  const addPasswordCheck = useCallback((check: PasswordCheck) => {
    setState((current) => withPasswordCheck(current, check))
  }, [])

  const addFootprintScan = useCallback((scan: FootprintScan) => {
    setState((current) => withFootprintScan(current, scan))
  }, [])

  const updateFootprintScan = useCallback((scan: FootprintScan) => {
    setState((current) => withUpdatedFootprintScan(current, scan))
  }, [])

  const addAudit = useCallback((record: AuditRecord) => {
    setState((current) => withAudit(current, record))
  }, [])

  const setDraftAnswer = useCallback((questionId: string, optionId: string) => {
    setState((current) => withDraftAnswer(current, questionId, optionId))
  }, [])

  const clearDraftAnswer = useCallback((questionId: string) => {
    setState((current) => withoutDraftAnswer(current, questionId))
  }, [])

  const resetDraft = useCallback(() => {
    setState((current) => clearDraft(current))
  }, [])

  const value = useMemo<AppStateContextValue>(
    () => ({
      state,
      addPasswordCheck,
      addFootprintScan,
      updateFootprintScan,
      addAudit,
      setDraftAnswer,
      clearDraftAnswer,
      resetDraft,
    }),
    [
      state,
      addPasswordCheck,
      addFootprintScan,
      updateFootprintScan,
      addAudit,
      setDraftAnswer,
      clearDraftAnswer,
      resetDraft,
    ],
  )

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState(): AppStateContextValue {
  const value = useContext(AppStateContext)
  if (!value) throw new Error('useAppState must be used inside <AppStateProvider>')
  return value
}

/** Derived dashboard model. Recomputes only when the underlying state changes. */
export function useDashboard(): DashboardModel {
  const { state } = useAppState()
  return useMemo(() => buildDashboard(state), [state])
}
