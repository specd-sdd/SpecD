import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { type SpecRepository, type Spec } from '@specd/core'
import { SearchCodeGraph } from '../../src/application/use-cases/search-code-graph.js'
import { createCodeGraphProvider } from '../../src/composition/create-code-graph-provider.js'
import { createBootstrapGraphConfig } from '../../src/application/services/bootstrap-graph-config.js'
import { StoreNotOpenError } from '../../src/domain/errors/store-not-open-error.js'
import { InvalidGraphSelectorError } from '../../src/domain/errors/invalid-graph-selector-error.js'
import { GraphStoreRegistryError } from '../../src/domain/errors/graph-store-registry-error.js'
import { InMemoryGraphStore } from '../helpers/in-memory-graph-store.js'
import { makeMockSpecRepository } from '../helpers/make-mock-spec-repository.js'
import { SQLiteWorkerClient } from '../../src/infrastructure/sqlite/sqlite-worker-client.js'
import { createDocumentNode } from '../../src/domain/value-objects/document-node.js'
import { createFileNode } from '../../src/domain/value-objects/file-node.js'
import { createSymbolNode } from '../../src/domain/value-objects/symbol-node.js'
import { createRelation } from '../../src/domain/value-objects/relation.js'
import { RelationType } from '../../src/domain/value-objects/relation-type.js'
import { createSpecNode } from '../../src/domain/value-objects/spec-node.js'
import { type ImpactResultFilter } from '../../src/domain/value-objects/impact-result.js'
import {
  createLogicalSymbol,
  createPublicBinding,
  DeclarationOccurrenceForm,
  SymbolSpace,
  type ResolvedSymbolTarget,
} from '../../src/domain/value-objects/symbol-reference.js'
import { SymbolKind } from '../../src/domain/value-objects/symbol-kind.js'
import { PhpLanguageAdapter } from '../../src/infrastructure/tree-sitter/php-language-adapter.js'
import { readInstalledCodeGraphVersion } from '../../src/application/use-cases/_shared/installed-code-graph-version.js'
import { acquireGraphIndexLockByStoragePath } from '../../src/infrastructure/index-lock.js'
import { GraphBusyError } from '../../src/domain/errors/graph-busy-error.js'
import { GraphStorageRecoveryRequiredError } from '../../src/domain/errors/graph-storage-recovery-required-error.js'
import { GraphStoreRecreateRequiresClosedError } from '../../src/domain/errors/graph-store-recreate-requires-closed-error.js'

const makeMockRepo = makeMockSpecRepository

