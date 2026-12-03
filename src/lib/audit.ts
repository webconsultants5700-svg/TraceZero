import type { AuditAnswerMap, CategoryId, Severity } from '../types'

/**
 * The privacy audit is the evidence base for the risk engine.
 *
 * Every question is answerable from memory in a few seconds, every option maps
 * to a documented risk value (0..1), and every genuinely risky option carries
 * its own explanation + recommendation. Nothing here is scored by an LLM or a
 * hidden heuristic: the mapping is this file.
 */

export interface AuditFindingCopy {
  title: string
  detail: string
  recommendation: string
}

export interface AuditOption {
  id: string
  label: string
  /** 0 = ideal posture, 1 = maximally exposed. */
  risk: number
  finding?: AuditFindingCopy
}

export interface AuditQuestion {
  id: string
  prompt: string
  help?: string
  /** Relative importance inside its category. */
  weight: number
  options: AuditOption[]
}

export interface AuditSection {
  id: CategoryId
  label: string
  blurb: string
  questions: AuditQuestion[]
}

const opt = (id: string, label: string, risk: number, finding?: AuditFindingCopy): AuditOption => ({
  id,
  label,
  risk,
  ...(finding ? { finding } : {}),
})

export interface CategoryMeta {
  id: CategoryId
  label: string
  short: string
  weight: number
  description: string
}

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  password_security: {
    id: 'password_security',
    label: 'Password security',
    short: 'Passwords',
    weight: 30,
    description:
      'Credential quality, uniqueness, reuse behaviour and second-factor coverage. Breaches are the single most common route into an account.',
  },
  username_exposure: {
    id: 'username_exposure',
    label: 'Username exposure',
    short: 'Username',
    weight: 25,
    description:
      'How far one handle travels across the web, and how much it reveals about who you are.',
  },
  public_footprint: {
    id: 'public_footprint',
    label: 'Public account footprint',
    short: 'Footprint',
    weight: 20,
    description:
      'What is publicly visible on the accounts you own: profile visibility, dormant accounts, data-broker listings and identifying media.',
  },
  privacy_config: {
    id: 'privacy_config',
    label: 'Privacy configuration',
    short: 'Config',
    weight: 15,
    description:
      'Browser hardening, tracking limits, app permissions and third-party OAuth grants — the settings layer that limits passive collection.',
  },
  security_practices: {
    id: 'security_practices',
    label: 'Security practices',
    short: 'Practices',
    weight: 10,
    description:
      'Device updates, unlock hygiene, phishing resilience and recovery readiness.',
  },
}

