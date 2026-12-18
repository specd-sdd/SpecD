import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse, Lang, type SgNode } from '@ast-grep/napi'
import {
  buildAstKindIndex,
  hasDescendantOfKind,
} from '../../../src/infrastructure/tree-sitter/ast-index.js'
import {
  Pass1ChunkAnalyzer,
  type Pass1ChunkRequest,
  type Pass1ChunkResult,
  resolveDefaultPass1Concurrency,
} from '../../../src/application/ports/pass1-chunk-analyzer.js'
import {
  ADAPTIVE_GC_BYTES_THRESHOLD,
  LARGE_FILE_GC_BYTES_THRESHOLD,
  shouldTriggerAdaptiveGc,
} from '../../../src/infrastructure/pass1-worker/adaptive-gc-policy.js'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { InMemoryIndexSession } from '../../../src/application/use-cases/in-memory-index-session.js'
import { type Relation } from '../../../src/domain/value-objects/relation.js'
import { ChildProcessPass1ChunkAnalyzer } from '../../../src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { PhpLanguageAdapter } from '../../../src/infrastructure/tree-sitter/php-language-adapter.js'
import { PythonLanguageAdapter } from '../../../src/infrastructure/tree-sitter/python-language-adapter.js'
import { GoLanguageAdapter } from '../../../src/infrastructure/tree-sitter/go-language-adapter.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'
import { createImportResolutionContext } from '../../helpers/import-resolution-context.js'

const GIB = 1024 * 1024 * 1024

