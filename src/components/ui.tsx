/**
 * TraceZero UI primitives.
 *
 * Rules this file follows:
 *  - Every colour combination is a literal Tailwind class so the JIT emits it.
 *  - Anything showing a number accepts "no data" as a first-class state; the
 *    product must never render 0/100 when nothing has been measured.
 *  - Interactive primitives own their focus, disabled and aria semantics, so
 *    feature screens cannot accidentally ship an inaccessible control.
 */
import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '../lib/cn'
import { LEVEL_META } from '../lib/levels'
import type { RiskLevel } from '../types'

/* ------------------------------------------------------------------ surfaces */

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('glass rounded-2xl', className)} {...rest}>
      {children}
    </div>
  )
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('rule', className)} role="presentation" />
}

interface SectionHeadingProps {
  eyebrow?: string
  title: string
  description?: string
  action?: ReactNode
  className?: string
  /** h1 for the single page title, h2 for in-page sections. */
  as?: 'h1' | 'h2'
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
  as = 'h2',
}: SectionHeadingProps) {
  const Title = as
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 text-2xs font-semibold uppercase tracking-[0.16em] text-cyan-400/90">
            {eyebrow}
          </p>
        ) : null}
        <Title className="text-balance text-xl font-semibold tracking-[-0.01em] text-txt sm:text-2xl">
          {title}
        </Title>
        {description ? (
          <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-txt-soft">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0 sm:pt-1">{action}</div> : null}
    </div>
  )
}

/* ------------------------------------------------------------------- buttons */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BUTTON_BASE =
  'relative inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium ' +
  'transition-all duration-200 ease-premium disabled:pointer-events-none disabled:opacity-50 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-abyss'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-b from-cyan-400 to-cyan-500 text-abyss shadow-[0_10px_30px_-12px_rgba(34,211,238,0.65)] ' +
    'hover:from-cyan-300 hover:to-cyan-400 hover:shadow-[0_14px_36px_-12px_rgba(34,211,238,0.8)] active:translate-y-px',
  secondary:
    'border border-edge/80 bg-raised/80 text-txt backdrop-blur hover:border-cyan-400/40 ' +
    'hover:bg-raised hover:text-white active:translate-y-px',
  ghost: 'text-txt-soft hover:bg-white/[0.04] hover:text-txt active:translate-y-px',
  danger:
    'border border-risk-critical/40 bg-risk-critical/10 text-risk-critical hover:bg-risk-critical/15 ' +
    'hover:border-risk-critical/60 active:translate-y-px',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[0.8125rem]',
  md: 'h-11 px-[1.125rem] text-sm',
  lg: 'h-12 px-6 text-[0.9375rem]',
}

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: LucideIcon
  iconRight?: LucideIcon
  fullWidth?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  iconRight: IconRight,
  fullWidth = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      // Block re-submission while in flight rather than relying on the caller.
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, cn(fullWidth && 'w-full', className))}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-4 w-4" aria-hidden="true" />
      ) : null}
      <span className="truncate">{children}</span>
      {IconRight && !loading ? <IconRight className="h-4 w-4" aria-hidden="true" /> : null}
    </button>
  )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon
  /** Required: icon-only controls need an accessible name. */
  label: string
  variant?: ButtonVariant
  size?: ButtonSize
}

export function IconButton({
  icon: Icon,
  label,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const box = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10'
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={buttonClass(variant, size, cn('!px-0', box, className))}
      {...rest}
    >
      <Icon className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />
    </button>
  )
}

/* --------------------------------------------------------------- indicators */

export type BadgeTone = 'neutral' | 'accent' | 'low' | 'moderate' | 'high' | 'critical'

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'border-edge bg-white/[0.03] text-txt-soft',
  accent: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300',
  low: 'border-risk-low/25 bg-risk-low/10 text-risk-low',
  moderate: 'border-risk-moderate/25 bg-risk-moderate/10 text-risk-moderate',
  high: 'border-risk-high/25 bg-risk-high/10 text-risk-high',
  critical: 'border-risk-critical/25 bg-risk-critical/10 text-risk-critical',
}

export function Badge({
  tone = 'neutral',
  icon: Icon,
  children,
  className,
}: {
  tone?: BadgeTone
  icon?: LucideIcon
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.09em]',
        BADGE_TONES[tone],
        className,
      )}
    >
      {Icon ? <Icon className="h-3 w-3" aria-hidden="true" /> : null}
      {children}
    </span>
  )
}

export function LevelBadge({ level, className }: { level: RiskLevel; className?: string }) {
  const meta = LEVEL_META[level]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.09em]',
        meta.chip,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.text)} style={{ backgroundColor: meta.hex }} />
      {meta.label} risk
    </span>
  )
}

