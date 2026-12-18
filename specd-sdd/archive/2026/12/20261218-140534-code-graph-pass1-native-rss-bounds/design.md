# Design: code-graph-pass1-native-rss-bounds

## Context & Goal

Even after eliminating JS heap and SQLite/FTS buffering (`code-graph-indexing-memory-bounds`), `graph index --force` spikes to ~3.2–3.5 GB native RSS during Pass 1 on repositories with only 7–11 MB of source code (GitHub issue #70). Empirical benchmarks proved two root causes:

1. `@ast-grep/napi` N-API finalizers (`Rust Drop`) do not run synchronously inside `global.gc()`; they run only when the event loop turns (`setImmediate`). Currently `IndexCodeGraph` calls `requestGarbageCollection()` per file, but yields `setImmediate` only every 50 files, accumulating 49 native trees in RSS (~1.7–4.4 GB). Yielding `setImmediate` on every file flattens peak `analyzeFile` RSS to ~700–830 MB and runs faster (~69–74s vs ~84s).
2. Native memory (~700–830 MB) remains resident until process exit (`malloc_zone_pressure_relief` returns 0 bytes; `worker_threads` leaves ~8 MB/round on parent). Only exiting a `child_process.fork` returns 100% of native RSS to the OS. Furthermore, `DEFAULT_CHUNK_BYTES = 20 MiB` puts an entire 10 MiB repository into a single chunk.

This design implements the complete two-layer native RSS bound:

- Per-file `await setImmediate` after `closeParserResourceEpoch(...)` whenever `registered > 0`.
- Bounded Pass 1 chunks (`DEFAULT_CHUNK_BYTES = 1 MiB`, `DEFAULT_CHUNK_MAX_FILES = 250`).
- Hexagonal application port `Pass1ChunkAnalyzer` + recyclable per-chunk `ChildProcessPass1ChunkAnalyzer` spawned with `--expose-gc`, streaming `FileAnalysisDraft` records as JSONL into `stageDir` and exiting upon chunk completion.
- Default injection in `CodeGraphProvider` with transparent in-process fallback for small chunks, custom adapters, and unit tests.

---

## Affected areas

### 1. `packages/code-graph/src/application/use-cases/index-code-graph.ts`

- **Constants**:
  - Change `DEFAULT_CHUNK_BYTES` from `20 * 1024 * 1024` to `1 * 1024 * 1024`.
  - Add `DEFAULT_CHUNK_MAX_FILES = 250`.
- **`groupIntoChunks`**:
  - Before: `function groupIntoChunks(files: Array<[string, string]>, budget: number, sizeLookup?: (absPath: string) => number | null | undefined): Array<Array<[string, string]>>`
  - After: `export function groupIntoChunks(files: Array<[string, string]>, budget: number, sizeLookup?: (absPath: string) => number | null | undefined, maxFiles: number = DEFAULT_CHUNK_MAX_FILES): Array<Array<[string, string]>>`
  - Flushes current chunk when `current.length > 0 && (currentBytes + size > budget || current.length >= maxFiles)`.
- **`IndexCodeGraph` constructor**:
  - Add optional 6th parameter `private readonly pass1ChunkAnalyzer?: Pass1ChunkAnalyzer`. Backward-compatible for all existing callers and unit tests.
- **`IndexCodeGraph.execute` Pass 1 loop**:
  - In-process path: capture `const closeResult = closeParserResourceEpoch(...)` in `finally`; when `closeResult.registered > 0`, always `await new Promise<void>((resolve) => setImmediate(resolve))` (instead of only every 50 files). Keep a periodic yield every 50 files for non-parser documents/skips so UI progress stays responsive.
  - Out-of-process path: for each chunk, partition entries into documents/binary (handled in-process) and code files with adapters. If `this.pass1ChunkAnalyzer !== undefined` and `this.pass1ChunkAnalyzer.canAnalyzeChunk(codeInputs)` returns `true`, delegate the chunk's code files to `await this.pass1ChunkAnalyzer.analyzeChunk(...)`, which writes per-file records to `join(stageDir, 'pass1-drafts-0000N.jsonl')`. Stream-read the JSONL file line-by-line via `readline.createInterface(createReadStream(...))`, register each file and analysis into `session`, emit progress/diagnostic events, populate `chunkFiles` / `chunkSymbols` / `chunkAnalyses`, and unlink the JSONL file in `finally`.
- **Risk assessment (`graph impact`)**: `CRITICAL` (52 direct dependents, 81 affected files across `code-graph`, `sdk`, `cli`) because `CodeGraphProvider` is the package facade; all public method signatures and persisted graph outputs remain 100% unchanged.

### 2. `packages/code-graph/src/composition/code-graph-provider.ts`

- Instantiate `new ChildProcessPass1ChunkAnalyzer()` (only when using the built-in adapter registry, or always since `canAnalyzeChunk` checks built-in language support and custom-adapter safety) and pass it as the 6th argument to `new IndexCodeGraph(...)`.
- When callers register custom adapters via `CodeGraphProvider` options, `ChildProcessPass1ChunkAnalyzer.canAnalyzeChunk` checks whether all chunk languages are in the built-in set AND no custom adapter overrides them (by passing a `customAdapterLanguages: ReadonlySet<string>` option or checking `adapter.constructor` identity against built-in adapters).

### 3. `packages/code-graph/package.json`

- Add `src/infrastructure/pass1-worker/pass1-worker-child.ts` to the `tsup` build command so `dist/infrastructure/pass1-worker/pass1-worker-child.js` is emitted alongside `sqlite-worker.js` and `isolated-index-worker-child.js`.

---

## New constructs

### 1. Application Port — `packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts`

```ts
import { type FileAnalysisDraft } from '../../domain/ports/language-adapter.js'

/** Input descriptor for a single code file to be analyzed in a Pass 1 chunk. */
export interface Pass1ChunkFileInput {
  readonly prefixedPath: string
  readonly absPath: string
  readonly relPath: string
  readonly language: string
  readonly workspaceName: string
  readonly codeRoot?: string | undefined
  readonly repoRoot?: string | undefined
  readonly existingHash?: string | undefined
}

/** Request payload passed to Pass1ChunkAnalyzer.analyzeChunk. */
export interface Pass1ChunkRequest {
  readonly chunkIndex: number
  readonly stageDir: string
  readonly outputJsonlPath: string
  readonly files: readonly Pass1ChunkFileInput[]
  readonly onFileProgress?: (prefixedPath: string, elapsedMs: number) => void
  readonly onResourceDisposalFailed?: (prefixedPath: string, message: string) => void
}

/** One JSONL line written by the Pass 1 chunk analyzer for a single file. */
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

/** Summary result returned after a Pass 1 chunk completes. */
export interface Pass1ChunkResult {
  readonly outputJsonlPath: string
  readonly processedCount: number
  readonly errorCount: number
}

/**
 * Application port for executing Pass 1 per-file AST analysis of a chunk
 * (e.g., in a recyclable child process so the OS reclaims native parser RSS).
 */
export abstract class Pass1ChunkAnalyzer {
  /**
   * Returns true if this analyzer should handle the given chunk's code files
   * (e.g., meets minimum file threshold and supports all requested languages).
   */
  abstract canAnalyzeChunk(
    files: readonly Pass1ChunkFileInput[],
    customAdapterLanguages: ReadonlySet<string>,
  ): boolean

  /**
   * Analyzes all code files in the chunk, streaming one Pass1DraftJsonlRecord per line
   * to `request.outputJsonlPath`.
   */
  abstract analyzeChunk(request: Pass1ChunkRequest): Promise<Pass1ChunkResult>
}
```

### 2. Worker Protocol & Path Resolver — `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-protocol.ts`

- Defines IPC message types between parent and `pass1-worker-child`:
  - Parent -> Child: `{ readonly type: 'run'; readonly outputJsonlPath: string; readonly files: readonly Pass1ChunkFileInput[] }`
  - Child -> Parent:
    - `{ readonly type: 'progress'; readonly prefixedPath: string; readonly elapsedMs: number }`
    - `{ readonly type: 'disposal-failed'; readonly prefixedPath: string; readonly message: string }`
    - `{ readonly type: 'done'; readonly processedCount: number; readonly errorCount: number }`
    - `{ readonly type: 'fatal'; readonly message: string }`
- Exports `resolvePass1WorkerPath(overridePath?: string): string` mirroring `resolveSqliteWorkerPath` (checking `../../../dist/infrastructure/pass1-worker/pass1-worker-child.js`, `./infrastructure/pass1-worker/pass1-worker-child.js`, `./pass1-worker-child.js`, and `.ts` fallback).

### 3. Recyclable Child Entry Point — `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`

- Built-in adapter registry (`TypeScriptLanguageAdapter`, `PythonLanguageAdapter`, `PhpLanguageAdapter`, `GoLanguageAdapter`).
- Receives `'run'` message over IPC.
- Opens an append/write stream (`createWriteStream(outputJsonlPath, { encoding: 'utf-8' })`) with backpressure handling (`if (!stream.write(line)) await once(stream, 'drain')`).
- For each `file` in `request.files`:
  1. Reads `file.absPath` as UTF-8, computes `contentHash = file.existingHash ?? computeContentHash(content)`.
  2. Creates a fresh lightweight `InMemoryIndexSession({ compactMemory: true })` (or minimal `IndexSession` with `InMemoryParserResourceScope`) for `adapter.analyzeFile(file.prefixedPath, content, { session, workspaceName, codeRoot, repoRoot })`.
  3. Writes `{ ok: true, prefixedPath, contentHash, draft, elapsedMs }` + `'\n'` to the JSONL stream (or `{ ok: false, prefixedPath, contentHash, error }` on catch).
  4. In `finally`: runs `closeParserResourceEpoch(session.parserResources, ...)` and, if `closeResult.registered > 0`, `await new Promise<void>((resolve) => setImmediate(resolve))` so `@ast-grep/napi` `Rust Drop` finalizers execute immediately.
  5. Sends `'progress'` IPC message.
- Closes and flushes the write stream, sends `'done'`, and exits (`process.exitCode = 0`) so the OS immediately reclaims 100% of native RSS.

### 4. Child-Process Adapter — `packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts`

- `export interface ChildProcessPass1ChunkAnalyzerOptions { readonly minFilesForWorker?: number; readonly workerPath?: string; readonly supportedLanguages?: ReadonlySet<string> }`
- Default `minFilesForWorker = 20`.
- Default `supportedLanguages = new Set(['typescript', 'javascript', 'python', 'php', 'go'])`.
- `canAnalyzeChunk(files, customAdapterLanguages)`: returns `files.length >= this.minFilesForWorker && files.every((f) => this.supportedLanguages.has(f.language) && !customAdapterLanguages.has(f.language))`.
- `analyzeChunk(request)`:
  - Resolves worker path via `resolvePass1WorkerPath(this.workerPath)`.
  - Builds `execArgv`: filters out any existing `--expose-gc` duplicate, adds `'--expose-gc'`, and adds `['--import', 'tsx']` if `workerScriptPath.endsWith('.ts')`.
  - Spawns `fork(workerScriptPath, [], { execArgv, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] })`.
  - Forwards `'progress'` and `'disposal-failed'` IPC messages to callbacks, collects stderr tail for diagnostics on unexpected exit, waits for `'done'` AND child `'exit'` (ensuring the OS process has actually terminated before resolving!), and rejects with a descriptive `Error` if the child crashes or exits non-zero.

---

## Approach & Execution Flow

1. **Discovery & chunking (`IndexCodeGraph.execute`)**:
   - Files are grouped via `groupIntoChunks(fileTuples, chunkBudget, sizeLookup, DEFAULT_CHUNK_MAX_FILES)` (default `1 MiB` and `250` files per chunk).
   - Detect `customAdapterLanguages`: compare each language's adapter in `this.registry` against the 4 built-in adapter classes (or check a registry helper / `isBuiltInAdapter`). Wait — to avoid importing concrete adapter classes into `application/` (hexagonal boundary!), `AdapterRegistry` in `infrastructure/tree-sitter/adapter-registry.ts` can expose `getCustomAdapterLanguages(): ReadonlySet<string>` (or `IndexCodeGraph` passes `this.customAdapterLanguages` injected from composition, defaulting to empty set when built-in!). Even cleaner: `CodeGraphProvider` knows which custom adapters were passed in `options.adapters` and passes `customAdapterLanguages` directly into `ChildProcessPass1ChunkAnalyzer` constructor! That way `application/` has **zero** imports from `infrastructure/`!
   - Let's double check that: YES! `Pass1ChunkAnalyzer.canAnalyzeChunk(files: readonly Pass1ChunkFileInput[]): boolean` doesn't even need a `customAdapterLanguages` parameter — `ChildProcessPass1ChunkAnalyzer` receives `excludedLanguages?: ReadonlySet<string>` at construction time in `CodeGraphProvider`! Super clean hexagonal boundary!
2. **Per-chunk Pass 1 execution**:
   - First, split the chunk's files into:
     - Binary / non-code documents (fast disk read + `decodeTextualContent` in-process -> `chunkDocuments` + coverage).
     - Code files (have an adapter in `this.registry`): build `Pass1ChunkFileInput[]`.
   - If `this.pass1ChunkAnalyzer?.canAnalyzeChunk(codeInputs)` is `true`:
     - Set `outputJsonlPath = join(stageDir, 'pass1-drafts-' + String(chunkIndex).padStart(5, '0') + '.jsonl')`.
     - `try { await this.pass1ChunkAnalyzer.analyzeChunk({ chunkIndex, stageDir, outputJsonlPath, files: codeInputs, ... })`
     - Stream-read `outputJsonlPath` line-by-line via `createInterface({ input: createReadStream(outputJsonlPath, { encoding: 'utf-8' }), crlfDelay: Infinity })`.
     - For each `Pass1DraftJsonlRecord`:
       - If `record.ok === false`: record error + `ParseFailed` coverage (identical to in-process catch).
       - If `record.ok === true`: run the exact same post-`analyzeFile` registration logic (extracted into a shared helper `ingestAnalyzedFileDraft(...)` so in-process and out-of-process share 100% identical registration, categorization, staging, and coverage code!).
     - `finally { rmSync(outputJsonlPath, { force: true }) }`.
   - Else (in-process path):
     - For each code file: read file, run `adapter.analyzeFile(...)`, call `ingestAnalyzedFileDraft(...)`, and in `finally` run `closeParserResourceEpoch(...)`; if `closeResult.registered > 0`, `await new Promise<void>((resolve) => setImmediate(resolve))`.
3. **Chunk staging**:
   - Write `pass1-meta-0000N.json` and `pass1-analysis-0000N.json` to `stageDir` as before.
4. **Pass 2 + Bulk Persistence + FTS**:
   - Completely unchanged!

---

## Error handling & Edge cases

- **Per-file parse error inside child process:** Caught per file, written as `{ ok: false, prefixedPath, contentHash, error }` to JSONL; parent records `IndexError` and `IndexCoverageStatus.ParseFailed` identically to in-process execution without aborting the chunk.
- **Child process crash / non-zero exit / OOM:** `ChildProcessPass1ChunkAnalyzer.analyzeChunk` rejects with a descriptive error including exit code/signal and captured stderr tail; `IndexCodeGraph` removes the partial JSONL file in `finally` and propagates the failure cleanly (no partial commit).
- **Empty chunk or all-document chunk:** `codeInputs.length === 0` -> `canAnalyzeChunk` returns `false`, no child process spawned.
- **Incremental run with 1–19 changed files:** Below `minFilesForWorker = 20` -> runs in-process with per-file `gc() + setImmediate` (zero fork startup overhead).
- **Custom language adapters registered in `CodeGraphProvider`:** `excludedLanguages` contains those languages -> `canAnalyzeChunk` returns `false` for any chunk containing them -> transparent in-process execution.
- **Windows compatibility:** `fork(...)` argument arrays, `node:path` `join`, `crlfDelay: Infinity` when reading JSONL, UTF-8 without BOM.

---

## Key decisions

- **Per-file `setImmediate` yield after `gc()` when `registered > 0`:** Confirmed empirically in issue #70 to cut peak `analyzeFile` RSS by >50% and reduce wall-clock time without changing parser library.
- **JSONL streaming file in `stageDir` instead of IPC message passing for drafts:** Avoids structured-clone / JSON-serialization memory spikes over Node IPC pipes for chunks with thousands of symbols.
- **`child_process.fork` with `--expose-gc` instead of `worker_threads`:** `worker_threads` does not return native RSS to the OS; `child_process.fork` guarantees 100% OS reclamation on exit and ensures `global.gc()` is always active inside the parser child.
- **`excludedLanguages` passed at composition time:** Keeps `application/` 100% free of `infrastructure/` imports per `default:_global/architecture`.

---

## Trade-offs

- **Fork startup overhead (~150–250 ms per chunk):** Negligible on a 250-file chunk (~10–15s parse time) and completely avoided on small incremental runs via `minFilesForWorker = 20`.
- **Peak RSS during a single chunk (~400–700 MB inside the child):** Bounded by both the 250-file / 1 MiB chunk cap and per-file `gc() + setImmediate`, and drops back to ~0 MB (child exited) between every chunk.

---

## Spec impact

- `code-graph:indexer` (modified): Additive/refinement changes to `Parser resource lifecycle` and new `Out-of-process Pass 1 chunk analysis`. All existing requirements remain intact.
- `code-graph:composition` (modified): Additive `Pass 1 chunk analyzer wiring` requirement. All public facade contracts and dependent specs (`sdk:run-index-project-graph`, `cli:graph-index`, `code-graph:isolated-index-worker`) remain fully compatible.

---

## Dependency map

```mermaid
graph LR
  CodeGraphProvider["CodeGraphProvider (composition)"] --> IndexCodeGraph["IndexCodeGraph (application)"]
  CodeGraphProvider --> ChildAnalyzer["ChildProcessPass1ChunkAnalyzer (infra)"]
  IndexCodeGraph --> Port["Pass1ChunkAnalyzer (application/ports)"]
  ChildAnalyzer -. implements .-> Port
  ChildAnalyzer --> WorkerChild["pass1-worker-child (infra)"]
  WorkerChild --> Adapters["Built-in LanguageAdapters (infra)"]
```

```
composition/code-graph-provider.ts
  ├── injects ChildProcessPass1ChunkAnalyzer ──▶ application/use-cases/index-code-graph.ts
  │                                                └── depends on application/ports/pass1-chunk-analyzer.ts
  └── infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts
        └── forks infrastructure/pass1-worker/pass1-worker-child.ts (--expose-gc)
              └── writes pass1-drafts-*.jsonl to stageDir & exits
```

---

## Documentation

- No standalone documentation files in `docs/` require updates; all new public/internal interfaces, classes, and functions MUST carry complete JSDoc comments per `default:_global/docs` and `default:_global/eslint`.

---

## Testing

### Automated tests (`packages/code-graph/test/application/use-cases/index-pass1-rss-bounds.spec.ts`)

1. **Chunking bounds (`groupIntoChunks`)**: Verifies 300 small files (< 1 MiB total) split into 2 chunks under `DEFAULT_CHUNK_MAX_FILES = 250`, and large files split under `1 MiB`.
2. **Per-file `setImmediate` yield on non-empty epoch close**: Uses a spy on `globalThis.setImmediate` with an adapter registering parser resources on 5 files -> asserts `setImmediate` is called on every file (at least 5 times), whereas an adapter registering 0 resources does not trigger per-file parser-drain yields.
3. **Out-of-process `ChildProcessPass1ChunkAnalyzer` execution & JSONL cleanup**: Runs `IndexCodeGraph` with `new ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })` on a multi-file fixture -> verifies `analyzeChunk` executes in a child process, temporary `pass1-drafts-*.jsonl` is cleaned up from `stageDir`, and per-file parse errors are captured cleanly.
4. **Small-chunk & custom-adapter fallback**: Verifies chunks below `minFilesForWorker` or containing an excluded/custom language execute in-process without spawning a child process.
5. **Exact graph-content equivalence (in-process vs out-of-process)**: Indexes a multi-workspace SQLite fixture once in-process and once via `ChildProcessPass1ChunkAnalyzer({ minFilesForWorker: 1 })` -> asserts identical `getAllFiles`, `getAllDocuments`, `findSymbols`, `getImporters`/`getImportees`, `getCallers`/`getCallees`, `getAllReferenceFacts`, `getStatistics` (excluding `lastIndexedAt`), and FTS search results.
6. **Composition & public barrel guard (`packages/code-graph/test/composition/code-graph-provider.spec.ts` or in `index-pass1-rss-bounds.spec.ts`)**: Verifies `createCodeGraphProvider` runs `index()` cleanly and `src/public.ts` does NOT export `ChildProcessPass1ChunkAnalyzer` or worker protocol symbols.

### Manual / E2E verification

- Run `node packages/cli/dist/index.js graph index --force` (with live RSS sampling) on this repository and on the sibling benchmark repository, verifying:
  - Peak RSS stays bounded in hundreds of MB (vs ~3.2–3.5 GB before) and drops between chunks.
  - Exact 15/15 SQLite table SHA-256 equivalence against the baseline graph.
