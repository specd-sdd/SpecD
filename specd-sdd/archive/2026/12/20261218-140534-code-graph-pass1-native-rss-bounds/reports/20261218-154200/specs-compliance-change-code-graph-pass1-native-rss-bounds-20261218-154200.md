# Specs Compliance Report — `code-graph-pass1-native-rss-bounds`

- **Target**: Change `code-graph-pass1-native-rss-bounds`
- **Timestamp**: `20261218-154200`
- **Scope**: `code-graph:indexer`, `code-graph:composition`
- **Global Specs Checked**: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Mode**: Read-only compliance audit (`full` verification)

---

## Executive Summary

| Metric                              |           Count            |
| :---------------------------------- | :------------------------: |
| Audited Specs                       |             2              |
| Global Specs Checked                |             6              |
| Requirements Audited (new/modified) |      3 (3 Compliant)       |
| Verification Scenarios              |         7 (7 PASS)         |
| Discrepancies — High                |             0              |
| Discrepancies — Medium              |             1              |
| Discrepancies — Low                 |             4              |
| **Total Discrepancies**             |           **5**            |
| Missing Test Areas                  |             3              |
| Implementation Links                | 6 (13/13 symbols resolved) |

---

## Detailed Findings

# Partial Compliance Report — `code-graph`

- **Change:** `code-graph-pass1-native-rss-bounds`
- **Specs Audited:** `code-graph:indexer`, `code-graph:composition`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`
- **Automated Checks:**
  - `pnpm --filter @specd/code-graph lint`: PASS (0 errors, 0 warnings)
  - `pnpm --filter @specd/code-graph typecheck`: PASS (0 errors)
  - `pnpm --filter @specd/code-graph exec vitest run test/application/use-cases/index-pass1-rss-bounds.spec.ts`: PASS (5/5 tests)
  - `node packages/cli/dist/index.js changes implementation list code-graph-pass1-native-rss-bounds`: PASS (6 implementation links, 13/13 symbols resolved)

---

## Requirements Summary

| Spec                     | Requirement                                                                                                                                                                                                 | Delta Op   | Status    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------- |
| `code-graph:indexer`     | Parser resource lifecycle (per-file `setImmediate` yield after GC when `registered > 0`)                                                                                                                    | `modified` | Compliant |
| `code-graph:indexer`     | Out-of-process Pass 1 chunk analysis (`Pass1ChunkAnalyzer` port, bounded 1 MiB / 250-file chunks, `--expose-gc` child worker, JSONL streaming & `finally` cleanup, transparent fallback, exact equivalence) | `added`    | Compliant |
| `code-graph:composition` | Pass 1 chunk analyzer wiring (`createCodeGraphProvider` default injection, internal `infrastructure/pass1-worker/` placement, non-export from `src/public.ts`)                                              | `added`    | Compliant |

---

## Implementation Status

All 6 implementation links declared in the change manifest resolve cleanly against the fresh code graph:

1. **`packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts`** (`code-graph:indexer`)
   - Exports `abstract class Pass1ChunkAnalyzer` with explicit methods `canAnalyzeChunk(files)` and `analyzeChunk(request)`, plus `Pass1ChunkFileInput`, `Pass1ChunkRequest`, `Pass1DraftJsonlRecord`, and `Pass1ChunkResult`.
   - Zero imports from `infrastructure/` or `composition/`.
2. **`packages/code-graph/src/application/use-cases/index-code-graph.ts`** (`code-graph:indexer`)
   - Enforces `DEFAULT_CHUNK_BYTES = 1 * 1024 * 1024` (1 MiB) and `DEFAULT_CHUNK_MAX_FILES = 250` in exported `groupIntoChunks(...)`.
   - Accepts optional 6th constructor parameter `pass1ChunkAnalyzer?: Pass1ChunkAnalyzer`.
   - Partitions chunk entries into non-code documents and code files; delegates qualifying code chunks to `pass1ChunkAnalyzer.analyzeChunk(...)`, streams `pass1-drafts-*.jsonl` via `readline.createInterface` + `createReadStream` (`crlfDelay: Infinity`), ingests drafts via shared `ingestCodeFileDraft(...)`, and unlinks the JSONL file in `finally`.
   - In-process path runs `closeParserResourceEpoch(...)` in `finally` and awaits `setImmediate` on every file where `closeResult.registered > 0` (retaining periodic 50-file yield when `registered === 0`).
3. **`packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-protocol.ts`** (`code-graph:indexer`)
   - Defines `Pass1WorkerRunMessage`, `Pass1WorkerChildMessage`, and `resolvePass1WorkerPath(...)` using `fileURLToPath(new URL(..., import.meta.url))` with compiled `.js` preference and `.ts` fallback.
4. **`packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`** (`code-graph:indexer`)
   - Registers the 4 built-in adapters (`TypeScriptLanguageAdapter`, `PythonLanguageAdapter`, `GoLanguageAdapter`, `PhpLanguageAdapter`).
   - Streams `Pass1DraftJsonlRecord` records (UTF-8, `\n`) with drain backpressure handling, runs `closeParserResourceEpoch(...)` + `setImmediate` when `registered > 0` in `finally` per file, sends IPC `progress`/`disposal-failed`/`done`/`fatal`, and disconnects IPC so the child exits cleanly.
   - Included in all `tsup` build scripts in `packages/code-graph/package.json`.
5. **`packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts`** (`code-graph:indexer`)
   - Implements `Pass1ChunkAnalyzer` with `DEFAULT_MIN_FILES_FOR_WORKER = 20`, `DEFAULT_MIN_BYTES_FOR_WORKER = 256 * 1024`, `DEFAULT_BUILTIN_LANGUAGES` (`typescript`, `javascript`, `python`, `php`, `go`), and `excludedLanguages`.
   - Deduplicates and injects `--expose-gc` (plus `--import tsx` for `.ts` fallback) into `execArgv`, forks `pass1-worker-child`, captures stderr tail, and resolves only after both `'done'` IPC and child `'exit'` with `code === 0`.
6. **`packages/code-graph/src/composition/create-code-graph-provider.ts`** (`code-graph:composition`)
   - Collects `customAdapterLanguages` from `graphOptions?.adapters`, instantiates `new ChildProcessPass1ChunkAnalyzer({ excludedLanguages: customAdapterLanguages })`, and injects it into `new IndexCodeGraph(...)`.
   - Public barrel `packages/code-graph/src/public.ts` does not export `ChildProcessPass1ChunkAnalyzer`, protocol types, `resolvePass1WorkerPath`, or `pass1-worker-child`.

---

## Discrepancies

### High

_None._

### Medium

1. **Missing verification test for `code-graph:composition` default wiring scenario** (`packages/code-graph/test/application/use-cases/index-pass1-rss-bounds.spec.ts`, `packages/code-graph/test/composition/code-graph-provider.spec.ts`)
   - `code-graph:composition` `verify.md.delta.yaml` (`Scenario: CodeGraphProvider wires ChildProcessPass1ChunkAnalyzer by default`) and `design.md` (Testing item 6) require verifying that `createCodeGraphProvider(...)` wires `ChildProcessPass1ChunkAnalyzer` into `IndexCodeGraph` and executes `provider.index(...)` cleanly without altering public signatures or graph outputs. No test currently exercises `createCodeGraphProvider` with Pass 1 worker wiring or custom-adapter exclusion.

### Low

1. **Hardcoded POSIX `/tmp/...` fixture path in test** (`packages/code-graph/test/application/use-cases/index-pass1-rss-bounds.spec.ts:131`)
   - `makeInput` sets `absPath: \`/tmp/f${String(idx)}.ts\``. Although `canAnalyzeChunk`does not touch the filesystem,`default:\_global/testing`forbids hardcoded`/tmp` paths in tests (`join(tmpdir(), ...)` should be used instead).
