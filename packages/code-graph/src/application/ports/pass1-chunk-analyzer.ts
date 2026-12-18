import { type FileAnalysisDraft } from '../../domain/value-objects/file-analysis.js'

/**
 * Input descriptor for a single source file to be analyzed in a Pass 1 chunk.
 */
export interface Pass1ChunkFileInput {
  /** Workspace-prefixed canonical file path (e.g., `core:src/foo.ts`). */
  readonly prefixedPath: string
  /** Absolute filesystem path to read the file content from disk. */
  readonly absPath: string
  /** Workspace-relative portable path. */
  readonly relPath: string
  /** Resolved language identifier from the adapter registry. */
  readonly language: string
  /** Owning workspace name. */
  readonly workspaceName: string
  /** Absolute workspace code root, if available. */
  readonly codeRoot?: string | undefined
  /** Absolute VCS repository root for the workspace, if available. */
  readonly repoRoot?: string | undefined
  /** Precomputed content hash from discovery, if available. */
  readonly existingHash?: string | undefined
  /** File size in bytes on disk, if known from discovery. */
  readonly sizeBytes?: number | undefined
}

/**
 * Request payload passed to {@link Pass1ChunkAnalyzer.analyzeChunk}.
 */
export interface Pass1ChunkRequest {
  /** Zero-based chunk index within the current indexing run. */
  readonly chunkIndex: number
  /** Run-scoped staging directory where temporary JSONL files are written. */
  readonly stageDir: string
  /** Target path for the line-delimited JSON output file (`pass1-drafts-*.jsonl`). */
  readonly outputJsonlPath: string
  /** Code files to analyze in this chunk. */
  readonly files: readonly Pass1ChunkFileInput[]
  /** Optional progress callback invoked after each analyzed file. */
  readonly onFileProgress?: ((prefixedPath: string, elapsedMs: number) => void) | undefined
  /** Optional callback invoked when a parser resource disposal fails in the worker. */
  readonly onResourceDisposalFailed?: ((prefixedPath: string, message: string) => void) | undefined
}

/**
 * Single line-delimited JSON record emitted by a Pass 1 chunk analyzer.
 */
export type Pass1DraftJsonlRecord =
  | {
      readonly ok: true
      readonly prefixedPath: string
      readonly contentHash: string
      readonly draft: FileAnalysisDraft
      readonly elapsedMs: number
    }
  | {
      readonly ok: false
      readonly prefixedPath: string
      readonly contentHash?: string | undefined
      readonly error: string
    }

/**
 * Summary result returned after a Pass 1 chunk completes.
 */
export interface Pass1ChunkResult {
  /** Path to the written JSONL file containing one record per input file. */
  readonly outputJsonlPath: string
  /** Total number of files processed in the chunk. */
  readonly processedCount: number
  /** Number of files that failed to parse or analyze in the chunk. */
  readonly errorCount: number
}

/**
 * Application port for executing Pass 1 per-file AST analysis of a chunk
 * (for example, in a recyclable child process so the OS reclaims native parser RSS).
 */
export abstract class Pass1ChunkAnalyzer {
  /**
   * Returns whether this analyzer should handle the given chunk's code files
   * (for example, meeting a minimum file threshold and supporting all languages).
   *
   * @param files - Code files scheduled for Pass 1 analysis in this chunk.
   * @returns `true` if the chunk should be delegated to {@link analyzeChunk}.
   */
  abstract canAnalyzeChunk(files: readonly Pass1ChunkFileInput[]): boolean

  /**
   * Analyzes all code files in the chunk, streaming one {@link Pass1DraftJsonlRecord}
   * per line to `request.outputJsonlPath`.
   *
   * @param request - Chunk inputs, output JSONL path, and optional callbacks.
   * @returns Summary counts once the chunk completes and any worker process has exited.
   */
  abstract analyzeChunk(request: Pass1ChunkRequest): Promise<Pass1ChunkResult>
}

const TWO_GIB_BYTES = 2 * 1024 * 1024 * 1024
const MAX_DEFAULT_PASS1_CONCURRENCY = 4

/**
 * Computes the default CPU- and RAM-aware concurrency limit for parallel Pass 1 chunk workers.
 *
 * Reserves one logical CPU for the parent/SQLite/OS, caps parallelism at 4 to avoid
 * excessive aggregate native RSS, and bounds worker count by 1 worker per 2 GiB of host RAM.
 *
 * @param availableParallelism - Logical CPU count available to the process (e.g. `os.availableParallelism()`).
 * @param totalMemBytes - Total host memory in bytes (e.g. `os.totalmem()`).
 * @returns Worker concurrency clamped to `[1, 4]`.
 */
export function resolveDefaultPass1Concurrency(
  availableParallelism: number,
  totalMemBytes: number,
): number {
  const safeCpus = Number.isFinite(availableParallelism) ? Math.floor(availableParallelism) : 1
  const safeMem =
    Number.isFinite(totalMemBytes) && totalMemBytes > 0 ? totalMemBytes : TWO_GIB_BYTES
  const cpuBound = Math.max(1, Math.min(MAX_DEFAULT_PASS1_CONCURRENCY, safeCpus - 1))
  const ramBound = Math.max(1, Math.floor(safeMem / TWO_GIB_BYTES))
  return Math.min(cpuBound, ramBound)
}
