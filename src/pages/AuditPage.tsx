/**
 * Privacy audit — the guided questionnaire.
 *
 * Presentation only. Every decision that can be got wrong (validation,
 * progress, live category risk, what a saved record contains) is delegated to
 * `lib/auditSession.ts`, which in turn defers scoring to `lib/audit.ts` and
 * `lib/riskEngine.ts`. There is no second scoring formula in this file.
 *
 * Two product rules are visible in the UI and must stay that way:
 *   • An unanswered question is *unmeasured*. It is never rendered as safe and
 *     never contributes a 0 to a category risk.
 *   • A partial questionnaire cannot be saved as a completed audit.
 */
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Info,
  ListChecks,
  RotateCcw,
  ShieldCheck,
  Undo2,
} from 'lucide-react'
import { AUDIT_SECTIONS, severityForRisk } from '../lib/audit'
import {
  buildAuditRecord,
  buildAuditSession,
  buildReview,
  IncompleteAuditError,
} from '../lib/auditSession'
import { useAppState } from '../state/appState'
import { Link } from '../router'
import {
  Alert,
  Badge,
  Button,
  Card,
  CoverageBar,
  Divider,
  LevelBadge,
  Meter,
  ScoreRing,
  SectionHeading,
  buttonClass,
} from '../components/ui'
import type { AlertTone } from '../components/ui'
import type { AuditOption, AuditSection } from '../lib/audit'
import type { AuditRecord, CategoryId } from '../types'

/** Severity → alert tone. `info`/`low` carry no explanation worth shouting about. */
function toneForRisk(risk: number): AlertTone {
  const severity = severityForRisk(risk)
  if (severity === 'critical' || severity === 'high') return 'danger'
  if (severity === 'moderate') return 'warning'
  return 'info'
}

/** 0..1 risk → meter tone. Unmeasured is handled by the caller, never here. */
function meterToneForRisk(risk: number): 'low' | 'moderate' | 'high' | 'critical' {
  if (risk >= 0.85) return 'critical'
  if (risk >= 0.65) return 'high'
  if (risk >= 0.45) return 'moderate'
  return 'low'
}

