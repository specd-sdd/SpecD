import { describe, expect, it } from 'vitest'
import {
  compileFilePattern,
  matchesFilePattern,
} from '../../../src/domain/services/matches-file-pattern.js'

describe('compileFilePattern', () => {
  it.each([
    'app/(auth)/page.ts',
    'app/[id]/page.ts',
    'app/a+b/page.ts',
    'app/$x^y{z}|w?.ts',
    'app/100%_done.ts',
  ])('given %s, when matched against itself, then it matches literally', (path) => {
    expect(compileFilePattern(path)(path)).toBe(true)
  })

  it.each(['*(*', '*[*', '*+*'])('given %s, when compiled, then it does not throw', (pattern) => {
    expect(() => compileFilePattern(pattern)).not.toThrow()
  })

  it('given literal characters, when the path differs, then it does not match', () => {
    expect(compileFilePattern('app/a.b/*')('app/axb/c.ts')).toBe(false)
    expect(compileFilePattern('app/a_b.ts')('app/axb.ts')).toBe(false)
  })

  it('given a wildcard, case difference and backslashes, then it matches', () => {
    expect(compileFilePattern('APP\\(auth)\\*')('app/(auth)/page.ts')).toBe(true)
  })
})

describe('matchesFilePattern', () => {
  it('given only the project-relative path matches, then it returns true', () => {
    expect(matchesFilePattern('packages/sdk/*', 'sdk:src/a.ts', 'packages/sdk/src/a.ts')).toBe(true)
  })

  it('given no known path, then it returns false', () => {
    expect(matchesFilePattern('*', undefined)).toBe(false)
  })
})
