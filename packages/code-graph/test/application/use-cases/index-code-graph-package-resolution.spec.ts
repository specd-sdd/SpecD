import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import * as fs from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { IndexCodeGraph } from '../../../src/application/use-cases/index-code-graph.js'
import { emptyResolutionManifestSource } from '../../../src/application/ports/resolution-manifest-source.js'
import {
  type RepositoryRootSource,
  emptyRepositoryRootSource,
} from '../../../src/application/ports/repository-root-source.js'
import { type WorkspaceAccessibilitySource } from '../../../src/application/ports/workspace-accessibility-source.js'
import { NodeWorkspaceAccessibilitySource } from '../../../src/infrastructure/fs/node-workspace-accessibility-source.js'
import { AdapterRegistry } from '../../../src/infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../../../src/infrastructure/tree-sitter/typescript-language-adapter.js'
import { PythonLanguageAdapter } from '../../../src/infrastructure/tree-sitter/python-language-adapter.js'
import { GoLanguageAdapter } from '../../../src/infrastructure/tree-sitter/go-language-adapter.js'
import { PhpLanguageAdapter } from '../../../src/infrastructure/tree-sitter/php-language-adapter.js'
import { computeGraphFingerprint } from '../../../src/application/use-cases/_shared/compute-graph-fingerprint.js'
import { type LanguageAdapter } from '../../../src/domain/value-objects/language-adapter.js'
import {
  type IndexOptions,
  type ProjectWorkspace,
} from '../../../src/domain/value-objects/index-options.js'
import { InMemoryGraphStore } from '../../helpers/in-memory-graph-store.js'
import { makeMockSpecRepository } from '../../helpers/make-mock-spec-repository.js'

/**
 * Writes files under a root directory, ensuring parent directories exist.
 * @param root - Directory that receives the files.
 * @param files - Map of relative path to file content.
 */
function writeFiles(root: string, files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = join(root, relative)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
}

/**
 * Creates a mock adapter backed by TypeScriptLanguageAdapter for core members.
 * @param overrides - Facet and method overrides.
 * @returns A compliant LanguageAdapter.
 */
function mockAdapter(
  overrides: { [K in keyof LanguageAdapter]?: LanguageAdapter[K] | undefined } = {},
): LanguageAdapter {
  const base = new TypeScriptLanguageAdapter()
  const result: LanguageAdapter = {
    languages: overrides.languages ?? base.languages.bind(base),
    extensions: overrides.extensions ?? base.extensions.bind(base),
    resolutionManifests: overrides.resolutionManifests ?? base.resolutionManifests.bind(base),
    declarationPolicy: overrides.declarationPolicy ?? base.declarationPolicy.bind(base),
    capabilities: overrides.capabilities ?? base.capabilities.bind(base),
    analyzeFile: overrides.analyzeFile ?? base.analyzeFile.bind(base),
    resolveImports: overrides.resolveImports ?? base.resolveImports.bind(base),
    buildRelations: overrides.buildRelations ?? base.buildRelations.bind(base),
    ...(overrides.packageResolution !== undefined
      ? { packageResolution: overrides.packageResolution }
      : 'packageResolution' in overrides
        ? {}
        : base.packageResolution !== undefined
          ? { packageResolution: base.packageResolution }
          : {}),
    ...(overrides.reExportLinking !== undefined
      ? { reExportLinking: overrides.reExportLinking }
      : 'reExportLinking' in overrides
        ? {}
        : base.reExportLinking !== undefined
          ? { reExportLinking: base.reExportLinking }
          : {}),
    relativeImportResolution: overrides.relativeImportResolution ?? base.relativeImportResolution,
    symbolReferenceSyntax: overrides.symbolReferenceSyntax ?? base.symbolReferenceSyntax,
  }
  return result
}