/** One selectable answer. A real radio input keeps keyboard + AT behaviour correct. */
function OptionRow({
  name,
  option,
  selected,
  onSelect,
}: {
  name: string
  option: AuditOption
  selected: boolean
  onSelect: () => void
}) {
  return (
    <label
      className={[
        'group flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors duration-150',
        'focus-within:ring-2 focus-within:ring-cyan-400/70 focus-within:ring-offset-2 focus-within:ring-offset-abyss',
        selected
          ? 'border-cyan-400/50 bg-cyan-400/[0.07]'
          : 'border-edge/70 bg-raised/40 hover:border-edge hover:bg-raised/70',
      ].join(' ')}
    >
      <input
        type="radio"
        name={name}
        value={option.id}
        checked={selected}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={[
          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors',
          selected ? 'border-cyan-400 bg-cyan-400/20' : 'border-edge group-hover:border-txt-faint',
        ].join(' ')}
      >
        {selected ? <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" /> : null}
      </span>
      <span className={['text-sm leading-relaxed', selected ? 'text-txt' : 'text-txt-soft'].join(' ')}>
        {option.label}
      </span>
      {selected ? (
        <CheckCircle2 className="ml-auto mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
      ) : null}
    </label>
  )
}

/** One question: prompt, options, the risk explanation for the chosen option. */
function QuestionCard({
  index,
  total,
  question,
  selectedOptionId,
  onSelect,
  onClear,
}: {
  index: number
  total: number
  question: AuditSection['questions'][number]
  selectedOptionId: string | undefined
  onSelect: (optionId: string) => void
  onClear: () => void
}) {
  const selected = question.options.find((option) => option.id === selectedOptionId)

  return (
    <Card className="p-5">
      <fieldset className="min-w-0">
        <legend className="mb-1 flex w-full items-start gap-2.5">
          <span className="mt-0.5 text-2xs font-semibold tabular-nums tracking-[0.08em] text-txt-faint">
            {String(index + 1).padStart(2, '0')}/{String(total).padStart(2, '0')}
          </span>
          <span className="text-sm font-semibold leading-relaxed text-txt">{question.prompt}</span>
        </legend>
        {question.help ? (
          <p className="mb-3 pl-9 text-2xs leading-relaxed text-txt-faint">{question.help}</p>
        ) : null}

        <div className="mt-3 space-y-2">
          {question.options.map((option) => (
            <OptionRow
              key={option.id}
              name={`audit-${question.id}`}
              option={option}
              selected={selectedOptionId === option.id}
              onSelect={() => onSelect(option.id)}
            />
          ))}
        </div>
      </fieldset>

      {selected?.finding ? (
        <Alert tone={toneForRisk(selected.risk)} title={selected.finding.title} className="mt-4">
          <p>{selected.finding.detail}</p>
          <p className="mt-2">
            <span className="font-semibold text-txt">Fix:</span> {selected.finding.recommendation}
          </p>
        </Alert>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-2xs font-semibold uppercase tracking-[0.1em] text-txt-faint">
          {selected ? 'Answered' : 'Unanswered — not counted either way'}
        </span>
        {selected ? (
          <Button variant="ghost" size="sm" icon={Undo2} onClick={onClear}>
            Mark unanswered
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

/** Live assessment rail: questionnaire-only, and says so. */
function LiveAssessment({ session }: { session: ReturnType<typeof buildAuditSession> }) {
  const assessedCount = session.sections.filter((section) => section.assessed).length

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-col items-center">
          <ScoreRing
            score={session.assessment.score}
            level={session.assessment.level}
            hasData={session.assessment.hasData}
            size={168}
            caption="questionnaire risk"
          />
          <div className="mt-3">
            <LevelBadge level={session.assessment.level} />
          </div>
        </div>

        <Divider className="my-4" />

        <div className="flex items-center justify-between text-2xs font-semibold uppercase tracking-[0.1em] text-txt-faint">
          <span>Questionnaire progress</span>
          <span className="tabular-nums text-txt-soft">
            {session.progress.answered}/{session.progress.total}
          </span>
        </div>
        <Meter
          value={session.progress.percent}
          tone="accent"
          label="Questionnaire completion"
          readout={`${session.progress.percent}% complete`}
          className="mt-2"
        />

        <CoverageBar
          coverage={session.assessment.coverage}
          assessed={assessedCount}
          total={session.sections.length}
          className="mt-4"
        />
      </Card>

      <Card className="p-5">
        <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
          Category risk
        </p>
        <ul className="mt-3 space-y-3.5">
          {session.sections.map((section) => (
            <li key={section.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[0.8125rem] font-medium text-txt-soft">{section.short}</span>
                <span className="text-2xs font-semibold tabular-nums text-txt-faint">
                  {section.risk === null
                    ? 'not measured'
                    : `${Math.round(section.risk * 100)} · ${section.answered}/${section.total}`}
                </span>
              </div>
              {section.risk === null ? (
                <div className="mt-1.5 h-1.5 w-full rounded-full border border-dashed border-edge/80" />
              ) : (
                <Meter
                  value={section.risk * 100}
                  tone={meterToneForRisk(section.risk)}
                  label={`${section.label} risk`}
                  height="sm"
                  className="mt-1.5"
                />
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Alert tone="info" title="What this preview is based on">
        Only the questions you have answered. Unanswered questions are excluded from the
        calculation rather than treated as safe, so a half-finished audit can look better or worse
        than the real picture. Password checks and username scans are combined on the dashboard,
        not here.
      </Alert>
    </div>
  )
}

/** Saved-assessment summary, shown in place of the questionnaire. */
function CompletionPanel({
  record,
  onRestart,
}: {
  record: AuditRecord
  onRestart: () => void
}) {
  const review = useMemo(() => buildReview(record.answers), [record.answers])

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          <ScoreRing score={record.score} level={record.level} hasData size={168} caption="audit risk" />
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex items-center justify-center gap-2 sm:justify-start">
              <ShieldCheck className="h-4 w-4 text-risk-low" aria-hidden="true" />
              <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-risk-low">
                Audit saved
              </p>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-txt">
              {review.length} answers recorded
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-txt-soft">
              Your answers are now part of this session&apos;s history and the dashboard has been
              updated. Nothing left the browser. Reloading the page clears it, by design.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <LevelBadge level={record.level} />
              <Badge tone="neutral">
                {Math.round(record.coverage * 100)}% of model measured
              </Badge>
              <Badge tone="neutral">
                {new Date(record.completedAt).toLocaleString()}
              </Badge>
            </div>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Link to="/" className={buttonClass('primary', 'md')}>
                Back to dashboard
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Button variant="secondary" icon={RotateCcw} onClick={onRestart}>
                Start a new audit
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-txt-faint" aria-hidden="true" />
          <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
            Recorded answers
          </p>
        </div>
        <dl className="mt-3 divide-y divide-edge/50">
          {review.map((item) => (
            <div key={item.id} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
              <dt className="text-2xs leading-relaxed text-txt-faint">{item.prompt}</dt>
              <dd className="text-[0.8125rem] leading-relaxed text-txt-soft">{item.answerLabel}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  )
}

export function AuditPage() {
  const { state, setDraftAnswer, clearDraftAnswer, addAudit, resetDraft } = useAppState()

  const session = useMemo(() => buildAuditSession(state.draftAnswers), [state.draftAnswers])

  const [activeSectionId, setActiveSectionId] = useState<CategoryId>(
    () => session.firstUnansweredSection ?? AUDIT_SECTIONS[0].id,
  )
  const [completed, setCompleted] = useState<AuditRecord | null>(null)
  const [showReview, setShowReview] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeIndex = Math.max(
    0,
    AUDIT_SECTIONS.findIndex((section) => section.id === activeSectionId),
  )
  const activeSection = AUDIT_SECTIONS[activeIndex]
  const activeView = session.sections.find((section) => section.id === activeSection.id)

  if (completed) {
    return (
      <div className="space-y-6">
        <SectionHeading
          as="h1"
          eyebrow="Guided assessment"
          title="Privacy audit complete"
          description="A finished assessment has been recorded and handed to the risk engine."
        />
        <CompletionPanel
          record={completed}
          onRestart={() => {
            setCompleted(null)
            setShowReview(false)
            setError(null)
            setActiveSectionId(AUDIT_SECTIONS[0].id)
          }}
        />
      </div>
    )
  }

  const goToSection = (index: number) => {
    const next = AUDIT_SECTIONS[Math.min(AUDIT_SECTIONS.length - 1, Math.max(0, index))]
    setActiveSectionId(next.id)
    setError(null)
  }

  const handleFinish = () => {
    if (!session.complete) {
      setShowReview(true)
      setError(
        `${session.progress.total - session.progress.answered} question(s) still unanswered. ` +
          'Answer them to record a complete audit — skipping is allowed, but an incomplete questionnaire is never saved as a finished assessment.',
      )
      return
    }
    try {
      const record = buildAuditRecord(state.draftAnswers)
      addAudit(record)
      resetDraft()
      setCompleted(record)
      setShowReview(false)
      setError(null)
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' })
    } catch (cause) {
      // Backstop only: `session.complete` already guarantees validity.
      setError(
        cause instanceof IncompleteAuditError
          ? `Cannot save: ${cause.missing.length} answer(s) missing.`
          : 'Could not save the assessment. No record was written.',
      )
    }
  }

  const isLastSection = activeIndex === AUDIT_SECTIONS.length - 1

  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Guided assessment"
        title="Privacy audit"
        description="Twenty-four questions across five areas. Every option carries its own documented risk weight and, where relevant, a concrete fix. Unanswered questions are left unmeasured — never scored as safe."
        action={
          <div className="flex items-center gap-2">
            <Badge tone={session.complete ? 'low' : 'neutral'} icon={ClipboardCheck}>
              {session.progress.answered}/{session.progress.total} answered
            </Badge>
            <Badge tone="accent">{session.progress.percent}%</Badge>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {/* Section rail ------------------------------------------------- */}
          <nav aria-label="Audit sections">
            <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible">
              {session.sections.map((section, index) => {
                const isActive = section.id === activeSection.id
                return (
                  <li key={section.id} className="min-w-[9.5rem] shrink-0 lg:min-w-0">
                    <button
                      type="button"
                      onClick={() => goToSection(index)}
                      aria-current={isActive ? 'step' : undefined}
                      className={[
                        'w-full rounded-xl border p-3 text-left transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-abyss',
                        isActive
                          ? 'border-cyan-400/45 bg-cyan-400/[0.07]'
                          : 'border-edge/70 bg-raised/40 hover:border-edge hover:bg-raised/70',
                      ].join(' ')}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-2xs font-semibold uppercase tracking-[0.1em] text-txt-faint">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        {section.complete ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-risk-low" aria-hidden="true" />
                        ) : (
                          <span className="text-2xs tabular-nums text-txt-faint">
                            {section.answered}/{section.total}
                          </span>
                        )}
                      </span>
                      <span
                        className={[
                          'mt-1 block text-[0.8125rem] font-medium leading-snug',
                          isActive ? 'text-txt' : 'text-txt-soft',
                        ].join(' ')}
                      >
                        {section.label}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>

          {/* Active section ----------------------------------------------- */}
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-cyan-400/90">
                  Section {activeIndex + 1} of {AUDIT_SECTIONS.length}
                </p>
                <h2 className="mt-1.5 text-lg font-semibold text-txt">{activeSection.label}</h2>
                <p className="mt-1.5 max-w-xl text-pretty text-sm leading-relaxed text-txt-soft">
                  {activeSection.blurb}
                </p>
              </div>
              <Badge tone={activeView?.assessed ? 'accent' : 'neutral'}>
                {activeView?.risk === null || activeView?.risk === undefined
                  ? 'Not measured yet'
                  : `${Math.round(activeView.risk * 100)} risk`}
              </Badge>
            </div>
          </Card>

          <div className="space-y-3">
            {activeSection.questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                index={index}
                total={activeSection.questions.length}
                question={question}
                selectedOptionId={session.answers[question.id]}
                onSelect={(optionId) => {
                  setDraftAnswer(question.id, optionId)
                  setError(null)
                }}
                onClear={() => clearDraftAnswer(question.id)}
              />
            ))}
          </div>

          {/* Section navigation ------------------------------------------- */}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="secondary"
              icon={ChevronLeft}
              onClick={() => goToSection(activeIndex - 1)}
              disabled={activeIndex === 0}
            >
              Previous section
            </Button>
            {isLastSection ? (
              <Button
                variant="primary"
                iconRight={ArrowRight}
                onClick={handleFinish}
                disabled={!session.complete}
                title={session.complete ? undefined : 'Answer every question to save an audit'}
              >
                Save completed audit
              </Button>
            ) : (
              <Button variant="primary" iconRight={ChevronRight} onClick={() => goToSection(activeIndex + 1)}>
                Next section
              </Button>
            )}
          </div>

          {/* Review / validation ------------------------------------------ */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                <p className="text-sm font-semibold text-txt">
                  {session.complete
                    ? 'All questions answered'
                    : `${session.progress.total - session.progress.answered} question(s) unanswered`}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowReview((value) => !value)}>
                  {showReview ? 'Hide review' : 'Review answers'}
                </Button>
                <Button variant="secondary" size="sm" onClick={handleFinish} disabled={!session.complete}>
                  Complete audit
                </Button>
              </div>
            </div>

            {error ? (
              <Alert tone="warning" className="mt-3">
                {error}
              </Alert>
            ) : null}

            {showReview ? (
              <div className="mt-4 space-y-4">
                {!session.complete ? (
                  <div>
                    <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
                      Unanswered questions
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {buildReview(session.answers)
                        .filter((item) => !item.answered)
                        .map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              className="text-left text-[0.8125rem] leading-relaxed text-cyan-300/90 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                              onClick={() => {
                                const section = AUDIT_SECTIONS.find((s) => s.id === item.section)
                                if (section) setActiveSectionId(section.id)
                                setError(null)
                              }}
                            >
                              {item.prompt}
                              <span className="ml-2 text-2xs uppercase tracking-[0.08em] text-txt-faint">
                                {item.sectionLabel}
                              </span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-txt-soft">
                    Everything is answered. Saving creates an audit record from your answers and
                    updates the dashboard.
                  </p>
                )}
              </div>
            ) : null}
          </Card>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <LiveAssessment session={session} />
        </aside>
      </div>
    </div>
  )
}
