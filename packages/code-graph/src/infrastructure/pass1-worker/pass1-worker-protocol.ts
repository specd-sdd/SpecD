import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Pass1ChunkFileInput } from '../../application/ports/pass1-chunk-analyzer.js'

/**
 * IPC command sent from the parent process to `pass1-worker-child`.
 */
export interface Pass1WorkerRunMessage {
  readonly type: 'run'
  readonly outputJsonlPath: string
  readonly files: readonly Pass1ChunkFileInput[]
}

/**
 * IPC notification sent from `pass1-worker-child` to the parent process.
 */
export type Pass1WorkerChildMessage =
  | {
      readonly type: 'progress'
      readonly prefixedPath: string
      readonly elapsedMs: number
    }
  | {
      readonly type: 'disposal-failed'
      readonly prefixedPath: string
      readonly message: string
    }
  | {
      readonly type: 'done'
      readonly processedCount: number
      readonly errorCount: number
    }
  | {
      readonly type: 'fatal'
      readonly message: string
    }

/**
 * Resolves the filesystem path to the `pass1-worker-child` entry point script.
 *
 * Checks compiled JavaScript (`dist/infrastructure/pass1-worker/pass1-worker-child.js`)
 * first for fast child-process startup, falling back to TypeScript source (`.ts`) when
 * running directly from source without a built `dist/` bundle.
 *
 * @param overridePath - Optional explicit absolute path to the worker script.
 * @returns Absolute filesystem path to the worker entry point.
 * @throws {Error} When `overridePath` is non-empty but not an absolute path.
 */
export function resolvePass1WorkerPath(overridePath?: string): string {
  const trimmed = overridePath?.trim()
  if (trimmed) {
    if (!isAbsolute(trimmed)) {
      throw new Error(`Invalid Pass 1 workerPath: expected absolute path, received ${trimmed}`)
    }
    return trimmed
  }

  const relativeCandidates = [
    // Running from src/infrastructure/pass1-worker in dev/vitest
    '../../../dist/infrastructure/pass1-worker/pass1-worker-child.js',
    // Running from dist/public.js or dist/index.js in production
    './infrastructure/pass1-worker/pass1-worker-child.js',
    './pass1-worker-child.js',
    '../infrastructure/pass1-worker/pass1-worker-child.js',
    // Fallback to TypeScript source when dist/ is absent
    './pass1-worker-child.ts',
    '../infrastructure/pass1-worker/pass1-worker-child.ts',
  ]

  for (const relativePath of relativeCandidates) {
    try {
      const candidatePath = fileURLToPath(new URL(relativePath, import.meta.url))
      if (existsSync(candidatePath)) {
        return candidatePath
      }
    } catch {
      // Ignore invalid URL candidates
    }
  }

  return fileURLToPath(new URL('./pass1-worker-child.js', import.meta.url))
}
