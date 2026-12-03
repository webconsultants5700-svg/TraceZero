import type { StrengthLabel } from '../types'

/**
 * Local, offline password strength estimate.
 *
 * This is an entropy estimate over the character repertoire, with penalties for
 * obvious repetition. It is intentionally conservative and it is *not* sent
 * anywhere: it runs on the string in memory before the field is cleared.
 */

export interface StrengthResult {
  bits: number
  label: StrengthLabel
  /** 0..100 normalised score used by the risk engine. */
  score: number
  advice: string[]
}

const COMMON_PATTERNS = [
  'password',
  'qwerty',
  'letmein',
  'welcome',
  'admin',
  'iloveyou',
  'monkey',
  'dragon',
  'abc123',
  '123456',
]

export function estimateEntropy(password: string): number {
  if (!password) return 0
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/[0-9]/.test(password)) pool += 10
  if (/[^A-Za-z0-9]/.test(password)) pool += 33
  if (/[^\x20-\x7E]/.test(password)) pool += 100
  if (pool === 0) return 0

  let bits = password.length * Math.log2(pool)

  // Penalty: repeated characters ("aaaa", "1111").
  const unique = new Set(password).size
  const variety = unique / password.length
  if (variety < 0.5) bits *= 0.55 + variety * 0.5

  // Penalty: long runs of sequential characters.
  let sequential = 0
  for (let i = 1; i < password.length; i += 1) {
    if (password.charCodeAt(i) - password.charCodeAt(i - 1) === 1) sequential += 1
  }
  if (sequential > password.length * 0.4) bits *= 0.7

  // Penalty: a well-known word buried inside.
  const lower = password.toLowerCase()
  if (COMMON_PATTERNS.some((p) => lower.includes(p))) bits *= 0.45

  return Math.max(0, Math.round(bits))
}

export function labelForBits(bits: number): StrengthLabel {
  if (bits < 28) return 'very weak'
  if (bits < 48) return 'weak'
  if (bits < 64) return 'fair'
  if (bits < 90) return 'strong'
  return 'excellent'
}

export function analysePassword(password: string): StrengthResult {
  const bits = estimateEntropy(password)
  const label = labelForBits(bits)
  const score = Math.max(0, Math.min(100, Math.round((bits / 100) * 100)))
  const advice: string[] = []
  if (password.length < 12) advice.push('Use at least 12 characters — length beats complexity.')
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) advice.push('Mix upper and lower case.')
  if (!/[0-9]/.test(password)) advice.push('Add digits, or better, a passphrase of 4+ unrelated words.')
  if (!/[^A-Za-z0-9]/.test(password)) advice.push('Include a symbol — or switch to a long passphrase.')
  const lower = password.toLowerCase()
  if (COMMON_PATTERNS.some((p) => lower.includes(p))) {
    advice.push('This contains a very common word or pattern. It will be guessed quickly.')
  }
  if (advice.length === 0) advice.push('Good entropy. Make sure it is unique to this one account.')
  return { bits, label, score, advice }
}
