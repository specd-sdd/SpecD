import { z } from 'zod'
import { type SchemaOperations } from '../domain/services/merge-schema-layers.js'
import { type InvalidationPolicy } from '../domain/value-objects/invalidation-policy.js'

/**
 * A project-level context entry from the `context` section of `specd.yaml`.
 *
 * Each entry is either an inline instruction or a file reference. The file
 * content is read and injected verbatim at context-compilation time.
 */
export type SpecdContextEntry =
  | { readonly file: string }
  | { readonly instruction: string }
  | { readonly id: string; readonly file: string }
  | { readonly id: string; readonly instruction: string }

/** Structured removal instructions for an inheriting config layer. */
export interface SpecdConfigRemoval {
  readonly root?: string[]
  readonly workspaces?: string[]
  readonly storage?: string[]
  readonly context?: Array<{
    readonly id?: string
    readonly file?: string
    readonly instruction?: string
  }>
  readonly plugins?: {
    readonly agents?: Array<{ readonly name: string }>
  }
}

/** Supported display modes for compiled context specs. */
export type SpecdContextMode = 'list' | 'summary' | 'full' | 'hybrid'
/** Supported project-level logging threshold values. */
export type SpecdLogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent'

/** Project-level logging configuration resolved from `specd.yaml`. */
export interface SpecdLoggingConfig {
  /** Minimum log level for project-level logging. */
  readonly level: SpecdLogLevel
}

/** Identity privacy configuration. */
export interface PrivacyConfig {
  /** Obfuscation mode. */
  readonly mode: 'hash' | 'mask' | 'anonymous'
  /** Optional salt for HMAC hashing. */
  readonly salt?: string | undefined
  /**
   * Actors to exclude from obfuscation (case-insensitive name or email).
   * Defaults to `['specd', 'system@getspecd.dev']` when absent. When specified, replaces built-in defaults entirely.
   */
  readonly excludeActors?: readonly string[] | undefined
  /** Whitelisted metadata keys to preserve under privacy modes. */
  readonly allowedMetadataKeys?: readonly string[] | undefined
}

/**
 * Per-workspace package identity escape hatch for code graph indexing.
 *
 * - `false` opts the workspace out of manifest-discovered package identity claims.
 * - `{ ecosystem, name }` overrides manifest discovery for the named ecosystem.
 */
export type SpecdWorkspaceGraphPackageConfig =
  | false
  | {
      /** Package ecosystem identifier (e.g. `'npm'`, `'pypi'`, `'composer'`, `'go'`). */
      readonly ecosystem: string
      /** Package name claimed by this workspace in `ecosystem`. */
      readonly name: string
    }

/** Per-workspace code graph configuration from `specd.yaml`. */
export interface SpecdWorkspaceGraphConfig {
  /**
   * Whether `.gitignore` files are loaded and applied during file discovery.
   * Defaults to `true`. When `false`, only `excludePaths` governs exclusion.
   */
  readonly respectGitignore?: boolean
  /**
   * Gitignore-syntax exclusion patterns applied during file discovery, relative to the
   * project root (not to `codeRoot`). Supports `!` negation. They form the workspace
   * layer, evaluated after the project-global exclusion set: a `!` negation only reverses
   * earlier workspace patterns and can never re-include a path the global set excluded.
   */
  readonly excludePaths?: readonly string[]
  /**
   * Optional graph-visible include surface inside the workspace `codeRoot`.
   *
   * Paths are glob patterns relative to the project root. They affect
   * graph indexing only and do not change workspace ownership semantics.
   */
  readonly allowedPaths?: readonly string[]
  /**
   * Gitignore-syntax test file patterns, relative to the project root.
   * Additive on top of project-level testPaths.
   */
  readonly testPaths?: readonly string[]
  /**
   * Gitignore-syntax ignored file patterns, relative to the project root.
   * Additive on top of project-level ignorePaths.
   */
  readonly ignorePaths?: readonly string[]
  /**
   * Maximum file size in bytes for source files and documents owned by this workspace.
   * Files exceeding this limit are skipped during graph indexing with coverage reason 'file-too-large'.
   *
   * Setting this to `0` disables the file size limit for this workspace.
   * When omitted, falls back to project-level `graph.maxFileBytes` (or built-in default applied by the code graph).
   */
  readonly maxFileBytes?: number
  /**
   * Gitignore-syntax exemption patterns evaluated relative to the project root.
   * Files matching these patterns are analysed even if their size exceeds `maxFileBytes`.
   * Added to the project-level `graph.largeFilePaths` list.
   */
  readonly largeFilePaths?: readonly string[]
  /**
   * Optional per-workspace escape hatch controlling package identity discovery during code graph indexing.
   * `false` opts out of manifest claims; `{ ecosystem, name }` overrides manifest discovery for that ecosystem.
   */
  readonly package?: SpecdWorkspaceGraphPackageConfig
}

