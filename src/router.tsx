/**
 * TraceZero router.
 *
 * The project intentionally ships no routing dependency: five screens and one
 * methodology page do not justify the bundle cost or the transitive surface.
 * This is a History-API router with the three behaviours the app actually needs:
 *
 *   1. `navigate` / `Link` push or replace without a full reload.
 *   2. Back/forward buttons work (popstate).
 *   3. Scroll resets per navigation, except for in-page `#hash` targets.
 *
 * Deployment note: History-API routes require an SPA fallback
 * (`public/_redirects` ships `/* /index.html 200` for Cloudflare Pages).
 * Without it, a hard refresh on /audit would 404 at the edge.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

interface RouterValue {
  /** Normalised pathname, always at least "/" and never with a trailing slash. */
  path: string
  /** Location hash including the leading "#", or '' when absent. */
  hash: string
  navigate: (to: string, options?: { replace?: boolean }) => void
}

const RouterContext = createContext<RouterValue | null>(null)

/** Strip trailing slashes, collapse duplicate slashes, keep a leading one. */
export function normalisePath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/')
  if (collapsed.length > 1 && collapsed.endsWith('/')) return collapsed.slice(0, -1)
  return collapsed === '' ? '/' : collapsed
}

function readLocation(): { path: string; hash: string } {
  if (typeof window === 'undefined') return { path: '/', hash: '' }
  return { path: normalisePath(window.location.pathname), hash: window.location.hash }
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [{ path, hash }, setLocation] = useState(readLocation)

  useEffect(() => {
    const onPop = () => setLocation(readLocation())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback<RouterValue['navigate']>((to, options) => {
    if (typeof window === 'undefined') return

    // Split "path?query#hash" so each part can be handled correctly.
    const url = new URL(to, window.location.origin)
    const nextPath = normalisePath(url.pathname)
    const samePath = nextPath === normalisePath(window.location.pathname)
    const sameQuery = url.search === window.location.search

    if (samePath && sameQuery) {
      // Same document: only the hash can change. Avoid polluting history.
      if (url.hash && url.hash !== window.location.hash) {
        window.location.hash = url.hash
      }
      return
    }

    const target = `${nextPath}${url.search}${url.hash}`
    if (options?.replace) {
      window.history.replaceState({ tz: true }, '', target)
    } else {
      window.history.pushState({ tz: true }, '', target)
    }
    setLocation(readLocation())

    // Reset scroll on real navigation; let the browser own hash anchors.
    if (!url.hash) window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [])

  // Safety net: any same-origin <a href="/..."> that isn't intercepted by
  // <Link> still gets client-side treatment instead of a reload.
  useEffect(() => {
    const onClick = (event: MouseEvent | globalThis.MouseEvent) => {
      if (event.defaultPrevented) return
      if (event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

      const target = event.target as HTMLElement | null
      const anchor = target?.closest?.('a')
      if (!anchor) return
      if (anchor.target && anchor.target !== '_self') return
      if (anchor.hasAttribute('download')) return
      if (anchor.dataset.native === 'true') return

      const href = anchor.getAttribute('href')
      if (!href || !href.startsWith('/') || href.startsWith('//')) return

      const url = new URL(href, window.location.origin)
      // Different route → we own it. Same route → let the browser scroll.
      if (normalisePath(url.pathname) === normalisePath(window.location.pathname)) return

      event.preventDefault()
      navigate(href)
    }

    document.addEventListener('click', onClick as EventListener)
    return () => document.removeEventListener('click', onClick as EventListener)
  }, [navigate])

  const value = useMemo<RouterValue>(() => ({ path, hash, navigate }), [path, hash, navigate])

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

function useRouter(): RouterValue {
  const context = useContext(RouterContext)
  if (!context) throw new Error('useRouter must be used inside <RouterProvider>')
  return context
}

export function useLocation(): { path: string; hash: string } {
  const { path, hash } = useRouter()
  return { path, hash }
}

export function useNavigate(): RouterValue['navigate'] {
  return useRouter().navigate
}

/** Exact match for "/", prefix match otherwise, so nested routes stay active. */
export function isActivePath(current: string, to: string): boolean {
  const target = normalisePath(to)
  if (target === '/') return current === '/'
  return current === target || current.startsWith(`${target}/`)
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  replace?: boolean
  children: ReactNode
}

export function Link({ to, replace, children, onClick, ...rest }: LinkProps) {
  const navigate = useRouter().navigate

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to, { replace })
  }

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  )
}
