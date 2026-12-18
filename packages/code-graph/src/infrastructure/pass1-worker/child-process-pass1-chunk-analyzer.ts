import { fork } from 'node:child_process'
import {
  Pass1ChunkAnalyzer,
  type Pass1ChunkFileInput,
  type Pass1ChunkRequest,
  type Pass1ChunkResult,
} from '../../application/ports/pass1-chunk-analyzer.js'
import {
  resolvePass1WorkerPath,
  type Pass1WorkerChildMessage,
  type Pass1WorkerRunMessage,
} from './pass1-worker-protocol.js'

const DEFAULT_MIN_FILES_FOR_WORKER = 20

const DEFAULT_MIN_BYTES_FOR_WORKER = 256 * 1024

const DEFAULT_BUILTIN_LANGUAGES: ReadonlySet<string> = new Set([
  'typescript',
  'javascript',
  'python',
  'php',
  'go',
])

/**
 * Configuration options for {@link ChildProcessPass1ChunkAnalyzer}.
 */
export interface ChildProcessPass1ChunkAnalyzerOptions {
  /** Minimum number of code files in a chunk required to spawn a child process (default: 20). */
  readonly minFilesForWorker?: number | undefined
  /** Minimum total source bytes in a chunk to spawn a child process even with fewer files (default: 256 KiB). */
  readonly minBytesForWorker?: number | undefined
  /** Optional explicit absolute path to the worker entry point script. */
  readonly workerPath?: string | undefined
  /** Built-in languages supported by the worker process. */
  readonly supportedLanguages?: ReadonlySet<string> | undefined
  /** Languages overridden by custom adapters that must stay in-process. */
  readonly excludedLanguages?: ReadonlySet<string> | undefined
}

/**
 * Infrastructure adapter that executes Pass 1 chunk analysis inside a short-lived
 * Node child process spawned with `--expose-gc`.
 *
 * Exiting the child process at the end of every chunk returns 100% of native
 * `@ast-grep/napi` RSS to the operating system.
 */
export class ChildProcessPass1ChunkAnalyzer extends Pass1ChunkAnalyzer {
  private readonly minFilesForWorker: number
  private readonly minBytesForWorker: number
  private readonly workerPath: string | undefined
  private readonly supportedLanguages: ReadonlySet<string>
  private readonly excludedLanguages: ReadonlySet<string>

  /**
   * Creates a new child-process Pass 1 chunk analyzer.
   *
   * @param options - Optional thresholds, worker path override, and language filters.
   */
  constructor(options?: ChildProcessPass1ChunkAnalyzerOptions) {
    super()
    this.minFilesForWorker = options?.minFilesForWorker ?? DEFAULT_MIN_FILES_FOR_WORKER
    this.minBytesForWorker = options?.minBytesForWorker ?? DEFAULT_MIN_BYTES_FOR_WORKER
    this.workerPath = options?.workerPath
    this.supportedLanguages = options?.supportedLanguages ?? DEFAULT_BUILTIN_LANGUAGES
    this.excludedLanguages = options?.excludedLanguages ?? new Set<string>()
  }

  /**
   * Returns `true` when the chunk meets either the minimum file count or minimum byte
   * threshold and every file's language is supported by the built-in worker without a
   * custom adapter override.
   *
   * @param files - Code files scheduled in the chunk.
   * @returns Whether to delegate the chunk to a recyclable child process.
   */
  canAnalyzeChunk(files: readonly Pass1ChunkFileInput[]): boolean {
    if (files.length === 0) {
      return false
    }
    let totalBytes = 0
    for (const file of files) {
      totalBytes += file.sizeBytes ?? 0
    }
    if (files.length < this.minFilesForWorker && totalBytes < this.minBytesForWorker) {
      return false
    }
    return files.every(
      (file) =>
        this.supportedLanguages.has(file.language) && !this.excludedLanguages.has(file.language),
    )
  }

  /**
   * Spawns a recyclable `--expose-gc` child process to analyze the chunk, streams
   * per-file drafts to `request.outputJsonlPath`, and waits for the child process
   * to exit completely before resolving.
   *
   * @param request - Chunk files, output JSONL path, and optional callbacks.
   * @returns Summary counts once the child process has exited cleanly.
   */
  async analyzeChunk(request: Pass1ChunkRequest): Promise<Pass1ChunkResult> {
    const workerScriptPath = resolvePass1WorkerPath(this.workerPath)
    const isTs = workerScriptPath.endsWith('.ts')
    const execArgv = [
      ...process.execArgv.filter((arg) => arg !== '--expose-gc'),
      '--expose-gc',
      ...(isTs ? ['--import', 'tsx'] : []),
    ]

    return new Promise<Pass1ChunkResult>((resolve, reject) => {
      const child = fork(workerScriptPath, [], {
        execArgv,
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      })

      let stderrTail = ''
      let doneResult: Pass1ChunkResult | undefined
      let fatalError: string | undefined
      let settled = false

      const finishReject = (error: Error): void => {
        if (settled) return
        settled = true
        reject(error)
      }

      const finishResolve = (result: Pass1ChunkResult): void => {
        if (settled) return
        settled = true
        resolve(result)
      }

      child.stderr?.setEncoding('utf-8')
      child.stderr?.on('data', (chunk: string) => {
        stderrTail = (stderrTail + chunk).slice(-4096)
      })

      child.on('message', (raw: unknown) => {
        const message = raw as Pass1WorkerChildMessage | undefined
        if (!message) return
        switch (message.type) {
          case 'progress':
            request.onFileProgress?.(message.prefixedPath, message.elapsedMs)
            break
          case 'disposal-failed':
            request.onResourceDisposalFailed?.(message.prefixedPath, message.message)
            break
          case 'done':
            doneResult = {
              outputJsonlPath: request.outputJsonlPath,
              processedCount: message.processedCount,
              errorCount: message.errorCount,
            }
            break
          case 'fatal':
            fatalError = message.message
            break
        }
      })

      child.on('error', (error: Error) => {
        finishReject(
          new Error(
            `Pass 1 worker process failed to start for chunk ${String(request.chunkIndex)}: ${error.message}`,
          ),
        )
      })

      child.on('exit', (code: number | null, signal: NodeJS.Signals | null) => {
        if (fatalError !== undefined) {
          finishReject(
            new Error(
              `Pass 1 worker fatal error in chunk ${String(request.chunkIndex)}: ${fatalError}`,
            ),
          )
          return
        }
        if (code !== 0 || doneResult === undefined) {
          const detail = stderrTail.trim()
          finishReject(
            new Error(
              `Pass 1 worker exited unexpectedly for chunk ${String(request.chunkIndex)} (code=${String(code)}, signal=${String(signal)})${detail ? `: ${detail}` : ''}`,
            ),
          )
          return
        }
        finishResolve(doneResult)
      })

      const runMessage: Pass1WorkerRunMessage = {
        type: 'run',
        outputJsonlPath: request.outputJsonlPath,
        files: request.files,
      }
      child.send(runMessage)
    })
  }
}