/** Project-level code graph configuration from `specd.yaml`. */
export interface SpecdGraphConfig {
  /**
   * Optional project-global graph include paths rooted at `projectRoot`.
   *
   * Paths are gitignore-syntax patterns relative to the active config
   * directory and are indexed under the reserved `root:` namespace.
   */
  readonly includePaths?: readonly string[]
  /**
   * Optional global exclusion patterns applied to file/document discovery.
   *
   * When omitted, the code-graph layer applies its built-in defaults.
   * When specified, replaces the built-in defaults entirely.
   * Workspace-local graph excludes are additive on top of this set.
   */
  readonly excludePaths?: readonly string[]
  /**
   * Optional project-level test file patterns.
   * When omitted, built-in defaults are used.
   */
  readonly testPaths?: readonly string[]
  /**
   * Optional project-level ignored file patterns.
   * When omitted, defaults to empty list.
   */
  readonly ignorePaths?: readonly string[]
  /**
   * Maximum file size in bytes for source files and documents across the project.
   * Files exceeding this limit are skipped during graph indexing with coverage reason 'file-too-large'.
   *
   * Setting this to `0` disables the file size limit across the project.
   * When omitted, the code-graph layer applies its built-in default (262144 bytes / 256 KiB).
   * Can be overridden per workspace via `workspaces.<name>.graph.maxFileBytes`.
   */
  readonly maxFileBytes?: number
  /**
   * Gitignore-syntax exemption patterns evaluated relative to the project root.
   * Files matching these patterns are analysed even if their size exceeds `maxFileBytes`.
   * Workspace-level `largeFilePaths` patterns are also evaluated relative to the project root and are added to this list.
   */
  readonly largeFilePaths?: readonly string[]
}

/** Built-in default test file patterns for code graph indexing. */
export const DEFAULT_GRAPH_TEST_PATHS: readonly string[] = [
  '**/*.spec.*',
  '**/*.test.*',
  '**/test/**',
  '**/tests/**',
  '**/__tests__/**',
  '*_test.*',
]

/** Built-in default ignored file patterns for code graph indexing. */
export const DEFAULT_GRAPH_IGNORE_PATHS: readonly string[] = []

/**
 * Named adapter binding preserved from `specd.yaml`.
 *
 * `config` is adapter-owned opaque data. The built-in `fs` loader continues to
 * resolve absolute paths onto the legacy `*Path` fields for compatibility, but
 * the kernel uses these bindings to select the concrete factory implementation.
 */
export interface SpecdAdapterBinding {
  /** Registered adapter name, e.g. `"fs"`. */
  readonly adapter: string
  /** Adapter-owned configuration payload preserved from YAML. */
  readonly config: Record<string, unknown>
}

