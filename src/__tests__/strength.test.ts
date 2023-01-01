import { describe, expect, it } from 'vitest'
import { analysePassword, estimateEntropy, labelForBits } from '../lib/strength'

describe('estimateEntropy', () => {
  it('is zero for an empty string', () => {
    expect(estimateEntropy('')).toBe(0)
  })

  it('grows with length and character repertoire', () => {
    expect(estimateEntropy('aaaaaaaa')).toBeLessThan(estimateEntropy('aA1!aA1!'))
  })

  it('penalises a well-known word buried in the password', () => {
    // Same length and same character pool; only the dictionary hit differs.
    expect(estimateEntropy('password')).toBeLessThan(estimateEntropy('vqzkjdtw'))
  })

  it('penalises repeated characters', () => {
    expect(estimateEntropy('aaaaaaaaaaaa')).toBeLessThan(estimateEntropy('abcdefghijkl'))
  })

  it('is deterministic for the same input', () => {
    expect(estimateEntropy('Tr0ub4dor&3')).toBe(estimateEntropy('Tr0ub4dor&3'))
  })
})

describe('labelForBits', () => {
  it('maps band boundaries exactly', () => {
    expect(labelForBits(0)).toBe('very weak')
    expect(labelForBits(27)).toBe('very weak')
    expect(labelForBits(28)).toBe('weak')
    expect(labelForBits(47)).toBe('weak')
    expect(labelForBits(48)).toBe('fair')
    expect(labelForBits(63)).toBe('fair')
    expect(labelForBits(64)).toBe('strong')
    expect(labelForBits(89)).toBe('strong')
    expect(labelForBits(90)).toBe('excellent')
  })
})

describe('analysePassword', () => {
  it('returns a labelled, clamped score consistent with the bit estimate', () => {
    const result = analysePassword('correct horse battery staple')
    expect(result.bits).toBeGreaterThan(0)
    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.label).toBe(labelForBits(result.bits))
  })

  it('clamps the normalised score to 100 for very long inputs', () => {
    const result = analysePassword('x7#Q'.repeat(60))
    expect(result.score).toBe(100)
  })

  it('always returns at least one piece of advice', () => {
    expect(analysePassword('').advice.length).toBeGreaterThan(0)
    expect(analysePassword('aB3$'.repeat(8)).advice.length).toBeGreaterThan(0)
  })

  it('tells short passwords to be longer', () => {
    const advice = analysePassword('Short1!').advice.join(' ')
    expect(advice).toMatch(/12 characters/i)
  })
})
