/**
 * Dashboard.
 *
 * Composition only: every number comes from `useDashboard()` →
 * `calculateRisk`, and every list is derived from records actually present in
 * the in-memory store. No sample score, no seeded history.
 */
import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Lock } from 'lucide-react'
import { Link } from '../router'
import { SectionHeading } from '../components/ui'
import { ScoreHero } from '../components/dashboard/ScoreHero'
import { QuickActions } from '../components/dashboard/QuickActions'
import { CategoryGrid } from '../components/dashboard/CategoryGrid'
import { RecommendationPanel } from '../components/dashboard/RecommendationPanel'
import { FindingsPanel } from '../components/dashboard/FindingsPanel'
import { ActivityFeed } from '../components/dashboard/ActivityFeed'
import { useDashboard } from '../state/appState'

function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: reduce ? 0 : delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

export function DashboardPage() {
  const model = useDashboard()
  const { assessment } = model

  return (
    <div className="space-y-8">
      <Reveal>
        <SectionHeading
          as="h1"
          eyebrow="Overview"
          title="Privacy dashboard"
          description="One weighted score across five areas, the evidence behind it, and the fixes that move it most."
        />
      </Reveal>

      <Reveal delay={0.05}>
        <ScoreHero model={model} />
      </Reveal>

      <Reveal delay={0.08}>
        <QuickActions />
      </Reveal>

      <Reveal delay={0.1}>
        <section aria-label="Risk areas">
          <SectionHeading
            as="h2"
            title="Risk areas"
            description="Each area carries a fixed weight. An area with no evidence is excluded and the remaining weights are renormalised."
            className="mb-4"
          />
          <CategoryGrid categories={assessment.categories} />
        </section>
      </Reveal>

      <Reveal delay={0.15}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <FindingsPanel
            findings={assessment.findings}
            coverage={assessment.coverage}
            hasData={assessment.hasData}
          />
          <div className="flex flex-col gap-4">
            <RecommendationPanel
              recommendations={assessment.recommendations}
              hasData={assessment.hasData}
            />
            <ActivityFeed activity={model.activity} />
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.2}>
        <div className="flex flex-col gap-3 rounded-2xl border border-edge/50 bg-code/30 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400/80" aria-hidden="true" />
            <p className="max-w-2xl text-2xs leading-relaxed text-txt-faint">
              Computed in this tab. Password checks send only a 5-character SHA-1 prefix to the
              Pwned Passwords range API; username checks query public platform APIs directly.
              There is no TraceZero server receiving results.
            </p>
          </div>
          <Link
            to="/methodology"
            className="group inline-flex shrink-0 items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.08em] text-txt-soft transition-colors hover:text-cyan-300"
          >
            Methodology
            <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </Reveal>
    </div>
  )
}
