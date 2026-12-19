import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { makeSpec } from '../../helpers/make-spec.js'
import { makeListResult, makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'

const makeMockRepo = makeMockSpecRepository
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, utimesSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { SpecRepository, Spec, SpecPath } from '@specd/core'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { FULL_REBUILD_FINGERPRINT_REASON } from '../../../src/application/use-cases/_shared/compute-graph-fingerprint.js'
import {
  type ResolutionManifestSource,
  emptyResolutionManifestSource,
} from '../../../src/application/ports/resolution-manifest-source.js'
import { emptyRepositoryRootSource } from '../../../src/application/ports/repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { type GraphStore } from '../../../src/domain/ports/graph-store.js'
import { type IndexOptions } from '../../../src/domain/value-objects/index-options.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { computeContentHash } from '../../../src/application/use-cases/compute-content-hash.js'
import { CODE_GRAPH_VERSION } from '../../../src/index.js'
import { SymbolSpace } from '../../../src/domain/value-objects/symbol-reference.js'
import {
  buildExpectedFingerprintMap,
  expectStoredFingerprintMap,
} from '../../helpers/expected-fingerprint-map.js'

/**
 * Creates a temporary workspace directory with TypeScript source files.
 * @param baseDir - Parent directory for the workspace.
 * @param name - Workspace name.
 * @param files - Map of relative file paths to content.
 * @returns Absolute path to the workspace root.
 */
function createWorkspaceDir(
  baseDir: string,
  name: string,
  files: Record<string, string | Uint8Array>,
): string {
  const wsDir = join(baseDir, name)
  mkdirSync(wsDir, { recursive: true })
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(wsDir, relPath)
    mkdirSync(dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, content)
  }
  return wsDir
}

const registry = new AdapterRegistry()
registry.register(new TypeScriptLanguageAdapter())

/**
 * In-memory manifest port keyed by absolute paths from `resolve`.
 * Directory membership uses the platform separator so Windows keys match.
 * @param files - Absolute manifest path to file text.
 * @returns A `ResolutionManifestSource` over that map.
 */
function manifestSource(files: Map<string, string>): ResolutionManifestSource {
  return {
    directoryExists: (path) => {
      const dir = resolve(path)
      const prefix = dir.endsWith(sep) ? dir : `${dir}${sep}`
      return [...files.keys()].some((file) => file === dir || file.startsWith(prefix))
    },
    isRegularFile: (path) => files.has(resolve(path)),
    readText: (path) => files.get(resolve(path)),
  }
}

function createIndexer(
  store: GraphStore,
  registry: AdapterRegistry,
  source: ResolutionManifestSource = emptyResolutionManifestSource,
): IndexCodeGraph {
  return new IndexCodeGraph(
    store,
    registry,
    source,
    emptyRepositoryRootSource,
    new NodeWorkspaceAccessibilitySource(),
  )
}

