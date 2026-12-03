/**
 * Top-of-dashboard score panel.
 *
 * Empty state is not a variant of a score: when there is no evidence the ring
 * renders `—`, and the copy says plainly that nothing has been measured rather
 * than showing a friendly 0/100.
 */
import { Card, CoverageBar, ScoreRing, StatTile } from '../ui'
import { LEVEL_META } from '../../lib/levels'
import { formatRelativeTime } from '../../lib/format'
import type { DashboardModel } from '../../lib/dashboard'
import { AlertTriangle, Layers, ShieldCheck } from 'lucide-react'

export function ScoreHero({ model }: { model: DashboardModel }) {
  const { assessment, assessedCount, totalCategories, lastUpdated } = model
  const meta = LEVEL_META[assessment.level]

  return (
    <Card className="overflow-hidden">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-12">
        <div className="relative flex justify-center">
          <div
            className="pointer-events-none absolute inset-0 -z-0 mx-auto h-40 w-40 self-center rounded-full blur-3xl"
            style={{ backgroundColor: assessment.hasData ? `${meta.hex}22` : 'transparent' }}
            aria-hidden="true"
          />
          <ScoreRing
            score={assessment.score}
            level={assessment.level}
            hasData={assessment.hasData}
            caption="overall risk"
          />
        </div>

        <div className="min-w-0">
          {assessment.hasData ? (
            <>
              <p className="text-2xs font-semibold uppercase tracking-[0.16em] text-cyan-400/90">
                {lastUpdated ? `Latest evidence ${formatRelativeTime(lastUpdated)}` : 'Assessment complete'}
              </p>
              <h2 className="mt-2 text-balance text-2xl font-semibold tracking-[-0.02em] text-txt sm:text-3xl">
                {meta.label} exposure, {assessment.protection}/100 protected
              </h2>
              <p className="mt-2 max-w-xl text-pretty text-sm leading-relaxed text-txt-soft">
                {meta.blurb} {assessedCount} of {totalCategories} risk areas currently carry evidence.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <StatTile
                  label="Protection"
                  value={`${Math.round(assessment.protection)}%`}
                  hint="Inverse of the risk score"
                  icon={ShieldCheck}
                  tone={assessment.level}
                />
                <StatTile
                  label="Evidence"
                  value={`${assessedCount}/${totalCategories}`}
                  hint="Risk areas measured"
                  icon={Layers}
                />
                <StatTile
                  label="Findings"
                  value={assessment.findings.length}
                  hint={assessment.findings.length === 1 ? 'Issue with remediation' : 'Issues with remediation'}
                  icon={AlertTriangle}
                  tone={assessment.findings.length > 0 ? 'moderate' : 'default'}
                />
              </div>

              <CoverageBar
                coverage={assessment.coverage}
                assessed={assessedCount}
                total={totalCategories}
                className="mt-4"
              />
            </>
          ) : (
            <>
              <p className="text-2xs font-semibold uppercase tracking-[0.16em] text-txt-faint">
                No assessment yet
              </p>
              <h2 className="mt-2 text-balance text-2xl font-semibold tracking-[-0.02em] text-txt sm:text-3xl">
                Nothing has been measured
              </h2>
              <p className="mt-2 max-w-xl text-pretty text-sm leading-relaxed text-txt-soft">
                There is no evidence to score yet. That is not a clean result — an unmeasured
                area is excluded from the model, never counted as safe.
              </p>

            </>
          )}
        </div>
      </div>
    </Card>
  )
}
