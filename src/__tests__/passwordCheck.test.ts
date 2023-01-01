import { describe, expect, it } from 'vitest'
import { buildPasswordCheckRecord, describePwnedFailure } from '../lib/passwordCheck'
import { PwnedCheckError } from '../lib/pwned'
import type { PwnedResult } from '../lib/pwned'
import type { StrengthResult } from '../lib/strength'

const RESULT: PwnedResult = {
  breached: true,
  occurrences: 9544822,
  prefix: '5BAA6',
  checkedAt: '2026-12-03T10:00:00.000Z',
  bucketSize: 812,
}

const STRENGTH: StrengthResult = {
  bits: 72,
  label: 'strong',
  score: 72,
  advice: ['Good entropy.'],
}

describe('buildPasswordCheckRecord', () => {
  it('maps the API result and local strength onto the record', () => {
    const record = buildPasswordCheckRecord(RESULT, STRENGTH, 'pw_test')
    expect(record).toEqual({
      id: 'pw_test',
      checkedAt: '2026-12-03T10:00:00.000Z',
      breached: true,
      occurrences: 9544822,
      prefix: '5BAA6',
      strengthBits: 72,
      strengthLabel: 'strong',
      entropyScore: 72,
    })
  })

  it('exposes exactly the metadata fields — no password, hash, or length slot', () => {
    const record = buildPasswordCheckRecord(RESULT, STRENGTH, 'pw_test')
    expect(Object.keys(record).sort()).toEqual(
      [
        'breached',
        'checkedAt',
        'entropyScore',
        'id',
        'occurrences',
        'prefix',
        'strengthBits',
        'strengthLabel',
      ].sort(),
    )
  })

  it('generates an id when none is supplied', () => {
    const record = buildPasswordCheckRecord(RESULT, STRENGTH)
    expect(record.id).toMatch(/^pw_/)
  })
})

describe('describePwnedFailure', () => {
  it('marks an empty submission as an edit problem', () => {
    const view = describePwnedFailure(new PwnedCheckError('empty', 'x'))
    expect(view.action).toBe('edit')
    expect(view.tone).toBe('warning')
  })

  it('marks a missing Web Crypto context as unfixable here and never retryable', () => {
    const view = describePwnedFailure(new PwnedCheckError('crypto', 'x'))
    expect(view.action).toBe('none')
    expect(view.tone).toBe('danger')
    expect(view.detail).toMatch(/HTTPS|localhost/)
  })

  it.each(['network', 'rate-limit', 'http', 'parse'] as const)('offers a retry for %s', (kind) => {
    const view = describePwnedFailure(new PwnedCheckError(kind, 'x', kind === 'http' ? 503 : undefined))
    expect(view.action).toBe('retry')
  })

  it('includes the HTTP status in the title when there is one', () => {
    const view = describePwnedFailure(new PwnedCheckError('http', 'x', 503))
    expect(view.title).toContain('503')
  })

  it('treats an abort as informational, not an error', () => {
    const view = describePwnedFailure(new PwnedCheckError('aborted', 'x'))
    expect(view.tone).toBe('info')
    expect(view.action).toBe('none')
  })

  it('falls back safely for unknown throwables', () => {
    const view = describePwnedFailure(new Error('boom'))
    expect(view.title).toBe('Check failed')
    expect(view.action).toBe('retry')
    // The generic copy must not echo the thrown message, which could contain anything.
    expect(view.detail).not.toContain('boom')
  })
})
