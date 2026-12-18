# Proposal: code-graph-indexing-performance

## Motivation

With memory usage bounded in O(1) (`code-graph-indexing-memory-bounds` and `code-graph-pass1-native-rss-bounds`), full `graph index --force` still takes **~224 s** on this repository (1,343 code files) and **~53.7 s** on a 521-file PHP/JS repository. Profiling shows **~96% of total runtime is spent in Pass 1 (`analyzeFile`)**, making single-pass AST traversal, O(N²) elimination, and parallel Pass 1 chunk workers the decisive levers to make indexing an order of magnitude faster while further reducing native RSS.

## Current behaviour

- **11–13 full AST walks per file across language adapters:**
  - `TypeScriptLanguageAdapter.analyzeFile` makes 11 separate `collectByKind(root, ...)` passes (+ non-short-circuiting `containsCallExpression` and duplicate `extractAssignedBindingName`/`isBindingReassignedInScope`). On one 202 KB file (`sqlite-graph-database.ts`), `parse()` takes **12 ms** while `analyzeFile()` takes **915 ms** (**76× slower**) due to **1,065,490 N-API `SgNode` crossings** (`470,346` `children()` + `539,464` `kind()`).
  - `PhpLanguageAdapter.analyzeFile` makes **12 full AST walks** (including duplicate `collectPhpScopeVariableWriteCounts` and duplicate `walkRequires`/`extractRequireRelations`), averaging **378 ms/file** with **89.1% CPU** in N-API calls; Pass 2 `sameNamespaceRelations` rebuilds workspace symbol groups per PHP file (**O(F² × S)**).
  - `PythonLanguageAdapter.analyzeFile` makes **12–13 full AST walks** (scanning `call` 3×), does not share `scopeWriteCache` between bindings and calls, and runs 2 × O(N²) `isNestedFunction` scans.
  - `GoLanguageAdapter.analyzeFile` runs `locationFromIndex` (`content.slice(0, index).split('\n')`) on every binding and call (**O(FileSize × Facts)**), duplicates `resolveGoAssignedBindingName`/`isGoBindingReassigned`, and allocates a 49-element array per free call in `isExcludedFreeCall`.
- **Serial Pass 1 chunk execution:** `IndexCodeGraph` awaits `Pass1ChunkAnalyzer.analyzeChunk` sequentially on 1 CPU core even though each `1 MiB` chunk already runs in an isolated child process writing its own JSONL file.
- **Unnecessary per-file GC and redundant I/O:** `pass1-worker-child.ts` runs `global.gc()` + `setImmediate` on every 1–3 KB file even inside a short-lived `1 MiB` child; in-process Pass 1 decodes code files twice; bulk persistence re-stats already-statted files; `IndexCodeGraph` rebuilds `symbolId -> logicalId` maps multiple times and scans `options.workspaces` linearly per file.

## Proposed solution

Address all 4 performance blocks in one cohesive change while preserving **100% bit-for-bit persisted graph-content equivalence**:

1. **Single-pass AST traversal & N-API reduction across all 4 adapters:**
   - Add a shared lightweight AST indexing helper (`packages/code-graph/src/infrastructure/tree-sitter/ast-index.ts`) that walks the tree **once** per file, bucketing nodes by `kind` into a `Map<string, SgNode[]>` in one DFS pass.
   - Refactor `TypeScriptLanguageAdapter`, `PhpLanguageAdapter`, `PythonLanguageAdapter`, and `GoLanguageAdapter` to consume the single-pass AST index, cache `node.range()`/`parent()`/`text()`, hoist constant `Set`s/regexes, short-circuit `containsCallExpression`, deduplicate call-initialized binding & scope-write analysis, and replace Go's `locationFromIndex` with `node.range()`.
2. **Parallel Pass 1 chunk workers (`IndexCodeGraph` + `ChildProcessPass1ChunkAnalyzer`):**
   - Execute qualifying Pass 1 chunks concurrently with a CPU + RAM-aware default concurrency (`min(max(1, min(4, availableParallelism() - 1)), max(1, floor(totalmem() / 2 GiB)))`) plus optional `pass1Concurrency` override.
   - Ingest completed JSONL files in deterministic `chunkIndex = 0, 1, 2, ...` order in the parent so persisted graph contents remain bit-for-bit identical.
