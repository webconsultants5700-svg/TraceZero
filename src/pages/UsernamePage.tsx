/**
 * Username footprint — Phase 5.
 *
 * Product invariants this screen is built to preserve:
 *
 *  • Exactly one platform can be verified by an API: GitHub. Every other entry
 *    in the catalog ships a deep link plus a self-attestation control, and the
 *    UI labels which is which on every row.
 *
 *  • Evidence provenance is never collapsed. An API `confirmed` result
 *    (HTTP 200) and a `self_reported` result (the user clicked "I found it")
 *    are rendered with different badges, different copy and different counters.
 *    Nothing the user selects is ever described as verified.
 *
 *  • Unknown is not safe. An `unavailable` lookup and an untouched `manual`
 *    link both render as open questions, never as a green "clear" state.
 *
 *  • No fabricated results. If the GitHub call fails, the row says exactly what
 *    failed and why. The page never invents a profile, a 404, or a count.
 *
 *  • The username is not a secret, but it is still personal data: it is only
 *    sent to api.github.com (and only when GitHub is in the selected set), it
 *    is never written to console logs, and the disclosure panel states exactly
 *    what leaves the device. Nothing here claims internet-wide discovery.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleSlash,
  ExternalLink,
  GitBranch,
  Globe,
  HelpCircle,
  Info,
  Link2,
  Loader2,
  Radar,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import type { FootprintScan, PlatformCategory, PlatformResult } from '../types'
import {
  FootprintScanError,
  applyManualVerdict,
  breakdown,
  runFootprintScan,
  type ScanProgress,
} from '../lib/footprint'
import {
  PLATFORM_BY_ID,
  PLATFORM_CATEGORY_LABELS,
  PLATFORMS,
  validateUsername,
} from '../lib/platforms'
import { formatDateTime, formatRelativeTime } from '../lib/format'
import { cn } from '../lib/cn'
import { useAppState } from '../state/appState'
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Meter,
  SectionHeading,
  SegmentedControl,
  TextInput,
  type BadgeTone,
} from '../components/ui'

const INPUT_ID = 'tz-username-input'

type ScanStatus = 'idle' | 'scanning' | 'done' | 'error'
type Verdict = 'found' | 'absent' | 'reset'

/**
 * Evidence classes. Deliberately six, not five: "the API said 404" and "you
 * said it is not yours" are different claims and must never share a label.
 */
type EvidenceClass =
  | 'api-found'
  | 'self-found'
  | 'api-absent'
  | 'self-absent'
  | 'unverified'
  | 'unavailable'

interface EvidenceMeta {
  label: string
  tone: BadgeTone
  icon: typeof CheckCircle2
  blurb: string
}

const EVIDENCE: Record<EvidenceClass, EvidenceMeta> = {
  'api-found': {
    label: 'API verified',
    tone: 'high',
    icon: ShieldAlert,
    blurb: 'The platform API returned HTTP 200 for this exact handle.',
  },
  'self-found': {
    label: 'Reported by you',
    tone: 'accent',
    icon: CheckCircle2,
    blurb: 'You marked this as yours. Self-attested — nobody verified it for you.',
  },
  'api-absent': {
    label: 'Verified absent',
    tone: 'low',
    icon: ShieldCheck,
    blurb: 'The platform API returned HTTP 404 for this handle.',
  },
  'self-absent': {
    label: 'You reported absent',
    tone: 'neutral',
    icon: XCircle,
    blurb: 'You marked this as not yours. That is self-attested, not proof.',
  },
  unverified: {
    label: 'Unverified',
    tone: 'neutral',
    icon: HelpCircle,
    blurb: 'A link exists but nobody has checked it yet. Unknown, not safe.',
  },
  unavailable: {
    label: 'Unavailable',
    tone: 'moderate',
    icon: CircleSlash,
    blurb: 'An automated lookup was attempted and could not complete.',
  },
}

