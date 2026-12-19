import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { performance } from 'node:perf_hooks'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpecRepository, type SpecdConfig, type SpecRepository } from '@specd/core'
import Database from 'better-sqlite3'
import { IndexProjectGraph } from '../../../src/application/use-cases/index-project-graph.js'
import { createCodeGraphProvider } from '../../../src/composition/create-code-graph-provider.js'
import { SQLiteGraphStore } from '../../../src/infrastructure/sqlite/sqlite-graph-store.js'
import {
  type IndexWriteSession,
  type IndexWriteSessionMetadata,
  type ReferenceFactsWrite,
} from '../../../src/domain/ports/graph-store.js'
import { type Relation } from '../../../src/domain/value-objects/relation.js'
import {
  parseLogicalSymbol,
  SymbolSpace,
} from '../../../src/domain/value-objects/symbol-reference.js'
import { readStorageGeneration } from '../../../src/infrastructure/storage-generation.js'
import { readInstalledCodeGraphVersion } from '../../../src/application/use-cases/_shared/installed-code-graph-version.js'
import { buildProjectGraphConfig } from '../../../src/application/services/build-project-graph-config.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'
import { GraphStorageRecoveryRequiredError } from '../../../src/domain/errors/graph-storage-recovery-required-error.js'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { SearchCodeGraph } from '../../../src/application/use-cases/search-code-graph.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { GoLanguageAdapter } from '../../../src/infrastructure/tree-sitter/go-language-adapter.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'

const makeMockRepo = makeMockSpecRepository

interface SemanticMutationCase {
  readonly name: string
  readonly initial: Readonly<Record<string, string>>
  readonly final: Readonly<Record<string, string>>
}

const semanticMutationCases: readonly SemanticMutationCase[] = [
  {
    name: 'body',
    initial: { 'service.ts': 'export function run(): number { return 1 }\n' },
    final: { 'service.ts': 'export function run(): number { return 2 }\n' },
  },
  {
    name: 'move',
    initial: { 'service.ts': 'export function run(): number { return 1 }\n' },
    final: { 'service.ts': '\n\nexport function run(): number { return 1 }\n' },
  },
  {
    name: 'signature',
    initial: { 'service.ts': 'export function run(value: string): string { return value }\n' },
    final: {
      'service.ts': 'export function run(value: number): string { return String(value) }\n',
    },
  },
  {
    name: 'group',
    initial: { 'service.ts': 'export function run(value: string): string { return value }\n' },
    final: {
      'service.ts': [
        'export function run(value: string): string;',
        'export function run(value: number): string;',
        'export function run(value: string | number): string { return String(value) }',
        '',
      ].join('\n'),
    },
  },
  {
    name: 'owner',
    initial: { 'service.ts': 'export class First { run(): number { return 1 } }\n' },
    final: { 'service.ts': 'export class Second { run(): number { return 1 } }\n' },
  },
  {
    name: 'rename',
    initial: { 'service.ts': 'export function before(): number { return 1 }\n' },
    final: { 'service.ts': 'export function after(): number { return 1 }\n' },
  },
  {
    name: 'delete',
    initial: {
      'service.ts': 'export function run(): number { return 1 }\n',
      'obsolete.ts': 'export function obsolete(): number { return 0 }\n',
    },
    final: { 'service.ts': 'export function run(): number { return 1 }\n' },
  },
  {
    name: 'add',
    initial: { 'service.ts': 'export function run(): number { return 1 }\n' },
    final: {
      'service.ts': 'export function run(): number { return 1 }\n',
      'added.ts': 'export function added(): number { return 2 }\n',
    },
  },
  {
    name: 'newly resolvable',
    initial: {
      'consumer.ts':
        "import { target } from './target.js'; export function call(): number { return target() }\n",
    },
    final: {
      'consumer.ts':
        "import { target } from './target.js'; export function call(): number { return target() }\n",
      'target.ts': 'export function target(): number { return 1 }\n',
    },
  },
]

function writeSourceSnapshot(
  codeRoot: string,
  previous: Readonly<Record<string, string>>,
  next: Readonly<Record<string, string>>,
): void {
  for (const relativePath of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    const absolutePath = join(codeRoot, relativePath)
    const content = next[relativePath]
    if (content === undefined) {
      rmSync(absolutePath, { force: true })
      continue
    }
    mkdirSync(dirname(absolutePath), { recursive: true })
    writeFileSync(absolutePath, content)
  }
}

