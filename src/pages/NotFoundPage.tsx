import { ArrowLeft, Compass } from 'lucide-react'
import { Link } from '../router'
import { buttonClass, Card, EmptyState } from '../components/ui'

export function NotFoundPage() {
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        icon={Compass}
        title="No such page"
        description="That route does not exist in this app. Nothing was lost — your session data is held in memory only."
        action={
          <Link to="/" className={buttonClass('secondary', 'md')}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to dashboard
          </Link>
        }
      />
    </Card>
  )
}
