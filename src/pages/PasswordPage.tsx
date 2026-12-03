import { SectionHeading } from '../components/ui'
import { ScaffoldNotice } from './ScaffoldNotice'

export function PasswordPage() {
  return (
    <div className="space-y-6">
      <SectionHeading
        as="h1"
        eyebrow="Credential check"
        title="Password exposure"
        description="Checks a password against the Pwned Passwords corpus without ever sending it. Only the first five characters of its SHA-1 hash leave this device."
      />
      <ScaffoldNotice
        items={[
          'k-anonymity lookup against api.pwnedpasswords.com',
          'Local entropy and pattern analysis after the input is cleared',
          'Explicit disclosure of exactly what is transmitted',
          'Typed failure handling for offline, rate-limited and malformed responses',
        ]}
      />
    </div>
  )
}
