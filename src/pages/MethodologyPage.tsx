/**
 * Methodology — Phase 8.
 *
 * Composition only. Every number on this page is derived from the real engine
 * constants via `lib/methodology.ts` (CATEGORY_META weights, SUB_SIGNAL_WEIGHTS,
 * LEVEL_META bands), so the published model cannot drift from the code that
 * computes a score. This page performs no scoring and owns no data.
 */
import { Scale, Sigma, Globe, Database, ShieldAlert, BookOpen, Gauge, Info } from 'lucide-react'
import { Alert, Badge, Card, Divider, LevelBadge, SectionHeading } from '../components/ui'
import {
  METHODOLOGY_MODEL_VERSION,
  SCORING_FORMULA,
  SELF_REPORTED_NOTE,
  UNMEASURED_POLICY,
  categoryMethodologies,
  dataSources,
  limitations,
  riskBands,
  type DataSourceKind,
} from '../lib/methodology'

const SOURCE_LABEL: Record<DataSourceKind, string> = {
  'breach-corpus': 'Breach corpus',
  'profile-api': 'Public API',
  'manual-links': 'Manual links',
  'self-reported': 'Self-reported',
}

function SubSignalBar({ label, weight, source }: { label: string; weight: number; source: string }) {
  return (
    <li className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-xs text-txt-soft">{label}</span>
          <span className="text-xs font-semibold text-txt tnum">{weight}%</span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-300"
            style={{ width: `${weight}%` }}
          />
        </div>
      </div>
      <span className="hidden shrink-0 text-2xs uppercase tracking-[0.08em] text-txt-faint sm:inline">
        {source}
      </span>
    </li>
  )
}

export function MethodologyPage() {
  const categories = categoryMethodologies()
  const bands = riskBands()
  const sources = dataSources()

  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Transparency"
        title="How the score works"
        description="Every weight, threshold and data source behind the number — published so the score can be argued with rather than trusted."
        action={<Badge tone="accent">Model v{METHODOLOGY_MODEL_VERSION}</Badge>}
      />

      {/* ------------------------------------------------------------- formula */}
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-400/[0.08]">
            <Sigma className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-txt">The one formula</p>
            <p className="mt-1 font-mono text-sm text-cyan-300">{SCORING_FORMULA}</p>
            <p className="mt-3 text-sm leading-relaxed text-txt-soft">
              Each category is the weighted mean of its measured sub-signals. A category with no
              evidence is excluded from both sums, and the remaining weights renormalise so the
              score always reflects what was actually measured.
            </p>
          </div>
        </div>
      </Card>

      {/* --------------------------------------------------------- weights */}
      <section aria-labelledby="weights-heading">
        <SectionHeading
          as="h2"
          eyebrow="Weights"
          title="Category weights"
          description="Five areas, weighted by how directly they expose an account to compromise. Weights sum to 100 and are read straight from the engine."
        />
        <div className="mt-4 space-y-4">
          {categories.map((category) => (
            <Card key={category.id} className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-txt">{category.label}</h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-txt-soft">{category.description}</p>
                </div>
                <span className="shrink-0 text-2xl font-semibold tracking-[-0.02em] text-cyan-300 tnum">
                  {category.weight}
                  <span className="text-sm font-medium text-txt-faint">/100</span>
                </span>
              </div>
              <Divider className="my-4" />
              <ul className="space-y-3">
                {category.subSignals.map((signal) => (
                  <SubSignalBar
                    key={signal.id}
                    label={signal.label}
                    weight={signal.weight}
                    source={signal.source}
                  />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------- bands */}
      <section aria-labelledby="bands-heading">
        <SectionHeading
          as="h2"
          eyebrow="Thresholds"
          title="Risk bands"
          description="The 0–100 risk score maps to four bands. The boundaries are 25, 50 and 75 — unchanged since the model shipped."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {bands.map((band) => (
            <Card key={band.level} className="p-4" >
              <div className="flex items-center justify-between">
                <LevelBadge level={band.level} />
                <span className="text-xs font-semibold text-txt-faint tnum">{band.range}</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Gauge className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                <span className="text-xs text-txt-soft">Score {band.min}–{band.max}</span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-txt-faint">{band.blurb}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ unmeasured policy */}
      <section aria-labelledby="unmeasured-heading">
        <SectionHeading
          as="h2"
          eyebrow="Honesty rule"
          title="Unmeasured is not zero"
          description="The single invariant that prevents a false sense of safety."
        />
        <Alert tone="info" title="Never scored as safe" className="mt-4">
          {UNMEASURED_POLICY}
        </Alert>
      </section>

      {/* ------------------------------------------------------ sources */}
      <section aria-labelledby="sources-heading">
        <SectionHeading
          as="h2"
          eyebrow="Data sources"
          title="Where evidence comes from"
          description="What each source is for, exactly what leaves the browser, and its known limits."
        />
        <div className="mt-4 space-y-4">
          {sources.map((source) => (
            <Card key={source.kind} className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                {source.kind === 'breach-corpus' ? (
                  <Database className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                ) : source.kind === 'profile-api' || source.kind === 'manual-links' ? (
                  <Globe className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                ) : (
                  <BookOpen className="h-4 w-4 text-txt-faint" aria-hidden="true" />
                )}
                <h3 className="text-sm font-semibold text-txt">{source.name}</h3>
                <Badge tone="neutral">{SOURCE_LABEL[source.kind]}</Badge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-txt-soft">{source.purpose}</p>
              <div className="mt-3 rounded-lg border border-edge/60 bg-code/40 p-3">
                <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-cyan-300/90">
                  What leaves the browser
                </p>
                <p className="mt-1 text-xs leading-relaxed text-txt-soft">{source.transmitted}</p>
              </div>
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-txt-faint">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-txt-faint" aria-hidden="true" />
                {source.limitation}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------- limitations */}
      <section aria-labelledby="limits-heading">
        <SectionHeading
          as="h2"
          eyebrow="Limits"
          title="Known limitations"
          description="What this model cannot tell you."
        />
        <Card className="mt-4 p-5">
          <ul className="space-y-3">
            {limitations().map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm leading-relaxed text-txt-soft">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-txt-faint" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <Alert tone="warning" title="Self-reported and unverified">
        {SELF_REPORTED_NOTE}
      </Alert>
    </div>
  )
}