function classify(result: PlatformResult): EvidenceClass {
  if (result.status === 'confirmed') return 'api-found'
  if (result.status === 'self_reported') return 'self-found'
  if (result.status === 'not_found') return result.method === 'api' ? 'api-absent' : 'self-absent'
  if (result.status === 'unavailable') return 'unavailable'
  return 'unverified'
}

const CATEGORY_ORDER: readonly PlatformCategory[] = [
  'developer',
  'social',
  'professional',
  'community',
  'creative',
  'gaming',
]

type Filter = 'all' | 'found' | 'absent' | 'unverified' | 'unavailable'

const FILTERS: ReadonlyArray<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'found', label: 'Found' },
  { value: 'absent', label: 'Not found' },
  { value: 'unverified', label: 'Unverified' },
  { value: 'unavailable', label: 'Unavailable' },
]

function matchesFilter(result: PlatformResult, filter: Filter): boolean {
  if (filter === 'all') return true
  const cls = classify(result)
  if (filter === 'found') return cls === 'api-found' || cls === 'self-found'
  if (filter === 'absent') return cls === 'api-absent' || cls === 'self-absent'
  if (filter === 'unverified') return cls === 'unverified'
  return cls === 'unavailable'
}

/* ------------------------------------------------------------- subcomponents */

const VERDICT_BASE =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-2xs font-medium ' +
  'transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70'

const VERDICT_IDLE =
  'border-edge/70 bg-white/[0.03] text-txt-soft hover:border-cyan-400/40 hover:bg-white/[0.06] hover:text-txt'

const VERDICT_ACTIVE_FOUND = 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
const VERDICT_ACTIVE_ABSENT = 'border-white/25 bg-white/[0.09] text-txt'

