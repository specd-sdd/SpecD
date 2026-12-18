# Proposal: code-graph-pass1-native-rss-bounds

## Motivation

Even after eliminating JS heap and SQLite/FTS memory amplification (`code-graph-indexing-memory-bounds`), `graph index --force` still spikes to ~3.2–3.5 GB native RSS during Pass 1 on repositories with only 7–11 MB of source code (tracked in GitHub issue #70). Bounding Pass 1 native RSS to hundreds of megabytes and returning it to the OS between chunks is required so large monorepos can be indexed reliably without multi-gigabyte memory spikes.

## Current behaviour

- `IndexCodeGraph` (`packages/code-graph/src/application/use-cases/index-code-graph.ts`) invokes `closeParserResourceEpoch(...)` -> `requestGarbageCollection()` (`global.gc()`) after every analyzed file, but only yields the event loop (`await new Promise((r) => setImmediate(r))`) every **50 files**.
- `@ast-grep/napi` wraps Rust tree-sitter trees in N-API objects whose `Rust Drop` finalizers execute only when the event loop turns — not synchronously inside `global.gc()`. Consequently, up to 49 files' worth of native parse trees accumulate before finalizers drain, driving peak RSS to 1.7–4.4 GB on a ~10.5 MB corpus.
- Even after per-file yields flatten peak RSS to ~700–830 MB, native memory remains resident in the Node process until exit (`malloc_zone_pressure_relief` does not reclaim it, and `worker_threads` leaves resident RSS on the parent).
- `DEFAULT_CHUNK_BYTES` is `20 * 1024 * 1024` (20 MiB) with no per-chunk file cap, so an entire 10 MiB repository is processed as a single chunk.

## Proposed solution

Implement the complete two-layer native RSS bound (Option 2 from issue #70):

1. **Per-file event-loop yield after parser epoch close:** Whenever `closeParserResourceEpoch` disposes at least one registered parser resource (`registered > 0`), yield the event loop (`await setImmediate`) after `gc()` on **every file** rather than every 50 files, ensuring N-API finalizers drain immediately.
2. **Hexagonal `Pass1ChunkAnalyzer` port & recyclable per-chunk child-process worker:**
   - Introduce an abstract application port `Pass1ChunkAnalyzer` (`packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts`) injected optionally into `IndexCodeGraph`.
   - Bound Pass 1 chunks by both byte budget (default `1 MiB`) and file count (default `250` files) so multi-hundred-file repositories split into multiple recyclable chunks.
   - Implement `ChildProcessPass1ChunkAnalyzer` (`packages/code-graph/src/infrastructure/pass1-worker/`) that forks a short-lived Node child process per qualifying chunk with `--expose-gc` in `execArgv`. The child parses each code file with built-in adapters, drains N-API finalizers via `gc() + setImmediate` per file, streams each `FileAnalysisDraft` as JSONL into `stageDir`, and exits on chunk completion so the OS reclaims 100% of native RSS.
   - Small chunks (below a configurable file threshold, e.g. incremental edits) or custom non-built-in adapters seamlessly execute in-process with per-file `gc() + setImmediate`.
   - Wire `ChildProcessPass1ChunkAnalyzer` into `IndexCodeGraph` inside `CodeGraphProvider` (`packages/code-graph/src/composition/code-graph-provider.ts`), preserving the public API surface and exact persisted graph-content equivalence.

## Specs affected

### New specs

- _None._

### Modified specs

- `code-graph:indexer`: Update `Requirement: Parser resource lifecycle` and `Requirement: Bounded analysis memory` to require per-file event-loop yielding after parser epoch disposal, per-chunk file/byte bounds, and optional delegation of Pass 1 chunk analysis through a storage/process-neutral `Pass1ChunkAnalyzer` port with exact graph-content equivalence.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:composition`: Update `CodeGraphProvider` wiring requirements to inject the built-in recyclable `ChildProcessPass1ChunkAnalyzer` into `IndexCodeGraph` by default without exposing concrete worker adapters from public barrels.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Blast radius (`graph impact`):** `CRITICAL` (52 direct dependents, 81 affected files across `code-graph`, `sdk`, and `cli`) solely because `CodeGraphProvider` is the package facade; all public method signatures and persisted graph semantics remain 100% backward-compatible.
- **Affected files (all within owned `code-graph` workspace):**
  - `packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts` (new port)
  - `packages/code-graph/src/application/use-cases/index-code-graph.ts` (per-file yield, chunk file cap, optional port delegation, JSONL draft ingestion)
  - `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-protocol.ts` (new IPC/JSONL contract)
  - `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts` (new child entry point, added to `package.json` `tsup` build)
  - `packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts` (new adapter)
  - `packages/code-graph/src/composition/code-graph-provider.ts` (inject `ChildProcessPass1ChunkAnalyzer`)
  - `packages/code-graph/package.json` (add `pass1-worker-child.ts` build entry point)

## Technical context

- Empirical benchmarks on GitHub issue #70 (Node v25.9.0, arm64, 1,115 TS/JS files / 10.5 MB) ruled out:
  - Upgrading `@ast-grep/napi` (`0.42.3` -> `0.51.4`): identical native RSS slope, no `dispose()` / `Symbol.dispose`.
  - Switching to `node-tree-sitter`: no explicit free, identical RSS slope, 32 KB default buffer footgun.
  - Switching to `web-tree-sitter` (WASM): ~40% slower and still creeps on varied corpora.
  - `worker_threads`: does not fully return RSS to OS (~8 MB retained on parent per round).
  - `malloc_zone_pressure_relief`: returns 0 bytes.
- Empirical measurements confirmed:
  - Per-file `gc() + await setImmediate` drops real `analyzeFile` RSS from ~1.7–4.4 GB to ~700–830 MB and runs faster (~69–74s vs ~84s) with identical extracted symbols/calls.
  - `child_process.fork` returns 100% of native RSS to the OS on exit with ~0 MB drift on the parent.
- Verified across all 4 built-in adapters (`typescript`, `python`, `php`, `go`) that `adapter.analyzeFile(...)` accesses ONLY `context.session.parserResources.register(sgRoot)` on `context.session` — zero cross-file session state is read or written during Pass 1 analysis.
- Worker path resolution follows the existing pattern in `packages/code-graph/src/infrastructure/sqlite/resolve-worker-path.ts` and `isolated-index-worker` (`--import tsx` for `.ts` in dev/test, compiled `.js` in `dist/`).

## Open questions

- _None._ All architectural choices (per-file yield + recyclable per-chunk `child_process` behind a hexagonal application port, wired in `CodeGraphProvider`) were explicitly confirmed by the user.
