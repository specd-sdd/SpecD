import { describe, expect, it } from 'vitest'
import {
  formatUniversalSelector,
  normalizeDeclarationText,
} from '../../src/orchestration/graph-selector.js'

describe('graph-selector', () => {
  describe('formatUniversalSelector', () => {
    it('formats a root symbol as <path>:<kind>:<name>', () => {
      const selector = formatUniversalSelector({
        projectRelativePath: 'packages/sdk/src/orchestration/run-graph-impact.ts',
        kind: 'function',
        name: 'runGraphImpact',
      })

      expect(selector).toBe(
        'packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact',
      )
    })

    it('formats a member symbol with ownerName as <path>:<kind>:<Owner>.<member>', () => {
      const selector = formatUniversalSelector({
        projectRelativePath: 'packages/core/src/service.ts',
        kind: 'method',
        name: 'read',
        ownerName: 'Reader',
      })

      expect(selector).toBe('packages/core/src/service.ts:method:Reader.read')
    })

    it('prefers qualifiedName when provided', () => {
      const selector = formatUniversalSelector({
        projectRelativePath: 'packages/core/src/service.ts',
        kind: 'method',
        name: 'read',
        ownerName: 'IgnoredOwner',
        qualifiedName: 'Outer.Reader.read',
      })

      expect(selector).toBe('packages/core/src/service.ts:method:Outer.Reader.read')
    })

    it('normalizes Windows backslash path separators to POSIX forward slashes', () => {
      const selector = formatUniversalSelector({
        projectRelativePath: 'packages\\core\\src\\ports\\change-repository.ts',
        kind: 'class',
        name: 'ChangeRepository',
      })

      expect(selector).toBe('packages/core/src/ports/change-repository.ts:class:ChangeRepository')
    })
  })

  describe('normalizeDeclarationText', () => {
    it('collapses CRLF, LF, and repeated whitespace into a single line', () => {
      const result = normalizeDeclarationText(
        'async function runGraphImpact(\r\n  ctx: SdkHostContext,\n  input: RunGraphImpactInput,\n): Promise<RunGraphImpactResult>',
      )

      expect(result).toBe(
        'async function runGraphImpact( ctx: SdkHostContext, input: RunGraphImpactInput, ): Promise<RunGraphImpactResult>',
      )
    })

    it('truncates declarations longer than maxLength with ellipsis', () => {
      const longDecl = `export type VeryLongUnion = ${'OptionA | OptionB | '.repeat(10)}OptionZ`
      const result = normalizeDeclarationText(longDecl, 120)

      expect(result.length).toBeLessThanOrEqual(120)
      expect(result.endsWith('...')).toBe(true)
    })
  })
})
