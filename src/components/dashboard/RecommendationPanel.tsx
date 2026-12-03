/**
 * Prioritised actions.
 *
 * `impact` is calculated by the engine (the score delta if that signal were
 * fixed), not estimated by hand — so it is safe to show the number.
 */
import { ArrowRight, Sparkles } from 'lucide-react'
import { Badge, Card, EmptyState } from '../ui'
import { Link } from '../../router'
import { cn } from '../../lib/cn'
import type { Recommendation } from '../../types'

const PRIORITY_TONE: Record<Recommendation['priority'], 'critical' | 'moderate' | 'neutral'> = {
  now: 'critical',
  soon: 'moderate',
  later: 'neutral',
}

const PRIORITY_LABEL: Record<Recommendation['priority'], string> = {
  now: 'Do now',
  soon: 'Soon',
  later: 'Later',
}

export function RecommendationPanel({
  recommendations,
  hasData,
}: {
  recommendations: Recommendation[]
  hasData: boolean
}) {
  return (
    <Card className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-edge/50 px-5 py-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-txt">Next best actions</h2>
        </div>
        {recommendations.length > 0 ? (
          <span className="text-2xs font-semibold text-txt-faint tnum">
            {recommendations.length}
          </span>
        ) : null}
      </div>

      {recommendations.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title={hasData ? 'No outstanding actions' : 'Actions need evidence first'}
          description={
            hasData
              ? 'Nothing in the measured areas needs changing right now. Unmeasured areas are not covered by this statement.'
              : 'Run a password check, a username scan, or the privacy audit and the highest-impact fixes will appear here.'
          }
          className="flex-1 py-10"
        />
      ) : (
        <ol className="divide-y divide-edge/40">
          {recommendations.slice(0, 3).map((recommendation) => (
            <li key={recommendation.id} className="px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <Badge tone={PRIORITY_TONE[recommendation.priority]}>
                  {PRIORITY_LABEL[recommendation.priority]}
                </Badge>
                {recommendation.impact > 0 ? (
                  <span
                    className="text-2xs font-semibold text-risk-low tnum"
                    title="Score points recovered if this single signal were fixed, recalculated through the full model."
                  >
                    −{recommendation.impact} pts
                  </span>
                ) : null}
              </div>
              <p className="mt-2.5 text-sm font-medium leading-snug text-txt">
                {recommendation.title}
              </p>
              <p className="mt-1 text-2xs leading-relaxed text-txt-faint">
                {recommendation.action}
              </p>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-auto border-t border-edge/50 px-5 py-3">
        <Link
          to="/methodology"
          className={cn(
            'group inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.08em]',
            'text-txt-faint transition-colors hover:text-txt-soft',
          )}
        >
          How impact is calculated
          <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  )
}
