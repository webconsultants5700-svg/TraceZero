import { SectionHeading } from '../components/ui'
import { ScaffoldNotice } from './ScaffoldNotice'

export function ReportsPage() {
  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Export"
        title="Reports"
        description="Portable evidence of an assessment, generated in the browser: a typeset PDF for people, and JSON with an allow-listed schema for machines."
      />
      <ScaffoldNotice
        items={[
          'PDF export with score, findings and recommendations',
          'JSON export with schema version and generation timestamp',
          'Explicit limitations and disclosures section',
          'No hidden fields — every exported key is documented',
        ]}
      />
    </div>
  )
}
