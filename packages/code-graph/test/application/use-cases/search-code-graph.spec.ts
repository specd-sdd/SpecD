import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SearchCodeGraph } from '../../../src/application/use-cases/search-code-graph.js'
import { createFileNode } from '../../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { type LogicalDeclaration } from '../../../src/domain/ports/symbol-reference-reader.js'
import {
  assignQualifiedNames,
  createLogicalSymbol,
  createPublicBinding,
  SymbolSpace,
  type LogicalSymbol,
  type PublicBinding,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'

describe('SearchCodeGraph', () => {
  let store: InMemoryGraphStore

  beforeEach(async () => {
    store = new InMemoryGraphStore()
    await store.open()
  })

  afterEach(async () => {
    await store.close()
  })

  it('groups declaration hits by logical target and retains public aliases', async () => {
    const first = createSymbolNode({
      name: 'run',
      kind: SymbolKind.Function,
      filePath: 'code-graph:src/api.ts',
      line: 1,
      column: 0,
    })
    const second = createSymbolNode({
      name: 'run',
      kind: SymbolKind.Function,
      filePath: 'code-graph:src/api.ts',
      line: 4,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/api.ts',
        projectRelativePath: 'src/api.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'code-graph',
      }),
      [first, second],
      [],
    )

    const logical = createLogicalSymbol({
      workspace: 'code-graph',
      surface: 'code-graph:src/api.ts',
      name: 'run',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const binding = createPublicBinding({
      surface: logical.surface,
      exportedName: 'run',
      space: SymbolSpace.Value,
      targetId: logical.id,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [first, second].map((symbol) => ({
        logicalSymbolId: logical.id,
        declaration: {
          logicalId: logical.id,
          symbolId: symbol.id,
          location: {
            filePath: symbol.filePath,
            line: symbol.line,
            column: symbol.column,
            endLine: undefined,
            endColumn: undefined,
          },
          kind: symbol.kind,
        },
      })),
      publicBindings: [binding],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const results = await new SearchCodeGraph(store).executeSymbols({ query: 'run' })

    expect(results).toHaveLength(1)
    expect(results[0]?.logicalTarget).toEqual(logical)
    expect(results[0]?.declarations).toHaveLength(2)
    expect(results[0]?.publicBindings).toEqual([binding])
    expect(results[0]?.matchedPublicBindings).toEqual([binding])
    expect(results[0]?.matchTier).toBe('exact-public-binding')
    expect(results[0]?.hits).toHaveLength(2)

    const canonicalResults = await new SearchCodeGraph(store).executeSymbols({
      query: logical.id,
    })
    expect(canonicalResults[0]?.matchTier).toBe('exact-logical-identity')
  })

  it('returns an exact non-exported logical identity without text hits', async () => {
    const logical = createLogicalSymbol({
      workspace: 'code-graph',
      surface: 'code-graph:src/private.ts',
      name: 'hiddenImplementation',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const results = await new SearchCodeGraph(store).executeSymbols({ query: logical.id })

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      logicalTarget: logical,
      matchTier: 'exact-logical-identity',
    })
  })

  it('forwards preview preferences and leaves the preview range off by default', async () => {
    const spy = vi.spyOn(store, 'searchSymbols')

    await new SearchCodeGraph(store).execute({
      query: 'anything',
      categories: ['symbols'],
      limit: 5,
      includeSnippet: true,
    })

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ includeSnippet: true, includePreviewRange: false }),
    )
  })

  it('never loads full files to classify symbol hits or resolve file selectors', async () => {
    for (const [path, category] of [
      ['web:src/a.ts', 'source'],
      ['web:test/a.spec.ts', 'test'],
    ] as const) {
      const file = createFileNode({
        path,
        projectRelativePath: path.slice('web:'.length),
        language: 'typescript',
        contentHash: path,
        workspace: 'web',
        category,
        content: 'export function classified() {}',
      })
      const symbol = createSymbolNode({
        name: 'classified',
        kind: SymbolKind.Function,
        filePath: path,
        line: 1,
        column: 0,
      })
      await store.upsertFile(file, [symbol], [])
    }
    const logical = createLogicalSymbol({
      workspace: 'web',
      surface: 'web:src/a.ts',
      name: 'classified',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [],
      publicBindings: [
        createPublicBinding({
          surface: logical.surface,
          exportedName: 'classified',
          space: SymbolSpace.Value,
          targetId: logical.id,
        }),
      ],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const fullLoad = vi.spyOn(store, 'getFilesByPaths')
    const allSummaries = vi.spyOn(store, 'getAllFileSummaries')
    const batchSummaries = vi.spyOn(store, 'getFileSummariesByPaths')

    const result = await new SearchCodeGraph(store).execute({
      query: 'classified',
      categories: ['symbols'],
      limit: 5,
      includeSnippet: false,
      filePattern: 'web:*',
    })

    expect(result.symbols.flatMap((group) => group.hits.map((hit) => hit.symbol.filePath))).toEqual(
      ['web:src/a.ts'],
    )
    expect(result.omittedCounts).toMatchObject({ tests: 1 })
    expect(fullLoad).not.toHaveBeenCalled()
    expect(allSummaries).not.toHaveBeenCalled()
    expect(batchSummaries).toHaveBeenCalled()
    expect(batchSummaries.mock.calls.flatMap(([paths]) => paths)).toEqual(
      expect.arrayContaining(['web:src/a.ts', 'web:test/a.spec.ts']),
    )
  })

  it('exact qualified-name lookup reads neither full files nor unfiltered summaries', async () => {
    await store.upsertFile(fileNode('core:src/owners.ts', 'core'), [], [])
    await store.upsertFile(fileNode('core:src/unrelated.ts', 'core'), [], [])
    const owner = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'Owner',
      space: SymbolSpace.Type,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const member = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'execute',
      space: SymbolSpace.Value,
      ownerId: owner.id,
      memberSemantics: { kind: 'method', dispatch: 'instance' },
    })
    await store.replaceReferenceFacts({
      logicalSymbols: assignQualifiedNames([owner, member]),
      declarations: [
        declaration(owner.id, 'core:src/owners.ts', owner.name, SymbolKind.Class, 1),
        declaration(member.id, 'core:src/owners.ts', member.name, SymbolKind.Method, 2),
      ],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const fullLoad = vi.spyOn(store, 'getFilesByPaths')
    const allSummaries = vi.spyOn(store, 'getAllFileSummaries')
    const batchSummaries = vi.spyOn(store, 'getFileSummariesByPaths')

    const result = await new SearchCodeGraph(store).execute({
      query: 'Owner.execute',
      categories: ['symbols'],
      limit: 5,
      includeSnippet: false,
      filePattern: 'core:src/owners.ts',
    })

    expect(result.symbols.map((item) => item.logicalTarget?.id)).toEqual([member.id])
    expect(fullLoad).not.toHaveBeenCalled()
    expect(allSummaries).not.toHaveBeenCalled()
    expect(batchSummaries).toHaveBeenCalled()
    expect(batchSummaries.mock.calls.flatMap(([paths]) => paths)).not.toContain(
      'core:src/unrelated.ts',
    )
  })

  it('preserves broad kind filtering', async () => {
    const functionSymbol = createSymbolNode({
      name: 'target',
      kind: SymbolKind.Function,
      filePath: 'code-graph:a.ts',
      line: 1,
      column: 0,
    })
    const classSymbol = createSymbolNode({
      name: 'target',
      kind: SymbolKind.Class,
      filePath: 'code-graph:a.ts',
      line: 2,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:a.ts',
        projectRelativePath: 'a.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'code-graph',
      }),
      [functionSymbol, classSymbol],
      [],
    )

    const results = await new SearchCodeGraph(store).executeSymbols({
      query: 'target',
      kinds: [SymbolKind.Class],
    })

    expect(results.flatMap((result) => result.hits).map((hit) => hit.symbol.kind)).toEqual([
      SymbolKind.Class,
    ])
  })

  it('ranks an exact Change declaration ahead of generic CLI helpers and variables', async () => {
    const exact = createSymbolNode({
      name: 'Change',
      kind: SymbolKind.Class,
      filePath: 'core:src/change.ts',
      line: 1,
      column: 0,
    })
    const helper = createSymbolNode({
      name: 'renderChangeCommand',
      kind: SymbolKind.Function,
      filePath: 'cli:src/change.ts',
      line: 1,
      column: 0,
    })
    const variable = createSymbolNode({
      name: 'changeLabel',
      kind: SymbolKind.Variable,
      filePath: 'cli:src/change.ts',
      line: 2,
      column: 0,
    })
    await store.upsertFile(fileNode('core:src/change.ts', 'core'), [exact], [])
    await store.upsertFile(fileNode('cli:src/change.ts', 'cli'), [helper, variable], [])
    const logical = createLogicalSymbol({
      workspace: 'core',
      surface: exact.filePath,
      name: exact.name,
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [
        {
          logicalSymbolId: logical.id,
          declaration: {
            logicalId: logical.id,
            symbolId: exact.id,
            location: {
              filePath: exact.filePath,
              line: exact.line,
              column: exact.column,
              endLine: exact.endLine,
              endColumn: exact.endColumn,
            },
            kind: exact.kind,
          },
        },
      ],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const results = await new SearchCodeGraph(store).executeSymbols({ query: 'Change' })

    expect(results[0]?.hits[0]?.symbol.id).toBe(exact.id)
    expect(results[0]?.matchTier).toBe('exact-declaration')
    expect(
      results
        .slice(1)
        .flatMap((result) => result.hits)
        .map((hit) => hit.symbol.id),
    ).toEqual(expect.arrayContaining([helper.id, variable.id]))
  })

  it('keeps exact local classification reachable after logical components', async () => {
    const local = createSymbolNode({
      name: 'run',
      kind: SymbolKind.Variable,
      filePath: 'cli:src/local.ts',
      line: 1,
      column: 0,
    })
    const component = createSymbolNode({
      name: 'runner',
      kind: SymbolKind.Function,
      filePath: 'core:src/runner.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(fileNode(local.filePath, 'cli'), [local], [])
    await store.upsertFile(fileNode(component.filePath, 'core'), [component], [])
    const logical = createLogicalSymbol({
      workspace: 'core',
      surface: component.filePath,
      name: component.name,
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [
        {
          logicalSymbolId: logical.id,
          declaration: {
            logicalId: logical.id,
            symbolId: component.id,
            location: {
              filePath: component.filePath,
              line: component.line,
              column: component.column,
              endLine: component.endLine,
              endColumn: component.endColumn,
            },
            kind: component.kind,
          },
        },
      ],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const results = await new SearchCodeGraph(store).executeSymbols({ query: 'run' })

    expect(results.map(({ matchTier }) => matchTier)).toEqual([
      'logical-component',
      'exact-local-symbol',
    ])
    expect(results[1]?.logicalTarget).toBeNull()
  })

  it('orchestrates all selected categories and suppresses only declaration-name occurrences', async () => {
    const content = 'function analyzeFileImpact() {\n  return "analyzeFileImpact"\n}'
    const symbol = createSymbolNode({
      name: 'analyzeFileImpact',
      kind: SymbolKind.Function,
      filePath: 'code-graph:src/impact.ts',
      line: 1,
      column: 0,
      endLine: 3,
      endColumn: 1,
      selectionRange: {
        startLine: 1,
        startColumn: 9,
        endLine: 1,
        endColumn: 26,
      },
    })
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/impact.ts',
        projectRelativePath: 'src/impact.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'code-graph',
        content,
      }),
      [symbol],
      [],
    )

    const result = await new SearchCodeGraph(store).execute({
      query: 'analyzeFileImpact',
      categories: ['symbols', 'files', 'specs', 'documents'],
      limit: 10,
      includeSnippet: true,
    })

    expect(result.symbols).toHaveLength(1)
    expect(result.files).toHaveLength(1)
    expect(result.files[0]?.matches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          range: { startLine: 2, startColumn: 10, endLine: 2, endColumn: 27 },
          matchedText: 'analyzeFileImpact',
        }),
      ]),
    )
    expect(result.files[0]?.matches).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          range: { startLine: 1, startColumn: 9, endLine: 1, endColumn: 26 },
        }),
      ]),
    )
    expect(result.files[0]?.matches.every((match) => match.range.startLine === 2)).toBe(true)
    expect(result.files[0]).toMatchObject({ totalMatches: 4, omittedMatches: 0 })
  })

  it('serves non-symbol source text only through the files category', async () => {
    const holder = createSymbolNode({
      name: 'Holder',
      kind: SymbolKind.Class,
      filePath: 'code-graph:src/note.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/note.ts',
        projectRelativePath: 'src/note.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'code-graph',
        content: 'class Holder {}\nconst note = "zebrafinch"\n',
      }),
      [holder],
      [],
    )
    const sourceContent = vi.spyOn(store, 'searchSourceContentCandidates')

    const result = await new SearchCodeGraph(store).execute({
      query: 'zebrafinch',
      categories: ['symbols', 'files', 'specs', 'documents'],
      limit: 10,
      includeSnippet: false,
    })

    expect(result.files.map((file) => file.file.path)).toEqual(['code-graph:src/note.ts'])
    expect(result.symbols).toEqual([])
    expect(sourceContent).toHaveBeenCalled()
    // The GraphStore search contract itself has no persisted-file result method.
    expect('searchFiles' in store).toBe(false)
    expect(await store.searchSymbols({ query: 'zebrafinch', limit: 10 })).toEqual([])
  })

  it('expands multi-word and CamelCase queries inside Code Graph', async () => {
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/messages.ts',
        projectRelativePath: 'src/messages.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'code-graph',
        content: 'const message = "analyze file impact"',
      }),
      [],
      [],
    )

    const result = await new SearchCodeGraph(store).execute({
      query: 'analyzeFileImpact result',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
    })

    expect(result.files).toHaveLength(1)
    expect(result.files[0]?.matches.map((match) => match.sourceToken)).toEqual(
      expect.arrayContaining(['analyze', 'file', 'impact']),
    )
  })

  it('requests subsequent candidate pages until the post-suppression limit is filled', async () => {
    const declarationFile = createFileNode({
      path: 'code-graph:a.ts',
      projectRelativePath: 'a.ts',
      language: 'typescript',
      contentHash: 'a',
      workspace: 'code-graph',
      content: 'function target() {}',
    })
    const retainedFile = createFileNode({
      path: 'code-graph:b.ts',
      projectRelativePath: 'b.ts',
      language: 'typescript',
      contentHash: 'b',
      workspace: 'code-graph',
      content: 'const message = "target"',
    })
    const symbol = createSymbolNode({
      name: 'target',
      kind: SymbolKind.Function,
      filePath: declarationFile.path,
      line: 1,
      column: 0,
      endLine: 1,
      endColumn: 20,
      selectionRange: { startLine: 1, startColumn: 9, endLine: 1, endColumn: 15 },
    })
    await store.upsertFile(declarationFile, [symbol], [])
    await store.upsertFile(retainedFile, [], [])
    const candidateSearch = vi.spyOn(store, 'searchSourceContentCandidates')
    const unboundedRead = vi.spyOn(store, 'getAllFiles')
    candidateSearch
      .mockResolvedValueOnce({
        candidates: [{ file: declarationFile, backendScore: 10 }],
        nextCursor: 'second',
      })
      .mockResolvedValueOnce({ candidates: [{ file: retainedFile, backendScore: 5 }] })

    const result = await new SearchCodeGraph(store).execute({
      query: 'target',
      categories: ['symbols', 'files'],
      limit: 1,
      includeSnippet: false,
    })

    expect(candidateSearch).toHaveBeenCalledTimes(2)
    expect(unboundedRead).not.toHaveBeenCalled()
    expect(result.files.map(({ file }) => file.path)).toEqual(['code-graph:b.ts'])
  })

  it('labels prefix discovery below exact names', async () => {
    const exact = createSymbolNode({
      name: 'ValidateArtifacts',
      kind: SymbolKind.Class,
      filePath: 'core:src/validate.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(fileNode('core:src/validate.ts', 'core'), [exact], [])
    const logical = createLogicalSymbol({
      workspace: 'core',
      surface: exact.filePath,
      name: exact.name,
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [
        {
          logicalSymbolId: logical.id,
          declaration: {
            logicalId: logical.id,
            symbolId: exact.id,
            location: {
              filePath: exact.filePath,
              line: exact.line,
              column: exact.column,
              endLine: exact.endLine,
              endColumn: exact.endColumn,
            },
            kind: exact.kind,
          },
        },
      ],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const partial = await new SearchCodeGraph(store).executeSymbols({
      query: 'ValidateArtifact',
    })
    const complete = await new SearchCodeGraph(store).executeSymbols({
      query: 'ValidateArtifacts',
    })

    expect(partial[0]?.matchTier).not.toMatch(/^exact-/)
    expect(complete[0]?.matchTier).toBe('exact-declaration')
  })

  it('caps general file matches and keeps exact single-file searches exhaustive', async () => {
    const content = Array.from(
      { length: 15 },
      (_, index) => `const value${String(index)} = "needle"`,
    ).join('\n')
    const file = createFileNode({
      path: 'code-graph:src/matches.ts',
      projectRelativePath: 'packages/code-graph/src/matches.ts',
      language: 'typescript',
      contentHash: 'matches',
      workspace: 'code-graph',
      content,
    })
    await store.upsertFile(file, [], [])
    const search = new SearchCodeGraph(store)

    const general = await search.execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
    })
    const exact = await search.execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: file.path,
      exactFile: true,
    })

    expect(general.files[0]).toMatchObject({ totalMatches: 15, omittedMatches: 5 })
    expect(general.files[0]?.matches).toHaveLength(10)
    expect(exact.files[0]).toMatchObject({ totalMatches: 15, omittedMatches: 0 })
    expect(exact.files[0]?.matches).toHaveLength(15)
  })

  it('ranks complete-query occurrences before the cap but keeps exact-file source order', async () => {
    const content = [...Array.from({ length: 12 }, () => '// Spec'), '// SpecRepository'].join('\n')
    const file = createFileNode({
      path: 'code-graph:src/spec-repository.ts',
      projectRelativePath: 'packages/code-graph/src/spec-repository.ts',
      language: 'typescript',
      contentHash: 'spec-repository',
      workspace: 'code-graph',
      content,
    })
    await store.upsertFile(file, [], [])
    const search = new SearchCodeGraph(store)
    const request = {
      query: 'SpecRepository',
      categories: ['files'] as const,
      limit: 10,
      includeSnippet: false,
    }

    const general = await search.execute(request)
    const wildcard = await search.execute({ ...request, filePattern: 'code-graph:src/*.ts' })
    const exact = await search.execute({
      ...request,
      filePattern: file.path,
      exactFile: true,
    })

    for (const result of [general, wildcard]) {
      expect(result.files[0]).toMatchObject({ totalMatches: 15, omittedMatches: 5 })
      expect(result.files[0]?.matches).toHaveLength(10)
      expect(result.files[0]?.matches[0]).toMatchObject({
        matchKind: 'full-query',
        matchedText: 'SpecRepository',
        range: { startLine: 13 },
      })
      expect(result.files[0]?.matches.slice(1).map(({ range }) => range.startLine)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9,
      ])
    }

    expect(exact.files[0]).toMatchObject({ totalMatches: 15, omittedMatches: 0 })
    expect(exact.files[0]?.matches).toHaveLength(15)
    expect(exact.files[0]?.matches.slice(0, 12).map(({ range }) => range.startLine)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
    expect(exact.files[0]?.matches.findIndex(({ matchKind }) => matchKind === 'full-query')).toBe(
      13,
    )
  })

  it('ranks later source candidate pages before applying the file limit', async () => {
    const early = createFileNode({
      path: 'code-graph:src/early.ts',
      projectRelativePath: 'packages/code-graph/src/early.ts',
      language: 'typescript',
      contentHash: 'early',
      workspace: 'code-graph',
      content: '// Spec',
    })
    const later = createFileNode({
      path: 'code-graph:src/later.ts',
      projectRelativePath: 'packages/code-graph/src/later.ts',
      language: 'typescript',
      contentHash: 'later',
      workspace: 'code-graph',
      content: '// SpecRepository',
    })
    vi.spyOn(store, 'searchSourceContentCandidates')
      .mockResolvedValueOnce({
        candidates: [{ file: early, backendScore: 100 }],
        nextCursor: 'next',
      })
      .mockResolvedValueOnce({
        candidates: [{ file: later, backendScore: 0 }],
      })

    const result = await new SearchCodeGraph(store).execute({
      query: 'SpecRepository',
      categories: ['files'],
      limit: 1,
      includeSnippet: false,
    })

    expect(result.files.map(({ file }) => file.path)).toEqual([later.path])
  })

  it('consumes a repeated backend cursor at most once', async () => {
    const file = createFileNode({
      path: 'code-graph:src/repeated.ts',
      projectRelativePath: 'packages/code-graph/src/repeated.ts',
      language: 'typescript',
      contentHash: 'repeated',
      workspace: 'code-graph',
      content: '// needle',
    })
    const searchCandidates = vi
      .spyOn(store, 'searchSourceContentCandidates')
      .mockResolvedValue({ candidates: [{ file, backendScore: 1 }], nextCursor: 'same' })

    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 2,
      includeSnippet: false,
    })

    expect(result.files).toHaveLength(1)
    expect(searchCandidates).toHaveBeenCalledTimes(2)
  })

  it('does not suppress declaration occurrences for symbols hidden by the display limit', async () => {
    const content = Array.from({ length: 11 }, () => 'function target() {}').join('\n')
    const file = createFileNode({
      path: 'code-graph:src/overloads.ts',
      projectRelativePath: 'packages/code-graph/src/overloads.ts',
      language: 'typescript',
      contentHash: 'overloads',
      workspace: 'code-graph',
      content,
    })
    const symbols = Array.from({ length: 11 }, (_, index) =>
      createSymbolNode({
        name: 'target',
        kind: SymbolKind.Function,
        filePath: file.path,
        line: index + 1,
        column: 0,
        endLine: index + 1,
        endColumn: 20,
        selectionRange: {
          startLine: index + 1,
          startColumn: 9,
          endLine: index + 1,
          endColumn: 15,
        },
      }),
    )
    await store.upsertFile(file, symbols, [])

    const result = await new SearchCodeGraph(store).execute({
      query: 'target',
      categories: ['symbols', 'files'],
      limit: 10,
      includeSnippet: false,
    })

    expect(result.symbols).toHaveLength(10)
    expect(result.files).toHaveLength(1)
    expect(result.files[0]).toMatchObject({ totalMatches: 1, omittedMatches: 0 })
    const visibleDeclarationLines = new Set(
      result.symbols.flatMap(({ hits }) => hits.map(({ symbol }) => symbol.line)),
    )
    expect(result.files[0]?.matches).toHaveLength(1)
    expect(visibleDeclarationLines.has(result.files[0]!.matches[0]!.range.startLine)).toBe(false)
  })

  it('keeps ordinary names on the existing tiers and proves an unanchored member', async () => {
    const owner = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/edit.ts',
      name: 'EditChange',
      space: SymbolSpace.Type,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const member = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/edit.ts',
      name: 'execute',
      space: SymbolSpace.Value,
      ownerId: owner.id,
      memberSemantics: { kind: 'method', dispatch: 'instance' },
    })
    const change = createSymbolNode({
      name: 'Change',
      kind: SymbolKind.Class,
      filePath: 'core:src/change.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(fileNode('core:src/change.ts', 'core'), [change], [])
    await store.replaceReferenceFacts({
      logicalSymbols: assignQualifiedNames([owner, member]),
      declarations: [
        declaration(owner.id, 'core:src/edit.ts', 'EditChange', SymbolKind.Class),
        declaration(member.id, 'core:src/edit.ts', 'execute', SymbolKind.Method),
      ],
      publicBindings: [
        createPublicBinding({
          surface: 'core:src/index.ts',
          exportedName: 'run',
          space: SymbolSpace.Value,
          targetId: member.id,
        }),
      ],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const search = new SearchCodeGraph(store)

    const ordinary = await search.executeSymbols({ query: 'Change' })
    expect(ordinary.some((item) => item.matchTier === 'exact-logical-identity')).toBe(false)
    const published = await new SearchCodeGraph(store).executeSymbols({ query: 'run' })
    expect(published.some((item) => item.matchTier === 'exact-public-binding')).toBe(true)

    const unanchored = await search.executeSymbols({ query: 'EditChange.execute' })
    expect(unanchored.some((item) => item.matchTier === 'exact-logical-identity')).toBe(true)
    expect(unanchored.some((item) => item.logicalTarget?.id === member.id)).toBe(true)

    const mixed = await search.executeSymbols({ query: 'EditChange.execute Change' })
    expect(mixed.some((item) => item.logicalTarget?.id === member.id)).toBe(true)
    expect(mixed.some((item) => item.hits.some((hit) => hit.symbol.name === 'Change'))).toBe(true)

    const anchored = await search.executeSymbols({
      query: 'EditChange.execute',
      filePattern: 'core:src/edit.ts',
    })
    expect(anchored[0]?.matchTier).toBe('exact-logical-identity')
    expect(anchored[0]?.logicalTarget?.id).toBe(member.id)

    const filtered = await search.executeSymbols({
      query: 'EditChange.execute',
      filePattern: 'core:src/edit.ts',
      kinds: [SymbolKind.Variable],
    })
    expect(filtered).toEqual([])

    const php = await search.executeSymbols({ query: 'ArchiveChange::execute' })
    expect(php.some((item) => item.matchTier === 'exact-logical-identity')).toBe(false)
  })

  it('returns every equal qualified name as an exact identity', async () => {
    const firstOwner = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'Owner',
      space: SymbolSpace.Type,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const secondOwner = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'Owner',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const first = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'execute',
      space: SymbolSpace.Value,
      ownerId: firstOwner.id,
      memberSemantics: { kind: 'method', dispatch: 'instance' },
    })
    const second = createLogicalSymbol({
      workspace: 'core',
      surface: 'core:src/owners.ts',
      name: 'execute',
      space: SymbolSpace.Value,
      ownerId: secondOwner.id,
      memberSemantics: { kind: 'method', dispatch: 'instance' },
    })
    await store.replaceReferenceFacts({
      logicalSymbols: assignQualifiedNames([firstOwner, secondOwner, first, second]),
      declarations: [firstOwner, secondOwner, first, second].map((symbol, index) =>
        declaration(symbol.id, 'core:src/owners.ts', symbol.name, SymbolKind.Method, index + 1),
      ),
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const search = new SearchCodeGraph(store)

    const results = await search.executeSymbols({
      query: 'Owner.execute',
      filePattern: 'core:src/owners.ts',
    })

    expect(results.map((item) => item.logicalTarget?.id).sort()).toEqual(
      [first.id, second.id].sort(),
    )
    expect(results.every((item) => item.matchTier === 'exact-logical-identity')).toBe(true)
  })

  it('ranks an anchored PHP member first', async () => {
    const owner = createLogicalSymbol({
      workspace: 'app',
      surface: 'app:src/ArchiveChange.php',
      name: 'ArchiveChange',
      space: SymbolSpace.Type,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const member = createLogicalSymbol({
      workspace: 'app',
      surface: 'app:src/ArchiveChange.php',
      name: 'execute',
      space: SymbolSpace.Value,
      ownerId: owner.id,
      memberSemantics: { kind: 'method', dispatch: 'instance' },
    })
    const other = createSymbolNode({
      name: 'execute',
      kind: SymbolKind.Function,
      filePath: 'app:src/other.php',
      line: 1,
      column: 0,
    })
    await store.upsertFile(fileNode('app:src/other.php', 'app'), [other], [])
    await store.replaceReferenceFacts({
      logicalSymbols: assignQualifiedNames([owner, member]),
      declarations: [
        declaration(owner.id, 'app:src/ArchiveChange.php', 'ArchiveChange', SymbolKind.Class),
        declaration(member.id, 'app:src/ArchiveChange.php', 'execute', SymbolKind.Method),
      ],
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const search = new SearchCodeGraph(store)

    const results = await search.executeSymbols({
      query: 'ArchiveChange::execute',
      filePattern: 'app:src/ArchiveChange.php',
    })

    expect(results[0]?.logicalTarget?.id).toBe(member.id)
    expect(results[0]?.matchTier).toBe('exact-logical-identity')
  })

  it('filters symbols and files by category and tracks omission counts', async () => {
    const prodSymbol = createSymbolNode({
      name: 'formatHelper',
      kind: SymbolKind.Function,
      filePath: 'code-graph:src/helper.ts',
      line: 1,
      column: 0,
    })
    const testSymbol = createSymbolNode({
      name: 'formatHelper',
      kind: SymbolKind.Function,
      filePath: 'code-graph:test/helper.spec.ts',
      line: 1,
      column: 0,
    })

    await store.upsertFile(
      fileNode('code-graph:src/helper.ts', 'code-graph', 'source'),
      [prodSymbol],
      [],
    )
    await store.upsertFile(
      fileNode('code-graph:test/helper.spec.ts', 'code-graph', 'test'),
      [testSymbol],
      [],
    )

    const search = new SearchCodeGraph(store)

    // Default search: only production symbol returned, test symbol omitted
    const defaultResult = await search.execute({
      query: 'formatHelper',
      categories: ['symbols'],
      limit: 10,
      includeSnippet: false,
    })

    expect(defaultResult.symbols).toHaveLength(1)
    expect(defaultResult.symbols[0]?.hits[0]?.symbol.filePath).toBe('code-graph:src/helper.ts')
    expect(defaultResult.omittedCounts).toEqual({ tests: 1, ignored: 0 })

    // With includeTests: true, both symbols returned
    const withTestsResult = await search.execute({
      query: 'formatHelper',
      categories: ['symbols'],
      limit: 10,
      includeSnippet: false,
      includeTests: true,
    })

    expect(withTestsResult.symbols).toHaveLength(2)
    expect(withTestsResult.omittedCounts).toEqual({ tests: 0, ignored: 0 })

    // Category restriction to 'test': only test symbol returned
    const testOnlyResult = await search.execute({
      query: 'formatHelper',
      categories: ['symbols'],
      limit: 10,
      includeSnippet: false,
      fileCategories: ['test'],
    })

    expect(testOnlyResult.symbols).toHaveLength(1)
    expect(testOnlyResult.symbols[0]?.hits[0]?.symbol.filePath).toBe(
      'code-graph:test/helper.spec.ts',
    )
    expect(testOnlyResult.omittedCounts).toEqual({ tests: 0, ignored: 0 })
  })

  it('given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical', async () => {
    const logical = [
      'needleStart rest',
      'abXcd',
      'afterBreak',
      'tokenA',
      'tokenB',
      'smile 😀needle',
      'endneedle',
    ].join('\n')
    const lf = `${logical}\n`
    const crlf = lf.replaceAll('\n', '\r\n')
    const lfFile = createFileNode({
      path: 'code-graph:src/lf-copy.ts',
      projectRelativePath: 'src/lf-copy.ts',
      language: 'typescript',
      contentHash: 'lf-copy',
      workspace: 'code-graph',
      content: lf,
    })
    const crlfFile = createFileNode({
      path: 'code-graph:src/crlf-copy.ts',
      projectRelativePath: 'src/crlf-copy.ts',
      language: 'typescript',
      contentHash: 'crlf-copy',
      workspace: 'code-graph',
      content: crlf,
    })
    await store.upsertFile(lfFile, [], [])
    await store.upsertFile(crlfFile, [], [])
    const search = new SearchCodeGraph(store)
    const queries = [
      'needleStart',
      'a',
      'd',
      'afterBreak',
      '😀needle',
      'endneedle',
      'tokenA\ntokenB',
    ]

    for (const query of queries) {
      const lfQuery = query
      const crlfQuery = query.replaceAll('\n', '\r\n')
      const lfResult = await search.execute({
        query: lfQuery,
        categories: ['files'],
        limit: 10,
        includeSnippet: false,
        filePattern: lfFile.path,
        exactFile: true,
      })
      const crlfResult = await search.execute({
        query: crlfQuery,
        categories: ['files'],
        limit: 10,
        includeSnippet: false,
        filePattern: crlfFile.path,
        exactFile: true,
      })
      expect(lfResult.files).toHaveLength(1)
      expect(crlfResult.files).toHaveLength(1)
      expect(crlfResult.files[0]?.matches.map((match) => match.range)).toEqual(
        lfResult.files[0]?.matches.map((match) => match.range),
      )
      expect(crlfResult.files[0]).toMatchObject({
        score: lfResult.files[0]?.score,
        totalMatches: lfResult.files[0]?.totalMatches,
        omittedMatches: lfResult.files[0]?.omittedMatches,
      })
    }

    const noTrailingLf = await search.execute({
      query: 'endneedle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: lfFile.path,
      exactFile: true,
    })
    await store.upsertFile({ ...lfFile, content: logical, contentHash: 'lf-no-nl' }, [], [])
    await store.upsertFile(
      { ...crlfFile, content: logical.replaceAll('\n', '\r\n'), contentHash: 'crlf-no-nl' },
      [],
      [],
    )
    const noTrailingCrlf = await search.execute({
      query: 'endneedle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: crlfFile.path,
      exactFile: true,
    })
    const noTrailingLfAgain = await search.execute({
      query: 'endneedle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: lfFile.path,
      exactFile: true,
    })
    expect(noTrailingCrlf.files[0]?.matches.map((match) => match.range)).toEqual(
      noTrailingLfAgain.files[0]?.matches.map((match) => match.range),
    )
    expect(noTrailingLf.files[0]?.matches[0]?.range.startLine).toBe(7)

    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/crlf-column.ts',
        projectRelativePath: 'src/crlf-column.ts',
        language: 'typescript',
        contentHash: 'crlf-column',
        workspace: 'code-graph',
        content: 'ab\r\nX',
      }),
      [],
      [],
    )
    const crlfColumn = await search.execute({
      query: 'X',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: 'code-graph:src/crlf-column.ts',
      exactFile: true,
    })
    expect(crlfColumn.files[0]?.matches[0]?.range).toEqual({
      startLine: 2,
      startColumn: 0,
      endLine: 2,
      endColumn: 1,
    })
  })

  it('given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2', async () => {
    const crFile = createFileNode({
      path: 'code-graph:src/cr-needle.ts',
      projectRelativePath: 'src/cr-needle.ts',
      language: 'typescript',
      contentHash: 'cr-needle',
      workspace: 'code-graph',
      content: 'ab\rneedle',
    })
    await store.upsertFile(crFile, [], [])
    const search = new SearchCodeGraph(store)

    const crResult = await search.execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: crFile.path,
      exactFile: true,
    })

    expect(crResult.files[0]?.matches[0]?.range).toEqual({
      startLine: 1,
      startColumn: 2,
      endLine: 1,
      endColumn: 9,
    })
  })

  it('given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins', async () => {
    const logical = ['one', 'two', 'three', 'needle', 'five', 'six', 'seven'].join('\n')
    const copies = [
      { path: 'code-graph:src/snip-lf.ts', content: logical },
      { path: 'code-graph:src/snip-crlf.ts', content: logical.replaceAll('\n', '\r\n') },
    ]
    const search = new SearchCodeGraph(store)
    const snippets: Array<{ content: string; range: unknown }> = []

    for (const copy of copies) {
      await store.upsertFile(
        createFileNode({
          path: copy.path,
          projectRelativePath: copy.path.slice(copy.path.indexOf(':') + 1),
          language: 'typescript',
          contentHash: copy.path,
          workspace: 'code-graph',
          content: copy.content,
        }),
        [],
        [],
      )
      const result = await search.execute({
        query: 'needle',
        categories: ['files'],
        limit: 10,
        includeSnippet: true,
        filePattern: copy.path,
        exactFile: true,
      })
      const snippet = result.files[0]?.matches[0]?.snippet
      expect(snippet).toBeDefined()
      expect(snippet?.content.includes('\r')).toBe(false)
      snippets.push({ content: snippet?.content ?? '', range: snippet?.range })
    }

    expect(snippets[1]).toEqual(snippets[0])
    expect(snippets[0]?.content).toBe(['two', 'three', 'needle', 'five', 'six'].join('\n'))
    expect(snippets[0]?.range).toEqual({
      startLine: 2,
      startColumn: 0,
      endLine: 6,
      endColumn: 3,
    })
  })

  it('given lone CR content, when snippet search runs, then the snippet line still contains CR', async () => {
    const content = 'ab\rneedle'
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/snip-cr.ts',
        projectRelativePath: 'src/snip-cr.ts',
        language: 'typescript',
        contentHash: 'snip-cr',
        workspace: 'code-graph',
        content,
      }),
      [],
      [],
    )
    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: true,
      filePattern: 'code-graph:src/snip-cr.ts',
      exactFile: true,
    })
    const snippet = result.files[0]?.matches[0]?.snippet
    expect(snippet?.content).toBe(content.split(/\r?\n/).join('\n'))
    expect(snippet?.content.includes('\r')).toBe(true)
    expect(snippet?.range).toEqual({
      startLine: 1,
      startColumn: 0,
      endLine: 1,
      endColumn: content.length,
    })
  })

  it('given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted', async () => {
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/nosnip-crlf.ts',
        projectRelativePath: 'src/nosnip-crlf.ts',
        language: 'typescript',
        contentHash: 'nosnip-crlf',
        workspace: 'code-graph',
        content: 'ab\r\nneedle',
      }),
      [],
      [],
    )
    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: 'code-graph:src/nosnip-crlf.ts',
      exactFile: true,
    })
    expect(result.files[0]?.matches[0]?.snippet).toBeUndefined()
    expect(result.files[0]?.matches[0]?.range).toEqual({
      startLine: 2,
      startColumn: 0,
      endLine: 2,
      endColumn: 6,
    })
  })

  it('given mixed line endings, when file search returns matches, then every range equals the split oracle', async () => {
    const content = 'alpha\nbeta\r\ngamma\rneedle 😀\r\nomega'
    const file = createFileNode({
      path: 'code-graph:src/oracle.ts',
      projectRelativePath: 'src/oracle.ts',
      language: 'typescript',
      contentHash: 'oracle',
      workspace: 'code-graph',
      content,
    })
    await store.upsertFile(file, [], [])
    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
      filePattern: file.path,
      exactFile: true,
    })
    const lower = content.toLowerCase()
    const expected: Array<{
      startLine: number
      startColumn: number
      endLine: number
      endColumn: number
    }> = []
    let offset = 0
    while (offset <= lower.length - 'needle'.length) {
      const index = lower.indexOf('needle', offset)
      if (index < 0) break
      expected.push(oracleRange(content, index, index + 'needle'.length))
      offset = index + 'needle'.length
    }

    expect(result.files[0]?.matches.map((match) => match.range)).toEqual(expected)
  })

  it('given a file-category search, when candidate pages are requested, then the store limit is 512', async () => {
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/page-size.ts',
        projectRelativePath: 'src/page-size.ts',
        language: 'typescript',
        contentHash: 'page-size',
        workspace: 'code-graph',
        content: 'const value = "needle"',
      }),
      [],
      [],
    )
    const candidateSearch = vi.spyOn(store, 'searchSourceContentCandidates')

    await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
    })

    expect(candidateSearch).toHaveBeenCalled()
    expect(candidateSearch.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ limit: 512 }))
  })

  it('given snippet search, when candidate pages are requested, then the query omits snippet preference', async () => {
    await store.upsertFile(
      createFileNode({
        path: 'code-graph:src/snippet-pref.ts',
        projectRelativePath: 'src/snippet-pref.ts',
        language: 'typescript',
        contentHash: 'snippet-pref',
        workspace: 'code-graph',
        content: 'const value = "needle"',
      }),
      [],
      [],
    )
    const candidateSearch = vi.spyOn(store, 'searchSourceContentCandidates')

    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: true,
    })

    expect(candidateSearch).toHaveBeenCalled()
    const query = candidateSearch.mock.calls[0]?.[0]
    expect(query).toEqual(expect.objectContaining({ limit: 512 }))
    expect(query).not.toHaveProperty('snippet')
    expect(query).not.toHaveProperty('includeSnippet')
    expect(result.files[0]?.matches[0]?.snippet).toBeDefined()
  })

  it('given a wildcard filePattern, when symbol search runs, then only matching composition paths remain', async () => {
    await indexCreateSymbols(store, [
      { workspace: 'code-graph', path: 'code-graph:src/composition/kernel.ts' },
      { workspace: 'plugin-agent-codex', path: 'plugin-agent-codex:src/index.ts' },
    ])

    const results = await new SearchCodeGraph(store).executeSymbols({
      query: 'create',
      filePattern: '*/composition/*',
    })

    expect(results.length).toBeGreaterThan(0)
    for (const result of results) {
      const paths = [
        ...result.declarations.map((item) => item.declaration.location.filePath),
        ...result.hits.map((hit) => hit.symbol.filePath),
        ...result.publicBindings.map((binding) => binding.surface),
      ]
      expect(paths.some((path) => path.includes('/composition/'))).toBe(true)
      expect(paths.every((path) => !path.includes('plugin-agent-codex:src/index.ts'))).toBe(true)
    }
    expect(
      results.flatMap((result) =>
        result.declarations.map((item) => item.declaration.location.filePath),
      ),
    ).toEqual(['code-graph:src/composition/kernel.ts'])
  })

  it('given an exact canonical filePattern, when symbol search runs, then every declaration path matches that file', async () => {
    const compositionPath = 'code-graph:src/composition/kernel.ts'
    await indexCreateSymbols(store, [
      { workspace: 'code-graph', path: compositionPath },
      { workspace: 'plugin-agent-codex', path: 'plugin-agent-codex:src/index.ts' },
    ])

    const results = await new SearchCodeGraph(store).executeSymbols({
      query: 'create',
      filePattern: compositionPath,
    })

    expect(results.length).toBeGreaterThan(0)
    for (const result of results) {
      expect(result.declarations.map((item) => item.declaration.location.filePath)).toEqual([
        compositionPath,
      ])
    }
  })

  it('given two documents with the same token, when filePattern matches one path, then only that document remains', async () => {
    await store.upsertDocument(
      createDocumentNode({
        path: 'root:docs/cli/search.md',
        projectRelativePath: 'docs/cli/search.md',
        contentHash: 'sha256:doc-cli',
        content: 'documentNeedle',
        workspace: 'root',
      }),
    )
    await store.upsertDocument(
      createDocumentNode({
        path: 'root:docs/guide/search.md',
        projectRelativePath: 'docs/guide/search.md',
        contentHash: 'sha256:doc-guide',
        content: 'documentNeedle',
        workspace: 'root',
      }),
    )

    const result = await new SearchCodeGraph(store).execute({
      query: 'documentNeedle',
      categories: ['documents'],
      filePattern: 'docs/cli/*',
      limit: 10,
      includeSnippet: false,
    })

    expect(result.documents.map((hit) => hit.document.path)).toEqual(['root:docs/cli/search.md'])
  })

  it('given a barrel surface matching filePattern, when the declaration lives elsewhere, then the grouped result remains', async () => {
    const declarationPath = 'core:src/change.ts'
    const barrelPath = 'core:src/index.ts'
    const symbol = createSymbolNode({
      name: 'Change',
      kind: SymbolKind.Class,
      filePath: declarationPath,
      line: 1,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: declarationPath,
        projectRelativePath: 'packages/core/src/change.ts',
        language: 'typescript',
        contentHash: 'hash:change',
        workspace: 'core',
      }),
      [symbol],
      [],
    )
    await store.upsertFile(
      createFileNode({
        path: barrelPath,
        projectRelativePath: 'packages/core/src/index.ts',
        language: 'typescript',
        contentHash: 'hash:barrel',
        workspace: 'core',
      }),
      [],
      [],
    )
    const logical = createLogicalSymbol({
      workspace: 'core',
      surface: declarationPath,
      name: 'Change',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: [
        {
          logicalSymbolId: logical.id,
          declaration: {
            logicalId: logical.id,
            symbolId: symbol.id,
            location: {
              filePath: declarationPath,
              line: 1,
              column: 0,
              endLine: undefined,
              endColumn: undefined,
            },
            kind: symbol.kind,
          },
        },
      ],
      publicBindings: [
        createPublicBinding({
          surface: barrelPath,
          exportedName: 'Change',
          space: SymbolSpace.Value,
          targetId: logical.id,
        }),
      ],
      localBindings: [],
      steps: [],
      coverage: [],
    })

    const canonicalResults = await new SearchCodeGraph(store).executeSymbols({
      query: 'Change',
      filePattern: barrelPath,
    })
    const projectRelativeResults = await new SearchCodeGraph(store).executeSymbols({
      query: 'Change',
      filePattern: 'packages/core/src/index*',
    })

    expect(canonicalResults).toHaveLength(1)
    expect(canonicalResults[0]?.publicBindings.map((binding) => binding.surface)).toContain(
      barrelPath,
    )
    expect(projectRelativeResults).toHaveLength(1)
    expect(projectRelativeResults[0]?.publicBindings.map((binding) => binding.surface)).toContain(
      barrelPath,
    )

    const backslashResults = await new SearchCodeGraph(store).executeSymbols({
      query: 'Change',
      filePattern: 'packages\\core\\src\\index*',
    })
    expect(backslashResults).toHaveLength(1)
    expect(backslashResults[0]?.publicBindings.map((binding) => binding.surface)).toContain(
      barrelPath,
    )
  })

  it('given a project-relative wildcard filePattern, when symbol search runs, then only matching composition symbols remain', async () => {
    await indexCreateSymbols(store, [
      {
        workspace: 'code-graph',
        path: 'code-graph:src/composition/kernel.ts',
        projectRelativePath: 'packages/code-graph/src/composition/kernel.ts',
      },
      {
        workspace: 'plugin-agent-codex',
        path: 'plugin-agent-codex:src/index.ts',
        projectRelativePath: 'packages/plugin-agent-codex/src/index.ts',
      },
    ])

    const results = await new SearchCodeGraph(store).executeSymbols({
      query: 'create',
      filePattern: 'packages/code-graph/src/composition/*',
    })

    expect(results.length).toBeGreaterThan(0)
    expect(
      results.flatMap((result) =>
        result.declarations.map((item) => item.declaration.location.filePath),
      ),
    ).toEqual(['code-graph:src/composition/kernel.ts'])
  })

  it('given a project-relative wildcard filePattern, when file search runs, then only SDK source files remain', async () => {
    await store.upsertFile(
      createFileNode({
        path: 'sdk:src/orchestration/build-implementation-review.ts',
        projectRelativePath: 'packages/sdk/src/orchestration/build-implementation-review.ts',
        language: 'typescript',
        contentHash: 'hash:sdk-review',
        workspace: 'sdk',
        content: 'export function implementationReview() { return "implementation review" }',
      }),
      [],
      [],
    )
    await store.upsertFile(
      createFileNode({
        path: 'cli:src/commands/graph/search.ts',
        projectRelativePath: 'packages/cli/src/commands/graph/search.ts',
        language: 'typescript',
        contentHash: 'hash:cli-search',
        workspace: 'cli',
        content: 'export function implementationReview() { return "implementation review" }',
      }),
      [],
      [],
    )

    const result = await new SearchCodeGraph(store).execute({
      query: 'implementation review',
      categories: ['files'],
      filePattern: 'packages/sdk/**',
      limit: 10,
      includeSnippet: false,
    })

    expect(result.files.map((hit) => hit.file.path)).toEqual([
      'sdk:src/orchestration/build-implementation-review.ts',
    ])
  })

  it.each(['app/(auth)/page.ts', 'app/[id]/page.ts', 'app/a+b/page.ts'])(
    'given the exact selector %s, when searching files, then the file is returned',
    async (path) => {
      const file = createFileNode({
        path: `web:${path}`,
        projectRelativePath: path,
        language: 'typescript',
        contentHash: `sha256:${path}`,
        workspace: 'web',
        content: 'literalNeedle',
      })
      await store.upsertFile(file, [], [])

      const result = await new SearchCodeGraph(store).execute({
        query: 'literalNeedle',
        categories: ['files'],
        filePattern: file.path,
        limit: 10,
        includeSnippet: false,
      })

      expect(result.files.map((hit) => hit.file.path)).toEqual([file.path])
    },
  )

  it.each([
    ['precomposed', '// İstanbul tail', 'İstanbul'],
    ['decomposed', '// i\u0307stanbul tail', 'i\u0307stanbul'],
  ])(
    'given a query with İ, when content holds it %s, then the occurrence is found',
    async (_form, content, expected) => {
      await store.upsertFile(
        createFileNode({
          path: 'web:src/city.ts',
          projectRelativePath: 'src/city.ts',
          language: 'typescript',
          contentHash: 'sha256:city',
          workspace: 'web',
          content,
        }),
        [],
        [],
      )

      const result = await new SearchCodeGraph(store).execute({
        query: 'İstanbul',
        categories: ['files'],
        limit: 10,
        includeSnippet: false,
      })

      const match = result.files[0]?.matches[0]
      expect(match?.matchedText).toBe(expected)
      expect(match?.range.startColumn).toBe(content.indexOf(expected))
    },
  )

  it.each(['app/(auth)/page.ts', 'app/[id]/page.ts', 'app/a+b/page.ts'])(
    'given the exact selector %s, when searching symbols, then the symbol is returned',
    async (path) => {
      await indexCreateSymbols(store, [
        { workspace: 'web', path: `web:${path}`, projectRelativePath: path },
      ])

      const result = await new SearchCodeGraph(store).execute({
        query: 'create',
        categories: ['symbols'],
        filePattern: `web:${path}`,
        limit: 10,
        includeSnippet: false,
      })

      expect(result.symbols).toHaveLength(1)
    },
  )

  it('given İ before a match, when searching content, then offsets address the original text', async () => {
    const content = '// İİİİ Needle tail'
    const file = createFileNode({
      path: 'web:src/turkish.ts',
      projectRelativePath: 'src/turkish.ts',
      language: 'typescript',
      contentHash: 'sha256:turkish',
      workspace: 'web',
      content,
    })
    await store.upsertFile(file, [], [])

    const result = await new SearchCodeGraph(store).execute({
      query: 'needle',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
    })

    const match = result.files[0]?.matches[0]
    expect(match?.matchedText).toBe('Needle')
    expect(match?.range.startColumn).toBe(content.indexOf('Needle'))
  })
})

