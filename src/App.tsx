import { useEffect, type ComponentType } from 'react'
import { RouterProvider, useLocation } from './router'
import { Layout } from './components/Layout'
import { AppStateProvider } from './state/appState'
import { DashboardPage } from './pages/DashboardPage'
import { PasswordPage } from './pages/PasswordPage'
import { UsernamePage } from './pages/UsernamePage'
import { AuditPage } from './pages/AuditPage'
import { PrivacyConfigPage } from './pages/PrivacyConfigPage'
import { ReportsPage } from './pages/ReportsPage'
import { MethodologyPage } from './pages/MethodologyPage'
import { NotFoundPage } from './pages/NotFoundPage'

interface RouteDef {
  path: string
  title: string
  Page: ComponentType
}

/** Ordered only for readability; lookup is exact-match. */
const ROUTES: readonly RouteDef[] = [
  { path: '/', title: 'Dashboard', Page: DashboardPage },
  { path: '/password', title: 'Password exposure', Page: PasswordPage },
  { path: '/username', title: 'Username footprint', Page: UsernamePage },
  { path: '/audit', title: 'Privacy audit', Page: AuditPage },
  { path: '/privacy-config', title: 'Privacy configuration', Page: PrivacyConfigPage },
  { path: '/reports', title: 'Reports', Page: ReportsPage },
  { path: '/methodology', title: 'Methodology', Page: MethodologyPage },
]

const SUFFIX = 'TraceZero'

function Routes() {
  const { path } = useLocation()
  const route = ROUTES.find((candidate) => candidate.path === path)

  useEffect(() => {
    document.title = route ? `${route.title} · ${SUFFIX}` : `Not found · ${SUFFIX}`
  }, [route, path])

  const Page = route?.Page ?? NotFoundPage
  return <Page />
}

export function App() {
  return (
    <RouterProvider>
      <AppStateProvider>
        <Layout>
          <Routes />
        </Layout>
      </AppStateProvider>
    </RouterProvider>
  )
}