export type MeterTone = 'accent' | 'low' | 'moderate' | 'high' | 'critical' | 'neutral'

const METER_FILL: Record<MeterTone, string> = {
  accent: 'bg-gradient-to-r from-cyan-500 to-cyan-300',
  low: 'bg-risk-low',
  moderate: 'bg-risk-moderate',
  high: 'bg-risk-high',
  critical: 'bg-risk-critical',
  neutral: 'bg-txt-faint',
}

interface MeterProps {
  /** 0..100. */
  value: number
  tone?: MeterTone
  label: string
  /** Optional right-aligned readout, e.g. "38%". */
  readout?: string
  className?: string
  height?: 'sm' | 'md'
}

export function Meter({ value, tone = 'accent', label, readout, className, height = 'md' }: MeterProps) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className={className}>
      <div className={cn('relative w-full overflow-hidden rounded-full bg-white/[0.06]', height === 'sm' ? 'h-1' : 'h-1.5')}>
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(clamped)}
          className={cn('h-full rounded-full transition-[width] duration-700 ease-premium', METER_FILL[tone])}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {readout ? (
        <p className="mt-1.5 text-right text-2xs font-medium uppercase tracking-[0.08em] text-txt-faint tnum">
          {readout}
        </p>
      ) : null}
    </div>
  )
}

interface ScoreRingProps {
  /** 0..100 risk. Ignored when `hasData` is false. */
  score: number
  level: RiskLevel
  hasData: boolean
  size?: number
  /** Caption under the number. */
  caption?: string
  className?: string
}

export function ScoreRing({ score, level, hasData, size = 208, caption = 'overall risk', className }: ScoreRingProps) {
  const gradientId = useId().replace(/:/g, '')
  const reduceMotion = useReducedMotion()
  const meta = LEVEL_META[level]
  const stroke = 9
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, score))
  const offset = hasData ? circumference * (1 - clamped / 100) : circumference

  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={`ring-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={meta.hex} stopOpacity="0.55" />
            <stop offset="100%" stopColor={meta.hex} stopOpacity="1" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth={stroke} />
        <motion.circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={`url(#ring-${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={reduceMotion ? false : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }
          }
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="flex items-baseline gap-1">
          <span
            className={cn('font-semibold tracking-[-0.03em] tnum', hasData ? meta.text : 'text-txt-faint')}
            style={{ fontSize: size * 0.26, lineHeight: 1 }}
          >
            {hasData ? Math.round(clamped) : '—'}
          </span>
          {hasData ? <span className="text-xs font-medium text-txt-faint">/100</span> : null}
        </div>
        <p className="mt-1.5 max-w-[70%] text-2xs font-medium uppercase tracking-[0.14em] text-txt-faint">
          {hasData ? caption : 'not assessed'}
        </p>
        {hasData ? <div className="mt-2.5"><LevelBadge level={level} /></div> : null}
      </div>
    </div>
  )
}

interface CoverageBarProps {
  /** Share of total model weight backed by evidence (0..1). */
  coverage: number
  assessed: number
  total: number
  className?: string
}

export function CoverageBar({ coverage, assessed, total, className }: CoverageBarProps) {
  const pct = Math.round(Math.max(0, Math.min(1, coverage)) * 100)
  const complete = assessed >= total

  return (
    <div className={cn('rounded-xl border border-edge/60 bg-code/40 p-3.5', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
          Evidence coverage
        </p>
        <p className="text-2xs font-semibold text-txt-soft tnum">{pct}%</p>
      </div>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {Array.from({ length: total }).map((_, index) => (
          <div
            key={index}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors duration-500',
              index < assessed ? 'bg-cyan-400' : 'bg-white/[0.08]',
            )}
          />
        ))}
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-txt-faint">
        {complete
          ? `All ${total} risk areas measured.`
          : `${assessed} of ${total} areas measured. Unmeasured areas are excluded from the score, never counted as safe.`}
      </p>
    </div>
  )
}

interface StatTileProps {
  label: string
  value: ReactNode
  hint?: string
  icon?: LucideIcon
  tone?: 'default' | 'accent' | RiskLevel
  className?: string
}

const STAT_TONES: Record<'default' | 'accent' | RiskLevel, string> = {
  default: 'text-txt',
  accent: 'text-cyan-300',
  low: 'text-risk-low',
  moderate: 'text-risk-moderate',
  high: 'text-risk-high',
  critical: 'text-risk-critical',
}