async function indexCreateSymbols(
  store: InMemoryGraphStore,
  files: ReadonlyArray<{
    readonly workspace: string
    readonly path: string
    readonly projectRelativePath?: string
  }>,
): Promise<void> {
  const logicalSymbols: LogicalSymbol[] = []
  const declarations: LogicalDeclaration[] = []
  const publicBindings: PublicBinding[] = []
  for (const file of files) {
    const projectRelativePath =
      file.projectRelativePath ?? file.path.slice(file.path.indexOf(':') + 1)
    const symbol = createSymbolNode({
      name: 'create',
      kind: SymbolKind.Function,
      filePath: file.path,
      projectRelativePath,
      line: 1,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: file.path,
        projectRelativePath,
        language: 'typescript',
        contentHash: `hash:${file.path}`,
        workspace: file.workspace,
      }),
      [symbol],
      [],
    )
    const logical = createLogicalSymbol({
      workspace: file.workspace,
      surface: file.path,
      name: 'create',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    logicalSymbols.push(logical)
    declarations.push({
      logicalSymbolId: logical.id,
      declaration: {
        logicalId: logical.id,
        symbolId: symbol.id,
        location: {
          filePath: symbol.filePath,
          projectRelativePath: symbol.projectRelativePath,
          line: symbol.line,
          column: symbol.column,
          endLine: undefined,
          endColumn: undefined,
        },
        kind: symbol.kind,
      },
    })
    publicBindings.push(
      createPublicBinding({
        surface: logical.surface,
        exportedName: 'create',
        space: SymbolSpace.Value,
        targetId: logical.id,
      }),
    )
  }
  await store.replaceReferenceFacts({
    logicalSymbols,
    declarations,
    publicBindings,
    localBindings: [],
    steps: [],
    coverage: [],
  })
}

function declaration(
  logicalSymbolId: string,
  filePath: string,
  name: string,
  kind: SymbolKind,
  line = 1,
) {
  return {
    logicalSymbolId,
    declaration: {
      logicalId: logicalSymbolId,
      symbolId: `${filePath}:${name}:${String(line)}`,
      location: { filePath, line, column: 0, endLine: line, endColumn: 1 },
      kind,
    },
  }
}

function fileNode(
  path: string,
  workspace: string,
  category: 'source' | 'test' | 'ignored' = 'source',
) {
  return createFileNode({
    path,
    projectRelativePath: path.slice(path.indexOf(':') + 1),
    language: 'typescript',
    contentHash: `hash:${path}`,
    workspace,
    category,
  })
}

function oracleRange(
  content: string,
  start: number,
  end: number,
): { startLine: number; startColumn: number; endLine: number; endColumn: number } {
  const resolve = (pos: number): { line: number; column: number } => {
    const parts = content.slice(0, pos).split('\n')
    const last = parts[parts.length - 1] ?? ''
    return { line: parts.length, column: last.replace(/\r$/, '').length }
  }

  const startPos = resolve(start)
  const endPos = resolve(end)
  return {
    startLine: startPos.line,
    startColumn: startPos.column,
    endLine: endPos.line,
    endColumn: endPos.column,
  }
}
