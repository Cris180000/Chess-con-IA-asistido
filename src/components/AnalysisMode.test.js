import { describe, it, expect } from 'vitest'
import { classifyMove } from './AnalysisMode'

describe('classifyMove', () => {
  it('returns excellent for cp loss 0-9', () => {
    expect(classifyMove(0)).toBe('excellent')
    expect(classifyMove(9)).toBe('excellent')
  })
  it('returns good for cp loss 10-24', () => {
    expect(classifyMove(10)).toBe('good')
    expect(classifyMove(24)).toBe('good')
  })
  it('returns inaccuracy for cp loss 25-49', () => {
    expect(classifyMove(25)).toBe('inaccuracy')
    expect(classifyMove(49)).toBe('inaccuracy')
  })
  it('returns mistake for cp loss 50-149', () => {
    expect(classifyMove(50)).toBe('mistake')
    expect(classifyMove(149)).toBe('mistake')
  })
  it('returns blunder for cp loss 150+', () => {
    expect(classifyMove(150)).toBe('blunder')
    expect(classifyMove(500)).toBe('blunder')
  })
})