export const AUDIT_SECTIONS: AuditSection[] = [
  {
    id: 'password_security',
    label: CATEGORY_META.password_security.label,
    blurb: 'Five questions about how you create, store and rotate credentials.',
    questions: [
      {
        id: 'pw-manager',
        prompt: 'How do you manage passwords?',
        weight: 2,
        options: [
          opt('all', 'A password manager generates and fills nearly everything', 0.05),
          opt('some', 'A manager for important accounts, memory for the rest', 0.4, {
            title: 'Passwords outside your manager are the weak link',
            detail:
              'Accounts you "just remember" are typically shorter, reused, or based on a predictable pattern. Attackers target exactly those services because they are easy.',
            recommendation:
              'Move every login into the manager over the next two weeks, starting with email, banking and shopping.',
          }),
          opt('none', 'I remember them, or reuse a few favourites', 0.9, {
            title: 'No password manager in use',
            detail:
              'Without a manager, reuse is effectively unavoidable. One breached service then unlocks every other account that shares the password.',
            recommendation:
              'Install a reputable manager (Bitwarden, 1Password, KeePassXC) and change the passwords on accounts that currently share one.',
          }),
        ],
      },
      {
        id: 'pw-unique',
        prompt: 'Are your passwords unique per account?',
        weight: 2,
        options: [
          opt('all', 'Unique everywhere', 0.05),
          opt('most', 'Unique on the accounts that matter', 0.3),
          opt('some', 'A few shared passwords across sites', 0.72, {
            title: 'Credential stuffing exposure',
            detail:
              'Breach dumps are replayed against thousands of sites automatically. A single shared password turns one breach into many compromised accounts.',
            recommendation:
              'Give email, banking, cloud storage and any account with a saved card its own password today, then work outward.',
          }),
          opt('none', 'Mostly the same one or two passwords', 0.95, {
            title: 'Widespread password reuse',
            detail:
              'This is the highest-impact issue in the whole audit. Published breach lists are used as login attempts within hours of leaking.',
            recommendation:
              'Treat every account using that password as compromised: change it, enable 2FA, and check your email against breach data.',
          }),
        ],
      },
      {
        id: 'pw-mfa',
        prompt: 'Where is two-factor authentication enabled?',
        weight: 2,
        options: [
          opt('all', 'Everywhere that supports it, with an app or security key', 0.05),
          opt('critical', 'On email and banking, not much else', 0.35),
          opt('some', 'On a couple of services', 0.6, {
            title: 'Partial second-factor coverage',
            detail:
              'Email is the recovery channel for almost every other account. If email lacks a second factor, every other 2FA setup can be bypassed through a reset.',
            recommendation:
              'Enable TOTP or a passkey on email first, then banking, cloud storage and code hosting.',
          }),
          opt('none', 'Nowhere, or SMS only where forced', 0.9, {
            title: 'No real second factor',
            detail:
              'A password alone is a single guessable secret. SMS codes are better than nothing but are exposed to SIM-swap attacks.',
            recommendation:
              'Turn on app-based 2FA or passkeys, prioritising email. Store recovery codes offline.',
          }),
        ],
      },
      {
        id: 'pw-length',
        prompt: 'What is your typical password length?',
        weight: 1,
        options: [
          opt('16', '16 characters or a long passphrase', 0.05),
          opt('12-15', '12 to 15 characters', 0.2),
          opt('8-11', '8 to 11 characters', 0.55, {
            title: 'Short passwords are still crackable',
            detail:
              'Modern GPUs test billions of candidates per second. An 8-11 character password built from words or patterns falls quickly offline.',
            recommendation: 'Move to 16+ characters, or a four-word passphrase you can actually remember.',
          }),
          opt('under8', 'Under 8 characters', 0.95, {
            title: 'Very short passwords',
            detail: 'Passwords under 8 characters offer almost no resistance to offline cracking.',
            recommendation: 'Replace these immediately — they should never protect an account with data you care about.',
          }),
        ],
      },
      {
        id: 'pw-breach-response',
        prompt: 'What do you do when a service you use reports a breach?',
        weight: 1,
        options: [
          opt('immediate', 'Change the password and check for reuse', 0.05),
          opt('sometimes', 'Change it if the email looks important', 0.45, {
            title: 'Breach responses are inconsistent',
            detail:
              'Breach notices are frequently missed or ignored. Reused credentials stay live for years after a leak.',
            recommendation:
              'Use a breach alert service, or re-run the exposure check here quarterly, and treat every notice as actionable.',
          }),
          opt('never', 'Rarely notice or act on them', 0.8, {
            title: 'Stale credentials after breaches',
            detail:
              'Old, unchanged passwords from breached services are traded and replayed indefinitely.',
            recommendation: 'Change the password on every service that has emailed you a breach notice, oldest first.',
          }),
        ],
      },
    ],
  },
  {
    id: 'username_exposure',
    label: CATEGORY_META.username_exposure.label,
    blurb: 'How far your handle travels, and what it gives away.',
    questions: [
      {
        id: 'un-reuse',
        prompt: 'How many accounts use your main username?',
        weight: 2,
        options: [
          opt('few', 'Two or three', 0.1),
          opt('some', 'Four to nine', 0.45, {
            title: 'Broad username reuse',
            detail:
              'A single handle lets anyone pivot from one profile to another and assemble a composite picture of you across sites.',
            recommendation: 'Use distinct handles for technical, social and financial contexts.',
          }),
          opt('many', 'Ten or more', 0.85, {
            title: 'One handle links most of your accounts',
            detail:
              'When a username is reused at scale, a search engine becomes a free people-search engine pointed at you.',
            recommendation:
              'Introduce separate identities per context and rename the least-important accounts first.',
          }),
        ],
      },
      {
        id: 'un-identifying',
        prompt: 'Does your username reveal your real name, birth year or city?',
        weight: 2,
        options: [
          opt('no', 'No, it is unrelated to my identity', 0.05),
          opt('partly', 'One of those, indirectly', 0.5, {
            title: 'Partly identifying username',
            detail:
              'Even an indirect detail (a year, initials, a city) narrows the candidate pool enough to re-identify you when combined with other profiles.',
            recommendation: 'Reserve fully non-identifying handles for public-facing communities.',
          }),
          opt('yes', 'Yes, it contains identifying details', 0.9, {
            title: 'Directly identifying username',
            detail:
              'A username containing a name or birth year attaches your legal identity to every post, comment and profile that uses it.',
            recommendation:
              'Change the handle where possible; where it is fixed, tighten the visibility of the profiles attached to it.',
          }),
        ],
      },
      {
        id: 'un-crosstopic',
        prompt: 'Do the same people see your professional and personal profiles?',
        weight: 1,
        options: [
          opt('no', 'No, I keep contexts separate', 0.1),
          opt('some', 'There is some overlap', 0.5, {
            title: 'Context collapse between audiences',
            detail:
              'Overlapping audiences mean old personal posts are read by colleagues, clients or recruiters.',
            recommendation: 'Audit older posts on the accounts your professional contacts can see.',
          }),
          opt('yes', 'Yes, one identity everywhere', 0.8, {
            title: 'No separation between contexts',
            detail:
              'A single public identity makes every past post permanently attributable and searchable.',
            recommendation: 'Create a separate professional handle and keep personal accounts private.',
          }),
        ],
      },
      {
        id: 'un-search',
        prompt: 'Have you ever searched your own username to see what surfaces?',
        weight: 1,
        options: [
          opt('recent', 'Yes, in the last few months', 0.1),
          opt('once', 'Once, a long time ago', 0.5, {
            title: 'Stale picture of your own exposure',
            detail: 'Search results drift as services are indexed, archived or re-published.',
            recommendation: 'Re-check quarterly, including image search and archive.org.',
          }),
          opt('never', 'Never', 0.75, {
            title: 'Your public surface is unmeasured',
            detail: 'You cannot reduce exposure you have never looked at.',
            recommendation: 'Search your handle and your name in a private window, then record what you find.',
          }),
        ],
      },
    ],
  },
  {
    id: 'public_footprint',
    label: CATEGORY_META.public_footprint.label,
    blurb: 'What strangers, recruiters and scrapers can see today.',
    questions: [
      {
        id: 'fp-visibility',
        prompt: 'How visible are your social profiles?',
        weight: 2,
        options: [
          opt('private', 'Mostly private or friends-only', 0.05),
          opt('mixed', 'A mix of public and private', 0.5, {
            title: 'Mixed profile visibility',
            detail:
              'Public profiles are routinely scraped and mirrored to data-broker sites, even after you switch them to private.',
            recommendation: 'Pick one or two accounts to be public and restrict the rest.',
          }),
          opt('public', 'Mostly public', 0.85, {
            title: 'Mostly public profiles',
            detail:
              'Public timelines expose your location patterns, relationships and opinions to anyone — including automated scrapers.',
            recommendation: 'Make personal accounts private and keep a single deliberate public presence.',
          }),
        ],
      },
      {
        id: 'fp-dormant',
        prompt: 'Do you still have accounts on services you no longer use?',
        weight: 1,
        options: [
          opt('cleaned', 'I delete or close them regularly', 0.05),
          opt('some', 'A handful are still around', 0.5, {
            title: 'Dormant accounts still hold your data',
            detail: 'Abandoned accounts keep your email, sometimes a password, and any profile data you entered.',
            recommendation: 'Close accounts you have not used in a year, exporting anything you want to keep first.',
          }),
          opt('many', 'Many, I have lost track', 0.85, {
            title: 'Large dormant account surface',
            detail:
              'Forgotten accounts are breach-prone and often run old, unpatched platforms. They also keep your details indexed.',
            recommendation: 'Work through your password manager and email inbox to find signup confirmations, then close what you do not use.',
          }),
        ],
      },
      {
        id: 'fp-brokers',
        prompt: 'Have you opted out of data-broker listings?',
        weight: 2,
        options: [
          opt('done', 'Yes, and I re-check periodically', 0.1),
          opt('some', 'Some removals requested', 0.5, {
            title: 'Incomplete data-broker removals',
            detail:
              'Brokers re-list records after removals, so a one-time opt-out decays within months.',
            recommendation: 'Re-submit removals yearly, or use a removal service you trust.',
          }),
          opt('none', 'No, I have not looked', 0.8, {
            title: 'Your details are for sale',
            detail:
              'People-search sites publish addresses, relatives and phone numbers from public records and scraped profiles.',
            recommendation: 'Search your name on two major people-search sites and file removal requests.',
          }),
        ],
      },
      {
        id: 'fp-photos',
        prompt: 'Are identifiable photos of you or your family public?',
        weight: 1,
        options: [
          opt('no', 'No, or only with faces obscured', 0.1),
          opt('some', 'A few older ones', 0.5, {
            title: 'Identifiable photos still public',
            detail: 'Facial images are indexed by search engines and used to train recognition models.',
            recommendation: 'Remove or restrict older public photos, and disable reverse-image discoverability where offered.',
          }),
          opt('yes', 'Yes, plenty', 0.8, {
            title: 'Public identifiable imagery',
            detail:
              'Public photos of you and your family are the hardest material to retract once mirrored elsewhere.',
            recommendation: 'Tighten album and profile privacy, then request removal from the sites that mirrored them.',
          }),
        ],
      },
      {
        id: 'fp-location',
        prompt: 'Do you post real-time location or check-ins?',
        weight: 1,
        options: [
          opt('never', 'Never', 0.05),
          opt('sometimes', 'Occasionally, after the fact', 0.4),
          opt('often', 'Often, in real time', 0.8, {
            title: 'Real-time location disclosure',
            detail: 'Live location posts reveal home, workplace and routine, which enables physical and social engineering risks.',
            recommendation: 'Post location after you leave, and disable precise location on social apps.',
          }),
        ],
      },
    ],
  },
  {
    id: 'privacy_config',
    label: CATEGORY_META.privacy_config.label,
    blurb: 'The settings layer that limits passive data collection.',
    questions: [
      {
        id: 'pc-browser',
        prompt: 'Is your browser hardened against tracking?',
        weight: 2,
        options: [
          opt('yes', 'Yes — privacy browser or strict blocking extensions', 0.1),
          opt('partial', 'Some blocking, default settings otherwise', 0.5, {
            title: 'Partial browser hardening',
            detail: 'Default browser settings permit third-party cookies and fingerprinting surfaces.',
            recommendation: 'Add uBlock Origin, set tracking protection to strict, and use a separate browser profile for social logins.',
          }),
          opt('no', 'No, stock settings', 0.75, {
            title: 'Default browser settings',
            detail: 'Stock browsers allow extensive cross-site tracking and fingerprinting by default.',
            recommendation: 'Switch to Firefox or Brave with strict protection, or install a content blocker.',
          }),
        ],
      },
      {
        id: 'pc-tracking',
        prompt: 'Have you limited advertising and tracking identifiers?',
        weight: 1,
        options: [
          opt('yes', 'Yes, on every device', 0.05),
          opt('partial', 'On some devices', 0.45, {
            title: 'Tracking identifiers still active somewhere',
            detail: 'A persistent advertising ID links activity across apps on any device where it is enabled.',
            recommendation: 'Reset and disable the ad ID on iOS, Android and any smart TV or tablet you use.',
          }),
          opt('no', 'No', 0.75, {
            title: 'Advertising identifiers left on',
            detail: 'Ad IDs let brokers join app usage to a stable profile across the ecosystem.',
            recommendation: 'Disable "Allow apps to request to track" on iOS and delete your ad ID on Android.',
          }),
        ],
      },
      {
        id: 'pc-permissions',
        prompt: 'Have you reviewed app permissions (location, contacts, mic, photos)?',
        weight: 2,
        options: [
          opt('yes', 'Yes, recently', 0.1),
          opt('partial', 'Partially, a while ago', 0.5, {
            title: 'Permission review is out of date',
            detail: 'Apps accumulate permissions through updates; a photo editor should not hold continuous location access.',
            recommendation: 'Open system privacy settings and revoke location/contacts/mic from anything without a clear need.',
          }),
          opt('no', 'Never', 0.8, {
            title: 'Unreviewed app permissions',
            detail: 'Background location and contact access are the most common ways apps build shadow profiles of you.',
            recommendation: 'Revoke background location and contacts access from all but essential apps this week.',
          }),
        ],
      },
      {
        id: 'pc-email',
        prompt: 'Do you use separate or alias email addresses for signups?',
        weight: 1,
        options: [
          opt('alias', 'Yes, aliases per service', 0.1),
          opt('sometimes', 'Sometimes a secondary address', 0.45, {
            title: 'Partial email compartmentalisation',
            detail: 'One address across many services links accounts and concentrates breach fallout.',
            recommendation: 'Use plus-addressing or an alias service for new signups.',
          }),
          opt('single', 'One address for everything', 0.7, {
            title: 'Single email address everywhere',
            detail:
              'One address becomes the join key between every account, every breach and every marketing list that sells it.',
            recommendation: 'Adopt an alias service (SimpleLogin, Apple Hide My Email) for new accounts and shopping.',
          }),
        ],
      },
      {
        id: 'pc-oauth',
        prompt: 'Do you review third-party apps connected to your Google/Microsoft account?',
        weight: 1,
        options: [
          opt('yes', 'Yes, I revoke what I do not use', 0.1),
          opt('partial', 'Rarely', 0.5, {
            title: 'Unreviewed OAuth grants',
            detail: 'Old "Sign in with Google" grants can retain read access to mail or drive long after you stop using the app.',
            recommendation: 'Open your account security page and remove third-party access you do not recognise.',
          }),
          opt('no', 'Never looked', 0.85, {
            title: 'Connected apps with standing access',
            detail: 'A forgotten OAuth grant is persistent access that survives password changes.',
            recommendation: 'Audit connected apps now and revoke anything unfamiliar — this takes about five minutes.',
          }),
        ],
      },
    ],
  },
  {
    id: 'security_practices',
    label: CATEGORY_META.security_practices.label,
    blurb: 'Habits that decide whether an incident becomes a disaster.',
    questions: [
      {
        id: 'sp-updates',
        prompt: 'How promptly do you apply OS and app security updates?',
        weight: 2,
        options: [
          opt('auto', 'Automatic updates', 0.05),
          opt('manual', 'Manual, usually within a few weeks', 0.5, {
            title: 'Delayed security patching',
            detail: 'Exploits for published vulnerabilities appear within days, and unpatched devices are scanned continuously.',
            recommendation: 'Enable automatic updates for the OS and browser at minimum.',
          }),
          opt('rarely', 'I postpone them for months', 0.9, {
            title: 'Unpatched devices',
            detail: 'Known vulnerabilities with public exploits are the most common initial access route.',
            recommendation: 'Update everything now, then switch on automatic updates.',
          }),
        ],
      },
      {
        id: 'sp-lock',
        prompt: 'Do your devices require a strong unlock?',
        weight: 1,
        options: [
          opt('all', 'Every device, with a passcode or biometrics', 0.05),
          opt('some', 'Some devices, not all', 0.45, {
            title: 'Inconsistent device locking',
            detail: 'An unlocked device bypasses almost every account protection you have configured.',
            recommendation: 'Set a 6-digit passcode and biometric unlock on every phone, tablet and laptop.',
          }),
          opt('none', 'No lock screens', 0.9, {
            title: 'Unlocked devices',
            detail: 'Physical access to an unlocked device grants access to email, password manager and session tokens.',
            recommendation: 'Enable lock screens and full-disk encryption today.',
          }),
        ],
      },
      {
        id: 'sp-phishing',
        prompt: 'How confident are you at spotting phishing?',
        weight: 1,
        options: [
          opt('confident', 'Confident — I check domains and links', 0.1),
          opt('mostly', 'Mostly, but I have been close before', 0.45),
          opt('unsure', 'I would not be sure', 0.75, {
            title: 'Phishing susceptibility',
            detail:
              'Modern phishing clones real login pages exactly. Domain inspection is the reliable tell, not visual polish.',
            recommendation:
              'Never sign in from an emailed link; navigate to the site directly. Turn on passkeys where offered — they are phishing-resistant.',
          }),
        ],
      },
      {
        id: 'sp-recovery',
        prompt: 'Do you have offline, encrypted backups and recovery codes?',
        weight: 1,
        options: [
          opt('yes', 'Yes, tested in the last year', 0.1),
          opt('partial', 'Backups, but I have not tested recovery', 0.45, {
            title: 'Untested backups',
            detail: 'Backups that have never been restored frequently fail when needed, and recovery codes are often lost.',
            recommendation: 'Restore one file from backup and store 2FA recovery codes offline.',
          }),
          opt('no', 'Neither', 0.75, {
            title: 'No recovery path',
            detail: 'Without backups and recovery codes, a ransomware event or lost device becomes permanent data loss.',
            recommendation: 'Set up an encrypted backup (Time Machine, restic, or cloud with client-side encryption) and store recovery codes in a safe.',
          }),
        ],
      },
      {
        id: 'sp-sim',
        prompt: 'Is your mobile number protected against SIM swap?',
        weight: 1,
        options: [
          opt('yes', 'Carrier PIN/lock set, or SMS not used for 2FA', 0.1),
          opt('unsure', 'Not sure', 0.5, {
            title: 'Unverified SIM-swap protection',
            detail: 'If SMS is a recovery channel, a swapped SIM can reset your email and then everything else.',
            recommendation: 'Ask your carrier to add a port-out PIN or account lock, and move 2FA off SMS.',
          }),
          opt('no', 'No protection', 0.75, {
            title: 'SIM swap exposure',
            detail: 'Port-out fraud bypasses SMS 2FA entirely and is routinely used against high-value accounts.',
            recommendation: 'Add a carrier port-out lock and replace SMS 2FA with an authenticator app or passkey.',
          }),
        ],
      },
    ],
  },
]

