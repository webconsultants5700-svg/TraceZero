/**
 * Password-check orchestration helpers.
 *
 * Two responsibilities, both pure so they can be tested without a DOM:
 *
 *  1. Turn a completed `PwnedResult` + `StrengthResult` into the persisted
 *     `PasswordCheck` record. That record is metadata-only by construction —
 *     there is no field capable of holding a password, a full hash, or a
 *     length. See the comment on `PasswordCheck` in `types.ts`.
 *  2. Translate the typed failure kinds from `pwned.ts` into copy the UI can
 *     render verbatim, so the screen never invents its own error semantics.
 *
 * This module deliberately does not import from `components/` — presentation
 * must not leak into the domain layer.
 */
import type { PasswordCheck } from '../types'
import { createId } from './crypto'
import { PwnedCheckError } from './pwned'
import type { PwnedResult } from './pwned'
import type { StrengthResult } from './strength'

export type FailureTone = 'info' | 'warning' | 'danger'

/** What the screen should offer the user after a failed check. */
export type FailureAction = 'retry' | 'edit' | 'none'

export interface FailurePresentation {
  title: string
  detail: string
  tone: FailureTone
  action: FailureAction
}

/**
 * Build the only password-derived object that may enter application state.
 *
 * The third parameter exists so tests can assert a stable id; production
 * callers omit it and get a random one.
 */
export function buildPasswordCheckRecord(
  result: PwnedResult,
  strength: StrengthResult,
  id: string = createId('pw'),
): PasswordCheck {
  return {
    id,
    checkedAt: result.checkedAt,
    breached: result.breached,
    occurrences: result.occurrences,
    prefix: result.prefix,
    strengthBits: strength.bits,
    strengthLabel: strength.label,
    entropyScore: strength.score,
  }
}

/** Map a thrown value from `checkPasswordExposure` onto user-facing copy. */
export function describePwnedFailure(error: unknown): FailurePresentation {
  if (error instanceof PwnedCheckError) {
    switch (error.kind) {
      case 'empty':
        return {
          title: 'Nothing to check',
          detail:
            'Enter a password first. Strength analysis works offline, but the breach check needs a value.',
          tone: 'warning',
          action: 'edit',
        }
      case 'crypto':
        return {
          title: 'Local hashing is unavailable',
          detail:
            'This context blocks Web Crypto, so the password cannot be hashed on-device. Open TraceZero over HTTPS or on localhost. Nothing was transmitted.',
          tone: 'danger',
          action: 'none',
        }
      case 'network':
        return {
          title: 'Could not reach Pwned Passwords',
          detail:
            'The request never completed. Check your connection, VPN, or content blocker and try again. Your password itself was never sent — at most, the five-character prefix was.',
          tone: 'warning',
          action: 'retry',
        }
      case 'rate-limit':
        return {
          title: 'Rate limited by Pwned Passwords',
          detail:
            'Too many requests have come from your network. Wait about a minute, then retry. Your password was not sent.',
          tone: 'warning',
          action: 'retry',
        }
      case 'http':
        return {
          title: `Pwned Passwords returned HTTP ${error.status ?? 'error'}`,
          detail:
            'The service is reachable but refused this request. Try again shortly. Only the five-character prefix was transmitted.',
          tone: 'warning',
          action: 'retry',
        }
      case 'parse':
        return {
          title: 'Unexpected response from Pwned Passwords',
          detail:
            'The reply could not be read, so no result was recorded. Try again. Only the five-character prefix was transmitted.',
          tone: 'warning',
          action: 'retry',
        }
      case 'aborted':
        return {
          title: 'Check cancelled',
          detail: 'No result was recorded. Your password was not sent.',
          tone: 'info',
          action: 'none',
        }
    }
  }

  return {
    title: 'Check failed',
    detail: 'Something unexpected went wrong. No result was recorded. Try again.',
    tone: 'danger',
    action: 'retry',
  }
}