2. **Synchronous `rmSync` after aborted async `readline` iteration on Windows** (`packages/code-graph/src/application/use-cases/index-code-graph.ts:1708-1742`)
   - On the normal path `for await (const line of rl)` closes the `ReadStream` before `finally` runs `rmSync(outputJsonlPath, { force: true })`. If an exception is thrown mid-loop (e.g., malformed JSON or an ingestion error), closing the underlying `ReadStream` fd is asynchronous and `rmSync` in `finally` could fail with `EBUSY` on Windows (`default:_global/cross-platform` file-locking requirement).
3. **Unchecked `process.disconnect()` in worker `finally` block** (`packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts:113-115`)
   - `handleRun` calls `process.disconnect()` unconditionally in `finally`; guarding with `if (process.connected)` prevents an unhandled `ERR_IPC_DISCONNECTED` if the parent closes the IPC channel early.
4. **Minor `design.md` divergence on `windowsHide: true`** (`packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts:113-116`)
   - `design.md` lists `windowsHide: true` in `fork(...)` options, which is omitted in code because `@types/node`'s `ForkOptions` does not declare `windowsHide` (consistent with `packages/code-graph/src/infrastructure/isolated-index-worker/supervisor.ts:452`). No runtime or spec violation, documented for traceability.

---

## Test Coverage

File audited: `packages/code-graph/test/application/use-cases/index-pass1-rss-bounds.spec.ts` (5/5 passing).

