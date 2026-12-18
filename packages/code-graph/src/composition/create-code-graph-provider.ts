import { type SpecdConfig, createVcsAdapter } from '@specd/core'
import { AdapterRegistry } from '../infrastructure/tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../infrastructure/tree-sitter/typescript-language-adapter.js'
import { PythonLanguageAdapter } from '../infrastructure/tree-sitter/python-language-adapter.js'
import { GoLanguageAdapter } from '../infrastructure/tree-sitter/go-language-adapter.js'
import { PhpLanguageAdapter } from '../infrastructure/tree-sitter/php-language-adapter.js'
import { IndexCodeGraph } from '../application/use-cases/index-code-graph.js'
import { CodeGraphProviderImpl, type CodeGraphProvider } from './code-graph-provider.js'
import {
  type CodeGraphCompositionOptions,
  type CodeGraphOptions,
  type GraphStoreFactory,
} from './graph-store-factory.js'
import { GraphStoreRegistryError } from '../domain/errors/graph-store-registry-error.js'
import { createSqliteGraphStoreFactory } from './create-sqlite-graph-store-factory.js'
import { createGetGraphHealth } from './use-cases/get-graph-health.js'
import { createExplainGraphPath } from './use-cases/explain-graph-path.js'
import { readInstalledCodeGraphVersion } from '../application/use-cases/_shared/installed-code-graph-version.js'
import { NodeResolutionManifestSource } from '../infrastructure/fs/node-resolution-manifest-source.js'
import { VcsRepositoryRootSource } from '../infrastructure/vcs/vcs-repository-root-source.js'
import { NodeWorkspaceAccessibilitySource } from '../infrastructure/fs/node-workspace-accessibility-source.js'
import { ChildProcessPass1ChunkAnalyzer } from '../infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.js'
import { type WorkspaceIndexTarget } from '../domain/value-objects/index-options.js'

const DEFAULT_GRAPH_STORE_ID = 'sqlite'

const SQLITE_GRAPH_STORE_FACTORY: GraphStoreFactory = createSqliteGraphStoreFactory()

const BUILTIN_GRAPH_STORE_FACTORIES: Readonly<Record<string, GraphStoreFactory>> = {
  sqlite: SQLITE_GRAPH_STORE_FACTORY,
}

/**
 * Factory function that wires up the code graph subsystem with default adapters.
 *
 * Accepts either a `SpecdConfig` (primary, workspace-aware) plus optional internal
 * composition overrides, or a `CodeGraphOptions` object (legacy, standalone).
 * When given `SpecdConfig`, derives the storage path from `config.configPath`.
 *
 * @param options - SpecdConfig or CodeGraphOptions.
 * @param factoryOptions - Optional composition overrides for the SpecdConfig overload.
 * @returns A fully configured {@link CodeGraphProvider} instance.
 * @throws {GraphStoreRegistryError} When the selected or additively-registered backend id is invalid.
 */
export function createCodeGraphProvider(
  options: SpecdConfig | CodeGraphOptions,
  factoryOptions?: CodeGraphCompositionOptions,
): CodeGraphProvider {
  const storagePath = isSpecdConfig(options) ? options.configPath : options.storagePath
  const projectRoot = isSpecdConfig(options) ? options.projectRoot : options.projectRoot
  const graphOptions = isSpecdConfig(options) ? factoryOptions : options
  const graphStoreRegistry = createGraphStoreRegistry(graphOptions?.graphStoreFactories)
  const graphStoreId = graphOptions?.graphStoreId ?? DEFAULT_GRAPH_STORE_ID
  const graphStoreFactory = graphStoreRegistry[graphStoreId]
  if (graphStoreFactory === undefined) {
    throw GraphStoreRegistryError.notFound(graphStoreId)
  }

  const store = graphStoreFactory.create({ storagePath })

  const registry = new AdapterRegistry()
  registry.register(new TypeScriptLanguageAdapter())
  registry.register(new PythonLanguageAdapter())
  registry.register(new GoLanguageAdapter())
  registry.register(new PhpLanguageAdapter())

  const customAdapterLanguages = new Set<string>()
  for (const adapter of graphOptions?.adapters ?? []) {
    registry.register(adapter)
    for (const language of adapter.languages()) {
      customAdapterLanguages.add(language)
    }
  }

  const manifestSource = new NodeResolutionManifestSource()
  const indexer = new IndexCodeGraph(
    store,
    registry,
    manifestSource,
    new VcsRepositoryRootSource(createVcsAdapter),
    new NodeWorkspaceAccessibilitySource(),
    new ChildProcessPass1ChunkAnalyzer({ excludedLanguages: customAdapterLanguages }),
  )

  const workspaceTargets = isSpecdConfig(options)
    ? options.workspaces.map(
        (workspace): WorkspaceIndexTarget => ({
          name: workspace.name,
          prefix: workspace.prefix ?? null,
          codeRoot: workspace.codeRoot,
          ownership: workspace.ownership,
          isExternal: workspace.isExternal,
          // Fingerprinting also derives deterministic exclusions from the spec root.
          specRepo: {
            specsPath: workspace.specsPath,
          } as WorkspaceIndexTarget['specRepo'],
        }),
      )
    : undefined

  const graphHealth = isSpecdConfig(options)
    ? {
        useCase: createGetGraphHealth(),
        input: {
          config: options,
          codeGraphVersion: readInstalledCodeGraphVersion(),
          adapters: registry.getAdapters(),
          manifestSource,
          workspaces: workspaceTargets ?? [],
        },
      }
    : undefined

  const explainPath = isSpecdConfig(options)
    ? {
        useCase: createExplainGraphPath(),
        input: {
          config: options,
          workspaces: workspaceTargets ?? [],
          adapters: registry.getAdapters(),
        },
      }
    : undefined

  return new CodeGraphProviderImpl(
    store,
    indexer,
    projectRoot,
    graphHealth,
    registry,
    graphOptions?.onWarning,
    explainPath,
  )
}

/**
 * Type guard to distinguish SpecdConfig from CodeGraphOptions.
 * @param options - The options object to check.
 * @returns True if the options object is a SpecdConfig.
 */
function isSpecdConfig(options: SpecdConfig | CodeGraphOptions): options is SpecdConfig {
  return 'configPath' in options && 'workspaces' in options
}

/**
 * Merges built-in and additive graph-store factories, rejecting collisions.
 *
 * @param extra - Optional additive registrations.
 * @returns The merged graph-store factory registry.
 * @throws {GraphStoreRegistryError} When an additive registration collides with an existing id.
 */
function createGraphStoreRegistry(
  extra?: Readonly<Record<string, GraphStoreFactory>>,
): Readonly<Record<string, GraphStoreFactory>> {
  const registry: Record<string, GraphStoreFactory> = { ...BUILTIN_GRAPH_STORE_FACTORIES }
  for (const [id, factory] of Object.entries(extra ?? {})) {
    if (registry[id] !== undefined) {
      throw GraphStoreRegistryError.alreadyRegistered(id)
    }
    registry[id] = factory
  }
  return registry
}
