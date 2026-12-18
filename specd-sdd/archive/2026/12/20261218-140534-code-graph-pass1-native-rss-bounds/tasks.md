# Tasks: code-graph-pass1-native-rss-bounds

## 1. Application Port & Chunking Bounds

- [x] 1.1 Define `Pass1ChunkAnalyzer` application port and JSONL record types
      `packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts`: `Pass1ChunkAnalyzer`, `Pass1ChunkFileInput`, `Pass1ChunkRequest`, `Pass1DraftJsonlRecord`, `Pass1ChunkResult` — create pure abstract port in `application/ports/` with zero I/O and complete JSDoc
      Approach: declare `abstract canAnalyzeChunk(files)` and `abstract analyzeChunk(request)` matching `design.md` signatures
      (Req: Out-of-process Pass 1 chunk analysis)
- [x] 1.2 Bound Pass 1 chunking by both byte budget (1 MiB) and file count (250)
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `DEFAULT_CHUNK_BYTES`, `DEFAULT_CHUNK_MAX_FILES`, `groupIntoChunks` — lower default chunk budget to `1 * 1024 * 1024`, add `maxFiles = 250` parameter, and export `groupIntoChunks`
      Approach: flush current chunk when `current.length > 0 && (currentBytes + size > budget || current.length >= maxFiles)`
      (Req: Out-of-process Pass 1 chunk analysis)

## 2. Per-File Event-Loop Yield & Pass 1 Port Integration

- [x] 2.1 Yield event loop (`setImmediate`) on every non-empty parser epoch close
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `IndexCodeGraph.execute` — capture `closeResult = closeParserResourceEpoch(...)` in Pass 1 `finally` and `await new Promise<void>((r) => setImmediate(r))` whenever `closeResult.registered > 0`
      Approach: keep periodic yield every 50 files only for non-parser documents/skips; drain N-API finalizers immediately after every parsed file
      (Req: Parser resource lifecycle)
- [x] 2.2 Inject optional `Pass1ChunkAnalyzer` into `IndexCodeGraph` and stream-ingest JSONL drafts
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `IndexCodeGraph` constructor & Pass 1 chunk loop — accept optional 6th parameter `pass1ChunkAnalyzer?: Pass1ChunkAnalyzer`, extract shared `ingestAnalyzedFileDraft` helper, delegate qualifying chunks to `analyzeChunk`, stream-read `pass1-drafts-*.jsonl` via `readline` + `createReadStream`, and delete JSONL in `finally`
      Approach: handle documents/binary in-process, delegate code files when `canAnalyzeChunk(codeInputs)` is true, fall back transparently in-process otherwise
      (Req: Out-of-process Pass 1 chunk analysis)

## 3. Recyclable Child-Process Pass 1 Worker

- [x] 3.1 Create Pass 1 worker protocol and script path resolver
      `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-protocol.ts`: IPC message types and `resolvePass1WorkerPath` — define typed parent/child IPC contracts and compiled/TS path resolution
      Approach: mirror `resolveSqliteWorkerPath` candidate resolution (`dist/` preferred, `.ts` fallback)
      (Req: Out-of-process Pass 1 chunk analysis)
- [x] 3.2 Implement recyclable `pass1-worker-child.ts` entry point
      `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`: child main loop — load built-in adapters (TS, Python, PHP, Go), analyze each file with a fresh `InMemoryIndexSession({ compactMemory: true })`, close parser epoch with `gc() + await setImmediate`, stream JSONL lines with backpressure handling, send `'done'`, and exit cleanly
      Approach: catch per-file errors into `{ ok: false, ... }` JSONL records; send `'progress'` and `'disposal-failed'` IPC notifications
      (Req: Out-of-process Pass 1 chunk analysis, Parser resource lifecycle)
- [x] 3.3 Implement `ChildProcessPass1ChunkAnalyzer` infrastructure adapter
      `packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts`: `ChildProcessPass1ChunkAnalyzer` — fork `pass1-worker-child` with `--expose-gc` in `execArgv` (and `--import tsx` for `.ts`), enforce `minFilesForWorker = 20` and `excludedLanguages`, wait for both `'done'` and child `'exit'`, and reject cleanly on crash/non-zero exit
      Approach: pass `windowsHide: true` and `stdio: ['ignore', 'ignore', 'pipe', 'ipc']`
      (Req: Out-of-process Pass 1 chunk analysis)
- [x] 3.4 Add `pass1-worker-child.ts` to `@specd/code-graph` build entrypoints
      `packages/code-graph/package.json`: `scripts.build` — add `src/infrastructure/pass1-worker/pass1-worker-child.ts` to `tsup` command
      Approach: emit `dist/infrastructure/pass1-worker/pass1-worker-child.js` alongside existing worker entrypoints
      (Req: Out-of-process Pass 1 chunk analysis)

## 4. Composition Wiring

- [x] 4.1 Wire `ChildProcessPass1ChunkAnalyzer` in `CodeGraphProvider`
      `packages/code-graph/src/composition/code-graph-provider.ts`: `CodeGraphProvider` — instantiate `ChildProcessPass1ChunkAnalyzer` (excluding any custom adapter languages passed via options) and inject it into `IndexCodeGraph`
      Approach: keep concrete worker adapter internal; do not export from `src/public.ts`
      (Req: Pass 1 chunk analyzer wiring)

## 5. Tests & Verification

- [x] 5.1 Add unit and integration tests for Pass 1 RSS bounds and out-of-process equivalence
      `packages/code-graph/test/application/use-cases/index-pass1-rss-bounds.spec.ts`: cover `groupIntoChunks` file/byte caps, per-file `setImmediate` yield on non-empty epoch close, `ChildProcessPass1ChunkAnalyzer` execution + JSONL cleanup + per-file error handling, small-chunk/custom-adapter fallback, exact SQLite graph-content equivalence (in-process vs out-of-process), and public barrel non-export guard
      Approach: use real `SQLiteGraphStore` in `os.tmpdir()` cleaned up in `afterEach`, and `vi.spyOn(globalThis, 'setImmediate')` for per-file yield verification
      (Req: Parser resource lifecycle, Out-of-process Pass 1 chunk analysis, Pass 1 chunk analyzer wiring)
- [x] 5.2 Build, run quality gates, and benchmark live RSS + table equivalence
      Run `pnpm --filter @specd/code-graph build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, and benchmark `graph index --force` RSS and 15/15 SQLite table SHA-256 equivalence against baseline
      Approach: verify peak RSS stays in hundreds of MB and returns between chunks with 0 table diffs
      (Req: Out-of-process Pass 1 chunk analysis)