function readNormalizedSemanticSnapshot(storagePath: string): Readonly<Record<string, unknown>> {
  const database = new Database(join(storagePath, 'graph', 'code-graph.sqlite'), {
    readonly: true,
  })
  try {
    const tables = [
      'symbols',
      'logical_symbols',
      'logical_declarations',
      'public_bindings',
      'local_bindings',
      'relations',
      'resolution_steps',
      'index_coverage',
    ] as const
    return Object.fromEntries(
      tables.map((table) => [
        table,
        database.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3`).all(),
      ]),
    )
  } finally {
    database.close()
  }
}

function makeConfig(projectRoot: string, codeRoot: string): SpecdConfig {
  return {
    projectRoot,
    configPath: projectRoot,
    schemaRef: '@specd/schema-std',
    workspaces: [
      {
        name: 'fixture',
        specsPath: join(projectRoot, 'specs'),
        specsAdapter: { adapter: 'fs', config: { path: join(projectRoot, 'specs') } },
        schemasPath: null,
        schemasAdapter: null,
        codeRoot,
        ownership: 'owned',
        isExternal: false,
      },
    ],
    storage: {
      changesPath: join(projectRoot, 'changes'),
      changesAdapter: { adapter: 'fs', config: { path: join(projectRoot, 'changes') } },
      draftsPath: join(projectRoot, 'drafts'),
      draftsAdapter: { adapter: 'fs', config: { path: join(projectRoot, 'drafts') } },
      discardedPath: join(projectRoot, 'discarded'),
      discardedAdapter: { adapter: 'fs', config: { path: join(projectRoot, 'discarded') } },
      archivePath: join(projectRoot, 'archive'),
      archiveAdapter: { adapter: 'fs', config: { path: join(projectRoot, 'archive') } },
    },
    approvals: { spec: false, signoff: false },
  } as SpecdConfig
}

describe('IndexProjectGraph integration', () => {
  let tempDir: string

  afterEach(() => {
    if (tempDir !== undefined) {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it.each(semanticMutationCases)(
    'produces the clean semantic snapshot after an incremental $name mutation',
    async ({ initial, final }) => {
      tempDir = mkdtempSync(join(tmpdir(), 'index-semantic-equivalence-'))
      const codeRoot = join(tempDir, 'workspace')
      const incrementalStorage = join(tempDir, 'incremental-store')
      const cleanStorage = join(tempDir, 'clean-store')
      mkdirSync(codeRoot, { recursive: true })
      writeSourceSnapshot(codeRoot, {}, initial)

      const createIndexer = async (storagePath: string) => {
        const store = new SQLiteGraphStore(storagePath)
        await store.open()
        const registry = new AdapterRegistry()
        registry.register(new TypeScriptLanguageAdapter())
        return {
          store,
          indexer: new IndexCodeGraph(
            store,
            registry,
            emptyResolutionManifestSource,
            emptyRepositoryRootSource,
            new NodeWorkspaceAccessibilitySource(),
          ),
        }
      }
      const options = {
        projectRoot: tempDir,
        vcsRoot: null,
        workspaces: [
          {
            name: 'fixture',
            prefix: null,
            codeRoot,
            specRepo: makeMockRepo(),
            ownership: 'owned' as const,
            isExternal: false,
          },
        ],
        graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
        codeGraphVersion: readInstalledCodeGraphVersion(),
      }

      const incremental = await createIndexer(incrementalStorage)
      await incremental.indexer.execute(options)
      writeSourceSnapshot(codeRoot, initial, final)
      await incremental.indexer.execute(options)

      const clean = await createIndexer(cleanStorage)
      await clean.indexer.execute({ ...options, force: true })

      await incremental.store.close()
      await clean.store.close()
      expect(readNormalizedSemanticSnapshot(incrementalStorage)).toEqual(
        readNormalizedSemanticSnapshot(cleanStorage),
      )
    },
    60000,
  )

  it('indexes after a forced logical rebuild without recreating healthy storage', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-force-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })

    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()
    const generationBefore = readStorageGeneration(tempDir)

    const graphConfig = {
      projectRoot: tempDir,
      workspaces: new Map(),
      excludePaths: [],
      includePaths: [],
      concurrency: 4,
    }

    const result = await new IndexProjectGraph().execute({
      provider,
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'default',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig,
      codeGraphVersion: '1.0.0',
      force: true,
    })

    expect(result.filesIndexed).toBe(0)
    expect(result.fullRebuild).toBe(true)
    expect(result.fullRebuildReason).toBe('Forced logical graph reindex requested by indexing')
    const generationAfter = readStorageGeneration(tempDir)
    expect(generationAfter.token).toBe(generationBefore.token)
    await expect(provider.getStatistics()).resolves.toEqual(
      expect.objectContaining({ fileCount: 0 }),
    )

    await provider.close()
  })

  it('reprojects SQLite coverage when only a real spec-lock implementation changes', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-sidecar-coverage-'))
    const codeRoot = join(tempDir, 'workspace')
    const specsPath = join(tempDir, 'specs')
    const metadataPath = join(tempDir, '.specd', 'metadata')
    const specPath = join(specsPath, 'coverage')
    mkdirSync(codeRoot, { recursive: true })
    mkdirSync(metadataPath, { recursive: true })
    mkdirSync(specPath, { recursive: true })
    writeFileSync(join(codeRoot, 'first.ts'), 'export function first(): void {}\n')
    writeFileSync(join(codeRoot, 'second.ts'), 'export function second(): void {}\n')
    writeFileSync(join(specPath, 'spec.md'), '# Coverage fixture\n')
    writeFileSync(
      join(specPath, 'spec-lock.json'),
      JSON.stringify(
        {
          schema: { name: 'schema-std', version: 1 },
          dependsOn: [],
          implementation: [
            { file: 'fixture:first.ts' },
            { file: 'fixture:first.ts', symbols: ['first'] },
          ],
        },
        null,
        2,
      ),
    )

    const specRepo = createSpecRepository(
      'fs',
      {
        workspace: 'fixture',
        ownership: 'owned',
        isExternal: false,
        configPath: tempDir,
      },
      { path: specsPath, metadataPath },
    )
    const store = new SQLiteGraphStore(tempDir)
    await store.open()
    const adapter = new TypeScriptLanguageAdapter()
    const registry = new AdapterRegistry()
    registry.register(adapter)
    const analyzeFile = vi.spyOn(adapter, 'analyzeFile')
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
    )
    const options = {
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo,
          ownership: 'owned' as const,
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    }

    await indexer.execute(options)
    await expect(store.getCoveredFiles('fixture:coverage')).resolves.toEqual([
      expect.objectContaining({ target: 'fixture:first.ts' }),
    ])
    await expect(store.getCoveredSymbols('fixture:coverage')).resolves.toEqual([
      expect.objectContaining({ target: expect.stringMatching(/^logical\\|/) }),
    ])

    analyzeFile.mockClear()
    const hydration = vi.spyOn(store, 'getAllReferenceFacts')
    const summaries = vi.spyOn(store, 'findSymbolSummaries')
    const writeReferenceFacts = vi.fn()
    const beginSession = store.beginBulkIndexSession.bind(store)
    vi.spyOn(store, 'beginBulkIndexSession').mockImplementation((metadata) => {
      const session = beginSession(metadata)
      const write = session.writeReferenceFacts.bind(session)
      session.writeReferenceFacts = async (facts) => {
        writeReferenceFacts(facts)
        await write(facts)
      }
      return session
    })
    writeFileSync(
      join(specPath, 'spec-lock.json'),
      JSON.stringify(
        {
          schema: { name: 'schema-std', version: 1 },
          dependsOn: [],
          implementation: [
            { file: 'fixture:second.ts' },
            { file: 'fixture:second.ts', symbols: ['second'] },
          ],
        },
        null,
        2,
      ),
    )

    const incremental = await indexer.execute(options)

    expect(incremental.filesIndexed).toBe(0)
    expect(analyzeFile).not.toHaveBeenCalled()
    expect(hydration).not.toHaveBeenCalled()
    expect(summaries).not.toHaveBeenCalled()
    expect(writeReferenceFacts).not.toHaveBeenCalled()
    expect(incremental.phaseMetrics.specCoverageResolution).toMatchObject({
      count: 1,
      totalReferences: 1,
      uniqueReferences: 1,
    })
    await expect(store.getCoveredFiles('fixture:coverage')).resolves.toEqual([
      expect.objectContaining({ target: 'fixture:second.ts' }),
    ])
    await expect(store.getCoveredSymbols('fixture:coverage')).resolves.toEqual([
      expect.objectContaining({ target: expect.stringMatching(/^logical\\|/) }),
    ])
    await expect(store.getCoveredFiles('fixture:coverage')).resolves.not.toEqual([
      expect.objectContaining({ target: 'fixture:first.ts' }),
    ])
    const unchanged = await indexer.execute(options)
    expect(unchanged.phaseMetrics.specCoverageResolution).toEqual({
      count: 0,
      durationMs: 0,
      totalReferences: 0,
      uniqueReferences: 0,
    })
    writeFileSync(
      join(specPath, 'spec-lock.json'),
      JSON.stringify({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: [],
        implementation: [],
      }),
    )
    await indexer.execute(options)
    await expect(store.getCoveredFiles('fixture:coverage')).resolves.toEqual([])
    await expect(store.getCoveredSymbols('fixture:coverage')).resolves.toEqual([])
    expect(hydration).not.toHaveBeenCalled()
    expect(writeReferenceFacts).not.toHaveBeenCalled()
    await store.close()
  })

  it('reprojects previously unresolved coverage in an unselected workspace when selected code changes', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'coverage-cross-workspace-'))
    const code = join(tempDir, 'code')
    const consumer = join(tempDir, 'consumer')
    const specs = join(tempDir, 'specs')
    const spec = join(specs, 'cross')
    mkdirSync(code, { recursive: true })
    mkdirSync(consumer, { recursive: true })
    mkdirSync(spec, { recursive: true })
    const aliasSpec = join(specs, 'alias')
    mkdirSync(aliasSpec, { recursive: true })
    mkdirSync(join(tempDir, 'metadata'), { recursive: true })
    writeFileSync(join(code, 'service.ts'), 'export const present = 1\n')
    writeFileSync(
      join(code, 'package.json'),
      JSON.stringify({ name: '@fixture/code', main: './service.ts' }),
    )
    writeFileSync(
      join(consumer, 'client.ts'),
      "import { later as alias } from '@fixture/code'\nexport const client = alias\n",
    )
    writeFileSync(join(aliasSpec, 'spec.md'), '# Alias coverage\n')
    writeFileSync(
      join(aliasSpec, 'spec-lock.json'),
      JSON.stringify({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: [],
        implementation: [{ file: 'consumer:client.ts', symbols: ['alias'] }],
      }),
    )
    writeFileSync(join(spec, 'spec.md'), '# Cross workspace coverage\n')
    writeFileSync(
      join(spec, 'spec-lock.json'),
      JSON.stringify({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: [],
        implementation: [{ file: 'code:service.ts', symbols: ['later'] }],
      }),
    )
    const repo = createSpecRepository(
      'fs',
      {
        workspace: 'consumer',
        ownership: 'owned',
        isExternal: false,
        configPath: tempDir,
      },
      { path: specs, metadataPath: join(tempDir, 'metadata') },
    )
    const codeWorkspace = {
      name: 'code',
      prefix: null,
      codeRoot: code,
      specRepo: makeMockRepo(),
      ownership: 'owned' as const,
      isExternal: false,
    }
    const consumerWorkspace = {
      name: 'consumer',
      prefix: null,
      codeRoot: consumer,
      specRepo: repo,
      ownership: 'owned' as const,
      isExternal: false,
    }
    const store = new SQLiteGraphStore(tempDir)
    await store.open()
    try {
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
        projectRoot: tempDir,
        vcsRoot: null,
        workspaces: [codeWorkspace, consumerWorkspace],
        configuredWorkspaces: [codeWorkspace, consumerWorkspace],
        graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
        codeGraphVersion: readInstalledCodeGraphVersion(),
      }
      const initial = await indexer.execute(options)
      expect(initial.coverageDiagnostics).toContainEqual({
        specId: 'consumer:cross',
        filePath: 'code:service.ts',
        symbolName: 'later',
        reason: 'SYMBOL_NOT_FOUND',
      })
      expect(initial.coverageDiagnostics).toContainEqual({
        specId: 'consumer:alias',
        filePath: 'consumer:client.ts',
        symbolName: 'alias',
        reason: 'SYMBOL_NOT_FOUND',
      })
      const beforeSpec = await store.getAllSpecSummaries()
      writeFileSync(join(code, 'service.ts'), 'export const later = 1\n')
      const partial = await indexer.execute({ ...options, workspaces: [codeWorkspace] })
      // The unselected file's committed lexical binding remains authoritative and unresolved.
      // The projection must not invent an alias target from the newly indexed target workspace.
      expect(partial.coverageDiagnostics).toEqual([
        {
          specId: 'consumer:alias',
          filePath: 'consumer:client.ts',
          symbolName: 'alias',
          reason: 'SYMBOL_NOT_FOUND',
        },
      ])
      await expect(store.getCoveredSymbols('consumer:alias')).resolves.toEqual([])
      const coverage = await store.getCoveredSymbols('consumer:cross')
      expect(coverage).toHaveLength(1)
      expect(await store.getAllSpecSummaries()).toEqual(beforeSpec)
      const retained = await store.findIndexCoverage(['consumer:client.ts'])
      expect(retained).toHaveLength(1)

      const rebuilt = await indexer.execute({ ...options, force: true })
      await expect(store.getCoveredSymbols('consumer:cross')).resolves.toEqual(coverage)
      // A full analysis derives the formerly missing binding in the consumer as well.
      expect(rebuilt.coverageDiagnostics).toEqual([])
      await expect(store.getCoveredSymbols('consumer:alias')).resolves.toEqual([
        expect.objectContaining({ target: coverage[0]!.target }),
      ])
      writeFileSync(join(code, 'service.ts'), 'export const missingAgain = 1\n')
      const missingRepository = { ...consumerWorkspace, specRepo: makeMockRepo() }
      await expect(
        indexer.execute({
          ...options,
          workspaces: [codeWorkspace],
          configuredWorkspaces: [codeWorkspace, missingRepository],
        }),
      ).rejects.toMatchObject({ code: 'COVERAGE_IMPLEMENTATION_STATE_UNAVAILABLE' })
      await expect(store.getCoveredSymbols('consumer:cross')).resolves.toEqual(coverage)
    } finally {
      await store.close()
    }
  })

  it('indexes and searches conservative reference facts across supported languages', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-references-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(join(codeRoot, 'ts'), { recursive: true })
    mkdirSync(join(codeRoot, 'python', 'pkg'), { recursive: true })
    mkdirSync(join(codeRoot, 'go'), { recursive: true })
    mkdirSync(join(codeRoot, 'php'), { recursive: true })
    writeFileSync(
      join(codeRoot, 'ts', 'index.ts'),
      "export { Service as PublicService } from './service.js'\n",
    )
    writeFileSync(join(codeRoot, 'ts', 'service.ts'), 'export class Service { run(): void {} }\n')
    writeFileSync(
      join(codeRoot, 'ts', 'other-service.ts'),
      'export class OtherService { run(): void {} }\n',
    )
    writeFileSync(
      join(codeRoot, 'ts', 'conflict.ts'),
      "export { Service as Shared } from './service.js'\nexport { OtherService as Shared } from './other-service.js'\n",
    )
    writeFileSync(join(codeRoot, 'ts', 'base.ts'), 'export class BaseService { run(): void {} }\n')
    writeFileSync(
      join(codeRoot, 'ts', 'child.ts'),
      "import { BaseService } from './base.js'\nexport class ChildService extends BaseService { run(): void {} }\n",
    )
    writeFileSync(
      join(codeRoot, 'ts', 'route-consumer.ts'),
      "import { PublicService } from './index.js'\nexport function route(): PublicService { return new PublicService() }\n",
    )
    writeFileSync(
      join(codeRoot, 'ts', 'direct-consumer.ts'),
      "import { Service } from './service.js'\nexport function direct(): Service { return new Service() }\n",
    )
    writeFileSync(
      join(codeRoot, 'python', 'pkg', '__init__.py'),
      'from .models import Model as PublicModel\nclass PythonService:\n    pass\n',
    )
    writeFileSync(
      join(codeRoot, 'go', 'service.go'),
      'package service\n\ntype Base struct{}\ntype GoService struct { Base }\nfunc (GoService) Run() {}\n',
    )
    writeFileSync(
      join(codeRoot, 'php', 'Service.php'),
      '<?php\nnamespace App;\nuse Vendor\\Package\\Canonical as Alias;\ntrait Shared { public function run(): void {} }\nclass PhpService { use Shared; }\n',
    )

    const provider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    await provider.open()
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        excludePaths: [],
        workspaces: new Map(),
      },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    expect(result.filesIndexed).toBe(11)
    expect(result.errors).toEqual([])
    expect((await provider.getStatistics()).relationCounts.OVERRIDES).toBeGreaterThanOrEqual(1)

    const expectedNames = ['Service', 'PythonService', 'GoService', 'PhpService']
    const groupedNames = await Promise.all(
      expectedNames.map(async (expectedName) => {
        const serviceResults = await provider.searchReferenceSymbols({ query: expectedName })
        return serviceResults.find((item) =>
          item.hits.some((hit) => hit.symbol.name === expectedName),
        )?.logicalTarget?.name
      }),
    )
    expect(groupedNames).toEqual(expectedNames)

    const memberResults = await provider.searchReferenceSymbols({ query: 'Run' })
    expect(memberResults.some((item) => item.logicalTarget?.name === 'Run')).toBe(true)

    const exportedResults = await provider.searchReferenceSymbols({ query: 'PythonService' })
    expect(
      exportedResults.flatMap((item) => item.publicBindings.map((binding) => binding.exportedName)),
    ).toContain('PythonService')

    const publicServiceResults = await provider.searchReferenceSymbols({
      query: 'PublicService',
    })
    const publicBinding = publicServiceResults
      .flatMap((item) => item.publicBindings)
      .find((binding) => binding.exportedName === 'PublicService')
    expect(publicBinding).toBeDefined()
    const publicResolution = await provider.resolveSymbolReference({
      workspace: 'fixture',
      requested: 'PublicService',
      publicSurface: 'fixture:ts/index.ts',
    })
    expect(publicResolution.status).toBe('resolved')
    const publicCandidate = publicResolution.candidates[0]
    expect(publicCandidate).toBeDefined()
    const health = await provider.getGraphHealth()
    const competingResolution = await provider.resolveSymbolReference(
      {
        workspace: 'fixture',
        requested: 'Shared',
        publicSurface: 'fixture:ts/conflict.ts',
        symbolSpace: SymbolSpace.Type,
      },
      {
        ...health,
        stale: false,
        fingerprintMismatch: false,
        contentFresh: true,
        coverageComplete: true,
        reasonCodes: [],
      },
    )
    expect(competingResolution.status).toBe('ambiguous')
    expect(competingResolution.candidates.map(({ target }) => target.name).sort()).toEqual([
      'OtherService',
      'Service',
    ])
    const projectRelativeResolution = await provider.resolveSymbolReference({
      workspace: 'different-spec-workspace',
      requested: 'Service',
      filePath: 'workspace/ts/service.ts',
    })
    expect(projectRelativeResolution.status).toBe('resolved')
    expect(projectRelativeResolution.request.workspace).toBe('fixture')
    expect(projectRelativeResolution.request.filePath).toBe('fixture:ts/service.ts')
    const publicImpact = await provider.analyzePublicBindingImpact(
      {
        binding: publicBinding!,
        target: publicCandidate!.target,
        declarations: publicCandidate!.declarations,
        path: publicResolution.path,
      },
      'upstream',
    )
    const canonicalImpact = await provider.analyzeImpact(
      publicCandidate!.declarations[0]!.symbolId,
      'upstream',
    )
    expect(publicImpact.canonicalImpact.affectedSymbols).toEqual(canonicalImpact.affectedSymbols)
    expect(publicImpact.binding.id).toBe(publicBinding!.id)
    // The exact-route view is built from a real index and must not be empty.
    expect(publicImpact.bindingImpact.affectedSymbols.map((symbol) => symbol.name)).toContain(
      'direct',
    )
    expect(publicImpact.bindingImpact.directDependents).toBeGreaterThan(0)
    expect(publicImpact.target.id).toBe(publicCandidate!.target.id)
    expect(publicImpact.canonicalImpact.affectedSymbols.map((symbol) => symbol.name)).toContain(
      'direct',
    )

    const phpAlias = await provider.resolveSymbolReference({
      workspace: 'fixture',
      requested: 'Alias',
      filePath: 'fixture:php/Service.php',
    })
    expect(phpAlias.status).toBe('missing')
    expect(phpAlias.reasonCode).toBe('REFERENCE_ABSENT')
    expect(phpAlias.candidates).toEqual([])

    await provider.close()
    const store = new SQLiteGraphStore(tempDir)
    await store.open()
    const coverage = await store.findIndexCoverage([
      'fixture:ts/index.ts',
      'fixture:ts/service.ts',
      'fixture:ts/route-consumer.ts',
      'fixture:ts/direct-consumer.ts',
      'fixture:python/pkg/__init__.py',
      'fixture:go/service.go',
      'fixture:php/Service.php',
    ])
    expect(coverage).toHaveLength(7)
    expect(new Set(coverage.map((entry) => entry.status))).toEqual(new Set(['indexed']))
    expect(
      coverage.find((entry) => entry.filePath === 'fixture:php/Service.php')?.capabilities,
    ).not.toContain('publicBindings')
    await store.close()
  }, 20000)

  it('reprocesses native-store importers when a previously missing target is added', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-added-target-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(
      join(codeRoot, 'importer.ts'),
      "import { target } from './target.js'; export function callTarget(): number { return target() }\n",
    )
    writeFileSync(
      join(codeRoot, 'unrelated.ts'),
      'export function unrelated(): number { return 7 }\n',
    )

    const provider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    await provider.open()
    const options = {
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned' as const,
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [] as string[],
        excludePaths: [] as string[],
        workspaces: new Map(),
      },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    }
    await provider.index(options)

    writeFileSync(join(codeRoot, 'target.ts'), 'export function target(): number { return 1 }\n')
    const result = await provider.index(options)

    expect(result.filesIndexed).toBe(1)
    expect(result.filesSkipped).toBe(2)
    await provider.close()

    const store = new SQLiteGraphStore(tempDir)
    await store.open()
    await expect(store.getImporters('fixture:target.ts')).resolves.toEqual([
      expect.objectContaining({
        source: 'fixture:importer.ts',
        target: 'fixture:target.ts',
      }),
    ])
    await store.close()
  })

  it('keeps high-cardinality relation construction within a bounded phase budget', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-relation-performance-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    const symbolCount = 2_000
    const names = Array.from({ length: symbolCount }, (_, index) => `target${String(index)}`)
    writeFileSync(
      join(codeRoot, 'targets.ts'),
      names.map((name) => `export function ${name}(): void {}`).join('\n'),
    )
    writeFileSync(
      join(codeRoot, 'consumer.ts'),
      [
        `import { ${names.join(', ')} } from './targets.js'`,
        'export function invokeAll(): void {',
        ...names.map((name) => `  ${name}()`),
        '}',
      ].join('\n'),
    )

    const provider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    await provider.open()
    let relationStartedAt: number | undefined
    let relationCompletedAt: number | undefined
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        excludePaths: [],
        workspaces: new Map(),
      },
      codeGraphVersion: readInstalledCodeGraphVersion(),
      onProgress: (_percent, phase) => {
        if (phase.startsWith('Building relations') && relationStartedAt === undefined) {
          relationStartedAt = performance.now()
        }
        if (phase === 'Discovering specs' && relationStartedAt !== undefined) {
          relationCompletedAt = performance.now()
        }
      },
    })

    expect(result.errors).toEqual([])
    expect(relationStartedAt).toBeDefined()
    expect(relationCompletedAt).toBeDefined()
    expect(relationCompletedAt! - relationStartedAt!).toBeLessThan(5_000)
    expect(result.phaseMetrics.importResolution.durationMs).toBeGreaterThanOrEqual(0)
    expect(result.phaseMetrics.dependencyFacts.count).toBeGreaterThan(0)
    expect(result.phaseMetrics.adapterRelations.durationMs).toBeGreaterThanOrEqual(0)
    expect(result.phaseMetrics.reexports.durationMs).toBeGreaterThanOrEqual(0)
    expect(result.phaseMetrics.hierarchyOverrides.durationMs).toBeGreaterThanOrEqual(0)
    expect(result.phaseMetrics.persistence.count).toBeGreaterThan(0)
    expect(result.phaseMetrics.searchIndexRebuild.durationMs).toBeGreaterThanOrEqual(0)
    const statistics = await provider.getStatistics()
    expect(statistics.relationCounts.CALLS).toBeGreaterThanOrEqual(symbolCount)
    await provider.close()
  }, 45_000)

  it('fills import local binding targets from imports resolved in pass 2', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-import-binding-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(join(codeRoot, 'lib.ts'), 'export function helper(): void {}\n')
    writeFileSync(
      join(codeRoot, 'consumer.ts'),
      "import { helper } from './lib.js'\nexport function run(): void {\n  helper()\n}\n",
    )
    const provider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    await provider.open()
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })
    expect(result.errors).toEqual([])

    const resolution = await provider.resolveSymbolReference({
      workspace: 'fixture',
      requested: 'helper',
      filePath: 'fixture:consumer.ts',
      scopeId: 'module',
    })

    expect(resolution.status).toBe('resolved')
    expect(resolution.target?.name).toBe('helper')
    await provider.close()
  }, 45_000)

  it('reports logical collision diagnostics in the index result', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-collision-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(
      join(codeRoot, 'merge.ts'),
      'interface Merged { m(): void }\ninterface Merged { n(): void }\nexport function ok(): void {}\n',
    )
    const provider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    await provider.open()
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    expect(result.errors).toEqual([])
    expect(result.logicalDiagnostics.map((diagnostic) => diagnostic.code)).toContain(
      'UNGROUPED_LOGICAL_COLLISION',
    )
    await provider.close()
  }, 45_000)

  it('routes one complete index generation through one native bulk session', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-single-session-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(join(codeRoot, 'api.ts'), 'export function indexedOnce(): void {}\n')

    class SessionOnlySQLiteStore extends SQLiteGraphStore {
      beginCount = 0

      override beginBulkIndexSession(metadata?: IndexWriteSessionMetadata): IndexWriteSession {
        this.beginCount += 1
        return super.beginBulkIndexSession(metadata)
      }

      override bulkLoad(_data: Parameters<SQLiteGraphStore['bulkLoad']>[0]): Promise<void> {
        return Promise.reject(new Error('legacy bulkLoad must not be called'))
      }

      override addRelations(_relations: Relation[]): Promise<void> {
        return Promise.reject(new Error('legacy addRelations must not be called'))
      }

      override replaceReferenceFacts(_facts: ReferenceFactsWrite): Promise<void> {
        return Promise.reject(new Error('legacy replaceReferenceFacts must not be called'))
      }

      override rebuildFtsIndexes(): Promise<void> {
        return Promise.reject(new Error('legacy rebuildFtsIndexes must not be called'))
      }
    }

    const store = new SessionOnlySQLiteStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'session-only',
      graphStoreFactories: { 'session-only': { create: () => store } },
    })
    await provider.open()
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    expect(result.errors).toEqual([])
    expect(store.beginCount).toBe(1)
    expect(await provider.searchReferenceSymbols({ query: 'indexedOnce' })).toHaveLength(1)
    await provider.close()
  })

  it('keeps anonymous array data searchable as source without indexing field symbols', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-array-data-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(
      join(codeRoot, 'catalog.ts'),
      `export const Named = { kept: 'yes' };
export const rows = [{ filteredField: 'unique-array-content-value' }];
`,
    )

    const store = new SQLiteGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'array-data-test',
      graphStoreFactories: { 'array-data-test': { create: () => store } },
    })
    await provider.open()
    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    expect(result.errors).toEqual([])
    const search = new SearchCodeGraph(store)
    const contentResult = await search.execute({
      query: 'unique-array-content-value',
      categories: ['files'],
      limit: 10,
      includeSnippet: true,
    })
    const symbolResult = await search.executeSymbols({ query: 'filteredField' })

    expect(contentResult.files).toHaveLength(1)
    expect(contentResult.files[0]?.file.path).toBe('fixture:catalog.ts')
    expect(contentResult.files[0]?.matches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ matchedText: 'unique-array-content-value' }),
      ]),
    )
    expect(symbolResult).toHaveLength(0)
    await provider.close()
  })

  describe('size-skipped files and the freshness comparison', () => {
    const indexFixture = async (
      files: Record<string, string>,
    ): Promise<{
      provider: ReturnType<typeof createCodeGraphProvider>
      codeRoot: string
    }> => {
      tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-size-skip-'))
      const codeRoot = join(tempDir, 'workspace')
      mkdirSync(codeRoot, { recursive: true })
      for (const [name, content] of Object.entries(files)) {
        writeFileSync(join(codeRoot, name), content)
      }
      const projectConfig = makeConfig(tempDir, codeRoot)
      const provider = createCodeGraphProvider(projectConfig)
      await provider.open()
      await provider.index({
        projectRoot: tempDir,
        vcsRoot: null,
        workspaces: [
          {
            name: 'fixture',
            prefix: null,
            codeRoot,
            specRepo: makeMockRepo(),
            ownership: 'owned',
            isExternal: false,
          },
        ],
        graphConfig: buildProjectGraphConfig(projectConfig),
        codeGraphVersion: readInstalledCodeGraphVersion(),
      })
      return { provider, codeRoot }
    }

    it('does not report a changed file set right after an index that skipped a file for size', async () => {
      // Given a run that skipped one oversized file
      const { provider } = await indexFixture({
        'small.ts': 'export const a = 1\n',
        'big.ts': `export const b = 1\n`.padEnd(300 * 1024, ' '),
      })

      // When health is computed without any change since the run
      const health = await provider.getGraphHealth()

      // Then the workspace is not reported as a changed file set
      expect(health.workspaces[0]?.reasons).not.toContain('FILESET_CHANGED')
      expect(health.coverageCompleteness).toBe('complete-with-warnings')
      await provider.close()
    })

    it('reports a changed file set when an indexed file grows past the limit', async () => {
      // Given an index with two small files
      const { provider, codeRoot } = await indexFixture({
        'small.ts': 'export const a = 1\n',
        'grows.ts': 'export const g = 1\n',
      })

      // When one file grows beyond the limit without a new run
      writeFileSync(join(codeRoot, 'grows.ts'), `export const g = 1\n`.padEnd(300 * 1024, ' '))
      const health = await provider.getGraphHealth()

      // Then the membership change is reported
      expect(health.workspaces[0]?.reasons).toContain('FILESET_CHANGED')
      await provider.close()
    })
  })

  it('classifies absent references as unresolved while indexed content is dirty', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-dirty-reference-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    const sourcePath = join(codeRoot, 'service.ts')
    writeFileSync(sourcePath, 'export class BeforeRename {}\n')
    writeFileSync(join(codeRoot, 'asset.bin'), new Uint8Array([0, 1, 2, 3]))
    execFileSync('git', ['init'], { cwd: tempDir })
    execFileSync('git', ['config', 'user.email', 'fixture@example.test'], { cwd: tempDir })
    execFileSync('git', ['config', 'user.name', 'Fixture'], { cwd: tempDir })
    execFileSync('git', ['add', 'workspace/service.ts', 'workspace/asset.bin'], { cwd: tempDir })
    execFileSync('git', ['commit', '-m', 'fixture'], { cwd: tempDir })
    const indexedRef = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: tempDir,
      encoding: 'utf8',
    }).trim()

    const projectConfig = makeConfig(tempDir, codeRoot)
    const specRepo = makeMockRepo()
    Object.defineProperty(specRepo, 'specsPath', {
      value: join(tempDir, 'specs'),
      configurable: true,
    })
    const provider = createCodeGraphProvider(projectConfig)
    await provider.open()
    await provider.index({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      vcsRef: indexedRef.slice(0, 7),
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: buildProjectGraphConfig(projectConfig),
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    const justIndexedHealth = await provider.getGraphHealth()
    expect(justIndexedHealth.contentFresh).toBe(true)
    expect(justIndexedHealth.reasonCodes).not.toContain('CONTENT_DIRTY')
    expect(justIndexedHealth.workspaces[0]?.reasons).not.toContain('FILESET_CHANGED')

    writeFileSync(sourcePath, 'export class AfterRename {}\n')
    const [batchResult] = await provider.resolveSymbolReferences(
      [
        {
          workspace: 'fixture',
          requested: 'BeforeRename',
          filePath: 'fixture:service.ts',
        },
      ],
      justIndexedHealth,
    )

    expect(batchResult?.status).toBe('unresolved')
    expect(batchResult?.target).toBeNull()

    const health = await provider.getGraphHealth()
    const result = await provider.resolveSymbolReference(
      {
        workspace: 'fixture',
        requested: 'AfterRename',
        filePath: 'fixture:service.ts',
      },
      health,
    )

    expect(result.status).toBe('unresolved')
    expect(health.contentFresh).toBe(false)
    expect(health.reasonCodes).toContain('CONTENT_KNOWN_STALE')
    expect(result.health.reasonCodes).toContain('CONTENT_KNOWN_STALE')

    await provider.index({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      vcsRef: indexedRef.slice(0, 7),
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: buildProjectGraphConfig(projectConfig),
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })
    const refreshedHealth = await provider.getGraphHealth()
    expect(refreshedHealth.contentFresh).toBe(true)
    expect(refreshedHealth.fingerprintMismatch).toBe(false)
    expect(refreshedHealth.reasonCodes).not.toContain('CONTENT_DIRTY')
    expect(refreshedHealth.reasonCodes).not.toContain('DERIVATION_UNKNOWN')
    await provider.close()
  })

  it('surfaces incompatible SQLite reads until closed storage is explicitly recreated', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-incompatible-'))
    const codeRoot = join(tempDir, 'workspace')
    const graphRoot = join(tempDir, 'graph')
    mkdirSync(codeRoot, { recursive: true })
    mkdirSync(graphRoot, { recursive: true })
    writeFileSync(join(codeRoot, 'api.ts'), 'export function rebuiltSearchTarget() {}\n')
    writeFileSync(join(tempDir, '.gitignore'), 'graph/\ntmp/\nstorage-generation.json\n')
    execFileSync('git', ['init'], { cwd: tempDir })
    execFileSync('git', ['config', 'user.email', 'fixture@example.test'], { cwd: tempDir })
    execFileSync('git', ['config', 'user.name', 'Fixture'], { cwd: tempDir })
    execFileSync('git', ['add', '.gitignore', 'workspace/api.ts'], { cwd: tempDir })
    execFileSync('git', ['commit', '-m', 'fixture'], { cwd: tempDir })
    const indexedRef = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: tempDir,
      encoding: 'utf8',
    }).trim()

    const oldDatabase = new Database(join(graphRoot, 'code-graph.sqlite'))
    oldDatabase.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
    oldDatabase.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('schemaVersion', '5')
    oldDatabase.close()

    const readProvider = createCodeGraphProvider(makeConfig(tempDir, codeRoot))
    const openError = await readProvider.open().catch((error: unknown) => error)
    expect(openError).toBeInstanceOf(GraphStorageRecoveryRequiredError)
    expect(openError).toMatchObject(
      expect.objectContaining({
        message: expect.stringContaining('SQLite graph storage schema 5 is incompatible'),
      }),
    )
    expect((openError as GraphStorageRecoveryRequiredError).reason).toBe('SCHEMA_INCOMPATIBLE')
    const generationBefore = readStorageGeneration(tempDir)

    await readProvider.recreate()
    const generationAfter = readStorageGeneration(tempDir)
    expect(generationAfter.token).not.toBe(generationBefore.token)
    await readProvider.open()

    const indexResult = await readProvider.index({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      vcsRef: indexedRef.slice(0, 7),
      workspaces: [
        {
          name: 'fixture',
          prefix: null,
          codeRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        excludePaths: [],
        workspaces: new Map(),
      },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })
    expect(indexResult.filesIndexed).toBe(1)
    expect(indexResult.errors).toEqual([])
    const rebuiltSearch = await readProvider.searchReferenceSymbols({
      query: 'rebuiltSearchTarget',
    })
    expect(rebuiltSearch[0]?.logicalTarget?.name).toBe('rebuiltSearchTarget')
    await expect(readProvider.getStatistics()).resolves.toEqual(
      expect.objectContaining({ fileCount: 1 }),
    )
    await expect(readProvider.getGraphHealth()).resolves.toEqual(
      expect.objectContaining({
        stale: false,
        contentFresh: true,
        coverageComplete: true,
      }),
    )
    await readProvider.close()
  })

  it('covers anchored members, re-exported bindings, and leaves unresolved spec text', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'index-project-graph-member-coverage-'))
    const coreRoot = join(tempDir, 'core')
    const codeGraphRoot = join(tempDir, 'code-graph')
    const sdkRoot = join(tempDir, 'sdk')
    const coreSpecs = join(tempDir, 'specs-core', 'member')
    const sdkSpecs = join(tempDir, 'specs-sdk', 'member')
    mkdirSync(join(coreRoot, 'src', 'go'), { recursive: true })
    mkdirSync(join(codeGraphRoot, 'src'), { recursive: true })
    mkdirSync(join(sdkRoot, 'src'), { recursive: true })
    mkdirSync(join(tempDir, '.specd', 'metadata', 'core'), { recursive: true })
    mkdirSync(join(tempDir, '.specd', 'metadata', 'sdk'), { recursive: true })
    mkdirSync(coreSpecs, { recursive: true })
    mkdirSync(sdkSpecs, { recursive: true })
    writeFileSync(
      join(coreRoot, 'src', 'edit.ts'),
      'export class EditChange {\n  execute(): void {}\n}\n',
    )
    writeFileSync(
      join(coreRoot, 'src', 'model.ts'),
      'export interface MemberForm {}\nexport const MemberForm = 1\n',
    )
    writeFileSync(join(coreRoot, 'README.md'), '# notes\n')
    writeFileSync(
      join(coreRoot, 'src', 'go', 'reader.go'),
      'package app\ntype Reader struct {}\nfunc (r Reader) Read() {}\n',
    )
    writeFileSync(
      join(codeGraphRoot, 'package.json'),
      JSON.stringify({
        name: '@specd/code-graph',
        exports: { '.': './dist/public.js' },
      }),
    )
    writeFileSync(
      join(codeGraphRoot, 'src', 'public.ts'),
      'export function runIsolatedGraphIndex(): void {}\n',
    )
    writeFileSync(
      join(sdkRoot, 'src', 'index.ts'),
      "export { runIsolatedGraphIndex } from '@specd/code-graph'\n",
    )
    writeFileSync(join(coreSpecs, 'spec.md'), '# Core\n')
    writeFileSync(join(sdkSpecs, 'spec.md'), '# Sdk\n')
    writeFileSync(
      join(coreSpecs, 'spec-lock.json'),
      JSON.stringify({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: [],
        implementation: [
          { file: 'core:src/edit.ts', symbols: ['EditChange.execute'] },
          { file: 'core:src/model.ts', symbols: ['MemberForm'] },
          { file: 'core:src/edit.ts', symbols: ['Integration (real kernel)'] },
          { file: 'core:README.md' },
        ],
      }),
    )
    writeFileSync(
      join(sdkSpecs, 'spec-lock.json'),
      JSON.stringify({
        schema: { name: 'schema-std', version: 1 },
        dependsOn: [],
        implementation: [
          { file: 'sdk:src/index.ts', symbols: ['runIsolatedGraphIndex', '@specd/sdk barrel'] },
        ],
      }),
    )
    const coreRepo = createSpecRepository(
      'fs',
      {
        workspace: 'core',
        ownership: 'owned',
        isExternal: false,
        configPath: tempDir,
      },
      {
        path: join(tempDir, 'specs-core'),
        metadataPath: join(tempDir, '.specd', 'metadata', 'core'),
      },
    )
    const sdkRepo = createSpecRepository(
      'fs',
      {
        workspace: 'sdk',
        ownership: 'owned',
        isExternal: false,
        configPath: tempDir,
      },
      {
        path: join(tempDir, 'specs-sdk'),
        metadataPath: join(tempDir, '.specd', 'metadata', 'sdk'),
      },
    )
    const store = new SQLiteGraphStore(tempDir)
    await store.open()
    const registry = new AdapterRegistry()
    registry.register(new TypeScriptLanguageAdapter())
    registry.register(new GoLanguageAdapter())
    const indexer = new IndexCodeGraph(
      store,
      registry,
      emptyResolutionManifestSource,
      emptyRepositoryRootSource,
      new NodeWorkspaceAccessibilitySource(),
    )
    const result = await indexer.execute({
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'core',
          prefix: null,
          codeRoot: coreRoot,
          specRepo: coreRepo,
          ownership: 'owned',
          isExternal: false,
        },
        {
          name: 'code-graph',
          prefix: null,
          codeRoot: codeGraphRoot,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
        {
          name: 'sdk',
          prefix: null,
          codeRoot: sdkRoot,
          specRepo: sdkRepo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], excludePaths: [], workspaces: new Map() },
      codeGraphVersion: readInstalledCodeGraphVersion(),
    })

    expect(result.errors).toEqual([])
    expect(result.coverageDiagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbolName: 'MemberForm', reason: 'SYMBOL_AMBIGUOUS' }),
        expect.objectContaining({
          symbolName: 'Integration (real kernel)',
          reason: 'SYMBOL_NOT_FOUND',
        }),
        expect.objectContaining({ symbolName: '@specd/sdk barrel', reason: 'SYMBOL_NOT_FOUND' }),
        expect.objectContaining({ filePath: 'core:README.md', reason: 'FILE_NOT_INDEXED' }),
      ]),
    )
    const covered = await store.getCoveredSymbols('core:member')
    const member = covered
      .map((relation) => parseLogicalSymbol(relation.target))
      .find((symbol) => symbol?.name === 'execute')
    expect(member?.workspace).toBe('core')
    const ownerId = member?.ownerId
    expect(ownerId).toBeDefined()
    const symbols = await store.findLogicalSymbolsByIds([ownerId!])
    expect(symbols[0]?.name).toBe('EditChange')

    const published = await store.findPublicBindings([
      {
        surface: 'code-graph:src/public.ts',
        exportedName: 'runIsolatedGraphIndex',
        space: 'value',
      },
    ])
    const rebound = await store.findPublicBindings([
      { surface: 'sdk:src/index.ts', exportedName: 'runIsolatedGraphIndex', space: 'value' },
    ])
    expect(rebound).toEqual([expect.objectContaining({ targetId: published[0]?.targetId })])
    await expect(store.getCoveredSymbols('sdk:member')).resolves.toEqual([
      expect.objectContaining({ target: published[0]?.targetId }),
    ])

    await store.close()
    const db = new Database(join(tempDir, 'graph', 'code-graph.sqlite'), { readonly: true })
    try {
      const rows = db.prepare('SELECT id, name, parent_id FROM symbols').all() as Array<{
        id: string
        name: string
        parent_id: string | null
      }>
      const reader = rows.find((row) => row.name === 'Reader')
      const read = rows.find((row) => row.name === 'Read')
      expect(read?.parent_id).toBe(reader?.id)
      const fts = db.prepare('SELECT search_text FROM symbol_fts').all() as Array<{
        search_text: string
      }>
      expect(fts.some((row) => row.search_text.includes('EditChange.execute'))).toBe(true)
      const qualified = db
        .prepare('SELECT name, qualified_name FROM logical_symbols')
        .all() as Array<{ name: string; qualified_name: string | null }>
      expect(qualified).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'execute', qualified_name: 'EditChange.execute' }),
        ]),
      )
      expect(
        qualified.find((row) => row.name === 'runIsolatedGraphIndex')?.qualified_name ?? null,
      ).toBeNull()
    } finally {
      db.close()
    }
  })
})
