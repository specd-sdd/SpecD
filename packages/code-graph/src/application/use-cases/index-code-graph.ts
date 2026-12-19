import {
  createReadStream,
  readFileSync,
  statSync,
  rmSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism, totalmem } from 'node:os'
import { createInterface } from 'node:readline'
import {
  compareCodeUnits,
  normalizeLogicalSymbol,
  normalizeLogicalDeclaration,
  normalizePublicBinding,
  normalizeLocalBinding,
} from '../../domain/services/reference-fact-order.js'
import { ScopedCoverageUnsupportedError } from '../../domain/errors/scoped-coverage-unsupported-error.js'
import { CoverageImplementationStateUnavailableError } from '../../domain/errors/coverage-implementation-state-unavailable-error.js'
import { GraphDerivationMismatchError } from '../../domain/errors/graph-derivation-mismatch-error.js'
import { replacesWholeGraph } from '../../domain/services/replaces-whole-graph.js'
import { join, parse, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import {
  type Spec,
  SpecPath,
  Logger,
  DEFAULT_GRAPH_TEST_PATHS,
  DEFAULT_GRAPH_IGNORE_PATHS,
} from '@specd/core'
import {
  type GraphStore,
  type ReferenceFactsWrite,
  type SymbolSummary,
} from '../../domain/ports/graph-store.js'
import { type FileCategory } from '../../domain/value-objects/file-node.js'
import {
  type FileAnalysis,
  type FileAnalysisDraft,
} from '../../domain/value-objects/file-analysis.js'
import { ResolveSymbolReference } from './resolve-symbol-reference.js'
import { SessionReferenceStore } from '../services/session-reference-store.js'
import { type FileNode, createFileNode } from '../../domain/value-objects/file-node.js'
import { explainFileCategory } from '../../domain/services/classify-file-category.js'
import { buildPathSubject } from '../../domain/services/project-path-rules.js'
import { type DocumentNode, createDocumentNode } from '../../domain/value-objects/document-node.js'
import { type SymbolNode } from '../../domain/value-objects/symbol-node.js'
import { SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { type SpecNode, createSpecNode } from '../../domain/value-objects/spec-node.js'
import { type Relation, createRelation } from '../../domain/value-objects/relation.js'
import { RelationType } from '../../domain/value-objects/relation-type.js'
import {
  type IndexOptions,
  type ProjectWorkspace,
} from '../../domain/value-objects/index-options.js'
import {
  IMPORT_DIAGNOSTIC_SAMPLE_LIMIT,
  SIZE_SKIP_LIST_LIMIT,
  WORKSPACE_OVERLAP_LIST_LIMIT,
  type WorkspaceOverlap,
  type ImportDiagnosticSummary,
  type IndexResult,
  type IndexError,
  type IndexRunCoverageSummary,
  type WorkspaceIndexBreakdown,
} from '../../domain/value-objects/index-result.js'
import {
  type IndexEvent,
  type SizeSkippedFile,
  type SizeExemptFile,
} from '../../domain/value-objects/index-event.js'
import { createFileSizeGate } from '../services/file-size-gate.js'
import { closeParserResourceEpoch } from '../services/close-parser-resource-epoch.js'
import { type AdapterRegistryPort } from '../../domain/ports/adapter-registry-port.js'
import { type ResolutionManifestSource } from '../ports/resolution-manifest-source.js'
import { type RepositoryRootSource } from '../ports/repository-root-source.js'
import { type WorkspaceAccessibilitySource } from '../ports/workspace-accessibility-source.js'
import {
  resolveDefaultPass1Concurrency,
  type Pass1ChunkAnalyzer,
  type Pass1ChunkFileInput,
  type Pass1DraftJsonlRecord,
} from '../ports/pass1-chunk-analyzer.js'
import {
  type LanguageAdapter,
  type ResolvedImports,
} from '../../domain/value-objects/language-adapter.js'
import {
  type ImportDiagnostic,
  type ImportUnresolvedReason,
  type PackageEcosystem,
  type PackageIdentityClaim,
  type PackageWorkspace,
} from '../../domain/value-objects/language-adapter-facets.js'
import {
  PackageImportResolver,
  type PackageManifestRecord,
} from '../services/package-import-resolver.js'
import { mapWithConcurrency } from '../../domain/services/map-with-concurrency.js'
import {
  type IndexCoverage,
  IndexCoverageStatus,
  type IndexSession,
} from '../../domain/value-objects/index-session.js'
import {
  buildScopedBindingEnvironment,
  resolveDependencyFacts,
  type LogicalReturnPrincipalInfo,
  type ReturnPrincipalResolutionContext,
  type SymbolLookup,
} from '../../domain/services/scoped-binding-environment.js'
import { BindingSourceKind } from '../../domain/value-objects/binding-fact.js'
import { RETURN_INFERENCE_REASONS } from '../../domain/value-objects/call-fact.js'
import {
  DeclarationOccurrenceForm,
  type ResolutionStep,
} from '../../domain/value-objects/symbol-reference.js'
import { discoverFiles } from './discover-files.js'
import {
  splitWorkspaceIdentity,
  toPortableGraphPath,
} from '../../domain/services/split-workspace-identity.js'
import { computeContentHash } from './compute-content-hash.js'
import { decodeTextualContent } from '../services/decode-textual-content.js'
import { InMemoryIndexSession } from './in-memory-index-session.js'
import {
  projectSpecCoverage,
  type PersistedImplementationLink,
} from '../services/project-spec-coverage.js'
import {
  computeWorkspaceFingerprint,
  computeRootFingerprint,
  parseFingerprintMap,
  serializeFingerprintMap,
  detectFingerprintMismatch,
  FULL_REBUILD_FINGERPRINT_REASON,
} from './_shared/compute-graph-fingerprint.js'
import { resolveEffectiveGraphConfig } from './_shared/resolve-effective-graph-config.js'
import { readInstalledCodeGraphVersion } from './_shared/installed-code-graph-version.js'
import {
  IndexedInputKind,
  IndexedResourceKind,
  type IndexedInputObservation,
} from '../../domain/value-objects/indexed-input-freshness.js'

const DEFAULT_CHUNK_BYTES = 1 * 1024 * 1024

/** Maximum number of files per Pass 1 chunk so recyclable parser workers stay bounded on large repos. */
const DEFAULT_CHUNK_MAX_FILES = 250

/** Mini-batch byte ceiling when reading raw file/document content from disk during bulk persistence. */
const CONTENT_PERSIST_BATCH_BYTES = 2 * 1024 * 1024

/** Maximum items per chunk when streaming reference facts, observations, specs, and final relations. */
const BULK_FACT_CHUNK_SIZE = 5000

/** Ceiling for concurrent spec-artifact file reads during indexing. */
const ARTIFACT_READ_CONCURRENCY = 16

/**
 * Mutable version of WorkspaceIndexBreakdown for tracking progress.
 */
interface MutableWorkspaceIndexBreakdown {
  name: string
  filesDiscovered: number
  filesIndexed: number
  documentsIndexed: number
  filesSkipped: number
  filesRemoved: number
  specsDiscovered: number
  specsIndexed: number
}

/** Canonical spec state prepared once for node, dependency, and coverage projection. */
interface PreparedSpecProjection {
  readonly specNode: SpecNode
  readonly dependsOn: readonly string[]
  readonly implementation: readonly PersistedImplementationLink[]
  readonly changed: boolean
}

/**
 * Returns the path after the workspace prefix.
 *
 * @param filePath - Canonical graph identity
 * @returns The relative path, or the original string when there is no workspace prefix
 */
function relativeIdentityPath(filePath: string): string {
  return splitWorkspaceIdentity(filePath)?.relativePath ?? filePath
}

/**
 * Returns the workspace prefix of a graph identity.
 *
 * @param filePath - Canonical graph identity
 * @returns The workspace name, or an empty string when the path is not a workspace identity
 */
function workspaceIdentityName(filePath: string): string {
  return splitWorkspaceIdentity(filePath)?.workspace ?? ''
}

/**
 * Removes duplicate relations while preserving distinct relation semantics.
 * @param relations - Relations to de-duplicate.
 * @returns Relations unique by source/type/target.
 */
function deduplicateRelations(relations: readonly Relation[]): Relation[] {
  const seen = new Set<string>()
  const unique: Relation[] = []
  for (const relation of relations) {
    const key = `${relation.source}:${relation.type}:${relation.target}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(relation)
  }
  return unique
}

/**
 * Summarizes the complete index-coverage snapshot in stable status and reason order.
 * @param coverage - Complete per-input coverage snapshot staged by the run.
 * @returns Stable totals, status counts, and reason codes.
 */
function summarizeCoverage(coverage: readonly IndexCoverage[]): IndexRunCoverageSummary {
  const byStatus: Record<IndexCoverageStatus, number> = {
    [IndexCoverageStatus.Indexed]: 0,
    [IndexCoverageStatus.Excluded]: 0,
    [IndexCoverageStatus.Unsupported]: 0,
    [IndexCoverageStatus.ParseFailed]: 0,
    [IndexCoverageStatus.Partial]: 0,
  }
  const reasons = new Set<string>()
  for (const item of coverage) {
    byStatus[item.status]++
    if (item.reason !== undefined) reasons.add(item.reason)
  }
  return { total: coverage.length, byStatus, reasons: [...reasons].sort() }
}

/**
 * Retains the complete reference-fact subgraph whose owning files are unchanged.
 * @param facts - Persisted semantic snapshot.
 * @param replacedPaths - Changed, dependent, or deleted file paths.
 * @param retainedPhysicalIds - Physical IDs of unchanged symbols.
 * @param retainedFilePaths - Canonical file identities that remain indexed.
 * @returns Snapshot safe to hydrate before re-extracting replaced paths.
 */
function retainReferenceFactsOutsidePaths(
  facts: ReferenceFactsWrite,
  replacedPaths: ReadonlySet<string>,
  retainedPhysicalIds: ReadonlySet<string>,
  retainedFilePaths: ReadonlySet<string>,
): ReferenceFactsWrite {
  const declarations = facts.declarations.filter(
    (item) => !replacedPaths.has(item.declaration.location.filePath),
  )
  const logicalIds = new Set(declarations.map((item) => item.logicalSymbolId))
  // Identity-only owners of retained members must survive even without a declaration.
  const logicalById = new Map(facts.logicalSymbols.map((symbol) => [symbol.id, symbol]))
  for (const logicalId of logicalIds) {
    const ownerId = logicalById.get(logicalId)?.ownerId
    if (ownerId !== undefined && logicalById.has(ownerId)) logicalIds.add(ownerId)
  }
  const logicalSymbols = facts.logicalSymbols.filter((symbol) => logicalIds.has(symbol.id))
  const publicBindings = facts.publicBindings.filter(
    (binding) =>
      !replacedPaths.has(binding.surface) &&
      (binding.targetId === undefined || logicalIds.has(binding.targetId)),
  )
  const localBindings = facts.localBindings.filter(
    (binding) =>
      !replacedPaths.has(binding.filePath) &&
      (binding.targetId === undefined || logicalIds.has(binding.targetId)),
  )
  const retainedIds = new Set([
    ...logicalIds,
    ...publicBindings.map((binding) => binding.id),
    ...localBindings.map((binding) => binding.id),
  ])
  const oldReferenceIds = new Set([
    ...facts.logicalSymbols.map((symbol) => symbol.id),
    ...facts.declarations.map((item) => item.declaration.symbolId),
    ...facts.publicBindings.map((binding) => binding.id),
    ...facts.localBindings.map((binding) => binding.id),
    ...replacedPaths,
  ])
  return {
    logicalSymbols,
    declarations,
    publicBindings,
    localBindings,
    steps: facts.steps.filter((step) => {
      const retained = (id: string): boolean =>
        retainedIds.has(id) || retainedPhysicalIds.has(id) || retainedFilePaths.has(id)
      return retained(step.fromId) && (retained(step.toId) || !oldReferenceIds.has(step.toId))
    }),
    coverage: facts.coverage.filter((coverage) => !replacedPaths.has(coverage.filePath)),
  }
}

/**
 * Groups method symbols by their inferred declaring type for override derivation.
 */
interface MethodOwnershipIndex {
  readonly methodsByOwnerId: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>
}

/**
 * Metadata-only file node record staged in Pass 1 without raw source `content`.
 */
interface StagedFileMetadata {
  readonly path: string
  readonly projectRelativePath: string
  readonly language: string
  readonly contentHash: string
  readonly workspace: string
  readonly category: FileCategory
  readonly description?: string | undefined
  readonly namespace?: string | undefined
  readonly namespaceSeparator?: string | undefined
}

/**
 * Metadata-only document node record staged in Pass 1 without raw text `content`.
 */
interface StagedDocumentMetadata {
  readonly path: string
  readonly projectRelativePath: string
  readonly contentHash: string
  readonly workspace: string
}

/**
 * Staged chunk containing content-free file/document metadata and full symbol nodes for one pass-1 slice.
 */
interface FilesAndSymbolsStageChunk {
  readonly files: StagedFileMetadata[]
  readonly documents: StagedDocumentMetadata[]
  readonly symbols: SymbolNode[]
}

/**
 * Per-file Pass 1 analysis entry staged to disk and read chunk-by-chunk during Pass 2.
 */
interface StagedFileAnalysisEntry {
  readonly filePath: string
  readonly analysis: FileAnalysis
}

/**
 * Staged chunk containing per-file analysis payloads for one pass-1 slice.
 */
interface AnalysisStageChunk {
  readonly entries: StagedFileAnalysisEntry[]
}

/**
 * Staged chunk containing relations for one pass-2 slice.
 */
interface RelationsStageChunk {
  readonly relations: Relation[]
}

/**
 * Returns the store-owned staging directory for one indexing run.
 * @param storagePath - Graph-store-owned config root.
 * @param runId - Run identifier.
 * @returns Absolute staging directory path.
 */
function makeStageDir(storagePath: string, runId: string): string {
  return join(storagePath, 'tmp', runId)
}

/**
 * Writes a JSON staging chunk to disk.
 * @param stageDir - Run-local staging directory.
 * @param filename - Chunk filename.
 * @param data - Serializable chunk payload.
 */
function writeStageChunk(stageDir: string, filename: string, data: unknown): void {
  if (!existsSync(stageDir)) {
    mkdirSync(stageDir, { recursive: true })
  }
  writeFileSync(join(stageDir, filename), JSON.stringify(data), 'utf-8')
}

/**
 * Reads a staged `files + symbols` chunk.
 * @param stageDir - Run-local staging directory.
 * @param filename - Chunk filename.
 * @returns Parsed stage payload.
 */
function readFilesAndSymbolsStageChunk(
  stageDir: string,
  filename: string,
): FilesAndSymbolsStageChunk {
  return JSON.parse(readFileSync(join(stageDir, filename), 'utf-8')) as FilesAndSymbolsStageChunk
}

/**
 * Reads a staged per-file analysis chunk.
 * @param stageDir - Run-local staging directory.
 * @param filename - Chunk filename.
 * @returns Parsed analysis stage payload.
 */
function readAnalysisStageChunk(stageDir: string, filename: string): AnalysisStageChunk {
  return JSON.parse(readFileSync(join(stageDir, filename), 'utf-8')) as AnalysisStageChunk
}

/**
 * Reads a staged relations chunk.
 * @param stageDir - Run-local staging directory.
 * @param filename - Chunk filename.
 * @returns Parsed stage payload.
 */
function readRelationsStageChunk(stageDir: string, filename: string): RelationsStageChunk {
  return JSON.parse(readFileSync(join(stageDir, filename), 'utf-8')) as RelationsStageChunk
}

/**
 * Groups file paths into chunks where each chunk's total source size
 * does not exceed the byte budget.
 * @param files - Array of [workspace-prefixed path, absolute path] tuples.
 * @param budget - Maximum bytes per chunk.
 * @param sizeLookup - Optional lookup for cached file sizes.
 * @param maxFiles - Maximum files per chunk (defaults to {@link DEFAULT_CHUNK_MAX_FILES}).
 * @returns An array of tuple arrays (chunks).
 */
export function groupIntoChunks(
  files: Array<[string, string]>,
  budget: number,
  sizeLookup?: (absPath: string) => number | null | undefined,
  maxFiles: number = DEFAULT_CHUNK_MAX_FILES,
): Array<Array<[string, string]>> {
  const chunks: Array<Array<[string, string]>> = []
  let current: Array<[string, string]> = []
  let currentBytes = 0

  for (const entry of files) {
    let size: number | null | undefined = sizeLookup ? sizeLookup(entry[1]) : null
    if (size === null || size === undefined) {
      try {
        size = statSync(entry[1]).size
      } catch {
        size = 0
      }
    }

    if (current.length > 0 && (currentBytes + size > budget || current.length >= maxFiles)) {
      chunks.push(current)
      current = []
      currentBytes = 0
    }

    current.push(entry)
    currentBytes += size
  }

  if (current.length > 0) {
    chunks.push(current)
  }

  return chunks
}

/**
 * Returns whether an absolute file path belongs to a workspace code root.
 * @param filePath - Absolute file path to test.
 * @param codeRoot - Absolute workspace code root.
 * @returns True when the file is inside the workspace tree.
 */
function isWithinCodeRoot(filePath: string, codeRoot: string): boolean {
  const codeRelativePath = toPortableGraphPath(relative(codeRoot, filePath))
  return (
    codeRelativePath === '' || (codeRelativePath !== '..' && !codeRelativePath.startsWith('../'))
  )
}

/**
 * Use case that indexes source files and specs into the code graph.
 *
 * Orchestrates a multi-workspace pipeline including:
 * 1. File and document discovery (respecting .gitignore and graph config).
 * 2. Incremental diffing via content hashing and fingerprinting.
 * 3. Two-pass extraction using an in-memory symbol index (Pass 1: symbols, Pass 2: relations).
 * 4. Spec metadata and implementation coverage indexing from semantic repositories.
 * 5. Batch persistence into the GraphStore.
 *
 * Chunked for memory control, and bulk loaded for speed.
 */
export class IndexCodeGraph {
  /**
   * Creates a new IndexCodeGraph use case.
   * @param store - The graph store to persist indexed data into.
   * @param registry - The adapter registry for resolving language adapters.
   * @param manifestSource - Port that reads resolution-manifest existence and text.
   * @param repositoryRoots - Port that resolves repository roots for workspaces.
   * @param workspaceAccessibility - Port that checks workspace code root accessibility.
   * @param pass1ChunkAnalyzer - Optional port for executing Pass 1 code-file analysis out of process.
   */
  constructor(
    private readonly store: GraphStore,
    private readonly registry: AdapterRegistryPort,
    private readonly manifestSource: ResolutionManifestSource,
    private readonly repositoryRoots: RepositoryRootSource,
    private readonly workspaceAccessibility: WorkspaceAccessibilitySource,
    private readonly pass1ChunkAnalyzer?: Pass1ChunkAnalyzer,
  ) {}

  /**
   * Executes the indexing pipeline for the given project workspaces and graph config.
   *
   * This is the primary write path into the code graph. It handles both code files
   * (via language adapters) and textual documents (as generic DocumentNodes).
   *
   * Discovered files are evaluated against the effective size gate before reading or hashing.
   * Files exceeding the effective size limit (default 256 KiB) are skipped with coverage reason 'file-too-large'.
   * Parser resources are tracked in per-file epochs that are closed in finally blocks before event-loop yields.
   *
   * @param options - Options controlling the indexing run, including rich workspaces.
   * @returns A summary result with counts and any errors encountered.
   */
  async execute(options: IndexOptions): Promise<IndexResult> {
    const start = performance.now()
    const errors: IndexError[] = []
    const diagnostics: IndexError[] = []
    const phaseMetrics = {
      importResolution: { count: 0, durationMs: 0 },
      dependencyFacts: { count: 0, durationMs: 0 },
      adapterRelations: { count: 0, durationMs: 0 },
      reexports: { count: 0, durationMs: 0 },
      hierarchyOverrides: { count: 0, durationMs: 0 },
      persistence: { count: 0, durationMs: 0 },
      searchIndexRebuild: { count: 0, durationMs: 0 },
      specCoverageResolution: { count: 0, durationMs: 0, totalReferences: 0, uniqueReferences: 0 },
    }
    const onProgress = options.onProgress ?? noop
    const chunkBudget = options.chunkBytes ?? DEFAULT_CHUNK_BYTES
    const runId = `index-stage-${Date.now()}`
    const stageDir = makeStageDir(this.store.storagePath, runId)
    let activeSession: IndexSession | undefined
    try {
      const progress = (pct: number, phase: string, detail?: string): void => {
        onProgress(Math.min(pct, 100), detail ? `${phase} — ${detail}` : phase)
      }
      const emitEvent = (event: IndexEvent): void => {
        try {
          options.onEvent?.(event)
        } catch (error) {
          Logger.debug(`[IndexCodeGraph] onEvent listener threw: ${String(error)}`)
        }
      }

      // ── Discovery (0-5%) ──
      const discoveryStart = performance.now()
      progress(0, 'Discovering files')
      const allDiscoveredPaths: string[] = []
      const fileHashes = new Map<string, string>()
      const coverageByFilePath = new Map<string, IndexCoverage>()
      const absolutePaths = new Map<string, string>()
      const projectRelativePaths = new Map<string, string>()
      const wsBreakdowns = new Map<string, MutableWorkspaceIndexBreakdown>()
      const indexedWorkspaceNames = new Set(options.workspaces.map((ws) => ws.name))
      const effectiveGraphConfig = resolveEffectiveGraphConfig(
        options.projectRoot,
        options.workspaces,
        options.graphConfig,
      )
      const fileStats = new Map<string, { readonly size: number; readonly mtimeMs: number }>()
      const sizeGate = createFileSizeGate(effectiveGraphConfig, (absPath) => {
        try {
          const st = statSync(absPath)
          fileStats.set(absPath, { size: st.size, mtimeMs: st.mtimeMs })
          return st.size
        } catch {
          return null
        }
      })
      const fileSizes = new Map<string, number | null>()
      const sizeSkipped = new Map<string, SizeSkippedFile>()
      const sizeExempt = new Map<string, SizeExemptFile>()

      // Physical files kept by discovery, keyed by project-relative path (overlap diagnostic)
      const overlapOwners = new Map<string, string[]>()

      // 1. Workspace Discovery
      for (const ws of options.workspaces) {
        const wsGraph = effectiveGraphConfig.workspaces.get(ws.name)
        const discovered = discoverFiles(ws.codeRoot, undefined, {
          respectGitignore: wsGraph?.respectGitignore ?? true,
          vcsRoot: options.vcsRoot,
          ...(wsGraph !== undefined
            ? {
                excludePaths: wsGraph.globalExcludePaths,
                workspaceExcludePaths: wsGraph.workspaceExcludePaths,
                pathBase: wsGraph.pathBase,
              }
            : {}),
          ...(wsGraph?.allowedPaths ? { allowedPaths: wsGraph.allowedPaths } : {}),
        })

        wsBreakdowns.set(ws.name, {
          name: ws.name,
          filesDiscovered: discovered.length,
          filesIndexed: 0,
          documentsIndexed: 0,
          filesSkipped: 0,
          filesRemoved: 0,
          specsDiscovered: 0,
          specsIndexed: 0,
        })

        for (const relPath of discovered) {
          const prefixed = `${ws.name}:${relPath}`
          const absPath = join(ws.codeRoot, relPath)
          const rawProjectRel = toPortableGraphPath(relative(options.projectRoot, absPath))
          const projectRel = rawProjectRel.startsWith('./') ? rawProjectRel.slice(2) : rawProjectRel
          const owners = overlapOwners.get(projectRel)
          if (owners === undefined) overlapOwners.set(projectRel, [ws.name])
          else owners.push(ws.name)

          const decision = sizeGate.decide({
            workspaceName: ws.name,
            relativeToCodeRoot: relPath,
            projectRelativePath: projectRel,
            absolutePath: absPath,
          })

          if (decision.kind === 'skip') {
            projectRelativePaths.set(prefixed, projectRel)
            sizeSkipped.set(prefixed, {
              filePath: prefixed,
              projectRelativePath: projectRel,
              sizeBytes: decision.sizeBytes,
              limitBytes: decision.limitBytes,
            })
            emitEvent({
              kind: 'file-skipped',
              filePath: prefixed,
              projectRelativePath: projectRel,
              sizeBytes: decision.sizeBytes,
              limitBytes: decision.limitBytes,
              reason: 'file-too-large',
            })
          } else {
            fileSizes.set(prefixed, decision.sizeBytes)
            if (decision.kind === 'exempt') {
              sizeExempt.set(prefixed, {
                filePath: prefixed,
                projectRelativePath: projectRel,
                sizeBytes: decision.sizeBytes,
              })
            }
            allDiscoveredPaths.push(prefixed)
            absolutePaths.set(prefixed, absPath)
            projectRelativePaths.set(prefixed, projectRel)
          }
        }
      }

      // 2. Project-Global Discovery
      if (effectiveGraphConfig.includePaths.length > 0) {
        const rootDiscovered = discoverFiles(options.projectRoot, undefined, {
          allowedPaths: effectiveGraphConfig.includePaths,
          excludePaths: effectiveGraphConfig.rootExcludePaths,
          vcsRoot: options.vcsRoot,
        })
        const filteredRootDiscovered = rootDiscovered.filter((relPath) => {
          const absPath = join(options.projectRoot, relPath)
          return !options.workspaces.some((workspace) =>
            isWithinCodeRoot(absPath, workspace.codeRoot),
          )
        })

        wsBreakdowns.set('root', {
          name: 'root',
          filesDiscovered: filteredRootDiscovered.length,
          filesIndexed: 0,
          documentsIndexed: 0,
          filesSkipped: 0,
          filesRemoved: 0,
          specsDiscovered: 0,
          specsIndexed: 0,
        })
        indexedWorkspaceNames.add('root')

        for (const relPath of filteredRootDiscovered) {
          const prefixed = `root:${relPath}`
          const absPath = join(options.projectRoot, relPath)
          const projectRel = toPortableGraphPath(relPath)

          const decision = sizeGate.decide({
            workspaceName: 'root',
            relativeToCodeRoot: projectRel,
            projectRelativePath: projectRel,
            absolutePath: absPath,
          })

          if (decision.kind === 'skip') {
            projectRelativePaths.set(prefixed, projectRel)
            sizeSkipped.set(prefixed, {
              filePath: prefixed,
              projectRelativePath: projectRel,
              sizeBytes: decision.sizeBytes,
              limitBytes: decision.limitBytes,
            })
            emitEvent({
              kind: 'file-skipped',
              filePath: prefixed,
              projectRelativePath: projectRel,
              sizeBytes: decision.sizeBytes,
              limitBytes: decision.limitBytes,
              reason: 'file-too-large',
            })
          } else {
            fileSizes.set(prefixed, decision.sizeBytes)
            if (decision.kind === 'exempt') {
              sizeExempt.set(prefixed, {
                filePath: prefixed,
                projectRelativePath: projectRel,
                sizeBytes: decision.sizeBytes,
              })
            }
            allDiscoveredPaths.push(prefixed)
            absolutePaths.set(prefixed, absPath)
            projectRelativePaths.set(prefixed, projectRel)
          }
        }
      }

      // Record coverage for size-skipped files on every run
      for (const [skippedPath] of sizeSkipped) {
        coverageByFilePath.set(skippedPath, {
          filePath: skippedPath,
          contentHash: undefined,
          status: IndexCoverageStatus.Unsupported,
          reason: 'file-too-large',
          capabilities: [],
        })
      }

      const existingFiles = await this.store.getAllFileSummaries()
      const existingDocuments = await this.store.getAllDocumentSummaries()
      const existingSpecsReadStart = performance.now()
      const existingSpecs = await this.store.getAllSpecSummaries()
      const existingSpecsReadDuration = performance.now() - existingSpecsReadStart
      const existingFileByPath = new Map(existingFiles.map((file) => [file.path, file]))
      const existingArtifactHashes = new Map<string, string>()
      const indexedResourceKinds = new Map<string, IndexedResourceKind>()
      for (const file of existingFiles) {
        existingArtifactHashes.set(file.path, file.contentHash)
        indexedResourceKinds.set(file.path, IndexedResourceKind.File)
      }
      for (const document of existingDocuments) {
        existingArtifactHashes.set(document.path, document.contentHash)
        indexedResourceKinds.set(document.path, IndexedResourceKind.Document)
      }
      // Coverage-only source targets (unsupported/failed/oversized) have no FileNode.
      // Compare their lightweight inventory as well, including deletions, without hydrating
      // any logical symbols or complete reference facts on proven unchanged runs.
      const allExistingCoverage = await this.store.getAllIndexCoverage()
      const existingCoverage = allExistingCoverage.filter((row) =>
        indexedWorkspaceNames.has(workspaceIdentityName(row.filePath)),
      )
      for (const coverage of existingCoverage) {
        if (!coverageByFilePath.has(coverage.filePath)) {
          coverageByFilePath.set(coverage.filePath, coverage)
        }
        if (coverage.contentHash !== undefined && !existingArtifactHashes.has(coverage.filePath)) {
          existingArtifactHashes.set(coverage.filePath, coverage.contentHash)
        }
      }

      // A rebuild may replace the whole graph only when this run indexes every workspace the
      // store holds. A subset run clears and regenerates just its own workspaces.
      const runReplacesWholeGraph = replacesWholeGraph(
        [
          ...[...existingFiles, ...existingDocuments, ...existingSpecs].map(
            (entry) => entry.workspace,
          ),
          ...allExistingCoverage.map((row) => workspaceIdentityName(row.filePath)),
        ],
        indexedWorkspaceNames,
      )

      // ── Fingerprint comparison ──
      const version = options.codeGraphVersion ?? readInstalledCodeGraphVersion()
      const adapters = this.registry.getAdapters()
      const currentFingerprintMap = new Map<string, string>()
      for (const ws of options.workspaces) {
        currentFingerprintMap.set(
          ws.name,
          computeWorkspaceFingerprint(
            version,
            options.projectRoot,
            ws,
            options.workspaces,
            options.graphConfig,
            adapters,
            options.vcsRoot,
            this.manifestSource,
          ),
        )
      }
      currentFingerprintMap.set(
        'root',
        computeRootFingerprint(
          version,
          options.projectRoot,
          options.workspaces,
          options.graphConfig,
          adapters,
          options.vcsRoot,
          this.manifestSource,
        ),
      )
      const stats = await this.store.getStatistics()
      const storedFingerprintMap = parseFingerprintMap(stats.graphFingerprint)
      const fingerprintMismatch = detectFingerprintMismatch(
        storedFingerprintMap,
        version,
        options.projectRoot,
        options.workspaces,
        options.graphConfig,
        adapters,
        options.vcsRoot,
        this.manifestSource,
        runReplacesWholeGraph,
      )

      // A subset run keeps the stored project-global entry: it cannot be recomputed from a
      // partial workspace list without making the next whole-graph run look mismatched.
      const storedRootFingerprint = storedFingerprintMap.get('root')
      if (!runReplacesWholeGraph && storedRootFingerprint !== undefined) {
        currentFingerprintMap.set('root', storedRootFingerprint)
      }

      // Merge stored fingerprints for workspaces NOT being indexed into the current map
      for (const [wsName, fp] of storedFingerprintMap) {
        if (!currentFingerprintMap.has(wsName)) {
          currentFingerprintMap.set(wsName, fp)
        }
      }

      let fullRebuildReason: string | null =
        options.force === true ? 'Forced logical graph reindex requested by indexing' : null
      let fullRebuild = options.force === true
      const newFiles: string[] = []
      const changedFiles: string[] = []
      const deletedFiles: string[] = []
      const skippedFiles: string[] = []
      const fingerprintInvalidatedPaths = new Set<string>()

      if (
        fingerprintMismatch &&
        options.force !== true &&
        options.derivationMismatch === 'fail' &&
        runReplacesWholeGraph
      ) {
        // Nothing has been written yet: the caller can recreate storage and index again.
        throw new GraphDerivationMismatchError(FULL_REBUILD_FINGERPRINT_REASON)
      }

      if (options.force === true || fingerprintMismatch) {
        fullRebuild = true
        if (options.force === true) {
          progress(5, 'Forced reindex', 'Reconsidering every selected input')
          if (!runReplacesWholeGraph) {
            for (const ef of [...existingFiles, ...existingDocuments]) {
              if (indexedWorkspaceNames.has(ef.workspace)) fingerprintInvalidatedPaths.add(ef.path)
            }
          }
        } else {
          fullRebuildReason = FULL_REBUILD_FINGERPRINT_REASON
          progress(5, 'Fingerprint mismatch', 'Forcing re-index of mismatched workspaces')
          // Remove all files from mismatched workspaces so they get re-processed
          // but do NOT recreate the store — other workspaces are unaffected
          for (const ef of [...existingFiles, ...existingDocuments]) {
            const storedFp = storedFingerprintMap.get(ef.workspace)
            const currentFp = currentFingerprintMap.get(ef.workspace)
            if (storedFp !== undefined && currentFp !== undefined && storedFp !== currentFp) {
              fingerprintInvalidatedPaths.add(ef.path)
            }
          }
        }
        // A forced or fingerprint-invalidated run never permits retained state to skip input.
        newFiles.push(...allDiscoveredPaths)
      } else {
        const observationResources = [
          ...existingFiles.map((file) => ({
            workspace: file.workspace,
            resourceKind: IndexedResourceKind.File,
            resourceId: file.path,
          })),
          ...existingDocuments.map((document) => ({
            workspace: document.workspace,
            resourceKind: IndexedResourceKind.Document,
            resourceId: document.path,
          })),
        ]
        const observationByResource = new Map<string, IndexedInputObservation>()
        try {
          for (const observation of await this.store.getIndexedInputObservations(
            observationResources,
          )) {
            if (observation.inputKind === IndexedInputKind.Filesystem && !observation.stale) {
              observationByResource.set(observation.resourceId, observation)
            }
          }
        } catch {
          // Stores without observation support retain content-hash diff behavior.
        }

        // Reuse indexed hashes when filesystem stamps match; hash only changed stamps
        // and targets (such as non-text coverage) without a persisted observation.
        progress(2, 'Checking files', `${String(allDiscoveredPaths.length)} files`)
        for (let i = 0; i < allDiscoveredPaths.length; i++) {
          const prefixedPath = allDiscoveredPaths[i]!
          const absPath = absolutePaths.get(prefixedPath)!
          try {
            const observation = observationByResource.get(prefixedPath)
            const existingHash = existingArtifactHashes.get(prefixedPath)
            const stat = statSync(absPath)
            if (
              observation !== undefined &&
              existingHash !== undefined &&
              observation.indexedContentHash === existingHash &&
              observation.lastObservedMtime === stat.mtimeMs &&
              observation.lastObservedSize === stat.size
            ) {
              fileHashes.set(prefixedPath, existingHash)
            } else {
              fileHashes.set(prefixedPath, computeContentHash(readFileSync(absPath, 'utf-8')))
            }
          } catch (err) {
            errors.push({ filePath: prefixedPath, message: String(err) })
            coverageByFilePath.set(prefixedPath, {
              filePath: prefixedPath,
              contentHash: undefined,
              status: IndexCoverageStatus.ParseFailed,
              reason: 'hash-failed',
              capabilities: [],
            })
          }
          if (i % 200 === 0) {
            progress(
              2 + Math.round((i / allDiscoveredPaths.length) * 3),
              'Checking files',
              `${String(i)}/${String(allDiscoveredPaths.length)}`,
            )
          }
        }
        // ── Diff (5-6%) ──
        progress(5, 'Computing diff')
        const discoveredSet = new Set(allDiscoveredPaths)

        for (const prefixedPath of allDiscoveredPaths) {
          const hash = fileHashes.get(prefixedPath)
          const existingHash = existingArtifactHashes.get(prefixedPath)
          if (existingHash === undefined) {
            newFiles.push(prefixedPath)
          } else if (hash === undefined) {
            // The content could not be hashed in this run: the target is retried, never skipped.
            if (coverageByFilePath.get(prefixedPath)?.status === IndexCoverageStatus.ParseFailed) {
              changedFiles.push(prefixedPath)
            }
          } else if (existingHash !== hash) {
            changedFiles.push(prefixedPath)
          } else if (existingHash === hash) {
            // The persisted hash does not authorize skipping a target whose last outcome was a
            // failure: a normal incremental run retries it.
            if (coverageByFilePath.get(prefixedPath)?.status === IndexCoverageStatus.ParseFailed) {
              changedFiles.push(prefixedPath)
            } else {
              skippedFiles.push(prefixedPath)
            }
          }
        }

        // Only consider files from the workspaces being indexed as candidates for deletion
        const existingPaths = new Set([
          ...existingFiles.map((existing) => existing.path),
          ...existingDocuments.map((existing) => existing.path),
          ...existingCoverage.map((coverage) => coverage.filePath),
        ])
        const sizeSkippedPaths = new Set(sizeSkipped.keys())
        for (const existingPath of existingPaths) {
          const workspace = workspaceIdentityName(existingPath)
          if (!indexedWorkspaceNames.has(workspace)) continue
          if (discoveredSet.has(existingPath)) continue
          const skippedForSize = sizeSkippedPaths.has(existingPath)
          if (skippedForSize && !indexedResourceKinds.has(existingPath)) continue
          deletedFiles.push(existingPath)
        }
      }

      const establishedGeneration =
        stats.lastIndexedAt !== undefined && storedFingerprintMap.size > 0
      const previousCoverageByPath = new Map(existingCoverage.map((row) => [row.filePath, row]))
      const coverageInventoryChanged = [...sizeSkipped.keys()].some((path) => {
        const previous = previousCoverageByPath.get(path)
        return (
          previous?.status !== IndexCoverageStatus.Unsupported ||
          previous.reason !== 'file-too-large'
        )
      })
      const semanticRefreshRequired =
        fullRebuild ||
        !establishedGeneration ||
        coverageInventoryChanged ||
        newFiles.length > 0 ||
        changedFiles.length > 0 ||
        deletedFiles.length > 0
      const replacesWholeGeneration = fullRebuild && runReplacesWholeGraph
      const persistedReferenceFacts =
        semanticRefreshRequired && establishedGeneration && !replacesWholeGeneration
          ? await this.store.getAllReferenceFacts()
          : undefined
      // Native stores enforce relation endpoint integrity, so an import whose target did not
      // exist at the previous generation cannot be recovered from persisted relations alone.
      // Reconsider every existing code file only when additions may satisfy such imports.
      const addsCode = newFiles.some(
        (p) => this.registry.getAdapterForFile(relativeIdentityPath(p)) !== undefined,
      )
      const additionCandidates = addsCode ? existingFiles.map((existing) => existing.path) : []
      const affectedClosure =
        persistedReferenceFacts === undefined
          ? new Set<string>()
          : await this.collectAffectedFileClosure(
              [...newFiles, ...changedFiles, ...deletedFiles, ...additionCandidates],
              new Set(allDiscoveredPaths),
              persistedReferenceFacts,
            )
      const filesToReprocess = [...affectedClosure].filter(
        (filePath) =>
          !newFiles.includes(filePath) &&
          !changedFiles.includes(filePath) &&
          !deletedFiles.includes(filePath),
      )
      const filesToProcess = [...new Set([...newFiles, ...changedFiles, ...filesToReprocess])]
      const contentChangedPaths = new Set([...newFiles, ...changedFiles])
      // ── Cleanup (6%) ──
      if (fullRebuild && !runReplacesWholeGraph) {
        for (const existing of [...existingFiles, ...existingDocuments]) {
          if (indexedWorkspaceNames.has(existing.workspace))
            fingerprintInvalidatedPaths.add(existing.path)
        }
      }
      const toRemove = [
        ...new Set([
          ...fingerprintInvalidatedPaths,
          ...deletedFiles,
          ...changedFiles,
          ...filesToReprocess,
        ]),
      ]
      const deletedSet = new Set(deletedFiles)
      progress(6, 'Cleaning up', `${String(toRemove.length)} to remove`)
      let filesRemovedCount = 0
      for (const filePath of toRemove) {
        if (deletedSet.has(filePath)) {
          filesRemovedCount++
          const wsName = workspaceIdentityName(filePath)
          const breakdown = wsBreakdowns.get(wsName)
          if (breakdown) breakdown.filesRemoved++
        }
      }
      Logger.debug(
        `[IndexCodeGraph] Discovery took ${Math.round(performance.now() - discoveryStart)}ms`,
      )

      // ── Pass 1: Extract symbols (7-50%) ──
      // Files within size limits (or exempt) are grouped into chunks using cached sizes.
      // For each file, the adapter registers parser resources into the session's scope.
      // In the per-file finally block, the parser-resource epoch is closed and garbage collection
      // is requested before any event-loop yield, bounding native memory retention to at most one file.
      // A target that fails after its analysis (import resolution, relation building) is recorded
      // as parse-failed so that a normal incremental run retries it even when its hash is unchanged.
      const markStageFailed = (prefixedPath: string, reason: string): void => {
        coverageByFilePath.set(prefixedPath, {
          filePath: prefixedPath,
          contentHash: fileHashes.get(prefixedPath),
          status: IndexCoverageStatus.ParseFailed,
          reason,
          capabilities: [],
        })
      }
      Logger.debug('[IndexCodeGraph] Code Indexing Phase 1 (analyze/register) started')
      const pass1Start = performance.now()
      const fileTuples: Array<[string, string]> = filesToProcess.map((p) => [
        p,
        absolutePaths.get(p)!,
      ])
      const sizeByAbsolutePath = new Map<string, number | null>()
      for (const [prefixed, abs] of absolutePaths) {
        sizeByAbsolutePath.set(abs, fileSizes.get(prefixed) ?? null)
      }
      const chunks = groupIntoChunks(fileTuples, chunkBudget, (abs) => sizeByAbsolutePath.get(abs))
      const totalToProcess = filesToProcess.length
      let filesIndexed = 0
      let documentsIndexed = 0
      const session = new InMemoryIndexSession({ compactMemory: true })
      activeSession = session
      const hydratedPaths = new Set<string>()
      if (persistedReferenceFacts !== undefined) {
        const replacedPaths = new Set([...filesToProcess, ...toRemove])
        const retainedFiles = existingFiles.filter((file) => !replacedPaths.has(file.path))
        const retainedSymbols =
          retainedFiles.length === 0
            ? []
            : await this.store.findSymbolSummaries({
                filePaths: retainedFiles.map((file) => file.path),
              })
        const symbolsByFile = new Map<string, SymbolSummary[]>()
        for (const symbol of retainedSymbols) {
          const symbols = symbolsByFile.get(symbol.filePath) ?? []
          symbols.push(symbol)
          symbolsByFile.set(symbol.filePath, symbols)
        }
        for (const file of retainedFiles) {
          session.hydratePersistedFile(file, symbolsByFile.get(file.path) ?? [])
          hydratedPaths.add(file.path)
        }
        session.hydrateReferenceFacts(
          retainReferenceFactsOutsidePaths(
            persistedReferenceFacts,
            replacedPaths,
            new Set(retainedSymbols.map((symbol) => symbol.id)),
            new Set(retainedFiles.map((file) => file.path)),
          ),
        )
      }

      // Build package-name → workspace-name map for cross-workspace import resolution.
      const configured = options.configuredWorkspaces ?? options.workspaces
      const probeResults = await Promise.all(
        configured.map(async (ws) => {
          try {
            const isAccessible = await this.workspaceAccessibility.isAccessibleDirectory(
              ws.codeRoot,
            )
            return { ws, isAccessible }
          } catch {
            return { ws, isAccessible: false }
          }
        }),
      )
      const accessible: ProjectWorkspace[] = []
      for (const { ws, isAccessible } of probeResults) {
        if (isAccessible) {
          accessible.push(ws)
        } else {
          diagnostics.push({
            filePath: `${ws.name}:<manifest>`,
            message: `Workspace "${ws.name}" skipped for package resolution: code root "${ws.codeRoot}" is not accessible`,
          })
        }
      }

      const repoRootByCodeRoot = new Map<string, string>()
      const repoRootPromises = new Map<string, Promise<string | undefined>>()
      for (const ws of accessible) {
        if (!repoRootPromises.has(ws.codeRoot)) {
          repoRootPromises.set(
            ws.codeRoot,
            Promise.resolve()
              .then(() => this.repositoryRoots.resolve(ws.codeRoot))
              .catch(() => undefined),
          )
        }
      }
      await Promise.all(
        [...repoRootPromises.entries()].map(async ([codeRoot, promise]) => {
          const root = await promise
          if (root !== undefined) {
            repoRootByCodeRoot.set(codeRoot, root)
          }
        }),
      )

      const packageWorkspaces: readonly PackageWorkspace[] = accessible.map((ws) => {
        const root = repoRootByCodeRoot.get(ws.codeRoot)
        const pkgOverride = options.graphConfig.workspaces?.get(ws.name)?.package
        return {
          name: ws.name,
          codeRoot: ws.codeRoot,
          ...(root !== undefined ? { repoRoot: root } : {}),
          ...(pkgOverride !== undefined ? { packageOverride: pkgOverride } : {}),
        }
      })

      const canonicalPath = (p: string): string => {
        const abs = resolve(p)
        const target =
          typeof this.workspaceAccessibility.resolveCanonicalPath === 'function'
            ? this.workspaceAccessibility.resolveCanonicalPath(abs)
            : abs
        const parsed = parse(target)
        return target === parsed.root ? target : target.replace(/[/\\]+$/, '')
      }

      const workspaceCodeRoots = new Map<string, string>(
        accessible.map((ws) => [ws.name, canonicalPath(ws.codeRoot)]),
      )

      /** Mutable accumulator for a single canonical manifest record during indexing. */
      interface MutableManifestEntry {
        readonly ecosystem: PackageEcosystem
        readonly name: string
        readonly normalizedName: string
        readonly packageRoot: string
        readonly manifestPath: string
        readonly workspaces: Set<string>
        readonly adapters: Set<LanguageAdapter>
        fromConfig: boolean
      }

      const mutableRegistry = new Map<
        PackageEcosystem,
        Map<string, Map<string, MutableManifestEntry>>
      >()
      const registry = new Map<PackageEcosystem, Map<string, PackageManifestRecord[]>>()
      const disabledPackageResolution = new Set<LanguageAdapter>()

      const syncRegistry = (): void => {
        registry.clear()
        for (const [ecosystem, byName] of mutableRegistry) {
          const ecoMap = new Map<string, PackageManifestRecord[]>()
          for (const [normalizedName, byManifest] of byName) {
            const activeRecords: PackageManifestRecord[] = []
            for (const entry of byManifest.values()) {
              const hasActiveAdapter = [...entry.adapters].some(
                (claiming) => !disabledPackageResolution.has(claiming),
              )
              if (!entry.fromConfig && !hasActiveAdapter) continue
              activeRecords.push({
                ecosystem: entry.ecosystem,
                name: entry.name,
                normalizedName: entry.normalizedName,
                packageRoot: entry.packageRoot,
                manifestPath: entry.manifestPath,
                workspaces: [...entry.workspaces].sort(),
              })
            }
            if (activeRecords.length > 0) {
              activeRecords.sort((a, b) => a.manifestPath.localeCompare(b.manifestPath))
              ecoMap.set(normalizedName, activeRecords)
            }
          }
          if (ecoMap.size > 0) {
            registry.set(ecosystem, ecoMap)
          }
        }
      }

      const purgeDisabledAdapterClaims = (failedAdapter: LanguageAdapter): void => {
        disabledPackageResolution.add(failedAdapter)
        syncRegistry()
      }

      const registerClaim = (params: {
        ecosystem: PackageEcosystem
        name: string
        normalizedName: string
        packageRoot: string
        manifestPath: string
        workspace: string
        adapter?: LanguageAdapter
        fromConfig?: boolean
      }): void => {
        let byName = mutableRegistry.get(params.ecosystem)
        if (byName === undefined) {
          byName = new Map()
          mutableRegistry.set(params.ecosystem, byName)
        }
        let byManifest = byName.get(params.normalizedName)
        if (byManifest === undefined) {
          byManifest = new Map()
          byName.set(params.normalizedName, byManifest)
        }
        let entry = byManifest.get(params.manifestPath)
        if (entry === undefined) {
          entry = {
            ecosystem: params.ecosystem,
            name: params.name,
            normalizedName: params.normalizedName,
            packageRoot: params.packageRoot,
            manifestPath: params.manifestPath,
            workspaces: new Set([params.workspace]),
            adapters: new Set(),
            fromConfig: params.fromConfig === true,
          }
          byManifest.set(params.manifestPath, entry)
        } else {
          entry.workspaces.add(params.workspace)
          if (params.fromConfig === true) entry.fromConfig = true
        }
        if (params.adapter !== undefined) {
          entry.adapters.add(params.adapter)
        }
      }

      for (const ws of accessible) {
        const wsGraphPackage = options.graphConfig.workspaces?.get(ws.name)?.package
        if (wsGraphPackage === false) continue

        if (wsGraphPackage !== undefined) {
          const matchingFacet = adapters.find(
            (adapter) => adapter.packageResolution?.ecosystem === wsGraphPackage.ecosystem,
          )?.packageResolution
          const normalizedName = matchingFacet?.normalizeIdentity
            ? matchingFacet.normalizeIdentity(wsGraphPackage.name)
            : wsGraphPackage.name
          const canonicalRoot = workspaceCodeRoots.get(ws.name) ?? canonicalPath(ws.codeRoot)
          registerClaim({
            ecosystem: wsGraphPackage.ecosystem,
            name: wsGraphPackage.name,
            normalizedName,
            packageRoot: canonicalRoot,
            manifestPath: `config:${ws.name}:${wsGraphPackage.ecosystem}`,
            workspace: ws.name,
            fromConfig: true,
          })
        }

        const wsRepoRoot = repoRootByCodeRoot.get(ws.codeRoot)
        for (const adapter of adapters) {
          const facet = adapter.packageResolution
          if (facet === undefined) continue
          if (disabledPackageResolution.has(adapter)) continue
          if (wsGraphPackage !== undefined && wsGraphPackage.ecosystem === facet.ecosystem) {
            continue
          }
          let claim: PackageIdentityClaim | undefined
          try {
            claim = facet.identity(ws.codeRoot, wsRepoRoot, (message) => {
              diagnostics.push({ filePath: `${ws.name}:<manifest>`, message })
            })
          } catch (err) {
            diagnostics.push({
              filePath: `${ws.name}:<manifest>`,
              message: `Package identity failed for adapter "${adapter.languages().join(',')}": ${String(err)}`,
            })
            purgeDisabledAdapterClaims(adapter)
            continue
          }
          if (claim === undefined) continue
          const normalizedName = facet.normalizeIdentity
            ? facet.normalizeIdentity(claim.name)
            : claim.name
          registerClaim({
            ecosystem: facet.ecosystem,
            name: claim.name,
            normalizedName,
            packageRoot: canonicalPath(claim.packageRoot),
            manifestPath: canonicalPath(claim.manifestPath),
            workspace: ws.name,
            adapter,
          })
        }
      }

      syncRegistry()

      const emitPackageCollisionDiagnostics = (): void => {
        for (const [ecosystem, byName] of registry) {
          for (const [, records] of byName) {
            if (records.length <= 1) continue
            const conflictingWorkspaces = [
              ...new Set(records.flatMap((record) => record.workspaces)),
            ].sort()
            const displayName = records[0]?.name ?? ''
            diagnostics.push({
              filePath: `${conflictingWorkspaces[0] ?? '<unknown>'}:<manifest>`,
              message: `Package identity collision in ecosystem "${ecosystem}": "${displayName}" is claimed by distinct manifests across workspaces ${conflictingWorkspaces.join(', ')}`,
            })
          }
        }
      }

      const packageImportResolver = new PackageImportResolver({
        session,
        registry,
        workspaceCodeRoots,
        disabledPackageResolution,
      })
      const importDiagnosticCounts = new Map<ImportUnresolvedReason, number>()
      const importDiagnosticSamples: ImportDiagnostic[] = []
      const sampledPerReason = new Map<ImportUnresolvedReason, number>()
      let externalPackageImports = 0
      const recordImportDiagnostic = (diagnostic: ImportDiagnostic): void => {
        // A package that no workspace declares is an external dependency, not a failure.
        if (diagnostic.reason === 'package-unknown') {
          externalPackageImports++
          return
        }
        // A disabled or absent facet is reported through `adaptersWithoutPackageResolution`.
        if (diagnostic.reason === 'facet-absent') return
        importDiagnosticCounts.set(
          diagnostic.reason,
          (importDiagnosticCounts.get(diagnostic.reason) ?? 0) + 1,
        )
        const sampled = sampledPerReason.get(diagnostic.reason) ?? 0
        if (sampled < IMPORT_DIAGNOSTIC_SAMPLE_LIMIT) {
          sampledPerReason.set(diagnostic.reason, sampled + 1)
          importDiagnosticSamples.push(diagnostic)
        }
      }
      // An adapter without the package resolution facet gets no cross-workspace package
      // resolution; list it once per run. It is not an unresolved import.
      const listDisabledAdapters = (): readonly string[] => {
        const disabledInstances = new Set<LanguageAdapter>([
          ...adapters.filter((adapter) => adapter.packageResolution === undefined),
          ...disabledPackageResolution,
        ])
        const names = new Set<string>()
        for (const adapter of disabledInstances) {
          const langs = adapter.languages()
          if (langs.length > 0 && langs[0] !== undefined) {
            names.add(langs[0])
          }
        }
        return [...names].sort()
      }

      const fileLanguages = new Map(existingFiles.map((file) => [file.path, file.language]))
      const fileCategories = new Map(existingFiles.map((file) => [file.path, file.category]))
      const pass1ChunkFiles: string[] = []
      const pass1AnalysisChunkFiles: Array<{
        readonly filename: string
        readonly hasReturnPrincipals: boolean
      }> = []
      const pass2ChunkFiles: string[] = []
      let stagedFileCount = 0
      const stagedFilePaths = new Set<string>()
      let stagedSymbolCount = 0
      let stagedRelationCount = 0
      const seenOverrideKeys = new Set<string>()
      const hierarchyTargetsByType = new Map<string, Set<string>>()

      progress(7, 'Analyzing files')

      const workspaceByName = new Map(options.workspaces.map((ws) => [ws.name, ws]))
      let processed = 0

      // Pre-plan Pass 1 chunks so qualifying out-of-process worker chunks can run in parallel
      // while parent ingestion remains strictly ordered by chunkIndex (0, 1, 2, ...).
      const plannedChunks = chunks.map((chunk, chunkIndex) => {
        const chunkCodeInputs: Pass1ChunkFileInput[] = []
        const chunkNonCodeEntries: Array<[string, string]> = []
        const chunkAdaptersByPath = new Map<string, LanguageAdapter>()
        if (this.pass1ChunkAnalyzer !== undefined) {
          for (const [prefixedPath, absPath] of chunk) {
            const relPath = relativeIdentityPath(prefixedPath)
            const adapter = this.registry.getAdapterForFile(relPath)
            if (!adapter) {
              chunkNonCodeEntries.push([prefixedPath, absPath])
              continue
            }
            const language = this.registry.getLanguageForFile(relPath) ?? 'unknown'
            const wsName = workspaceIdentityName(prefixedPath)
            const ws = workspaceByName.get(wsName)
            const wsRepoRoot =
              ws?.codeRoot !== undefined ? repoRootByCodeRoot.get(ws.codeRoot) : undefined
            const existingHash = fileHashes.get(prefixedPath)
            const knownSize = fileSizes.get(prefixedPath)
            chunkAdaptersByPath.set(prefixedPath, adapter)
            chunkCodeInputs.push({
              prefixedPath,
              absPath,
              relPath,
              language,
              workspaceName: wsName,
              ...(ws?.codeRoot !== undefined ? { codeRoot: ws.codeRoot } : {}),
              ...(wsRepoRoot !== undefined ? { repoRoot: wsRepoRoot } : {}),
              ...(existingHash !== undefined ? { existingHash } : {}),
              ...(knownSize !== null && knownSize !== undefined ? { sizeBytes: knownSize } : {}),
            })
          }
        }
        const useOutOfProcessWorker =
          this.pass1ChunkAnalyzer !== undefined &&
          this.pass1ChunkAnalyzer.canAnalyzeChunk(chunkCodeInputs)
        const outputJsonlPath = join(
          stageDir,
          `pass1-drafts-${String(chunkIndex).padStart(5, '0')}.jsonl`,
        )
        return {
          chunkIndex,
          chunk,
          chunkCodeInputs,
          chunkNonCodeEntries,
          chunkAdaptersByPath,
          useOutOfProcessWorker,
          outputJsonlPath,
        }
      })

      const workerChunkPlans = plannedChunks.filter((plan) => plan.useOutOfProcessWorker)
      if (workerChunkPlans.length > 0 && this.pass1ChunkAnalyzer !== undefined) {
        const analyzer = this.pass1ChunkAnalyzer
        const defaultConcurrency = resolveDefaultPass1Concurrency(
          availableParallelism(),
          totalmem(),
        )
        const pass1Concurrency =
          options.pass1Concurrency !== undefined && Number.isFinite(options.pass1Concurrency)
            ? Math.max(1, Math.floor(options.pass1Concurrency))
            : defaultConcurrency
        try {
          await mapWithConcurrency(workerChunkPlans, pass1Concurrency, async (plan) => {
            await analyzer.analyzeChunk({
              chunkIndex: plan.chunkIndex,
              stageDir,
              outputJsonlPath: plan.outputJsonlPath,
              files: plan.chunkCodeInputs,
              onFileProgress: (prefixedPath) => {
                processed++
                emitEvent({
                  kind: 'file-activity',
                  filePath: prefixedPath,
                  sizeBytes: fileSizes.get(prefixedPath) ?? null,
                  index: processed,
                  total: totalToProcess,
                })
                if (processed % 50 === 0 || processed === 1) {
                  progress(
                    7 + Math.round((processed / Math.max(totalToProcess, 1)) * 43),
                    'Analyzing files',
                    `${String(processed)}/${String(totalToProcess)}`,
                  )
                }
              },
              onResourceDisposalFailed: (prefixedPath, message) => {
                emitEvent({
                  kind: 'resource-disposal-failed',
                  filePath: prefixedPath,
                  message,
                })
              },
            })
          })
        } catch (error) {
          for (const plan of workerChunkPlans) {
            rmSync(plan.outputJsonlPath, { force: true })
          }
          throw error
        }
      }

      try {
        for (const plan of plannedChunks) {
          const { chunkIndex, chunk } = plan
          const chunkFiles: StagedFileMetadata[] = []
          const chunkDocuments: StagedDocumentMetadata[] = []
          const chunkSymbols: SymbolNode[] = []
          const chunkAnalyses: StagedFileAnalysisEntry[] = []
          let chunkHasReturnPrincipals = false

          const ingestCodeFileDraft = (params: {
            readonly prefixedPath: string
            readonly relPath: string
            readonly language: string
            readonly wsName: string
            readonly hash: string
            readonly draft: FileAnalysisDraft
            readonly adapter: LanguageAdapter
            readonly elapsedMs: number
          }): void => {
            const {
              prefixedPath,
              relPath,
              language,
              wsName,
              hash,
              draft: finalDraft,
              adapter,
            } = params
            fileHashes.set(prefixedPath, hash)
            const wsEffective = effectiveGraphConfig.workspaces.get(wsName)
            const pathBase = wsEffective?.pathBase ?? ''
            const category = explainFileCategory(
              buildPathSubject(pathBase, relPath),
              pathBase,
              [
                {
                  level: 'project',
                  key: 'graph.ignorePaths',
                  patterns:
                    wsEffective?.projectIgnorePaths ??
                    options.graphConfig.ignorePaths ??
                    DEFAULT_GRAPH_IGNORE_PATHS,
                },
                {
                  level: 'workspace',
                  key: 'graph.ignorePaths',
                  patterns: wsEffective?.workspaceIgnorePaths ?? [],
                },
              ],
              [
                {
                  level: 'project',
                  key: 'graph.testPaths',
                  patterns:
                    wsEffective?.projectTestPaths ??
                    options.graphConfig.testPaths ??
                    DEFAULT_GRAPH_TEST_PATHS,
                },
                {
                  level: 'workspace',
                  key: 'graph.testPaths',
                  patterns: wsEffective?.workspaceTestPaths ?? [],
                },
              ],
            ).category

            session.registerFile({
              filePath: prefixedPath,
              projectRelativePath: projectRelativePaths.get(prefixedPath) ?? '',
              language,
              contentHash: hash,
              workspace: wsName,
              category,
            })

            const registeredAnalysis = session.registerAnalysis({
              filePath: prefixedPath,
              analysis: finalDraft,
            })
            const capabilities = finalDraft.referenceFacts?.capabilities ?? adapter.capabilities?.()
            const enabledCapabilities =
              capabilities === undefined
                ? []
                : Object.entries(capabilities)
                    .filter(([, enabled]) => enabled)
                    .map(([capability]) => capability)
                    .sort()
            coverageByFilePath.set(prefixedPath, {
              filePath: prefixedPath,
              contentHash: hash,
              status:
                finalDraft.referenceFacts === undefined
                  ? IndexCoverageStatus.Partial
                  : IndexCoverageStatus.Indexed,
              reason:
                finalDraft.referenceFacts === undefined ? 'reference-facts-unavailable' : undefined,
              capabilities: enabledCapabilities,
            })

            // Stage compact own-file analysis to disk (omitting fileDescription and already-unpacked
            // referenceFacts tables except localBindings which adapters inspect during resolveImports).
            const localBindings = registeredAnalysis.referenceFacts?.localBindings
            if ((registeredAnalysis.returnPrincipalFacts?.length ?? 0) > 0) {
              chunkHasReturnPrincipals = true
            }
            const stagedAnalysis: FileAnalysis = {
              fileId: registeredAnalysis.fileId,
              filePath: registeredAnalysis.filePath,
              contentHash: registeredAnalysis.contentHash,
              workspace: registeredAnalysis.workspace,
              projectRelativePath: registeredAnalysis.projectRelativePath,
              language: registeredAnalysis.language,
              ...(registeredAnalysis.namespace !== undefined
                ? { namespace: registeredAnalysis.namespace }
                : {}),
              ...(registeredAnalysis.namespaceSeparator !== undefined
                ? { namespaceSeparator: registeredAnalysis.namespaceSeparator }
                : {}),
              symbols: session.findSymbolsByFile(prefixedPath),
              imports: registeredAnalysis.imports,
              bindingFacts: registeredAnalysis.bindingFacts,
              callFacts: registeredAnalysis.callFacts,
              ...(registeredAnalysis.returnPrincipalFacts !== undefined
                ? { returnPrincipalFacts: registeredAnalysis.returnPrincipalFacts }
                : {}),
              ...(registeredAnalysis.throwFacts !== undefined
                ? { throwFacts: registeredAnalysis.throwFacts }
                : {}),
              ...(registeredAnalysis.qualifiedReferenceFacts !== undefined
                ? { qualifiedReferenceFacts: registeredAnalysis.qualifiedReferenceFacts }
                : {}),
              ...(registeredAnalysis.parserState !== undefined
                ? { parserState: registeredAnalysis.parserState }
                : {}),
              ...(localBindings !== undefined &&
              localBindings.length > 0 &&
              registeredAnalysis.referenceFacts !== undefined
                ? {
                    referenceFacts: {
                      declarations: [],
                      logicalSymbols: [],
                      publicBindings: [],
                      localBindings,
                      steps: [],
                      hierarchy: [],
                      capabilities: registeredAnalysis.referenceFacts.capabilities,
                    },
                  }
                : {}),
            }
            chunkAnalyses.push({ filePath: prefixedPath, analysis: stagedAnalysis })

            chunkFiles.push({
              path: prefixedPath,
              projectRelativePath: projectRelativePaths.get(prefixedPath) ?? '',
              language,
              contentHash: hash,
              workspace: wsName,
              category,
              ...(finalDraft.fileDescription !== undefined
                ? { description: finalDraft.fileDescription }
                : {}),
              ...(finalDraft.namespace !== undefined ? { namespace: finalDraft.namespace } : {}),
              ...(finalDraft.namespaceSeparator !== undefined
                ? { namespaceSeparator: finalDraft.namespaceSeparator }
                : {}),
            })
            indexedResourceKinds.set(prefixedPath, IndexedResourceKind.File)
            fileLanguages.set(prefixedPath, language)
            fileCategories.set(prefixedPath, category)
            const fileProjRel = projectRelativePaths.get(prefixedPath) ?? ''
            const symbolsWithProjRel = finalDraft.symbols.map((sym) =>
              sym.projectRelativePath === fileProjRel
                ? sym
                : { ...sym, projectRelativePath: fileProjRel },
            )
            chunkSymbols.push(...symbolsWithProjRel)
            if (contentChangedPaths.has(prefixedPath)) {
              filesIndexed++
              const breakdown = wsBreakdowns.get(wsName)
              if (breakdown) breakdown.filesIndexed++
            }

            if (params.elapsedMs > 500) {
              Logger.debug(
                `[IndexCodeGraph] File processing took ${Math.round(params.elapsedMs)}ms: ${prefixedPath} (${language})`,
              )
            }
          }

          const processNonCodeFile = (prefixedPath: string, absPath: string): void => {
            processed++
            emitEvent({
              kind: 'file-activity',
              filePath: prefixedPath,
              sizeBytes: fileSizes.get(prefixedPath) ?? null,
              index: processed,
              total: totalToProcess,
            })
            if (processed % 50 === 0 || processed === 1) {
              progress(
                7 + Math.round((processed / Math.max(totalToProcess, 1)) * 43),
                'Analyzing files',
                `${String(processed)}/${String(totalToProcess)}`,
              )
            }
            try {
              const fileStart = performance.now()
              const contentBuffer = readFileSync(absPath)
              const decodedContent = decodeTextualContent(contentBuffer)
              if (decodedContent === null) {
                coverageByFilePath.set(prefixedPath, {
                  filePath: prefixedPath,
                  contentHash: fileHashes.get(prefixedPath),
                  status: IndexCoverageStatus.Unsupported,
                  reason: 'non-text-content',
                  capabilities: [],
                })
                return
              }
              const wsName = workspaceIdentityName(prefixedPath)
              const hash = fileHashes.get(prefixedPath) ?? computeContentHash(decodedContent)
              fileHashes.set(prefixedPath, hash)
              chunkDocuments.push({
                path: prefixedPath,
                projectRelativePath: projectRelativePaths.get(prefixedPath) ?? '',
                contentHash: hash,
                workspace: wsName,
              })
              indexedResourceKinds.set(prefixedPath, IndexedResourceKind.Document)
              coverageByFilePath.set(prefixedPath, {
                filePath: prefixedPath,
                contentHash: hash,
                status: IndexCoverageStatus.Unsupported,
                reason: 'no-language-adapter',
                capabilities: [],
              })
              if (contentChangedPaths.has(prefixedPath)) {
                documentsIndexed++
                const breakdown = wsBreakdowns.get(wsName)
                if (breakdown) {
                  breakdown.filesIndexed++
                  breakdown.documentsIndexed++
                }
              }
              const elapsed = performance.now() - fileStart
              if (elapsed > 500) {
                Logger.debug(
                  `[IndexCodeGraph] File processing took ${Math.round(elapsed)}ms: ${prefixedPath} (document)`,
                )
              }
            } catch (err) {
              errors.push({ filePath: prefixedPath, message: String(err) })
              coverageByFilePath.set(prefixedPath, {
                filePath: prefixedPath,
                contentHash: fileHashes.get(prefixedPath),
                status: IndexCoverageStatus.ParseFailed,
                reason: 'analysis-failed',
                capabilities: [],
              })
            }
          }

          if (plan.useOutOfProcessWorker) {
            for (const [prefixedPath, absPath] of plan.chunkNonCodeEntries) {
              processNonCodeFile(prefixedPath, absPath)
              if (processed % 50 === 0) {
                await new Promise<void>((resolve) => globalThis.setImmediate(resolve))
              }
            }

            const inputByPath = new Map(
              plan.chunkCodeInputs.map((item) => [item.prefixedPath, item]),
            )
            let jsonlStream: ReturnType<typeof createReadStream> | undefined
            let jsonlRl: ReturnType<typeof createInterface> | undefined
            try {
              jsonlStream = createReadStream(plan.outputJsonlPath, { encoding: 'utf-8' })
              jsonlRl = createInterface({
                input: jsonlStream,
                crlfDelay: Infinity,
              })
              for await (const line of jsonlRl) {
                if (line.length === 0) continue
                const record = JSON.parse(line) as Pass1DraftJsonlRecord
                if (!record.ok) {
                  errors.push({ filePath: record.prefixedPath, message: record.error })
                  coverageByFilePath.set(record.prefixedPath, {
                    filePath: record.prefixedPath,
                    contentHash: record.contentHash ?? fileHashes.get(record.prefixedPath),
                    status: IndexCoverageStatus.ParseFailed,
                    reason: 'analysis-failed',
                    capabilities: [],
                  })
                  continue
                }
                const input = inputByPath.get(record.prefixedPath)
                const adapter = plan.chunkAdaptersByPath.get(record.prefixedPath)
                if (input === undefined || adapter === undefined) continue
                ingestCodeFileDraft({
                  prefixedPath: record.prefixedPath,
                  relPath: input.relPath,
                  language: input.language,
                  wsName: input.workspaceName,
                  hash: record.contentHash,
                  draft: record.draft,
                  adapter,
                  elapsedMs: record.elapsedMs,
                })
              }
            } finally {
              jsonlRl?.close()
              if (jsonlStream !== undefined && !jsonlStream.closed) {
                jsonlStream.destroy()
                await new Promise<void>((resolve) => {
                  jsonlStream?.once('close', () => resolve())
                })
              }
              rmSync(plan.outputJsonlPath, { force: true })
            }
          } else {
            for (const [prefixedPath, absPath] of chunk) {
              processed++
              emitEvent({
                kind: 'file-activity',
                filePath: prefixedPath,
                sizeBytes: fileSizes.get(prefixedPath) ?? null,
                index: processed,
                total: totalToProcess,
              })
              if (processed % 50 === 0 || processed === 1) {
                progress(
                  7 + Math.round((processed / Math.max(totalToProcess, 1)) * 43),
                  'Analyzing files',
                  `${String(processed)}/${String(totalToProcess)}`,
                )
              }
              try {
                Logger.debug(`[IndexCodeGraph] Start processing file ${processed}: ${prefixedPath}`)
                const fileStart = performance.now()
                const contentBuffer = readFileSync(absPath)
                // Check adapter first so code files are decoded once instead of twice
                const relPath = relativeIdentityPath(prefixedPath)
                const adapter = this.registry.getAdapterForFile(relPath)
                if (!adapter) {
                  const decodedContent = decodeTextualContent(contentBuffer)
                  if (decodedContent === null) {
                    coverageByFilePath.set(prefixedPath, {
                      filePath: prefixedPath,
                      contentHash: fileHashes.get(prefixedPath),
                      status: IndexCoverageStatus.Unsupported,
                      reason: 'non-text-content',
                      capabilities: [],
                    })
                    const elapsed = performance.now() - fileStart
                    if (elapsed > 500) {
                      Logger.debug(
                        `[IndexCodeGraph] File processing took ${Math.round(elapsed)}ms: ${prefixedPath} (skipped/binary)`,
                      )
                    }
                    continue
                  }
                  const wsName = workspaceIdentityName(prefixedPath)
                  const hash = fileHashes.get(prefixedPath) ?? computeContentHash(decodedContent)
                  fileHashes.set(prefixedPath, hash)
                  chunkDocuments.push({
                    path: prefixedPath,
                    projectRelativePath: projectRelativePaths.get(prefixedPath) ?? '',
                    contentHash: hash,
                    workspace: wsName,
                  })
                  indexedResourceKinds.set(prefixedPath, IndexedResourceKind.Document)
                  coverageByFilePath.set(prefixedPath, {
                    filePath: prefixedPath,
                    contentHash: hash,
                    status: IndexCoverageStatus.Unsupported,
                    reason: 'no-language-adapter',
                    capabilities: [],
                  })
                  if (contentChangedPaths.has(prefixedPath)) {
                    documentsIndexed++
                    const breakdown = wsBreakdowns.get(wsName)
                    if (breakdown) {
                      breakdown.filesIndexed++
                      breakdown.documentsIndexed++
                    }
                  }
                  const elapsed = performance.now() - fileStart
                  if (elapsed > 500) {
                    Logger.debug(
                      `[IndexCodeGraph] File processing took ${Math.round(elapsed)}ms: ${prefixedPath} (document)`,
                    )
                  }
                  continue
                }

                const language = this.registry.getLanguageForFile(relPath) ?? 'unknown'
                const content = contentBuffer.toString('utf-8')
                const hash = fileHashes.get(prefixedPath) ?? computeContentHash(content)
                const wsName = workspaceIdentityName(prefixedPath)
                const ws = workspaceByName.get(wsName)
                const wsRepoRoot =
                  ws?.codeRoot !== undefined ? repoRootByCodeRoot.get(ws.codeRoot) : undefined

                const draft = adapter.analyzeFile(prefixedPath, content, {
                  session,
                  workspaceName: wsName,
                  ...(ws?.codeRoot !== undefined ? { codeRoot: ws.codeRoot } : {}),
                  ...(wsRepoRoot !== undefined ? { repoRoot: wsRepoRoot } : {}),
                })

                ingestCodeFileDraft({
                  prefixedPath,
                  relPath,
                  language,
                  wsName,
                  hash,
                  draft,
                  adapter,
                  elapsedMs: performance.now() - fileStart,
                })
              } catch (err) {
                errors.push({ filePath: prefixedPath, message: String(err) })
                coverageByFilePath.set(prefixedPath, {
                  filePath: prefixedPath,
                  contentHash: fileHashes.get(prefixedPath),
                  status: IndexCoverageStatus.ParseFailed,
                  reason: 'analysis-failed',
                  capabilities: [],
                })
              } finally {
                const closeResult = closeParserResourceEpoch(session.parserResources, (failure) =>
                  emitEvent({
                    kind: 'resource-disposal-failed',
                    filePath: prefixedPath,
                    message: failure.message,
                  }),
                )
                if (closeResult.registered > 0) {
                  await new Promise<void>((resolve) => globalThis.setImmediate(resolve))
                } else if (processed % 50 === 0) {
                  Logger.debug(`[IndexCodeGraph] Yielding event loop at ${processed} files`)
                  await new Promise<void>((resolve) => globalThis.setImmediate(resolve))
                  Logger.debug(
                    `[IndexCodeGraph] Resuming from event loop yield at ${processed} files`,
                  )
                }
              }
            }
          }
          const metaStageFile = `pass1-meta-${String(chunkIndex).padStart(5, '0')}.json`
          writeStageChunk(stageDir, metaStageFile, {
            files: chunkFiles,
            documents: chunkDocuments,
            symbols: chunkSymbols,
          })
          pass1ChunkFiles.push(metaStageFile)
          const analysisStageFile = `pass1-analysis-${String(chunkIndex).padStart(5, '0')}.json`
          writeStageChunk(stageDir, analysisStageFile, { entries: chunkAnalyses })
          pass1AnalysisChunkFiles.push({
            filename: analysisStageFile,
            hasReturnPrincipals: chunkHasReturnPrincipals,
          })
          for (const file of chunkFiles) stagedFilePaths.add(file.path)
          stagedFileCount += chunkFiles.length
          stagedFileCount += chunkDocuments.length
          stagedSymbolCount += chunkSymbols.length
        }
      } finally {
        for (const plan of workerChunkPlans) {
          rmSync(plan.outputJsonlPath, { force: true })
        }
      }
      // Populate session with existing symbols from unchanged files not already hydrated
      const processedPaths = new Set(filesToProcess)
      const unhydratedPaths = (semanticRefreshRequired ? allDiscoveredPaths : []).filter(
        (prefixedPath) => !processedPaths.has(prefixedPath) && !hydratedPaths.has(prefixedPath),
      )
      if (unhydratedPaths.length > 0) {
        const unhydratedSymbols = await this.store.findSymbolSummaries({
          filePaths: unhydratedPaths,
        })
        const unhydratedByFile = new Map<string, SymbolSummary[]>()
        for (const sym of unhydratedSymbols) {
          const list = unhydratedByFile.get(sym.filePath) ?? []
          list.push(sym)
          unhydratedByFile.set(sym.filePath, list)
        }
        for (const prefixedPath of unhydratedPaths) {
          const existing = unhydratedByFile.get(prefixedPath)
          if (existing === undefined || existing.length === 0) continue
          const fileMeta = existingFileByPath.get(prefixedPath)
          session.hydratePersistedFile(
            {
              path: prefixedPath,
              projectRelativePath:
                fileMeta?.projectRelativePath ?? projectRelativePaths.get(prefixedPath) ?? '',
              language: fileMeta?.language ?? fileLanguages.get(prefixedPath) ?? 'unknown',
              contentHash: fileMeta?.contentHash ?? existingArtifactHashes.get(prefixedPath) ?? '',
              workspace: fileMeta?.workspace ?? workspaceIdentityName(prefixedPath),
              ...(fileMeta?.category !== undefined
                ? { category: fileMeta.category }
                : fileCategories.get(prefixedPath) !== undefined
                  ? { category: fileCategories.get(prefixedPath)! }
                  : {}),
              ...(fileMeta?.namespace !== undefined ? { namespace: fileMeta.namespace } : {}),
              ...(fileMeta?.namespaceSeparator !== undefined
                ? { namespaceSeparator: fileMeta.namespaceSeparator }
                : {}),
            },
            existing,
          )
          hydratedPaths.add(prefixedPath)
        }
      }

      Logger.debug(
        `[IndexCodeGraph] Code Indexing Phase 1 (analyze/register) completed in ${Math.round(performance.now() - pass1Start)}ms`,
      )

      Logger.debug('[IndexCodeGraph] Code Indexing Phase 2 (resolve/build) started')
      const pass2Start = performance.now()
      progress(50, 'Resolving imports')

      // Between the passes: prepare package facts for every workspace, then link re-exports,
      // so that entry surfaces have final public bindings before any import is resolved.
      const reexportStart = performance.now()
      let reexportCount = 0
      for (const adapter of adapters) {
        if (adapter.packageResolution === undefined) continue
        if (disabledPackageResolution.has(adapter)) continue
        try {
          adapter.packageResolution.prepare({
            session,
            workspaces: packageWorkspaces,
            projectRoot: options.projectRoot,
          })
        } catch (err) {
          diagnostics.push({
            filePath: `${adapter.languages().join(',')}:<packageResolution>`,
            message: String(err),
          })
          purgeDisabledAdapterClaims(adapter)
        }
      }
      for (const adapter of adapters) {
        if (adapter.reExportLinking === undefined) continue
        try {
          const linked = adapter.reExportLinking.link({
            session,
            resolvePackageEntries: packageImportResolver.forReExportLinking(adapter),
          })
          session.addReferenceFacts(linked)
          reexportCount += linked.publicBindings.length + linked.steps.length
        } catch (err) {
          diagnostics.push({
            filePath: `${adapter.languages().join(',')}:<reExportLinking>`,
            message: String(err),
          })
          // An adapter that only links re-exports has no package resolution to disable.
          if (adapter.packageResolution !== undefined) purgeDisabledAdapterClaims(adapter)
        }
      }
      emitPackageCollisionDiagnostics()
      phaseMetrics.reexports.durationMs += performance.now() - reexportStart
      phaseMetrics.reexports.count = reexportCount

      const ownershipIndex = this.buildMethodOwnershipIndex(session)
      const symbolLookup: SymbolLookup = {
        findByName: (name, filePrefix) => session.findSymbolsByName(name, filePrefix),
        findByFile: (filePath) => session.findSymbolsByFile(filePath),
        findById: (symbolId) => session.findSymbolById(symbolId),
      }

      // ── Pass 2: Resolve imports across all files, resolve return principals, then build relations (50-80%) ──
      let resolvedImportsProcessed = 0
      let relationsProcessed = 0
      const importedSymbolByLocalName = new Map<string, string>()
      const resolvedImportsByFile = new Map<string, ResolvedImports>()

      // 2.1 Resolve imports across ALL chunks first so cross-file return principals see every import
      const importResolutionStart = performance.now()
      for (const chunkInfo of pass1AnalysisChunkFiles) {
        const stagedAnalyses = readAnalysisStageChunk(stageDir, chunkInfo.filename)
        for (const { filePath: prefixedPath, analysis } of stagedAnalyses.entries) {
          resolvedImportsProcessed++
          if (resolvedImportsProcessed % 50 === 0 || resolvedImportsProcessed === 1) {
            progress(
              50 + Math.round((resolvedImportsProcessed / Math.max(totalToProcess, 1)) * 15),
              'Resolving imports',
              `${String(resolvedImportsProcessed)}/${String(totalToProcess)}`,
            )
          }
          try {
            const relPath = relativeIdentityPath(prefixedPath)
            const adapter = this.registry.getAdapterForFile(relPath)
            if (!adapter) continue

            const wsName = workspaceIdentityName(prefixedPath)
            const ws = workspaceByName.get(wsName)
            const wsRepoRoot =
              ws?.codeRoot !== undefined ? repoRootByCodeRoot.get(ws.codeRoot) : undefined

            const packageHelpers = packageImportResolver.forAdapter(adapter, wsName)
            const resolvedImports = adapter.resolveImports(analysis, {
              session,
              qualifiedNames: session.getQualifiedNames({
                includeTests: fileCategories.get(prefixedPath) === 'test',
              }),
              workspaces: packageWorkspaces,
              packageEntryFiles: packageHelpers.packageEntryFiles,
              resolvePackageExport: packageHelpers.resolvePackageExport,
              ...(ws?.codeRoot !== undefined ? { codeRoot: ws.codeRoot } : {}),
              ...(wsRepoRoot !== undefined ? { repoRoot: wsRepoRoot } : {}),
            })
            resolvedImportsByFile.set(prefixedPath, resolvedImports)
            if (resolvedImports.steps.length > 0) {
              session.addReferenceFacts({ publicBindings: [], steps: resolvedImports.steps })
            }
            for (const diagnostic of resolvedImports.diagnostics) recordImportDiagnostic(diagnostic)
            for (const [localName, symbolId] of resolvedImports.importMap) {
              importedSymbolByLocalName.set(`${prefixedPath}\0${localName}`, symbolId)
            }
            phaseMetrics.importResolution.count += resolvedImports.fileImports.length
          } catch (err) {
            errors.push({ filePath: prefixedPath, message: String(err) })
            markStageFailed(prefixedPath, 'import-resolution-failed')
          }
        }
      }
      phaseMetrics.importResolution.durationMs += performance.now() - importResolutionStart

      // 2.2 Cross-file return-principal resolution pass (language-agnostic)
      const declarationsByLogicalId = session.getDeclarationsByLogicalId()
      const logicalIdBySymbolId = new Map<string, string>()
      for (const [logicalId, decls] of declarationsByLogicalId) {
        for (const decl of decls) {
          logicalIdBySymbolId.set(decl.symbolId, logicalId)
        }
      }

      const resolvedPrincipalBySymbolId = new Map<
        string,
        { readonly logicalId: string; readonly requiresUnwrap: boolean }
      >()
      const principalResolutionSteps: ResolutionStep[] = []

      // Seed from hydrated symbols of unchanged files
      for (const filePath of session.getAllFilePaths()) {
        for (const sym of session.findSymbolsByFile(filePath)) {
          if (sym.returnPrincipalLogicalId !== undefined) {
            resolvedPrincipalBySymbolId.set(sym.id, {
              logicalId: sym.returnPrincipalLogicalId,
              requiresUnwrap: sym.returnPrincipalRequiresUnwrap === true,
            })
          }
        }
      }

      // Resolve adapter-emitted ReturnPrincipalReferenceFacts across analyzed chunks
      for (const chunkInfo of pass1AnalysisChunkFiles) {
        if (!chunkInfo.hasReturnPrincipals) continue
        const stagedAnalyses = readAnalysisStageChunk(stageDir, chunkInfo.filename)
        for (const { filePath: prefixedPath, analysis } of stagedAnalyses.entries) {
          const resolvedImports = resolvedImportsByFile.get(prefixedPath)
          const principalFacts = analysis.returnPrincipalFacts
          if (
            resolvedImports === undefined ||
            principalFacts === undefined ||
            principalFacts.length === 0
          ) {
            continue
          }
          const env = buildScopedBindingEnvironment({
            analysis,
            importMap: resolvedImports.importMap,
            symbolLookup,
          })
          for (const fact of principalFacts) {
            const targetSymbol = env.resolveTargetSymbol({
              name: fact.typeName,
              filePath: fact.filePath,
              scopeId: fact.filePath,
              sourceKind: BindingSourceKind.ImportedType,
              location: fact.location,
              targetName: fact.typeName,
              targetSymbolId: undefined,
              targetFilePath: undefined,
              metadata: undefined,
            })
            if (targetSymbol === undefined) {
              principalResolutionSteps.push({
                fromId: fact.symbolId,
                toId: fact.typeName,
                kind: RETURN_INFERENCE_REASONS.PrincipalAmbiguous,
              })
              continue
            }
            const targetLogicalId = logicalIdBySymbolId.get(targetSymbol.id)
            if (targetLogicalId === undefined) continue
            resolvedPrincipalBySymbolId.set(fact.symbolId, {
              logicalId: targetLogicalId,
              requiresUnwrap: fact.requiresUnwrap,
            })
            principalResolutionSteps.push({
              fromId: fact.symbolId,
              toId: targetLogicalId,
              kind: RETURN_INFERENCE_REASONS.PrincipalResolved,
            })
          }
        }
      }

      // Derive logical return principal per LogicalSymbol using DeclarationOccurrence.form
      const logicalReturnPrincipalByLogicalId = new Map<string, LogicalReturnPrincipalInfo>()
      for (const [logicalId, decls] of declarationsByLogicalId) {
        const signatureDecls = decls.filter(
          (d) => (d.form ?? d.occurrenceForm) === DeclarationOccurrenceForm.Signature,
        )
        const governing = signatureDecls.length > 0 ? signatureDecls : decls
        const principals = new Map<string, boolean>()
        for (const decl of governing) {
          const resolved = resolvedPrincipalBySymbolId.get(decl.symbolId)
          if (resolved === undefined) continue
          const prevUnwrap = principals.get(resolved.logicalId) ?? false
          principals.set(resolved.logicalId, prevUnwrap || resolved.requiresUnwrap)
        }
        if (principals.size === 1) {
          const [principalLogicalId, requiresUnwrap] = [...principals.entries()][0]!
          logicalReturnPrincipalByLogicalId.set(logicalId, {
            principalLogicalId,
            requiresUnwrap,
          })
        } else if (principals.size > 1) {
          logicalReturnPrincipalByLogicalId.set(logicalId, {
            requiresUnwrap: false,
            rejectionReason: RETURN_INFERENCE_REASONS.OverloadReturnMismatch,
          })
        }
      }

      // Build owner-based member lookup (`ownerLogicalId -> memberName -> SymbolNode[]`)
      const membersByOwnerLogicalId = new Map<string, Map<string, SymbolNode[]>>()
      for (const logical of session.getLogicalSymbols()) {
        if (logical.ownerId === undefined) continue
        const primaryId = session.getPrimaryDeclarationSymbolId(logical.id)
        if (primaryId === undefined) continue
        const sym = session.findSymbolById(primaryId)
        if (sym === undefined) continue
        let byName = membersByOwnerLogicalId.get(logical.ownerId)
        if (byName === undefined) {
          byName = new Map()
          membersByOwnerLogicalId.set(logical.ownerId, byName)
        }
        const list = byName.get(logical.name) ?? []
        if (!list.some((existing) => existing.id === sym.id)) {
          list.push(sym)
        }
        byName.set(logical.name, list)
      }

      const returnPrincipalContext: ReturnPrincipalResolutionContext = {
        getLogicalReturnPrincipal: (calleeSymbolId) => {
          const logicalId = logicalIdBySymbolId.get(calleeSymbolId)
          if (logicalId !== undefined) {
            return logicalReturnPrincipalByLogicalId.get(logicalId)
          }
          const direct = resolvedPrincipalBySymbolId.get(calleeSymbolId)
          if (direct !== undefined) {
            return {
              principalLogicalId: direct.logicalId,
              requiresUnwrap: direct.requiresUnwrap,
            }
          }
          return undefined
        },
        getMembersByOwnerLogicalId: (ownerLogicalId, memberName) =>
          membersByOwnerLogicalId.get(ownerLogicalId)?.get(memberName) ?? [],
        getPrimarySymbolByLogicalId: (logicalId) => {
          const primaryId = session.getPrimaryDeclarationSymbolId(logicalId)
          return primaryId === undefined ? undefined : session.findSymbolById(primaryId)
        },
        onResolutionStep: (step) => {
          principalResolutionSteps.push(step)
        },
      }

      // 2.3 Build relations chunk-by-chunk with return-driven typing context
      for (const [chunkIndex, chunkInfo] of pass1AnalysisChunkFiles.entries()) {
        const chunkRelations: Relation[] = []
        const stagedAnalyses = readAnalysisStageChunk(stageDir, chunkInfo.filename)

        for (const { filePath: prefixedPath, analysis } of stagedAnalyses.entries) {
          relationsProcessed++
          if (relationsProcessed % 50 === 0 || relationsProcessed === 1) {
            progress(
              65 + Math.round((relationsProcessed / Math.max(totalToProcess, 1)) * 15),
              'Building relations',
              `${String(relationsProcessed)}/${String(totalToProcess)}`,
            )
          }
          try {
            const relPath = relativeIdentityPath(prefixedPath)
            const adapter = this.registry.getAdapterForFile(relPath)
            if (!adapter) continue

            const wsName = workspaceIdentityName(prefixedPath)
            const ws = workspaceByName.get(wsName)
            const wsRepoRoot =
              ws?.codeRoot !== undefined ? repoRootByCodeRoot.get(ws.codeRoot) : undefined

            const resolvedImports = resolvedImportsByFile.get(prefixedPath)
            if (!resolvedImports) continue
            // Release per-file resolvedImports immediately once consumed by Pass 2.3
            resolvedImportsByFile.delete(prefixedPath)

            const dependencyStart = performance.now()
            const scopedEnvironment = buildScopedBindingEnvironment({
              analysis,
              importMap: resolvedImports.importMap,
              symbolLookup,
            })
            const resolvedDependencies = resolveDependencyFacts({
              environment: scopedEnvironment,
              analysis,
              symbolLookup,
              returnPrincipalContext,
            })
            phaseMetrics.dependencyFacts.durationMs += performance.now() - dependencyStart
            phaseMetrics.dependencyFacts.count += resolvedDependencies.length
            const adapterRelationsStart = performance.now()
            const relations = adapter.buildRelations(analysis, {
              session,
              resolvedImports,
              ...(ws?.codeRoot !== undefined ? { codeRoot: ws.codeRoot } : {}),
              ...(wsRepoRoot !== undefined ? { repoRoot: wsRepoRoot } : {}),
            })
            phaseMetrics.adapterRelations.durationMs += performance.now() - adapterRelationsStart
            phaseMetrics.adapterRelations.count += relations.length

            chunkRelations.push(...relations)
            for (const dependency of resolvedDependencies) {
              chunkRelations.push(
                createRelation({
                  source: dependency.sourceSymbolId,
                  target: dependency.targetSymbolId,
                  type: dependency.relationType,
                  metadata: {
                    reason: dependency.reason,
                    line: dependency.location.line,
                    column: dependency.location.column,
                  },
                }),
              )
            }
            for (const targetPath of resolvedImports.fileImports) {
              chunkRelations.push(
                createRelation({
                  source: prefixedPath,
                  target: targetPath,
                  type: RelationType.Imports,
                }),
              )
            }
          } catch (err) {
            errors.push({ filePath: prefixedPath, message: String(err) })
            markStageFailed(prefixedPath, 'relation-build-failed')
          }
        }

        for (const relation of chunkRelations) {
          if (relation.type === RelationType.Overrides) {
            seenOverrideKeys.add(`${relation.source}:${relation.type}:${relation.target}`)
          }
          if (relation.type === RelationType.Extends || relation.type === RelationType.Implements) {
            const targets = hierarchyTargetsByType.get(relation.source) ?? new Set<string>()
            targets.add(relation.target)
            hierarchyTargetsByType.set(relation.source, targets)
          }
        }
        const stageFile = `pass2-${String(chunkIndex).padStart(5, '0')}.json`
        const uniqueRelations = deduplicateRelations(chunkRelations)
        writeStageChunk(stageDir, stageFile, { relations: uniqueRelations })
        pass2ChunkFiles.push(stageFile)
        stagedRelationCount += uniqueRelations.length
      }
      resolvedImportsByFile.clear()
      if (principalResolutionSteps.length > 0) {
        session.addReferenceFacts({ publicBindings: [], steps: principalResolutionSteps })
      }
      Logger.debug(
        `[IndexCodeGraph] Code Indexing Phase 2 (resolve/build) completed in ${Math.round(performance.now() - pass2Start)}ms`,
      )
      Logger.debug(
        `[IndexCodeGraph] Heap used after Pass 2: ${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
      )

      // ── Specs (80-83%) ──
      const specsStart = performance.now()
      let specCleanupDuration = 0
      let specGetAllSpecsDuration = 0
      let specListDuration = 0
      let specArtifactReadDuration = 0
      let specMetadataReadDuration = 0

      progress(80, 'Discovering specs')
      let totalSpecsToProcess = 0

      let specsProcessed = 0
      let specsIndexed = 0
      const allSpecs: SpecNode[] = []
      const specObservations: IndexedInputObservation[] = []
      const specDependencyRelations: Relation[] = []
      const preparedSpecs: PreparedSpecProjection[] = []
      const obsoleteSpecIds = new Set<string>()

      const existingSpecMap = new Map(existingSpecs.map((s) => [s.specId, s]))
      specGetAllSpecsDuration = existingSpecsReadDuration

      // 1. Discovery & Global ID set (for relation resolution)
      const knownSpecIds = new Set(existingSpecs.map((s) => s.specId))
      const specsByWorkspace = new Map<string, Spec[]>()

      const listStart = performance.now()
      for (const ws of options.workspaces) {
        Logger.debug(`[IndexCodeGraph] listing specs in: ${ws.specRepo.specsPath}`)
        const listed = await ws.specRepo.list(undefined)
        const repoSpecs: Spec[] = []
        for (const entry of listed.items) {
          const spec = await ws.specRepo.get(SpecPath.parse(entry.path))
          if (spec !== null) repoSpecs.push(spec)
        }
        specsByWorkspace.set(ws.name, repoSpecs)
        totalSpecsToProcess += repoSpecs.length

        const wsBreakdown = wsBreakdowns.get(ws.name)
        if (wsBreakdown) wsBreakdown.specsDiscovered = repoSpecs.length

        // Prune deleted specs from knownSpecIds for this workspace
        const discoveredIds = new Set(repoSpecs.map((s) => `${ws.name}:${s.name.toString()}`))
        for (const existing of existingSpecs) {
          if (existing.workspace === ws.name && !discoveredIds.has(existing.specId)) {
            knownSpecIds.delete(existing.specId)
          }
        }
        for (const id of discoveredIds) {
          knownSpecIds.add(id)
        }
      }
      specListDuration = performance.now() - listStart

      // 2. Individual Spec Indexing
      for (const ws of options.workspaces) {
        const repoSpecs = specsByWorkspace.get(ws.name) ?? []
        const wsBreakdown = wsBreakdowns.get(ws.name)
        const specIdsToRemove: string[] = []

        // Mark deleted specs for removal
        const discoveredIds = new Set(repoSpecs.map((s) => `${ws.name}:${s.name.toString()}`))
        for (const existing of existingSpecs) {
          if (existing.workspace === ws.name && !discoveredIds.has(existing.specId)) {
            specIdsToRemove.push(existing.specId)
          }
        }

        for (const repoSpec of repoSpecs) {
          specsProcessed++
          if (specsProcessed % 20 === 0 || specsProcessed === 1) {
            progress(
              80 + Math.round((specsProcessed / Math.max(totalSpecsToProcess, 1)) * 3),
              'Indexing specs',
              `${String(specsProcessed)}/${String(totalSpecsToProcess)}`,
            )
          }

          try {
            const specId = `${ws.name}:${repoSpec.name.toString()}`
            const existing = existingSpecMap.get(specId)

            // Resolve and sort content artifacts (exclude sidecars)
            const contentFilenames = repoSpec.filenames
              .filter((f) => !f.startsWith('.') && f !== 'spec-lock.json' && f !== 'metadata.json')
              .sort((a, b) => {
                if (a === 'spec.md') return -1
                if (b === 'spec.md') return 1
                return a.localeCompare(b)
              })

            const artifactStart = performance.now()
            const artifacts = await mapWithConcurrency(
              contentFilenames,
              ARTIFACT_READ_CONCURRENCY,
              (f) => ws.specRepo.artifact(repoSpec, f),
            )
            specArtifactReadDuration += performance.now() - artifactStart

            let content = ''
            for (const artifact of artifacts) {
              if (artifact?.content) {
                content += artifact.content + '\n'
              }
            }

            const metadataStart = performance.now()
            let title = repoSpec.name.toString()
            let description = ''
            let optimizedDescription: string | undefined
            let metadataFingerprint = computeContentHash(content)

            if (options.getSpecMetadata !== undefined) {
              const materialized = await options.getSpecMetadata.execute({ specId })
              title = materialized.metadata.title ?? title
              description =
                materialized.metadata.optimizedDescription ||
                materialized.metadata.description ||
                ''
              optimizedDescription = materialized.metadata.optimizedDescription
              metadataFingerprint = materialized.metadataFingerprint
            } else {
              const snapshot = await ws.specRepo.readMetadataSnapshot(repoSpec)
              if (snapshot.kind === 'present') {
                title = snapshot.metadata.title ?? title
                description =
                  snapshot.metadata.optimizedDescription || snapshot.metadata.description || ''
                optimizedDescription = snapshot.metadata.optimizedDescription
              }
            }

            let persistedStateObserved = false
            if (ws.specRepo.specsPath !== undefined) {
              const specName = repoSpec.name.toString()
              const repositorySpecName =
                ws.prefix !== null && specName.startsWith(`${ws.prefix}/`)
                  ? specName.slice(ws.prefix.length + 1)
                  : specName
              // The repository deliberately omits spec-lock.json from ordinary artifact names.
              // Indexing freshness must still track the authoritative implementation sidecar.
              for (const filename of new Set([
                ...repoSpec.filenames,
                'spec-lock.json',
                'metadata.json',
              ])) {
                const absoluteInput = join(ws.specRepo.specsPath, repositorySpecName, filename)
                if (!existsSync(absoluteInput)) continue
                const inputLocator = relative(options.projectRoot, absoluteInput).replaceAll(
                  '\\',
                  '/',
                )
                if (inputLocator === '..' || inputLocator.startsWith('../')) continue
                const inputStat = statSync(absoluteInput)
                if (filename === 'spec-lock.json') persistedStateObserved = true
                specObservations.push({
                  workspace: ws.name,
                  resourceKind: IndexedResourceKind.Spec,
                  resourceId: specId,
                  inputKind: IndexedInputKind.Filesystem,
                  inputLocator,
                  indexedContentHash: computeContentHash(readFileSync(absoluteInput, 'utf8')),
                  lastObservedMtime: inputStat.mtimeMs,
                  lastObservedSize: inputStat.size,
                  generation: serializeFingerprintMap(currentFingerprintMap),
                  stale: false,
                })
              }
            }

            const persisted = await ws.specRepo.readPersistedState(repoSpec)
            if (persisted && !persistedStateObserved) {
              // Repository-owned state may have no filesystem locator inside the project.
              // Retain its revision under the logical repository locator instead of rereading it.
              specObservations.push({
                workspace: ws.name,
                resourceKind: IndexedResourceKind.Spec,
                resourceId: specId,
                inputKind: IndexedInputKind.Repository,
                inputLocator: `${repoSpec.name.toString()}/spec-lock.json`,
                indexedContentHash: persisted.originalHash,
                lastObservedRevision: persisted.originalHash,
                generation: serializeFingerprintMap(currentFingerprintMap),
                stale: false,
              })
            }
            const dependsOn = persisted?.dependsOn ?? []
            const implementation = persisted?.implementation ?? []
            const persistedStateObservation = await this.store
              .getIndexedInputObservations([
                {
                  workspace: ws.name,
                  resourceKind: IndexedResourceKind.Spec,
                  resourceId: specId,
                },
              ])
              .then((observations) =>
                observations.find((observation) =>
                  observation.inputLocator.endsWith('/spec-lock.json'),
                ),
              )
              .catch(() => undefined)
            specMetadataReadDuration += performance.now() - metadataStart

            const specNode = createSpecNode({
              specId,
              path: repoSpec.name.toString(),
              title,
              description,
              contentHash: metadataFingerprint,
              content,
              workspace: ws.name,
              optimizedDescription,
            })
            const persistedStateChanged =
              persistedStateObservation?.indexedContentHash !== persisted?.originalHash
            const changed = existing?.contentHash !== metadataFingerprint || persistedStateChanged
            preparedSpecs.push({ specNode, dependsOn, implementation, changed })

            if (!fullRebuild && !changed) {
              if (wsBreakdown) wsBreakdown.specsIndexed++
              continue
            }

            // Create relations
            for (const depId of dependsOn) {
              if (knownSpecIds.has(depId)) {
                specDependencyRelations.push(
                  createRelation({
                    source: specId,
                    target: depId,
                    type: RelationType.DependsOn,
                  }),
                )
              }
            }

            allSpecs.push(specNode)
            specsIndexed++
            if (wsBreakdown) wsBreakdown.specsIndexed++
          } catch (err) {
            const specId = `${ws.name}:${repoSpec.name.toString()}`
            if (semanticRefreshRequired && existingSpecMap.has(specId)) {
              throw new CoverageImplementationStateUnavailableError(specId)
            }
            errors.push({
              filePath: specId,
              message: String(err),
            })
          }
        }

        if (specIdsToRemove.length > 0) {
          const cleanupStart = performance.now()
          for (const specId of specIdsToRemove) obsoleteSpecIds.add(specId)
          specCleanupDuration += performance.now() - cleanupStart
        }
      }

      progress(83, 'Indexing specs', `${String(specsProcessed)}/${String(totalSpecsToProcess)}`)

      const coverageProjectionRequired =
        semanticRefreshRequired ||
        preparedSpecs.some((prepared) => prepared.changed) ||
        obsoleteSpecIds.size > 0
      const coverageStart = performance.now()
      if (coverageProjectionRequired) progress(83, 'Resolving spec coverage')
      const projectionSpecs = preparedSpecs.map((prepared) => ({
        specId: prepared.specNode.specId,
        implementation: prepared.implementation,
      }))
      const removedPaths = new Set(toRemove)
      const indexedFilePaths = new Set(
        replacesWholeGeneration
          ? []
          : existingFiles
              .filter((file) => !removedPaths.has(file.path) && !processedPaths.has(file.path))
              .map((file) => file.path),
      )
      for (const filePath of stagedFilePaths) indexedFilePaths.add(filePath)
      let referenceFacts: ReferenceFactsWrite | undefined
      const logicalIdByDeclaration = new Map<string, string>()
      if (semanticRefreshRequired) {
        const logicalSymbols = session.getLogicalSymbols().map(normalizeLogicalSymbol)
        const logicalIds = new Set(logicalSymbols.map((symbol) => symbol.id))
        const publicBindings = session.getPublicBindings().map((binding) =>
          normalizePublicBinding({
            ...binding,
            targetId:
              binding.targetId !== undefined && logicalIds.has(binding.targetId)
                ? binding.targetId
                : undefined,
          }),
        )
        for (const [logicalId, declarations] of session.getDeclarationsByLogicalId()) {
          for (const declaration of declarations) {
            logicalIdByDeclaration.set(declaration.symbolId, logicalId)
          }
        }
        const localBindings = session.getLocalBindings().map((binding) => {
          // An import local binding takes its target from the import resolved in pass 2.
          const importedSymbolId = importedSymbolByLocalName.get(
            `${binding.filePath}\0${binding.localName}`,
          )
          const targetId =
            binding.targetId ??
            (importedSymbolId === undefined
              ? undefined
              : logicalIdByDeclaration.get(importedSymbolId))
          return normalizeLocalBinding({
            ...binding,
            targetId: targetId !== undefined && logicalIds.has(targetId) ? targetId : undefined,
          })
        })
        importedSymbolByLocalName.clear()
        const knownReferenceIds = new Set([
          ...logicalIds,
          ...publicBindings.map((binding) => binding.id),
          ...localBindings.map((binding) => binding.id),
        ])
        referenceFacts = {
          logicalSymbols,
          declarations: [...session.getDeclarationsByLogicalId()].flatMap(
            ([logicalSymbolId, declarations]) =>
              declarations.map((declaration) =>
                normalizeLogicalDeclaration({ logicalSymbolId, declaration }),
              ),
          ),
          publicBindings,
          localBindings,
          steps: session.getResolutionSteps().filter((step) => {
            // Keep file-mappable fromIds (logical/public/local ids, physical symbols, or file paths).
            // toId may be a logical id, physical symbol id, or unresolved type name for rejection reasons.
            return (
              knownReferenceIds.has(step.fromId) ||
              session.findSymbolById(step.fromId) !== undefined ||
              session.getAllFilePaths().has(step.fromId)
            )
          }),
          coverage: [
            ...(persistedReferenceFacts?.coverage ?? []).filter(
              (row) => !indexedWorkspaceNames.has(workspaceIdentityName(row.filePath)),
            ),
            ...[...allDiscoveredPaths, ...sizeSkipped.keys()].map(
              (filePath): IndexCoverage =>
                coverageByFilePath.get(filePath) ?? {
                  filePath,
                  contentHash: fileHashes.get(filePath) ?? existingArtifactHashes.get(filePath),
                  status: IndexCoverageStatus.Partial,
                  reason: 'coverage-not-recorded',
                  capabilities: [],
                },
            ),
          ],
        }

        const preparedIds = new Set(projectionSpecs.map((spec) => spec.specId))
        const configuredByName = new Map(configured.map((workspace) => [workspace.name, workspace]))
        for (const existing of existingSpecs) {
          if (preparedIds.has(existing.specId) || obsoleteSpecIds.has(existing.specId)) continue
          // The semantic generation may change the result of an unresolved cross-workspace link.
          // Read its authoritative implementation state without modifying its indexed spec node.
          const workspace = configuredByName.get(existing.workspace)
          try {
            const spec = await workspace?.specRepo.get(SpecPath.parse(existing.path))
            if (!workspace || !spec)
              throw new CoverageImplementationStateUnavailableError(existing.specId)
            const persisted = await workspace.specRepo.readPersistedState(spec)
            projectionSpecs.push({
              specId: existing.specId,
              implementation: persisted?.implementation ?? [],
            })
          } catch {
            throw new CoverageImplementationStateUnavailableError(existing.specId)
          }
        }
      }

      const coverageProjection = coverageProjectionRequired
        ? await projectSpecCoverage({
            specs: projectionSpecs,
            indexedFilePaths,
            resolveSymbolsBatch: (() => {
              const reader =
                referenceFacts === undefined
                  ? this.store
                  : new SessionReferenceStore(referenceFacts)
              const resolver = new ResolveSymbolReference(
                reader,
                () => Promise.resolve({ fresh: true, complete: true, reasonCodes: [] }),
                undefined,
                this.registry,
                true,
              )
              return (requests) => resolver.executeSemanticBatch(requests)
            })(),
            readPhysicalEvidence: async (filePaths) => {
              if (referenceFacts !== undefined) {
                return filePaths.flatMap((filePath) =>
                  session.findSymbolsByFile(filePath).map((symbol) => ({
                    filePath,
                    id: symbol.id,
                    name: symbol.name,
                    logicalId: logicalIdByDeclaration.get(symbol.id),
                  })),
                )
              }
              const symbols = await this.store.findSymbolSummaries({ filePaths })
              const logicalIds = new Map<string, string>()
              for (let offset = 0; offset < symbols.length; offset += BULK_FACT_CHUNK_SIZE) {
                const mappings = await this.store.findLogicalDeclarationsByDeclarationIds(
                  symbols.slice(offset, offset + BULK_FACT_CHUNK_SIZE).map((symbol) => symbol.id),
                )
                for (const { logicalSymbolId, declaration } of mappings)
                  logicalIds.set(declaration.symbolId, logicalSymbolId)
              }
              return symbols.map((symbol) => ({
                filePath: symbol.filePath,
                id: symbol.id,
                name: symbol.name,
                logicalId: logicalIds.get(symbol.id),
              }))
            },
            onProgress: (completed, total) =>
              progress(83, 'Resolving spec coverage', `${completed}/${total}`),
          })
        : { relations: [], diagnostics: [], totalReferences: 0, uniqueReferences: 0 }
      if (coverageProjectionRequired) {
        phaseMetrics.specCoverageResolution = {
          count: coverageProjection.uniqueReferences,
          uniqueReferences: coverageProjection.uniqueReferences,
          totalReferences: coverageProjection.totalReferences,
          durationMs: performance.now() - coverageStart,
        }
        Logger.debug(
          `[IndexCodeGraph] Spec coverage resolution took ${Math.round(phaseMetrics.specCoverageResolution.durationMs)}ms (${coverageProjection.uniqueReferences} unique of ${coverageProjection.totalReferences} references)`,
        )
      }

      // Compute per-workspace skipped counts
      for (const filePath of skippedFiles) {
        const wsName = workspaceIdentityName(filePath)
        const breakdown = wsBreakdowns.get(wsName)
        if (breakdown) breakdown.filesSkipped++
      }

      const totalSpecPhaseDuration = performance.now() - specsStart
      const specIndexingDuration = totalSpecPhaseDuration - specCleanupDuration

      Logger.debug(`[IndexCodeGraph] Spec Indexing took ${Math.round(specIndexingDuration)}ms`)
      Logger.debug(`[IndexCodeGraph]   - GetAllSpecs: ${Math.round(specGetAllSpecsDuration)}ms`)
      Logger.debug(`[IndexCodeGraph]   - List: ${Math.round(specListDuration)}ms`)
      Logger.debug(`[IndexCodeGraph]   - ArtifactRead: ${Math.round(specArtifactReadDuration)}ms`)
      Logger.debug(`[IndexCodeGraph]   - MetadataRead: ${Math.round(specMetadataReadDuration)}ms`)
      Logger.debug(
        `[IndexCodeGraph] Obsolete Spec Cleanup took ${Math.round(specCleanupDuration)}ms`,
      )

      // ── Bulk load everything (83-95%) ──
      const bulkStart = performance.now()
      progress(
        83,
        'Bulk loading',
        `${String(stagedFileCount)} files, ${String(stagedSymbolCount)} symbols, ${String(stagedRelationCount + specDependencyRelations.length + coverageProjection.relations.length)} relations`,
      )
      const serializedFingerprintMap = serializeFingerprintMap(currentFingerprintMap)
      const observations: IndexedInputObservation[] = []
      // Freshness and processing outcome are separate axes: a target that failed in this run has no
      // observation (it shows as unknown until a later run indexes it), and every other target
      // records the content that was seen, so a failure never keeps the graph stale.
      const failedTargets = new Set(errors.map((error) => error.filePath))
      observations.push(
        ...specObservations.filter((observation) => !failedTargets.has(observation.resourceId)),
      )
      for (const resourceId of allDiscoveredPaths) {
        const resourceKind = indexedResourceKinds.get(resourceId)
        const absolutePath = absolutePaths.get(resourceId)
        const inputLocator = projectRelativePaths.get(resourceId)
        const indexedContentHash =
          fileHashes.get(resourceId) ?? existingArtifactHashes.get(resourceId)
        if (
          failedTargets.has(resourceId) ||
          resourceKind === undefined ||
          absolutePath === undefined ||
          inputLocator === undefined ||
          indexedContentHash === undefined
        ) {
          continue
        }
        const stat = fileStats.get(absolutePath) ?? statSync(absolutePath)
        observations.push({
          workspace: workspaceIdentityName(resourceId),
          resourceKind,
          resourceId,
          inputKind: IndexedInputKind.Filesystem,
          inputLocator,
          indexedContentHash,
          lastObservedMtime: stat.mtimeMs,
          lastObservedSize: stat.size,
          generation: serializedFingerprintMap,
          stale: false,
        })
      }
      const hierarchyStart = performance.now()
      const crossFileOverrides = this.deriveCrossFileOverrideRelations(
        hierarchyTargetsByType,
        ownershipIndex,
        seenOverrideKeys,
      )
      phaseMetrics.hierarchyOverrides.durationMs += performance.now() - hierarchyStart
      phaseMetrics.hierarchyOverrides.count = crossFileOverrides.length

      const rebuildSearchIndexes =
        semanticRefreshRequired ||
        coverageProjectionRequired ||
        stagedFileCount > 0 ||
        allSpecs.length > 0 ||
        obsoleteSpecIds.size > 0 ||
        toRemove.length > 0
      let bulkStep = 0
      let searchRebuildStart: number | undefined
      const onBulkStep = (step: string): void => {
        if (step === 'search-indexes' && searchRebuildStart === undefined) {
          searchRebuildStart = performance.now()
        }
        bulkStep++
        progress(83 + Math.min(Math.round(bulkStep * 2), 13), 'Bulk loading', step)
      }
      const writeSession = this.store.beginBulkIndexSession({
        onProgress: onBulkStep,
        replaceCodeGraph: replacesWholeGeneration,
        rebuildSearchIndexes,
        ...(options.vcsRef === undefined ? {} : { vcsRef: options.vcsRef }),
        graphFingerprint: serializedFingerprintMap,
        indexedWorkspaces: [...indexedWorkspaceNames],
        clearGraphStaleLatch: true,
      })
      try {
        const persistenceStart = performance.now()
        if (coverageProjectionRequired || referenceFacts !== undefined) {
          if (writeSession.replaceSpecCoverage === undefined)
            throw new ScopedCoverageUnsupportedError()
          const ids = [...new Set(projectionSpecs.map((spec) => spec.specId))]
          for (let offset = 0; offset < Math.max(ids.length, 1); offset += BULK_FACT_CHUNK_SIZE) {
            await writeSession.replaceSpecCoverage(ids.slice(offset, offset + BULK_FACT_CHUNK_SIZE))
          }
        }
        await writeSession.removeFiles(toRemove)
        await writeSession.removeDocuments(toRemove)
        await writeSession.removeSpecs([...obsoleteSpecIds])
        for (const chunkFile of pass1ChunkFiles) {
          const staged = readFilesAndSymbolsStageChunk(stageDir, chunkFile)
          // Stream file content from disk in bounded mini-batches (CONTENT_PERSIST_BATCH_BYTES)
          let fileBatch: FileNode[] = []
          let fileBatchBytes = 0
          for (const meta of staged.files) {
            const absPath = absolutePaths.get(meta.path)
            let content: string | undefined
            if (absPath !== undefined) {
              try {
                content = readFileSync(absPath, 'utf-8')
              } catch (err) {
                diagnostics.push({
                  filePath: meta.path,
                  message: `Could not re-read file content during bulk persistence: ${String(err)}`,
                })
                content = ''
              }
            }
            const node = createFileNode({
              path: meta.path,
              projectRelativePath: meta.projectRelativePath,
              language: meta.language,
              contentHash: meta.contentHash,
              workspace: meta.workspace,
              category: meta.category,
              description: meta.description,
              ...(content !== undefined ? { content } : {}),
              namespace: meta.namespace,
              namespaceSeparator: meta.namespaceSeparator,
            })
            fileBatch.push(node)
            fileBatchBytes += content?.length ?? 0
            if (fileBatchBytes >= CONTENT_PERSIST_BATCH_BYTES) {
              await writeSession.writeFiles(fileBatch)
              fileBatch = []
              fileBatchBytes = 0
            }
          }
          if (fileBatch.length > 0) {
            await writeSession.writeFiles(fileBatch)
          }

          // Stream document content from disk in bounded mini-batches
          let docBatch: DocumentNode[] = []
          let docBatchBytes = 0
          for (const meta of staged.documents) {
            const absPath = absolutePaths.get(meta.path)
            let content = ''
            if (absPath !== undefined) {
              try {
                content = decodeTextualContent(readFileSync(absPath)) ?? ''
              } catch (err) {
                diagnostics.push({
                  filePath: meta.path,
                  message: `Could not re-read document content during bulk persistence: ${String(err)}`,
                })
              }
            }
            docBatch.push(
              createDocumentNode({
                path: meta.path,
                projectRelativePath: meta.projectRelativePath,
                contentHash: meta.contentHash,
                content,
                workspace: meta.workspace,
              }),
            )
            docBatchBytes += content.length
            if (docBatchBytes >= CONTENT_PERSIST_BATCH_BYTES) {
              await writeSession.writeDocuments(docBatch)
              docBatch = []
              docBatchBytes = 0
            }
          }
          if (docBatch.length > 0) {
            await writeSession.writeDocuments(docBatch)
          }

          const enrichedSymbols = staged.symbols.map((sym) => {
            const principal = resolvedPrincipalBySymbolId.get(sym.id)
            if (principal === undefined) return sym
            return {
              ...sym,
              returnPrincipalLogicalId: principal.logicalId,
              returnPrincipalRequiresUnwrap: principal.requiresUnwrap,
            }
          })
          await writeSession.writeSymbols(enrichedSymbols)
        }
        const stagedSpecCount = allSpecs.length
        // Stream specs in bounded mini-batches
        let specBatch: SpecNode[] = []
        let specBatchBytes = 0
        for (const spec of allSpecs) {
          specBatch.push(spec)
          specBatchBytes += spec.content.length
          if (
            specBatch.length >= BULK_FACT_CHUNK_SIZE ||
            specBatchBytes >= CONTENT_PERSIST_BATCH_BYTES
          ) {
            await writeSession.writeSpecs(specBatch)
            specBatch = []
            specBatchBytes = 0
          }
        }
        if (specBatch.length > 0) {
          await writeSession.writeSpecs(specBatch)
        }
        allSpecs.length = 0

        for (const chunkFile of pass2ChunkFiles) {
          const staged = readRelationsStageChunk(stageDir, chunkFile)
          await writeSession.writeRelations(staged.relations)
        }
        if (referenceFacts !== undefined) {
          // Stream referenceFacts in bounded chunks across the worker boundary
          const maxLen = Math.max(
            referenceFacts.logicalSymbols.length,
            referenceFacts.declarations.length,
            referenceFacts.publicBindings.length,
            referenceFacts.localBindings.length,
            referenceFacts.steps.length,
            referenceFacts.coverage.length,
            1,
          )
          for (let offset = 0; offset < maxLen; offset += BULK_FACT_CHUNK_SIZE) {
            const end = offset + BULK_FACT_CHUNK_SIZE
            await writeSession.writeReferenceFacts({
              logicalSymbols: referenceFacts.logicalSymbols.slice(offset, end),
              declarations: referenceFacts.declarations.slice(offset, end),
              publicBindings: referenceFacts.publicBindings.slice(offset, end),
              localBindings: referenceFacts.localBindings.slice(offset, end),
              steps: referenceFacts.steps.slice(offset, end),
              coverage: referenceFacts.coverage.slice(offset, end),
            })
          }
        }
        for (let offset = 0; offset < observations.length; offset += BULK_FACT_CHUNK_SIZE) {
          await writeSession.writeObservations(
            observations.slice(offset, offset + BULK_FACT_CHUNK_SIZE),
          )
        }
        const finalRelations = [
          ...specDependencyRelations,
          ...coverageProjection.relations,
          ...crossFileOverrides,
        ]
        for (let offset = 0; offset < finalRelations.length; offset += BULK_FACT_CHUNK_SIZE) {
          await writeSession.writeRelations(
            finalRelations.slice(offset, offset + BULK_FACT_CHUNK_SIZE),
          )
        }
        phaseMetrics.persistence.durationMs += performance.now() - persistenceStart
        phaseMetrics.persistence.count =
          stagedFileCount +
          stagedSymbolCount +
          stagedRelationCount +
          specDependencyRelations.length +
          coverageProjection.relations.length
        const commitStart = performance.now()
        await writeSession.commit()
        const commitEnd = performance.now()
        phaseMetrics.persistence.durationMs += (searchRebuildStart ?? commitEnd) - commitStart
        phaseMetrics.searchIndexRebuild.durationMs =
          searchRebuildStart === undefined ? 0 : commitEnd - searchRebuildStart
        phaseMetrics.searchIndexRebuild.count = rebuildSearchIndexes
          ? stagedFileCount + stagedSpecCount
          : 0
      } catch (error) {
        await writeSession.rollback().catch(() => {})
        throw error
      }

      Logger.debug(`[IndexCodeGraph] Bulk Load took ${Math.round(performance.now() - bulkStart)}ms`)
      Logger.debug(`[IndexCodeGraph] Total Run took ${Math.round(performance.now() - start)}ms`)

      progress(100, 'Done')

      const workspaces: WorkspaceIndexBreakdown[] = options.workspaces.map((ws) => {
        const breakdown = wsBreakdowns.get(ws.name)!
        return {
          name: ws.name,
          filesDiscovered: breakdown.filesDiscovered,
          filesIndexed: breakdown.filesIndexed,
          documentsIndexed: breakdown.documentsIndexed,
          filesSkipped: breakdown.filesSkipped,
          filesRemoved: breakdown.filesRemoved,
          specsDiscovered: breakdown.specsDiscovered,
          specsIndexed: breakdown.specsIndexed,
        }
      })

      if (wsBreakdowns.has('root')) {
        const breakdown = wsBreakdowns.get('root')!
        workspaces.push({
          name: 'root',
          filesDiscovered: breakdown.filesDiscovered,
          filesIndexed: breakdown.filesIndexed,
          documentsIndexed: breakdown.documentsIndexed,
          filesSkipped: breakdown.filesSkipped,
          filesRemoved: breakdown.filesRemoved,
          specsDiscovered: 0,
          specsIndexed: 0,
        })
      }

      const sortedLargestSkipped = [...sizeSkipped.values()]
        .sort((a, b) => b.sizeBytes - a.sizeBytes || compareCodeUnits(a.filePath, b.filePath))
        .slice(0, SIZE_SKIP_LIST_LIMIT)
      const sortedSizeExempt = [...sizeExempt.values()].sort(
        (a, b) => b.sizeBytes - a.sizeBytes || compareCodeUnits(a.filePath, b.filePath),
      )

      const overlaps: WorkspaceOverlap[] = []
      for (const [projectRelativePath, owners] of overlapOwners) {
        if (owners.length >= 2) overlaps.push({ projectRelativePath, workspaces: owners })
      }
      overlaps.sort((a, b) => compareCodeUnits(a.projectRelativePath, b.projectRelativePath))

      return {
        filesDiscovered: allDiscoveredPaths.length + sizeSkipped.size,
        filesIndexed: filesIndexed + documentsIndexed,
        documentsIndexed,
        filesRemoved: filesRemovedCount,
        filesSkipped: skippedFiles.length,
        filesSkippedForSize: sizeSkipped.size,
        largestSkippedForSize: sortedLargestSkipped,
        sizeExemptAnalysed: sortedSizeExempt,
        workspaceOverlaps: overlaps.slice(0, WORKSPACE_OVERLAP_LIST_LIMIT),
        workspaceOverlapCount: overlaps.length,
        specsDiscovered: totalSpecsToProcess,
        specsIndexed,
        errors: errors.filter(
          (error, index) =>
            errors.findIndex((other) => other.filePath === error.filePath) === index,
        ),
        diagnostics,
        duration: performance.now() - start,
        workspaces,
        vcsRef: options.vcsRef ?? null,
        graphFingerprint: serializedFingerprintMap,
        fullRebuild,
        fullRebuildReason,
        phaseMetrics,
        coverage: summarizeCoverage(referenceFacts?.coverage ?? [...coverageByFilePath.values()]),
        coverageDiagnostics: coverageProjection.diagnostics,
        logicalDiagnostics: session.getLogicalDiagnostics(),
        importDiagnostics: {
          total: [...importDiagnosticCounts.values()].reduce((sum, count) => sum + count, 0),
          byReason: Object.fromEntries(importDiagnosticCounts),
          samples: importDiagnosticSamples,
          externalPackageImports,
          adaptersWithoutPackageResolution: listDisabledAdapters(),
        } satisfies ImportDiagnosticSummary,
      }
    } finally {
      if (activeSession !== undefined) {
        closeParserResourceEpoch(activeSession.parserResources, (failure) =>
          Logger.debug(
            `[IndexCodeGraph] parser resource disposal failed while closing the run: ${failure.message}`,
          ),
        )
      }
      rmSync(stageDir, { recursive: true, force: true })
    }
  }

  /**
   * Builds a lightweight method-to-owner index from the extracted symbols in the session.
   * @param session - The indexing session.
   * @returns Owner-to-method mapping for languages with class-scoped methods.
   */
  private buildMethodOwnershipIndex(session: IndexSession): MethodOwnershipIndex {
    const methodsByOwnerId = new Map<string, Map<string, string[]>>()

    for (const filePath of session.getAllFilePaths()) {
      const fileSymbols = session.findSymbolsByFile(filePath)
      for (const symbol of fileSymbols) {
        if (symbol.kind !== SymbolKind.Method || !symbol.parentId) continue

        const methodsByName = methodsByOwnerId.get(symbol.parentId) ?? new Map<string, string[]>()
        const methodIds = methodsByName.get(symbol.name) ?? []
        methodIds.push(symbol.id)
        methodsByName.set(symbol.name, methodIds)
        methodsByOwnerId.set(symbol.parentId, methodsByName)
      }
    }

    return { methodsByOwnerId }
  }

  /**
   * Computes the transitive persisted-file closure whose derived facts can change.
   * @param seedFiles - New, changed, deleted, or conservative addition-candidate files.
   * @param visibleFiles - Files visible in the current discovery generation.
   * @param facts - Complete persisted reference snapshot.
   * @returns Visible affected files, including the supplied seeds when still present.
   */
  private async collectAffectedFileClosure(
    seedFiles: readonly string[],
    visibleFiles: ReadonlySet<string>,
    facts: ReferenceFactsWrite,
  ): Promise<Set<string>> {
    const affected = new Set(seedFiles.filter((filePath) => visibleFiles.has(filePath)))
    let frontier = [...new Set(seedFiles)]
    const publicOwnerById = new Map(
      facts.publicBindings.map((binding) => [binding.id, binding.surface]),
    )
    const localOwnerById = new Map(
      facts.localBindings.map((binding) => [binding.id, binding.filePath]),
    )
    const declarationFileBySymbolId = new Map<string, string>()
    const declarationIdsByFile = new Map<string, Set<string>>()
    for (const item of facts.declarations) {
      declarationFileBySymbolId.set(item.declaration.symbolId, item.declaration.location.filePath)
      const ids = declarationIdsByFile.get(item.declaration.location.filePath) ?? new Set<string>()
      ids.add(item.logicalSymbolId)
      ids.add(item.declaration.symbolId)
      declarationIdsByFile.set(item.declaration.location.filePath, ids)
    }
    const bindingIdsByFile = new Map<string, Set<string>>()
    for (const binding of facts.publicBindings) {
      const ids = bindingIdsByFile.get(binding.surface) ?? new Set<string>()
      ids.add(binding.id)
      bindingIdsByFile.set(binding.surface, ids)
    }
    for (const binding of facts.localBindings) {
      const ids = bindingIdsByFile.get(binding.filePath) ?? new Set<string>()
      ids.add(binding.id)
      bindingIdsByFile.set(binding.filePath, ids)
    }
    const reverseSteps = new Map<string, Set<string>>()
    for (const step of facts.steps) {
      const sources = reverseSteps.get(step.toId) ?? new Set<string>()
      sources.add(step.fromId)
      reverseSteps.set(step.toId, sources)
    }

    while (frontier.length > 0) {
      const next = new Set(await this.store.findDirectlyAffectedFiles(frontier))
      const changedReferenceIds = new Set<string>()
      for (const filePath of frontier) {
        for (const id of declarationIdsByFile.get(filePath) ?? []) changedReferenceIds.add(id)
        for (const id of bindingIdsByFile.get(filePath) ?? []) changedReferenceIds.add(id)
      }
      const referenceQueue = [...changedReferenceIds]
      for (let index = 0; index < referenceQueue.length; index++) {
        for (const sourceId of reverseSteps.get(referenceQueue[index]!) ?? []) {
          if (changedReferenceIds.has(sourceId)) continue
          changedReferenceIds.add(sourceId)
          referenceQueue.push(sourceId)
          const owner =
            publicOwnerById.get(sourceId) ??
            localOwnerById.get(sourceId) ??
            declarationFileBySymbolId.get(sourceId)
          if (owner !== undefined) next.add(owner)
        }
      }

      frontier = [...next]
        .filter((filePath) => visibleFiles.has(filePath) && !affected.has(filePath))
        .sort()
      for (const filePath of frontier) affected.add(filePath)
    }
    return affected
  }

  /**
   * Derives cross-file OVERRIDES relations from the current in-memory hierarchy.
   * @param hierarchyTargetsByType - Direct EXTENDS/IMPLEMENTS targets keyed by subtype.
   * @param ownershipIndex - Owner-to-method mapping.
   * @param seenOverrideKeys - Relations already identified by Pass 2.
   * @returns Additional relations to add.
   */
  private deriveCrossFileOverrideRelations(
    hierarchyTargetsByType: ReadonlyMap<string, ReadonlySet<string>>,
    ownershipIndex: MethodOwnershipIndex,
    seenOverrideKeys: Set<string>,
  ): Relation[] {
    const relations: Relation[] = []
    for (const [typeId, superTypeIds] of hierarchyTargetsByType) {
      const subMethods = ownershipIndex.methodsByOwnerId.get(typeId)
      if (subMethods === undefined) continue
      for (const superTypeId of superTypeIds) {
        const superMethods = ownershipIndex.methodsByOwnerId.get(superTypeId)
        if (superMethods === undefined) continue
        for (const [name, subMethodIds] of subMethods) {
          const superMethodIds = superMethods.get(name)
          if (superMethodIds === undefined || superMethodIds.length === 0) continue
          for (const superMethodId of superMethodIds) {
            for (const subId of subMethodIds) {
              const key = `${subId}:${RelationType.Overrides}:${superMethodId}`
              if (seenOverrideKeys.has(key)) continue
              relations.push(
                createRelation({
                  source: subId,
                  target: superMethodId,
                  type: RelationType.Overrides,
                }),
              )
              seenOverrideKeys.add(key)
            }
          }
        }
      }
    }

    return relations
  }
}

/**
 * No-op progress callback used as default when no onProgress handler is provided.
 */
function noop(): void {
  // intentionally empty
}