/** Per-workspace configuration resolved from `specd.yaml`. */
export interface SpecdWorkspaceConfig {
  /** The workspace name (e.g. `'default'`, `'billing'`). */
  readonly name: string
  /**
   * Optional logical path prefix for all specs in this workspace.
   *
   * When set, a spec at `architecture/` on disk becomes `<prefix>/architecture`
   * in the specd model. When omitted, specs use bare capability paths.
   */
  readonly prefix?: string
  /** Absolute path to the specs root for this workspace. */
  readonly specsPath: string
  /** Named adapter binding for the workspace specs repository. */
  readonly specsAdapter: SpecdAdapterBinding
  /**
   * Absolute path to the schemas directory for this workspace.
   *
   * `null` when not configured (non-`default` workspaces that omit `schemas`
   * have no local schemas — schema references targeting them produce
   * `SchemaNotFoundError`).
   */
  readonly schemasPath: string | null
  /** Named adapter binding for the workspace schema repository. */
  readonly schemasAdapter: SpecdAdapterBinding | null
  /** Absolute path to the implementation code root for this workspace. */
  readonly codeRoot: string
  /** Ownership relationship this project has with this workspace's specs. */
  readonly ownership: 'owned' | 'shared' | 'readOnly'
  /**
   * `true` when `specsPath` is outside the git repository root.
   *
   * Inferred by `FsConfigLoader` — not declared in `specd.yaml`.
   */
  readonly isExternal: boolean
  /**
   * Workspace-level context spec include patterns.
   *
   * Applied only when this workspace is active in the current change.
   * Omitting the workspace qualifier resolves to this workspace.
   */
  readonly contextIncludeSpecs?: readonly string[]
  /**
   * Workspace-level context spec exclude patterns.
   *
   * Applied only when this workspace is active in the current change.
   */
  readonly contextExcludeSpecs?: readonly string[]
  /** Code graph configuration for this workspace. */
  readonly graph?: SpecdWorkspaceGraphConfig
}

/** Storage paths resolved from the `storage` section of `specd.yaml`. */
export interface SpecdStorageConfig {
  /** Absolute path to the `changes/` directory. */
  readonly changesPath: string
  /** Named adapter binding for the active changes repository. */
  readonly changesAdapter: SpecdAdapterBinding
  /** Absolute path to the `drafts/` directory. */
  readonly draftsPath: string
  /** Named adapter binding for the shelved drafts repository. */
  readonly draftsAdapter: SpecdAdapterBinding
  /** Absolute path to the `discarded/` directory. */
  readonly discardedPath: string
  /** Named adapter binding for the discarded changes repository. */
  readonly discardedAdapter: SpecdAdapterBinding
  /** Absolute path to the archive root directory. */
  readonly archivePath: string
  /** Named adapter binding for the archive repository. */
  readonly archiveAdapter: SpecdAdapterBinding
  /**
   * Optional pattern controlling the archive directory structure.
   *
   * Supports variables: `{{year}}`, `{{month}}`, `{{day}}`, `{{date}}`,
   * `{{change.name}}`, `{{change.archivedName}}` (format: `YYYYMMDD-HHmmss-<name>`).
   * Defaults to `{{change.archivedName}}`.
   */
  readonly archivePattern?: string
}

/**
 * Fully-resolved project configuration derived from `specd.yaml`.
 *
 * All paths are absolute. `isExternal` is inferred — not declared in the YAML.
 * Delivery mechanisms (`@specd/cli`, `@specd/mcp`) receive a `SpecdConfig`
 * from `ConfigLoader` and pass it to `createKernel()` or individual
 * use-case factory functions.
 */
