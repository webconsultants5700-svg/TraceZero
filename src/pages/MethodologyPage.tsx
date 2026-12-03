import { SectionHeading } from '../components/ui'
import { ScaffoldNotice } from './ScaffoldNotice'

export function MethodologyPage() {
  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Transparency"
        title="How the score works"
        description="Every weight, threshold and data source behind the number — published so the score can be argued with rather than trusted."
      />
      <ScaffoldNotice
        items={[
          'Category weights and sub-signal weights, with rationale',
          'Risk bands and what each one means',
          'How unmeasured areas are excluded from the calculation',
          'Data sources, what is transmitted, and known limitations',
        ]}
      />
    </div>
  )
}
