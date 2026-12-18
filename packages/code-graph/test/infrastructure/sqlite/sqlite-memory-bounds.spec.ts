import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { createSpecNode } from '../../../src/domain/value-objects/spec-node.js'
import { createRelation } from '../../../src/domain/value-objects/relation.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import {
  createLogicalSymbol,
  DeclarationOccurrenceForm,
  SymbolSpace,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { IndexCoverageStatus } from '../../../src/domain/value-objects/index-session.js'
import {
  IndexedInputKind,
  IndexedResourceKind,
} from '../../../src/domain/value-objects/indexed-input-freshness.js'

describe('SQLiteGraphStore memory bounds', () => {
  const tempDirs: string[] = []

  const makeTempDir = (prefix: string): string => {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns content-free file, document, spec, and symbol summaries with exact metadata', async () => {
    const store = new SQLiteGraphStore(makeTempDir('code-graph-summaries-'))
    await store.open()
    try {
      const file = createFileNode({
        path: 'core:src/service.ts',
        projectRelativePath: 'packages/core/src/service.ts',
        language: 'typescript',
        contentHash: 'sha256:file1',
        workspace: 'core',
        category: 'source',
        description: 'Heavy file description prose',
        content: 'export class BillingService { charge(): void {} }',
        namespace: 'App\\Billing',
        namespaceSeparator: '\\',
      })
      const doc = createDocumentNode({
        path: 'core:README.md',
        projectRelativePath: 'packages/core/README.md',
        contentHash: 'sha256:doc1',
        content: '# Very large documentation body\nWith lots of prose.',
        workspace: 'core',
      })
      const spec = createSpecNode({
        specId: 'core:billing',
        path: 'billing',
        title: 'Billing Spec',
        description: 'Long spec description prose',
        contentHash: 'sha256:spec1',
        content: '# Billing\nFull markdown spec content here.',
        workspace: 'core',
      })
      const symA = createSymbolNode({
        name: 'BillingService',
        kind: SymbolKind.Class,
        filePath: file.path,
        projectRelativePath: file.projectRelativePath,
        line: 1,
        column: 0,
        endLine: 1,
        endColumn: 49,
        comment: 'Detailed JSDoc comment that should not appear in summary',
        declarationText: 'export class BillingService',
        returnTypeText: 'void',
        returnTypeSupplement: 'void',
        throwsText: 'BillingError',
        throwsSupplement: 'BillingError',
        returnPrincipalLogicalId: 'logical:billing',
        returnPrincipalRequiresUnwrap: true,
      })
      const symB = createSymbolNode({
        name: 'charge',
        kind: SymbolKind.Method,
        filePath: file.path,
        projectRelativePath: file.projectRelativePath,
        parentId: symA.id,
        line: 1,
        column: 30,
        endLine: 1,
        endColumn: 47,
        comment: 'Method JSDoc',
        declarationText: 'charge(): void',
      })

      const otherFile = createFileNode({
        path: 'core:src/alpha.ts',
        projectRelativePath: 'packages/core/src/alpha.ts',
        language: 'typescript',
        contentHash: 'sha256:file0',
        workspace: 'core',
        category: 'source',
        content: 'export function helper(): number { return 42 }',
      })
      const symOther = createSymbolNode({
        name: 'helper',
        kind: SymbolKind.Function,
        filePath: otherFile.path,
        projectRelativePath: otherFile.projectRelativePath,
        line: 1,
        column: 16,
        endLine: 1,
        endColumn: 46,
        comment: 'Helper JSDoc',
        declarationText: 'export function helper(): number',
        returnTypeText: 'number',
        returnTypeSupplement: 'number',
        throwsText: 'RangeError',
        throwsSupplement: 'RangeError',
      })

      const session = store.beginBulkIndexSession({ rebuildSearchIndexes: true })
      await session.writeFiles([file, otherFile])
      await session.writeDocuments([doc])
      await session.writeSymbols([symB, symA, symOther])
      await session.writeSpecs([spec])
      await session.commit()

      const fileSummaries = await store.getAllFileSummaries()
      expect(fileSummaries.find((f) => f.path === file.path)).toEqual({
        path: file.path,
        projectRelativePath: file.projectRelativePath,
        language: 'typescript',
        contentHash: 'sha256:file1',
        workspace: 'core',
        category: 'source',
        namespace: 'App\\Billing',
        namespaceSeparator: '\\',
      })
      expect('content' in (fileSummaries[0] as unknown as Record<string, unknown>)).toBe(false)
      expect('description' in (fileSummaries[0] as unknown as Record<string, unknown>)).toBe(false)

      const docSummaries = await store.getAllDocumentSummaries()
      expect(docSummaries).toEqual([
        {
          path: doc.path,
          projectRelativePath: doc.projectRelativePath,
          contentHash: 'sha256:doc1',
          workspace: 'core',
        },
      ])
      expect('content' in (docSummaries[0] as unknown as Record<string, unknown>)).toBe(false)

      const specSummaries = await store.getAllSpecSummaries()
      expect(specSummaries).toEqual([
        {
          specId: 'core:billing',
          path: 'billing',
          title: 'Billing Spec',
          contentHash: 'sha256:spec1',
          workspace: 'core',
        },
      ])
      expect('content' in (specSummaries[0] as unknown as Record<string, unknown>)).toBe(false)

      const symbolSummaries = await store.findSymbolSummaries({ filePath: file.path })
      expect(symbolSummaries).toEqual([
        {
          id: symA.id,
          name: 'BillingService',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 1,
          column: 0,
          endLine: 1,
          endColumn: 49,
          returnPrincipalLogicalId: 'logical:billing',
          returnPrincipalRequiresUnwrap: true,
        },
        {
          id: symB.id,
          name: 'charge',
          kind: SymbolKind.Method,
          filePath: file.path,
          parentId: symA.id,
          line: 1,
          column: 30,
          endLine: 1,
          endColumn: 47,
        },
      ])
      for (const summary of symbolSummaries) {
        const record = summary as unknown as Record<string, unknown>
        expect('comment' in record).toBe(false)
        expect('declarationText' in record).toBe(false)
        expect('returnTypeText' in record).toBe(false)
        expect('returnTypeSupplement' in record).toBe(false)
        expect('throwsText' in record).toBe(false)
        expect('throwsSupplement' in record).toBe(false)
        expect('selectionRange' in record).toBe(false)
        expect('projectRelativePath' in record).toBe(false)
      }

      // Multi-file filter preserves deterministic (filePath, line, column, id) ordering
      const multiFileSummaries = await store.findSymbolSummaries({
        filePaths: [file.path, otherFile.path],
      })
      expect(multiFileSummaries.map((s) => `${s.filePath}#${s.name}`)).toEqual([
        `${otherFile.path}#helper`,
        `${file.path}#BillingService`,
        `${file.path}#charge`,
      ])
      expect(await store.findSymbolSummaries({ filePaths: [] })).toEqual([])
    } finally {
      await store.close()
    }
  })

  it('commits multi-chunk TEMP-staged writes atomically and rebuilds FTS via SQL/cursor', async () => {
    const store = new SQLiteGraphStore(makeTempDir('code-graph-temp-stage-'))
    await store.open()
    try {
      const f1 = createFileNode({
        path: 'core:src/alpha.ts',
        projectRelativePath: 'src/alpha.ts',
        language: 'typescript',
        contentHash: 'h1',
        workspace: 'core',
        content: 'export function alphaTokenNeedle() { return 1 }',
      })
      const f2 = createFileNode({
        path: 'core:src/beta.ts',
        projectRelativePath: 'src/beta.ts',
        language: 'typescript',
        contentHash: 'h2',
        workspace: 'core',
        content:
          'import { alphaTokenNeedle } from "./alpha"\nexport function betaCaller() { return alphaTokenNeedle() }',
      })
      const doc = createDocumentNode({
        path: 'core:docs/guide.md',
        projectRelativePath: 'docs/guide.md',
        contentHash: 'hd1',
        content: 'UniqueDocumentNeedle for FTS SQL rebuild verification',
        workspace: 'core',
      })
      const spec = createSpecNode({
        specId: 'core:alpha-spec',
        path: 'alpha-spec',
        title: 'Alpha Spec',
        description: 'Spec covering alpha',
        contentHash: 'hs1',
        content: 'UniqueSpecNeedle requirement text',
        workspace: 'core',
      })
      const s1 = createSymbolNode({
        name: 'alphaTokenNeedle',
        kind: SymbolKind.Function,
        filePath: f1.path,
        projectRelativePath: f1.projectRelativePath,
        line: 1,
        column: 16,
        declarationText: 'export function alphaTokenNeedle()',
      })
      const s2 = createSymbolNode({
        name: 'betaCaller',
        kind: SymbolKind.Function,
        filePath: f2.path,
        projectRelativePath: f2.projectRelativePath,
        line: 2,
        column: 16,
        declarationText: 'export function betaCaller()',
      })
      const l1 = createLogicalSymbol({
        workspace: 'core',
        surface: f1.path,
        name: 'alphaTokenNeedle',
        space: SymbolSpace.Value,
        ownerId: undefined,
        memberSemantics: undefined,
      })
      const l2 = createLogicalSymbol({
        workspace: 'core',
        surface: f2.path,
        name: 'betaCaller',
        space: SymbolSpace.Value,
        ownerId: undefined,
        memberSemantics: undefined,
      })

      const stages: string[] = []
      const session = store.beginBulkIndexSession({
        rebuildSearchIndexes: true,
        indexedWorkspaces: ['core'],
        clearGraphStaleLatch: true,
        onProgress: (stage) => stages.push(stage),
      })
      await session.writeFiles([f1])
      // Concurrent read during staging proves no cross-RPC write transaction blocks readers
      // and staged TEMP rows are not yet visible in main tables
      expect(await store.getAllFileSummaries()).toEqual([])
      await session.writeFiles([f2])
      await session.writeDocuments([doc])
      await session.writeSymbols([s1])
      await session.writeSymbols([s2])
      await session.writeSpecs([spec])
      await session.writeReferenceFacts({
        logicalSymbols: [l1],
        declarations: [
          {
            logicalSymbolId: l1.id,
            declaration: {
              symbolId: s1.id,
              kind: SymbolKind.Function,
              location: { filePath: f1.path, line: 1, column: 16 },
              occurrenceForm: DeclarationOccurrenceForm.Definition,
            },
          },
        ],
        publicBindings: [],
        localBindings: [],
        steps: [],
        coverage: [
          {
            filePath: f1.path,
            contentHash: 'h1',
            status: IndexCoverageStatus.Indexed,
            reason: undefined,
            capabilities: [],
          },
        ],
      })
      await session.writeReferenceFacts({
        logicalSymbols: [l2],
        declarations: [
          {
            logicalSymbolId: l2.id,
            declaration: {
              symbolId: s2.id,
              kind: SymbolKind.Function,
              location: { filePath: f2.path, line: 2, column: 16 },
              occurrenceForm: DeclarationOccurrenceForm.Definition,
            },
          },
        ],
        publicBindings: [],
        localBindings: [],
        steps: [],
        coverage: [
          {
            filePath: f2.path,
            contentHash: 'h2',
            status: IndexCoverageStatus.Indexed,
            reason: undefined,
            capabilities: [],
          },
        ],
      })
      await session.writeObservations([
        {
          workspace: 'core',
          resourceKind: IndexedResourceKind.File,
          resourceId: f1.path,
          inputKind: IndexedInputKind.Filesystem,
          inputLocator: f1.projectRelativePath,
          indexedContentHash: 'h1',
          lastObservedMtime: 100,
          lastObservedSize: 10,
          generation: 'g1',
          stale: false,
        },
      ])
      await session.writeRelations([
        createRelation({ source: s2.id, target: s1.id, type: RelationType.Calls }),
        createRelation({ source: s2.id, target: s1.id, type: RelationType.Calls }),
        createRelation({ source: spec.specId, target: l1.id, type: RelationType.CoversSymbol }),
      ])
      await session.commit()

      expect(stages).toContain('search-indexes')
      expect((await store.getAllReferenceFacts()).logicalSymbols).toHaveLength(2)
      expect(await store.getCallers(s1.id)).toHaveLength(1)
      expect(
        (await store.searchSymbols({ query: 'alphaTokenNeedle', limit: 5 })).length,
      ).toBeGreaterThan(0)
      expect((await store.searchSpecs({ query: 'UniqueSpecNeedle', limit: 5 })).length).toBe(1)
      expect(
        (await store.searchDocuments({ query: 'UniqueDocumentNeedle', limit: 5 })).length,
      ).toBe(1)
      const sourceHits = await store.searchSourceContentCandidates({
        normalizedQuery: 'alphaTokenNeedle',
        rawTerms: ['alphaTokenNeedle'],
        expandedTerms: [],
        limit: 10,
      })
      expect(sourceHits.candidates.length).toBeGreaterThan(0)

      // Rollback discards TEMP tables without mutating main tables
      const rolledBack = store.beginBulkIndexSession({ replaceCodeGraph: true })
      await rolledBack.removeFiles([f1.path])
      await rolledBack.rollback()
      expect(await store.getFile(f1.path)).toBeDefined()

      // Failing commit() rolls back main tables and drops TEMP tables so subsequent sessions work
      const failing = store.beginBulkIndexSession({ rebuildSearchIndexes: false })
      await failing.writeFiles([
        createFileNode({
          path: 'core:src/never-committed.ts',
          projectRelativePath: 'src/never-committed.ts',
          language: 'typescript',
          contentHash: 'h-fail',
          workspace: 'core',
          content: 'export const x = 1',
        }),
      ])
      await failing.writeReferenceFacts({
        logicalSymbols: [l1, l1],
        declarations: [],
        publicBindings: [],
        localBindings: [],
        steps: [],
        coverage: [],
      })
      await expect(failing.commit()).rejects.toThrow()
      expect(await store.getFile('core:src/never-committed.ts')).toBeUndefined()
      expect(await store.getFile(f1.path)).toBeDefined()

      // Staged document removal cleans document_fts even when rebuildSearchIndexes is false
      const removeDocSession = store.beginBulkIndexSession({ rebuildSearchIndexes: false })
      await removeDocSession.removeDocuments([doc.path])
      await removeDocSession.commit()
      expect(await store.getDocument(doc.path)).toBeUndefined()
      expect(await store.searchDocuments({ query: 'UniqueDocumentNeedle', limit: 5 })).toEqual([])
    } finally {
      await store.close()
    }
  })

  it('rebuilds symbol_fts across multiple keyset-paginated batches (>2000 symbols)', async () => {
    const store = new SQLiteGraphStore(makeTempDir('code-graph-fts-keyset-'))
    await store.open()
    try {
      const file = createFileNode({
        path: 'core:src/many.ts',
        projectRelativePath: 'src/many.ts',
        language: 'typescript',
        contentHash: 'h-many',
        workspace: 'core',
        content: '// many symbols',
      })
      const total = 2050
      const batch1 = []
      const batch2 = []
      for (let i = 0; i < total; i++) {
        const sym = createSymbolNode({
          name: `keysetNeedleSym${String(i).padStart(4, '0')}`,
          kind: SymbolKind.Function,
          filePath: file.path,
          projectRelativePath: file.projectRelativePath,
          line: i + 1,
          column: 0,
        })
        if (i < 1025) batch1.push(sym)
        else batch2.push(sym)
      }

      const session = store.beginBulkIndexSession({ rebuildSearchIndexes: true })
      await session.writeFiles([file])
      await session.writeSymbols(batch1)
      await session.writeSymbols(batch2)
      await session.commit()

      const firstPageHit = await store.searchSymbols({ query: 'keysetNeedleSym0005', limit: 5 })
      const secondPageHit = await store.searchSymbols({ query: 'keysetNeedleSym2045', limit: 5 })
      expect(firstPageHit.some((h) => h.symbol.name === 'keysetNeedleSym0005')).toBe(true)
      expect(secondPageHit.some((h) => h.symbol.name === 'keysetNeedleSym2045')).toBe(true)
    } finally {
      await store.close()
    }
  })
})
