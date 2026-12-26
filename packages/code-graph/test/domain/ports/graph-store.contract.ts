import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { GraphStore, type ReferenceFactsWrite } from '../../../src/domain/ports/graph-store.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { createSpecNode } from '../../../src/domain/value-objects/spec-node.js'
import { createRelation } from '../../../src/domain/value-objects/relation.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import { StoreNotOpenError } from '../../../src/domain/errors/store-not-open-error.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import {
  createLocalBinding,
  createLogicalSymbol,
  createPublicBinding,
  DeclarationOccurrenceForm,
  MemberAccessor,
  MemberDispatch,
  MemberKind,
  SymbolSpace,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { IndexCoverageStatus } from '../../../src/domain/value-objects/index-session.js'
import {
  IndexedInputKind,
  IndexedResourceKind,
} from '../../../src/domain/value-objects/indexed-input-freshness.js'
import { ResolveSymbolReference } from '../../../src/application/use-cases/resolve-symbol-reference.js'

export function graphStoreContractTests(
  name: string,
  createStore: () => GraphStore | Promise<GraphStore>,
  cleanup?: () => Promise<void>,
  options: { readonly supportsReferenceFacts?: boolean } = {},
): void {
  describe(`GraphStore contract: ${name}`, () => {
    let store: GraphStore

    it('throws StoreNotOpenError when not open', async () => {
      const closedStore = await createStore()
      try {
        await expect(closedStore.getAllFiles()).rejects.toThrow(StoreNotOpenError)
      } finally {
        try {
          await closedStore.close()
        } catch {
          // already closed
        }
        if (cleanup) await cleanup()
      }
    })

    describe('when open', () => {
      beforeEach(async () => {
        store = await createStore()
        await store.open()
      })

      afterEach(async () => {
        try {
          await store.close()
        } catch {
          // already closed
        }
        if (cleanup) await cleanup()
      })

      it('attaches only the requested symbol preview fields', async () => {
        const body = ['// above', 'export function previewNeedle() {}', '// below']
        const files = ['lf', 'crlf'].map((name) =>
          createFileNode({
            path: `web:${name}.ts`,
            projectRelativePath: `${name}.ts`,
            language: 'typescript',
            contentHash: `sha256:${name}`,
            workspace: 'web',
            content: body.join(name === 'lf' ? '\n' : '\r\n'),
          }),
        )
        const symbols = files.map((file) =>
          createSymbolNode({
            name: 'previewNeedle',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 2,
            column: 0,
          }),
        )
        await store.bulkLoad({ files, documents: [], symbols, specs: [], relations: [] })
        const query = { query: 'previewNeedle' }

        const neither = await store.searchSymbols(query)
        const snippetOnly = await store.searchSymbols({ ...query, includeSnippet: true })
        const rangeOnly = await store.searchSymbols({ ...query, includePreviewRange: true })
        const both = await store.searchSymbols({
          ...query,
          includeSnippet: true,
          includePreviewRange: true,
        })

        const snippet = body.join('\n')
        expect(neither.map((hit) => Object.keys(hit).sort())).toEqual([
          ['score', 'symbol'],
          ['score', 'symbol'],
        ])
        expect(snippetOnly.map((hit) => [hit.snippet, hit.startLine, hit.endLine])).toEqual([
          [snippet, undefined, undefined],
          [snippet, undefined, undefined],
        ])
        expect(rangeOnly.map((hit) => [hit.snippet, hit.startLine, hit.endLine])).toEqual([
          [undefined, 1, 3],
          [undefined, 1, 3],
        ])
        expect(both.map((hit) => [hit.snippet, hit.startLine, hit.endLine])).toEqual([
          [snippet, 1, 3],
          [snippet, 1, 3],
        ])
        expect(both.map((hit) => hit.symbol.id)).toEqual(neither.map((hit) => hit.symbol.id))
        expect(await store.searchSymbols({ ...query, limit: 1 })).toEqual(neither.slice(0, 1))
        expect(await store.searchSymbols({ ...query, limit: 0 })).toEqual([])
        expect(await store.searchSymbols({ ...query, limit: -1 })).toEqual([])
        const ids = neither.map((hit) => hit.symbol.id)
        expect(ids).toEqual([...ids].sort())
      })

      it('applies filters before the limit', async () => {
        const files = ['src/a.ts', 'src/b.ts', 'src/c.ts'].map((path) =>
          createFileNode({
            path: `web:${path}`,
            projectRelativePath: path,
            language: 'typescript',
            contentHash: `sha256:${path}`,
            workspace: 'web',
          }),
        )
        const symbols = files.map((file) =>
          createSymbolNode({
            name: 'filteredNeedle',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 1,
            column: 0,
          }),
        )
        await store.bulkLoad({ files, documents: [], symbols, specs: [], relations: [] })

        const hits = await store.searchSymbols({
          query: 'filteredNeedle',
          limit: 1,
          excludePaths: ['web:src/a.ts', 'web:src/b.ts'],
        })

        expect(hits.map((hit) => hit.symbol.filePath)).toEqual(['web:src/c.ts'])
      })

      it('breaks spec and document ranking ties by their unique key', async () => {
        // Inserted higher key first, so insertion order cannot satisfy the tie-break.
        const specs = ['web:tie-b', 'web:tie-a'].map((specId) =>
          createSpecNode({
            specId,
            path: `specs/${specId}`,
            title: 'Tie',
            contentHash: 'sha256:tie',
            content: 'tiedneedle',
            workspace: 'web',
          }),
        )
        const documents = ['web:docs/tie-b.md', 'web:docs/tie-a.md'].map((path) =>
          createDocumentNode({
            path,
            projectRelativePath: path.slice('web:'.length),
            contentHash: 'sha256:tie',
            content: 'tiedneedle',
            workspace: 'web',
          }),
        )
        await store.bulkLoad({ files: [], documents, symbols: [], specs, relations: [] })
        await store.rebuildFtsIndexes()
        const query = { query: 'tiedneedle', limit: 1 }

        const specHits = await store.searchSpecs(query)
        const documentHits = await store.searchDocuments(query)

        expect(specHits.map((hit) => hit.spec.specId)).toEqual(['web:tie-a'])
        expect(documentHits.map((hit) => hit.document.path)).toEqual(['web:docs/tie-a.md'])
      })

      it('omits preview fields when the file has no persisted content', async () => {
        const file = createFileNode({
          path: 'web:empty.ts',
          projectRelativePath: 'empty.ts',
          language: 'typescript',
          contentHash: 'sha256:empty',
          workspace: 'web',
        })
        const symbol = createSymbolNode({
          name: 'contentlessNeedle',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        await store.bulkLoad({
          files: [file],
          documents: [],
          symbols: [symbol],
          specs: [],
          relations: [],
        })

        const hits = await store.searchSymbols({
          query: 'contentlessNeedle',
          includeSnippet: true,
          includePreviewRange: true,
        })

        expect(hits.map((hit) => Object.keys(hit).sort())).toEqual([['score', 'symbol']])
      })

      it('upserts and retrieves a file', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        await store.upsertFile(file, [], [])

        const retrieved = await store.getFile('src/main.ts')
        expect(retrieved).toBeDefined()
        expect(retrieved!.path).toBe('src/main.ts')
        expect(retrieved!.language).toBe('typescript')
        expect(retrieved!.category).toBe('source')
      })

      it('persists and retrieves file category', async () => {
        const file = createFileNode({
          path: 'test/main.spec.ts',
          projectRelativePath: 'test/main.spec.ts',
          language: 'typescript',
          contentHash: 'sha256:spec',
          workspace: '/project',
          category: 'test',
        })
        await store.upsertFile(file, [], [])

        const retrieved = await store.getFile('test/main.spec.ts')
        expect(retrieved).toBeDefined()
        expect(retrieved!.category).toBe('test')
      })

      it('upserts and retrieves a document', async () => {
        const document = createDocumentNode({
          path: 'root:docs/guide.md',
          projectRelativePath: 'docs/guide.md',
          contentHash: 'sha256:doc',
          content: '# Guide\n\nHello graph',
          workspace: 'root',
        })

        await store.upsertDocument(document)

        const retrieved = await store.getDocument(document.path)
        expect(retrieved).toBeDefined()
        expect(retrieved!.projectRelativePath).toBe('docs/guide.md')
      })

      it('persists freshness observations with guarded monotonic stale latches', async () => {
        const resource = {
          workspace: 'core',
          resourceKind: IndexedResourceKind.File,
          resourceId: 'core:src/main.ts',
        } as const
        const observation = {
          ...resource,
          inputKind: IndexedInputKind.Filesystem,
          inputLocator: 'src/main.ts',
          indexedContentHash: 'sha256:old',
          lastObservedMtime: 1,
          lastObservedSize: 10,
          generation: 'generation-1',
          stale: false,
        } as const
        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          observations: [observation],
          indexedWorkspaces: ['core'],
          clearGraphStaleLatch: true,
        })

        await store.markIndexedInputsStale([
          {
            ...resource,
            inputKind: observation.inputKind,
            inputLocator: observation.inputLocator,
            expectedIndexedContentHash: observation.indexedContentHash,
            expectedGeneration: 'wrong-generation',
          },
        ])
        expect((await store.getIndexedInputObservations([resource]))[0]?.stale).toBe(false)

        await store.markIndexedInputsStale([
          {
            ...resource,
            inputKind: observation.inputKind,
            inputLocator: observation.inputLocator,
            expectedIndexedContentHash: observation.indexedContentHash,
            expectedGeneration: observation.generation,
          },
        ])
        await store.markWorkspacesAndGraphStaleSinceLastIndex(['core'])
        expect((await store.getIndexedInputObservations([resource]))[0]?.stale).toBe(true)
        expect(await store.getFreshnessLatches(['core'])).toEqual({
          graph: true,
          workspaces: { core: true },
        })

        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          observations: [{ ...observation, generation: 'generation-2' }],
          indexedWorkspaces: ['core'],
          clearGraphStaleLatch: true,
        })
        expect(await store.getFreshnessLatches(['core'])).toEqual({
          graph: false,
          workspaces: { core: false },
        })
      })

      it('removeDocument removes document nodes', async () => {
        const document = createDocumentNode({
          path: 'root:docs/guide.md',
          projectRelativePath: 'docs/guide.md',
          contentHash: 'sha256:doc',
          content: '# Guide\n\nHello graph',
          workspace: 'root',
        })

        await store.upsertDocument(document)
        await store.removeDocument(document.path)

        expect(await store.getDocument(document.path)).toBeUndefined()
      })

      it('upserts a file with symbols and relations', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        const symbol = createSymbolNode({
          name: 'main',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 1,
          column: 0,
          endLine: 4,
          endColumn: 1,
          selectionRange: {
            startLine: 1,
            startColumn: 9,
            endLine: 1,
            endColumn: 13,
          },
        })
        const rel = createRelation({
          source: 'src/main.ts',
          target: symbol.id,
          type: RelationType.Defines,
        })

        await store.upsertFile(file, [symbol], [rel])

        const retrieved = await store.getSymbol(symbol.id)
        expect(retrieved).toBeDefined()
        expect(retrieved!.name).toBe('main')
        expect(retrieved).toMatchObject({
          line: 1,
          column: 0,
          endLine: 4,
          endColumn: 1,
          selectionRange: {
            startLine: 1,
            startColumn: 9,
            endLine: 1,
            endColumn: 13,
          },
        })

        const found = await store.findSymbols({ filePath: 'src/main.ts' })
        expect(found).toHaveLength(1)
        expect(found[0]?.selectionRange).toEqual(symbol.selectionRange)
      })

      it('round-trips symbol construct and selection ranges through bulk load', async () => {
        const file = createFileNode({
          path: 'core:src/ranged.ts',
          projectRelativePath: 'src/ranged.ts',
          language: 'typescript',
          contentHash: 'sha256:ranged',
          workspace: 'core',
        })
        const symbol = createSymbolNode({
          name: 'RangedSymbol',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 3,
          column: 0,
          endLine: 9,
          endColumn: 1,
          selectionRange: {
            startLine: 3,
            startColumn: 6,
            endLine: 3,
            endColumn: 18,
          },
        })

        await store.bulkLoad({ files: [file], symbols: [symbol], specs: [], relations: [] })

        expect(await store.getSymbol(symbol.id)).toEqual(symbol)
      })

      it('queries filtered impact frontiers deterministically without mutating its input', async () => {
        const coreFile = createFileNode({
          path: 'core:src/root.ts',
          projectRelativePath: 'src/root.ts',
          language: 'typescript',
          contentHash: 'sha256:impact-root',
          workspace: 'core',
        })
        const coreNeighborFile = createFileNode({
          path: 'core:src/neighbor.ts',
          projectRelativePath: 'src/neighbor.ts',
          language: 'typescript',
          contentHash: 'sha256:impact-core-neighbor',
          workspace: 'core',
        })
        const webNeighborFile = createFileNode({
          path: 'web:src/neighbor.ts',
          projectRelativePath: 'src/neighbor.ts',
          language: 'typescript',
          contentHash: 'sha256:impact-web-neighbor',
          workspace: 'web',
        })
        const rootSymbol = createSymbolNode({
          name: 'root',
          kind: SymbolKind.Function,
          filePath: coreFile.path,
          line: 1,
          column: 0,
        })
        const coreSymbol = createSymbolNode({
          name: 'coreNeighbor',
          kind: SymbolKind.Function,
          filePath: coreNeighborFile.path,
          line: 1,
          column: 0,
        })
        const webSymbol = createSymbolNode({
          name: 'webNeighbor',
          kind: SymbolKind.Class,
          filePath: webNeighborFile.path,
          line: 1,
          column: 0,
        })
        const rootSpec = createSpecNode({
          specId: 'core:root',
          path: 'specs/root',
          title: 'Root',
          contentHash: 'sha256:impact-root-spec',
          workspace: 'core',
        })
        const coreSpec = createSpecNode({
          specId: 'core:neighbor',
          path: 'specs/neighbor',
          title: 'Core neighbor',
          contentHash: 'sha256:impact-core-spec',
          workspace: 'core',
        })
        const webSpec = createSpecNode({
          specId: 'web:neighbor',
          path: 'specs/neighbor',
          title: 'Web neighbor',
          contentHash: 'sha256:impact-web-spec',
          workspace: 'web',
        })
        const symbolRelations = [
          createRelation({
            source: coreSymbol.id,
            target: rootSymbol.id,
            type: RelationType.Calls,
          }),
          createRelation({ source: webSymbol.id, target: rootSymbol.id, type: RelationType.Calls }),
        ]
        const fileRelations = [
          createRelation({
            source: coreNeighborFile.path,
            target: coreFile.path,
            type: RelationType.Imports,
          }),
          createRelation({
            source: webNeighborFile.path,
            target: coreFile.path,
            type: RelationType.Imports,
          }),
        ]
        const specRelations = [
          createRelation({
            source: coreSpec.specId,
            target: rootSpec.specId,
            type: RelationType.DependsOn,
          }),
          createRelation({
            source: webSpec.specId,
            target: rootSpec.specId,
            type: RelationType.DependsOn,
          }),
        ]

        await store.bulkLoad({
          files: [coreFile, coreNeighborFile, webNeighborFile],
          symbols: [rootSymbol, coreSymbol, webSymbol],
          specs: [rootSpec, coreSpec, webSpec],
          relations: [...symbolRelations, ...fileRelations, ...specRelations],
        })

        const symbolInput = {
          resource: 'symbol' as const,
          frontier: [rootSymbol.id, rootSymbol.id],
          direction: 'upstream' as const,
          depth: 0,
          maxDepth: 3,
          relationTypes: [RelationType.Calls, RelationType.Calls],
        }
        const symbolInputBefore = structuredClone(symbolInput)
        const unfilteredSymbols = await store.queryImpactFrontier(symbolInput)
        expect(unfilteredSymbols).toEqual({
          relations: [...symbolRelations].sort(
            (left, right) =>
              left.source.localeCompare(right.source) ||
              left.type.localeCompare(right.type) ||
              left.target.localeCompare(right.target),
          ),
          symbols: [coreSymbol, webSymbol].sort((left, right) => left.id.localeCompare(right.id)),
          files: [],
          specs: [],
        })
        expect(symbolInput).toEqual(symbolInputBefore)

        const classOnly = await store.queryImpactFrontier({
          ...symbolInput,
          filter: { kinds: [SymbolKind.Class] },
        })
        expect(classOnly.relations).toEqual([symbolRelations[1]])
        expect(classOnly.symbols).toEqual([webSymbol])

        const coreOnly = await store.queryImpactFrontier({
          ...symbolInput,
          filter: { workspaces: ['core', 'web'], excludeWorkspaces: ['web'] },
        })
        expect(coreOnly.relations).toEqual([symbolRelations[0]])
        expect(coreOnly.symbols).toEqual([coreSymbol])

        const excludedWins = await store.queryImpactFrontier({
          ...symbolInput,
          filter: { workspaces: ['web'], excludeWorkspaces: ['web'] },
        })
        expect(excludedWins).toEqual({ relations: [], symbols: [], files: [], specs: [] })

        const fileResult = await store.queryImpactFrontier({
          resource: 'file',
          frontier: [coreFile.path],
          direction: 'upstream',
          depth: 0,
          maxDepth: 3,
          relationTypes: [RelationType.Imports],
          filter: { types: ['files'] },
        })
        expect(fileResult.files).toEqual(
          [coreNeighborFile, webNeighborFile].sort((left, right) =>
            left.path.localeCompare(right.path),
          ),
        )
        expect(fileResult.symbols).toEqual([])
        expect(fileResult.specs).toEqual([])

        const specResult = await store.queryImpactFrontier({
          resource: 'spec',
          frontier: [rootSpec.specId],
          direction: 'upstream',
          depth: 0,
          maxDepth: 3,
          relationTypes: [RelationType.DependsOn],
          filter: { types: ['specs'] },
        })
        expect(specResult.specs).toEqual(
          [coreSpec, webSpec].sort((left, right) => left.specId.localeCompare(right.specId)),
        )
        expect(specResult.symbols).toEqual([])
        expect(specResult.files).toEqual([])

        const unmaterializedSymbols = await store.queryImpactFrontier({
          ...symbolInput,
          filter: { types: ['files'] },
        })
        expect(unmaterializedSymbols.relations).toEqual(unfilteredSymbols.relations)
        expect(unmaterializedSymbols.symbols).toEqual([])

        expect(
          await store.queryImpactFrontier({
            ...symbolInput,
            frontier: [],
          }),
        ).toEqual({ relations: [], symbols: [], files: [], specs: [] })
      })

      it('batches symbols and traversal relations deterministically', async () => {
        const file = createFileNode({
          path: 'core:src/batch.ts',
          projectRelativePath: 'src/batch.ts',
          language: 'typescript',
          contentHash: 'sha256:batch',
          workspace: 'core',
        })
        const symbols = Array.from({ length: 7 }, (_, index) =>
          createSymbolNode({
            name: `symbol${String(index)}`,
            kind: SymbolKind.Function,
            filePath: file.path,
            line: index + 1,
            column: 0,
          }),
        )
        const relationTypes = [
          RelationType.Calls,
          RelationType.Constructs,
          RelationType.UsesType,
          RelationType.Extends,
          RelationType.Implements,
          RelationType.Overrides,
        ] as const
        const relations = relationTypes.map((type, index) =>
          createRelation({ source: symbols[index + 1]!.id, target: symbols[0]!.id, type }),
        )

        await store.bulkLoad({ files: [file], symbols, specs: [], relations })

        expect(
          await store.getSymbolsByIds([
            symbols[2]!.id,
            'unknown-symbol',
            symbols[0]!.id,
            symbols[2]!.id,
          ]),
        ).toEqual([symbols[2], symbols[0]])
        expect(await store.getSymbolsByIds([])).toEqual([])

        const incoming = await store.getIncomingSymbolRelations(
          [symbols[0]!.id, symbols[0]!.id, 'unknown-symbol'],
          relationTypes,
        )
        expect(incoming).toEqual(
          [...relations].sort(
            (left, right) =>
              left.source.localeCompare(right.source) ||
              left.type.localeCompare(right.type) ||
              left.target.localeCompare(right.target),
          ),
        )

        const outgoing = await store.getOutgoingSymbolRelations(
          [symbols[3]!.id, symbols[1]!.id, symbols[3]!.id],
          relationTypes,
        )
        expect(outgoing).toEqual(
          relations
            .filter(
              (relation) =>
                relation.source === symbols[1]!.id || relation.source === symbols[3]!.id,
            )
            .sort(
              (left, right) =>
                left.source.localeCompare(right.source) ||
                left.type.localeCompare(right.type) ||
                left.target.localeCompare(right.target),
            ),
        )
        expect(await store.getIncomingSymbolRelations([], relationTypes)).toEqual([])
        expect(await store.getOutgoingSymbolRelations([symbols[0]!.id], [])).toEqual([])
      })

      it('batches files, documents, and specs deterministically by requested identity', async () => {
        const fileA = createFileNode({
          path: 'core:src/node-a.ts',
          projectRelativePath: 'src/node-a.ts',
          language: 'typescript',
          contentHash: 'sha256:node-a',
          workspace: 'core',
        })
        const fileB = createFileNode({
          path: 'core:src/node-b.ts',
          projectRelativePath: 'src/node-b.ts',
          language: 'typescript',
          contentHash: 'sha256:node-b',
          workspace: 'core',
        })
        const document = createDocumentNode({
          path: 'root:docs/batch.md',
          projectRelativePath: 'docs/batch.md',
          contentHash: 'sha256:batch-doc',
          content: '# Batch',
          workspace: 'root',
        })
        const spec = createSpecNode({
          specId: 'core:core/batch',
          path: 'specs/core/batch',
          title: 'Batch',
          contentHash: 'sha256:batch-spec',
          workspace: 'test',
        })
        const otherSpec = createSpecNode({
          specId: 'core:core/batch-other',
          path: 'specs/core/batch-other',
          title: 'Batch Other',
          contentHash: 'sha256:batch-spec-other',
          workspace: 'test',
        })

        await store.bulkLoad({ files: [fileA, fileB], symbols: [], specs: [], relations: [] })
        await store.upsertDocument(document)
        await store.upsertSpec(spec, [])
        await store.upsertSpec(otherSpec, [])

        expect(
          await store.getFilesByPaths([
            fileB.path,
            'unknown-file',
            fileA.path,
            fileB.path,
            fileB.path,
          ]),
        ).toEqual([fileB, fileA])
        expect(
          await store.getDocumentsByPaths(['unknown-doc', document.path, document.path]),
        ).toEqual([document])
        expect(
          await store.getSpecsByIds([
            otherSpec.specId,
            'unknown-spec',
            spec.specId,
            otherSpec.specId,
          ]),
        ).toEqual([otherSpec, spec])

        expect(await store.getFilesByPaths([])).toEqual([])
        expect(await store.getDocumentsByPaths([])).toEqual([])
        expect(await store.getSpecsByIds([])).toEqual([])
      })

      it('batches file summaries without content and follows exact batch rules', async () => {
        const fileA = createFileNode({
          path: 'core:src/summary-a.ts',
          projectRelativePath: 'src/summary-a.ts',
          language: 'typescript',
          contentHash: 'sha256:summary-a',
          workspace: 'core',
          description: 'Summary A docs',
          content: 'export const summaryA = 1',
        })
        const fileB = createFileNode({
          path: 'core:src/summary-b.ts',
          projectRelativePath: 'src/summary-b.ts',
          language: 'typescript',
          contentHash: 'sha256:summary-b',
          workspace: 'core',
          description: 'Summary B docs',
          content: 'export const summaryB = 2',
          namespace: 'Summary',
          namespaceSeparator: '.',
        })

        await store.bulkLoad({ files: [fileA, fileB], symbols: [], specs: [], relations: [] })

        const summaries = await store.getFileSummariesByPaths([
          fileB.path,
          'unknown-file',
          fileA.path,
          fileB.path,
          fileB.path,
        ])

        expect(summaries.map((summary) => summary.path)).toEqual([fileB.path, fileA.path])
        expect(summaries[0]).toEqual({
          path: fileB.path,
          projectRelativePath: fileB.projectRelativePath,
          language: fileB.language,
          contentHash: fileB.contentHash,
          workspace: fileB.workspace,
          category: fileB.category,
          namespace: 'Summary',
          namespaceSeparator: '.',
        })
        expect(summaries[1]).toEqual({
          path: fileA.path,
          projectRelativePath: fileA.projectRelativePath,
          language: fileA.language,
          contentHash: fileA.contentHash,
          workspace: fileA.workspace,
          category: fileA.category,
        })
        for (const summary of summaries) {
          expect(summary).not.toHaveProperty('content')
          expect(summary).not.toHaveProperty('description')
        }
        expect(await store.getFileSummariesByPaths([])).toEqual([])
      })

      it('stages bounded bulk-session chunks until one commit and deduplicates relations', async () => {
        const file = createFileNode({
          path: 'core:src/bulk.ts',
          projectRelativePath: 'src/bulk.ts',
          language: 'typescript',
          contentHash: 'sha256:bulk',
          workspace: 'core',
          content: 'export function source() { target() }\nexport function target() {}',
        })
        const source = createSymbolNode({
          name: 'source',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 7,
        })
        const target = createSymbolNode({
          name: 'target',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 2,
          column: 7,
        })
        const relation = createRelation({
          source: source.id,
          target: target.id,
          type: RelationType.Calls,
        })
        const progressSteps: string[] = []
        const session = store.beginBulkIndexSession({
          graphFingerprint: 'bulk-fingerprint',
          onProgress: (step) => progressSteps.push(step),
        })
        await session.writeFiles([file])
        await session.writeSymbols([source])
        await session.writeSymbols([target])
        await session.writeRelations([relation])
        await session.writeRelations([relation])

        expect(await store.getFile(file.path)).toBeUndefined()
        await session.commit()

        expect(await store.getFile(file.path)).toEqual(file)
        expect(await store.getCallees(source.id)).toEqual([
          expect.objectContaining({
            source: relation.source,
            target: relation.target,
            type: relation.type,
          }),
        ])
        expect((await store.getStatistics()).graphFingerprint).toBe('bulk-fingerprint')
        expect(progressSteps.filter((step) => step === 'search-indexes')).toHaveLength(1)
      })

      it('discards every staged bulk-session chunk on rollback', async () => {
        const file = createFileNode({
          path: 'core:src/rolled-back.ts',
          projectRelativePath: 'src/rolled-back.ts',
          language: 'typescript',
          contentHash: 'sha256:rollback',
          workspace: 'core',
        })
        const session = store.beginBulkIndexSession()
        await session.writeFiles([file])
        await session.rollback()

        expect(await store.getFile(file.path)).toBeUndefined()
        await expect(session.commit()).rejects.toThrow('already finished')
      })

      it('selects a deterministic declaration mapping for legacy duplicate rows', async () => {
        const logicalA = createLogicalSymbol({
          workspace: 'core',
          surface: 'core:src/duplicate.ts',
          name: 'A',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const logicalB = createLogicalSymbol({
          workspace: 'core',
          surface: 'core:src/duplicate.ts',
          name: 'B',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const declaration = {
          symbolId: 'legacy:physical',
          location: { filePath: 'core:src/duplicate.ts', line: 1, column: 0 },
          kind: SymbolKind.Function,
        }
        await store.replaceReferenceFacts({
          logicalSymbols: [logicalB, logicalA],
          declarations: [
            { logicalSymbolId: logicalB.id, declaration },
            { logicalSymbolId: logicalA.id, declaration },
          ],
          publicBindings: [],
          localBindings: [],
          steps: [],
          coverage: [],
        })
        const firstId = [logicalA.id, logicalB.id].sort()[0]
        expect(await store.findLogicalDeclarationsByDeclarationIds([declaration.symbolId])).toEqual(
          [expect.objectContaining({ logicalSymbolId: firstId })],
        )
        expect(await store.findDeclarations([logicalB.id, logicalA.id])).toHaveLength(2)
      })

      it('atomically replaces scoped coverage without rewriting semantic facts', async () => {
        const file = createFileNode({
          path: 'core:src/covered.ts',
          projectRelativePath: 'src/covered.ts',
          language: 'typescript',
          contentHash: 'hash',
          workspace: 'core',
        })
        const target = createLogicalSymbol({
          workspace: 'core',
          surface: file.path,
          name: 'Covered',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const a = createSpecNode({
          specId: 'core:a',
          path: 'a',
          title: 'A',
          contentHash: 'a',
          workspace: 'core',
        })
        const b = createSpecNode({
          specId: 'core:b',
          path: 'b',
          title: 'B',
          contentHash: 'b',
          workspace: 'core',
        })
        const aFile = createRelation({
          source: a.specId,
          target: file.path,
          type: RelationType.CoversFile,
        })
        const bSymbol = createRelation({
          source: b.specId,
          target: target.id,
          type: RelationType.CoversSymbol,
        })
        const dependency = createRelation({
          source: b.specId,
          target: a.specId,
          type: RelationType.DependsOn,
        })
        const facts: ReferenceFactsWrite = {
          logicalSymbols: [target],
          declarations: [],
          publicBindings: [],
          localBindings: [],
          steps: [],
          coverage: [],
        }
        await store.bulkLoad({ files: [file], symbols: [], specs: [a, b], relations: [] })
        await store.replaceReferenceFacts(facts)
        await store.addRelations([aFile, bSymbol, dependency])
        const previousFacts = await store.getAllReferenceFacts()
        const failed = store.beginBulkIndexSession()
        await failed.replaceSpecCoverage!([a.specId])
        await failed.rollback()
        expect(await store.getCoveredFiles(a.specId)).toHaveLength(1)

        const session = store.beginBulkIndexSession()
        await session.replaceSpecCoverage!([a.specId])
        await session.replaceSpecCoverage!([a.specId])
        await session.writeSpecs([{ ...a, title: 'A updated' }])
        expect(await store.getCoveredFiles(a.specId)).toHaveLength(1)
        await session.commit()
        expect(await store.getCoveredFiles(a.specId)).toEqual([])
        expect(await store.getCoveredSymbols(b.specId)).toEqual([expect.objectContaining(bSymbol)])
        expect(await store.getAllReferenceFacts()).toEqual(previousFacts)
        expect(await store.getSpec(a.specId)).toEqual(
          expect.objectContaining({ title: 'A updated' }),
        )
        expect(await store.getSpecDependencies(b.specId)).toEqual([
          expect.objectContaining(dependency),
        ])

        const empty = store.beginBulkIndexSession()
        await empty.replaceSpecCoverage!([])
        await empty.writeReferenceFacts(facts)
        await empty.commit()
        expect(await store.getCoveredSymbols(b.specId)).toEqual([expect.objectContaining(bSymbol)])

        const prune = store.beginBulkIndexSession()
        await prune.replaceSpecCoverage!([])
        await prune.writeReferenceFacts({ ...facts, logicalSymbols: [] })
        await prune.commit()
        expect(await store.getCoveredSymbols(b.specId)).toEqual([])
      })

      it('validates scoped coverage endpoints and preserves coverage of a retained file identity', async () => {
        const file = createFileNode({
          path: 'core:src/covered-endpoints.ts',
          projectRelativePath: 'src/covered-endpoints.ts',
          language: 'typescript',
          contentHash: 'first',
          workspace: 'core',
        })
        const physicalOnly = createSymbolNode({
          name: 'PhysicalOnly',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const logical = createLogicalSymbol({
          workspace: 'core',
          surface: file.path,
          name: 'Logical',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const scopedSpec = createSpecNode({
          specId: 'core:scoped',
          path: 'scoped',
          title: 'Scoped',
          contentHash: 'scoped',
          workspace: 'core',
        })
        const retainedSpec = createSpecNode({
          specId: 'core:retained',
          path: 'retained',
          title: 'Retained',
          contentHash: 'retained',
          workspace: 'core',
        })
        const retainedCoverage = createRelation({
          source: retainedSpec.specId,
          target: file.path,
          type: RelationType.CoversFile,
        })
        const validCoverage = createRelation({
          source: scopedSpec.specId,
          target: logical.id,
          type: RelationType.CoversSymbol,
        })
        await store.bulkLoad({
          files: [file],
          symbols: [physicalOnly],
          specs: [scopedSpec, retainedSpec],
          relations: [],
        })
        await store.replaceReferenceFacts({
          logicalSymbols: [logical],
          declarations: [],
          publicBindings: [],
          localBindings: [],
          steps: [],
          coverage: [],
        })
        await store.addRelations([retainedCoverage])

        const scoped = store.beginBulkIndexSession()
        await scoped.replaceSpecCoverage!([scopedSpec.specId, 'core:missing-spec'])
        await scoped.writeRelations([
          validCoverage,
          createRelation({
            source: scopedSpec.specId,
            target: physicalOnly.id,
            type: RelationType.CoversSymbol,
          }),
          createRelation({
            source: scopedSpec.specId,
            target: 'logical:missing',
            type: RelationType.CoversSymbol,
          }),
          createRelation({
            source: 'core:missing-spec',
            target: logical.id,
            type: RelationType.CoversSymbol,
          }),
          createRelation({
            source: scopedSpec.specId,
            target: 'core:src/missing.ts',
            type: RelationType.CoversFile,
          }),
        ])
        await scoped.writeRelations([validCoverage])
        await scoped.commit()
        const statistics = await store.getStatistics()
        expect(statistics.relationCounts[RelationType.CoversSymbol]).toBe(1)
        expect(statistics.relationCounts[RelationType.CoversFile]).toBe(1)
        expect(await store.getCoveredSymbols(scopedSpec.specId)).toEqual([
          expect.objectContaining(validCoverage),
        ])
        expect(await store.getCoveredSymbols('core:missing-spec')).toEqual([])

        // The intermediate removal of a file is not a deletion of its final identity.
        const reprocess = store.beginBulkIndexSession()
        await reprocess.replaceSpecCoverage!([scopedSpec.specId])
        await reprocess.removeFiles([file.path])
        await reprocess.writeFiles([{ ...file, contentHash: 'second' }])
        await reprocess.writeRelations([validCoverage])
        await reprocess.commit()
        expect(await store.getFile(file.path)).toEqual(
          expect.objectContaining({ contentHash: 'second' }),
        )
        expect(await store.getCoveredFiles(retainedSpec.specId)).toEqual([
          expect.objectContaining(retainedCoverage),
        ])
        expect(await store.getCoveredSymbols(scopedSpec.specId)).toEqual([
          expect.objectContaining(validCoverage),
        ])
      })

      it('rejects scoped replacement on a compatibility writer before mutation', async () => {
        const session = GraphStore.prototype.beginBulkIndexSession.call(store)
        const spec = createSpecNode({
          specId: 'core:staged',
          path: 'staged',
          title: 'Staged',
          contentHash: 'staged',
          workspace: 'core',
        })
        await session.writeSpecs([spec])
        await expect(session.replaceSpecCoverage!([spec.specId])).rejects.toMatchObject({
          code: 'SCOPED_COVERAGE_UNSUPPORTED',
        })
        await session.rollback()
        expect(await store.getSpec(spec.specId)).toBeUndefined()
      })

      it('returns deterministic filtered pages of source-content candidates', async () => {
        const files = (
          [
            ['core:src/a.ts', 'core'],
            ['core:src/b.ts', 'core'],
            ['excluded:src/c.ts', 'excluded'],
          ] as const
        ).map(([path, workspace]) =>
          createFileNode({
            path,
            projectRelativePath: path.substring(path.indexOf(':') + 1),
            language: 'typescript',
            contentHash: `sha256:${path}`,
            workspace,
            content: 'const needle = true',
          }),
        )
        await store.bulkLoad({ files, symbols: [], specs: [], relations: [] })

        const firstPage = await store.searchSourceContentCandidates({
          normalizedQuery: 'needle',
          rawTerms: ['needle'],
          expandedTerms: [],
          excludeWorkspaces: ['excluded'],
          limit: 1,
        })
        expect(firstPage.candidates.map(({ file }) => file.path)).toEqual(['core:src/a.ts'])
        expect(firstPage.nextCursor).toBe('1')

        const secondPage = await store.searchSourceContentCandidates({
          normalizedQuery: 'needle',
          rawTerms: ['needle'],
          expandedTerms: [],
          excludeWorkspaces: ['excluded'],
          limit: 1,
          cursor: firstPage.nextCursor,
        })
        expect(secondPage.candidates.map(({ file }) => file.path)).toEqual(['core:src/b.ts'])
        expect(secondPage.nextCursor).toBeUndefined()
      })

      it('removeFile removes file, symbols, and relations', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        const symbol = createSymbolNode({
          name: 'main',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 1,
          column: 0,
        })
        await store.upsertFile(
          file,
          [symbol],
          [
            createRelation({
              source: 'src/main.ts',
              target: symbol.id,
              type: RelationType.Defines,
            }),
          ],
        )

        await store.removeFile('src/main.ts')

        expect(await store.getFile('src/main.ts')).toBeUndefined()
        expect(await store.getSymbol(symbol.id)).toBeUndefined()
      })

      it('upsertFile replaces previous data atomically', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:v1',
          workspace: '/project',
        })
        const sym1 = createSymbolNode({
          name: 'old',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 1,
          column: 0,
        })
        await store.upsertFile(file, [sym1], [])

        const fileV2 = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:v2',
          workspace: '/project',
        })
        const sym2 = createSymbolNode({
          name: 'new',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 5,
          column: 0,
        })
        await store.upsertFile(fileV2, [sym2], [])

        expect(await store.getSymbol(sym1.id)).toBeUndefined()
        expect(await store.getSymbol(sym2.id)).toBeDefined()

        const updatedFile = await store.getFile('src/main.ts')
        expect(updatedFile!.contentHash).toBe('sha256:v2')
      })

      const referenceFactsIt = options.supportsReferenceFacts ? it : it.skip
      referenceFactsIt('replaces and batch-queries reference facts deterministically', async () => {
        const primary = createLogicalSymbol({
          workspace: 'code-graph',
          surface: 'src/alpha.ts',
          name: 'Alpha',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const member = createLogicalSymbol({
          workspace: 'code-graph',
          surface: 'src/alpha.ts',
          name: 'run',
          space: SymbolSpace.Value,
          ownerId: primary.id,
          memberSemantics: { kind: MemberKind.Method, dispatch: MemberDispatch.Instance },
        })
        const parallelBinding = createPublicBinding({
          surface: 'code-graph',
          exportedName: 'AlphaAlias',
          space: SymbolSpace.Value,
          targetId: primary.id,
        })
        const directBinding = createPublicBinding({
          surface: 'code-graph',
          exportedName: 'Alpha',
          space: SymbolSpace.Value,
          targetId: primary.id,
        })
        const alternateSurfaceBinding = createPublicBinding({
          surface: 'sdk',
          exportedName: 'Alpha',
          space: SymbolSpace.Value,
          targetId: primary.id,
        })
        const localBinding = createLocalBinding({
          filePath: 'code-graph:src/consumer.ts',
          scopeId: 'module',
          localName: 'Alias',
          space: SymbolSpace.Value,
          targetId: primary.id,
          range: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 8 },
        })
        // Same name and scope at a different range: a shadowing binding stays a distinct row.
        const shadowingBinding = createLocalBinding({
          filePath: 'code-graph:src/consumer.ts',
          scopeId: 'module',
          localName: 'Alias',
          space: SymbolSpace.Value,
          targetId: primary.id,
          range: { startLine: 9, startColumn: 2, endLine: 9, endColumn: 10 },
        })
        expect(shadowingBinding.id).not.toBe(localBinding.id)
        const facts: ReferenceFactsWrite = {
          logicalSymbols: [member, primary],
          declarations: [
            {
              logicalSymbolId: primary.id,
              declaration: {
                symbolId: 'code-graph:src/alpha.ts:class:Alpha:1:0',
                logicalId: primary.id,
                location: {
                  filePath: 'code-graph:src/alpha.ts',
                  line: 1,
                  column: 0,
                  endLine: 3,
                  endColumn: 1,
                },
                kind: SymbolKind.Class,
                form: DeclarationOccurrenceForm.Definition,
                occurrenceForm: DeclarationOccurrenceForm.Definition,
              },
            },
            {
              logicalSymbolId: primary.id,
              declaration: {
                symbolId: 'code-graph:src/alpha.ts:class:Alpha:10:0',
                logicalId: primary.id,
                location: {
                  filePath: 'code-graph:src/alpha.ts',
                  line: 10,
                  column: 0,
                  endLine: 12,
                  endColumn: 1,
                },
                kind: SymbolKind.Class,
                form: DeclarationOccurrenceForm.Definition,
                occurrenceForm: DeclarationOccurrenceForm.Definition,
              },
            },
          ],
          publicBindings: [parallelBinding, alternateSurfaceBinding, directBinding],
          localBindings: [localBinding, shadowingBinding],
          steps: [
            { fromId: parallelBinding.id, toId: primary.id, kind: 'reexport' },
            { fromId: directBinding.id, toId: primary.id, kind: 'export' },
          ],
          coverage: [
            {
              filePath: 'code-graph:src/consumer.ts',
              contentHash: 'sha256:consumer',
              status: IndexCoverageStatus.Indexed,
              reason: undefined,
              capabilities: ['public-bindings'],
            },
            {
              filePath: 'code-graph:src/unsupported.php',
              contentHash: 'sha256:unsupported',
              status: IndexCoverageStatus.Unsupported,
              reason: 'ADAPTER_UNSUPPORTED',
              capabilities: [],
            },
          ],
        }

        await store.replaceReferenceFacts(facts)

        const resolution = await new ResolveSymbolReference(store, async () => ({
          fresh: true,
          complete: true,
          reasonCodes: [],
        })).execute({
          workspace: 'code-graph',
          requested: 'Alpha',
          publicSurface: 'code-graph',
          symbolSpace: SymbolSpace.Value,
        })
        expect(resolution).toEqual({
          request: {
            workspace: 'code-graph',
            requested: 'Alpha',
            publicSurface: 'code-graph',
            symbolSpace: SymbolSpace.Value,
          },
          status: 'resolved',
          reasonCode: null,
          health: { fresh: true, complete: true, reasonCodes: [] },
          target: primary,
          resolvedTarget: {
            kind: 'public-binding',
            logicalSymbol: primary,
            binding: directBinding,
            declarations: facts.declarations.map((entry) => entry.declaration),
            path: [{ fromId: directBinding.id, toId: primary.id, kind: 'export' }],
          },
          candidates: [
            {
              target: primary,
              declarations: facts.declarations.map((entry) => entry.declaration),
              path: [{ fromId: directBinding.id, toId: primary.id, kind: 'export' }],
            },
          ],
          path: [{ fromId: directBinding.id, toId: primary.id, kind: 'export' }],
        })

        expect(
          await store.findLogicalSymbols([
            {
              workspace: 'code-graph',
              surface: 'src/alpha.ts',
              name: 'Alpha',
              space: SymbolSpace.Value,
              ownerId: undefined,
              memberKind: undefined,
              memberDispatch: undefined,
              memberAccessor: undefined,
              nativeKind: undefined,
            },
            {
              workspace: 'code-graph',
              surface: 'src/alpha.ts',
              name: 'run',
              space: SymbolSpace.Value,
              ownerId: primary.id,
              memberKind: MemberKind.Method,
              memberDispatch: MemberDispatch.Instance,
              memberAccessor: undefined,
              nativeKind: undefined,
            },
          ]),
        ).toEqual([primary, member])
        expect(
          (await store.findDeclarations([primary.id])).map((item) => item.declaration.symbolId),
        ).toEqual([
          'code-graph:src/alpha.ts:class:Alpha:1:0',
          'code-graph:src/alpha.ts:class:Alpha:10:0',
        ])
        expect(
          (
            await store.findPublicBindings([
              { surface: 'code-graph', exportedName: 'AlphaAlias', space: SymbolSpace.Value },
              { surface: 'code-graph', exportedName: 'Alpha', space: SymbolSpace.Value },
            ])
          ).map((binding) => binding.exportedName),
        ).toEqual(['Alpha', 'AlphaAlias'])
        expect(
          (
            await store.findPublicBindingsByExportedNames([
              'AlphaAlias',
              'Alpha',
              'AlphaAlias',
              'Missing',
            ])
          ).map((binding) => `${binding.surface}:${binding.exportedName}`),
        ).toEqual(['code-graph:Alpha', 'code-graph:AlphaAlias', 'sdk:Alpha'])
        expect(await store.findPublicBindingsByExportedNames([])).toEqual([])
        expect(
          await store.findLocalBindings([
            {
              filePath: 'code-graph:src/consumer.ts',
              scopeId: 'module',
              localName: 'Alias',
              space: SymbolSpace.Value,
            },
          ]),
        ).toEqual(expect.arrayContaining([localBinding, shadowingBinding]))
        expect(await store.findResolutionSteps([parallelBinding.id])).toEqual([
          { fromId: parallelBinding.id, toId: primary.id, kind: 'reexport' },
        ])
        expect(
          (
            await store.findIndexCoverage([
              'code-graph:src/unsupported.php',
              'code-graph:src/consumer.ts',
            ])
          ).map((coverage) => coverage.filePath),
        ).toEqual(['code-graph:src/consumer.ts', 'code-graph:src/unsupported.php'])
        expect((await store.getAllIndexCoverage()).map((coverage) => coverage.filePath)).toEqual([
          'code-graph:src/consumer.ts',
          'code-graph:src/unsupported.php',
        ])
        const snapshot = await store.getAllReferenceFacts()
        expect(snapshot.logicalSymbols.map((symbol) => symbol.id).sort()).toEqual(
          facts.logicalSymbols.map((symbol) => symbol.id).sort(),
        )
        expect(snapshot.declarations.map((item) => item.declaration.symbolId).sort()).toEqual(
          facts.declarations.map((item) => item.declaration.symbolId).sort(),
        )
        expect(snapshot.publicBindings.map((binding) => binding.id).sort()).toEqual(
          facts.publicBindings.map((binding) => binding.id).sort(),
        )
        expect(snapshot.localBindings).toEqual(facts.localBindings)
        expect(snapshot.steps.map((step) => JSON.stringify(step)).sort()).toEqual(
          facts.steps.map((step) => JSON.stringify(step)).sort(),
        )

        await store.replaceReferenceFacts({ ...facts, logicalSymbols: [member], declarations: [] })
        expect(
          await store.findLogicalSymbols([
            {
              workspace: 'code-graph',
              surface: 'src/alpha.ts',
              name: 'Alpha',
              space: SymbolSpace.Value,
              ownerId: undefined,
              memberKind: undefined,
              memberDispatch: undefined,
              memberAccessor: undefined,
              nativeKind: undefined,
            },
          ]),
        ).toEqual([])
        expect(await store.findDeclarations([primary.id])).toEqual([])
      })

      referenceFactsIt(
        'supports bidirectional logical declaration mapping with duplicates, unknowns, ordering, and empty batches',
        async () => {
          const logicalA = createLogicalSymbol({
            workspace: 'code-graph',
            surface: 'src/alpha.ts',
            name: 'AlphaFunc',
            space: SymbolSpace.Value,
            ownerId: undefined,
            memberSemantics: undefined,
          })
          const logicalB = createLogicalSymbol({
            workspace: 'code-graph',
            surface: 'src/beta.ts',
            name: 'BetaFunc',
            space: SymbolSpace.Value,
            ownerId: undefined,
            memberSemantics: undefined,
          })

          const declA1 = {
            logicalSymbolId: logicalA.id,
            declaration: {
              symbolId: 'code-graph:src/alpha.ts:function:AlphaFunc:1:0',
              logicalId: logicalA.id,
              location: {
                filePath: 'code-graph:src/alpha.ts',
                line: 1,
                column: 0,
                endLine: 1,
                endColumn: 20,
              },
              kind: SymbolKind.Function,
              form: DeclarationOccurrenceForm.Signature,
              occurrenceForm: DeclarationOccurrenceForm.Signature,
            },
          }
          const declA2 = {
            logicalSymbolId: logicalA.id,
            declaration: {
              symbolId: 'code-graph:src/alpha.ts:function:AlphaFunc:3:0',
              logicalId: logicalA.id,
              location: {
                filePath: 'code-graph:src/alpha.ts',
                line: 3,
                column: 0,
                endLine: 5,
                endColumn: 1,
              },
              kind: SymbolKind.Function,
              form: DeclarationOccurrenceForm.Implementation,
              occurrenceForm: DeclarationOccurrenceForm.Implementation,
            },
          }
          const declB1 = {
            logicalSymbolId: logicalB.id,
            declaration: {
              symbolId: 'code-graph:src/beta.ts:function:BetaFunc:10:0',
              logicalId: logicalB.id,
              location: {
                filePath: 'code-graph:src/beta.ts',
                line: 10,
                column: 0,
                endLine: 12,
                endColumn: 1,
              },
              kind: SymbolKind.Function,
              form: DeclarationOccurrenceForm.Definition,
              occurrenceForm: DeclarationOccurrenceForm.Definition,
            },
          }

          await store.replaceReferenceFacts({
            logicalSymbols: [logicalA, logicalB],
            declarations: [declA1, declA2, declB1],
            publicBindings: [],
            localBindings: [],
            steps: [],
            coverage: [],
          })

          // 1. Empty batch
          expect(await store.findDeclarations([])).toEqual([])
          expect(await store.findLogicalDeclarationsByDeclarationIds([])).toEqual([])

          // 2. Forward direction: findDeclarations (by logicalSymbolIds)
          // Preserves requested order: logicalB then logicalA
          const forwardOrdered = await store.findDeclarations([logicalB.id, logicalA.id])
          expect(forwardOrdered.map((item) => item.declaration.symbolId)).toEqual([
            declB1.declaration.symbolId,
            declA1.declaration.symbolId,
            declA2.declaration.symbolId,
          ])
          // Duplicates in input are ignored
          const forwardDeduped = await store.findDeclarations([logicalA.id, logicalA.id])
          expect(forwardDeduped.map((item) => item.declaration.symbolId)).toEqual([
            declA1.declaration.symbolId,
            declA2.declaration.symbolId,
          ])
          // Unknown IDs are omitted
          const forwardUnknown = await store.findDeclarations(['nonexistent:logical', logicalB.id])
          expect(forwardUnknown.map((item) => item.declaration.symbolId)).toEqual([
            declB1.declaration.symbolId,
          ])

          // 3. Reverse direction: findLogicalDeclarationsByDeclarationIds (by declarationSymbolIds)
          // Preserves requested order
          const reverseOrdered = await store.findLogicalDeclarationsByDeclarationIds([
            declB1.declaration.symbolId,
            declA2.declaration.symbolId,
            declA1.declaration.symbolId,
          ])
          expect(reverseOrdered.map((item) => item.declaration.symbolId)).toEqual([
            declB1.declaration.symbolId,
            declA2.declaration.symbolId,
            declA1.declaration.symbolId,
          ])
          expect(reverseOrdered[0]!.declaration.form).toBe(DeclarationOccurrenceForm.Definition)
          expect(reverseOrdered[1]!.declaration.form).toBe(DeclarationOccurrenceForm.Implementation)
          expect(reverseOrdered[2]!.declaration.form).toBe(DeclarationOccurrenceForm.Signature)

          // Duplicates in input are ignored
          const reverseDeduped = await store.findLogicalDeclarationsByDeclarationIds([
            declA1.declaration.symbolId,
            declA1.declaration.symbolId,
          ])
          expect(reverseDeduped).toHaveLength(1)
          expect(reverseDeduped[0]!.declaration.symbolId).toBe(declA1.declaration.symbolId)

          // Unknown IDs are omitted
          const reverseUnknown = await store.findLogicalDeclarationsByDeclarationIds([
            'nonexistent:decl',
            declA2.declaration.symbolId,
          ])
          expect(reverseUnknown.map((item) => item.declaration.symbolId)).toEqual([
            declA2.declaration.symbolId,
          ])
        },
      )

      it('isolates logical symbol coverage from physical declarations and supports batch lookup invariants', async () => {
        const file = createFileNode({
          path: 'root:service.ts',
          projectRelativePath: 'service.ts',
          language: 'typescript',
          contentHash: 'hash',
          workspace: 'root',
        })
        const physicalSymbol = createSymbolNode({
          name: 'Service',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const logicalSymbol = createLogicalSymbol({
          workspace: 'root',
          surface: 'service.ts',
          name: 'Service',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const specService = createSpecNode({
          specId: 'spec:service',
          path: 'specs/service',
          title: 'Service spec',
          contentHash: 'hash:service',
          workspace: 'root',
        })
        const specPhysical = createSpecNode({
          specId: 'spec:physical-leak',
          path: 'specs/physical-leak',
          title: 'Physical spec',
          contentHash: 'hash:physical',
          workspace: 'root',
        })

        await store.bulkLoad({
          files: [file],
          documents: [],
          symbols: [physicalSymbol],
          specs: [specService, specPhysical],
          relations: [],
        })
        if (options.supportsReferenceFacts) {
          await store.replaceReferenceFacts({
            logicalSymbols: [logicalSymbol],
            declarations: [
              {
                logicalSymbolId: logicalSymbol.id,
                declaration: {
                  symbolId: physicalSymbol.id,
                  logicalId: logicalSymbol.id,
                  location: { filePath: file.path, line: 1, column: 0, endLine: 5, endColumn: 1 },
                  kind: SymbolKind.Class,
                  form: DeclarationOccurrenceForm.Definition,
                },
              },
            ],
            publicBindings: [],
            localBindings: [],
            steps: [],
            coverage: [],
          })
        }

        const logicalSpecRelation = createRelation({
          source: 'spec:service',
          target: logicalSymbol.id,
          type: RelationType.CoversSymbol,
        })
        const physicalSpecRelation = createRelation({
          source: 'spec:physical-leak',
          target: physicalSymbol.id,
          type: RelationType.CoversSymbol,
        })

        await store.addRelations([logicalSpecRelation, physicalSpecRelation])

        // Querying for logicalSymbol.id returns only relations targeting logicalSymbol.id
        const logicalCovering = await store.getCoveringSpecsForSymbols([logicalSymbol.id])
        expect(logicalCovering).toEqual([
          expect.objectContaining({ source: 'spec:service', target: logicalSymbol.id }),
        ])
        expect(logicalCovering.some((rel) => rel.target === physicalSymbol.id)).toBe(false)

        // The physical-target relation was rejected rather than persisted under any identity.
        expect(await store.getCoveringSpecsForSymbols([physicalSymbol.id])).toEqual([])
        const relationsByType = await store.getStatistics()
        expect(relationsByType.relationCounts[RelationType.CoversSymbol] ?? 0).toBe(1)

        // Single lookup matches batch lookup
        const singleCovering = await store.getCoveringSpecsForSymbol(logicalSymbol.id)
        expect(singleCovering).toEqual(logicalCovering)

        // Duplicate inputs handled cleanly
        const dedupedCovering = await store.getCoveringSpecsForSymbols([
          logicalSymbol.id,
          logicalSymbol.id,
        ])
        expect(dedupedCovering).toEqual(logicalCovering)

        // Unknown logical IDs return empty array
        expect(await store.getCoveringSpecsForSymbols(['nonexistent:logical:target'])).toEqual([])
        expect(await store.getCoveringSpecsForSymbol('nonexistent:logical:target')).toEqual([])

        // Empty batch returns empty array
        expect(await store.getCoveringSpecsForSymbols([])).toEqual([])
      })

      describe('symbol contracts', () => {
        it('round-trips file description and seven symbol contract fields losslessly', async () => {
          const file = createFileNode({
            path: 'core:src/contracts.ts',
            projectRelativePath: 'src/contracts.ts',
            language: 'typescript',
            contentHash: 'sha256:contracts',
            workspace: 'core',
            description: 'File-level description for contracts.',
          })
          const symbol = createSymbolNode({
            name: 'load',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 3,
            column: 0,
            declarationText: 'async function load(id: string): Promise<Change>',
            returnTypeText: 'Promise<Change>',
            returnTypeSupplement: 'Change',
            throwsText: 'NotFoundError, ValidationError',
            throwsSupplement: 'NotFoundError, ValidationError',
            returnPrincipalLogicalId: 'logical:Change',
            returnPrincipalRequiresUnwrap: true,
          })

          await store.upsertFile(file, [symbol], [])

          expect(await store.getFile(file.path)).toEqual(file)
          expect(await store.getSymbol(symbol.id)).toEqual(symbol)

          await store.bulkLoad({ files: [file], symbols: [symbol], specs: [], relations: [] })
          expect(await store.getFile(file.path)).toEqual(file)
          expect(await store.getSymbol(symbol.id)).toEqual(symbol)
        })

        it('orders findSymbols({ filePath }) by line ASC, column ASC, id ASC', async () => {
          const file = createFileNode({
            path: 'core:src/ordered.ts',
            projectRelativePath: 'src/ordered.ts',
            language: 'typescript',
            contentHash: 'sha256:ordered',
            workspace: 'core',
          })
          const laterLine = createSymbolNode({
            name: 'later',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 10,
            column: 0,
          })
          const sameLineLaterColumn = createSymbolNode({
            name: 'second',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 2,
            column: 8,
          })
          const sameLineEarlierColumn = createSymbolNode({
            name: 'first',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 2,
            column: 0,
          })
          // Same line+column as `first` but different kind → distinct id; id ASC breaks the tie.
          const sameCoordsDifferentKind = createSymbolNode({
            name: 'first',
            kind: SymbolKind.Variable,
            filePath: file.path,
            line: 2,
            column: 0,
          })

          await store.bulkLoad({
            files: [file],
            symbols: [
              laterLine,
              sameLineLaterColumn,
              sameLineEarlierColumn,
              sameCoordsDifferentKind,
            ],
            specs: [],
            relations: [],
          })

          const found = await store.findSymbols({ filePath: file.path })
          expect(found.map((symbol) => symbol.id)).toEqual(
            [sameCoordsDifferentKind, sameLineEarlierColumn, sameLineLaterColumn, laterLine]
              .sort(
                (left, right) =>
                  left.line - right.line ||
                  left.column - right.column ||
                  left.id.localeCompare(right.id),
              )
              .map((symbol) => symbol.id),
          )
          expect(found.map((symbol) => ({ line: symbol.line, column: symbol.column }))).toEqual([
            { line: 2, column: 0 },
            { line: 2, column: 0 },
            { line: 2, column: 8 },
            { line: 10, column: 0 },
          ])
        })

        it('includes RETURNS and THROWS dependents with dependentLogicalId when declared', async () => {
          const file = createFileNode({
            path: 'core:src/deps.ts',
            projectRelativePath: 'src/deps.ts',
            language: 'typescript',
            contentHash: 'sha256:deps',
            workspace: 'core',
          })
          const change = createSymbolNode({
            name: 'Change',
            kind: SymbolKind.Class,
            filePath: file.path,
            line: 1,
            column: 0,
          })
          const notFound = createSymbolNode({
            name: 'NotFoundError',
            kind: SymbolKind.Class,
            filePath: file.path,
            line: 5,
            column: 0,
          })
          const load = createSymbolNode({
            name: 'load',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 10,
            column: 0,
          })
          const boom = createSymbolNode({
            name: 'boom',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 20,
            column: 0,
          })
          const physicalOnly = createSymbolNode({
            name: 'anonymousCaller',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 30,
            column: 0,
          })
          const loadLogical = createLogicalSymbol({
            workspace: 'core',
            surface: file.path,
            name: 'load',
            space: SymbolSpace.Value,
            ownerId: undefined,
            memberSemantics: undefined,
          })

          await store.bulkLoad({
            files: [file],
            symbols: [change, notFound, load, boom, physicalOnly],
            specs: [],
            relations: [
              createRelation({
                source: load.id,
                target: change.id,
                type: RelationType.Returns,
              }),
              createRelation({
                source: boom.id,
                target: notFound.id,
                type: RelationType.Throws,
              }),
              createRelation({
                source: physicalOnly.id,
                target: change.id,
                type: RelationType.Returns,
              }),
            ],
          })
          await store.replaceReferenceFacts({
            logicalSymbols: [loadLogical],
            declarations: [
              {
                logicalSymbolId: loadLogical.id,
                declaration: {
                  symbolId: load.id,
                  logicalId: loadLogical.id,
                  location: {
                    filePath: file.path,
                    line: 10,
                    column: 0,
                    endLine: 15,
                    endColumn: 1,
                  },
                  kind: SymbolKind.Function,
                  form: DeclarationOccurrenceForm.Definition,
                  occurrenceForm: DeclarationOccurrenceForm.Definition,
                },
              },
            ],
            publicBindings: [],
            localBindings: [],
            steps: [],
            coverage: [],
          })

          const incoming = await store.getIncomingSymbolDependencies()
          const returnsToChange = incoming.filter(
            (row) => row.symbol.id === change.id && row.dependentSymbolId === load.id,
          )
          expect(returnsToChange).toEqual([
            expect.objectContaining({
              dependentSymbolId: load.id,
              dependentLogicalId: loadLogical.id,
              dependentFilePath: file.path,
            }),
          ])
          expect(returnsToChange[0]?.symbol).toEqual(change)

          const throwsToNotFound = incoming.filter(
            (row) => row.symbol.id === notFound.id && row.dependentSymbolId === boom.id,
          )
          expect(throwsToNotFound).toHaveLength(1)
          expect(throwsToNotFound[0]?.dependentLogicalId).toBeUndefined()

          const physicalOnlyRow = incoming.find((row) => row.dependentSymbolId === physicalOnly.id)
          expect(physicalOnlyRow).toEqual(
            expect.objectContaining({
              dependentSymbolId: physicalOnly.id,
              dependentLogicalId: undefined,
              dependentFilePath: file.path,
            }),
          )
        })

        it('returns dependent identity across all five dependency relation types', async () => {
          const file = createFileNode({
            path: 'core:src/five-deps.ts',
            projectRelativePath: 'src/five-deps.ts',
            language: 'typescript',
            contentHash: 'sha256:five-deps',
            workspace: 'core',
          })
          const target = createSymbolNode({
            name: 'Target',
            kind: SymbolKind.Class,
            filePath: file.path,
            line: 1,
            column: 0,
          })
          const callers = (
            [
              ['callsDep', RelationType.Calls, 10],
              ['constructsDep', RelationType.Constructs, 20],
              ['usesTypeDep', RelationType.UsesType, 30],
              ['returnsDep', RelationType.Returns, 40],
              ['throwsDep', RelationType.Throws, 50],
            ] as const
          ).map(([name, type, line]) => ({
            type,
            symbol: createSymbolNode({
              name,
              kind: SymbolKind.Function,
              filePath: file.path,
              line,
              column: 0,
            }),
          }))

          await store.bulkLoad({
            files: [file],
            symbols: [target, ...callers.map((entry) => entry.symbol)],
            specs: [],
            relations: callers.map((entry) =>
              createRelation({
                source: entry.symbol.id,
                target: target.id,
                type: entry.type,
              }),
            ),
          })

          const incoming = await store.getIncomingSymbolDependencies()
          const toTarget = incoming.filter((row) => row.symbol.id === target.id)
          expect(toTarget).toHaveLength(5)
          for (const entry of callers) {
            expect(toTarget).toEqual(
              expect.arrayContaining([
                expect.objectContaining({
                  dependentSymbolId: entry.symbol.id,
                  dependentLogicalId: undefined,
                  dependentFilePath: file.path,
                }),
              ]),
            )
          }
        })

        it('persists RETURNS and THROWS relations targeting a public_bindings entry', async () => {
          const file = createFileNode({
            path: 'core:src/pb-endpoints.ts',
            projectRelativePath: 'src/pb-endpoints.ts',
            language: 'typescript',
            contentHash: 'sha256:pb-endpoints',
            workspace: 'core',
          })
          const exported = createSymbolNode({
            name: 'ExportedApi',
            kind: SymbolKind.Class,
            filePath: file.path,
            line: 1,
            column: 0,
          })
          const returnsCaller = createSymbolNode({
            name: 'returnsViaBinding',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 10,
            column: 0,
          })
          const throwsCaller = createSymbolNode({
            name: 'throwsViaBinding',
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 20,
            column: 0,
          })
          const logical = createLogicalSymbol({
            workspace: 'core',
            surface: file.path,
            name: 'ExportedApi',
            space: SymbolSpace.Value,
            ownerId: undefined,
            memberSemantics: undefined,
          })
          const binding = createPublicBinding({
            surface: file.path,
            exportedName: 'ExportedApi',
            space: SymbolSpace.Value,
            targetId: logical.id,
          })

          await store.bulkLoad({
            files: [file],
            symbols: [exported, returnsCaller, throwsCaller],
            specs: [],
            relations: [],
          })
          await store.replaceReferenceFacts({
            logicalSymbols: [logical],
            declarations: [
              {
                logicalSymbolId: logical.id,
                declaration: {
                  symbolId: exported.id,
                  logicalId: logical.id,
                  location: {
                    filePath: file.path,
                    line: 1,
                    column: 0,
                    endLine: 5,
                    endColumn: 1,
                  },
                  kind: SymbolKind.Class,
                  form: DeclarationOccurrenceForm.Definition,
                  occurrenceForm: DeclarationOccurrenceForm.Definition,
                },
              },
            ],
            publicBindings: [binding],
            localBindings: [],
            steps: [],
            coverage: [],
          })

          const returnsRel = createRelation({
            source: returnsCaller.id,
            target: binding.id,
            type: RelationType.Returns,
          })
          const throwsRel = createRelation({
            source: throwsCaller.id,
            target: binding.id,
            type: RelationType.Throws,
          })
          await store.addRelations([returnsRel, throwsRel])

          const outgoing = await store.getOutgoingSymbolRelations(
            [returnsCaller.id, throwsCaller.id],
            [RelationType.Returns, RelationType.Throws],
          )
          expect(outgoing).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                source: returnsCaller.id,
                target: binding.id,
                type: RelationType.Returns,
              }),
              expect.objectContaining({
                source: throwsCaller.id,
                target: binding.id,
                type: RelationType.Throws,
              }),
            ]),
          )
          expect(outgoing).toHaveLength(2)

          const stats = await store.getStatistics()
          expect(stats.relationCounts[RelationType.Returns]).toBeGreaterThanOrEqual(1)
          expect(stats.relationCounts[RelationType.Throws]).toBeGreaterThanOrEqual(1)
        })
      })

      it('finds directly affected importer and symbol-dependent files in one operation', async () => {
        const targetFile = createFileNode({
          path: 'ws:target.ts',
          projectRelativePath: 'target.ts',
          language: 'typescript',
          contentHash: 'target',
          workspace: 'ws',
        })
        const importerFile = createFileNode({
          path: 'ws:importer.ts',
          projectRelativePath: 'importer.ts',
          language: 'typescript',
          contentHash: 'importer',
          workspace: 'ws',
        })
        const callerFile = createFileNode({
          path: 'ws:caller.ts',
          projectRelativePath: 'caller.ts',
          language: 'typescript',
          contentHash: 'caller',
          workspace: 'ws',
        })
        const target = createSymbolNode({
          name: 'target',
          kind: SymbolKind.Function,
          filePath: targetFile.path,
          line: 1,
          column: 0,
        })
        const caller = createSymbolNode({
          name: 'caller',
          kind: SymbolKind.Function,
          filePath: callerFile.path,
          line: 1,
          column: 0,
        })
        await store.upsertFile(targetFile, [target], [])
        await store.upsertFile(
          importerFile,
          [],
          [
            createRelation({
              source: importerFile.path,
              target: targetFile.path,
              type: RelationType.Imports,
            }),
          ],
        )
        await store.upsertFile(
          callerFile,
          [caller],
          [createRelation({ source: caller.id, target: target.id, type: RelationType.Calls })],
        )

        await expect(store.findDirectlyAffectedFiles([targetFile.path])).resolves.toEqual([
          callerFile.path,
          importerFile.path,
        ])
      })

      it('findSymbols by kind', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        const fn = createSymbolNode({
          name: 'doSomething',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 1,
          column: 0,
        })
        const cls = createSymbolNode({
          name: 'MyClass',
          kind: SymbolKind.Class,
          filePath: 'src/main.ts',
          line: 10,
          column: 0,
        })
        await store.upsertFile(file, [fn, cls], [])

        const functions = await store.findSymbols({ kind: SymbolKind.Function })
        expect(functions).toHaveLength(1)
        expect(functions[0]!.name).toBe('doSomething')
      })

      it('distinguishes case-exact symbol lookup from explicit case-insensitive fallback', async () => {
        const file = createFileNode({
          path: 'core:src/change.ts',
          projectRelativePath: 'packages/core/src/change.ts',
          language: 'typescript',
          contentHash: 'sha256:case-lookup',
          workspace: 'core',
        })
        const upper = createSymbolNode({
          name: 'Change',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const lower = createSymbolNode({
          name: 'change',
          kind: SymbolKind.Variable,
          filePath: file.path,
          line: 3,
          column: 0,
        })
        await store.upsertFile(file, [upper, lower], [])

        await expect(store.findSymbols({ name: 'Change', caseSensitive: true })).resolves.toEqual([
          upper,
        ])
        await expect(store.findSymbols({ name: 'CHANGE', caseSensitive: false })).resolves.toEqual([
          upper,
          lower,
        ])
      })

      it('findSymbols filters by category', async () => {
        const sourceFile = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:src',
          workspace: '/project',
          category: 'source',
        })
        const testFile = createFileNode({
          path: 'test/main.spec.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:test',
          workspace: '/project',
          category: 'test',
        })
        const ignoredFile = createFileNode({
          path: 'dist/bundle.js',
          projectRelativePath: '',
          language: 'javascript',
          contentHash: 'sha256:ign',
          workspace: '/project',
          category: 'ignored',
        })
        const srcSym = createSymbolNode({
          name: 'targetFn',
          kind: SymbolKind.Function,
          filePath: sourceFile.path,
          line: 1,
          column: 0,
        })
        const testSym = createSymbolNode({
          name: 'targetFn',
          kind: SymbolKind.Function,
          filePath: testFile.path,
          line: 1,
          column: 0,
        })
        const ignSym = createSymbolNode({
          name: 'targetFn',
          kind: SymbolKind.Function,
          filePath: ignoredFile.path,
          line: 1,
          column: 0,
        })

        await store.upsertFile(sourceFile, [srcSym], [])
        await store.upsertFile(testFile, [testSym], [])
        await store.upsertFile(ignoredFile, [ignSym], [])

        const result = await store.findSymbols({ categories: ['source'] })
        expect(result).toEqual([srcSym])

        const testResult = await store.findSymbols({ categories: ['test'] })
        expect(testResult).toEqual([testSym])
      })

      it('getStatistics returns correct counts', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        const symbol = createSymbolNode({
          name: 'fn',
          kind: SymbolKind.Function,
          filePath: 'src/main.ts',
          line: 1,
          column: 0,
        })
        await store.upsertFile(file, [symbol], [])

        const stats = await store.getStatistics()
        expect(stats.fileCount).toBe(1)
        expect(stats.symbolCount).toBe(1)
        expect(stats.languages).toContain('typescript')
        expect(stats.lastIndexedRef).toBeNull()
        expect(stats.relationCounts[RelationType.Extends]).toBe(0)
        expect(stats.relationCounts[RelationType.Implements]).toBe(0)
        expect(stats.relationCounts[RelationType.Overrides]).toBe(0)
      })

      it('persists and queries CONSTRUCTS and USES_TYPE as symbol dependency relations', async () => {
        const file = createFileNode({
          path: 'src/composition.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:deps',
          workspace: '/project',
        })
        const source = createSymbolNode({
          name: 'createRunner',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const target = createSymbolNode({
          name: 'TemplateExpander',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 5,
          column: 0,
        })

        await store.bulkLoad({
          files: [file],
          symbols: [source, target],
          specs: [],
          relations: [
            createRelation({
              source: source.id,
              target: target.id,
              type: RelationType.Constructs,
            }),
            createRelation({
              source: source.id,
              target: target.id,
              type: RelationType.UsesType,
            }),
          ],
        })

        const callers = await store.getCallers(target.id)
        expect(callers.map((relation) => relation.type).sort()).toEqual([
          RelationType.Constructs,
          RelationType.UsesType,
        ])

        const callees = await store.getCallees(source.id)
        expect(callees.map((relation) => relation.type).sort()).toEqual([
          RelationType.Constructs,
          RelationType.UsesType,
        ])

        const stats = await store.getStatistics()
        expect(stats.relationCounts[RelationType.Constructs]).toBe(1)
        expect(stats.relationCounts[RelationType.UsesType]).toBe(1)
      })

      it('returns incoming EXTENDS relations via getExtenders', async () => {
        const file = createFileNode({
          path: 'src/types.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        const base = createSymbolNode({
          name: 'BaseType',
          kind: SymbolKind.Class,
          filePath: 'src/types.ts',
          line: 1,
          column: 0,
        })
        const child = createSymbolNode({
          name: 'ChildType',
          kind: SymbolKind.Class,
          filePath: 'src/types.ts',
          line: 5,
          column: 0,
        })
        await store.upsertFile(
          file,
          [base, child],
          [
            createRelation({ source: file.path, target: base.id, type: RelationType.Defines }),
            createRelation({ source: file.path, target: child.id, type: RelationType.Defines }),
            createRelation({ source: child.id, target: base.id, type: RelationType.Extends }),
          ],
        )

        const extenders = await store.getExtenders(base.id)
        expect(extenders).toHaveLength(1)
        expect(extenders[0]?.source).toBe(child.id)
      })

      it('returns incoming IMPLEMENTS relations via getImplementors', async () => {
        const file = createFileNode({
          path: 'src/contracts.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:def',
          workspace: '/project',
        })
        const contract = createSymbolNode({
          name: 'Persistable',
          kind: SymbolKind.Interface,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const impl = createSymbolNode({
          name: 'Repo',
          kind: SymbolKind.Class,
          filePath: file.path,
          line: 6,
          column: 0,
        })
        await store.upsertFile(
          file,
          [contract, impl],
          [
            createRelation({ source: file.path, target: contract.id, type: RelationType.Defines }),
            createRelation({ source: file.path, target: impl.id, type: RelationType.Defines }),
            createRelation({ source: impl.id, target: contract.id, type: RelationType.Implements }),
          ],
        )

        const implementors = await store.getImplementors(contract.id)
        expect(implementors).toHaveLength(1)
        expect(implementors[0]?.source).toBe(impl.id)
      })

      it('returns incoming OVERRIDES relations via getOverriders', async () => {
        const file = createFileNode({
          path: 'src/methods.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:ghi',
          workspace: '/project',
        })
        const baseMethod = createSymbolNode({
          name: 'save',
          kind: SymbolKind.Method,
          filePath: file.path,
          line: 2,
          column: 2,
        })
        const childMethod = createSymbolNode({
          name: 'save',
          kind: SymbolKind.Method,
          filePath: file.path,
          line: 8,
          column: 2,
        })
        await store.upsertFile(
          file,
          [baseMethod, childMethod],
          [
            createRelation({
              source: file.path,
              target: baseMethod.id,
              type: RelationType.Defines,
            }),
            createRelation({
              source: file.path,
              target: childMethod.id,
              type: RelationType.Defines,
            }),
            createRelation({
              source: childMethod.id,
              target: baseMethod.id,
              type: RelationType.Overrides,
            }),
          ],
        )

        const overriders = await store.getOverriders(baseMethod.id)
        expect(overriders).toHaveLength(1)
        expect(overriders[0]?.source).toBe(childMethod.id)
      })

      it('lastIndexedRef defaults to null', async () => {
        const stats = await store.getStatistics()
        expect(stats.lastIndexedRef).toBeNull()
      })

      it('graphFingerprint defaults to null', async () => {
        const stats = await store.getStatistics()
        expect(stats.graphFingerprint).toBeNull()
      })

      it('documentCount reports indexed documents separately from files', async () => {
        await store.bulkLoad({
          files: [],
          documents: [
            createDocumentNode({
              path: 'root:docs/guide.md',
              projectRelativePath: 'docs/guide.md',
              contentHash: 'sha256:doc',
              content: '# Guide',
              workspace: 'root',
            }),
          ],
          symbols: [],
          specs: [],
          relations: [],
        })
        const stats = await store.getStatistics()
        expect(stats.documentCount).toBe(1)
        expect(stats.fileCount).toBe(0)
      })

      it('graphFingerprint is set after bulkLoad', async () => {
        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          vcsRef: 'abc1234def',
          graphFingerprint: 'sha256:fp1',
        })
        const stats = await store.getStatistics()
        expect(stats.graphFingerprint).toBe('sha256:fp1')
      })

      it('graphFingerprint is cleared on clear()', async () => {
        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          vcsRef: 'abc1234def',
          graphFingerprint: 'sha256:fp1',
        })
        await store.clear()
        const stats = await store.getStatistics()
        expect(stats.graphFingerprint).toBeNull()
      })

      it('findFilesByProjectRelativePath returns exact matches', async () => {
        const file = createFileNode({
          path: 'core:src/model.ts',
          projectRelativePath: 'packages/core/src/model.ts',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: 'core',
        })
        await store.upsertFile(file, [], [])
        const found = await store.findFilesByProjectRelativePath('packages/core/src/model.ts')
        expect(found).toHaveLength(1)
        expect(found[0]!.path).toBe('core:src/model.ts')
      })

      it('findDocumentsByProjectRelativePath returns exact matches', async () => {
        const document = createDocumentNode({
          path: 'root:docs/guide.md',
          projectRelativePath: 'docs/guide.md',
          contentHash: 'sha256:doc',
          content: '# Guide\n\nHello graph',
          workspace: 'root',
        })
        await store.upsertDocument(document)
        const found = await store.findDocumentsByProjectRelativePath('docs/guide.md')
        expect(found).toHaveLength(1)
        expect(found[0]!.path).toBe('root:docs/guide.md')
      })

      it('findFilesByProjectRelativePath returns empty for no match', async () => {
        const found = await store.findFilesByProjectRelativePath('nonexistent/path.ts')
        expect(found).toHaveLength(0)
      })

      it('findFilesByProjectRelativePath returns multiple files across workspaces', async () => {
        const file1 = createFileNode({
          path: 'core:src/model.ts',
          projectRelativePath: 'packages/core/src/model.ts',
          language: 'typescript',
          contentHash: 'sha256:1',
          workspace: 'core',
        })
        const file2 = createFileNode({
          path: 'cli:src/model.ts',
          projectRelativePath: 'packages/core/src/model.ts',
          language: 'typescript',
          contentHash: 'sha256:2',
          workspace: 'cli',
        })
        await store.upsertFile(file1, [], [])
        await store.upsertFile(file2, [], [])
        const found = await store.findFilesByProjectRelativePath('packages/core/src/model.ts')
        expect(found).toHaveLength(2)
      })

      it('getFile returns projectRelativePath', async () => {
        const file = createFileNode({
          path: 'core:src/model.ts',
          projectRelativePath: 'packages/core/src/model.ts',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: 'core',
        })
        await store.upsertFile(file, [], [])
        const retrieved = await store.getFile('core:src/model.ts')
        expect(retrieved).toBeDefined()
        expect(retrieved!.projectRelativePath).toBe('packages/core/src/model.ts')
      })

      it('lastIndexedRef is set after bulkLoad with vcsRef', async () => {
        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          vcsRef: 'abc1234def',
        })
        const stats = await store.getStatistics()
        expect(stats.lastIndexedRef).toBe('abc1234def')
      })

      it('lastIndexedRef is cleared on clear()', async () => {
        await store.bulkLoad({
          files: [],
          symbols: [],
          specs: [],
          relations: [],
          vcsRef: 'abc1234def',
        })
        await store.clear()
        const stats = await store.getStatistics()
        expect(stats.lastIndexedRef).toBeNull()
      })

      it('clear removes everything', async () => {
        const file = createFileNode({
          path: 'src/main.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:abc',
          workspace: '/project',
        })
        await store.upsertFile(file, [], [])
        await store.clear()

        const stats = await store.getStatistics()
        expect(stats.fileCount).toBe(0)
        expect(stats.symbolCount).toBe(0)
      })

      it('getAllFiles returns all files', async () => {
        const file1 = createFileNode({
          path: 'a.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:1',
          workspace: '/project',
        })
        const file2 = createFileNode({
          path: 'b.ts',
          projectRelativePath: '',
          language: 'typescript',
          contentHash: 'sha256:2',
          workspace: '/project',
        })
        await store.upsertFile(file1, [], [])
        await store.upsertFile(file2, [], [])

        const all = await store.getAllFiles()
        expect(all).toHaveLength(2)
      })

      it('getAllDocuments returns all documents', async () => {
        await store.upsertDocument(
          createDocumentNode({
            path: 'root:docs/a.md',
            projectRelativePath: 'docs/a.md',
            contentHash: 'sha256:a',
            content: 'alpha',
            workspace: 'root',
          }),
        )
        await store.upsertDocument(
          createDocumentNode({
            path: 'root:docs/b.md',
            projectRelativePath: 'docs/b.md',
            contentHash: 'sha256:b',
            content: 'beta',
            workspace: 'root',
          }),
        )

        const all = await store.getAllDocuments()
        expect(all).toHaveLength(2)
      })

      it('upserts and retrieves spec nodes with dependencies', async () => {
        const spec1 = createSpecNode({
          specId: 'core:core/config',
          path: 'specs/core/config',
          title: 'Config',
          contentHash: 'sha256:a',
          workspace: 'test',
        })
        const spec2 = createSpecNode({
          specId: 'core:core/change',
          path: 'specs/core/change',
          title: 'Change',
          contentHash: 'sha256:b',
          dependsOn: ['core:core/config'],
          workspace: 'test',
        })
        await store.upsertSpec(spec1, [])
        await store.upsertSpec(spec2, [
          createRelation({
            source: 'core:core/change',
            target: 'core:core/config',
            type: RelationType.DependsOn,
          }),
        ])

        const retrieved = await store.getSpec('core:core/change')
        expect(retrieved).toBeDefined()
        expect(retrieved!.title).toBe('Change')

        const deps = await store.getSpecDependencies('core:core/change')
        expect(deps).toHaveLength(1)
        expect(deps[0]!.target).toBe('core:core/config')

        const dependents = await store.getSpecDependents('core:core/config')
        expect(dependents).toHaveLength(1)
        expect(dependents[0]!.source).toBe('core:core/change')

        const coveredFile = createFileNode({
          path: 'core:src/config.ts',
          projectRelativePath: 'src/config.ts',
          workspace: 'core',
          language: 'typescript',
          contentHash: 'config',
        })
        const coverage = createRelation({
          source: spec1.specId,
          target: coveredFile.path,
          type: RelationType.CoversFile,
        })
        const outgoingDependency = createRelation({
          source: spec1.specId,
          target: spec2.specId,
          type: RelationType.DependsOn,
        })
        await store.upsertFile(coveredFile, [], [])
        await store.addRelations([coverage, outgoingDependency])
        await store.upsertSpec(spec1, [])
        expect(await store.getSpecDependents(spec1.specId)).toHaveLength(1)
        expect(await store.getSpecDependencies(spec2.specId)).toHaveLength(1)
        expect(await store.getSpecDependencies(spec1.specId)).toEqual([])
        expect(await store.getCoveredFiles(spec1.specId)).toEqual([
          expect.objectContaining(coverage),
        ])
        await store.removeSpec(spec1.specId)
        expect(await store.getSpecDependencies(spec2.specId)).toEqual([])
        expect(await store.getCoveredFiles(spec1.specId)).toEqual([])
      })

      it('persists and retrieves relation metadata', async () => {
        const spec = createSpecNode({
          specId: 'core:auth',
          path: 'specs/auth',
          title: 'Auth',
          contentHash: 'sha256:a',
          workspace: 'test',
        })
        const symbol = createSymbolNode({
          name: 'login',
          kind: SymbolKind.Function,
          filePath: 'src/auth.ts',
          line: 1,
          column: 0,
        })
        const metadata = { origin: 'implementation-link' }
        const logicalSymbol = createLogicalSymbol({
          workspace: 'test',
          surface: 'src/auth.ts',
          name: 'login',
          space: SymbolSpace.Value,
          ownerId: undefined,
          memberSemantics: undefined,
        })
        const rel = createRelation({
          source: spec.specId,
          target: logicalSymbol.id,
          type: RelationType.CoversSymbol,
          metadata,
        })

        // Use bulkLoad to ensure nodes exist before relation
        await store.bulkLoad({
          files: [
            createFileNode({
              path: 'src/auth.ts',
              projectRelativePath: '',
              language: 'typescript',
              contentHash: 'sha256:b',
              workspace: 'test',
            }),
          ],
          symbols: [symbol],
          specs: [spec],
          relations: [],
        })
        await store.replaceReferenceFacts({
          logicalSymbols: [logicalSymbol],
          declarations: [
            {
              logicalSymbolId: logicalSymbol.id,
              declaration: {
                logicalId: logicalSymbol.id,
                symbolId: symbol.id,
                location: {
                  filePath: symbol.filePath,
                  line: 1,
                  column: 0,
                  endLine: 1,
                  endColumn: 0,
                },
                kind: symbol.kind,
              },
            },
          ],
          publicBindings: [],
          localBindings: [],
          steps: [],
          coverage: [],
        })
        await store.addRelations([rel])

        const retrieved = await store.getCoveredSymbols(spec.specId)
        expect(retrieved).toHaveLength(1)
        expect(retrieved[0]!.metadata).toEqual(metadata)
        expect(retrieved[0]!.metadata).not.toHaveProperty('stale')
      })

      it('keeps a physical-only declaration retrievable without inventing a logical mapping', async () => {
        const physicalOnly = createSymbolNode({
          name: '<anonymous>',
          kind: SymbolKind.Function,
          filePath: 'src/physical.ts',
          line: 3,
          column: 2,
        })
        await store.upsertFile(
          createFileNode({
            path: 'src/physical.ts',
            projectRelativePath: 'src/physical.ts',
            language: 'typescript',
            contentHash: 'sha256:physical',
            workspace: 'test',
          }),
          [physicalOnly],
          [],
        )

        expect((await store.getSymbol(physicalOnly.id))?.id).toBe(physicalOnly.id)
        expect(await store.findLogicalDeclarationsByDeclarationIds([physicalOnly.id])).toEqual([])
        expect((await store.getAllReferenceFacts()).declarations).toEqual([])
      })

      it('batch-queries covering specs for files and symbols deterministically', async () => {
        const files = ['root:a.ts', 'root:b.ts'].map((path) =>
          createFileNode({
            path,
            projectRelativePath: path.slice('root:'.length),
            language: 'typescript',
            contentHash: `hash:${path}`,
            workspace: 'root',
          }),
        )
        const symbols = files.map((file, index) =>
          createSymbolNode({
            name: `symbol${String(index)}`,
            kind: SymbolKind.Function,
            filePath: file.path,
            line: 1,
            column: 0,
          }),
        )
        const specs = ['spec:z', 'spec:a'].map((specId) =>
          createSpecNode({
            specId,
            path: `specs/${specId}`,
            title: specId,
            contentHash: `hash:${specId}`,
            workspace: 'root',
          }),
        )
        const logicalSymbols = symbols.map((symbol, index) =>
          createLogicalSymbol({
            workspace: 'root',
            surface: files[index]!.path,
            name: symbol.name,
            space: SymbolSpace.Value,
            ownerId: undefined,
            memberSemantics: undefined,
          }),
        )
        await store.bulkLoad({
          files,
          symbols,
          specs,
          relations: [
            createRelation({
              source: 'spec:z',
              target: files[1]!.path,
              type: RelationType.CoversFile,
            }),
            createRelation({
              source: 'spec:a',
              target: files[0]!.path,
              type: RelationType.CoversFile,
            }),
          ],
        })
        await store.replaceReferenceFacts({
          logicalSymbols,
          declarations: symbols.map((symbol, index) => ({
            logicalSymbolId: logicalSymbols[index]!.id,
            declaration: {
              logicalId: logicalSymbols[index]!.id,
              symbolId: symbol.id,
              location: {
                filePath: symbol.filePath,
                line: 1,
                column: 0,
                endLine: 1,
                endColumn: 0,
              },
              kind: symbol.kind,
            },
          })),
          publicBindings: [],
          localBindings: [],
          steps: [],
          coverage: [],
        })
        await store.addRelations([
          createRelation({
            source: 'spec:z',
            target: files[1]!.path,
            type: RelationType.CoversFile,
          }),
          createRelation({
            source: 'spec:a',
            target: files[0]!.path,
            type: RelationType.CoversFile,
          }),
          createRelation({
            source: 'spec:z',
            target: logicalSymbols[0]!.id,
            type: RelationType.CoversSymbol,
          }),
          createRelation({
            source: 'spec:a',
            target: logicalSymbols[1]!.id,
            type: RelationType.CoversSymbol,
          }),
        ])

        expect(await store.getCoveringSpecsForFiles(files.map((file) => file.path))).toEqual([
          expect.objectContaining({ source: 'spec:a', target: 'root:a.ts' }),
          expect.objectContaining({ source: 'spec:z', target: 'root:b.ts' }),
        ])
        expect(
          await store.getCoveringSpecsForSymbols(logicalSymbols.map((symbol) => symbol.id)),
        ).toEqual([
          expect.objectContaining({ source: 'spec:a', target: logicalSymbols[1]!.id }),
          expect.objectContaining({ source: 'spec:z', target: logicalSymbols[0]!.id }),
        ])
        expect(await store.getCoveringSpecsForFiles([])).toEqual([])
        expect(await store.getCoveringSpecsForSymbols([])).toEqual([])
      })

      it('ranks exact symbol, spec, and document matches first', async () => {
        const file = createFileNode({
          path: 'core:src/change.ts',
          projectRelativePath: 'packages/core/src/change.ts',
          language: 'typescript',
          contentHash: 'sha256:file',
          workspace: 'core',
        })
        const exactSymbol = createSymbolNode({
          name: 'invalidate',
          kind: SymbolKind.Method,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const fuzzySymbol = createSymbolNode({
          name: 'invalidateLater',
          kind: SymbolKind.Method,
          filePath: file.path,
          line: 2,
          column: 0,
        })
        const exactSpec = createSpecNode({
          specId: 'core:change',
          path: 'change',
          title: 'Change',
          description: 'Handles invalidation',
          contentHash: 'sha256:spec1',
          content: 'change spec content',
          workspace: 'core',
        })
        const fuzzySpec = createSpecNode({
          specId: 'core:change-log',
          path: 'change-log',
          title: 'Change log',
          description: 'Mentions core:change',
          contentHash: 'sha256:spec2',
          content: 'core:change appears here too',
          workspace: 'core',
        })
        const exactDocument = createDocumentNode({
          path: 'root:docs/change.md',
          projectRelativePath: 'docs/change.md',
          contentHash: 'sha256:doc1',
          content: 'Change guide',
          workspace: 'root',
        })
        const fuzzyDocument = createDocumentNode({
          path: 'root:docs/change-log.md',
          projectRelativePath: 'docs/change-log.md',
          contentHash: 'sha256:doc2',
          content: 'This references docs/change.md',
          workspace: 'root',
        })

        await store.bulkLoad({
          files: [file],
          documents: [exactDocument, fuzzyDocument],
          symbols: [exactSymbol, fuzzySymbol],
          specs: [exactSpec, fuzzySpec],
          relations: [],
        })

        const symbolHits = await store.searchSymbols({ query: 'invalidate' })
        const specHits = await store.searchSpecs({ query: 'core:change' })
        const documentHits = await store.searchDocuments({ query: 'docs/change.md' })

        expect(symbolHits[0]?.symbol.id).toBe(exactSymbol.id)
        expect(symbolHits[0]).not.toHaveProperty('snippet')
        expect(specHits[0]?.spec.specId).toBe(exactSpec.specId)
        expect(specHits[0]?.snippet).toBeDefined()
        expect(documentHits[0]?.document.path).toBe(exactDocument.path)
        expect(documentHits[0]?.snippet).toBeDefined()
      })

      it('honours document filePattern before the result limit', async () => {
        const matching = createDocumentNode({
          path: 'root:docs/cli/search.md',
          projectRelativePath: 'docs/cli/search.md',
          contentHash: 'sha256:doc-cli',
          content: 'documentNeedle',
          workspace: 'root',
        })
        const unmatched = createDocumentNode({
          path: 'root:docs/guide/search.md',
          projectRelativePath: 'docs/guide/search.md',
          contentHash: 'sha256:doc-guide',
          content: 'documentNeedle documentNeedle documentNeedle',
          workspace: 'root',
        })
        await store.bulkLoad({
          files: [],
          documents: [matching, unmatched],
          symbols: [],
          specs: [],
          relations: [],
        })

        const hits = await store.searchDocuments({
          query: 'documentNeedle',
          filePattern: 'docs/cli/*',
          limit: 1,
        })

        expect(hits.map((hit) => hit.document.path)).toEqual([matching.path])
      })

      it('honours symbol filePattern on projectRelativePath before the result limit', async () => {
        const sdkFile = createFileNode({
          path: 'sdk:src/a.ts',
          projectRelativePath: 'packages/sdk/src/a.ts',
          language: 'typescript',
          contentHash: 'sha256:sdk-a',
          workspace: 'sdk',
          content: 'export function sdkNeedle() {}',
        })
        const cliFile = createFileNode({
          path: 'cli:src/b.ts',
          projectRelativePath: 'packages/cli/src/b.ts',
          language: 'typescript',
          contentHash: 'sha256:cli-b',
          workspace: 'cli',
          content: 'export function sdkNeedle() {}',
        })
        const sdkSymbol = createSymbolNode({
          name: 'sdkNeedle',
          kind: SymbolKind.Function,
          filePath: sdkFile.path,
          projectRelativePath: sdkFile.projectRelativePath,
          line: 1,
          column: 16,
        })
        const cliSymbol = createSymbolNode({
          name: 'sdkNeedle',
          kind: SymbolKind.Function,
          filePath: cliFile.path,
          projectRelativePath: cliFile.projectRelativePath,
          line: 1,
          column: 16,
        })
        await store.bulkLoad({
          files: [sdkFile, cliFile],
          documents: [],
          symbols: [sdkSymbol, cliSymbol],
          specs: [],
          relations: [],
        })

        const hits = await store.searchSymbols({
          query: 'sdkNeedle',
          filePattern: 'packages/sdk/**',
          limit: 1,
        })

        expect(hits.map((hit) => hit.symbol.filePath)).toEqual([sdkFile.path])
      })

      it('honours source-content filePattern on projectRelativePath before the result limit', async () => {
        const sdkFile = createFileNode({
          path: 'sdk:src/a.ts',
          projectRelativePath: 'packages/sdk/src/a.ts',
          language: 'typescript',
          contentHash: 'sha256:sdk-a',
          workspace: 'sdk',
          content: 'implementation review sdk',
        })
        const cliFile = createFileNode({
          path: 'cli:src/b.ts',
          projectRelativePath: 'packages/cli/src/b.ts',
          language: 'typescript',
          contentHash: 'sha256:cli-b',
          workspace: 'cli',
          content: 'implementation review cli implementation review cli',
        })
        await store.bulkLoad({
          files: [sdkFile, cliFile],
          documents: [],
          symbols: [],
          specs: [],
          relations: [],
        })

        const page = await store.searchSourceContentCandidates({
          normalizedQuery: 'implementation review',
          rawTerms: ['implementation', 'review'],
          expandedTerms: ['implementation', 'review'],
          filePattern: 'packages/sdk/**',
          limit: 1,
        })

        expect(page.candidates.map(({ file }) => file.path)).toEqual([sdkFile.path])
      })

      it('matches filePattern metacharacters literally across candidate pages', async () => {
        const fileAt = (projectRelativePath: string) =>
          createFileNode({
            path: `web:${projectRelativePath}`,
            projectRelativePath,
            language: 'typescript',
            contentHash: `sha256:${projectRelativePath}`,
            workspace: 'web',
            content: 'literalNeedle',
          })
        const wanted = [
          'app/(a+b)/[id]/100%_1.ts',
          'app/(a+b)/[id]/100%_2.ts',
          'app/(a+b)/[id]/100%_3.ts',
        ]
        const unwanted = ['app/ab/i/100x_1.ts', 'app/(a+b)/[id]/100xx2.ts']
        await store.bulkLoad({
          files: [...unwanted, ...wanted].map(fileAt),
          documents: [],
          symbols: [],
          specs: [],
          relations: [],
        })

        const seen: string[] = []
        const sizes: number[] = []
        let cursor: string | undefined
        do {
          const page = await store.searchSourceContentCandidates({
            normalizedQuery: 'literalneedle',
            rawTerms: ['literalneedle'],
            expandedTerms: ['literalneedle'],
            filePattern: 'app/(a+b)/[id]/100%_*',
            limit: 2,
            ...(cursor !== undefined ? { cursor } : {}),
          })
          seen.push(...page.candidates.map(({ file }) => file.projectRelativePath))
          sizes.push(page.candidates.length)
          cursor = page.nextCursor
        } while (cursor !== undefined)

        expect([...seen].sort()).toEqual(wanted)
        expect(sizes).toEqual([2, 1])
      })

      it('applies the literal filePattern rule to symbols and documents', async () => {
        const symbolAt = (projectRelativePath: string) =>
          createSymbolNode({
            name: 'literalNeedle',
            kind: SymbolKind.Function,
            filePath: `web:${projectRelativePath}`,
            projectRelativePath,
            line: 1,
            column: 0,
          })
        const documentAt = (projectRelativePath: string) =>
          createDocumentNode({
            path: `web:${projectRelativePath}`,
            projectRelativePath,
            contentHash: `sha256:${projectRelativePath}`,
            content: 'literalNeedle',
            workspace: 'web',
          })
        const paths = ['app/(auth)/a', 'app/auth/a']
        await store.bulkLoad({
          files: paths.map((path) =>
            createFileNode({
              path: `web:${path}.ts`,
              projectRelativePath: `${path}.ts`,
              language: 'typescript',
              contentHash: `sha256:${path}`,
              workspace: 'web',
            }),
          ),
          symbols: paths.map((path) => symbolAt(`${path}.ts`)),
          documents: paths.map((path) => documentAt(`${path}.md`)),
          specs: [],
          relations: [],
        })

        const symbols = await store.searchSymbols({
          query: 'literalNeedle',
          filePattern: 'app/(auth)/*',
        })
        const documents = await store.searchDocuments({
          query: 'literalNeedle',
          filePattern: 'app/(auth)/a.md',
        })

        expect(symbols.map((hit) => hit.symbol.projectRelativePath)).toEqual(['app/(auth)/a.ts'])
        expect(documents.map((hit) => hit.document.projectRelativePath)).toEqual([
          'app/(auth)/a.md',
        ])
      })

      it('fills the source-content page after filtering projectRelativePath matches', async () => {
        const files = [
          ...Array.from({ length: 3 }, (_, index) =>
            createFileNode({
              path: `cli:src/b${index}.ts`,
              projectRelativePath: `packages/cli/src/b${index}.ts`,
              language: 'typescript',
              contentHash: `sha256:cli-${index}`,
              workspace: 'cli',
              content: 'implementation review cli',
            }),
          ),
          ...Array.from({ length: 2 }, (_, index) =>
            createFileNode({
              path: `sdk:src/a${index}.ts`,
              projectRelativePath: `packages/sdk/src/a${index}.ts`,
              language: 'typescript',
              contentHash: `sha256:sdk-${index}`,
              workspace: 'sdk',
              content: 'implementation review sdk',
            }),
          ),
        ]
        await store.bulkLoad({
          files,
          documents: [],
          symbols: [],
          specs: [],
          relations: [],
        })

        const page = await store.searchSourceContentCandidates({
          normalizedQuery: 'implementation review',
          rawTerms: ['implementation', 'review'],
          expandedTerms: ['implementation', 'review'],
          filePattern: 'packages/sdk/**',
          limit: 2,
        })

        expect(page.candidates).toHaveLength(2)
        expect(page.candidates.every(({ file }) => file.path.startsWith('sdk:'))).toBe(true)
      })

      it('expands specd-shaped tokens and prefers identity hits over content-only hits', async () => {
        const specIdentity = createSpecNode({
          specId: 'core:change',
          path: 'change',
          title: 'Change',
          description: 'Identity target',
          contentHash: 'sha256:spec-identity',
          content: 'Implements change workflow',
          workspace: 'core',
        })
        const specContentOnly = createSpecNode({
          specId: 'core:workflow-history',
          path: 'workflow-history',
          title: 'Workflow history',
          description: 'Discusses core change semantics',
          contentHash: 'sha256:spec-content',
          content: 'core change core change core change',
          workspace: 'core',
        })

        await store.bulkLoad({
          files: [],
          documents: [],
          symbols: [],
          specs: [specIdentity, specContentOnly],
          relations: [],
        })

        const hits = await store.searchSpecs({ query: 'core:change' })
        expect(hits[0]?.spec.specId).toBe(specIdentity.specId)
      })

      it('expands CamelCase symbol queries and prefers declared names over comments', async () => {
        const file = createFileNode({
          path: 'core:src/archive-change.ts',
          projectRelativePath: 'packages/core/src/archive-change.ts',
          language: 'typescript',
          contentHash: 'sha256:camel-file',
          content: 'export function ArchiveChange() {}\nexport function fallback() {}',
          workspace: 'core',
        })
        const declared = createSymbolNode({
          name: 'ArchiveChange',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const commentOnly = createSymbolNode({
          name: 'fallback',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 2,
          column: 0,
          comment: 'archive change archive change archive change',
        })

        await store.bulkLoad({
          files: [file],
          documents: [],
          symbols: [declared, commentOnly],
          specs: [],
          relations: [],
        })

        const hits = await store.searchSymbols({ query: 'ArchiveChange' })
        expect(hits[0]?.symbol.id).toBe(declared.id)
      })

      it('orders token strength as exact before prefix before suffix before substring', async () => {
        const file = createFileNode({
          path: 'core:src/repository.ts',
          projectRelativePath: 'packages/core/src/repository.ts',
          language: 'typescript',
          contentHash: 'sha256:token-strength',
          content: [
            'export function change() {}',
            'export function changeLog() {}',
            'export function prechange() {}',
            'export function exchangeRate() {}',
          ].join('\n'),
          workspace: 'core',
        })
        const exact = createSymbolNode({
          name: 'change',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 1,
          column: 0,
        })
        const prefix = createSymbolNode({
          name: 'changeLog',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 2,
          column: 0,
        })
        const suffix = createSymbolNode({
          name: 'prechange',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 3,
          column: 0,
        })
        const substring = createSymbolNode({
          name: 'exchangeRate',
          kind: SymbolKind.Function,
          filePath: file.path,
          line: 4,
          column: 0,
        })

        await store.bulkLoad({
          files: [file],
          documents: [],
          symbols: [exact, prefix, suffix, substring],
          specs: [],
          relations: [],
        })

        const hits = await store.searchSymbols({ query: 'change' })
        expect(hits[0]?.symbol.id).toBe(exact.id)
        expect(hits[1]?.symbol.id).toBe(prefix.id)
        expect(hits[2]?.symbol.id).toBe(suffix.id)
        expect(hits[3]?.symbol.id).toBe(substring.id)
      })

      it('prefers real identity components over arbitrary substrings', async () => {
        const componentSpec = createSpecNode({
          specId: 'core:change',
          path: 'change',
          title: 'Change',
          description: 'Core change target',
          contentHash: 'sha256:component',
          content: 'Implements core change flow',
          workspace: 'core',
        })
        const substringSpec = createSpecNode({
          specId: 'core:scorekeeper',
          path: 'scorekeeper',
          title: 'Scorekeeper',
          description: 'Contains core only as substring',
          contentHash: 'sha256:substring',
          content: 'score score score',
          workspace: 'core',
        })

        await store.bulkLoad({
          files: [],
          documents: [],
          symbols: [],
          specs: [componentSpec, substringSpec],
          relations: [],
        })

        const hits = await store.searchSpecs({ query: 'core' })
        expect(hits[0]?.spec.specId).toBe(componentSpec.specId)
      })

      it('pages bounded source-content candidates with expansion and filters', async () => {
        const sourceFiles = [
          createFileNode({
            path: 'root:a.ts',
            projectRelativePath: 'a.ts',
            language: 'typescript',
            contentHash: 'a',
            workspace: 'root',
            content: 'const value = "analyzeFileImpact alpha beta xy"',
          }),
          createFileNode({
            path: 'root:b.ts',
            projectRelativePath: 'b.ts',
            language: 'typescript',
            contentHash: 'b',
            workspace: 'root',
            content: 'const value = "analyze file impact alpha beta xy"',
          }),
          createFileNode({
            path: 'other:c.ts',
            projectRelativePath: 'c.ts',
            language: 'typescript',
            contentHash: 'c',
            workspace: 'other',
            content: 'alpha beta xy',
          }),
          createFileNode({
            path: 'root:excluded.spec.ts',
            projectRelativePath: 'excluded.spec.ts',
            language: 'typescript',
            contentHash: 'd',
            workspace: 'root',
            content: 'analyzeFileImpact alpha beta xy',
          }),
        ]
        await store.bulkLoad({ files: sourceFiles, symbols: [], specs: [], relations: [] })

        const request = {
          normalizedQuery: 'analyzefileimpact alpha beta',
          rawTerms: ['analyzefileimpact', 'alpha', 'beta'],
          expandedTerms: ['analyze', 'file', 'impact'],
          workspace: 'root',
          filePattern: 'root:*',
          excludePaths: ['*.spec.ts'],
          limit: 1,
        } as const
        const first = await store.searchSourceContentCandidates(request)
        const second = await store.searchSourceContentCandidates({
          ...request,
          cursor: first.nextCursor,
        })

        expect(first.candidates).toHaveLength(1)
        expect(second.candidates).toHaveLength(1)
        expect(
          [...first.candidates, ...second.candidates].map(({ file }) => file.path).sort(),
        ).toEqual(['root:a.ts', 'root:b.ts'])
        expect(second.nextCursor).toBeUndefined()

        const short = await store.searchSourceContentCandidates({
          normalizedQuery: 'xy',
          rawTerms: ['xy'],
          expandedTerms: ['xy'],
          workspace: 'other',
          limit: 10,
        })
        expect(short.candidates.map(({ file }) => file.path)).toEqual(['other:c.ts'])
      })
    })
  })
}

graphStoreContractTests('InMemoryGraphStore', () => new InMemoryGraphStore(), undefined, {
  supportsReferenceFacts: true,
})
