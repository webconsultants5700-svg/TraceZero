/**
 * Application shell.
 *
 * Desktop: persistent left rail with the full navigation.
 * Mobile:  sticky header + bottom tab bar for the five primary destinations.
 *
 * A slide-over drawer was rejected on purpose: it needs a focus trap to be
 * correct, and a five-item bottom bar is both simpler and better on phones.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AtSign,
  FileText,
  KeyRound,
  LayoutDashboard,
  Lock,
  Radar,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react'
import { isActivePath, Link, useLocation } from '../router'
import { cn } from '../lib/cn'

export interface NavItem {
  to: string
  label: string
  /** Compact label for the mobile tab bar. */
  short: string
  icon: LucideIcon
  description: string
  /** Shown in the mobile tab bar. */
  primary: boolean
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    short: 'Home',
    icon: LayoutDashboard,
    description: 'Overall exposure score and recent activity',
    primary: true,
  },
  {
    to: '/password',
    label: 'Password exposure',
    short: 'Password',
    icon: KeyRound,
    description: 'Breach check with k-anonymity',
    primary: true,
  },
  {
    to: '/username',
    label: 'Username footprint',
    short: 'Username',
    icon: AtSign,
    description: 'Where one handle is publicly findable',
    primary: true,
  },
  {
    to: '/audit',
    label: 'Privacy audit',
    short: 'Audit',
    icon: SlidersHorizontal,
    description: 'Guided assessment across five areas',
    primary: true,
  },
  {
    to: '/privacy-config',
    label: 'Privacy configuration',
    short: 'Privacy',
    icon: Lock,
    description: 'Device and platform privacy settings, self-reported',
    primary: false,
  },
  {
    to: '/reports',
    label: 'Reports',
    short: 'Reports',
    icon: FileText,
    description: 'Export findings as PDF or JSON',
    primary: true,
  },
  {
    to: '/methodology',
    label: 'Methodology',
    short: 'How',
    icon: Radar,
    description: 'How the score is calculated',
    primary: false,
  },
]

const PRIMARY_ITEMS = NAV_ITEMS.filter((item) => item.primary)

function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#tz-brand-fill)" />
      <rect x="1" y="1" width="30" height="30" rx="9" stroke="rgba(34,211,238,0.45)" />
      <circle cx="16" cy="16" r="7.25" stroke="rgba(233,239,249,0.28)" strokeWidth="1.1" />
      <circle cx="16" cy="16" r="2.15" fill="#22d3ee" />
      <path d="M16 4.75v4.1M16 23.15v4.1M4.75 16h4.1M23.15 16h4.1" stroke="rgba(34,211,238,0.75)" strokeWidth="1.1" strokeLinecap="round" />
      <defs>
        <linearGradient id="tz-brand-fill" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0b1526" />
          <stop offset="1" stopColor="#061019" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="group flex items-center gap-2.5 rounded-xl" aria-label="TraceZero home">
      <BrandMark className={compact ? 'h-8 w-8' : 'h-9 w-9'} />
      <span className="flex flex-col leading-none">
        <span className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-txt">
          Trace<span className="text-cyan-400">Zero</span>
        </span>
        {!compact ? (
          <span className="mt-1 text-[0.625rem] font-medium uppercase tracking-[0.16em] text-txt-faint">
            Privacy intelligence
          </span>
        ) : null}
      </span>
    </Link>
  )
}

function NavLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem
  active: boolean
  onNavigate?: () => void
}) {
  const reduce = useReducedMotion()
  const Icon = item.icon

  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors duration-200',
        active ? 'text-txt' : 'text-txt-soft hover:bg-white/[0.035] hover:text-txt',
      )}
    >
      {active ? (
        <motion.span
          layoutId={reduce ? undefined : 'nav-active'}
          className="absolute inset-0 -z-10 rounded-xl border border-cyan-400/20 bg-cyan-400/[0.07]"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        />
      ) : null}
      <span
        className={cn(
          'absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-cyan-400 transition-opacity duration-200',
          active ? 'opacity-100' : 'opacity-0',
        )}
        aria-hidden="true"
      />
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-cyan-300' : 'text-txt-faint group-hover:text-txt-soft')} aria-hidden="true" />
      <span className="truncate font-medium">{item.label}</span>
    </Link>
  )
}

