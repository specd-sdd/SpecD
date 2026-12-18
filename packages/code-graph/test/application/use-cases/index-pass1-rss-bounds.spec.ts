import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  IndexCodeGraph,
  groupIntoChunks,
} from '../../../src/application/use-cases/index-code-graph.js'
import { createCodeGraphProvider } from '../../../src/composition/create-code-graph-provider.js'
import { ChildProcessPass1ChunkAnalyzer } from '../../../src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'
import { type LanguageAdapter } from '../../../src/domain/value-objects/language-adapter.js'
import * as publicExports from '../../../src/public.js'

describe('Pass 1 native RSS bounds', () => {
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

  it('splits large file sets by both byte budget and per-chunk file cap', () => {
    const tuples: Array<[string, string]> = []
    for (let i = 0; i < 300; i++) {
      tuples.push([`app:src/f${String(i)}.ts`, `/virtual/f${String(i)}.ts`])
    }
    // 300 tiny files (< 1 MiB total) must still split under the 250-file cap
    const byFileCap = groupIntoChunks(tuples, 1 * 1024 * 1024, () => 100)
    expect(byFileCap).toHaveLength(2)
    expect(byFileCap[0]).toHaveLength(250)
    expect(byFileCap[1]).toHaveLength(50)

    // Byte budget still splits smaller file counts
    const byBytes = groupIntoChunks(tuples.slice(0, 10), 1000, () => 400, 250)
    expect(byBytes.length).toBeGreaterThanOrEqual(4)
  })

  it('yields via setImmediate on every file when closing a non-empty parser epoch', async () => {
    const root = makeTempDir('code-graph-pass1-yield-')
    const srcDir = join(root, 'src')
    mkdirSync(srcDir, { recursive: true })
    for (let i = 0; i < 5; i++) {
      writeFileSync(
        join(srcDir, `m${String(i)}.ts`),
        `export const v${String(i)} = ${String(i)}\n`,
        'utf-8',
      )
    }

    const store = new InMemoryGraphStore()
    await store.open()

    const makeMockAdapter = (registerResource: boolean): LanguageAdapter => ({
      languages: () => ['typescript'],
      extensions: () => ({ '.ts': 'typescript' }),
      resolutionManifests: () => [],
      analyzeFile: (_filePath, _content, ctx) => {
        if (registerResource) {
          ctx.session.parserResources.register({ fake: true })
        }
        return {
          language: 'typescript',
          symbols: [],
          imports: [],
          bindingFacts: [],
          callFacts: [],
        }
      },
      resolveImports: () => ({ importMap: new Map(), fileImports: [], steps: [], diagnostics: [] }),
      buildRelations: () => [],
    })

    const runWithAdapter = async (registerResource: boolean): Promise<number> => {
      const registry = new AdapterRegistry()
      registry.register(makeMockAdapter(registerResource))
      const indexer = new IndexCodeGraph(
        store,
        registry,
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
      )
      const spy = vi.spyOn(globalThis, 'setImmediate')
      try {
        await indexer.execute({
          projectRoot: root,
          vcsRoot: null,
          workspaces: [
            {
              name: 'app',
              codeRoot: root,
              prefix: null,
              isExternal: false,
              ownership: 'owned',
              specRepo: makeMockSpecRepository([]),
            },
          ],
          graphConfig: {},
          force: true,
        })
        return spy.mock.calls.length
      } finally {
        spy.mockRestore()
      }
    }

    const withResourcesYields = await runWithAdapter(true)
    const withoutResourcesYields = await runWithAdapter(false)
    expect(withResourcesYields).toBeGreaterThanOrEqual(5)
    expect(withoutResourcesYields).toBe(0)
  })

  it('falls back to in-process Pass 1 for small chunks and excluded custom languages', () => {
    const analyzer = new ChildProcessPass1ChunkAnalyzer({
      minFilesForWorker: 20,
      excludedLanguages: new Set(['python']),
    })

    const makeInput = (language: string, idx: number) => ({
      prefixedPath: `app:src/f${String(idx)}.ts`,
      absPath: join(tmpdir(), `f${String(idx)}.ts`),
      relPath: `src/f${String(idx)}.ts`,
      language,
      workspaceName: 'app',
    })

    // Below both file and byte thresholds -> false
    expect(
      analyzer.canAnalyzeChunk(Array.from({ length: 19 }, (_, i) => makeInput('typescript', i))),
    ).toBe(false)
    // Fewer than 20 files but >= 256 KiB total bytes -> true (heavy chunks must still run out of process)
    expect(
      analyzer.canAnalyzeChunk([
        { ...makeInput('typescript', 0), sizeBytes: 150_000 },
        { ...makeInput('typescript', 1), sizeBytes: 150_000 },
      ]),
    ).toBe(true)
    // At threshold with built-in language -> true
    expect(
      analyzer.canAnalyzeChunk(Array.from({ length: 20 }, (_, i) => makeInput('typescript', i))),
    ).toBe(true)
    // Contains excluded custom-override language -> false
    expect(
      analyzer.canAnalyzeChunk([
        ...Array.from({ length: 19 }, (_, i) => makeInput('typescript', i)),
        makeInput('python', 20),
      ]),
    ).toBe(false)
  })

  it('executes qualifying chunks in recyclable child processes, cleans up JSONL, and produces identical SQLite graph content', async () => {
    const repoRoot = makeTempDir('code-graph-pass1-equiv-')
    const sharedRoot = join(repoRoot, 'packages', 'shared')
    const appRoot = join(repoRoot, 'packages', 'app')
    mkdirSync(join(sharedRoot, 'src'), { recursive: true })
    mkdirSync(join(appRoot, 'src'), { recursive: true })

    writeFileSync(
      join(sharedRoot, 'src', 'math.ts'),
      'export function multiply(a: number, b: number): number { return a * b }\n',
      'utf-8',
    )
    writeFileSync(join(sharedRoot, 'README.md'), '# Shared Math\nProvides multiply.\n', 'utf-8')
    writeFileSync(
      join(appRoot, 'src', 'main.ts'),
      'import { multiply } from "../../shared/src/math.js"\nexport function runCalc(): number { return multiply(3, 4) }\n',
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

    const inProcStore = new SQLiteGraphStore(makeTempDir('code-graph-inproc-store-'))
    const workerStoragePath = makeTempDir('code-graph-worker-store-')
    const workerStore = new SQLiteGraphStore(workerStoragePath)
    await inProcStore.open()
    await workerStore.open()

    try {
      const makeRegistry = (): AdapterRegistry => {
        const reg = new AdapterRegistry()
        reg.register(new TypeScriptLanguageAdapter())
        return reg
      }

      const inProcIndexer = new IndexCodeGraph(
        inProcStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
      )

      const workerAnalyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })
      const analyzeChunkSpy = vi.spyOn(workerAnalyzer, 'analyzeChunk')
      const workerIndexer = new IndexCodeGraph(
        workerStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
        workerAnalyzer,
      )

      const inProcResult = await inProcIndexer.execute({
        projectRoot: repoRoot,
        vcsRoot: null,
        workspaces,
        graphConfig: {},
      })
      const workerResult = await workerIndexer.execute({
        projectRoot: repoRoot,
        vcsRoot: null,
        workspaces,
        graphConfig: {},
      })

      expect(inProcResult.errors).toEqual([])
      expect(workerResult.errors).toEqual([])
      expect(analyzeChunkSpy).toHaveBeenCalledTimes(1)

      // No leftover stage directories or pass1-drafts-*.jsonl files under {storagePath}/tmp
      const tmpDir = join(workerStoragePath, 'tmp')
      expect(readdirSync(tmpDir).filter((name) => name.startsWith('index-stage-'))).toEqual([])

      // Exact persisted graph-content equivalence
      expect(await workerStore.getAllFiles()).toEqual(await inProcStore.getAllFiles())
      expect(await workerStore.getAllDocuments()).toEqual(await inProcStore.getAllDocuments())
      expect(await workerStore.findSymbols({})).toEqual(await inProcStore.findSymbols({}))
      expect(await workerStore.getAllSpecs()).toEqual(await inProcStore.getAllSpecs())
      expect(await workerStore.getAllReferenceFacts()).toEqual(
        await inProcStore.getAllReferenceFacts(),
      )
      expect(await workerStore.getIncomingSymbolDependencies()).toEqual(
        await inProcStore.getIncomingSymbolDependencies(),
      )
      const { lastIndexedAt: _a, ...inProcStats } = await inProcStore.getStatistics()
      const { lastIndexedAt: _b, ...workerStats } = await workerStore.getStatistics()
      expect(workerStats).toEqual(inProcStats)
      expect(await workerStore.searchSymbols({ query: 'multiply', limit: 10 })).toEqual(
        await inProcStore.searchSymbols({ query: 'multiply', limit: 10 }),
      )
      expect(await workerStore.searchDocuments({ query: 'Provides', limit: 10 })).toEqual(
        await inProcStore.searchDocuments({ query: 'Provides', limit: 10 }),
      )
    } finally {
      await inProcStore.close()
      await workerStore.close()
    }
  })

  it('keeps Pass 1 worker implementation internal to infrastructure and excluded from public barrel', () => {
    const exportedKeys = Object.keys(publicExports)
    expect(exportedKeys).not.toContain('ChildProcessPass1ChunkAnalyzer')
    expect(exportedKeys).not.toContain('resolvePass1WorkerPath')
  })

  it('wires ChildProcessPass1ChunkAnalyzer by default in createCodeGraphProvider and respects custom adapters', async () => {
    const repoRoot = makeTempDir('code-graph-provider-pass1-')
    const srcDir = join(repoRoot, 'src')
    mkdirSync(srcDir, { recursive: true })
    for (let i = 0; i < 20; i++) {
      writeFileSync(
        join(srcDir, `mod${String(i)}.ts`),
        `export function fn${String(i)}(): number { return ${String(i)} }\n`,
        'utf-8',
      )
    }

    const analyzeChunkSpy = vi.spyOn(ChildProcessPass1ChunkAnalyzer.prototype, 'analyzeChunk')
    const defaultProvider = createCodeGraphProvider({
      storagePath: makeTempDir('code-graph-provider-default-store-'),
      projectRoot: repoRoot,
    })
    await defaultProvider.open()
    try {
      const result = await defaultProvider.index({
        projectRoot: repoRoot,
        vcsRoot: null,
        workspaces: [
          {
            name: 'app',
            codeRoot: repoRoot,
            prefix: null,
            isExternal: false,
            ownership: 'owned',
            specRepo: makeMockSpecRepository([]),
          },
        ],
        graphConfig: {},
      })
      expect(result.errors).toEqual([])
      expect(analyzeChunkSpy).toHaveBeenCalledTimes(1)
      expect((await defaultProvider.findSymbols({ name: 'fn0' })).length).toBe(1)
    } finally {
      await defaultProvider.close()
    }

    // Custom TypeScript adapter excludes 'typescript' from worker execution
    analyzeChunkSpy.mockClear()
    const customProvider = createCodeGraphProvider({
      storagePath: makeTempDir('code-graph-provider-custom-store-'),
      projectRoot: repoRoot,
      adapters: [new TypeScriptLanguageAdapter()],
    })
    await customProvider.open()
    try {
      const result = await customProvider.index({
        projectRoot: repoRoot,
        vcsRoot: null,
        workspaces: [
          {
            name: 'app',
            codeRoot: repoRoot,
            prefix: null,
            isExternal: false,
            ownership: 'owned',
            specRepo: makeMockSpecRepository([]),
          },
        ],
        graphConfig: {},
      })
      expect(result.errors).toEqual([])
      expect(analyzeChunkSpy).not.toHaveBeenCalled()
      expect((await customProvider.findSymbols({ name: 'fn0' })).length).toBe(1)
    } finally {
      analyzeChunkSpy.mockRestore()
      await customProvider.close()
    }
  })

  it('runs small chunks in-process end-to-end without calling analyzeChunk', async () => {
    const repoRoot = makeTempDir('code-graph-pass1-fallback-e2e-')
    const srcDir = join(repoRoot, 'src')
    mkdirSync(srcDir, { recursive: true })
    writeFileSync(join(srcDir, 'tiny.ts'), 'export const tiny = 1\n', 'utf-8')

    const store = new InMemoryGraphStore()
    await store.open()
    const registry = new AdapterRegistry()
    registry.register(new TypeScriptLanguageAdapter())
    const analyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 20 })
    const spy = vi.spyOn(analyzer, 'analyzeChunk')
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
      analyzer,
    )

    const result = await indexer.execute({
      projectRoot: repoRoot,
      vcsRoot: null,
      workspaces: [
        {
          name: 'app',
          codeRoot: repoRoot,
          prefix: null,
          isExternal: false,
          ownership: 'owned',
          specRepo: makeMockSpecRepository([]),
        },
      ],
      graphConfig: {},
    })
    expect(result.errors).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    expect((await store.findSymbols({ name: 'tiny' })).length).toBe(1)
  })

  it('captures per-file worker errors in JSONL and rejects cleanly on worker crash', async () => {
    const stageDir = makeTempDir('code-graph-pass1-err-')
    const outputJsonlPath = join(stageDir, 'pass1-drafts-00000.jsonl')
    const analyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })

    // Missing file on disk produces an { ok: false } JSONL record without crashing the chunk
    const errRes = await analyzer.analyzeChunk({
      chunkIndex: 0,
      stageDir,
      outputJsonlPath,
      files: [
        {
          prefixedPath: 'app:src/missing.ts',
          absPath: join(stageDir, 'does-not-exist.ts'),
          relPath: 'src/missing.ts',
          language: 'typescript',
          workspaceName: 'app',
        },
      ],
    })
    expect(errRes.errorCount).toBe(1)
    expect(errRes.processedCount).toBe(1)
    const rawLine = readFileSync(outputJsonlPath, 'utf-8').trim()
    expect(JSON.parse(rawLine)).toMatchObject({ ok: false, prefixedPath: 'app:src/missing.ts' })

    // Crashing worker rejects with descriptive error
    const badWorker = new ChildProcessPass1ChunkAnalyzer({
      minFilesForWorker: 1,
      workerPath: join(stageDir, 'nonexistent-worker.js'),
    })
    await expect(
      badWorker.analyzeChunk({
        chunkIndex: 1,
        stageDir,
        outputJsonlPath: join(stageDir, 'pass1-drafts-00001.jsonl'),
        files: [],
      }),
    ).rejects.toThrow(/exited unexpectedly|failed to start/)
  })
})