export const ALL_QUESTIONS: AuditQuestion[] = AUDIT_SECTIONS.flatMap((s) => s.questions)
export const TOTAL_QUESTIONS = ALL_QUESTIONS.length

export const QUESTION_INDEX: Record<string, { question: AuditQuestion; category: CategoryId }> = Object.fromEntries(
  AUDIT_SECTIONS.flatMap((section) =>
    section.questions.map((question) => [question.id, { question, category: section.id }]),
  ),
)

export function findOption(questionId: string, optionId: string): AuditOption | undefined {
  return QUESTION_INDEX[questionId]?.question.options.find((o) => o.id === optionId)
}

/** Risk 0..1 for a single answered question, or null if unanswered. */
export function answerRisk(questionId: string, answers: AuditAnswerMap): number | null {
  const entry = QUESTION_INDEX[questionId]
  if (!entry) return null
  const option = findOption(questionId, answers[questionId])
  return option ? option.risk : null
}

export interface CategoryAuditResult {
  risk: number
  assessed: boolean
  answered: number
  total: number
}

export function auditCategoryRisk(category: CategoryId, answers: AuditAnswerMap): CategoryAuditResult {
  const section = AUDIT_SECTIONS.find((s) => s.id === category)
  if (!section) return { risk: 0, assessed: false, answered: 0, total: 0 }

  let weighted = 0
  let weightSum = 0
  let answered = 0

  for (const question of section.questions) {
    const risk = answerRisk(question.id, answers)
    if (risk === null) continue
    answered += 1
    weighted += risk * question.weight
    weightSum += question.weight
  }

  if (weightSum === 0) {
    return { risk: 0, assessed: false, answered: 0, total: section.questions.length }
  }

  return {
    risk: Math.min(1, Math.max(0, weighted / weightSum)),
    assessed: true,
    answered,
    total: section.questions.length,
  }
}

export function auditProgress(answers: AuditAnswerMap): { answered: number; total: number; percent: number } {
  const answered = ALL_QUESTIONS.filter((q) => typeof answers[q.id] === 'string').length
  return { answered, total: TOTAL_QUESTIONS, percent: Math.round((answered / TOTAL_QUESTIONS) * 100) }
}

export function severityForRisk(risk: number): Severity {
  if (risk >= 0.85) return 'critical'
  if (risk >= 0.65) return 'high'
  if (risk >= 0.45) return 'moderate'
  if (risk >= 0.2) return 'low'
  return 'info'
}

/** Copy for an answered, risky question — used to build findings. */
export function riskyAnswerFindings(
  answers: AuditAnswerMap,
): { questionId: string; category: CategoryId; risk: number; copy: AuditFindingCopy }[] {
  const out: { questionId: string; category: CategoryId; risk: number; copy: AuditFindingCopy }[] = []
  for (const section of AUDIT_SECTIONS) {
    for (const question of section.questions) {
      const option = findOption(question.id, answers[question.id])
      if (!option?.finding) continue
      out.push({ questionId: question.id, category: section.id, risk: option.risk, copy: option.finding })
    }
  }
  return out
}