/** Manual adjudication for one platform. API results are immutable by design. */
function VerdictControls({
  result,
  onVerdict,
}: {
  result: PlatformResult
  onVerdict: (platformId: string, verdict: Verdict) => void
}) {
  if (result.method === 'api') {
    return (
      <p className="text-2xs leading-relaxed text-txt-faint">
        Server-verified — this result cannot be overridden by hand.
      </p>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-pressed={result.status === 'self_reported'}
        onClick={() => onVerdict(result.platformId, 'found')}
        className={cn(
          VERDICT_BASE,
          result.status === 'self_reported' ? VERDICT_ACTIVE_FOUND : VERDICT_IDLE,
        )}
      >
        <Check className="h-3 w-3" aria-hidden="true" />
        I found it
      </button>
      <button
        type="button"
        aria-pressed={result.status === 'not_found'}
        onClick={() => onVerdict(result.platformId, 'absent')}
        className={cn(
          VERDICT_BASE,
          result.status === 'not_found' ? VERDICT_ACTIVE_ABSENT : VERDICT_IDLE,
        )}
      >
        <X className="h-3 w-3" aria-hidden="true" />
        Not mine
      </button>
      {result.status !== 'manual' ? (
        <button
          type="button"
          onClick={() => onVerdict(result.platformId, 'reset')}
          className={cn(VERDICT_BASE, 'border-transparent text-txt-faint hover:text-txt-soft')}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Unverify
        </button>
      ) : null}
    </div>
  )
}

function PlatformRow({
  result,
  onVerdict,
}: {
  result: PlatformResult
  onVerdict: (platformId: string, verdict: Verdict) => void
}) {
  const meta = EVIDENCE[classify(result)]
  const Icon = meta.icon
  const def = PLATFORM_BY_ID[result.platformId]
  const linkLabel = def?.linkKind === 'search' ? 'Open search' : 'Open profile'

  return (
    <li className="rounded-xl border border-edge/50 bg-raised/25 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-txt-faint" aria-hidden="true" />
          <p className="truncate text-sm font-semibold text-txt">{result.name}</p>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>
        <a
          href={result.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-2xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          {linkLabel}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>

      {result.detail ? (
        <p className="mt-1.5 text-2xs leading-relaxed text-txt-faint">{result.detail}</p>
      ) : null}

      {result.facts && Object.keys(result.facts).length > 0 ? (
        <dl className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg border border-edge/40 bg-code/40 px-2.5 py-2">
          {Object.entries(result.facts).map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="text-[0.625rem] uppercase tracking-[0.08em] text-txt-faint">{key}</dt>
              <dd className="truncate text-2xs text-txt-soft" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.625rem] uppercase tracking-[0.08em] text-txt-faint">
          Linkage weight {result.sensitivity.toFixed(2)}
        </p>
        <VerdictControls result={result} onVerdict={onVerdict} />
      </div>
    </li>
  )
}

/** The headline section: only results an API actually returned. */
function ConfirmedFindings({ scan }: { scan: FootprintScan }) {
  const confirmed = scan.results.filter((r) => classify(r) === 'api-found')
  if (confirmed.length === 0) return null

  return (
    <Card className="border-risk-high/25 p-5">
      <div className="flex items-center gap-2">
        <GitBranch className="h-4 w-4 text-risk-high" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-txt">Confirmed findings</h2>
        <Badge tone="high">{confirmed.length}</Badge>
      </div>
      <p className="mt-1.5 text-2xs leading-relaxed text-txt-faint">
        These accounts were returned by a platform API for{' '}
        <span className="font-mono">@{scan.username}</span>. They are the only results on this page
        that are independently verified.
      </p>
      <ul className="mt-3 space-y-2">
        {confirmed.map((result) => (
          <li
            key={result.platformId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-risk-high/20 bg-risk-high/[0.06] px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-risk-high" aria-hidden="true" />
              <p className="truncate text-[0.8125rem] font-medium text-txt">{result.name}</p>
              <span className="text-2xs text-txt-faint">·</span>
              <p className="truncate font-mono text-2xs text-txt-faint">@{scan.username}</p>
            </div>
            <a
              href={result.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-2xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              View
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ScanSummary({ scan, onClear }: { scan: FootprintScan; onClear: () => void }) {
  const counts = breakdown(scan.results)
  const adjudicated =
    counts.confirmed + counts.selfReported + counts.verifiedAbsent + counts.reportedAbsent
  // Exposure is only meaningful when at least one platform was actually adjudicated.
  const hasEvidence = adjudicated > 0

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-cyan-400/90">
            Scan result
          </p>
          <h2 className="mt-1 truncate font-mono text-lg font-semibold text-txt">
            @{scan.username}
          </h2>
          <p className="mt-1 text-2xs text-txt-faint">
            {formatRelativeTime(scan.finishedAt)} · {formatDateTime(scan.finishedAt)} ·{' '}
            {scan.results.length} platform{scan.results.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {scan.verified ? (
            <Badge tone="accent" icon={ShieldCheck}>
              API reachable
            </Badge>
          ) : (
            <Badge tone="moderate" icon={AlertTriangle}>
              No API answer
            </Badge>
          )}
          <Button variant="ghost" size="sm" icon={Trash2} onClick={onClear}>
            Clear
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-risk-high/25 bg-risk-high/[0.06] px-2.5 py-2">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-txt-faint">
            API confirmed
          </p>
          <p className="mt-0.5 text-xl font-semibold text-risk-high tnum">{counts.confirmed}</p>
          <p className="text-[0.625rem] text-txt-faint">HTTP 200</p>
        </div>
        <div className="rounded-lg border border-cyan-400/25 bg-cyan-400/[0.06] px-2.5 py-2">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-txt-faint">
            You reported
          </p>
          <p className="mt-0.5 text-xl font-semibold text-cyan-300 tnum">{counts.selfReported}</p>
          <p className="text-[0.625rem] text-txt-faint">not verified</p>
        </div>
        <div className="rounded-lg border border-edge/60 bg-code/40 px-2.5 py-2">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-txt-faint">
            Unverified
          </p>
          <p className="mt-0.5 text-xl font-semibold text-txt tnum">{counts.unverified}</p>
          <p className="text-[0.625rem] text-txt-faint">never checked</p>
        </div>
        <div className="rounded-lg border border-risk-moderate/25 bg-risk-moderate/[0.06] px-2.5 py-2">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-txt-faint">
            Unavailable
          </p>
          <p className="mt-0.5 text-xl font-semibold text-risk-moderate tnum">
            {counts.inconclusive}
          </p>
          <p className="text-[0.625rem] text-txt-faint">lookup failed</p>
        </div>
      </div>

      <div className="mt-4">
        {hasEvidence ? (
          <Meter
            value={scan.summary.exposureIndex}
            tone={scan.summary.exposureIndex >= 50 ? 'high' : 'accent'}
            label="Sensitivity-weighted exposure"
            readout={`${scan.summary.exposureIndex}% sensitivity-weighted exposure · includes self-reported accounts`}
          />
        ) : (
          <p className="rounded-lg border border-edge/60 bg-code/40 px-3 py-2.5 text-2xs leading-relaxed text-txt-faint">
            No platform was adjudicated — every lookup either failed or is still a manual link.
            Exposure is <span className="font-semibold text-txt-soft">unknown</span>, not zero.
          </p>
        )}
      </div>
    </Card>
  )
}

function CatalogSelector({
  selected,
  onToggle,
  onPreset,
  open,
  onOpenChange,
  disabled,
}: {
  selected: ReadonlySet<string>
  onToggle: (id: string) => void
  onPreset: (preset: 'all' | 'automated' | 'none') => void
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled: boolean
}) {
  const grouped = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        label: PLATFORM_CATEGORY_LABELS[category],
        platforms: PLATFORMS.filter((platform) => platform.category === category),
      })).filter((group) => group.platforms.length > 0),
    [],
  )

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-controls="tz-platform-catalog"
          className="flex min-w-0 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          <Globe className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          <span className="text-sm font-semibold text-txt">Platforms to check</span>
          <Badge tone="neutral">
            {selected.size}/{PLATFORMS.length}
          </Badge>
          <ChevronDown
            className={cn('h-4 w-4 shrink-0 text-txt-faint transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPreset('automated')}
            className="rounded-lg border border-edge/70 px-2 py-1 text-2xs text-txt-soft transition-colors hover:border-cyan-400/40 hover:text-txt disabled:opacity-50"
          >
            Automated only
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPreset('all')}
            className="rounded-lg border border-edge/70 px-2 py-1 text-2xs text-txt-soft transition-colors hover:border-cyan-400/40 hover:text-txt disabled:opacity-50"
          >
            All
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPreset('none')}
            className="rounded-lg border border-edge/70 px-2 py-1 text-2xs text-txt-soft transition-colors hover:border-cyan-400/40 hover:text-txt disabled:opacity-50"
          >
            None
          </button>
        </div>
      </div>

      <p className="mt-2 text-2xs leading-relaxed text-txt-faint">
        <span className="font-semibold text-txt-soft">GitHub</span> is the only platform with a
        public, browser-readable API. Everything else is a link you open yourself — selecting it
        never sends your username anywhere.
      </p>

      {open ? (
        <div id="tz-platform-catalog" className="mt-4 space-y-4">
          {grouped.map((group) => (
            <div key={group.category}>
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-txt-faint">
                {group.label}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {group.platforms.map((platform) => {
                  const isOn = selected.has(platform.id)
                  return (
                    <button
                      key={platform.id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={isOn}
                      onClick={() => onToggle(platform.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-2xs font-medium transition-colors disabled:opacity-50',
                        isOn
                          ? 'border-cyan-400/45 bg-cyan-400/10 text-cyan-200'
                          : 'border-edge/70 bg-white/[0.02] text-txt-faint hover:border-edge hover:text-txt-soft',
                      )}
                    >
                      {isOn ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <span
                          className="h-3 w-3 rounded-[3px] border border-current opacity-40"
                          aria-hidden="true"
                        />
                      )}
                      {platform.name}
                      {platform.automated ? (
                        <span className="rounded border border-cyan-400/40 px-1 text-[0.5rem] uppercase tracking-[0.08em] text-cyan-300">
                          API
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  )
}

/** Verifiable statement of exactly what leaves the device. */
function DisclosureCard({ username }: { username: string }) {
  const handle = username.trim().replace(/^@+/, '') || 'username'
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Link2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-txt">What leaves this device</h2>
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-txt-faint">
        One request, and only if GitHub is selected. The handle appears in the URL path — nothing
        else is attached.
      </p>

      <div className="mt-3 rounded-xl border border-edge/60 bg-code/40 p-3">
        <p className="text-2xs uppercase tracking-[0.12em] text-txt-faint">Transmitted to GitHub</p>
        <p className="mt-1 break-all font-mono text-[0.6875rem] leading-relaxed text-cyan-300">
          GET https://api.github.com/users/{handle}
        </p>
        <p className="mt-2 text-[0.625rem] leading-relaxed text-txt-faint">
          credentials omitted · no referrer · no cache · 10 s timeout
        </p>
      </div>

      <Divider className="my-3" />

      <p className="text-2xs leading-relaxed text-txt-faint">
        <span className="font-semibold text-txt-soft">Never sent:</span> your name, email, or any
        password data. Other platforms are only contacted if <em>you</em> click their link.
      </p>
      <p className="mt-2 text-[0.625rem] leading-relaxed text-txt-faint">
        This is a check of a curated catalogue, not an internet-wide search. An account on a site
        that is not listed will not be found.
      </p>
    </Card>
  )
}

function LegendCard() {
  const order: EvidenceClass[] = [
    'api-found',
    'self-found',
    'api-absent',
    'self-absent',
    'unverified',
    'unavailable',
  ]
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-txt-faint" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-txt">How to read a result</h2>
      </div>
      <ul className="mt-3 space-y-2.5">
        {order.map((cls) => {
          const meta = EVIDENCE[cls]
          const Icon = meta.icon
          return (
            <li key={cls} className="flex gap-2.5">
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-txt-faint" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-2xs font-semibold text-txt-soft">{meta.label}</p>
                <p className="text-[0.625rem] leading-relaxed text-txt-faint">{meta.blurb}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 rounded-lg border border-edge/50 bg-code/40 px-2.5 py-2 text-[0.625rem] leading-relaxed text-txt-faint">
        An account you mark as absent is not independently verified, and an unchecked link is never
        counted as safe.
      </p>
    </Card>
  )
}

/* ----------------------------------------------------------------------- page */

export function UsernamePage() {
  const { state, addFootprintScan, updateFootprintScan } = useAppState()
  const lastStored = state.footprintScans[0] ?? null

  const [username, setUsername] = useState(() => lastStored?.username ?? '')
  const [scan, setScan] = useState<FootprintScan | null>(() => lastStored)
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(PLATFORMS.map((platform) => platform.id)),
  )
  const [status, setStatus] = useState<ScanStatus>('idle')
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [catalogOpen, setCatalogOpen] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const isScanning = status === 'scanning'

  // A scan in flight must not survive unmount; an orphaned response would be dropped.
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const handleToggle = useCallback((id: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handlePreset = useCallback((preset: 'all' | 'automated' | 'none') => {
    if (preset === 'all') setSelected(new Set(PLATFORMS.map((p) => p.id)))
    else if (preset === 'none') setSelected(new Set())
    else setSelected(new Set(PLATFORMS.filter((p) => p.automated).map((p) => p.id)))
  }, [])

  const handleScan = useCallback(async () => {
    if (isScanning) return

    const validation = validateUsername(username)
    if (!validation.ok) {
      setError(validation.reason)
      setStatus('error')
      setScan(null)
      return
    }
    if (selected.size === 0) {
      setError('Select at least one platform to check.')
      setStatus('error')
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setStatus('scanning')
    setError(null)
    setScan(null)
    setProgress({ completed: 0, total: selected.size, current: '' })

    try {
      const next = await runFootprintScan(validation.value, {
        signal: controller.signal,
        platformIds: [...selected],
        onProgress: (update) => setProgress(update),
      })
      // Only a completed scan is persisted, and only once.
      addFootprintScan(next)
      setScan(next)
      setStatus('done')
      setFilter('all')
    } catch (caught) {
      if (controller.signal.aborted) {
        setStatus('idle')
      } else {
        setError(
          caught instanceof FootprintScanError
            ? caught.message
            : 'The scan could not be completed. Nothing was saved.',
        )
        setStatus('error')
      }
    } finally {
      abortRef.current = null
      setProgress(null)
    }
  }, [addFootprintScan, isScanning, selected, username])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const handleVerdict = useCallback(
    (platformId: string, verdict: Verdict) => {
      if (!scan) return
      // applyManualVerdict is pure; it refuses to touch API-derived results.
      const next = applyManualVerdict(scan, platformId, verdict)
      setScan(next)
      // Replace the stored row so a verdict click never duplicates history.
      updateFootprintScan(next)
    },
    [scan, updateFootprintScan],
  )

  const handleClear = useCallback(() => {
    abortRef.current?.abort()
    setScan(null)
    setUsername('')
    setError(null)
    setStatus('idle')
    setProgress(null)
    setFilter('all')
    // The dashboard keeps the stored scan as evidence; this only clears the view.
  }, [])

  const groupedResults = useMemo(() => {
    if (!scan) return []
    return CATEGORY_ORDER.map((category) => ({
      category,
      label: PLATFORM_CATEGORY_LABELS[category],
      results: scan.results.filter(
        (result) => result.category === category && matchesFilter(result, filter),
      ),
    })).filter((group) => group.results.length > 0)
  }, [scan, filter])

  const visibleCount = groupedResults.reduce((sum, group) => sum + group.results.length, 0)
  const progressPct =
    progress && progress.total > 0
      ? Math.round((Math.min(progress.completed, progress.total) / progress.total) * 100)
      : 0

  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Identity spread"
        title="Username footprint"
        description="Checks one handle across a curated catalogue. GitHub is queried live through its public API; every other platform is a link you verify yourself. Verified and self-reported results are always shown apart."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          {/* ------------------------------------------------------- scan form */}
          <Card className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor={INPUT_ID}
                className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-soft"
              >
                Username to check
              </label>
              <span className="text-2xs text-txt-faint">Not logged · memory only</span>
            </div>

            <div className="mt-2">
              <TextInput
                id={INPUT_ID}
                icon={Search}
                value={username}
                disabled={isScanning}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                placeholder="e.g. octocat"
                invalid={status === 'error' && Boolean(error)}
                onChange={(event) => {
                  setUsername(event.target.value)
                  if (error) setError(null)
                  if (status === 'error') setStatus('idle')
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !isScanning) {
                    event.preventDefault()
                    void handleScan()
                  }
                }}
                aria-describedby={`${INPUT_ID}-help`}
              />
            </div>

            <p id={`${INPUT_ID}-help`} className="mt-2 text-2xs leading-relaxed text-txt-faint">
              Leading <span className="font-mono text-txt-soft">@</span> is ignored. Only{' '}
              {selected.size} of {PLATFORMS.length} platforms are selected.
            </p>

            {error ? (
              <p
                className="mt-2 flex items-start gap-1.5 text-2xs leading-relaxed text-risk-critical"
                role="alert"
              >
                <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                onClick={() => void handleScan()}
                loading={isScanning}
                disabled={selected.size === 0 || username.trim().length === 0}
                icon={Radar}
              >
                {isScanning ? 'Scanning…' : 'Scan footprint'}
              </Button>
              {isScanning ? (
                <Button variant="secondary" onClick={handleCancel}>
                  Cancel
                </Button>
              ) : null}
              {(scan || username) && !isScanning ? (
                <Button variant="ghost" icon={Trash2} onClick={handleClear}>
                  Clear scan
                </Button>
              ) : null}
            </div>

            {isScanning ? (
              <div className="mt-4 rounded-xl border border-edge/60 bg-code/40 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-2xs text-txt-soft">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" aria-hidden="true" />
                    {progress && progress.current
                      ? `Checking ${progress.current}…`
                      : 'Starting scan…'}
                  </p>
                  <p className="text-2xs font-semibold text-txt-soft tnum">
                    {progress ? `${progress.completed}/${progress.total}` : ''}
                  </p>
                </div>
                <Meter
                  className="mt-2"
                  value={progressPct}
                  tone="accent"
                  label="Scan progress"
                  height="sm"
                />
                <p className="mt-2 text-[0.625rem] leading-relaxed text-txt-faint">
                  Only GitHub makes a network request. The remaining platforms resolve instantly as
                  manual links.
                </p>
              </div>
            ) : null}
          </Card>

          {/* -------------------------------------------------- platform catalog */}
          <CatalogSelector
            selected={selected}
            onToggle={handleToggle}
            onPreset={handlePreset}
            open={catalogOpen}
            onOpenChange={setCatalogOpen}
            disabled={isScanning}
          />

          {/* ---------------------------------------------------------- results */}
          <div aria-live="polite" className="space-y-4">
            {!scan && !isScanning ? (
              <Card>
                <EmptyState
                  icon={Radar}
                  title="No scan yet"
                  description="Enter a handle and run a scan. GitHub answers from its public API; every other platform becomes a link for you to confirm by eye."
                />
              </Card>
            ) : null}

            {scan ? (
              <>
                <ScanSummary scan={scan} onClear={handleClear} />

                <ConfirmedFindings scan={scan} />

                {scan.results.length === 0 ? (
                  <Card className="p-5">
                    <Alert tone="warning" title="The scan stopped before checking anything">
                      No platform was queried, so there is nothing to report. This is not a clean
                      result — run the scan again.
                    </Alert>
                  </Card>
                ) : (
                  <Card className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Globe className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                        <h2 className="text-sm font-semibold text-txt">All platforms</h2>
                        <Badge tone="neutral">{visibleCount}</Badge>
                      </div>
                      <div className="min-w-0 overflow-x-auto">
                        <SegmentedControl
                          options={FILTERS}
                          value={filter}
                          onChange={setFilter}
                          label="Filter results by evidence state"
                          size="sm"
                        />
                      </div>
                    </div>

                    {groupedResults.length === 0 ? (
                      <p className="mt-4 rounded-lg border border-edge/50 bg-code/40 px-3 py-4 text-center text-2xs text-txt-faint">
                        Nothing matches this filter.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-5">
                        {groupedResults.map((group) => (
                          <section key={group.category}>
                            <div className="flex items-center gap-2">
                              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-txt-faint">
                                {group.label}
                              </p>
                              <span className="h-px flex-1 bg-edge/60" aria-hidden="true" />
                              <span className="text-[0.625rem] text-txt-faint tnum">
                                {group.results.length}
                              </span>
                            </div>
                            <ul className="mt-2 space-y-2">
                              {group.results.map((result) => (
                                <PlatformRow
                                  key={result.platformId}
                                  result={result}
                                  onVerdict={handleVerdict}
                                />
                              ))}
                            </ul>
                          </section>
                        ))}
                      </div>
                    )}

                    <p className="mt-4 text-[0.625rem] leading-relaxed text-txt-faint">
                      Verdicts are saved to this session&rsquo;s dashboard evidence but are never
                      presented as API verification. Reloading clears everything.
                    </p>
                  </Card>
                )}
              </>
            ) : null}
          </div>
        </div>

        {/* ------------------------------------------------------------ sidebar */}
        <aside className="min-w-0 space-y-5">
          <DisclosureCard username={username} />
          <LegendCard />
        </aside>
      </div>
    </div>
  )
}
