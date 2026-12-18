import { createWriteStream, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'
import { AdapterRegistry } from '../tree-sitter/adapter-registry.js'
import { TypeScriptLanguageAdapter } from '../tree-sitter/typescript-language-adapter.js'
import { PythonLanguageAdapter } from '../tree-sitter/python-language-adapter.js'
import { GoLanguageAdapter } from '../tree-sitter/go-language-adapter.js'
import { PhpLanguageAdapter } from '../tree-sitter/php-language-adapter.js'
import { InMemoryIndexSession } from '../../application/use-cases/in-memory-index-session.js'
import { computeContentHash } from '../../application/use-cases/compute-content-hash.js'
import { requestGarbageCollection } from '../../application/services/request-garbage-collection.js'
import { type Pass1DraftJsonlRecord } from '../../application/ports/pass1-chunk-analyzer.js'
import {
  type Pass1WorkerChildMessage,
  type Pass1WorkerRunMessage,
} from './pass1-worker-protocol.js'
import { shouldTriggerAdaptiveGc } from './adaptive-gc-policy.js'

/**
 * Sends a typed IPC message back to the parent process if the IPC channel is open.
 *
 * @param message - Worker message payload.
 */
function sendIpc(message: Pass1WorkerChildMessage): void {
  if (typeof process.send === 'function' && process.connected) {
    process.send(message)
  }
}

/**
 * Executes Pass 1 AST analysis for one chunk inside a recyclable child process,
 * streaming one {@link Pass1DraftJsonlRecord} per line to `msg.outputJsonlPath`.
 *
 * Always closes the parser-resource scope after every file to drop JS references
 * immediately, while invoking `global.gc()` + `setImmediate` adaptively once
 * the accumulated or single-file byte threshold in {@link shouldTriggerAdaptiveGc} is met.
 *
 * @param msg - Run payload specifying target JSONL file and chunk file descriptors.
 */
async function handleRun(msg: Pass1WorkerRunMessage): Promise<void> {
  const registry = new AdapterRegistry()
  registry.register(new TypeScriptLanguageAdapter())
  registry.register(new PythonLanguageAdapter())
  registry.register(new GoLanguageAdapter())
  registry.register(new PhpLanguageAdapter())

  mkdirSync(dirname(msg.outputJsonlPath), { recursive: true })
  const stream = createWriteStream(msg.outputJsonlPath, { encoding: 'utf-8' })
  const session = new InMemoryIndexSession({ compactMemory: true })
  let processedCount = 0
  let errorCount = 0
  let bytesSinceLastGc = 0

  try {
    for (const file of msg.files) {
      const fileStart = performance.now()
      let fileBytes = 0
      let record: Pass1DraftJsonlRecord
      try {
        const adapter = registry.getAdapterForFile(file.relPath)
        if (!adapter) {
          throw new Error(`No built-in language adapter registered for ${file.relPath}`)
        }
        const content = readFileSync(file.absPath, 'utf-8')
        fileBytes = Buffer.byteLength(content, 'utf-8')
        const contentHash = file.existingHash ?? computeContentHash(content)
        const draft = adapter.analyzeFile(file.prefixedPath, content, {
          session,
          workspaceName: file.workspaceName,
          ...(file.codeRoot !== undefined ? { codeRoot: file.codeRoot } : {}),
          ...(file.repoRoot !== undefined ? { repoRoot: file.repoRoot } : {}),
        })
        record = {
          ok: true,
          prefixedPath: file.prefixedPath,
          contentHash,
          draft,
          elapsedMs: performance.now() - fileStart,
        }
      } catch (error: unknown) {
        errorCount++
        record = {
          ok: false,
          prefixedPath: file.prefixedPath,
          ...(file.existingHash !== undefined ? { contentHash: file.existingHash } : {}),
          error: String(error),
        }
      } finally {
        const closeResult = session.parserResources.close()
        for (const failure of closeResult.failures) {
          sendIpc({
            type: 'disposal-failed',
            prefixedPath: file.prefixedPath,
            message: failure.message,
          })
        }
        if (closeResult.registered > 0) {
          bytesSinceLastGc += fileBytes
          if (shouldTriggerAdaptiveGc(bytesSinceLastGc, fileBytes)) {
            requestGarbageCollection()
            await new Promise<void>((resolve) => globalThis.setImmediate(resolve))
            bytesSinceLastGc = 0
          }
        }
      }

      const line = `${JSON.stringify(record)}\n`
      if (!stream.write(line)) {
        await once(stream, 'drain')
      }
      processedCount++
      sendIpc({
        type: 'progress',
        prefixedPath: file.prefixedPath,
        elapsedMs: performance.now() - fileStart,
      })
    }

    stream.end()
    await once(stream, 'finish')
    sendIpc({ type: 'done', processedCount, errorCount })
  } catch (error: unknown) {
    stream.destroy()
    sendIpc({ type: 'fatal', message: error instanceof Error ? error.message : String(error) })
    process.exitCode = 1
  } finally {
    if (process.connected) {
      process.disconnect()
    }
  }
}

process.once('message', (raw: unknown) => {
  const message = raw as Pass1WorkerRunMessage | undefined
  if (message?.type !== 'run') {
    sendIpc({ type: 'fatal', message: 'Invalid Pass 1 worker startup message' })
    process.exitCode = 1
    if (process.connected) {
      process.disconnect()
    }
    return
  }
  void handleRun(message)
})