3. **Eliminate O(N²) algorithms in Pass 2 and `buildReferenceFacts`:**
   - Cache PHP `sameNamespaceRelations` workspace namespace symbol groups once per session via `session.setAdapterState(...)`.
   - Replace O(N²) `symbols.filter`/`symbols.some` scans in TS and Python `buildReferenceFacts` with pre-indexed `Map` lookups; deduplicate `withEnclosingTypeParents(symbols)`.
4. **Pipeline & adaptive worker GC optimizations:**
   - Inside recyclable `pass1-worker-child.ts` (`1 MiB` lifetime), always call `scope.close()` per file, but request `global.gc()` + `setImmediate` adaptively once `>= 128 KiB` of source bytes have accumulated since the last GC (or for any single file `>= 32 KiB`).
   - Check `getAdapterForFile` before `decodeTextualContent` on the in-process path, reuse `fileSizes` instead of redundant `statSync`, use a `Map<string, ProjectWorkspace>` lookup, and deduplicate `symbolId -> logicalId` maps.

## Specs affected

### New specs

- _None._

### Modified specs

- `code-graph:indexer`: Extend `Requirement: Out-of-process Pass 1 chunk analysis` to specify bounded CPU+RAM-aware parallel Pass 1 chunk worker execution with deterministic ordered ingestion, adaptive worker GC thresholds inside short-lived chunk children, and pipeline I/O/lookup deduplication.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:typescript-language-adapter`: Require single-pass AST bucketing, short-circuit callback call detection, deduplicated call-initialized binding analysis, and linear-time reference-fact construction while preserving exact extracted output.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:php-language-adapter`: Require single-pass AST traversal (eliminating duplicate scope-write and require walks), O(1) symbol lookup during binding extraction, and session-cached workspace namespace indexing for `sameNamespaceRelations`.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:python-language-adapter`: Require single-pass AST bucketing, shared `scopeWriteCache` between binding and call extraction, linear-time nested-function classification, and hoisted constant exclusion sets/patterns.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:go-language-adapter`: Require direct `node.range()` coordinates instead of `locationFromIndex` substring splitting, consolidated AST traversal, deduplicated call-initialized binding analysis, and constant `Set` exclusion lookups.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Blast radius (`graph impact`):** `CRITICAL` (183 direct dependents, 42 affected files across `code-graph`, `sdk`, `cli`) because `IndexCodeGraph` and the 4 built-in adapters are core indexing components. All public APIs, domain contracts, and persisted graph semantics remain 100% backward-compatible and bit-for-bit equivalent.
- **Affected files (all within owned `code-graph` workspace):**
  - `packages/code-graph/src/infrastructure/tree-sitter/ast-index.ts` (new shared single-pass AST indexer helper)
  - `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`
  - `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
  - `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`
  - `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
  - `packages/code-graph/src/application/use-cases/index-code-graph.ts`
  - `packages/code-graph/src/domain/value-objects/index-options.ts` (optional `pass1Concurrency?: number`)
  - `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`
  - `packages/code-graph/src/infrastructure/pass1-worker/child-process-pass1-chunk-analyzer.ts`

## Technical context

- V8 CPU profiling (sampling interval 500 µs) and `SgNode.prototype` instrumentation on `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (202 KB) confirmed `parse()` = 12 ms vs `analyzeFile()` = 915 ms with 1,065,490 N-API crossings (470,346 `children()`, 539,464 `kind()`).
- PHP 80-file CPU profile confirmed 378 ms/file with 89.1% self-time in N-API calls across 12 separate AST walks.
- Concurrency default (`min(max(1, min(4, availableParallelism() - 1)), max(1, floor(totalmem() / 2 GiB)))`) was explicitly reviewed and approved by the user.

## Open questions

- _None._
