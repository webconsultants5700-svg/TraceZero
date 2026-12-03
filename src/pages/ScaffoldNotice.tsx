/**
 * Explicit build-step marker.
 *
 * Deliberately not an "empty state": it must be impossible to mistake this for
 * finished functionality or for a real result. Replaced as each screen lands.
 */
import { Card } from '../components/ui'
import { Wrench } from 'lucide-react'

export function ScaffoldNotice({ items }: { items: readonly string[] }) {
  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-risk-moderate/25 bg-risk-moderate/[0.08]">
          <Wrench className="h-4 w-4 text-risk-moderate" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-txt">Screen not built yet</p>
          <p className="mt-1 text-sm leading-relaxed text-txt-soft">
            This route is wired and rendering inside the real shell. The feature
            itself is implemented in the next build step — nothing here is sample
            data or a simulated result.
          </p>
          <ul className="mt-4 space-y-1.5">
            {items.map((item) => (
              <li key={item} className="flex gap-2 text-2xs leading-relaxed text-txt-faint">
                <span className="mt-[0.4rem] h-1 w-1 shrink-0 rounded-full bg-cyan-400/70" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  )
}
