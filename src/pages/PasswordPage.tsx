/**
 * Password exposure — Phase 4.
 *
 * Security properties this screen is built to preserve:
 *
 *  • The password is never stored in React state. The field is uncontrolled;
 *    its value is read from the DOM only at the moment it is hashed, and the
 *    field is cleared as soon as a check completes. Only *derived* values
 *    (entropy estimate, advice, the 5-char prefix) ever live in state.
 *
 *  • Only the 5-character SHA-1 prefix is transmitted. The exact prefix and
 *    the exact URL are shown on screen before the request, so the disclosure
 *    is verifiable rather than merely asserted.
 *
 *  • Nothing password-derived is persisted beyond `PasswordCheck` metadata
 *    (bits, label, prefix, occurrence count) — no password, no full hash, no
 *    length. `lib/passwordCheck.ts` builds that record; this file does not.
 *
 *  • The field also clears when the tab is hidden, and in-flight requests are
 *    aborted on unmount.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { PasswordCheck, StrengthLabel } from '../types'
import { checkPasswordExposure, PwnedCheckError } from '../lib/pwned'
import type { PwnedResult } from '../lib/pwned'
import { analysePassword } from '../lib/strength'
import type { StrengthResult } from '../lib/strength'
import { sha1Parts, webCryptoAvailable } from '../lib/crypto'
import {
  buildPasswordCheckRecord,
  describePwnedFailure,
} from '../lib/passwordCheck'
import type { FailurePresentation } from '../lib/passwordCheck'
import { formatDateTime, formatRelativeTime } from '../lib/format'
import { useAppState } from '../state/appState'
import { Alert, Badge, Button, Card, Divider, Meter, SectionHeading, Spinner } from '../components/ui'

const INPUT_ID = 'tz-password-input'

type Status = 'idle' | 'running' | 'done' | 'error'

const STRENGTH_TONE: Record<StrengthLabel, 'low' | 'moderate' | 'high' | 'critical'> = {
  'very weak': 'critical',
  weak: 'high',
  fair: 'moderate',
  strong: 'low',
  excellent: 'low',
}

/* ------------------------------------------------------------- subcomponents */

