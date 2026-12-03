/**
 * Presentation metadata for risk levels.
 *
 * Class strings are literal so Tailwind's JIT can see them; never build these
 * from template strings or the classes vanish from the build.
 */
import type { RiskLevel } from '../types'

export interface LevelMeta {
  label: string
  /** One-line meaning of the band, used in tooltips and report copy. */
  blurb: string
  /** Foreground text colour. */
  text: string
  /** Filled chip background + hairline. */
  chip: string
  /** Accent border for cards keyed to this level. */
  border: string
  /** Raw hex, for charts and SVG strokes that cannot use classes. */
  hex: string
  /** Glow used sparingly behind the score ring. */
  glow: string
}

export const LEVEL_META: Record<RiskLevel, LevelMeta> = {
  low: {
    label: 'Low',
    blurb: 'Little measurable exposure. Maintain current habits.',
    text: 'text-risk-low',
    chip: 'bg-risk-low/10 text-risk-low border-risk-low/25',
    border: 'border-risk-low/30',
    hex: '#34d399',
    glow: 'shadow-[0_0_60px_-12px_rgba(52,211,153,0.45)]',
  },
  moderate: {
    label: 'Moderate',
    blurb: 'Some exposure worth closing before it compounds.',
    text: 'text-risk-moderate',
    chip: 'bg-risk-moderate/10 text-risk-moderate border-risk-moderate/25',
    border: 'border-risk-moderate/30',
    hex: '#fbbf24',
    glow: 'shadow-[0_0_60px_-12px_rgba(251,191,36,0.45)]',
  },
  high: {
    label: 'High',
    blurb: 'Meaningful exposure. Several fixes are time-sensitive.',
    text: 'text-risk-high',
    chip: 'bg-risk-high/10 text-risk-high border-risk-high/25',
    border: 'border-risk-high/30',
    hex: '#fb923c',
    glow: 'shadow-[0_0_60px_-12px_rgba(251,146,60,0.45)]',
  },
  critical: {
    label: 'Critical',
    blurb: 'Active, exploitable exposure. Act on the top finding today.',
    text: 'text-risk-critical',
    chip: 'bg-risk-critical/10 text-risk-critical border-risk-critical/25',
    border: 'border-risk-critical/30',
    hex: '#fb7185',
    glow: 'shadow-[0_0_60px_-12px_rgba(251,113,133,0.5)]',
  },
}

/** Ordering helper: low → critical. */
export const LEVEL_ORDER: readonly RiskLevel[] = ['low', 'moderate', 'high', 'critical']

/** 0..100 risk → band thresholds. Mirrors `levelForScore` in lib/riskEngine.ts. */
export function levelFromScore(score: number): RiskLevel {
  if (score >= 75) return 'critical'
  if (score >= 50) return 'high'
  if (score >= 25) return 'moderate'
  return 'low'
}