export function StatTile({ label, value, hint, icon: Icon, tone = 'default', className }: StatTileProps) {
  return (
    <div className={cn('rounded-xl border border-edge/60 bg-code/40 p-4', className)}>
      <div className="flex items-center gap-2">
        {Icon ? <Icon className="h-3.5 w-3.5 text-txt-faint" aria-hidden="true" /> : null}
        <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">{label}</p>
      </div>
      <p className={cn('mt-2 text-2xl font-semibold tracking-[-0.02em] tnum', STAT_TONES[tone])}>{value}</p>
      {hint ? <p className="mt-1 text-2xs leading-relaxed text-txt-faint">{hint}</p> : null}
    </div>
  )
}

/* ------------------------------------------------------------------ feedback */

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const ALERT_TONES: Record<AlertTone, { wrap: string; icon: string; Icon: LucideIcon }> = {
  info: { wrap: 'border-cyan-400/25 bg-cyan-400/[0.06]', icon: 'text-cyan-300', Icon: Info },
  success: { wrap: 'border-risk-low/25 bg-risk-low/[0.06]', icon: 'text-risk-low', Icon: CheckCircle2 },
  warning: { wrap: 'border-risk-moderate/25 bg-risk-moderate/[0.06]', icon: 'text-risk-moderate', Icon: AlertTriangle },
  danger: { wrap: 'border-risk-critical/25 bg-risk-critical/[0.06]', icon: 'text-risk-critical', Icon: ShieldAlert },
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: AlertTone
  title?: string
  children?: ReactNode
  className?: string
}) {
  const config = ALERT_TONES[tone]
  const Icon = config.Icon
  return (
    <div className={cn('flex gap-3 rounded-xl border p-3.5', config.wrap, className)}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', config.icon)} aria-hidden="true" />
      <div className="min-w-0 text-sm leading-relaxed text-txt-soft">
        {title ? <p className="mb-1 font-semibold text-txt">{title}</p> : null}
        {children}
      </div>
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-edge/70 bg-white/[0.03]">
        <Icon className="h-5 w-5 text-txt-faint" aria-hidden="true" />
      </div>
      <p className="text-sm font-semibold text-txt">{title}</p>
      <p className="mt-1.5 max-w-sm text-pretty text-sm leading-relaxed text-txt-faint">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-white/[0.06]', className)}
      role="presentation"
      aria-hidden="true"
    />
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-txt-faint" role="status">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      {label}
    </span>
  )
}

/* -------------------------------------------------------------------- inputs */

interface FieldProps {
  label: string
  htmlFor: string
  hint?: string
  error?: string | null
  children: ReactNode
  className?: string
}

export function Field({ label, htmlFor, hint, error, children, className }: FieldProps) {
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-soft">
          {label}
        </label>
        {hint && !error ? <span className="text-2xs text-txt-faint">{hint}</span> : null}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-2xs leading-relaxed text-risk-critical" role="alert">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  )
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  /** Leading icon rendered inside the field. */
  icon?: LucideIcon
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { className, invalid = false, icon: Icon, ...rest },
  ref,
) {
  return (
    <div className="relative">
      {Icon ? (
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-txt-faint" aria-hidden="true" />
      ) : null}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          'h-11 w-full rounded-xl border bg-code/60 text-sm text-txt placeholder:text-txt-faint',
          'transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/40',
          Icon ? 'pl-[2.375rem]' : 'pl-3.5',
          'pr-3.5',
          invalid ? 'border-risk-critical/50 focus:border-risk-critical/70' : 'border-edge/80 focus:border-cyan-400/60',
          className,
        )}
        {...rest}
      />
    </div>
  )
})

interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  label: string
  size?: 'sm' | 'md'
  className?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  className,
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('inline-flex items-center gap-1 rounded-xl border border-edge/70 bg-code/50 p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors duration-200',
              size === 'sm' ? 'h-8 px-2.5 text-2xs' : 'h-9 px-3 text-xs',
              selected ? 'bg-white/[0.09] text-txt shadow-sm' : 'text-txt-faint hover:text-txt-soft',
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
  className?: string
}

export function Toggle({ checked, onChange, label, description, disabled = false, className }: ToggleProps) {
  const id = useId()
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-txt">
          {label}
        </label>
        {description ? <p className="mt-1 text-2xs leading-relaxed text-txt-faint">{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-50',
          checked ? 'border-cyan-400/50 bg-cyan-400/30' : 'border-edge bg-white/[0.06]',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-[1.125rem] w-[1.125rem] rounded-full transition-all duration-200 ease-premium',
            checked ? 'left-[1.4rem] bg-cyan-300' : 'left-0.5 bg-txt-faint',
          )}
        />
      </button>
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-edge/80 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[0.6875rem] font-medium text-txt-soft">
      {children}
    </kbd>
  )
}