| Verification Scenario                                                                                 | Coverage Status   | Test Evidence                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:indexer` — Chunking splits large file sets by both byte budget and file count             | Covered           | `splits large file sets by both byte budget and per-chunk file cap` (lines 36–50)                                                        |
| `code-graph:indexer` — Non-empty epoch close yields the event loop after GC on every file             | Covered           | `yields via setImmediate on every file when closing a non-empty parser epoch` (lines 52–121)                                             |
| `code-graph:indexer` — Qualifying chunks execute in recyclable child processes via JSONL staging      | Covered           | `executes qualifying chunks in recyclable child processes, cleans up JSONL, and produces identical SQLite graph content` (lines 157–272) |
| `code-graph:indexer` — Small chunks and custom adapters fall back transparently to in-process Pass 1  | Partially covered | `falls back to in-process Pass 1 for small chunks and excluded custom languages` (lines 123–155, unit-tests `canAnalyzeChunk` only)      |
| `code-graph:indexer` — Out-of-process and in-process Pass 1 produce identical persisted graph content | Covered           | `executes qualifying chunks in recyclable child processes, cleans up JSONL, and produces identical SQLite graph content` (lines 249–267) |
| `code-graph:composition` — CodeGraphProvider wires ChildProcessPass1ChunkAnalyzer by default          | **Missing**       | No test exercises `createCodeGraphProvider` Pass 1 wiring                                                                                |
| `code-graph:composition` — Pass 1 worker implementation stays internal to infrastructure              | Covered           | `keeps Pass 1 worker implementation internal to infrastructure and excluded from public barrel` (lines 274–278)                          |

---

## Missing Tests

1. **Composition default wiring test (`code-graph:composition` Scenario 1):** Verify `createCodeGraphProvider` instantiates and wires `ChildProcessPass1ChunkAnalyzer` into `IndexCodeGraph`, runs `provider.index(...)` cleanly, and excludes languages registered via custom `adapters`.
2. **End-to-end fallback test (`code-graph:indexer` Scenario 3):** Execute `IndexCodeGraph.execute(...)` with a spied `ChildProcessPass1ChunkAnalyzer` on a chunk below threshold and on a chunk with an excluded custom language, asserting `analyzeChunk` is called 0 times while files are still indexed in-process.
3. **Worker per-file error & crash handling (`design.md` Error handling / Testing item 3):**
   - Verify a file that fails to parse or read inside `pass1-worker-child` emits `{ ok: false, ... }` to JSONL and is recorded as `IndexError` + `IndexCoverageStatus.ParseFailed` without aborting the chunk.
   - Verify a worker child crash / non-zero exit rejects `analyzeChunk` with a descriptive error and still deletes any partial `pass1-drafts-*.jsonl` in `finally`.

---

## Global Spec Consistency

| Global Spec                      | Status                      | Notes                                                                                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`   | Compliant                   | Hexagonal boundaries preserved (`Pass1ChunkAnalyzer` abstract class in `application/ports/`, zero `infrastructure/` imports in `application/`, concrete adapter under `infrastructure/pass1-worker/`, wired only in `composition/create-code-graph-provider.ts`, omitted from `src/public.ts`). |
| `default:_global/conventions`    | Compliant                   | Strict TypeScript, ESM-only `.js` specifiers, named exports only, kebab-case filenames, no `any`, explicit return types, `readonly` data shapes.                                                                                                                                                |
| `default:_global/cross-platform` | Compliant (1 Low note)      | Uses `node:path`, `fileURLToPath`, `crlfDelay: Infinity`, UTF-8 without BOM, argument-array `fork`. See Low #2 regarding `rmSync` on aborted stream cleanup on Windows.                                                                                                                         |
| `default:_global/testing`        | Minor gap (1 Medium, 1 Low) | Vitest in `test/` mirroring `src/`, no snapshots, temp dir cleanup in `afterEach`. See Medium #1 (missing composition wiring test) and Low #1 (hardcoded `/tmp` path in test helper).                                                                                                           |
| `default:_global/docs`           | Compliant                   | Complete JSDoc (`@param`, `@returns`, `@throws`) on all new interfaces, classes, types, functions, and methods; no standalone `docs/` changes required.                                                                                                                                         |
| `default:_global/eslint`         | Compliant                   | `pnpm --filter @specd/code-graph lint` passes with 0 errors and 0 warnings.                                                                                                                                                                                                                     |

---

## Summary Counts

- **Requirements Audited:** 3 (3 Compliant, 0 Non-Compliant)
- **Verification Scenarios Audited:** 7 (5 Covered, 1 Partially Covered, 1 Missing)
- **Discrepancies:**
  - **High:** 0
  - **Medium:** 1
  - **Low:** 4
- **Global Specs Checked:** 6 (5 Fully Compliant, 1 Minor Gap in Testing)
