/**
 * Privacy configuration assessment — Phase 6.
 *
 * This page is a focused editor for the single `privacy_config` category. It is
 * not a second audit and not a second score:
 *
 *   • Questions come from `AUDIT_SECTIONS.privacy_config` (`lib/audit.ts`).
 *   • Scoring comes from `scorePrivacyConfig()` (`lib/privacyConfig.ts`), which
 *     delegates to `auditCategoryRisk()` — the same call the risk engine makes
 *     for the 15% category.
 *   • Answers are written to the shared `draftAnswers` store, exactly like the
 *     full audit page. A draft is never evidence: the dashboard only reads
 *     completed `AuditRecord`s, and `buildAuditRecord()` refuses an incomplete
 *     questionnaire.
 *
 * Every answer here is self-reported. Nothing can be verified by TraceZero, and
 * an unanswered question stays unassessed — never assumed safe.
 */
import { useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, ClipboardCheck, ShieldCheck, Undo2 } from 'lucide-react'
import {
  AUDIT_SECTIONS,
  findOption,
  severityForRisk,
  type AuditOption,
  type AuditQuestion,
} from '../lib/audit'
import {
  DEVICE_SETTING_IDS,
  PRIVACY_CONFIG_WEIGHT,
  PRIVACY_PROVENANCE_NOTE,
  scorePrivacyConfig,
  type PrivacyAreaView,
  type PrivacyQuestionView,
} from '../lib/privacyConfig'
import { buildAuditRecord, buildAuditSession, IncompleteAuditError } from '../lib/auditSession'
import { levelFromScore } from '../lib/levels'
import { useAppState } from '../state/appState'
import { Link } from '../router'
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Meter,
  ScoreRing,
  SectionHeading,
  StatTile,
  buttonClass,
  type AlertTone,
} from '../components/ui'
import type { AuditAnswerMap, AuditRecord } from '../types'

/** Severity → alert tone. Mirrors the audit page so explanations read the same. */
function toneForRisk(risk: number): AlertTone {
  const severity = severityForRisk(risk)
  if (severity === 'critical' || severity === 'high') return 'danger'
  if (severity === 'moderate') return 'warning'
  return 'info'
}

/** 0..1 risk → meter tone. */
function meterToneForRisk(risk: number): 'low' | 'moderate' | 'high' | 'critical' {
  if (risk >= 0.85) return 'critical'
  if (risk >= 0.65) return 'high'
  if (risk >= 0.45) return 'moderate'
  return 'low'
}

/**
 * A question view for the device/browser questions, which `scorePrivacyConfig`
 * reports only as an informational subtotal, not per-question. This mirrors the
 * facade's own `viewQuestion` shape without owning any scoring.
 */