function Sidebar() {
  const { path } = useLocation()
  const railRef = useRef<HTMLElement>(null)

  return (
    <aside
      ref={railRef}
      className="hidden border-r border-edge/60 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col"
    >
      <div className="px-5 pb-5 pt-6">
        <Brand />
      </div>

      <nav className="flex-1 space-y-0.5 px-3" aria-label="Primary">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} item={item} active={isActivePath(path, item.to)} />
        ))}
      </nav>

      <div className="space-y-3 border-t border-edge/50 px-5 py-5">
        <div className="flex items-center gap-2 text-2xs font-medium text-txt-faint">
          <Lock className="h-3 w-3 text-cyan-400/80" aria-hidden="true" />
          <span>Processed in your browser</span>
        </div>
        <p className="text-[0.625rem] leading-relaxed text-txt-faint/80">
          No account, no server storage. Findings stay in this tab.
        </p>
      </div>
    </aside>
  )
}

function MobileHeader() {
  const methodology = NAV_ITEMS.find((item) => item.to === '/methodology')!

  return (
    <header className="sticky top-0 z-30 border-b border-edge/60 bg-abyss/80 px-4 py-3 backdrop-blur-xl lg:hidden">
      <div className="flex items-center justify-between">
        <Brand compact />
        <Link
          to={methodology.to}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-edge/70 px-2.5 text-2xs font-semibold uppercase tracking-[0.08em] text-txt-soft"
        >
          <methodology.icon className="h-3.5 w-3.5" aria-hidden="true" />
          How
        </Link>
      </div>
    </header>
  )
}

function MobileTabBar() {
  const { path } = useLocation()
  const reduce = useReducedMotion()

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-edge/70 bg-abyss/90 backdrop-blur-xl lg:hidden pb-safe"
      aria-label="Primary"
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-between px-1.5">
        {PRIMARY_ITEMS.map((item) => {
          const active = isActivePath(path, item.to)
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className="relative flex flex-1 flex-col items-center gap-1 px-1 py-2.5"
            >
              <span
                className={cn(
                  'relative flex h-8 w-full max-w-[3.25rem] items-center justify-center rounded-lg transition-colors duration-200',
                  active ? 'bg-cyan-400/[0.1]' : 'bg-transparent',
                )}
              >
                {active && !reduce ? (
                  <motion.span
                    layoutId="tab-active"
                    className="absolute inset-0 rounded-lg border border-cyan-400/20"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <Icon className={cn('h-[1.125rem] w-[1.125rem]', active ? 'text-cyan-300' : 'text-txt-faint')} aria-hidden="true" />
              </span>
              <span className={cn('text-[0.625rem] font-medium tracking-wide', active ? 'text-txt' : 'text-txt-faint')}>
                {item.short}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function PageFooter() {
  return (
    <footer className="mt-16 border-t border-edge/40 px-1 pt-6 pb-2">
      <div className="flex flex-col gap-2 text-[0.6875rem] leading-relaxed text-txt-faint sm:flex-row sm:items-center sm:justify-between">
        <p>
          TraceZero runs entirely client-side. Breach data by{' '}
          <a
            href="https://haveibeenpwned.com/API/v3#PwnedPasswords"
            target="_blank"
            rel="noreferrer noopener"
            className="text-txt-soft underline decoration-edge underline-offset-2 hover:text-txt"
          >
            Have I Been Pwned
          </a>
          ; profiles via public GitHub API.
        </p>
        <p className="tnum">Model v1.0.0 · No telemetry</p>
      </div>
    </footer>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { path } = useLocation()
  const reduce = useReducedMotion()
  const mainRef = useRef<HTMLElement>(null)

  // Move focus to the page container on navigation so keyboard and screen
  // reader users land at the new content instead of the top of the nav.
  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true })
  }, [path])

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-cyan-400 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-abyss"
      >
        Skip to content
      </a>

      <Sidebar />

      <div className="flex min-h-dvh min-w-0 flex-col">
        <MobileHeader />

        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 px-4 pb-24 pt-6 focus:outline-none sm:px-6 lg:px-10 lg:pb-10 lg:pt-10"
        >
          <div className="mx-auto w-full max-w-[74rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={path}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
            <PageFooter />
          </div>
        </main>

        <MobileTabBar />
      </div>
    </div>
  )
}