export interface SpecdConfig {
  /**
   * Non-fatal diagnostics generated during configuration loading, for example
   * legacy configuration format warnings. Hosts consume and report these from
   * the resolved config object.
   */
  readonly warnings?: readonly string[]
  /** Absolute path to the directory containing the active `specd.yaml`. */
  readonly projectRoot: string
  /** Absolute path to the specd workspace folder. */
  readonly specdPath?: string
  /** Absolute path to the specd-owned config root. */
  readonly configPath: string
  /** Schema reference string as declared in `specd.yaml` (e.g. `'@specd/schema-std'`). */
  readonly schemaRef: string
  /** All configured workspaces. Must contain exactly one `name === 'default'` entry. */
  readonly workspaces: readonly SpecdWorkspaceConfig[]
  /** Resolved storage paths. */
  readonly storage: SpecdStorageConfig
  /** Approval gate settings (both default to `false`). */
  readonly approvals: { readonly spec: boolean; readonly signoff: boolean }
  /** Project-level code graph configuration. */
  readonly graph?: SpecdGraphConfig
  /** Project-level logging configuration. */
  readonly logging?: SpecdLoggingConfig
  /** Freeform context entries prepended to the compiled context. */
  readonly context?: readonly SpecdContextEntry[]
  /**
   * Project-level context spec include patterns. Always applied regardless of active workspace.
   * When omitted, no project-level include patterns are applied.
   */
  readonly contextIncludeSpecs?: readonly string[]
  /**
   * Project-level context spec exclude patterns. Always applied regardless of active workspace.
   */
  readonly contextExcludeSpecs?: readonly string[]
  /**
   * Controls how `CompileContext` renders specs in the compiled context.
   *
   * - `'list'` — render only spec IDs with source/mode metadata.
   * - `'summary'` (default) — render spec catalogue entries (title + description).
   * - `'full'` — render all collected specs with full content.
   * - `'hybrid'` — render direct change specs in full when included, all others as summary.
   *
   * Project-level only — not valid inside workspace entries.
   */
  readonly contextMode?: SpecdContextMode
  /** When `true`, specd may invoke an LLM for enriched output (default: `false`). */
  readonly llmOptimizedContext?: boolean | undefined
  /** Forced actor provider name. When set, bypasses auto-detection. */
  readonly actorProvider?: string | undefined
  /** Identity privacy configuration. */
  readonly privacy?: PrivacyConfig | undefined
  /** Schema plugin references from `specd.yaml`, in declaration order. */
  readonly schemaPlugins?: readonly string[] | undefined
  /** Inline schema override operations from `specd.yaml`. */
  readonly schemaOverrides?: SchemaOperations | undefined
  /** Default invalidation policy for new changes. Defaults to `'downstream'`. */
  readonly invalidationPolicy?: InvalidationPolicy | undefined
  /** Declared plugins grouped by type (currently `agents`). */
  readonly plugins?:
    | {
        readonly agents?: readonly {
          readonly name: string
          readonly config?: Readonly<Record<string, unknown>>
        }[]
      }
    | undefined
}

/** Minimal shape check for {@link isSpecdConfig} — validates the structural signature. */
const specdConfigShape = z.object({
  projectRoot: z.string(),
  specdPath: z.string().optional(),
  configPath: z.string(),
  schemaRef: z.string(),
  workspaces: z.array(z.object({ name: z.string() })),
  storage: z.object({ changesPath: z.string() }),

  approvals: z.object({ spec: z.boolean(), signoff: z.boolean() }),
  graph: z
    .object({
      includePaths: z.array(z.string()).optional(),
      excludePaths: z.array(z.string()).optional(),
      testPaths: z.array(z.string()).optional(),
      ignorePaths: z.array(z.string()).optional(),
    })
    .optional(),
  logging: z
    .object({ level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'silent']) })
    .optional(),
  actorProvider: z.string().optional(),
  privacy: z
    .object({
      mode: z.enum(['hash', 'mask', 'anonymous']),
      salt: z.string().optional(),
      excludeActors: z.array(z.string()).optional(),
      allowedMetadataKeys: z.array(z.string()).optional(),
    })
    .optional(),
})

/**
 * Type guard that returns `true` when `v` is a {@link SpecdConfig}.
 *
 * Used in factory function overloads to distinguish the two call signatures:
 * `createX(config: SpecdConfig)` vs `createX(context, options)`.
 *
 * @param v - The value to test
 * @returns `true` when `v` is a `SpecdConfig`
 */
export function isSpecdConfig(v: unknown): v is SpecdConfig {
  return specdConfigShape.safeParse(v).success
}
