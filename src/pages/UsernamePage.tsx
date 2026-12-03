import { SectionHeading } from '../components/ui'
import { ScaffoldNotice } from './ScaffoldNotice'

export function UsernamePage() {
  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Identity spread"
        title="Username footprint"
        description="Finds where one handle is publicly visible, separating API-confirmed accounts from links you verify yourself."
      />
      <ScaffoldNotice
        items={[
          'GitHub account lookup with unauthenticated rate-limit handling',
          'Per-platform result table with confidence labels',
          'Manual verification links for platforms with no public API',
          'Self-attested verdicts marked separately from verified ones',
        ]}
      />
    </div>
  )
}