describe('CodeGraphProvider', () => {
  let tempDir: string

  afterEach(() => {
    if (tempDir && existsSync(tempDir)) {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  function existsSync(path: string): boolean {
    try {
      readdirSync(path)
      return true
    } catch {
      return false
    }
  }

  it('can be instantiated with a SQLite backend by default', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-sqlite-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })

    expect(provider).toBeDefined()
    await provider.close()
  })

  it('allows explicit selection of the sqlite backend', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-sqlite-explicit-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'sqlite',
    })
    await provider.open()

    expect(provider).toBeDefined()

    await provider.close()
  })

  it('throws StoreNotOpenError if operations are called before open', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-closed-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.close()

    await expect(provider.getStatistics()).rejects.toThrow(StoreNotOpenError)
  })

  it('provides access to the underlying graph store', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-store-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })

    expect(provider).toBeDefined()
    await provider.close()
  })

  it('allows providing a custom store factory', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-custom-'))
    const customStore = new InMemoryGraphStore(tempDir)

    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: {
        custom: {
          create: () => customStore,
        },
      },
      graphStoreId: 'custom',
    })

    expect(provider).toBeDefined()
    await provider.close()
  })

  it('delegates resolved impact with the complete logical declaration set', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-resolved-impact-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()

    const first = createSymbolNode({
      name: 'run',
      kind: SymbolKind.Function,
      filePath: 'ws:first.ts',
      line: 1,
      column: 0,
    })
    const second = createSymbolNode({
      name: 'run',
      kind: SymbolKind.Function,
      filePath: 'ws:second.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: 'ws:first.ts',
        language: 'typescript',
        contentHash: 'a',
        workspace: 'ws',
      }),
      [first],
      [],
    )
    await store.upsertFile(
      createFileNode({
        path: 'ws:second.ts',
        language: 'typescript',
        contentHash: 'b',
        workspace: 'ws',
      }),
      [second],
      [],
    )

    const logical = createLogicalSymbol({
      workspace: 'ws',
      surface: 'ws:public.ts',
      name: 'run',
      space: SymbolSpace.Value,
    })
    const declarations = [first, second].map((symbol) => ({
      logicalId: logical.id,
      symbolId: symbol.id,
      location: {
        filePath: symbol.filePath,
        line: symbol.line,
        column: symbol.column,
        endLine: symbol.endLine,
        endColumn: symbol.endColumn,
      },
      kind: symbol.kind,
      form: DeclarationOccurrenceForm.Definition,
    }))
    await store.replaceReferenceFacts({
      logicalSymbols: [logical],
      declarations: declarations.map((declaration) => ({
        logicalSymbolId: logical.id,
        declaration,
      })),
      publicBindings: [],
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const target: ResolvedSymbolTarget = {
      kind: 'logical-target',
      logicalSymbol: logical,
      declarations,
      path: [],
    }

    const result = await provider.analyzeResolvedSymbolImpact(target, 'upstream')

    expect(result.resolvedTarget).toBe(target)
    expect(result.resolvedTarget.kind).toBe('logical-target')
    if (result.resolvedTarget.kind === 'logical-target') {
      expect(result.resolvedTarget.declarations).toHaveLength(2)
    }
    await provider.close()
  })

  it('selects an additive external factory and forwards its storage root', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-external-'))
    const externalStore = new InMemoryGraphStore(tempDir)
    const create = vi.fn(() => externalStore)

    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { 'external-test': { create } },
      graphStoreId: 'external-test',
    })

    expect(create).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledWith({ storagePath: tempDir })
    await provider.close()
  })

  it('rejects an external collision with the sqlite built-in before store construction', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-collision-'))
    const create = vi.fn(() => new InMemoryGraphStore(tempDir))

    expect(() =>
      createCodeGraphProvider({
        storagePath: tempDir,
        projectRoot: tempDir,
        graphStoreFactories: { sqlite: { create } },
      }),
    ).toThrow(GraphStoreRegistryError)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects an unknown backend without falling back to sqlite', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-unknown-'))

    expect(() =>
      createCodeGraphProvider({
        storagePath: tempDir,
        projectRoot: tempDir,
        graphStoreId: 'unknown',
      }),
    ).toThrow(GraphStoreRegistryError)
  })

  it('delegates indexing to the IndexCodeGraph use case', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-index-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()

    const result = await provider.index({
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
      graphConfig: {
        includePaths: [],
        workspaces: new Map(),
      },
    })

    expect(result).toBeDefined()
    expect(result.filesIndexed).toBe(0)

    await provider.close()
  })

  it('uses logical clear rather than physical recreation for forced indexing', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-force-clear-'))
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(join(codeRoot, 'entry.ts'), 'export const forced = 1\n')
    const store = new InMemoryGraphStore(tempDir)
    const clear = vi.spyOn(store, 'clear')
    const recreate = vi.spyOn(store, 'recreate')
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()

    const result = await provider.index({
      projectRoot: tempDir,
      vcsRoot: tempDir,
      force: true,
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
      graphConfig: { includePaths: [], workspaces: new Map() },
    })

    expect(clear).toHaveBeenCalledOnce()
    expect(recreate).not.toHaveBeenCalled()
    expect(result.fullRebuild).toBe(true)
    expect(result.fullRebuildReason).toContain('logical')
    expect(result.filesIndexed).toBe(1)
    await provider.close()
  })

  it('can be instantiated from SpecdConfig', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-specd-config-'))
    const config = createBootstrapGraphConfig({
      projectRoot: tempDir,
      vcsRoot: tempDir,
    })
    const provider = createCodeGraphProvider(config)
    await provider.open()

    const stats = await provider.getStatistics()
    expect(stats.fileCount).toBe(0)

    await provider.close()
  })

  it('explainPath explains a path with the provider injected', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-explain-'))
    writeFileSync(join(tempDir, 'a.ts'), 'export const a = 1\n')
    const config = createBootstrapGraphConfig({ projectRoot: tempDir, vcsRoot: tempDir })
    const provider = createCodeGraphProvider(config)
    await provider.open()

    const result = await provider.explainPath('a.ts')

    expect(result.projectRelativePath).toBe('a.ts')
    expect(result.verdict).toBe('indexable')
    // inGraph is read through the same provider: nothing is indexed yet
    expect(result.candidates[0]?.inGraph).toBe(false)
    await provider.close()
  })

  it('explainPath without a SpecdConfig throws GRAPH_WHY_REQUIRES_CONFIG', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-explain-nocfg-'))
    const provider = createCodeGraphProvider({ storagePath: tempDir, projectRoot: tempDir })
    await provider.open()

    await expect(provider.explainPath('a.ts')).rejects.toMatchObject({
      code: 'GRAPH_WHY_REQUIRES_CONFIG',
    })
    await provider.close()
  })

  it('keeps reader availability locked while an index lease is held', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-reader-lock-'))
    const provider = createCodeGraphProvider({ storagePath: tempDir, projectRoot: tempDir })
    await provider.open()
    const release = acquireGraphIndexLockByStoragePath(tempDir)
    try {
      await expect(provider.getStatistics()).rejects.toThrow(GraphBusyError)
    } finally {
      release()
      await provider.close()
    }
  })

  it('accepts only a matching parent lock handoff for indexing', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-handoff-'))
    const previousRoot = process.env['SPECD_GRAPH_INDEX_LOCK_ROOT']
    const previousToken = process.env['SPECD_GRAPH_INDEX_LOCK_TOKEN']
    const release = acquireGraphIndexLockByStoragePath(tempDir)
    const lockPath = join(tempDir, 'graph', 'index.lock')
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string }
    // The handoff parent owns the lock: its pid is alive and no start time is recorded for it.
    writeFileSync(lockPath, JSON.stringify({ version: 1, pid: process.ppid, token: lock.token }))
    process.env['SPECD_GRAPH_INDEX_LOCK_ROOT'] = tempDir
    process.env['SPECD_GRAPH_INDEX_LOCK_TOKEN'] = lock.token
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    const codeRoot = join(tempDir, 'workspace')
    mkdirSync(codeRoot, { recursive: true })
    try {
      await provider.open()
      await expect(
        provider.index({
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
          graphConfig: { includePaths: [], workspaces: new Map() },
        }),
      ).resolves.toBeDefined()
      // Indexing accepts the matching handoff; reads still honor the held lock
      // (they never treat the handoff as a reader lease).
      await expect(provider.getStatistics()).rejects.toBeInstanceOf(GraphBusyError)
      release()
      await expect(provider.getStatistics()).resolves.toBeDefined()
    } finally {
      await provider.close()
      if (previousRoot === undefined) delete process.env['SPECD_GRAPH_INDEX_LOCK_ROOT']
      else process.env['SPECD_GRAPH_INDEX_LOCK_ROOT'] = previousRoot
      if (previousToken === undefined) delete process.env['SPECD_GRAPH_INDEX_LOCK_TOKEN']
      else process.env['SPECD_GRAPH_INDEX_LOCK_TOKEN'] = previousToken
      rmSync(lockPath, { force: true })
      release()
    }
  })

  it('close is idempotent and can be safely called multiple times', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-idempotent-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()
    await provider.close()
    await expect(provider.close()).resolves.not.toThrow()
  })

  it('clear on an open provider keeps the store ready for subsequent operations', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-clear-open-'))
    const customStore = new InMemoryGraphStore(tempDir)
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: {
        custom: {
          create: () => customStore,
        },
      },
      graphStoreId: 'custom',
    })
    await provider.open()
    await provider.clear()

    const stats = await provider.getStatistics()
    expect(stats.fileCount).toBe(0)

    await provider.close()
  })

  it('requires a provider to be closed before physical recreation', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-stale-'))
    const customStore = new InMemoryGraphStore(tempDir)
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: {
        custom: {
          create: () => customStore,
        },
      },
      graphStoreId: 'custom',
    })
    await provider.open()
    await expect(provider.recreate()).rejects.toBeInstanceOf(GraphStoreRecreateRequiresClosedError)
    await provider.close()

    await expect(provider.recreate()).resolves.toBeUndefined()
  })

  it('serializes physical recreation with the graph index lock', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-recreate-lock-'))
    const provider = createCodeGraphProvider({ storagePath: tempDir, projectRoot: tempDir })
    const release = acquireGraphIndexLockByStoragePath(tempDir)
    try {
      await expect(provider.recreate()).rejects.toBeInstanceOf(GraphBusyError)
    } finally {
      release()
      await provider.close()
    }
  })

  it('supports async disposal', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-dispose-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()

    await provider[Symbol.asyncDispose]()

    await expect(provider.getStatistics()).rejects.toThrow(StoreNotOpenError)
  })

  it('throws StoreNotOpenError for analyzeImpact after close', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-analyze-closed-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()
    await provider.close()

    await expect(provider.analyzeImpact('core:src/state.ts:render', 'downstream')).rejects.toThrow(
      StoreNotOpenError,
    )
  })

  it('resolves a config-relative file selector to the canonical workspace path', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-file-resolve-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()
    await store.upsertFile(
      createFileNode({
        path: 'root:src/messages.ts',
        projectRelativePath: 'packages/root/src/messages.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'root',
      }),
      [],
      [],
    )

    const resolved = await provider.resolveFileSelector('packages/root/src/messages.ts')
    expect(resolved).toHaveLength(1)
    expect(resolved[0]).toMatchObject({
      canonicalPath: 'root:src/messages.ts',
      projectRelativePath: 'packages/root/src/messages.ts',
      workspace: 'root',
    })
    await provider.close()
  })

  it('exposes batch resolution under the open provider lifecycle', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-resolver-'))
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: {
        custom: {
          create: () => new InMemoryGraphStore(tempDir),
        },
      },
      graphStoreId: 'custom',
    })
    await provider.open()
    const health = await provider.getGraphHealth()

    await expect(provider.resolveSymbolReferences([], health)).resolves.toEqual([])
    expect(health.reasonCodes).toContain('GRAPH_HEALTH_UNAVAILABLE')

    await provider.close()
  })

  it('retrieves an exact public binding without ranked search pagination', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-exact-binding-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()

    const entries = Array.from({ length: 25 }, (_, index) => {
      const surface = `fixture:src/barrel-${String(index).padStart(2, '0')}.ts`
      const logical = createLogicalSymbol({
        workspace: 'fixture',
        surface,
        name: `run${index}`,
        space: SymbolSpace.Value,
        ownerId: undefined,
        memberSemantics: undefined,
      })
      const symbol = createSymbolNode({
        name: logical.name,
        kind: SymbolKind.Function,
        filePath: surface,
        line: 1,
        column: 0,
      })
      return {
        logical,
        symbol,
        binding: createPublicBinding({
          surface,
          exportedName: 'run',
          space: SymbolSpace.Value,
          targetId: logical.id,
        }),
      }
    })
    await store.replaceReferenceFacts({
      logicalSymbols: entries.map(({ logical }) => logical),
      declarations: entries.map(({ logical, symbol }) => ({
        logicalSymbolId: logical.id,
        declaration: {
          logicalId: logical.id,
          symbolId: symbol.id,
          location: {
            filePath: symbol.filePath,
            line: symbol.line,
            column: symbol.column,
            endLine: symbol.endLine,
            endColumn: symbol.endColumn,
          },
          kind: symbol.kind,
        },
      })),
      publicBindings: entries.map(({ binding }) => binding),
      localBindings: [],
      steps: [],
      coverage: [],
    })
    const search = vi.spyOn(store, 'searchSymbols')
    const selected = entries[24]!

    const result = await provider.getExactPublicBinding({
      surface: selected.binding.surface,
      exportedName: selected.binding.exportedName,
      space: selected.binding.space,
      targetId: selected.logical.id,
    })

    expect(result?.binding).toEqual(selected.binding)
    expect(result?.declarations.map(({ symbolId }) => symbolId)).toEqual([selected.symbol.id])
    expect(search).not.toHaveBeenCalled()
    await provider.close()
  })

  it('exposes one unified Code Graph-owned search operation', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-search-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()
    await store.upsertFile(
      createFileNode({
        path: 'root:src/messages.ts',
        projectRelativePath: 'src/messages.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'root',
        content: 'const message = "graph search"',
      }),
      [],
      [],
    )

    const result = await provider.search({
      query: 'graph search',
      categories: ['files'],
      limit: 10,
      includeSnippet: false,
    })

    expect(result.files.map(({ file }) => file.path)).toEqual(['root:src/messages.ts'])
    expect(result.symbols).toEqual([])
    expect(result.specs).toEqual([])
    expect(result.documents).toEqual([])
    await provider.close()
  })

  it('normalizes an exact config-relative search file and keeps every occurrence', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-file-search-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()
    await store.upsertFile(
      createFileNode({
        path: 'root:src/messages.ts',
        projectRelativePath: 'packages/root/src/messages.ts',
        language: 'typescript',
        contentHash: 'hash',
        workspace: 'root',
        content: Array.from({ length: 15 }, () => 'const message = "needle"').join('\n'),
      }),
      [],
      [],
    )

    const result = await provider.search({
      query: 'needle',
      categories: ['files'],
      filePattern: 'packages/root/src/messages.ts',
      limit: 10,
      includeSnippet: false,
    })

    expect(result.files[0]).toMatchObject({ totalMatches: 15, omittedMatches: 0 })
    expect(result.files[0]?.matches).toHaveLength(15)
    await provider.close()
  })

  it('normalizes a unique exact document selector without setting exactFile', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-document-search-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()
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

    const execute = vi.spyOn(SearchCodeGraph.prototype, 'execute')
    const result = await provider.search({
      query: 'documentNeedle',
      categories: ['documents'],
      filePattern: 'docs/cli/search.md',
      limit: 10,
      includeSnippet: false,
    })

    expect(result.documents.map((hit) => hit.document.path)).toEqual(['root:docs/cli/search.md'])
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ filePattern: 'root:docs/cli/search.md' }),
    )
    expect(execute.mock.calls[0]?.[0]?.exactFile).toBeUndefined()
    await provider.close()
  })

  it('normalizes an exact file filter that contains pattern metacharacters', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-literal-'))
    const store = new InMemoryGraphStore()
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()
    await store.upsertFile(
      createFileNode({
        path: 'root:app/[id]/page.ts',
        projectRelativePath: 'app/[id]/page.ts',
        language: 'typescript',
        contentHash: 'sha256:id-page',
        workspace: 'root',
        content: 'literalNeedle',
      }),
      [],
      [],
    )

    const execute = vi.spyOn(SearchCodeGraph.prototype, 'execute')
    await provider.search({
      query: 'literalNeedle',
      categories: ['files'],
      filePattern: 'app/[id]/page.ts',
      limit: 10,
      includeSnippet: false,
    })

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ filePattern: 'root:app/[id]/page.ts', exactFile: true }),
    )
    execute.mockRestore()
    await provider.close()
  })

  it('propagates recoverable storage open errors until a closed caller recreates', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-repair-'))
    class IncompatibleStore extends InMemoryGraphStore {
      incompatible = true
      recreateCount = 0

      override async open(): Promise<void> {
        if (this.incompatible) {
          throw new GraphStorageRecoveryRequiredError(
            'schema is incompatible',
            'SCHEMA_INCOMPATIBLE',
          )
        }
        await super.open()
      }

      override async recreate(): Promise<void> {
        this.recreateCount += 1
        this.incompatible = false
        await super.recreate()
      }
    }
    const store = new IncompatibleStore(tempDir)
    const createProvider = () =>
      createCodeGraphProvider({
        storagePath: tempDir,
        projectRoot: tempDir,
        graphStoreFactories: { custom: { create: () => store } },
        graphStoreId: 'custom',
      })

    const readProvider = createProvider()
    await expect(readProvider.open()).rejects.toBeInstanceOf(GraphStorageRecoveryRequiredError)
    expect(store.recreateCount).toBe(0)

    await readProvider.recreate()
    expect(store.recreateCount).toBe(1)
    await readProvider.open()
    await readProvider.close()
  })

  it('validates availability exactly once per provider batch operation', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-batch-availability-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'sqlite',
    })
    await provider.open()
    const sendRequest = vi.spyOn(SQLiteWorkerClient.prototype, 'sendRequest')
    const snapshotCallCount = (): number =>
      sendRequest.mock.calls.filter(([op]) => op === 'readStorageGenerationSnapshot').length

    try {
      expect(await provider.getSymbolsByIds(['core:missing-symbol'])).toEqual([])
      expect(snapshotCallCount()).toBe(1)

      expect(await provider.getFilesByPaths(['core:src/missing.ts'])).toEqual([])
      expect(snapshotCallCount()).toBe(2)

      expect(await provider.getDocumentsByPaths(['root:docs/missing.md'])).toEqual([])
      expect(snapshotCallCount()).toBe(3)

      expect(await provider.getSpecsByIds(['core:missing-spec'])).toEqual([])
      expect(snapshotCallCount()).toBe(4)
    } finally {
      sendRequest.mockRestore()
      await provider.close()
    }
  })

  it('does not multiply availability validation across composite inner loops', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-composite-availability-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'sqlite',
    })
    await provider.open()
    const sendRequest = vi.spyOn(SQLiteWorkerClient.prototype, 'sendRequest')
    const snapshotCallCount = (): number =>
      sendRequest.mock.calls.filter(([op]) => op === 'readStorageGenerationSnapshot').length

    try {
      const result = await provider.analyzeFilesImpact(
        ['core:src/a.ts', 'core:src/b.ts', 'core:src/c.ts'],
        'upstream',
        2,
      )

      expect(result.riskLevel).toBe('LOW')
      expect(snapshotCallCount()).toBe(1)
    } finally {
      sendRequest.mockRestore()
      await provider.close()
    }
  })

  it('forwards one exact filter through every impact facade under one availability check', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-impact-filter-'))
    const store = new InMemoryGraphStore(tempDir)
    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { custom: { create: () => store } },
      graphStoreId: 'custom',
    })
    await provider.open()

    const target = createSymbolNode({
      name: 'target',
      kind: SymbolKind.Function,
      filePath: 'fixture:src/target.ts',
      line: 1,
      column: 0,
    })
    const consumer = createSymbolNode({
      name: 'consumer',
      kind: SymbolKind.Function,
      filePath: 'fixture:src/consumer.ts',
      line: 1,
      column: 0,
    })
    await store.upsertFile(
      createFileNode({
        path: target.filePath,
        projectRelativePath: 'src/target.ts',
        language: 'typescript',
        contentHash: 'target',
        workspace: 'fixture',
      }),
      [target],
      [],
    )
    await store.upsertFile(
      createFileNode({
        path: consumer.filePath,
        projectRelativePath: 'src/consumer.ts',
        language: 'typescript',
        contentHash: 'consumer',
        workspace: 'fixture',
      }),
      [consumer],
      [createRelation({ source: consumer.id, target: target.id, type: RelationType.Calls })],
    )
    await store.upsertSpec(
      createSpecNode({
        specId: 'fixture:target',
        path: 'specs/target',
        title: 'Target',
        contentHash: 'target',
        workspace: 'fixture',
      }),
      [
        createRelation({
          source: 'fixture:target',
          target: 'fixture:dependent',
          type: RelationType.DependsOn,
        }),
        createRelation({
          source: 'fixture:target',
          target: target.filePath,
          type: RelationType.CoversFile,
        }),
      ],
    )
    await store.upsertSpec(
      createSpecNode({
        specId: 'fixture:dependent',
        path: 'specs/dependent',
        title: 'Dependent',
        contentHash: 'dependent',
        workspace: 'fixture',
      }),
      [],
    )

    const logical = createLogicalSymbol({
      workspace: 'fixture',
      surface: 'fixture:src/target.ts',
      name: 'target',
      space: SymbolSpace.Value,
      ownerId: undefined,
      memberSemantics: undefined,
    })
    const binding = createPublicBinding({
      surface: logical.surface,
      exportedName: logical.name,
      space: logical.space,
      targetId: logical.id,
    })
    const filter: ImpactResultFilter = {
      types: ['files'],
      kinds: [SymbolKind.Function],
      workspaces: ['fixture'],
      excludeWorkspaces: ['excluded'],
      categories: ['source'],
    }
    const frontier = vi.spyOn(store, 'queryImpactFrontier')
    const generation = vi.spyOn(store, 'getStorageGeneration')
    const assertDelegation = (): void => {
      expect(generation).toHaveBeenCalledOnce()
      expect(frontier).toHaveBeenCalled()
      expect(frontier.mock.calls.every(([input]) => input.filter === filter)).toBe(true)
      frontier.mockClear()
      generation.mockClear()
    }

    await provider.analyzeImpact(target.id, 'upstream', 2, filter)
    assertDelegation()
    await provider.analyzePublicBindingImpact(
      {
        binding,
        target: logical,
        declarations: [
          {
            logicalId: logical.id,
            symbolId: target.id,
            location: {
              filePath: target.filePath,
              line: target.line,
              column: target.column,
              endLine: target.endLine,
              endColumn: target.endColumn,
            },
            kind: target.kind,
          },
        ],
        path: [],
      },
      'upstream',
      2,
      filter,
    )
    assertDelegation()
    await provider.analyzeFileImpact(target.filePath, 'upstream', 2, filter)
    assertDelegation()
    await provider.analyzeFilesImpact([target.filePath], 'upstream', 2, filter)
    assertDelegation()
    await provider.analyzeSpecImpact('fixture:target', 'downstream', 2, filter)
    assertDelegation()

    const specFilter: ImpactResultFilter = { types: ['specs'] }
    const symbolSpecs = await provider.analyzeImpact(target.id, 'upstream', 2, specFilter)
    expect(symbolSpecs.affectedSpecs).toEqual(['fixture:target'])

    const bindingSpecs = await provider.analyzePublicBindingImpact(
      {
        binding,
        target: logical,
        declarations: [
          {
            logicalId: logical.id,
            symbolId: target.id,
            location: {
              filePath: target.filePath,
              line: target.line,
              column: target.column,
              endLine: target.endLine,
              endColumn: target.endColumn,
            },
            kind: target.kind,
          },
        ],
        path: [],
      },
      'upstream',
      2,
      specFilter,
    )
    expect(bindingSpecs.canonicalImpact.affectedSpecs).toEqual(['fixture:target'])

    await provider.close()
  })

  it('rejects empty selectors with the typed graph selector error', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-selector-error-'))
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreId: 'sqlite',
    })
    await provider.open()

    try {
      const fileError = await provider.resolveFileSelector('').catch((error: unknown) => error)
      expect(fileError).toBeInstanceOf(InvalidGraphSelectorError)
      expect((fileError as InvalidGraphSelectorError).code).toBe('INVALID_GRAPH_SELECTOR')
      expect((fileError as InvalidGraphSelectorError).message).toBe('empty file selector')

      const symbolError = await provider.resolveSymbolSelector('').catch((error: unknown) => error)
      expect(symbolError).toBeInstanceOf(InvalidGraphSelectorError)
      expect((symbolError as InvalidGraphSelectorError).code).toBe('INVALID_GRAPH_SELECTOR')
      expect((symbolError as InvalidGraphSelectorError).message).toBe('empty symbol selector')
    } finally {
      await provider.close()
    }
  })

  it('shares one adapter registry between indexing and resolution', async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-shared-registry-'))
    const codeRoot = join(tempDir, 'app')
    mkdirSync(codeRoot, { recursive: true })
    writeFileSync(
      join(codeRoot, 'archive.php'),
      '<?php\nclass ArchiveChange { function execute() {} }\n',
    )
    const custom = new PhpLanguageAdapter()
    const analyze = vi.spyOn(custom, 'analyzeFile')
    const parse = vi.spyOn(custom.symbolReferenceSyntax, 'parse')
    const provider = await createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      adapters: [custom],
    })
    await provider.open()

    try {
      await expect(provider.getGraphHealth()).resolves.toEqual(
        expect.objectContaining({ reasonCodes: ['GRAPH_HEALTH_UNAVAILABLE'] }),
      )
      const unanchored = await provider.resolveSymbolReference({
        workspace: 'app',
        requested: 'EditChange.execute',
      })
      expect(unanchored.status).toBe('unresolved')

      await provider.index({
        projectRoot: tempDir,
        vcsRoot: null,
        workspaces: [
          {
            name: 'app',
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
      expect(analyze).toHaveBeenCalled()

      const resolved = await provider.resolveSymbolReference({
        workspace: 'app',
        requested: 'ArchiveChange::execute',
      })
      expect(resolved.status).toBe('resolved')
      expect(parse).not.toHaveBeenCalled()
      await provider.resolveSymbolReference({
        workspace: 'app',
        requested: 'ArchiveChange::execute()',
        language: 'php',
      })
      expect(parse).toHaveBeenCalledWith('ArchiveChange::execute()')
      // The spy wraps the custom adapter's own facet, so every call went through that adapter.
      expect(
        parse.mock.instances.every((instance) => instance === custom.symbolReferenceSyntax),
      ).toBe(true)
    } finally {
      await provider.close()
    }
  })

  it('bounds file-selector normalization concurrency and deduplicates paths in resolveSymbolReferences', async () => {
    // Given an instrumented store that tracks concurrent selector RPCs and per-path lookup counts
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-bounded-norm-'))
    const baseStore = new InMemoryGraphStore(tempDir)
    let inFlight = 0
    let maxInFlight = 0
    const lookupsByPath = new Map<string, number>()

    const track = async <T>(fn: () => Promise<T>): Promise<T> => {
      inFlight += 1
      if (inFlight > maxInFlight) maxInFlight = inFlight
      try {
        await new Promise((resolve) => setTimeout(resolve, 0))
        return await fn()
      } finally {
        inFlight -= 1
      }
    }

    const origGetFile = baseStore.getFile.bind(baseStore)
    const origGetDocument = baseStore.getDocument.bind(baseStore)
    const origFindFilesByRel = baseStore.findFilesByProjectRelativePath.bind(baseStore)
    const origFindDocsByRel = baseStore.findDocumentsByProjectRelativePath.bind(baseStore)

    baseStore.getFile = (path) => track(() => origGetFile(path))
    baseStore.getDocument = (path) => track(() => origGetDocument(path))
    baseStore.findFilesByProjectRelativePath = (relPath) =>
      track(() => {
        lookupsByPath.set(relPath, (lookupsByPath.get(relPath) ?? 0) + 1)
        return origFindFilesByRel(relPath)
      })
    baseStore.findDocumentsByProjectRelativePath = (relPath) =>
      track(() => origFindDocsByRel(relPath))

    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
      graphStoreFactories: { instrumented: { create: () => baseStore } },
      graphStoreId: 'instrumented',
    })
    await provider.open()

    try {
      const uniqueCount = 150
      for (let i = 0; i < uniqueCount; i += 1) {
        const rel = `packages/app/src/mod-${i}.ts`
        await baseStore.upsertFile(
          createFileNode({
            path: `app:src/mod-${i}.ts`,
            projectRelativePath: rel,
            language: 'typescript',
            contentHash: `h-${i}`,
            workspace: 'app',
          }),
          [],
          [],
        )
      }
      // Add a second workspace owning the same projectRelativePath to verify disambiguation
      await baseStore.upsertFile(
        createFileNode({
          path: 'other:src/mod-0.ts',
          projectRelativePath: 'packages/app/src/mod-0.ts',
          language: 'typescript',
          contentHash: 'h-other',
          workspace: 'other',
        }),
        [],
        [],
      )

      const inputs = [
        // 150 unique mapped paths
        ...Array.from({ length: uniqueCount }, (_, i) => ({
          workspace: 'app',
          requested: `fn${i}`,
          filePath: `packages/app/src/mod-${i}.ts`,
        })),
        // 59 duplicate paths + 1 unmapped path = 210 total inputs
        ...Array.from({ length: 59 }, (_, i) => ({
          workspace: 'app',
          requested: `fnDup${i}`,
          filePath: `packages/app/src/mod-${i}.ts`,
        })),
        {
          workspace: 'app',
          requested: 'unmappedFn',
          filePath: 'packages/app/src/does-not-exist.ts',
        },
      ]

      // When resolving the full batch through the provider
      const results = await provider.resolveSymbolReferences(inputs)

      // Then concurrency stays bounded well below the 256 worker queue ceiling,
      // each unique path is normalized once, and input order/disambiguation is preserved
      expect(maxInFlight).toBeLessThanOrEqual(32)
      expect(results).toHaveLength(210)
      for (let i = 0; i < uniqueCount; i += 1) {
        expect(lookupsByPath.get(`packages/app/src/mod-${i}.ts`)).toBe(1)
        expect(results[i]?.request.workspace).toBe('app')
        expect(results[i]?.request.filePath).toBe(`app:src/mod-${i}.ts`)
        expect(results[i]?.request.requested).toBe(`fn${i}`)
      }
      for (let i = 0; i < 59; i += 1) {
        expect(results[uniqueCount + i]?.request.filePath).toBe(`app:src/mod-${i}.ts`)
        expect(results[uniqueCount + i]?.request.requested).toBe(`fnDup${i}`)
      }
      expect(results[209]?.request.filePath).toBe('packages/app/src/does-not-exist.ts')
    } finally {
      await provider.close()
    }
  })

  it('resolves large symbol batches (>128 unique files) on default SQLite store without StoreOverloadError', async () => {
    // Given a default SQLite-backed provider (maxPendingOperations = 256) with 140 indexed files
    tempDir = mkdtempSync(join(tmpdir(), 'specd-graph-provider-sqlite-large-batch-'))
    const codeRoot = join(tempDir, 'packages', 'app')
    const srcDir = join(codeRoot, 'src')
    mkdirSync(srcDir, { recursive: true })

    const fileCount = 140
    for (let i = 0; i < fileCount; i += 1) {
      writeFileSync(
        join(srcDir, `f${i}.ts`),
        `export function fn${i}(): number { return ${i} }\nexport const val${i} = ${i}\n`,
      )
    }

    const provider = createCodeGraphProvider({
      storagePath: tempDir,
      projectRoot: tempDir,
    })
    await provider.open()

    try {
      await provider.index({
        projectRoot: tempDir,
        vcsRoot: null,
        workspaces: [
          {
            name: 'app',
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

      const inputs = [
        ...Array.from({ length: fileCount }, (_, i) => ({
          workspace: 'app',
          requested: `fn${i}`,
          filePath: `packages/app/src/f${i}.ts`,
        })),
        ...Array.from({ length: 70 }, (_, i) => ({
          workspace: 'app',
          requested: `val${i}`,
          filePath: `packages/app/src/f${i}.ts`,
        })),
      ]

      // When resolving 210 symbols spanning 140 unique project-relative file paths
      const results = await provider.resolveSymbolReferences(inputs)

      // Then the batch succeeds without StoreOverloadError and preserves exact order
      expect(results).toHaveLength(210)
      expect(results[0]?.status).toBe('resolved')
      expect(results[0]?.request.requested).toBe('fn0')
      expect(results[139]?.status).toBe('resolved')
      expect(results[139]?.request.requested).toBe('fn139')
      expect(results[209]?.status).toBe('resolved')
      expect(results[209]?.request.requested).toBe('val69')
    } finally {
      await provider.close()
    }
  })
})