describe('Workspace indexing', () => {
  let tempDir: string
  let store: GraphStore

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-workspace-indexing-'))
    store = new InMemoryGraphStore(tempDir)
    await store.open()
  })

  afterEach(async () => {
    await store.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('given a declared manifest changes only newlines, when indexing again, then fullRebuildReason stays null', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/code.ts': 'export const value = 1',
    })
    const manifest = resolve(join(wsDir, 'package.json'))
    const files = new Map<string, string>([[manifest, '{\n  "name": "demo"\n}\n']])
    const source = manifestSource(files)
    const indexer = createIndexer(store, registry, source)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)
    files.set(manifest, '{\r\n  "name": "demo"\r\n}\r\n')
    const second = await indexer.execute(options)
    expect(second.fullRebuildReason).toBeNull()
    expect(second.fullRebuild).toBe(false)
  })

  it('given a declared manifest text changes, when indexing again, then fullRebuildReason names resolution manifests', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/code.ts': 'export const value = 1',
    })
    const manifest = resolve(join(wsDir, 'package.json'))
    const files = new Map<string, string>([[manifest, '{"name":"before"}']])
    const source = manifestSource(files)
    const indexer = createIndexer(store, registry, source)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)
    files.set(manifest, '{"name":"after"}')
    const second = await indexer.execute(options)
    expect(second.fullRebuildReason).toBe(FULL_REBUILD_FINGERPRINT_REASON)
    expect(second.fullRebuild).toBe(true)
    expect(second.filesSkipped).toBe(0)
    expect(second.filesIndexed).toBeGreaterThan(0)
  })

  it('given a changed workspace testPaths, when indexing again, then the run is a full rebuild with the fingerprint reason', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/code.ts': 'export const value = 1',
    })
    const indexer = createIndexer(store, registry, emptyResolutionManifestSource)
    const base: Omit<IndexOptions, 'graphConfig'> = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
    }
    const withTests = (testPaths: string[]): IndexOptions => ({
      ...base,
      graphConfig: { includePaths: [], workspaces: new Map([['ws', { testPaths }]]) },
    })

    await indexer.execute(withTests(['ws/a/**']))
    const unchanged = await indexer.execute(withTests(['ws/a/**']))
    expect(unchanged.fullRebuild).toBe(false)

    const changed = await indexer.execute(withTests(['ws/b/**']))
    expect(changed.fullRebuild).toBe(true)
    expect(changed.fullRebuildReason).toBe(FULL_REBUILD_FINGERPRINT_REASON)
    expect(changed.filesSkipped).toBe(0)
  })

  it('persists one durable coverage outcome for every considered source target', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/code.ts': 'export const value = 1',
      'README.txt': 'documentation',
      'asset.bin': new Uint8Array([0, 1, 2, 3]),
    })

    const indexer = createIndexer(store, registry)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)

    await expect(
      store.findIndexCoverage(['ws:src/code.ts', 'ws:README.txt', 'ws:asset.bin']),
    ).resolves.toEqual([
      expect.objectContaining({
        filePath: 'ws:README.txt',
        status: 'unsupported',
        reason: 'no-language-adapter',
      }),
      expect.objectContaining({
        filePath: 'ws:asset.bin',
        status: 'unsupported',
        reason: 'non-text-content',
      }),
      expect.objectContaining({
        filePath: 'ws:src/code.ts',
        status: 'indexed',
      }),
    ])

    const publicBindingQuery = [
      {
        surface: 'ws:src/code.ts',
        exportedName: 'value',
        space: SymbolSpace.Value,
      },
    ]
    const bindingsBeforeNoop = await store.findPublicBindings(publicBindingQuery)
    expect(bindingsBeforeNoop).toHaveLength(1)
    const refreshedStamp = new Date(Date.now() + 2_000)
    utimesSync(join(wsDir, 'src/code.ts'), refreshedStamp, refreshedStamp)
    const rebuildFtsIndexes = vi.spyOn(store, 'rebuildFtsIndexes')
    const replaceReferenceFacts = vi.spyOn(store, 'replaceReferenceFacts')
    const unchanged = await indexer.execute(options)
    expect(unchanged.filesIndexed).toBe(0)
    expect(unchanged.filesSkipped).toBe(3)
    expect(unchanged.phaseMetrics.dependencyFacts.count).toBe(0)
    expect(unchanged.phaseMetrics.adapterRelations.count).toBe(0)
    expect(unchanged.phaseMetrics.searchIndexRebuild).toEqual({ count: 0, durationMs: 0 })
    expect(rebuildFtsIndexes).not.toHaveBeenCalled()
    expect(replaceReferenceFacts).not.toHaveBeenCalled()
    await expect(store.findPublicBindings(publicBindingQuery)).resolves.toEqual(bindingsBeforeNoop)
  })

  it('removes coverage-only targets that disappear without hydrating code on a subsequent unchanged run', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/code.ts': 'export const value = 1',
      'asset.bin': new Uint8Array([0, 1, 2, 3]),
    })
    const indexer = createIndexer(store, registry)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)
    expect(await store.findIndexCoverage(['ws:asset.bin'])).toHaveLength(1)
    rmSync(join(wsDir, 'asset.bin'))
    await indexer.execute(options)
    expect(await store.findIndexCoverage(['ws:asset.bin'])).toEqual([])
    const hydrate = vi.spyOn(store, 'getAllReferenceFacts')
    const unchanged = await indexer.execute(options)
    expect(hydrate).not.toHaveBeenCalled()
    expect(unchanged.phaseMetrics.specCoverageResolution).toEqual({
      count: 0,
      durationMs: 0,
      totalReferences: 0,
      uniqueReferences: 0,
    })
  })

  it('re-extracts only a changed file and its transitive affected closure', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/target.ts': 'export function target(): number { return 1 }',
      'src/importer.ts':
        "import { target } from './target.js'; export function callTarget(): number { return target() }",
      'src/unrelated.ts': 'export function unrelated(): number { return 7 }',
    })
    const adapter = new TypeScriptLanguageAdapter()
    const localRegistry = new AdapterRegistry()
    localRegistry.register(adapter)
    const analyzeFile = vi.spyOn(adapter, 'analyzeFile')
    const indexer = createIndexer(store, localRegistry)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)
    analyzeFile.mockClear()

    writeFileSync(join(wsDir, 'src/target.ts'), 'export function target(): number { return 2 }')
    const result = await indexer.execute(options)
    const analyzedPaths = analyzeFile.mock.calls.map(([filePath]) => filePath).sort()

    expect(analyzedPaths).toEqual(['ws:src/importer.ts', 'ws:src/target.ts'])
    expect(result.filesIndexed).toBe(1)
    expect(result.filesSkipped).toBe(2)
    expect(await store.findSymbols({ filePath: 'ws:src/unrelated.ts' })).toHaveLength(1)
  })

  it('reprocesses unresolved importers when a previously missing target is added', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws', {
      'src/importer.ts':
        "import { target } from './target.js'; export function callTarget(): number { return target() }",
      'src/unrelated.ts': 'export function unrelated(): number { return 7 }',
    })
    const adapter = new TypeScriptLanguageAdapter()
    const localRegistry = new AdapterRegistry()
    localRegistry.register(adapter)
    const analyzeFile = vi.spyOn(adapter, 'analyzeFile')
    const indexer = createIndexer(store, localRegistry)
    const options: IndexOptions = {
      projectRoot: tempDir,
      vcsRoot: null,
      workspaces: [
        {
          name: 'ws',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    await indexer.execute(options)
    await expect(store.getImporters('ws:src/target.ts')).resolves.toEqual([])
    analyzeFile.mockClear()

    writeFileSync(join(wsDir, 'src/target.ts'), 'export function target(): number { return 1 }')
    const result = await indexer.execute(options)
    const analyzedPaths = analyzeFile.mock.calls.map(([filePath]) => filePath).sort()

    expect(analyzedPaths).toEqual(['ws:src/importer.ts', 'ws:src/target.ts', 'ws:src/unrelated.ts'])
    expect(result.filesIndexed).toBe(1)
    expect(result.filesSkipped).toBe(2)
    await expect(store.getImporters('ws:src/target.ts')).resolves.toEqual([
      expect.objectContaining({ source: 'ws:src/importer.ts', target: 'ws:src/target.ts' }),
    ])
  })

  it('indexes multiple workspaces with package identities', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'package.json': JSON.stringify({ name: 'ws1' }),
      'src/index.ts':
        'import type { Foo } from "ws2/src/utils"; export const bar: Foo | null = null;',
    })
    const ws2Dir = createWorkspaceDir(tempDir, 'ws2', {
      'package.json': JSON.stringify({ name: 'ws2' }),
      'src/utils.ts': 'export interface Foo { value: number }',
    })

    const spec1 = makeSpec({ workspace: 'ws1', name: 'spec1', filenames: [] })
    const spec2 = makeSpec({ workspace: 'ws2', name: 'spec2', filenames: [] })

    const uc = createIndexer(store, registry)
    const result = await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo([spec1]),
          ownership: 'owned',
          isExternal: false,
        },
        {
          name: 'ws2',
          prefix: null,
          codeRoot: ws2Dir,
          specRepo: makeMockRepo([spec2]),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const foo = (await store.findSymbols({ name: 'Foo' })).find(
      (symbol) => symbol.filePath === 'ws2:src/utils.ts',
    )
    const bar = (await store.findSymbols({ name: 'bar' })).find(
      (symbol) => symbol.filePath === 'ws1:src/index.ts',
    )

    expect(foo).toBeDefined()
    expect(bar).toBeDefined()
    expect(result.errors).toEqual([])
  })

  it('given a store indexed for two workspaces, when a forced run targets only one, then the other workspace keeps its data and only the target is regenerated', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'package.json': JSON.stringify({ name: 'ws1' }),
      'src/a.ts': 'export const alpha = 1;',
    })
    const ws2Dir = createWorkspaceDir(tempDir, 'ws2', {
      'package.json': JSON.stringify({ name: 'ws2' }),
      'src/b.ts': 'export const beta = 2;',
    })
    const target = (name: string, codeRoot: string) => ({
      name,
      prefix: null,
      codeRoot,
      specRepo: makeMockRepo([]),
      ownership: 'owned' as const,
      isExternal: false,
    })
    const base = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      graphConfig: { includePaths: [], workspaces: new Map() },
    }
    const uc = createIndexer(store, registry)
    await uc.execute({ ...base, workspaces: [target('ws1', ws1Dir), target('ws2', ws2Dir)] })
    expect(await store.getFile('ws2:src/b.ts')).toBeDefined()

    writeFileSync(join(ws1Dir, 'src/a.ts'), 'export const alpha = 1; export const gamma = 3;')
    const result = await uc.execute({
      ...base,
      workspaces: [target('ws1', ws1Dir)],
      force: true,
    })

    expect(result.errors).toEqual([])
    expect(await store.getFile('ws2:src/b.ts')).toBeDefined()
    expect(
      (await store.findSymbols({ name: 'beta' })).some((s) => s.filePath === 'ws2:src/b.ts'),
    ).toBe(true)
    expect(
      (await store.findSymbols({ name: 'gamma' })).some((s) => s.filePath === 'ws1:src/a.ts'),
    ).toBe(true)
  })

  it('given a derivation mismatch on a whole-graph run, when derivationMismatch is fail, then it throws before any write and the default rebuilds in place', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws1', { 'src/a.ts': 'export const alpha = 1;' })
    const options = (
      codeGraphVersion: string,
      extra: Partial<IndexOptions> = {},
    ): IndexOptions => ({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo([]),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
      codeGraphVersion,
      ...extra,
    })
    const uc = createIndexer(store, registry)
    await uc.execute(options('1.0.0'))
    const filesBefore = (await store.getAllFiles()).map((file) => file.path)

    await expect(
      uc.execute(options('2.0.0', { derivationMismatch: 'fail' })),
    ).rejects.toMatchObject({
      code: 'GRAPH_DERIVATION_MISMATCH',
      reason: FULL_REBUILD_FINGERPRINT_REASON,
    })
    expect((await store.getAllFiles()).map((file) => file.path)).toEqual(filesBefore)

    const rebuilt = await uc.execute(options('2.0.0'))
    expect(rebuilt.fullRebuildReason).toBe(FULL_REBUILD_FINGERPRINT_REASON)
  })

  it('given a full index followed by a subset run, when a full run follows without force, then no derivation mismatch is raised', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', { 'src/a.ts': 'export const alpha = 1;' })
    const ws2Dir = createWorkspaceDir(tempDir, 'ws2', { 'src/b.ts': 'export const beta = 2;' })
    const target = (name: string, codeRoot: string) => ({
      name,
      prefix: null,
      codeRoot,
      specRepo: makeMockRepo([]),
      ownership: 'owned' as const,
      isExternal: false,
    })
    const base = {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      graphConfig: { includePaths: [], workspaces: new Map() },
      derivationMismatch: 'fail' as const,
    }
    const uc = createIndexer(store, registry)
    const all = [target('ws1', ws1Dir), target('ws2', ws2Dir)]
    await uc.execute({ ...base, workspaces: all })
    const storedAfterFull = (await store.getStatistics()).graphFingerprint

    await uc.execute({ ...base, workspaces: [target('ws1', ws1Dir)] })
    const storedAfterSubset = (await store.getStatistics()).graphFingerprint
    expect(JSON.parse(storedAfterSubset!)).toEqual(JSON.parse(storedAfterFull!))

    const full = await uc.execute({ ...base, workspaces: all })

    expect(full.fullRebuild).toBe(false)
    expect(full.errors).toEqual([])
  })

  it('stores the project-relative path of indexed files, including code roots outside the project', async () => {
    const projectRoot = join(tempDir, 'project')
    mkdirSync(projectRoot, { recursive: true })
    const insideDir = createWorkspaceDir(projectRoot, 'inside', {
      'src/a.ts': 'export const a = 1;',
    })
    const outsideDir = createWorkspaceDir(join(tempDir, 'vendor'), 'outside', {
      'src/b.ts': 'export const b = 2;',
    })
    const target = (name: string, codeRoot: string) => ({
      name,
      prefix: null,
      codeRoot,
      specRepo: makeMockRepo([]),
      ownership: 'owned' as const,
      isExternal: false,
    })

    await createIndexer(store, registry).execute({
      projectRoot,
      vcsRoot: tempDir,
      workspaces: [target('inside', insideDir), target('outside', outsideDir)],
      graphConfig: { includePaths: [], workspaces: new Map() },
    })

    expect((await store.getFile('inside:src/a.ts'))?.projectRelativePath).toBe('inside/src/a.ts')
    expect((await store.getFile('outside:src/b.ts'))?.projectRelativePath).toBe(
      '../vendor/outside/src/b.ts',
    )
  })

  it('assigns specs to the correct workspace and specId', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'src/a.ts': 'export const a = 1;',
    })

    const spec1 = makeSpec({ workspace: 'ws1', name: 'auth/login', filenames: [] })

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo([spec1]),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const node = await store.getSpec('ws1:auth/login')
    expect(node).toBeDefined()
    expect(node!.workspace).toBe('ws1')
  })

  it('indexes textual documents without language adapters as document nodes', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'docs/guide.md': '# Change Guide\n\nThis document explains the change flow.',
    })

    const uc = createIndexer(store, registry)
    const result = await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const document = await store.getDocument('ws1:docs/guide.md')
    expect(document).toBeDefined()
    expect(document?.projectRelativePath).toBe('ws1/docs/guide.md')
    expect(result.documentsIndexed).toBe(1)
  })

  it('indexes windows-1252 documents without language adapters as document nodes', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'docs/legacy.txt': Buffer.from([
        0x43, 0x61, 0x66, 0xe9, 0x20, 0x43, 0x68, 0x61, 0x6e, 0x67, 0x65,
      ]),
    })

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const document = await store.getDocument('ws1:docs/legacy.txt')
    expect(document).toBeDefined()
    expect(document?.content).toBe('Café Change')
  })

  it('indexes utf-16 documents without language adapters as document nodes', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'docs/unicode.txt': Buffer.from('Change flow', 'utf16le'),
    })

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const document = await store.getDocument('ws1:docs/unicode.txt')
    expect(document).toBeDefined()
    expect(document?.content).toBe('Change flow')
  })

  it('two workspaces with same spec name produce unique specIds', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', { 'f.ts': '' })
    const ws2Dir = createWorkspaceDir(tempDir, 'ws2', { 'f.ts': '' })

    const spec1 = makeSpec({ workspace: 'ws1', name: 'common', filenames: [] })
    const spec2 = makeSpec({ workspace: 'ws2', name: 'common', filenames: [] })

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo([spec1]),
          ownership: 'owned',
          isExternal: false,
        },
        {
          name: 'ws2',
          prefix: null,
          codeRoot: ws2Dir,
          specRepo: makeMockRepo([spec2]),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    expect(await store.getSpec('ws1:common')).toBeDefined()
    expect(await store.getSpec('ws2:common')).toBeDefined()
  })

  it('does not duplicate workspace-owned files under root identities', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws1', {
      'docs/guide.md': '# Guide',
    })

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: wsDir,
          specRepo: makeMockRepo(),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: ['ws1/docs/**'],
        workspaces: new Map(),
      },
    })

    expect(await store.getDocument('ws1:docs/guide.md')).toBeDefined()
    expect(await store.getDocument('root:ws1/docs/guide.md')).toBeUndefined()
  })

  it('excludes filesystem-backed spec roots from document discovery', async () => {
    const wsDir = createWorkspaceDir(tempDir, 'ws1', {
      'src/index.ts': 'export const value = 1;',
    })
    const specsDir = createWorkspaceDir(tempDir, 'specs-ws1', {
      'changes/spec.md': '# Change',
    })

    const repo = {
      get specsPath() {
        return specsDir
      },
      list: async () => makeListResult([]),
      count: async () => 0,
      get: async () => null,
      persistedStateMeta: async (
        _spec: import('@specd/core').Spec,
        options?: { readonly includeHash?: boolean },
      ) =>
        options?.includeHash === true
          ? { lastModified: new Date().toISOString(), hash: 'sha256:test' }
          : { lastModified: new Date().toISOString() },
      generatedMetadataMeta: async () => null,
      metadata: async () => null,
      readPersistedDependsOn: async () => [],
      readPersistedImplementation: async () => [],
      artifact: async () => null,
    } as unknown as SpecRepository

    const uc = createIndexer(store, registry)
    const result = await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: wsDir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: ['specs-ws1/**'],
        workspaces: new Map(),
      },
    })

    expect(await store.getDocument('root:specs-ws1/changes/spec.md')).toBeUndefined()
    expect(result.documentsIndexed).toBe(0)
  })

  it('prefers optimizedDescription when indexing specs', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'src/a.ts': 'export const a = 1;',
    })

    const spec1 = makeSpec({ workspace: 'ws1', name: 'test', filenames: [] })
    const metadata = new Map([
      ['test', { title: 'Test', description: 'Original', optimizedDescription: 'AI summary' }],
    ])

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: makeMockRepo([spec1], metadata),
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    const node = await store.getSpec('ws1:test')
    expect(node?.description).toBe('AI summary')
  })

  it('computes contentHash from content artifacts excluding sidecars with spec.md first', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {})

    // Spec with multiple artifacts including sidecars
    const spec1 = makeSpec({
      workspace: 'ws1',
      name: 'test',
      filenames: ['verify.md', 'spec.md', 'spec-lock.json', 'metadata.json'],
    })

    const artifactMap = new Map<string, Record<string, string>>([
      [
        'test',
        {
          'spec.md': '# Spec\n',
          'verify.md': '# Verify\n',
          'spec-lock.json': '{"locked": true}',
          'metadata.json': '{"title": "Test"}',
        },
      ],
    ])

    const repo = {
      list: async () => makeListResult([spec1]),
      count: async () => 1,
      get: async (specPath: import('@specd/core').SpecPath) =>
        specPath.toFsPath('/') === spec1.name.toFsPath('/') ? spec1 : null,
      persistedStateMeta: async (
        _spec: import('@specd/core').Spec,
        options?: { readonly includeHash?: boolean },
      ) =>
        options?.includeHash === true
          ? { lastModified: new Date().toISOString(), hash: 'sha256:sidecar-hash' }
          : { lastModified: new Date().toISOString() },
      generatedMetadataMeta: async () => null,
      metadata: async () => ({ title: 'Test' }),
      readMetadataSnapshot: async () => ({ kind: 'missing' as const, revision: null }),
      readPersistedState: async () => null,
      artifact: async (s: Spec, f: string) => ({
        content: artifactMap.get(s.name.toString())?.[f],
      }),
    } as unknown as SpecRepository

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
    })

    const node = await store.getSpec('ws1:test')
    expect(node).toBeDefined()

    // contentHash should be from spec.md + verify.md (ordered)
    // # Spec\n# Verify\n -> concatenated
    const expectedContent = '# Spec\n\n# Verify\n\n'
    // Wait, the implementation adds \n after each artifact
    // Let's check the actual implementation: content += artifact.content + '\n'

    expect(node!.content).toBe('# Spec\n\n# Verify\n\n')
    expect(node!.contentHash).not.toBe('sha256:sidecar-hash')
    expect(node!.contentHash).toBe(computeContentHash('# Spec\n\n# Verify\n\n'))
  })

  // specs/code-graph/indexer/spec.md — Discovery fingerprint uses effective config
  // specs/code-graph/staleness-detection/spec.md — Graph derivation freshness
  it('persists derivation fingerprint from installed code-graph version and effective config', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'src/a.ts': 'export const a = 1',
    })

    const graphConfig = { includePaths: [], workspaces: new Map() }
    const workspace = {
      name: 'ws1',
      prefix: null,
      codeRoot: ws1Dir,
      specRepo: makeMockRepo(),
      ownership: 'owned' as const,
      isExternal: false,
    }

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      codeGraphVersion: CODE_GRAPH_VERSION,
      workspaces: [workspace],
      graphConfig,
    })

    const stats = await store.getStatistics()
    expectStoredFingerprintMap(
      stats.graphFingerprint,
      buildExpectedFingerprintMap(CODE_GRAPH_VERSION, tempDir, [workspace], graphConfig),
    )
  })

  // specs/code-graph/indexer/spec.md — effective @specd/code-graph package version when omitted
  it('defaults omitted codeGraphVersion to the installed package version', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {
      'src/a.ts': 'export const a = 1',
    })

    const graphConfig = { includePaths: [], workspaces: new Map() }
    const workspace = {
      name: 'ws1',
      prefix: null,
      codeRoot: ws1Dir,
      specRepo: makeMockRepo(),
      ownership: 'owned' as const,
      isExternal: false,
    }

    const uc = createIndexer(store, registry)

    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [workspace],
      graphConfig,
    })
    const omittedStats = await store.getStatistics()

    await store.clear()
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      codeGraphVersion: CODE_GRAPH_VERSION,
      workspaces: [workspace],
      graphConfig,
    })
    const explicitStats = await store.getStatistics()

    expect(omittedStats.graphFingerprint).toBe(explicitStats.graphFingerprint)
    expectStoredFingerprintMap(
      omittedStats.graphFingerprint,
      buildExpectedFingerprintMap(CODE_GRAPH_VERSION, tempDir, [workspace], graphConfig),
    )
  })

  it('skips spec re-index when materialized metadata fingerprint is unchanged', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {})
    const spec1 = makeSpec({ workspace: 'ws1', name: 'auth/login', filenames: ['spec.md'] })
    const repo = {
      ...makeMockRepo([spec1]),
      readPersistedState: async () => null,
    } as unknown as SpecRepository

    const getSpecMetadata = {
      execute: vi.fn(async () => ({
        metadata: {
          title: 'Login',
          description: 'Stable description',
          provenance: {},
        },
        metadataFingerprint: 'fp-stable',
        source: 'persisted' as const,
        regenerated: false,
        warnings: [],
      })),
    }

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
      getSpecMetadata: getSpecMetadata as never,
    })

    const first = await store.getSpec('ws1:auth/login')
    expect(first?.contentHash).toBe('fp-stable')
    expect(getSpecMetadata.execute).toHaveBeenCalledTimes(1)

    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
      getSpecMetadata: getSpecMetadata as never,
    })

    expect(getSpecMetadata.execute).toHaveBeenCalledTimes(2)
    const second = await store.getSpec('ws1:auth/login')
    expect(second?.contentHash).toBe('fp-stable')
  })

  it('re-indexes spec when materialized metadata fingerprint changes', async () => {
    const ws1Dir = createWorkspaceDir(tempDir, 'ws1', {})
    const spec1 = makeSpec({ workspace: 'ws1', name: 'auth/login', filenames: ['spec.md'] })
    const repo = {
      ...makeMockRepo([spec1]),
      readPersistedState: async () => null,
    } as unknown as SpecRepository

    let fingerprint = 'fp-v1'
    const getSpecMetadata = {
      execute: vi.fn(async () => ({
        metadata: {
          title: 'Login',
          description: fingerprint === 'fp-v1' ? 'Version one' : 'Version two',
          provenance: {},
        },
        metadataFingerprint: fingerprint,
        source: 'generated' as const,
        regenerated: true,
        warnings: [],
      })),
    }

    const uc = createIndexer(store, registry)
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
      getSpecMetadata: getSpecMetadata as never,
    })

    fingerprint = 'fp-v2'
    await uc.execute({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [
        {
          name: 'ws1',
          prefix: null,
          codeRoot: ws1Dir,
          specRepo: repo,
          ownership: 'owned',
          isExternal: false,
        },
      ],
      graphConfig: { includePaths: [], workspaces: new Map() },
      getSpecMetadata: getSpecMetadata as never,
    })

    const node = await store.getSpec('ws1:auth/login')
    expect(node?.contentHash).toBe('fp-v2')
    expect(node?.description).toBe('Version two')
  })
})
