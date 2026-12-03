/**
 * Primary entry points into the four tools.
 *
 * Every target is a registered route in App.tsx. Labels describe what the
 * screen actually does — nothing here promises a result before data exists.
 */
import { ArrowUpRight, ClipboardCheck, FileText, KeyRound, ShieldCheck, type LucideIcon } from 'lucide-react'
import { Link } from '../../router'
import { cn } from '../../lib/cn'

interface QuickAction {
  to: string
  icon: LucideIcon
  label: string
  detail: string
}

const ACTIONS: readonly QuickAction[] = [
  { to: '/password', icon: KeyRound, label: 'Password check', detail: 'Breach lookup + strength' },
  { to: '/username', icon: ClipboardCheck, label: 'Username scan', detail: 'Public account exposure' },
  { to: '/audit', icon: ShieldCheck, label: 'Privacy audit', detail: 'Settings and habits' },
  { to: '/reports', icon: FileText, label: 'Reports', detail: 'Export your assessment' },
]

export function QuickActions({ className }: { className?: string }) {
  return (
    <nav aria-label="Quick actions" className={cn('grid gap-3 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {ACTIONS.map(({ to, icon: Icon, label, detail }) => (
        <Link
          key={to}
          to={to}
          className={cn(
            'group flex items-center gap-3 rounded-xl border border-edge/60 bg-raised/40 px-4 py-3',
            'transition-colors duration-200 hover:border-cyan-400/35 hover:bg-raised/70',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60',
          )}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-edge/70 bg-white/[0.03]">
            <Icon className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-txt">{label}</span>
            <span className="block truncate text-2xs text-txt-faint">{detail}</span>
          </span>
          <ArrowUpRight
            className="h-4 w-4 shrink-0 text-txt-faint transition-colors duration-200 group-hover:text-cyan-300"
            aria-hidden="true"
          />
        </Link>
      ))}
    </nav>
  )
}