function deviceView(question: AuditQuestion, answers: AuditAnswerMap): PrivacyQuestionView {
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

/** One question: prompt, provenance, options and the risk explanation. */
function QuestionCard({
  view,
  onSelect,
  onClear,
}: {
  view: PrivacyQuestionView
  onSelect: (questionId: string, optionId: string) => void
  onClear: (questionId: string) => void
}) {
  const { question, selected, provenance } = view

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold leading-relaxed text-txt">{question.prompt}</p>
        {provenance === 'self_reported' ? (
          <Badge tone="accent" icon={CheckCircle2}>
            self-reported
          </Badge>
        ) : (
          <Badge tone="neutral">unanswered</Badge>
        )}
      </div>

      <fieldset className="mt-3 min-w-0">
        <legend className="sr-only">{question.prompt}</legend>
        <div className="space-y-2">
          {question.options.map((option) => (
            <OptionRow
              key={option.id}
              name={`pc-${question.id}`}
              option={option}
              selected={selected?.id === option.id}
              onSelect={() => onSelect(question.id, option.id)}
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
          {provenance === 'self_reported'
            ? 'Self-reported — not verified by TraceZero'
            : 'Unanswered — never counted as safe'}
        </span>
        {selected ? (
          <Button variant="ghost" size="sm" icon={Undo2} onClick={() => onClear(question.id)}>
            Mark unanswered
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

interface QuestionGroup {
  id: string
  label: string
  description: string
  answered: number
  total: number
  risk: number | null
  views: PrivacyQuestionView[]
}

/** A labelled group of questions with a progress/risk strip. */
function QuestionGroup({
  group,
  onSelect,
  onClear,
}: {
  group: QuestionGroup
  onSelect: (questionId: string, optionId: string) => void
  onClear: (questionId: string) => void
}) {
  const complete = group.total > 0 && group.answered === group.total

  return (
    <section aria-labelledby={`pc-group-${group.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={`pc-group-${group.id}`}
            className="text-base font-semibold tracking-[-0.01em] text-txt"
          >
            {group.label}
          </h2>
          <p className="mt-1 max-w-2xl text-pretty text-2xs leading-relaxed text-txt-faint">
            {group.description}
          </p>
        </div>
        <Badge tone={complete ? 'low' : 'neutral'} icon={complete ? CheckCircle2 : undefined}>
          {group.answered}/{group.total}
        </Badge>
      </div>

      <div className="mt-3">
        {group.risk !== null ? (
          <Meter
            value={group.risk * 100}
            tone={meterToneForRisk(group.risk)}
            label={`${group.label} risk`}
            height="sm"
            readout={`${Math.round(group.risk * 100)} / 100 risk`}
          />
        ) : (
          <div className="h-1.5 w-full rounded-full border border-dashed border-edge/80" aria-hidden="true" />
        )}
      </div>

      <div className="mt-3 space-y-3">
        {group.views.map((view) => (
          <QuestionCard key={view.question.id} view={view} onSelect={onSelect} onClear={onClear} />
        ))}
      </div>
    </section>
  )
}

export function PrivacyConfigPage() {
  const { state, setDraftAnswer, clearDraftAnswer, addAudit, resetDraft } = useAppState()

  const score = useMemo(() => scorePrivacyConfig(state.draftAnswers), [state.draftAnswers])
  const session = useMemo(() => buildAuditSession(state.draftAnswers), [state.draftAnswers])

  const [saved, setSaved] = useState<AuditRecord | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The section is guaranteed by privacyConfig.ts (it throws at module load if
  // missing). This guard is for TypeScript narrowing, not a branch we expect.
  const section = AUDIT_SECTIONS.find((candidate) => candidate.id === 'privacy_config')
  if (!section) throw new Error('TraceZero: privacy_config section is missing from AUDIT_SECTIONS')

  const deviceQuestions = section.questions.filter((question) =>
    DEVICE_SETTING_IDS.includes(question.id),
  )
  const deviceViews = deviceQuestions.map((question) => deviceView(question, state.draftAnswers))
  const deviceAnswered = deviceViews.filter((view) => view.provenance === 'self_reported').length

  const groups: QuestionGroup[] = [
    {
      id: 'device',
      label: 'Device & browser',
      description:
        'Browser hardening, tracking identifiers, app permissions, email aliasing and OAuth grants — the settings that limit passive collection before you even open a platform.',
      answered: deviceAnswered,
      total: deviceViews.length,
      risk: score.device.risk,
      views: deviceViews,
    },
    ...score.areas.map((area: PrivacyAreaView): QuestionGroup => ({
      id: area.id,
      label: area.label,
      description: area.description,
      answered: area.answered,
      total: area.total,
      risk: area.risk,
      views: area.questions,
    })),
  ]

  const handleSelect = (questionId: string, optionId: string) => {
    setDraftAnswer(questionId, optionId)
    setSaved(null)
    setError(null)
  }

  const handleClear = (questionId: string) => {
    clearDraftAnswer(questionId)
    setSaved(null)
    setError(null)
  }

  const handleSave = () => {
    if (!session.complete) {
      setError('This is a draft. Nothing was saved — complete every audit question to record a result.')
      return
    }
    try {
      const record = buildAuditRecord(state.draftAnswers)
      addAudit(record)
      resetDraft()
      setSaved(record)
      setError(null)
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' })
    } catch (cause) {
      setError(
        cause instanceof IncompleteAuditError
          ? `This is a draft: ${cause.missing.length} question(s) are still unanswered, so nothing was recorded.`
          : 'Could not save the assessment. No record was written.',
      )
    }
  }

  const categoryPercent =
    score.combined.total > 0 ? Math.round((score.combined.answered / score.combined.total) * 100) : 0

  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Privacy configuration"
        title="Privacy configuration assessment"
        description={`The settings layer that limits passive collection across your devices and the platforms you use. This category contributes ${PRIVACY_CONFIG_WEIGHT}% to your overall risk model, and every answer here is self-reported — never verified by TraceZero.`}
        action={
          <div className="flex items-center gap-2">
            <Badge tone={score.complete ? 'low' : 'neutral'} icon={ClipboardCheck}>
              {score.combined.answered}/{score.combined.total} answered
            </Badge>
            <Badge tone="accent">draft</Badge>
          </div>
        }
      />

      <Alert tone="info" title="Self-reported · not verified">
        {PRIVACY_PROVENANCE_NOTE} Answers are held as a draft until you complete and save the full
        audit; drafts never contribute to your dashboard score.
      </Alert>

      {saved ? (
        <Alert tone="success" title="Assessment saved">
          Your completed audit was recorded with a risk score of {saved.score}/100 and handed to the
          risk engine.{' '}
          <Link
            to="/"
            className="font-medium text-risk-low underline decoration-risk-low/40 underline-offset-2"
          >
            Back to dashboard
          </Link>
          .
        </Alert>
      ) : null}

      {error ? <Alert tone="danger" title="Not saved">{error}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          {groups.map((group) => (
            <QuestionGroup
              key={group.id}
              group={group}
              onSelect={handleSelect}
              onClear={handleClear}
            />
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-10 lg:self-start">
          <Card className="p-5">
            <div className="flex flex-col items-center">
              <ScoreRing
                score={score.combined.score}
                level={levelFromScore(score.combined.score)}
                hasData={score.combined.assessed}
                size={168}
                caption="privacy config risk"
              />
            </div>

            <Divider className="my-4" />

            <div className="flex items-center justify-between text-2xs font-semibold uppercase tracking-[0.1em] text-txt-faint">
              <span>Category progress</span>
              <span className="tabular-nums text-txt-soft">
                {score.combined.answered}/{score.combined.total}
              </span>
            </div>
            <Meter
              value={categoryPercent}
              tone="accent"
              label="Privacy configuration completion"
              readout={`${categoryPercent}% complete`}
              className="mt-2"
            />

            <div className="mt-4 grid grid-cols-2 gap-2">
              <StatTile
                label="Device & browser"
                value={score.device.assessed ? Math.round((score.device.risk ?? 0) * 100) : '—'}
                hint={score.device.assessed ? `${score.device.answered}/${score.device.total} answered` : 'not measured'}
                tone={score.device.assessed ? 'accent' : 'default'}
              />
              <StatTile
                label="Platform settings"
                value={score.platform.assessed ? Math.round((score.platform.risk ?? 0) * 100) : '—'}
                hint={score.platform.assessed ? `${score.platform.answered}/${score.platform.total} answered` : 'not measured'}
                tone={score.platform.assessed ? 'accent' : 'default'}
              />
            </div>
          </Card>

          <Card className="p-5">
            <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Provenance
            </p>
            <dl className="mt-3 space-y-2 text-[0.8125rem] leading-relaxed">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-txt-soft">Self-reported</dt>
                <dd className="tabular-nums font-semibold text-txt">{score.provenance.selfReported}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-txt-soft">Unassessed</dt>
                <dd className="tabular-nums font-semibold text-txt">{score.provenance.unassessed}</dd>
              </div>
            </dl>
            <p className="mt-3 text-2xs leading-relaxed text-txt-faint">
              Unassessed settings are excluded from the score, never treated as safe. No answer on
              this page is independently verified.
            </p>
          </Card>

          <Card className="p-5">
            <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Save to dashboard
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-txt-soft">
              Draft answers are never counted. Only a completed, saved audit becomes a dashboard
              record.
            </p>
            <Button
              fullWidth
              icon={ShieldCheck}
              disabled={!session.complete}
              onClick={handleSave}
              className="mt-4"
            >
              {session.complete ? 'Save completed assessment' : 'Draft — finish audit to save'}
            </Button>
            {!session.complete ? (
              <p className="mt-2.5 text-2xs leading-relaxed text-txt-faint">
                {session.progress.total - session.progress.answered} of {session.progress.total}{' '}
                audit questions still unanswered. Finish them in the{' '}
                <Link
                  to="/audit"
                  className="font-medium text-cyan-300 underline decoration-cyan-400/40 underline-offset-2"
                >
                  full audit
                </Link>{' '}
                to record a result.
              </p>
            ) : null}
          </Card>

          <Card className="p-5">
            <Link to="/audit" className={buttonClass('secondary', 'md', 'w-full')}>
              Open the full audit
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Card>
        </aside>
      </div>
    </div>
  )
}