describe('Indexing performance optimizations', () => {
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

  it('buildAstKindIndex preserves exact pre-order DFS order and hasDescendantOfKind short-circuits', () => {
    const code = `
      export class Calc {
        add(a: number, b: number): number { return helper(a + b) }
      }
      function helper(x: number): number { return Math.abs(x) }
    `
    const root = parse(Lang.TypeScript, code).root()
    const kinds = new Set([
      'class_declaration',
      'method_definition',
      'function_declaration',
      'call_expression',
    ])

    // Reference naive DFS
    const expected: SgNode[] = []
    const walk = (n: SgNode): void => {
      if (kinds.has(String(n.kind()))) expected.push(n)
      for (const c of n.children()) walk(c)
    }
    walk(root)

    const idx = buildAstKindIndex(root, kinds)
    const actual = idx.getMany(kinds)
    expect(actual.map((n) => `${String(n.kind())}@${String(n.range().start.index)}`)).toEqual(
      expected.map((n) => `${String(n.kind())}@${String(n.range().start.index)}`),
    )
    expect(idx.get('call_expression')).toHaveLength(2)
    expect(idx.get('nonexistent_kind')).toEqual([])

    expect(hasDescendantOfKind(root, new Set(['call_expression']))).toBe(true)
    expect(hasDescendantOfKind(root, new Set(['new_expression']))).toBe(false)
  })

  it('resolveDefaultPass1Concurrency respects CPU and RAM bounds including non-finite inputs', () => {
    expect(resolveDefaultPass1Concurrency(2, 4 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(4, 8 * GIB)).toBe(3)
    expect(resolveDefaultPass1Concurrency(10, 16 * GIB)).toBe(4)
    expect(resolveDefaultPass1Concurrency(16, 4 * GIB)).toBe(2)
    expect(resolveDefaultPass1Concurrency(1, 1 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(0, 8 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(-4, 8 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(Number.NaN, 8 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(Number.POSITIVE_INFINITY, 8 * GIB)).toBe(1)
    expect(resolveDefaultPass1Concurrency(8, Number.NaN)).toBe(1)
    expect(resolveDefaultPass1Concurrency(8, 0)).toBe(1)
  })

  it('shouldTriggerAdaptiveGc honors 128 KiB accumulated and 32 KiB single-file thresholds', () => {
    expect(ADAPTIVE_GC_BYTES_THRESHOLD).toBe(128 * 1024)
    expect(LARGE_FILE_GC_BYTES_THRESHOLD).toBe(32 * 1024)
    expect(shouldTriggerAdaptiveGc(4 * 1024, 4 * 1024)).toBe(false)
    expect(shouldTriggerAdaptiveGc(128 * 1024 - 1, 32 * 1024 - 1)).toBe(false)
    expect(shouldTriggerAdaptiveGc(32 * 1024, 32 * 1024)).toBe(true)
    expect(shouldTriggerAdaptiveGc(128 * 1024, 1024)).toBe(true)
  })

  it('PhpLanguageAdapter caches Pass 2 workspace namespace symbol groups in session adapter state', () => {
    const adapter = new PhpLanguageAdapter()
    const session = new InMemoryIndexSession()
    const fileA = 'app:src/Greeter.php'
    const fileB = 'app:src/Runner.php'
    const fileC = 'app:src/Caller.php'
    const codeA =
      '<?php\nnamespace App;\nclass Greeter { public function greet(): string { return "hi"; } }\n'
    const codeB =
      '<?php\nnamespace App;\nfunction run(): string { $g = new Greeter(); return $g->greet(); }\n'
    const codeC =
      '<?php\nnamespace App;\nfunction invoke(): string { $g = new Greeter(); return $g->greet(); }\n'

    const draftA = adapter.analyzeFile(fileA, codeA, { session, workspaceName: 'app' })
    const draftB = adapter.analyzeFile(fileB, codeB, { session, workspaceName: 'app' })
    const draftC = adapter.analyzeFile(fileC, codeC, { session, workspaceName: 'app' })
    for (const [filePath, hash, draft] of [
      [fileA, 'hash-a', draftA],
      [fileB, 'hash-b', draftB],
      [fileC, 'hash-c', draftC],
    ] as const) {
      session.registerFile({
        filePath,
        projectRelativePath: filePath.slice('app:'.length),
        language: 'php',
        workspace: 'app',
        contentHash: hash,
        category: 'source',
      })
      session.registerAnalysis({ filePath, analysis: draft })
    }
    const analysisB = session.getAnalysis(fileB)!
    const analysisC = session.getAnalysis(fileC)!

    const getAllFilePathsSpy = vi.spyOn(session, 'getAllFilePaths')
    const importCtx = createImportResolutionContext({
      session,
      qualifiedNames: session.getQualifiedNames(),
    })
    const resolvedB = adapter.resolveImports(analysisB, importCtx)
    const resolvedC = adapter.resolveImports(analysisC, importCtx)
    adapter.buildRelations(analysisB, { session, resolvedImports: resolvedB })
    const callsAfterFirst = getAllFilePathsSpy.mock.calls.length
    expect(callsAfterFirst).toBeGreaterThan(0)
    expect(session.getAdapterState('php-namespace-symbol-groups')).toBeDefined()

    adapter.buildRelations(analysisC, { session, resolvedImports: resolvedC })
    // Second file in the same session reuses cached namespace groups without rescanning all files
    expect(getAllFilePathsSpy.mock.calls.length).toBe(callsAfterFirst)
  })

  it('produces identical SQLite graph content across parallel (concurrency=2), serial (concurrency=1), and in-process Pass 1', async () => {
    const repoRoot = makeTempDir('code-graph-parallel-equiv-')
    const srcDir = join(repoRoot, 'src')
    mkdirSync(srcDir, { recursive: true })

    // Create 6 code files across TS, PHP, Python, Go so small chunkBytes splits into 3+ chunks
    writeFileSync(
      join(srcDir, 'a.ts'),
      'export function alpha(x: number): number { return x + 1 }\n',
      'utf-8',
    )
    writeFileSync(
      join(srcDir, 'b.ts'),
      'import { alpha } from "./a.js"\nexport function beta(): number { return alpha(41) }\n',
      'utf-8',
    )
    writeFileSync(
      join(srcDir, 'c.php'),
      '<?php\nnamespace App;\nclass Greeter { public function greet(): string { return "hi"; } }\n',
      'utf-8',
    )
    writeFileSync(
      join(srcDir, 'd.php'),
      '<?php\nnamespace App;\nfunction run(): string { $g = new Greeter(); return $g->greet(); }\n',
      'utf-8',
    )
    writeFileSync(
      join(srcDir, 'e.py'),
      'def compute(n: int) -> int:\n    def inner(v: int) -> int:\n        return v * 2\n    return inner(n)\n',
      'utf-8',
    )
    writeFileSync(
      join(srcDir, 'f.go'),
      'package app\nfunc Add(a int, b int) int { return a + b }\nfunc Main() int { return Add(1, 2) }\n',
      'utf-8',
    )

    const workspaces = [
      {
        name: 'app',
        codeRoot: repoRoot,
        prefix: null,
        isExternal: false,
        ownership: 'owned' as const,
        specRepo: makeMockSpecRepository([]),
      },
    ]

    const makeRegistry = (): AdapterRegistry => {
      const reg = new AdapterRegistry()
      reg.register(new TypeScriptLanguageAdapter())
      reg.register(new PhpLanguageAdapter())
      reg.register(new PythonLanguageAdapter())
      reg.register(new GoLanguageAdapter())
      return reg
    }

    const inProcStore = new SQLiteGraphStore(makeTempDir('code-graph-perf-inproc-'))
    const serialStore = new SQLiteGraphStore(makeTempDir('code-graph-perf-serial-'))
    const parallelStore = new SQLiteGraphStore(makeTempDir('code-graph-perf-parallel-'))
    await inProcStore.open()
    await serialStore.open()
    await parallelStore.open()

    try {
      const inProc = new IndexCodeGraph(
        inProcStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
      )
      const serialAnalyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })
      const serial = new IndexCodeGraph(
        serialStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
        serialAnalyzer,
      )
      const parallelAnalyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })
      const parallelSpy = vi.spyOn(parallelAnalyzer, 'analyzeChunk')
      const parallel = new IndexCodeGraph(
        parallelStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
        parallelAnalyzer,
      )

      // Small chunkBytes (120 bytes) forces multiple chunks so parallel workers actually run concurrently
      const common = {
        projectRoot: repoRoot,
        vcsRoot: null,
        workspaces,
        graphConfig: {},
        chunkBytes: 120,
      }
      expect((await inProc.execute(common)).errors).toEqual([])
      expect((await serial.execute({ ...common, pass1Concurrency: 1 })).errors).toEqual([])
      expect((await parallel.execute({ ...common, pass1Concurrency: 2 })).errors).toEqual([])
      expect(parallelSpy.mock.calls.length).toBeGreaterThanOrEqual(3)

      for (const candidate of [serialStore, parallelStore]) {
        expect(await candidate.getAllFiles()).toEqual(await inProcStore.getAllFiles())
        expect(await candidate.getAllDocuments()).toEqual(await inProcStore.getAllDocuments())
        const refSymbols = await inProcStore.findSymbols({})
        expect(await candidate.findSymbols({})).toEqual(refSymbols)
        const allSymbolIds = refSymbols.map((sym) => sym.id)
        const allRelationTypes: Relation['type'][] = [
          'CALLS',
          'IMPORTS',
          'EXTENDS',
          'IMPLEMENTS',
          'USES_TYPE',
          'CONSTRUCTS',
          'EXPORTS',
        ]
        expect(await candidate.getIncomingSymbolRelations(allSymbolIds, allRelationTypes)).toEqual(
          await inProcStore.getIncomingSymbolRelations(allSymbolIds, allRelationTypes),
        )
        expect(await candidate.getOutgoingSymbolRelations(allSymbolIds, allRelationTypes)).toEqual(
          await inProcStore.getOutgoingSymbolRelations(allSymbolIds, allRelationTypes),
        )
        expect(await candidate.getAllSpecs()).toEqual(await inProcStore.getAllSpecs())
        expect(await candidate.getAllReferenceFacts()).toEqual(
          await inProcStore.getAllReferenceFacts(),
        )
        expect(await candidate.getIncomingSymbolDependencies()).toEqual(
          await inProcStore.getIncomingSymbolDependencies(),
        )
        expect(await candidate.searchSymbols({ query: 'alpha', limit: 10 })).toEqual(
          await inProcStore.searchSymbols({ query: 'alpha', limit: 10 }),
        )
        expect(await candidate.searchSymbols({ query: 'Greeter', limit: 10 })).toEqual(
          await inProcStore.searchSymbols({ query: 'Greeter', limit: 10 }),
        )
        const allPaths = (await inProcStore.getAllFiles()).map((f) => f.path)
        expect(await candidate.findIndexCoverage(allPaths)).toEqual(
          await inProcStore.findIndexCoverage(allPaths),
        )
        const { lastIndexedAt: _a, ...refStats } = await inProcStore.getStatistics()
        const { lastIndexedAt: _b, ...candStats } = await candidate.getStatistics()
        expect(candStats).toEqual(refStats)
      }
    } finally {
      await inProcStore.close()
      await serialStore.close()
      await parallelStore.close()
    }
  })

  it('guards non-finite and non-positive pass1Concurrency values and cleans up JSONL files on partial worker failure', async () => {
    const repoRoot = makeTempDir('code-graph-concurrency-guard-')
    const srcDir = join(repoRoot, 'src')
    mkdirSync(srcDir, { recursive: true })
    writeFileSync(join(srcDir, 'a.ts'), 'export function one(): number { return 1 }\n', 'utf-8')
    writeFileSync(join(srcDir, 'b.ts'), 'export function two(): number { return 2 }\n', 'utf-8')
    writeFileSync(join(srcDir, 'c.ts'), 'export function three(): number { return 3 }\n', 'utf-8')

    const workspaces = [
      {
        name: 'app',
        codeRoot: repoRoot,
        prefix: null,
        isExternal: false,
        ownership: 'owned' as const,
        specRepo: makeMockSpecRepository([]),
      },
    ]

    const makeRegistry = (): AdapterRegistry => {
      const reg = new AdapterRegistry()
      reg.register(new TypeScriptLanguageAdapter())
      return reg
    }

    // 1. Non-finite / non-positive pass1Concurrency values must not throw RangeError
    const guardStore = new SQLiteGraphStore(makeTempDir('code-graph-guard-store-'))
    await guardStore.open()
    try {
      const analyzer = new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })
      const indexer = new IndexCodeGraph(
        guardStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
        analyzer,
      )
      for (const badValue of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
        const res = await indexer.execute({
          projectRoot: repoRoot,
          vcsRoot: null,
          workspaces,
          graphConfig: {},
          force: true,
          chunkBytes: 40,
          pass1Concurrency: badValue,
        })
        expect(res.errors).toEqual([])
      }
    } finally {
      await guardStore.close()
    }

    // 2. Partial worker failure under pass1Concurrency > 1 cleans up all pass1-drafts-*.jsonl files
    const failStoreDir = makeTempDir('code-graph-fail-store-')
    const failStore = new SQLiteGraphStore(failStoreDir)
    await failStore.open()
    let capturedStageDir: string | undefined
    class FailingChunkAnalyzer extends Pass1ChunkAnalyzer {
      override canAnalyzeChunk(): boolean {
        return true
      }
      override analyzeChunk(input: Pass1ChunkRequest): Promise<Pass1ChunkResult> {
        capturedStageDir = input.stageDir
        mkdirSync(input.stageDir, { recursive: true })
        writeFileSync(input.outputJsonlPath, '{"ok":true}\n', 'utf-8')
        if (input.chunkIndex === 1) {
          return Promise.reject(new Error('Simulated parallel worker crash'))
        }
        return Promise.resolve({
          outputJsonlPath: input.outputJsonlPath,
          processedCount: input.files.length,
          errorCount: 0,
        })
      }
    }
    try {
      const indexer = new IndexCodeGraph(
        failStore,
        makeRegistry(),
        emptyResolutionManifestSource,
        emptyRepositoryRootSource,
        new NodeWorkspaceAccessibilitySource(),
        new FailingChunkAnalyzer(),
      )
      await expect(
        indexer.execute({
          projectRoot: repoRoot,
          vcsRoot: null,
          workspaces,
          graphConfig: {},
          chunkBytes: 40,
          pass1Concurrency: 2,
        }),
      ).rejects.toThrow('Simulated parallel worker crash')
      expect(capturedStageDir).toBeDefined()
      const leftover = capturedStageDir
        ? readdirSync(failStoreDir).filter((name) => name.includes('pass1-drafts'))
        : []
      expect(leftover).toEqual([])
    } finally {
      await failStore.close()
    }
  })
})
