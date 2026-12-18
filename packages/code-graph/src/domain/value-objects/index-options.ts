import { type ProjectWorkspace, type SpecMetadata } from '@specd/core'
export { type ProjectWorkspace } from '@specd/core'
import { type GetSpecMetadata } from '@specd/core'
import { type IndexEventReceiver } from './index-event.js'

/**
 * Progress callback invoked during indexing to report completion percentage and phase.
 * @param percent - Completion percentage (0-100).
 * @param phase - Current phase description.
 */
export type IndexProgressCallback = (percent: number, phase: string) => void

/**
 * Per-workspace package identity override or opt-out for code graph indexing.
 */
export type WorkspacePackageConfig =
  | false
  | {
      /** Ecosystem identifier (e.g. `'npm'`, `'pypi'`, `'composer'`, `'go'`). */
      readonly ecosystem: string
      /** Package name claimed by this workspace in `ecosystem`. */
      readonly name: string
    }

/**
 * Project-level graph configuration derived from specd.yaml.
 */
export interface ProjectGraphConfig {
  /**
   * Optional project-global graph include paths relative to project root.
   *
   * If provided, the indexer will discover non-workspace textual files
   * (e.g. `docs/**`, `package.json`) and assign them to the reserved
   * `root:` graph namespace.
   */
  readonly includePaths?: readonly string[]

  /**
   * Optional global exclusion patterns applied to file/document discovery.
   *
   * These patterns are relative to the project root and are merged with
   * synthetic spec-root exclusions during effective discovery resolution.
   * Workspace-local excludes are additive on top of this global set.
   */
  readonly excludePaths?: readonly string[]

  /**
   * Optional project-level test file patterns.
   */
  readonly testPaths?: readonly string[]

  /**
   * Optional project-level ignored file patterns.
   */
  readonly ignorePaths?: readonly string[]

  /**
   * Maximum file size in bytes eligible for indexing across the project.
   * Files exceeding this limit are skipped with coverage reason 'file-too-large'.
   * When set to 0, file size limits are disabled.
   * If omitted, the default (262144 bytes / 256 KiB) is applied during effective resolution.
   */
  readonly maxFileBytes?: number

  /**
   * Gitignore-syntax exemption patterns relative to the project root.
   * Files matching these patterns are analysed even if they exceed maxFileBytes.
   */
  readonly largeFilePaths?: readonly string[]

  /**
   * Per-workspace graph overrides.
   *
   * Keyed by workspace name.
   */
  readonly workspaces?: ReadonlyMap<
    string,
    {
      /**
       * Optional graph-visible include patterns (glob-syntax) relative to the project root.
       * When set, only matching paths are eligible for indexing from this workspace.
       */
      readonly allowedPaths?: readonly string[]

      /**
       * Gitignore-syntax exclusion patterns applied during file discovery.
       * These patterns are additive on top of the resolved global exclusion set.
       */
      readonly excludePaths?: readonly string[]

      /**
       * Optional workspace-level test file patterns.
       */
      readonly testPaths?: readonly string[]

      /**
       * Optional workspace-level ignored file patterns.
       */
      readonly ignorePaths?: readonly string[]

      /**
       * Whether `.gitignore` files are loaded and applied during file discovery.
       * Defaults to `true`. When `false`, only `excludePaths` governs exclusion.
       */
      readonly respectGitignore?: boolean

      /**
       * Maximum file size in bytes for files owned by this workspace.
       * Replaces the project-level maxFileBytes setting.
       * When set to 0, file size limits are disabled for this workspace.
       */
      readonly maxFileBytes?: number

      /**
       * Gitignore-syntax exemption patterns relative to the project root.
       * Added to the project-level largeFilePaths set.
       */
      readonly largeFilePaths?: readonly string[]

      /**
       * Optional package identity override or opt-out for this workspace.
       */
      readonly package?: WorkspacePackageConfig
    }
  >
}

/**
 * Options for configuring a code graph indexing operation.
 */
export interface IndexOptions {
  /**
   * The directory of the project configuration.
   * Anchors configuration, graph storage, and project-global discovery. Never a boundary for package resolution.
   */
  readonly projectRoot: string

  /**
   * The rich list of workspaces to index.
   * The indexer pulls spec data and implementation coverage directly from
   * each workspace's repository instance.
   */
  readonly workspaces: readonly ProjectWorkspace[]

  /**
   * Every configured workspace, including workspaces not selected for this run. Used to map
   * package identities and prepare manifests so a partial run resolves the same as a full run.
   * Defaults to `workspaces` when omitted.
   */
  readonly configuredWorkspaces?: readonly ProjectWorkspace[]

  /**
   * Project-global graph configuration.
   * Defines global include/exclude paths and per-workspace overrides.
   */
  readonly graphConfig: ProjectGraphConfig

  /**
   * Optional progress reporter callback.
   * Receives percentage (0-100) and phase/detail strings.
   */
  readonly onProgress?: IndexProgressCallback

  /**
   * Optional presentation-neutral indexing event receiver.
   * Receives structured indexing events (activity, skips, resource disposal failures).
   */
  readonly onEvent?: IndexEventReceiver

  /**
   * Maximum byte budget for sequential processing chunks (default 20MB).
   * Files are grouped into chunks to bound peak memory usage during extraction.
   */
  readonly chunkBytes?: number

  /**
   * The VCS ref associated with this indexing run.
   * Stored as `lastIndexedRef` metadata in the graph after success.
   */
  readonly vcsRef?: string

  /**
   * The resolved VCS root associated with this indexing run.
   * Passed through to file discovery and `.gitignore` handling.
   */
  readonly vcsRoot: string | null

  /**
   * Optional code-graph version string for fingerprinting.
   * Used to detect when a full re-index is required due to logic changes.
   */
  readonly codeGraphVersion?: string

  /**
   * Whether provider-owned indexing should clear healthy derived state and
   * reanalyse every selected input.
   */
  readonly force?: boolean

  /**
   * How to repair a stored graph derived with an incompatible fingerprint.
   *
   * `rebuild` (the default) clears and regenerates the derived graph in place. `fail` throws
   * `GraphDerivationMismatchError` before any write when the run would replace the whole graph,
   * so a caller that owns the provider can recreate storage physically and index again.
   */
  readonly derivationMismatch?: 'rebuild' | 'fail'

  /**
   * Materialized spec metadata source used for semantic fingerprinting during spec indexing.
   */
  readonly getSpecMetadata?: GetSpecMetadata

  /**
   * Optional override for maximum concurrent Pass 1 chunk worker processes (clamped to `>= 1`).
   * When omitted, defaults to a CPU- and RAM-aware value in `[1, 4]`.
   */
  readonly pass1Concurrency?: number | undefined
}

/**
 * Target workspace to be indexed.
 */
export type WorkspaceIndexTarget = ProjectWorkspace

/**
 * A specification discovered during indexing.
 */
export interface DiscoveredSpec {
  readonly specId: string
  readonly workspace: string
  readonly title: string
  readonly description: string
  readonly metadata: SpecMetadata
}
