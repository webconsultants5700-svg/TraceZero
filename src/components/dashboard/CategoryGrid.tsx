/**
 * Five risk areas.
 *
 * The critical UI rule: an unassessed category never renders as "0 risk". It
 * shows its configured weight, states that it was excluded, and links to the
 * screen that can actually measure it.
 */
import { ArrowRight, CircleDashed } from 'lucide-react'
import { Badge, Card, LevelBadge, Meter } from '../ui'
import { LEVEL_META, levelFromScore } from '../../lib/levels'
import { CATEGORY_ACTIONS } from '../../lib/dashboard'
import { cn } from '../../lib/cn'
import { Link } from '../../router'
import type { CategoryScore } from '../../types'

function CategoryCard({ category }: { category: CategoryScore }) {
  const action = CATEGORY_ACTIONS[category.id]
  const level = levelFromScore(category.risk)
  const meta = LEVEL_META[level]

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-txt">{category.label}</h3>
          <p className="mt-1 text-2xs text-txt-faint tnum">
            {category.assessed
              ? `${category.appliedWeight}% of the score`
              : `${category.weight}% weight · excluded`}
          </p>
        </div>
        {category.assessed ? (
          <LevelBadge level={level} />
        ) : (
          <Badge tone="neutral" icon={CircleDashed}>
            Not assessed
          </Badge>
        )}
      </div>

      {category.assessed ? (
        <>
          <div className="mt-4 flex items-baseline gap-1">
            <span className={cn('text-3xl font-semibold tracking-[-0.02em] tnum', meta.text)}>
              {Math.round(category.risk)}
            </span>
            <span className="text-xs font-medium text-txt-faint">/100 risk</span>
          </div>
          <Meter
            value={category.risk}
            tone={level}
            label={`${category.label} risk`}
            className="mt-3"
          />
        </>
      ) : (
        <p className="mt-4 text-sm leading-relaxed text-txt-faint">
          No evidence in this area. It is excluded from the score rather than assumed safe.
        </p>
      )}

      <ul className="mt-4 space-y-1.5">
        {category.evidence.slice(0, category.assessed ? 2 : 1).map((line, index) => (
          <li key={`${category.id}-${index}`} className="flex gap-2 text-2xs leading-relaxed text-txt-faint">
            <span className="mt-[0.4rem] h-1 w-1 shrink-0 rounded-full bg-txt-faint/50" aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      <Link
        to={action.to}
        className="group mt-auto flex items-center gap-1.5 pt-4 text-2xs font-semibold uppercase tracking-[0.08em] text-cyan-300/80 transition-colors hover:text-cyan-300"
      >
        {action.label}
        <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
    </Card>
  )
}

export function CategoryGrid({ categories }: { categories: CategoryScore[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {categories.map((category) => (
        <CategoryCard key={category.id} category={category} />
      ))}
    </div>
  )
}