describe('IndexCodeGraph package resolution', () => {
  let tempDir: string
  let graphDir: string
  let appDir: string

  beforeEach(() => {
    tempDir = realpathSync(mkdtempSync(join(tmpdir(), 'specd-pkg-res-')))
    graphDir = join(tempDir, 'graph')
    appDir = join(tempDir, 'app')
    writeFiles(graphDir, {
      'package.json': JSON.stringify({
        name: '@fixture/graph',
        exports: { '.': './dist/public.js' },
      }),
      'src/public.ts': 'export function graphSymbol(): number { return 1 }\n',
      'src/barrel.ts': 'export * from "./public.js"\n',
    })
    writeFiles(appDir, {
      'package.json': JSON.stringify({ name: '@fixture/app' }),
      'src/use.ts': [
        "import { graphSymbol } from '@fixture/graph'",
        "import { nonExistent } from 'unknown-external-lib'",
        'export function callGraph(): number { return graphSymbol() }',
      ].join('\n'),
    })
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  /**
   * Builds the default two-workspace options.
   * @param extra - Optional overrides.
   * @returns Configured IndexOptions.
   */
  function makeOptions(extra?: Partial<IndexOptions>): IndexOptions {
    const workspace = (name: string, codeRoot: string): ProjectWorkspace => ({
      name,
      prefix: null,
      codeRoot,
      specRepo: makeMockSpecRepository(),
      ownership: 'owned',
      isExternal: false,
    })
    return {
      projectRoot: tempDir,
      vcsRoot: tempDir,
      workspaces: [workspace('graph', graphDir), workspace('app', appDir)],
      graphConfig: { includePaths: [], testPaths: ['test/**'], workspaces: new Map() },
      ...extra,
    }
  }

  /**
   * Creates an IndexCodeGraph instance with an in-memory store.
   * @param adapters - Adapters to register.
   * @param repositoryRoots - Injected repository root source.
   * @param customStore - Optional store to reuse.
   * @returns Store and indexer instances.
   */
  async function makeIndexer(
    adapters: readonly LanguageAdapter[],
    repositoryRoots: RepositoryRootSource = emptyRepositoryRootSource,
    customStore?: InMemoryGraphStore,
    accessibility: WorkspaceAccessibilitySource = new NodeWorkspaceAccessibilitySource(),
  ): Promise<{ store: InMemoryGraphStore; indexer: IndexCodeGraph }> {
    const store = customStore ?? new InMemoryGraphStore(tempDir)
    if (!customStore) await store.open()
    const registry = new AdapterRegistry()
    for (const adapter of adapters) registry.register(adapter)
    return {
      store,
      indexer: new IndexCodeGraph(
        store,
        registry,
        emptyResolutionManifestSource,
        repositoryRoots,
        accessibility,
      ),
    }
  }

  describe('Scenario: Every adapter is asked for an identity', () => {
    it('Given two registered adapters that both return an identity for one workspace, then both are asked and stored', async () => {
      writeFiles(appDir, {
        'src/use.ts': [
          "import { graphSymbol } from '@fixture/graph'",
          "import { graphSymbol as s2 } from '@fixture/secondary-graph'",
          "import { nonExistent } from 'unknown-external-lib'",
          'export function callGraph(): number { return graphSymbol() + s2() }',
        ].join('\n'),
      })
      const recorded: Array<{ adapter: string; codeRoot: string }> = []
      const tsAdapter = new TypeScriptLanguageAdapter()
      const secondAdapter = mockAdapter({
        languages: () => ['secondary'],
        extensions: () => ({ '.secondary': 'secondary' }),
        packageResolution: {
          ecosystem: 'npm',
          identity: (codeRoot) => {
            recorded.push({ adapter: 'second', codeRoot })
            const name =
              codeRoot === graphDir ? '@fixture/secondary-graph' : '@fixture/secondary-app'
            return { name, packageRoot: codeRoot, manifestPath: join(codeRoot, 'secondary.json') }
          },
          prepare: () => {},
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
      })

      const { store, indexer } = await makeIndexer([tsAdapter, secondAdapter])
      const result = await indexer.execute(makeOptions())

      expect(result.errors).toEqual([])
      expect(recorded.some((r) => r.codeRoot === graphDir)).toBe(true)
      expect(recorded.some((r) => r.codeRoot === appDir)).toBe(true)
      // Both the primary and secondary package identities resolve to graph's target symbol
      const facts = await store.getAllReferenceFacts()
      const primaryBinding = facts.localBindings.find(
        (b) => b.filePath === 'app:src/use.ts' && b.localName === 'graphSymbol',
      )
      const secondaryBinding = facts.localBindings.find(
        (b) => b.filePath === 'app:src/use.ts' && b.localName === 's2',
      )
      expect(primaryBinding?.targetId).toBeDefined()
      expect(secondaryBinding?.targetId).toBeDefined()
      expect(primaryBinding?.targetId).toBe(secondaryBinding?.targetId)
    })

    it('Given two workspaces claiming one package identity, when indexed, then it resolves to neither and collision is reported', async () => {
      // Both workspaces have package name @fixture/graph
      writeFiles(appDir, {
        'package.json': JSON.stringify({ name: '@fixture/graph' }),
      })

      const { store, indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      await store.markWorkspacesAndGraphStaleSinceLastIndex(['app', 'graph'])
      const result = await indexer.execute(makeOptions())

      // The collision is a diagnostic: it is not a failure and it does not keep the graph stale
      expect(result.errors).toEqual([])
      const latches = await store.getFreshnessLatches(['app', 'graph'])
      expect(latches.graph).toBe(false)
      expect(latches.workspaces).toEqual({ app: false, graph: false })

      const collisionError = result.diagnostics.find((e) =>
        e.message.includes('Package identity collision'),
      )
      expect(collisionError).toBeDefined()
      expect(collisionError?.message).toContain('@fixture/graph')
      expect(collisionError?.message).toContain('app')
      expect(collisionError?.message).toContain('graph')

      // Real collision is retained for proximity disambiguation: app is one of the claimants,
      // so importing @fixture/graph from app resolves to app's own manifest (which exports no
      // graphSymbol, so binding stays unresolved without converting to external).
      const facts = await store.getAllReferenceFacts()
      const resolvedStep = facts.steps.find((s) => s.kind === 'import:package')
      expect(resolvedStep).toBeUndefined()

      // Local binding has undefined targetId
      const binding = facts.localBindings.find(
        (b) => b.filePath === 'app:src/use.ts' && b.localName === 'graphSymbol',
      )
      expect(binding?.targetId).toBeUndefined()
    })

    it('Given one workspace claiming a name through several adapters, when indexed, then it is not a conflict', async () => {
      const tsAdapter = new TypeScriptLanguageAdapter()
      const duplicateAdapter = mockAdapter({
        languages: () => ['duplicate-lang'],
        extensions: () => ({ '.dup': 'duplicate-lang' }),
        packageResolution: {
          ecosystem: 'duplicate',
          identity: (codeRoot) =>
            codeRoot === graphDir
              ? {
                  name: '@fixture/graph',
                  packageRoot: codeRoot,
                  manifestPath: join(codeRoot, 'dup.json'),
                }
              : undefined,
          prepare: () => {},
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
      })

      const { store, indexer } = await makeIndexer([tsAdapter, duplicateAdapter])
      const result = await indexer.execute(makeOptions())

      // No collision error
      const collisionErrors = result.diagnostics.filter((e) =>
        e.message.includes('Package identity collision'),
      )
      expect(collisionErrors).toHaveLength(0)

      // Package import still resolves
      const facts = await store.getAllReferenceFacts()
      const resolvedStep = facts.steps.find((s) => s.kind === 'import:package')
      expect(resolvedStep).toBeDefined()
    })
  })

  describe('Scenario: Each code root gets the repository root of its own repository', () => {
    it('Given two workspaces in different repositories, when indexed, then each code root gets its own repository root', async () => {
      const customGraphRepo = join(tempDir, 'custom-repo-graph')
      const customAppRepo = join(tempDir, 'custom-repo-app')
      const passedRoots = new Map<string, string | undefined>()
      const mockRepoRoots: RepositoryRootSource = {
        resolve: async (codeRoot) => {
          if (codeRoot === graphDir) return customGraphRepo
          if (codeRoot === appDir) return customAppRepo
          return undefined
        },
      }

      const spyAdapter = mockAdapter({
        languages: () => ['test-lang'],
        extensions: () => ({ '.test': 'test-lang' }),
        packageResolution: {
          ecosystem: 'test-eco',
          identity: (codeRoot, repoRoot) => {
            passedRoots.set(codeRoot, repoRoot)
            return {
              name: codeRoot === graphDir ? '@fixture/graph' : '@fixture/app',
              packageRoot: codeRoot,
              manifestPath: join(codeRoot, 'test.json'),
            }
          },
          prepare: () => {},
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
      })

      const { indexer } = await makeIndexer([spyAdapter], mockRepoRoots)
      await indexer.execute(makeOptions())

      expect(passedRoots.get(graphDir)).toBe(customGraphRepo)
      expect(passedRoots.get(appDir)).toBe(customAppRepo)
    })

    it('Given a workspace with no detected VCS, when indexed, then identity receives undefined repository root', async () => {
      const passedRoots = new Map<string, string | undefined>()
      const emptyRepoRoots: RepositoryRootSource = {
        resolve: async () => undefined,
      }

      const spyAdapter = mockAdapter({
        languages: () => ['test-lang'],
        extensions: () => ({ '.test': 'test-lang' }),
        packageResolution: {
          ecosystem: 'npm',
          identity: (codeRoot, repoRoot) => {
            passedRoots.set(codeRoot, repoRoot)
            return undefined
          },
          prepare: () => {},
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
      })

      const { indexer } = await makeIndexer([spyAdapter], emptyRepoRoots)
      await indexer.execute(makeOptions())

      expect(passedRoots.get(graphDir)).toBeUndefined()
      expect(passedRoots.get(appDir)).toBeUndefined()
    })

    it('Given a repository root source that rejects, when indexed, then the failure is non-fatal and treated as undefined', async () => {
      const failingRepoRoots: RepositoryRootSource = {
        resolve: async () => {
          throw new Error('VCS boom')
        },
      }

      const { indexer } = await makeIndexer([new TypeScriptLanguageAdapter()], failingRepoRoots)
      await expect(indexer.execute(makeOptions())).resolves.toBeDefined()
    })
  })

  describe('Scenario: Partial run maps and prepares every configured workspace', () => {
    it('Given workspaces A and B and a partial run indexing only A, when A imports B, then the import resolves', async () => {
      const tsAdapter = new TypeScriptLanguageAdapter()
      const store = new InMemoryGraphStore(tempDir)
      await store.open()

      // First run indexes both workspaces to populate graph in store
      const fullIndexer = (await makeIndexer([tsAdapter], emptyRepositoryRootSource, store)).indexer
      const initialResult = await fullIndexer.execute(makeOptions())
      expect(initialResult.errors).toEqual([])

      // Touch a file in 'app' so it is re-extracted during the partial run
      writeFileSync(
        join(appDir, 'src/use.ts'),
        [
          "import { graphSymbol } from '@fixture/graph'",
          "import { nonExistent } from 'unknown-external-lib'",
          'export function callGraph(): number { return graphSymbol() + 1 }',
        ].join('\n'),
      )

      // Second run is partial: indexes ONLY 'app', but configuredWorkspaces contains both 'graph' and 'app'
      const opts = makeOptions()
      const partialOptions: IndexOptions = {
        ...opts,
        workspaces: opts.workspaces.filter((w) => w.name === 'app'),
        configuredWorkspaces: opts.workspaces,
      }

      const partialIndexer = (await makeIndexer([tsAdapter], emptyRepositoryRootSource, store))
        .indexer
      const result = await partialIndexer.execute(partialOptions)
      expect(result.errors).toEqual([])
      expect(result.filesIndexed).toBe(1)

      const facts = await store.getAllReferenceFacts()
      const resolvedStep = facts.steps.find((s) => s.kind === 'import:package')
      expect(resolvedStep).toBeDefined()
    })

    it('Given an inaccessible configured workspace, when indexed, then it is skipped with a diagnostic without failing the run', async () => {
      writeFiles(appDir, {
        'src/use.ts': [
          "import { graphSymbol } from '@fixture/graph'",
          "import { missing } from '@fixture/uncloned-lib'",
          'export function callGraph(): number { return graphSymbol() }',
        ].join('\n'),
      })
      const opts = makeOptions()
      const inaccessibleWorkspace: ProjectWorkspace = {
        name: 'uncloned-lib',
        prefix: null,
        codeRoot: join(tempDir, 'nonexistent-directory'),
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      }

      const partialOptions: IndexOptions = {
        ...opts,
        configuredWorkspaces: [...opts.workspaces, inaccessibleWorkspace],
      }

      const { indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      const result = await indexer.execute(partialOptions)

      const skippedError = result.diagnostics.find((e) =>
        e.message.includes('skipped for package resolution'),
      )
      expect(skippedError).toBeDefined()
      expect(skippedError?.message).toContain('uncloned-lib')
      expect(skippedError?.message).toContain('is not accessible')
      expect(result.importDiagnostics.externalPackageImports).toBe(1)
      expect(result.importDiagnostics.total).toBe(0)
    })

    it('Scenario: Workspace accessibility is supplied through an application port', async () => {
      const opts = makeOptions()
      const fakeAccessibility: WorkspaceAccessibilitySource = {
        isAccessibleDirectory: vi.fn(async (dir: string) => dir === graphDir),
        resolveCanonicalPath: (p: string) => p,
      }

      const { indexer } = await makeIndexer(
        [new TypeScriptLanguageAdapter()],
        emptyRepositoryRootSource,
        undefined,
        fakeAccessibility,
      )
      const result = await indexer.execute(opts)

      expect(fakeAccessibility.isAccessibleDirectory).toHaveBeenCalledWith(graphDir)
      expect(fakeAccessibility.isAccessibleDirectory).toHaveBeenCalledWith(appDir)

      const skippedError = result.diagnostics.find((e) =>
        e.message.includes('Workspace "app" skipped for package resolution'),
      )
      expect(skippedError).toBeDefined()
      expect(skippedError?.filePath).toBe('app:<manifest>')
      expect(result.diagnostics.some((e) => e.message.includes('Workspace "graph" skipped'))).toBe(
        false,
      )
    })

    it('Scenario: Accessibility probe failure is non-fatal', async () => {
      const opts = makeOptions()
      const rejectingAccessibility: WorkspaceAccessibilitySource = {
        isAccessibleDirectory: async (dir: string) => {
          if (dir === appDir) {
            throw new Error('EACCES: permission denied')
          }
          return true
        },
        resolveCanonicalPath: (p: string) => p,
      }

      const { indexer } = await makeIndexer(
        [new TypeScriptLanguageAdapter()],
        emptyRepositoryRootSource,
        undefined,
        rejectingAccessibility,
      )
      const result = await indexer.execute(opts)

      const skippedError = result.diagnostics.find((e) =>
        e.message.includes('Workspace "app" skipped for package resolution'),
      )
      expect(skippedError).toBeDefined()
      expect(skippedError?.filePath).toBe('app:<manifest>')
      expect(skippedError?.message).toContain('is not accessible')

      // Other workspace continues indexing
      expect(result.filesIndexed).toBeGreaterThan(0)
    })
  })

  describe('Scenario: Failure isolation keeps relative barrel linking', () => {
    it('Given an adapter whose identity throws, when indexed, then relative barrel re-exports are still linked', async () => {
      const base = new TypeScriptLanguageAdapter()
      const faultyAdapter = mockAdapter({
        packageResolution: {
          ecosystem: 'npm',
          identity: () => {
            throw new Error('identity-exploded')
          },
          prepare: (...args) => base.packageResolution.prepare(...args),
          matchSpecifier: (...args) => base.packageResolution.matchSpecifier(...args),
          entrySurface: (...args) => base.packageResolution.entrySurface(...args),
        },
      })

      const { store, indexer } = await makeIndexer([faultyAdapter])
      const result = await indexer.execute(makeOptions())

      // Error was recorded
      expect(result.diagnostics.some((e) => e.message.includes('identity-exploded'))).toBe(true)
      // Faulty adapter listed in adaptersWithoutPackageResolution
      expect(result.importDiagnostics.adaptersWithoutPackageResolution).toContain('typescript')

      // Relative barrel re-export linking still succeeded!
      const facts = await store.getAllReferenceFacts()
      const barrelStep = facts.steps.find((s) => s.kind.startsWith('re-export:'))
      expect(barrelStep).toBeDefined()
    })

    it('Given an adapter whose prepare throws, when indexed, then relative barrel re-exports are still linked', async () => {
      const base = new TypeScriptLanguageAdapter()
      const faultyAdapter = mockAdapter({
        packageResolution: {
          ecosystem: 'npm',
          identity: (...args) => base.packageResolution.identity(...args),
          prepare: () => {
            throw new Error('prepare-exploded')
          },
          matchSpecifier: (...args) => base.packageResolution.matchSpecifier(...args),
          entrySurface: (...args) => base.packageResolution.entrySurface(...args),
        },
      })

      const { store, indexer } = await makeIndexer([faultyAdapter])
      const result = await indexer.execute(makeOptions())

      expect(result.diagnostics.some((e) => e.message.includes('prepare-exploded'))).toBe(true)
      expect(result.importDiagnostics.adaptersWithoutPackageResolution).toContain('typescript')

      // Barrel step still exists
      const facts = await store.getAllReferenceFacts()
      const barrelStep = facts.steps.find((s) => s.kind.startsWith('re-export:'))
      expect(barrelStep).toBeDefined()
    })

    it('Scenario: Adapter disabled on a later workspace drops earlier sole identities', async () => {
      const base = new TypeScriptLanguageAdapter()
      const faultyAdapter = mockAdapter({
        packageResolution: {
          ecosystem: 'npm',
          identity: (codeRoot, ...args) => {
            // Workspace 'graph' is processed first and returns '@fixture/graph'
            if (codeRoot.includes('graph')) {
              return base.packageResolution.identity(codeRoot, ...args)
            }
            // Workspace 'app' throws
            throw new Error('identity-exploded-on-app')
          },
          prepare: (...args) => base.packageResolution.prepare(...args),
          matchSpecifier: (...args) => base.packageResolution.matchSpecifier(...args),
          entrySurface: (...args) => base.packageResolution.entrySurface(...args),
        },
      })

      const { store, indexer } = await makeIndexer([faultyAdapter])
      const result = await indexer.execute(makeOptions())

      expect(result.diagnostics.some((e) => e.message.includes('identity-exploded-on-app'))).toBe(
        true,
      )
      expect(result.importDiagnostics.adaptersWithoutPackageResolution).toContain('typescript')

      // Because the sole adapter claiming '@fixture/graph' was disabled, its package identity was dropped,
      // so no resolved import:package step is emitted.
      const facts = await store.getAllReferenceFacts()
      const resolvedStep = facts.steps.find((s) => s.kind === 'import:package')
      expect(resolvedStep).toBeUndefined()
    })
  })

  describe('Scenario: Adapter serving several languages is listed once', () => {
    it('Given an adapter serving typescript, tsx, javascript, and jsx without packageResolution, then it is listed once by first language', async () => {
      const multiLangAdapter = mockAdapter({
        languages: () => ['typescript', 'tsx', 'javascript', 'jsx'],
        extensions: () => ({
          '.ts': 'typescript',
          '.tsx': 'tsx',
          '.js': 'javascript',
          '.jsx': 'jsx',
        }),
        packageResolution: undefined,
      })

      const { indexer } = await makeIndexer([multiLangAdapter])
      const result = await indexer.execute(makeOptions())

      const disabled = result.importDiagnostics.adaptersWithoutPackageResolution
      expect(disabled).toEqual(['typescript'])
    })
  })

  describe('Scenario: Package-unknown is counted, never a failure', () => {
    it('Given an import of an unknown external package, when indexed, then externalPackageImports is incremented and not counted as failure', async () => {
      const { indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      const result = await indexer.execute(makeOptions())

      expect(result.importDiagnostics.externalPackageImports).toBe(1)
      expect(result.importDiagnostics.total).toBe(0)
      expect(result.importDiagnostics.byReason['package-unknown']).toBeUndefined()
    })
  })

  describe('Scenario: Linking performs no I/O', () => {
    it('Given re-export linking runs, then no filesystem read is performed', async () => {
      const base = new TypeScriptLanguageAdapter()
      let linkRan = false
      const wrappedAdapter = mockAdapter({
        reExportLinking: {
          link: (context) => {
            linkRan = true
            const readSpy = vi.spyOn(fs, 'readFileSync')
            try {
              const res = base.reExportLinking.link(context)
              expect(readSpy).not.toHaveBeenCalled()
              return res
            } finally {
              readSpy.mockRestore()
            }
          },
        },
      })

      const { indexer } = await makeIndexer([wrappedAdapter])
      await indexer.execute(makeOptions())
      expect(linkRan).toBe(true)
    })
  })

  describe('Scenario: Bindings without a target are ignored by the ambiguity check', () => {
    it('Given a public binding without targetId, when checked, it is ignored and does not cause ambiguous diagnosis', async () => {
      writeFiles(graphDir, {
        'src/public.ts': 'export function graphSymbol(): number { return 1 }\n',
      })
      const base = new TypeScriptLanguageAdapter()
      const adapter = mockAdapter({
        reExportLinking: {
          link: (context) => {
            const result = base.reExportLinking.link(context)
            // Add a public binding without targetId to the entry surface
            const extraBinding = {
              id: 'graph:src/public.ts\0export\0value\0graphSymbol\0extra',
              surfaceId: 'graph:src/public.ts',
              surface: 'graph:src/public.ts',
              exportedName: 'graphSymbol',
              space: 'value' as const,
              targetId: undefined,
            }
            return {
              ...result,
              publicBindings: [...result.publicBindings, extraBinding],
            }
          },
        },
      })

      const { store, indexer } = await makeIndexer([adapter])
      const result = await indexer.execute(makeOptions())

      expect(result.errors).toEqual([])
      // Import of graphSymbol still resolves because extra binding without targetId was ignored!
      const facts = await store.getAllReferenceFacts()
      const resolvedStep = facts.steps.find((s) => s.kind === 'import:package')
      expect(resolvedStep).toBeDefined()
    })
  })

  describe('Ecosystem isolation, manifest grouping, ambiguous-package, and graph.package overrides', () => {
    it('Given npm and pypi workspaces claiming the same name utils, when indexed, then no collision occurs and npm import resolves', async () => {
      const jsDir = join(tempDir, 'js-utils')
      const pyDir = join(tempDir, 'py-utils')
      const consumerDir = join(tempDir, 'consumer')
      writeFiles(jsDir, {
        'package.json': JSON.stringify({ name: 'utils', main: './src/index.ts' }),
        'src/index.ts': 'export function helper(): number { return 42 }\n',
      })
      writeFiles(pyDir, {
        'pyproject.toml': '[project]\nname = "utils"\n',
        'utils/__init__.py': 'def py_helper():\n    return 1\n',
      })
      writeFiles(consumerDir, {
        'package.json': JSON.stringify({ name: 'consumer' }),
        'src/app.ts': "import { helper } from 'utils'\nexport const value = helper()\n",
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const { store, indexer } = await makeIndexer([
        new TypeScriptLanguageAdapter(),
        new PythonLanguageAdapter(),
      ])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('js-utils', jsDir), ws('py-utils', pyDir), ws('consumer', consumerDir)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      expect(result.importDiagnostics.total).toBe(0)
      const facts = await store.getAllReferenceFacts()
      const helperBinding = facts.localBindings.find(
        (b) => b.filePath === 'consumer:src/app.ts' && b.localName === 'helper',
      )
      expect(helperBinding?.targetId).toBeDefined()
    })

    it('Given nested workspaces sharing one root package.json, when indexed, then no collision occurs and entry resolves to owning child workspace', async () => {
      const monoRoot = join(tempDir, 'mono')
      const childDir = join(monoRoot, 'app')
      const consumerDir = join(tempDir, 'consumer')
      writeFiles(monoRoot, {
        'package.json': JSON.stringify({
          name: '@acme/mono',
          exports: { '.': './app/src/index.ts' },
        }),
        'app/src/index.ts': 'export function greet(): string { return "hi" }\n',
      })
      writeFiles(consumerDir, {
        'package.json': JSON.stringify({ name: 'consumer' }),
        'src/main.ts': "import { greet } from '@acme/mono'\nexport const x = greet()\n",
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const repoRoots: RepositoryRootSource = { resolve: async () => tempDir }
      const { store, indexer } = await makeIndexer([new TypeScriptLanguageAdapter()], repoRoots)
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [
          ws('mono-root', monoRoot),
          ws('mono-app', childDir),
          ws('consumer', consumerDir),
        ],
        graphConfig: {
          includePaths: [],
          workspaces: new Map([['mono-root', { excludePaths: ['mono/app/**'] }]]),
        },
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const facts = await store.getAllReferenceFacts()
      const binding = facts.localBindings.find(
        (b) => b.filePath === 'consumer:src/main.ts' && b.localName === 'greet',
      )
      expect(binding?.targetId).toBeDefined()
    })

    it('Given two distinct npm manifests claiming shared and an unrelated importer, when indexed, then ambiguous-package is reported in importDiagnostics', async () => {
      const wsADir = join(tempDir, 'ws-a')
      const wsBDir = join(tempDir, 'ws-b')
      const wsCDir = join(tempDir, 'ws-c')
      writeFiles(wsADir, {
        'package.json': JSON.stringify({ name: 'shared', main: './src/index.ts' }),
        'src/index.ts': 'export const a = 1\n',
      })
      writeFiles(wsBDir, {
        'package.json': JSON.stringify({ name: 'shared', main: './src/index.ts' }),
        'src/index.ts': 'export const a = 2\n',
      })
      writeFiles(wsCDir, {
        'package.json': JSON.stringify({ name: 'consumer' }),
        'src/use.ts': "import { a } from 'shared'\nexport const b = a\n",
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const { indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('ws-a', wsADir), ws('ws-b', wsBDir), ws('ws-c', wsCDir)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(result.diagnostics.some((d) => d.message.includes('Package identity collision'))).toBe(
        true,
      )
      expect(result.importDiagnostics.byReason['ambiguous-package']).toBe(1)
      expect(result.importDiagnostics.externalPackageImports).toBe(0)
    })

    it('Given graph.package false and { ecosystem, name } overrides, when indexed, then opt-out eliminates collision and override claims new identity', async () => {
      const staticDir = join(tempDir, 'static')
      const libDir = join(tempDir, 'lib')
      const appDir2 = join(tempDir, 'app2')
      writeFiles(staticDir, {
        'package.json': JSON.stringify({ name: 'shared', main: './src/index.ts' }),
        'src/use.ts': "import { fn } from 'shared'\nexport const x = fn()\n",
      })
      writeFiles(libDir, {
        'package.json': JSON.stringify({ name: 'legacy-lib', main: './src/index.ts' }),
        'src/index.ts': 'export function fn(): number { return 1 }\n',
      })
      writeFiles(appDir2, {
        'package.json': JSON.stringify({ name: 'app2' }),
        'src/main.ts': "import { fn } from 'shared'\nexport const y = fn()\n",
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const workspaces = [ws('static', staticDir), ws('lib', libDir), ws('app2', appDir2)]
      const graphConfig = {
        includePaths: [],
        workspaces: new Map([
          ['static', { package: false as const }],
          ['lib', { package: { ecosystem: 'npm', name: 'shared' } }],
        ]),
      }
      const { store, indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces,
        graphConfig,
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const facts = await store.getAllReferenceFacts()
      expect(
        facts.localBindings.find((b) => b.filePath === 'static:src/use.ts' && b.localName === 'fn')
          ?.targetId,
      ).toBeDefined()
      expect(
        facts.localBindings.find((b) => b.filePath === 'app2:src/main.ts' && b.localName === 'fn')
          ?.targetId,
      ).toBeDefined()

      // Fingerprint changes when graph.package changes
      const fp1 = computeGraphFingerprint({
        codeGraphVersion: '0.3.0',
        projectRoot: tempDir,
        workspaces,
        graphConfig: { includePaths: [], workspaces: new Map() },
        adapters: [],
        repoRoot: tempDir,
      })
      const fp2 = computeGraphFingerprint({
        codeGraphVersion: '0.3.0',
        projectRoot: tempDir,
        workspaces,
        graphConfig,
        adapters: [],
        repoRoot: tempDir,
      })
      expect(fp1).not.toBe(fp2)
    })

    it('Given a partial run with graph.package overrides/opt-outs on unselected workspaces, when indexed, then unselected overrides are honored', async () => {
      const staticDir = join(tempDir, 'partial-static')
      const libDir = join(tempDir, 'partial-lib')
      const consumerDir = join(tempDir, 'partial-consumer')
      writeFiles(staticDir, {
        'package.json': JSON.stringify({ name: 'shared', main: './src/index.ts' }),
        'src/index.ts': 'export const fn = () => 0\n',
      })
      writeFiles(libDir, {
        'package.json': JSON.stringify({ name: 'legacy-lib', main: './src/index.ts' }),
        'src/index.ts': 'export function fn(): number { return 1 }\n',
      })
      writeFiles(consumerDir, {
        'package.json': JSON.stringify({ name: 'consumer' }),
        'src/main.ts': "import { fn } from 'shared'\nexport const y = fn()\n",
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const allWorkspaces = [
        ws('static', staticDir),
        ws('lib', libDir),
        ws('consumer', consumerDir),
      ]
      const graphConfig = {
        includePaths: [],
        workspaces: new Map([
          ['static', { package: false as const }],
          ['lib', { package: { ecosystem: 'npm', name: 'shared' } }],
        ]),
      }
      const { store, indexer } = await makeIndexer([new TypeScriptLanguageAdapter()])
      // Full run first to hydrate lib symbols in the store
      await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: allWorkspaces,
        graphConfig,
      })
      // Partial run selecting only consumer while passing all configuredWorkspaces
      const partialResult = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('consumer', consumerDir)],
        configuredWorkspaces: allWorkspaces,
        graphConfig,
        force: true,
      })

      expect(partialResult.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      expect(partialResult.importDiagnostics.byReason['ambiguous-package']).toBeUndefined()
      const facts = await store.getAllReferenceFacts()
      expect(
        facts.localBindings.find(
          (b) => b.filePath === 'consumer:src/main.ts' && b.localName === 'fn',
        )?.targetId,
      ).toBeDefined()
    })

    it('Given npm and pypi workspaces sharing name utils, when TS barrel re-exports and Python imports/re-exports, then each stays ecosystem-isolated', async () => {
      const npmUtilsDir = join(tempDir, 'eco-npm-utils')
      const tsBarrelDir = join(tempDir, 'eco-ts-barrel')
      const pyUtilsDir = join(tempDir, 'eco-py-utils')
      const pyConsumerDir = join(tempDir, 'eco-py-consumer')
      writeFiles(npmUtilsDir, {
        'package.json': JSON.stringify({ name: 'utils', main: './src/index.ts' }),
        'src/index.ts': 'export function helper(): number { return 1 }\n',
      })
      writeFiles(tsBarrelDir, {
        'package.json': JSON.stringify({ name: 'barrel', main: './src/index.ts' }),
        'src/index.ts': "export { helper } from 'utils'\n",
      })
      writeFiles(pyUtilsDir, {
        'pyproject.toml': '[project]\nname = "utils"\n',
        'utils/__init__.py': 'from utils.helpers import run\n',
        'utils/helpers.py': 'def run():\n    return 1\n',
      })
      writeFiles(pyConsumerDir, {
        'pyproject.toml': '[project]\nname = "py-consumer"\n',
        'app.py': 'from utils.helpers import run\nfrom utils import run as run_reexported\n',
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const { store, indexer } = await makeIndexer([
        new TypeScriptLanguageAdapter(),
        new PythonLanguageAdapter(),
      ])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [
          ws('npm-utils', npmUtilsDir),
          ws('ts-barrel', tsBarrelDir),
          ws('py-utils', pyUtilsDir),
          ws('py-consumer', pyConsumerDir),
        ],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const facts = await store.getAllReferenceFacts()
      // TS barrel published `helper` from npm `utils`
      expect(
        facts.publicBindings.find(
          (b) => b.surface === 'ts-barrel:src/index.ts' && b.exportedName === 'helper',
        )?.targetId,
      ).toBeDefined()
      // Python intra-package re-export published `run` on `py-utils:utils`
      expect(
        facts.publicBindings.find((b) => b.surface === 'py-utils:utils' && b.exportedName === 'run')
          ?.targetId,
      ).toBeDefined()
      // Python consumer resolved both direct and re-exported imports against pypi `utils`
      expect(
        facts.localBindings.find(
          (b) => b.filePath === 'py-consumer:app.py' && b.localName === 'run',
        )?.targetId,
      ).toBeDefined()
      expect(
        facts.localBindings.find(
          (b) => b.filePath === 'py-consumer:app.py' && b.localName === 'run_reexported',
        )?.targetId,
      ).toBeDefined()
    })

    it('Given two distinct pyproject.toml declaring acme-auth and acme_auth, when unrelated workspace imports acme_auth, then PEP 503 collision reports ambiguous-package', async () => {
      const aDir = join(tempDir, 'pep-a')
      const bDir = join(tempDir, 'pep-b')
      const cDir = join(tempDir, 'pep-c')
      writeFiles(aDir, {
        'pyproject.toml': '[project]\nname = "acme-auth"\n',
        'acme_auth/__init__.py': 'def login():\n    return True\n',
      })
      writeFiles(bDir, {
        'pyproject.toml': '[project]\nname = "acme_auth"\n',
        'acme_auth/__init__.py': 'def login():\n    return False\n',
      })
      writeFiles(cDir, {
        'pyproject.toml': '[project]\nname = "consumer"\n',
        'main.py': 'from acme_auth import login\n',
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const { indexer } = await makeIndexer([new PythonLanguageAdapter()])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('pep-a', aDir), ws('pep-b', bDir), ws('pep-c', cDir)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(result.diagnostics.some((d) => d.message.includes('ecosystem "pypi"'))).toBe(true)
      expect(result.importDiagnostics.byReason['ambiguous-package']).toBe(1)
      expect(result.importDiagnostics.externalPackageImports).toBe(0)
    })

    it('Given nested Go workspaces sharing root go.mod, Go collision, and Go graph.package override without go.mod, when indexed, then nested and override resolve and collision reports ambiguous-package', async () => {
      const monoDir = join(tempDir, 'go-mono')
      const authDir = join(monoDir, 'auth')
      const appDir2 = join(tempDir, 'go-app')
      const overrideDir = join(tempDir, 'go-override')
      writeFiles(monoDir, {
        'go.mod': 'module example.com/mono\n\ngo 1.21\n',
      })
      writeFiles(authDir, {
        'auth.go': 'package auth\n\nfunc Check() bool { return true }\n',
      })
      writeFiles(overrideDir, {
        'util.go': 'package util\n\nfunc Ping() bool { return true }\n',
      })
      writeFiles(appDir2, {
        'go.mod': 'module example.com/app\n\ngo 1.21\n',
        'main.go':
          'package main\n\nimport (\n  "example.com/mono/auth"\n  "example.com/custom"\n)\n\nfunc main() { _ = auth.Check(); _ = custom.Ping() }\n',
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const repoRoots: RepositoryRootSource = { resolve: async () => tempDir }
      const { store, indexer } = await makeIndexer([new GoLanguageAdapter()], repoRoots)
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [
          ws('go-root', monoDir),
          ws('pkg-auth', authDir),
          ws('go-override', overrideDir),
          ws('go-app', appDir2),
        ],
        graphConfig: {
          includePaths: [],
          workspaces: new Map([
            ['go-root', { excludePaths: ['go-mono/auth/**'] }],
            ['go-override', { package: { ecosystem: 'go', name: 'example.com/custom' } }],
          ]),
        },
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const imports = await store.getImportees('go-app:main.go')
      expect(imports.some((r) => r.target === 'pkg-auth:auth.go')).toBe(true)
      expect(imports.some((r) => r.target === 'go-override:util.go')).toBe(true)

      // Collision case
      const c1 = join(tempDir, 'go-col-1')
      const c2 = join(tempDir, 'go-col-2')
      const c3 = join(tempDir, 'go-col-3')
      writeFiles(c1, {
        'go.mod': 'module example.com/dup\n',
        'a.go': 'package dup\nfunc A() {}\n',
      })
      writeFiles(c2, {
        'go.mod': 'module example.com/dup\n',
        'b.go': 'package dup\nfunc B() {}\n',
      })
      writeFiles(c3, {
        'go.mod': 'module example.com/c3\n',
        'main.go': 'package main\nimport "example.com/dup"\nfunc main() { dup.A() }\n',
      })
      const colRun = await makeIndexer([new GoLanguageAdapter()])
      const colResult = await colRun.indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('c1', c1), ws('c2', c2), ws('c3', c3)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })
      expect(colResult.importDiagnostics.byReason['ambiguous-package']).toBe(1)
      expect(colResult.importDiagnostics.externalPackageImports).toBe(0)
    })

    it('Given nested PHP workspaces sharing root composer.json, PHP override, and PHP collision, when indexed, then nested and override resolve and collision reports ambiguous-package', async () => {
      const monoDir = join(tempDir, 'php-mono')
      const appDir2 = join(monoDir, 'app')
      const appWebDir = join(appDir2, 'webroot')
      const overrideDir = join(tempDir, 'php-override')
      const consumerDir = join(tempDir, 'php-consumer')
      writeFiles(monoDir, {
        'composer.json': JSON.stringify({
          name: 'acme/mono',
          autoload: { 'psr-4': { 'App\\': 'app/src/' } },
        }),
      })
      writeFiles(appDir2, {
        // No class declaration so resolveImports bypasses exact qualifiedNames and exercises entrySurface
        'src/Service/Mailer.php': '<?php\n// PSR-4 target owned by php-app\n',
      })
      writeFiles(appWebDir, {
        'index.php': '<?php\n// webroot entry\n',
      })
      writeFiles(overrideDir, {
        'composer.json': JSON.stringify({
          name: 'acme/legacy-name',
          autoload: { 'psr-4': { 'Override\\': 'src/' } },
        }),
        'src/Helper.php': '<?php\n// PSR-4 target owned by php-override\n',
      })
      writeFiles(consumerDir, {
        'composer.json': JSON.stringify({ name: 'acme/consumer' }),
        'index.php': '<?php\nuse App\\Service\\Mailer;\nuse Override\\Helper;\n',
      })
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const repoRoots: RepositoryRootSource = { resolve: async () => tempDir }
      const { store, indexer } = await makeIndexer([new PhpLanguageAdapter()], repoRoots)
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [
          ws('php-root', monoDir),
          ws('php-app', appDir2),
          ws('php-app-web', appWebDir),
          ws('php-override', overrideDir),
          ws('php-consumer', consumerDir),
        ],
        graphConfig: {
          includePaths: [],
          workspaces: new Map([
            ['php-root', { excludePaths: ['php-mono/app/**'] }],
            ['php-app', { excludePaths: ['php-mono/app/webroot/**'] }],
            ['php-override', { package: { ecosystem: 'composer', name: 'acme/override' } }],
          ]),
        },
      })
      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const imports = await store.getImportees('php-consumer:index.php')
      expect(imports.some((r) => r.target === 'php-app:src/Service/Mailer.php')).toBe(true)
      expect(imports.some((r) => r.target === 'php-override:src/Helper.php')).toBe(true)

      // Collision case with distinct composer.json manifests and missing class so packageEntryFiles runs
      const p1 = join(tempDir, 'php-col-1')
      const p2 = join(tempDir, 'php-col-2')
      const p3 = join(tempDir, 'php-col-3')
      writeFiles(p1, {
        'composer.json': JSON.stringify({
          name: 'acme/dup',
          autoload: { 'psr-4': { 'Dup\\': 'src/' } },
        }),
        'src/A.php': '<?php\nnamespace Dup;\nclass A {}\n',
      })
      writeFiles(p2, {
        'composer.json': JSON.stringify({
          name: 'acme/dup',
          autoload: { 'psr-4': { 'Dup\\': 'src/' } },
        }),
        'src/B.php': '<?php\nnamespace Dup;\nclass B {}\n',
      })
      writeFiles(p3, {
        'composer.json': JSON.stringify({ name: 'acme/p3' }),
        'use.php': '<?php\nuse Dup\\MissingClass;\n',
      })
      const colRun = await makeIndexer([new PhpLanguageAdapter()])
      const colResult = await colRun.indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('p1', p1), ws('p2', p2), ws('p3', p3)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })
      expect(colResult.importDiagnostics.byReason['ambiguous-package']).toBe(1)
      expect(colResult.importDiagnostics.externalPackageImports).toBe(0)
    })

    it('keeps other ecosystems discovered when graph.package overrides one ecosystem on a polyglot workspace', async () => {
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const polyDir = join(tempDir, 'poly-lib')
      const consumerDir = join(tempDir, 'poly-consumer')
      writeFiles(polyDir, {
        'package.json': JSON.stringify({ name: '@acme/orig-js', main: './src/index.ts' }),
        'src/index.ts': 'export function jsHelper(): number { return 1 }\n',
        'pyproject.toml': '[project]\nname = "py-lib"\n',
        'py_lib/__init__.py': 'def py_helper():\n    return 2\n',
      })
      writeFiles(consumerDir, {
        'package.json': JSON.stringify({ name: '@acme/poly-consumer' }),
        'src/use.ts': "import { jsHelper } from '@acme/override-js'\nexport const n = jsHelper()\n",
        'use.py': 'from py_lib import py_helper\nval = py_helper()\n',
      })

      const { indexer, store } = await makeIndexer([
        new TypeScriptLanguageAdapter(),
        new PythonLanguageAdapter(),
      ])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('poly', polyDir), ws('consumer', consumerDir)],
        graphConfig: {
          includePaths: [],
          workspaces: new Map([
            ['poly', { package: { ecosystem: 'npm', name: '@acme/override-js' } }],
          ]),
        },
      })

      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
      const tsImports = await store.getImportees('consumer:src/use.ts')
      expect(tsImports.some((r) => r.target === 'poly:src/index.ts')).toBe(true)
      const pyImports = await store.getImportees('consumer:use.py')
      expect(pyImports.some((r) => r.target === 'poly:py_lib/__init__.py')).toBe(true)
    })

    it('forwards non-fatal identity report diagnostics without disabling the adapter', async () => {
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const wsDir = join(tempDir, 'report-ws')
      writeFiles(wsDir, { 'src/a.rep': 'hello' })

      const reportingAdapter: LanguageAdapter = {
        languages: () => ['rep'],
        extensions: () => ({ '.rep': 'rep' }),
        resolutionManifests: () => ['rep.json'],
        analyzeFile: () => ({
          language: 'rep',
          symbols: [],
          imports: [],
          bindingFacts: [],
          callFacts: [],
        }),
        resolveImports: () => ({
          importMap: new Map(),
          fileImports: [],
          steps: [],
          diagnostics: [],
        }),
        buildRelations: () => [],
        packageResolution: {
          ecosystem: 'rep-eco',
          identity: (codeRoot, _repoRoot, report) => {
            report?.(`Package manifest skipped (no identity): ${join(codeRoot, 'rep.json')}`)
            return {
              name: 'rep-pkg',
              packageRoot: codeRoot,
              manifestPath: join(codeRoot, 'rep.json'),
            }
          },
          prepare: () => undefined,
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
      }

      const { indexer } = await makeIndexer([reportingAdapter])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('rep-ws', wsDir)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(
        result.diagnostics.some((d) =>
          d.message.includes('Package manifest skipped (no identity)'),
        ),
      ).toBe(true)
      expect(result.importDiagnostics.adaptersWithoutPackageResolution).not.toContain('rep')
    })

    it('disambiguates a real collision end-to-end by nearest ancestor codeRoot', async () => {
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const rootA = join(tempDir, 'prox-a')
      const childA = join(rootA, 'child')
      const rootB = join(tempDir, 'prox-b')
      writeFiles(rootA, {
        'package.json': JSON.stringify({ name: '@acme/shared', main: './src/index.ts' }),
        'src/index.ts': 'export function greet(): string { return "a" }\n',
      })
      writeFiles(childA, {
        'package.json': JSON.stringify({ name: '@acme/child-a' }),
        'src/use.ts': "import { greet } from '@acme/shared'\nexport const g = greet()\n",
      })
      writeFiles(rootB, {
        'package.json': JSON.stringify({ name: '@acme/shared', main: './src/index.ts' }),
        'src/index.ts': 'export function greet(): string { return "b" }\n',
      })

      const { indexer, store } = await makeIndexer([new TypeScriptLanguageAdapter()])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('prox-a', rootA), ws('prox-a-child', childA), ws('prox-b', rootB)],
        graphConfig: {
          includePaths: [],
          workspaces: new Map([['prox-a', { excludePaths: ['prox-a/child/**'] }]]),
        },
      })

      expect(result.diagnostics.some((d) => d.message.includes('collision'))).toBe(true)
      expect(result.importDiagnostics.byReason['ambiguous-package']).toBeUndefined()
      const imports = await store.getImportees('prox-a-child:src/use.ts')
      expect(imports.some((r) => r.target === 'prox-a:src/index.ts')).toBe(true)
    })

    it('purges sole claims and avoids stale collision diagnostics when reExportLinking.link throws', async () => {
      const ws = (name: string, codeRoot: string): ProjectWorkspace => ({
        name,
        prefix: null,
        codeRoot,
        specRepo: makeMockSpecRepository(),
        ownership: 'owned',
        isExternal: false,
      })
      const wsA = join(tempDir, 'link-a')
      const wsB = join(tempDir, 'link-b')
      writeFiles(wsA, { 'a.la': 'x' })
      writeFiles(wsB, { 'b.lb': 'y' })

      const makeStub = (
        lang: string,
        ext: string,
        targetDir: string,
        throwOnLink: boolean,
      ): LanguageAdapter => ({
        languages: () => [lang],
        extensions: () => ({ [ext]: lang }),
        resolutionManifests: () => [`${lang}.json`],
        analyzeFile: () => ({
          language: lang,
          symbols: [],
          imports: [],
          bindingFacts: [],
          callFacts: [],
        }),
        resolveImports: () => ({
          importMap: new Map(),
          fileImports: [],
          steps: [],
          diagnostics: [],
        }),
        buildRelations: () => [],
        packageResolution: {
          ecosystem: 'link-eco',
          identity: (codeRoot) =>
            codeRoot === targetDir
              ? {
                  name: 'shared-pkg',
                  packageRoot: codeRoot,
                  manifestPath: join(codeRoot, `${lang}.json`),
                }
              : undefined,
          prepare: () => undefined,
          matchSpecifier: () => undefined,
          entrySurface: () => [],
        },
        reExportLinking: {
          link: () => {
            if (throwOnLink) throw new Error('boom during link')
            return { publicBindings: [], steps: [] }
          },
        },
      })

      const { indexer } = await makeIndexer([
        makeStub('la', '.la', wsA, false),
        makeStub('lb', '.lb', wsB, true),
      ])
      const result = await indexer.execute({
        projectRoot: tempDir,
        vcsRoot: tempDir,
        workspaces: [ws('link-a', wsA), ws('link-b', wsB)],
        graphConfig: { includePaths: [], workspaces: new Map() },
      })

      expect(result.diagnostics.some((d) => d.message.includes('boom during link'))).toBe(true)
      expect(result.importDiagnostics.adaptersWithoutPackageResolution).toContain('lb')
      expect(result.diagnostics.filter((d) => d.message.includes('collision'))).toEqual([])
    })
  })
})
