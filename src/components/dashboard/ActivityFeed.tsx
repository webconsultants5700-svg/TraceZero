/**
 * Recent evidence.
 *
 * Built only from records that actually exist in state. There is no seeded or
 * illustrative history: on a fresh session this is genuinely empty.
 */
import { ClipboardCheck, History, KeyRound, type LucideIcon } from 'lucide-react'
import { Card, EmptyState } from '../ui'
import { Link } from '../../router'
import { formatRelativeTime } from '../../lib/format'
import type { ActivityKind, DashboardActivity } from '../../lib/dashboard'

const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  password: KeyRound,
  footprint: ClipboardCheck,
  audit: History,
}

export function ActivityFeed({ activity }: { activity: DashboardActivity[] }) {
  return (
    <Card className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-edge/50 px-5 py-4">
        <h2 className="text-sm font-semibold text-txt">Recent activity</h2>
        {activity.length > 0 ? (
          <span className="text-2xs font-semibold text-txt-faint tnum">{activity.length}</span>
        ) : null}
      </div>

      {activity.length === 0 ? (
        <EmptyState
          icon={History}
          title="No checks recorded"
          description="This session is blank. Results appear here after you run a check — nothing is pre-filled."
          className="flex-1 py-10"
        />
      ) : (
        <ul className="divide-y divide-edge/40">
          {activity.map((item) => {
            const Icon = KIND_ICON[item.kind]
            return (
              <li key={item.id}>
                <Link
                  to={item.href}
                  className="flex items-start gap-3 px-5 py-3.5 transition-colors duration-200 hover:bg-white/[0.025]"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-edge/70 bg-white/[0.03]">
                    <Icon className="h-3.5 w-3.5 text-txt-soft" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-txt">{item.title}</span>
                    <span className="mt-0.5 block text-2xs leading-relaxed text-txt-faint">
                      {item.detail}
                    </span>
                  </span>
                  <time
                    dateTime={item.at}
                    className="shrink-0 pt-0.5 text-2xs text-txt-faint"
                  >
                    {formatRelativeTime(item.at)}
                  </time>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
