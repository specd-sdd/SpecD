import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InMemoryIndexSession } from '../../../src/application/use-cases/in-memory-index-session.js'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import { createDocumentNode } from '../../../src/domain/value-objects/document-node.js'
import { createSymbolNode } from '../../../src/domain/value-objects/symbol-node.js'
import { SymbolKind } from '../../../src/domain/value-objects/symbol-kind.js'
import { ImportDeclarationKind } from '../../../src/domain/value-objects/import-declaration-kind.js'
import { createRelation } from '../../../src/domain/value-objects/relation.js'
import { RelationType } from '../../../src/domain/value-objects/relation-type.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'

describe('Indexing memory bounds (InMemoryIndexSession & IndexCodeGraph)', () => {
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

  it('compactMemory session strips persistence-only symbol text, own-file facts, and document content', () => {
    const session = new InMemoryIndexSession({ compactMemory: true })
    const doc = createDocumentNode({
      path: 'core:README.md',
      projectRelativePath: 'README.md',
      contentHash: 'h-doc',
      content: 'Large markdown content that must not be retained',
      workspace: 'core',
    })
    session.registerDocument(doc)

    session.registerFile({
      filePath: 'core:src/a.ts',
      projectRelativePath: 'src/a.ts',
      language: 'typescript',
      contentHash: 'h-a',
      workspace: 'core',
      category: 'source',
    })
    const sym = createSymbolNode({
      name: 'Greeter',
      kind: SymbolKind.Class,
      filePath: 'core:src/a.ts',
      projectRelativePath: 'src/a.ts',
      line: 1,
      column: 0,
      endLine: 3,
      endColumn: 1,
      comment: 'Long JSDoc comment',
      declarationText: 'export class Greeter',
      returnTypeText: 'string',
      returnTypeSupplement: 'string',
      throwsText: 'Error',
      throwsSupplement: 'Error',
    })
    const fullReturned = session.registerAnalysis({
      filePath: 'core:src/a.ts',
      analysis: {
        language: 'typescript',
        fileDescription: 'File-level doc',
        symbols: [sym],
        imports: [
          {
            localName: 'b',
            originalName: 'b',
            specifier: './b',
            isRelative: true,
            kind: ImportDeclarationKind.Named,
          },
        ],
        bindingFacts: [],
        callFacts: [],
        parserState: {
          kind: 'typescript',
          reExports: [{ specifier: './b', exportedNames: ['b'] }],
          declarations: [{ name: 'Greeter', symbolId: sym.id }],
        },
      },
    })

    // Returned analysis preserves full own-file data for immediate disk staging
    expect(fullReturned.imports).toHaveLength(1)
    expect(fullReturned.parserState?.['declarations']).toBeDefined()

    // Retained session state is stripped to lightweight symbols + compact cross-file stub
    const storedSym = session.findSymbolById(sym.id)
    expect(storedSym?.comment).toBeUndefined()
    expect(storedSym?.declarationText).toBeUndefined()
    expect(storedSym?.returnTypeText).toBeUndefined()
    expect(storedSym?.returnTypeSupplement).toBeUndefined()
    expect(storedSym?.throwsText).toBeUndefined()
    expect(storedSym?.throwsSupplement).toBeUndefined()
    expect(storedSym?.projectRelativePath).toBe('')
    expect(storedSym?.selectionRange).toEqual({
      startLine: 0,
      startColumn: 0,
      endLine: 0,
      endColumn: 0,
    })

    const retainedAnalysis = session.getAnalysis('core:src/a.ts')
    expect(retainedAnalysis?.imports).toEqual([])
    expect(retainedAnalysis?.fileDescription).toBeUndefined()
    expect(retainedAnalysis?.parserState?.['reExports']).toEqual([
      { specifier: './b', exportedNames: ['b'] },
    ])
    expect(retainedAnalysis?.parserState?.['declarations']).toBeUndefined()

    // addRelations does not retain write-only relation list in compactMemory mode
    session.addRelations([
      createRelation({ source: sym.id, target: sym.id, type: RelationType.Extends }),
    ])
    expect(session.getRelations()).toEqual([])
  })

  it('uses summary store reads, persists disk-streamed content, and avoids duplicate incremental hydration', async () => {
    const root = makeTempDir('code-graph-indexer-bounds-')
    const srcDir = join(root, 'src')
    mkdirSync(srcDir, { recursive: true })
    const fileA = join(srcDir, 'a.ts')
    const fileB = join(srcDir, 'b.ts')
    const readme = join(root, 'README.md')
    writeFileSync(fileA, 'export function greet(): string { return "hi" }\n', 'utf-8')
    writeFileSync(
      fileB,
      'import { greet } from "./a.js"\nexport function run(): string { return greet() }\n',
      'utf-8',
    )
    writeFileSync(readme, '# Project Readme\nStreamed from disk.\n', 'utf-8')

    const store = new InMemoryGraphStore()
    await store.open()
    const getAllFilesSpy = vi.spyOn(store, 'getAllFiles')
    const getAllDocumentsSpy = vi.spyOn(store, 'getAllDocuments')
    const getAllSpecsSpy = vi.spyOn(store, 'getAllSpecs')
    const getAllFileSummariesSpy = vi.spyOn(store, 'getAllFileSummaries')
    const getAllDocumentSummariesSpy = vi.spyOn(store, 'getAllDocumentSummaries')
    const getAllSpecSummariesSpy = vi.spyOn(store, 'getAllSpecSummaries')

    const registry = new AdapterRegistry()
    registry.register(new TypeScriptLanguageAdapter())
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
    )

    const options = {
      projectRoot: root,
      vcsRoot: null,
      workspaces: [
        {
          name: 'app',
          codeRoot: root,
          prefix: null,
          isExternal: false,
          ownership: 'owned' as const,
          specRepo: makeMockSpecRepository([]),
        },
      ],
      graphConfig: {},
    }

    // Full initial index
    const first = await indexer.execute(options)
    expect(first.errors).toEqual([])
    expect(getAllFileSummariesSpy).toHaveBeenCalled()
    expect(getAllDocumentSummariesSpy).toHaveBeenCalled()
    expect(getAllSpecSummariesSpy).toHaveBeenCalled()
    expect(getAllFilesSpy).not.toHaveBeenCalled()
    expect(getAllDocumentsSpy).not.toHaveBeenCalled()
    expect(getAllSpecsSpy).not.toHaveBeenCalled()

    // Persisted content matches disk files even though content was omitted from Pass 1 staging
    expect((await store.getFile('app:src/a.ts'))?.content).toContain('export function greet()')
    expect((await store.getDocument('app:README.md'))?.content).toContain('Streamed from disk.')

    // Incremental edit to b.ts leaves a.ts unchanged and re-hydrates via findSymbolSummaries
    const findSymbolSummariesSpy = vi.spyOn(store, 'findSymbolSummaries')
    const hydratedFiles: string[] = []
    let greetCountInSession = 0
    const origHydrate = InMemoryIndexSession.prototype.hydratePersistedFile
    const hydrateSpy = vi
      .spyOn(InMemoryIndexSession.prototype, 'hydratePersistedFile')
      .mockImplementation(function (this: InMemoryIndexSession, file, symbols) {
        hydratedFiles.push(file.path)
        origHydrate.call(this, file, symbols)
        greetCountInSession = this.findSymbolsByName('greet').length
      })
    try {
      writeFileSync(
        fileB,
        'import { greet } from "./a.js"\nexport function run(): string { return greet() + "!" }\n',
        'utf-8',
      )
      const second = await indexer.execute(options)
      expect(second.errors).toEqual([])
      expect(findSymbolSummariesSpy).toHaveBeenCalled()
      expect((await store.getFile('app:src/b.ts'))?.content).toContain('greet() + "!"')
      // Verify directly on the session that a.ts was hydrated once and greet is not duplicated
      expect(hydratedFiles.filter((p) => p === 'app:src/a.ts')).toHaveLength(1)
      expect(greetCountInSession).toBe(1)
    } finally {
      hydrateSpy.mockRestore()
    }
  })

  it('omits raw content from Pass 1 staging JSON and streams large content in multiple mini-batches', async () => {
    const root = makeTempDir('code-graph-stream-batches-')
    const srcDir = join(root, 'src')
    mkdirSync(srcDir, { recursive: true })
    const commentBlock = '// padding line for bounded mini-batch streaming verification\n'.repeat(
      1_300,
    )
    for (let i = 1; i <= 30; i++) {
      writeFileSync(
        join(srcDir, `big${String(i)}.ts`),
        `export const big${String(i)} = ${String(i)}\n${commentBlock}`,
        'utf-8',
      )
    }
    writeFileSync(join(root, 'BIG_DOC.md'), `# Big Doc\n${commentBlock}`, 'utf-8')

    const storageRoot = makeTempDir('code-graph-stream-storage-')
    const store = new InMemoryGraphStore()
    Object.defineProperty(store, 'storagePath', { value: storageRoot })
    await store.open()
    let writeFilesCalls = 0
    const stagingMetaContentFlags: boolean[] = []
    const origBegin = store.beginBulkIndexSession.bind(store)
    vi.spyOn(store, 'beginBulkIndexSession').mockImplementation((meta) => {
      const session = origBegin(meta)
      const origWriteFiles = session.writeFiles.bind(session)
      session.writeFiles = async (files) => {
        writeFilesCalls++
        // Inspect live Pass 1 staging JSON files under {storagePath}/tmp while bulk load is active
        if (stagingMetaContentFlags.length === 0) {
          const tmpBase = join(storageRoot, 'tmp')
          for (const dir of readdirSync(tmpBase)) {
            const fullDir = join(tmpBase, dir)
            for (const f of readdirSync(fullDir)) {
              if (f.startsWith('pass1-meta-') && f.endsWith('.json')) {
                const raw = readFileSync(join(fullDir, f), 'utf-8')
                const parsed = JSON.parse(raw) as {
                  readonly files?: ReadonlyArray<Record<string, unknown>>
                  readonly documents?: ReadonlyArray<Record<string, unknown>>
                }
                for (const entry of parsed.files ?? []) {
                  stagingMetaContentFlags.push('content' in entry)
                }
                for (const entry of parsed.documents ?? []) {
                  stagingMetaContentFlags.push('content' in entry)
                }
              }
            }
          }
        }
        return origWriteFiles(files)
      }
      return session
    })

    const registry = new AdapterRegistry()
    registry.register(new TypeScriptLanguageAdapter())
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
    )

    const result = await indexer.execute({
      projectRoot: root,
      vcsRoot: null,
      workspaces: [
        {
          name: 'app',
          codeRoot: root,
          prefix: null,
          isExternal: false,
          ownership: 'owned' as const,
          specRepo: makeMockSpecRepository([]),
        },
      ],
      graphConfig: {},
    })
    expect(result.errors).toEqual([])
    // Two ~1.2 MiB files exceed the 2 MiB mini-batch budget and must split across >= 2 writeFiles calls
    expect(writeFilesCalls).toBeGreaterThanOrEqual(2)
    expect(stagingMetaContentFlags.length).toBeGreaterThan(0)
    expect(stagingMetaContentFlags.every((hasContent) => hasContent === false)).toBe(true)
    expect((await store.getFile('app:src/big1.ts'))?.content).toContain('export const big1')
    expect((await store.getDocument('app:BIG_DOC.md'))?.content).toContain('# Big Doc')
  })

  it('produces exact graph-content equivalence between clean full rebuild and incremental rebuild on a multi-workspace fixture', async () => {
    const repoRoot = makeTempDir('code-graph-equiv-repo-')
    const sharedRoot = join(repoRoot, 'packages', 'shared')
    const appRoot = join(repoRoot, 'packages', 'app')
    mkdirSync(join(sharedRoot, 'src'), { recursive: true })
    mkdirSync(join(appRoot, 'src'), { recursive: true })

    writeFileSync(
      join(sharedRoot, 'src', 'math.ts'),
      'export function addNumbers(a: number, b: number): number { return a + b }\n',
      'utf-8',
    )
    writeFileSync(
      join(sharedRoot, 'README.md'),
      '# Shared Package\nProvides addNumbers.\n',
      'utf-8',
    )
    const appMain = join(appRoot, 'src', 'main.ts')
    writeFileSync(
      appMain,
      'import { addNumbers } from "../../shared/src/math.js"\nexport function compute(): number { return addNumbers(1, 2) }\n',
      'utf-8',
    )

    const workspaces = [
      {
        name: 'shared',
        codeRoot: sharedRoot,
        prefix: null,
        isExternal: false,
        ownership: 'owned' as const,
        specRepo: makeMockSpecRepository([]),
      },
      {
        name: 'app',
        codeRoot: appRoot,
        prefix: null,
        isExternal: false,
        ownership: 'owned' as const,
        specRepo: makeMockSpecRepository([]),
      },
    ]

    const makeIndexer = (store: SQLiteGraphStore): IndexCodeGraph => {
      const registry = new AdapterRegistry()
      registry.register(new TypeScriptLanguageAdapter())
      return new IndexCodeGraph(
        store,
        registry,
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
      )
    }

    const incStore = new SQLiteGraphStore(makeTempDir('code-graph-equiv-inc-'))
    const fullStore = new SQLiteGraphStore(makeTempDir('code-graph-equiv-full-'))
    await incStore.open()
    await fullStore.open()
    try {
      const incIndexer = makeIndexer(incStore)
      expect(
        (
          await incIndexer.execute({
            projectRoot: repoRoot,
            vcsRoot: null,
            workspaces,
            graphConfig: {},
          })
        ).errors,
      ).toEqual([])

      // Mutate app/src/main.ts and run incremental update on incStore
      writeFileSync(
        appMain,
        'import { addNumbers } from "../../shared/src/math.js"\nexport function compute(): number { return addNumbers(10, 20) }\n',
        'utf-8',
      )
      expect(
        (
          await incIndexer.execute({
            projectRoot: repoRoot,
            vcsRoot: null,
            workspaces,
            graphConfig: {},
          })
        ).errors,
      ).toEqual([])

      // Run clean full index on fullStore against the exact same workspace state
      const fullIndexer = makeIndexer(fullStore)
      expect(
        (
          await fullIndexer.execute({
            projectRoot: repoRoot,
            vcsRoot: null,
            workspaces,
            graphConfig: {},
          })
        ).errors,
      ).toEqual([])

      expect(await incStore.getAllFiles()).toEqual(await fullStore.getAllFiles())
      expect(await incStore.getAllDocuments()).toEqual(await fullStore.getAllDocuments())
      const incSymbols = await incStore.findSymbols({})
      const fullSymbols = await fullStore.findSymbols({})
      expect(incSymbols).toEqual(fullSymbols)
      const incFiles = await incStore.getAllFileSummaries()
      for (const file of incFiles) {
        expect(await incStore.getImporters(file.path)).toEqual(
          await fullStore.getImporters(file.path),
        )
        expect(await incStore.getImportees(file.path)).toEqual(
          await fullStore.getImportees(file.path),
        )
      }
      for (const sym of incSymbols) {
        expect(await incStore.getCallers(sym.id)).toEqual(await fullStore.getCallers(sym.id))
        expect(await incStore.getCallees(sym.id)).toEqual(await fullStore.getCallees(sym.id))
      }
      expect(await incStore.getFileImporterCounts()).toEqual(
        await fullStore.getFileImporterCounts(),
      )
      expect(await incStore.getIncomingSymbolDependencies()).toEqual(
        await fullStore.getIncomingSymbolDependencies(),
      )
      const { lastIndexedAt: _incAt, ...incStats } = await incStore.getStatistics()
      const { lastIndexedAt: _fullAt, ...fullStats } = await fullStore.getStatistics()
      expect(incStats).toEqual(fullStats)
      expect(await incStore.getAllSpecs()).toEqual(await fullStore.getAllSpecs())
      expect(await incStore.getAllReferenceFacts()).toEqual(await fullStore.getAllReferenceFacts())
      expect(await incStore.searchSymbols({ query: 'addNumbers', limit: 10 })).toEqual(
        await fullStore.searchSymbols({ query: 'addNumbers', limit: 10 }),
      )
      expect(await incStore.searchDocuments({ query: 'Provides', limit: 10 })).toEqual(
        await fullStore.searchDocuments({ query: 'Provides', limit: 10 }),
      )
    } finally {
      await incStore.close()
      await fullStore.close()
    }
  })
})
