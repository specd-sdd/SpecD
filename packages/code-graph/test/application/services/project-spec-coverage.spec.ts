import { describe, expect, it, vi } from 'vitest'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import {
  SymbolSpace,
  type SymbolResolutionResult,
  type ResolveSymbolReferenceInput,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { projectSpecCoverage } from '../../../src/application/services/project-spec-coverage.js'

function result(
  request: ResolveSymbolReferenceInput,
  status: SymbolResolutionResult['status'],
): SymbolResolutionResult {
  const target =
    status === 'resolved'
      ? {
          workspace: request.workspace,
          id: 'logical:run',
          name: request.requested,
          surface: request.filePath!,
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        }
      : null
  return {
    request,
    status,
    target,
    reasonCode: status === 'resolved' ? null : 'TEST',
    health: { fresh: true, complete: true, reasonCodes: [] },
    resolvedTarget:
      target === null
        ? null
        : { kind: 'logical-target', logicalSymbol: target, declarations: [], path: [] },
    candidates: [],
    path: [],
  }
}

describe('projectSpecCoverage', () => {
  const file = 'code-graph:src/service.ts'
  const missing = 'code-graph:src/missing.ts'

  it('deduplicates requests, maps success to distinct spec edges, and avoids physical lookup on success', async () => {
    const resolveSymbolsBatch = vi.fn(async (requests: readonly ResolveSymbolReferenceInput[]) =>
      requests.map((request) => result(request, 'resolved')),
    )
    const readPhysicalEvidence = vi.fn(async () => [])
    const progress = vi.fn()
    const projected = await projectSpecCoverage({
      specs: [
        { specId: 'ws:a', implementation: [{ file }, { file, symbols: ['run', 'run'] }] },
        {
          specId: 'ws:b',
          implementation: [
            { file, symbols: ['run'] },
            { file: missing, symbols: ['run'] },
          ],
        },
      ],
      indexedFilePaths: new Set([file]),
      resolveSymbolsBatch,
      readPhysicalEvidence,
      onProgress: progress,
    })
    expect(projected.totalReferences).toBe(4)
    expect(projected.uniqueReferences).toBe(1)
    expect(resolveSymbolsBatch).toHaveBeenCalledTimes(1)
    expect(resolveSymbolsBatch.mock.calls[0]?.[0]).toHaveLength(1)
    expect(readPhysicalEvidence).not.toHaveBeenCalled()
    expect(progress.mock.calls).toEqual([
      [0, 1],
      [1, 1],
    ])
    expect(projected.relations).toEqual([
      expect.objectContaining({ type: RelationType.CoversFile, target: file, source: 'ws:a' }),
      expect.objectContaining({
        type: RelationType.CoversSymbol,
        target: 'logical:run',
        source: 'ws:a',
      }),
      expect.objectContaining({
        type: RelationType.CoversSymbol,
        target: 'logical:run',
        source: 'ws:b',
      }),
    ])
    expect(projected.diagnostics).toEqual([
      { specId: 'ws:b', filePath: missing, symbolName: 'run', reason: 'FILE_NOT_INDEXED' },
    ])
  })

  it('distinguishes missing and ambiguous references from physical-only evidence, preserving occurrences', async () => {
    const resolveSymbolsBatch = vi.fn(async (requests: readonly ResolveSymbolReferenceInput[]) =>
      requests.map((request) =>
        result(request, request.requested === 'duplicate' ? 'ambiguous' : 'missing'),
      ),
    )
    const readPhysicalEvidence = vi.fn(async () => [
      { filePath: file, id: 'p', name: '<anonymous>', logicalId: undefined },
    ])
    const projected = await projectSpecCoverage({
      specs: [
        {
          specId: 'ws:a',
          implementation: [{ file, symbols: ['duplicate', 'absent', '<anonymous>', 'absent'] }],
        },
      ],
      indexedFilePaths: new Set([file]),
      resolveSymbolsBatch,
      readPhysicalEvidence,
    })
    expect(projected.relations).toEqual([])
    expect(readPhysicalEvidence).toHaveBeenCalledExactlyOnceWith([file])
    expect(projected.diagnostics.map(({ symbolName, reason }) => [symbolName, reason])).toEqual([
      ['<anonymous>', 'COVERAGE_NOT_APPLICABLE'],
      ['absent', 'SYMBOL_NOT_FOUND'],
      ['absent', 'SYMBOL_NOT_FOUND'],
      ['duplicate', 'SYMBOL_AMBIGUOUS'],
    ])
  })

  it('uses bounded batches and reports zero-reference projection', async () => {
    const resolveSymbolsBatch = vi.fn(async (requests: readonly ResolveSymbolReferenceInput[]) =>
      requests.map((request) => result(request, 'resolved')),
    )
    const progress = vi.fn()
    const readPhysicalEvidence = vi.fn(async () => [])
    const projected = await projectSpecCoverage({
      specs: [
        {
          specId: 'ws:a',
          implementation: [{ file, symbols: Array.from({ length: 600 }, (_, i) => `symbol${i}`) }],
        },
      ],
      indexedFilePaths: new Set([file]),
      resolveSymbolsBatch,
      readPhysicalEvidence,
      onProgress: progress,
    })
    expect(projected.uniqueReferences).toBe(600)
    expect(resolveSymbolsBatch.mock.calls.map(([requests]) => requests.length)).toEqual([
      256, 256, 88,
    ])
    expect(progress.mock.calls).toEqual([
      [0, 600],
      [256, 600],
      [512, 600],
      [600, 600],
    ])
    progress.mockClear()
    await projectSpecCoverage({
      specs: [{ specId: 'ws:a', implementation: [{ file }] }],
      indexedFilePaths: new Set([file]),
      resolveSymbolsBatch,
      readPhysicalEvidence,
      onProgress: progress,
    })
    expect(progress.mock.calls).toEqual([[0, 0]])
  })

  it('rejects a malformed batch result rather than guessing coverage', async () => {
    await expect(
      projectSpecCoverage({
        specs: [{ specId: 'ws:a', implementation: [{ file, symbols: ['run'] }] }],
        indexedFilePaths: new Set([file]),
        resolveSymbolsBatch: async () => [],
        readPhysicalEvidence: async () => [],
      }),
    ).rejects.toThrow('different number of results')
  })
})