/** Live, offline strength readout. Rendered only while the field has content. */
function StrengthReadout({ strength }: { strength: StrengthResult }) {
  const tone = STRENGTH_TONE[strength.label]
  return (
    <div className="mt-3 rounded-xl border border-edge/60 bg-raised/40 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
          Local strength estimate
        </p>
        <Badge tone={tone}>{strength.label}</Badge>
      </div>
      <Meter
        className="mt-2.5"
        value={strength.score}
        tone={tone}
        label="Estimated password strength"
        readout={`${strength.bits} bits estimated · computed on this device`}
      />
      <ul className="mt-2.5 space-y-1">
        {strength.advice.map((item) => (
          <li key={item} className="flex gap-2 text-2xs leading-relaxed text-txt-faint">
            <span className="mt-[0.4rem] h-1 w-1 shrink-0 rounded-full bg-cyan-400/70" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Receipt({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-edge/50 bg-code/30 px-2.5 py-2">
      <p className="text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-txt-faint">{label}</p>
      <p className="mt-0.5 truncate font-mono text-[0.8125rem] text-txt" title={value}>
        {value}
      </p>
      {hint ? <p className="text-[0.625rem] uppercase tracking-[0.08em] text-txt-faint">{hint}</p> : null}
    </div>
  )
}

/** Completed check. Every figure here comes from the actual API response. */
function ResultPanel({
  record,
  result,
  onAnother,
}: {
  record: PasswordCheck
  result: PwnedResult
  onAnother: () => void
}) {
  const breached = record.breached
  return (
    <Card className={breached ? 'border-risk-critical/30 p-5' : 'border-risk-low/25 p-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={
              breached
                ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-risk-critical/30 bg-risk-critical/10'
                : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-risk-low/30 bg-risk-low/10'
            }
          >
            {breached ? (
              <ShieldAlert className="h-4 w-4 text-risk-critical" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-risk-low" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-txt-faint">
              {breached ? 'Exposure found' : 'No exposure found'}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-txt">
              {breached
                ? `Seen ${record.occurrences.toLocaleString()} time${record.occurrences === 1 ? '' : 's'} in breach data`
                : 'Not present in Pwned Passwords'}
            </h2>
            <p className="mt-1.5 max-w-lg text-pretty text-sm leading-relaxed text-txt-soft">
              {breached
                ? 'This password appears in public breach corpora. Anyone who has one of those lists can try it against every account where you reuse it.'
                : 'This password was not found in the Pwned Passwords corpus. That is a good signal, not a guarantee — a new or unique password will not be listed yet.'}
            </p>
          </div>
        </div>
        <Badge tone={breached ? 'critical' : 'low'}>
          {breached ? 'Compromised password' : 'No match'}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Receipt label="Prefix sent" value={record.prefix} hint="5 of 40 hash chars" />
        <Receipt
          label="Suffixes compared"
          value={result.bucketSize.toLocaleString()}
          hint="locally, on this device"
        />
        <Receipt label="Local strength" value={`${record.strengthBits} bits`} hint={record.strengthLabel} />
        <Receipt label="Checked" value={formatDateTime(record.checkedAt)} />
      </div>

      <Divider className="my-4" />

      {breached ? (
        <div>
          <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
            What to do now
          </p>
          <ul className="mt-2 space-y-1.5">
            {[
              'Stop using it. Change it on every account where it appears, starting with email and banking.',
              'Replace it with a unique, generated password stored in a password manager.',
              'Enable two-factor authentication on any account that supports it.',
            ].map((item) => (
              <li key={item} className="flex gap-2 text-[0.8125rem] leading-relaxed text-txt-soft">
                <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-risk-critical/80" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
            Keep it that way
          </p>
          <ul className="mt-2 space-y-1.5">
            {[
              'Absence from this corpus is not proof of safety — it only means this exact password is not in the list.',
              'Keep it unique to one account, and store it in a manager rather than memory.',
            ].map((item) => (
              <li key={item} className="flex gap-2 text-[0.8125rem] leading-relaxed text-txt-soft">
                <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-risk-low/80" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-2xs text-txt-faint">
          <CheckCircle2 className="h-3 w-3 text-risk-low" aria-hidden="true" />
          Added to your dashboard as metadata only — no password, hash, or length was kept.
        </p>
        <Button variant="secondary" size="sm" iconRight={ArrowRight} onClick={onAnother}>
          Check another
        </Button>
      </div>
    </Card>
  )
}

/** Static, checkable disclosure of exactly what the request contains. */
function DisclosurePanel({ prefix, cryptoOk }: { prefix: string | null; cryptoOk: boolean }) {
  const shown = prefix ?? '•••••'
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Fingerprint className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-txt">What leaves this device</h2>
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-txt-faint">
        k-anonymity: the request carries five of the forty SHA-1 characters. The service returns
        every hash in that bucket and the comparison happens here.
      </p>

      <div className="mt-3 rounded-xl border border-edge/60 bg-code/40 p-3">
        <p className="text-2xs uppercase tracking-[0.12em] text-txt-faint">Transmitted prefix</p>
        <p className="mt-1 font-mono text-lg tracking-[0.2em] text-cyan-300">{shown}</p>
        <p className="mt-2 break-all font-mono text-[0.6875rem] leading-relaxed text-txt-faint">
          GET https://api.pwnedpasswords.com/range/{shown}
        </p>
      </div>

      <p className="mt-3 text-2xs leading-relaxed text-txt-faint">
        <span className="font-semibold text-txt-soft">Never transmitted:</span> your password, the
        full hash, the other 35 characters, its length, your username, or the account it belongs to.
      </p>

      <Divider className="my-3" />

      <p className="text-[0.6875rem] leading-relaxed text-txt-faint">
        Requests use <code className="font-mono text-txt-soft">credentials: omit</code>, no
        referrer and <code className="font-mono text-txt-soft">no-store</code>. The field is
        cleared after each check and whenever this tab is hidden.
      </p>

      {!cryptoOk ? (
        <Alert tone="danger" className="mt-3">
          Web Crypto is blocked in this context, so the password cannot be hashed locally. Open
          TraceZero over HTTPS or on localhost. Nothing can be sent until then.
        </Alert>
      ) : null}
    </Card>
  )
}

/** Metadata-only history for this session. Never password-derived beyond the prefix. */
function RecentChecks({ checks }: { checks: readonly PasswordCheck[] }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-txt-faint" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-txt">Recent checks</h2>
        </div>
        <Badge tone="neutral">{checks.length}</Badge>
      </div>

      {checks.length === 0 ? (
        <p className="mt-3 text-2xs leading-relaxed text-txt-faint">
          No checks yet this session. Results appear here after a lookup — metadata only.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {checks.map((check) => (
            <li
              key={check.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-edge/50 bg-raised/30 px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={
                      check.breached
                        ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-risk-critical'
                        : 'h-1.5 w-1.5 shrink-0 rounded-full bg-risk-low'
                    }
                    aria-hidden="true"
                  />
                  <p className="truncate text-[0.8125rem] text-txt-soft">
                    {check.breached
                      ? `Breached · ${check.occurrences.toLocaleString()}×`
                      : 'No match'}
                  </p>
                </div>
                <p className="mt-0.5 text-[0.625rem] uppercase tracking-[0.08em] text-txt-faint">
                  {formatRelativeTime(check.checkedAt)} · {check.strengthBits} bits ·{' '}
                  <span className="font-mono">{check.prefix}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[0.625rem] leading-relaxed text-txt-faint">
        Memory only — reloading clears this list.
      </p>
    </Card>
  )
}

/* ----------------------------------------------------------------------- page */

export function PasswordPage() {
  const { state, addPasswordCheck } = useAppState()

  const [visible, setVisible] = useState(false)
  const [hasInput, setHasInput] = useState(false)
  const [strength, setStrength] = useState<StrengthResult | null>(null)
  const [prefix, setPrefix] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [result, setResult] = useState<PwnedResult | null>(null)
  const [record, setRecord] = useState<PasswordCheck | null>(null)
  const [failure, setFailure] = useState<FailurePresentation | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  /** Monotonic token so a slow hash cannot overwrite a newer one. */
  const hashToken = useRef(0)

  const cryptoOk = webCryptoAvailable()
  const isRunning = status === 'running'

  const scrub = useCallback(() => {
    hashToken.current += 1
    if (inputRef.current) inputRef.current.value = ''
    setHasInput(false)
    setStrength(null)
    setPrefix(null)
    setVisible(false)
  }, [])

  /** Recompute *derived* values only. The raw string stays in the DOM. */
  const handleInput = useCallback(() => {
    const value = inputRef.current?.value ?? ''
    const token = ++hashToken.current

    setHasInput(value.length > 0)
    setResult(null)
    setRecord(null)
    setFailure(null)
    setStatus('idle')

    if (value.length === 0) {
      setStrength(null)
      setPrefix(null)
      return
    }

    setStrength(analysePassword(value))

    if (!cryptoOk) {
      setPrefix(null)
      return
    }

    // Preview the exact five characters that would go on the wire.
    void sha1Parts(value)
      .then((parts) => {
        if (hashToken.current === token) setPrefix(parts.prefix)
      })
      .catch(() => {
        if (hashToken.current === token) setPrefix(null)
      })
  }, [cryptoOk])

  const handleCheck = useCallback(async () => {
    if (isRunning) return
    const value = inputRef.current?.value ?? ''
    if (!value) {
      setFailure(describePwnedFailure(new PwnedCheckError('empty', 'Enter a password to check.')))
      setStatus('error')
      return
    }

    // Snapshot the local estimate now: the field is cleared on success.
    const strengthNow = strength ?? analysePassword(value)
    const controller = new AbortController()
    abortRef.current = controller

    setStatus('running')
    setFailure(null)
    setResult(null)
    setRecord(null)

    try {
      const response = await checkPasswordExposure(value, { signal: controller.signal })
      const nextRecord = buildPasswordCheckRecord(response, strengthNow)

      // Persist metadata only, then drop every derived value from memory.
      addPasswordCheck(nextRecord)
      setResult(response)
      setRecord(nextRecord)
      setStatus('done')
      scrub()
    } catch (error) {
      if (error instanceof PwnedCheckError && error.kind === 'aborted') {
        setStatus('idle')
        setFailure(describePwnedFailure(error))
      } else {
        setStatus('error')
        setFailure(describePwnedFailure(error))
      }
      // On failure the field is deliberately left intact so the user can retry
      // without retyping; nothing is saved and no result is recorded.
    } finally {
      abortRef.current = null
    }
  }, [addPasswordCheck, isRunning, scrub, strength])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const handleClear = useCallback(() => {
    scrub()
    setResult(null)
    setRecord(null)
    setFailure(null)
    setStatus('idle')
    inputRef.current?.focus()
  }, [scrub])

  // Abort in flight work and clear the field when the tab is hidden or the
  // screen unmounts. A password should not sit in a detached DOM node.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return
      if (inputRef.current?.value) scrub()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      abortRef.current?.abort()
      hashToken.current += 1
    }
  }, [scrub])

  const focusInput = useCallback(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Credential check"
        title="Password exposure"
        description="Checks a password against the Pwned Passwords corpus without ever sending it. Only the first five characters of its SHA-1 hash leave this device — and you can see them below before anything is sent."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          <Card className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor={INPUT_ID}
                className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-soft"
              >
                Password to check
              </label>
              <span className="text-2xs text-txt-faint">Never stored · never logged</span>
            </div>

            <div className="relative mt-2">
              <LockKeyhole
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-txt-faint"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                id={INPUT_ID}
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                disabled={isRunning}
                onChange={handleInput}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !isRunning) {
                    event.preventDefault()
                    void handleCheck()
                  }
                }}
                aria-describedby={hasInput ? `${INPUT_ID}-strength` : undefined}
                placeholder="Type or paste the password to check"
                className="h-12 w-full rounded-xl border border-edge/80 bg-code/60 pl-10 pr-12 text-sm text-txt placeholder:text-txt-faint transition-colors focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setVisible((value) => !value)}
                aria-label={visible ? 'Hide password' : 'Show password'}
                aria-pressed={visible}
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-txt-faint transition-colors hover:bg-white/[0.05] hover:text-txt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
              >
                {visible ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <p className="mt-2 text-2xs leading-relaxed text-txt-faint">
              Strength is estimated on this device as you type. Nothing is transmitted until you
              press the check button.
            </p>

            {strength && hasInput ? (
              <div id={`${INPUT_ID}-strength`}>
                <StrengthReadout strength={strength} />
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                onClick={() => void handleCheck()}
                loading={isRunning}
                disabled={!hasInput || !cryptoOk}
                icon={ShieldCheck}
              >
                {isRunning ? 'Checking…' : 'Check against Pwned Passwords'}
              </Button>
              {isRunning ? (
                <Button variant="secondary" onClick={handleCancel}>
                  Cancel
                </Button>
              ) : null}
              {hasInput && !isRunning ? (
                <Button variant="ghost" icon={Trash2} onClick={handleClear}>
                  Clear
                </Button>
              ) : null}
            </div>
          </Card>

          <div aria-live="polite" className="space-y-4">
            {isRunning ? (
              <Card className="p-5">
                <Spinner
                  label={`Contacting api.pwnedpasswords.com/range/${prefix ?? '•••••'} — sending the prefix only`}
                />
              </Card>
            ) : null}

            {failure && !isRunning ? (
              <Alert tone={failure.tone} title={failure.title}>
                {failure.detail}
                {failure.action === 'retry' ? (
                  <div className="mt-2.5">
                    <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => void handleCheck()}>
                      Retry check
                    </Button>
                  </div>
                ) : null}
              </Alert>
            ) : null}

            {record && result && status === 'done' ? (
              <ResultPanel record={record} result={result} onAnother={focusInput} />
            ) : null}
          </div>

          <Alert tone="info" title="Why this is safe to use">
            The lookup is k-anonymous. Your browser hashes the password locally, sends five hash
            characters, and compares the returned bucket itself. The API never receives the
            password or its full hash, and TraceZero keeps only the metadata shown in the result.
          </Alert>
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:self-start">
          <DisclosurePanel prefix={prefix} cryptoOk={cryptoOk} />
          <RecentChecks checks={state.passwordChecks.slice(0, 5)} />
        </aside>
      </div>
    </div>
  )
}
