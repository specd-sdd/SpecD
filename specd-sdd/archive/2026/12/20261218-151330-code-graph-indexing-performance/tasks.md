# Tasks: code-graph-indexing-performance

## 1. Shared AST Indexing Helper & Concurrency Utility

- [x] 1.1 Create shared single-pass AST bucketing helper `ast-index.ts`
      `packages/code-graph/src/infrastructure/tree-sitter/ast-index.ts`: `AstKindIndex`, `buildAstKindIndex`, `hasDescendantOfKind` — walk the AST once in pre-order DFS, bucket matching nodes by `kind` with sequence order for exact pre-order `getMany()`, and provide short-circuiting descendant lookup
      Approach: store `{ node, order }` per bucket so `getMany(subset)` merges and sorts by `order` with zero additional N-API calls
      (Req: Single-pass AST traversal and linear extraction)
- [x] 1.2 Add `resolveDefaultPass1Concurrency` and `IndexOptions.pass1Concurrency`
      `packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts` & `packages/code-graph/src/domain/value-objects/index-options.ts`: `resolveDefaultPass1Concurrency`, `IndexOptions.pass1Concurrency` — compute `min(max(1, min(4, cpus - 1)), max(1, floor(totalMemBytes / 2 GiB)))` and expose optional override
      Approach: clamp to `[1, 4]` by default; accept explicit positive integer override in `IndexOptions`
      (Req: Out-of-process Pass 1 chunk analysis)

## 2. Single-Pass AST & O(N²) Fixes Across All 4 Language Adapters

- [x] 2.1 Refactor `TypeScriptLanguageAdapter` to use `buildAstKindIndex` and eliminate O(N²) scans
      `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`: `analyzeFile`, `containsCallExpression`, `addSymbol`, `extractCallFactsFromData`, `extractCallInitializedBindingFacts`, `buildReferenceFacts` — replace 11 `collectByKind(root, ...)` passes with one `buildAstKindIndex(root, TS_INDEXED_KINDS)`, short-circuit `containsCallExpression`, share per-file `assignedBindingCache`, cache `node.range()`/`parent()`/`text()`, hoist constant `Set`s, and index symbols in `buildReferenceFacts`
      Approach: keep all extractor outputs and ordering identical; run full TS adapter test suite to verify
      (Req: Single-pass AST traversal and linear extraction)
- [x] 2.2 Refactor `PhpLanguageAdapter` to use `buildAstKindIndex`, deduplicate scope/require walks, and cache `sameNamespaceRelations`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `analyzeFile`, `extractBindingFactsFromData`, `extractCallFactsFromData`, `sameNamespaceRelations`, `addSymbol` — consolidate Pass 1 AST walks via `buildAstKindIndex`, compute `collectPhpScopeVariableWriteCounts` and require extraction once per file, replace linear `symbols.find` with `Map` lookup, cache `node.range()`, and cache Pass 2 workspace namespace symbol groups in `session.setAdapterState`
      Approach: keep all PHP symbols, bindings, calls, and relations identical; run full PHP adapter test suite
      (Req: Single-pass AST traversal and cached namespace resolution)
- [x] 2.3 Refactor `PythonLanguageAdapter` to use `buildAstKindIndex`, share `scopeWriteCache`, and fix O(N²) `isNestedFunction`
      `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`: `analyzeFile`, `extractBindingFactsFromData`, `extractCallFactsFromData`, `buildReferenceFacts`, `addSymbol` — replace 12–13 `collectByKind` passes with one `buildAstKindIndex`, share `scopeWriteCache`, precompute nested-function classification in O(N), cache `node.range()`/`parent()`, and hoist constant regex/`Set`s
      Approach: run full Python adapter test suite to verify exact equivalence
      (Req: Single-pass AST traversal and linear extraction)
- [x] 2.4 Refactor `GoLanguageAdapter` to use `node.range()` coordinates, `buildAstKindIndex`, and hoisted exclusion set
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`: `analyzeFile`, `locationFromIndex` callers, `extractBindingFactsFromData`, `extractCallFactsFromData`, `isExcludedFreeCall`, `buildReferenceFacts`, `addSymbol` — replace `content.slice().split('\n')` with `node.range()`, use `buildAstKindIndex` + shared `assignedBindingCache`, hoist `GO_EXCLUDED_FREE_CALLS` `Set`, cache `node.range()`, and deduplicate `withEnclosingTypeParents`
      Approach: run full Go adapter test suite to verify exact equivalence
      (Req: Linear AST extraction and range-based coordinates)

## 3. Parallel Pass 1 Workers, Adaptive Worker GC & Pipeline Optimizations

- [x] 3.1 Implement adaptive `gc() + setImmediate` inside `pass1-worker-child.ts`
      `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`: `handleRun` — always call `session.parserResources.close()` per file, but request `global.gc()` + `setImmediate` when `bytesSinceLastGc >= 128 KiB` or single file `>= 32 KiB`
      Approach: avoid ~85% of full GCs on tiny 1–3 KB files inside short-lived 1 MiB child processes
      (Req: Out-of-process Pass 1 chunk analysis)
- [x] 3.2 Execute qualifying Pass 1 chunks concurrently in `IndexCodeGraph` with deterministic `chunkIndex` ingestion and pipeline micro-optimizations
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `execute` — run qualifying `Pass1ChunkAnalyzer` chunks via `mapWithConcurrency` using `options.pass1Concurrency ?? resolveDefaultPass1Concurrency(availableParallelism(), totalmem())`, ingest JSONL files in strict `chunkIndex` order, clean up all JSONL files in `finally`, check `getAdapterForFile` before `decodeTextualContent` in-process, use `workspaceByName` `Map`, and reuse `fileSizes` instead of redundant `statSync`
      Approach: preserve exact error handling and cleanup semantics on worker failure
      (Req: Out-of-process Pass 1 chunk analysis)

## 4. Tests, Quality Gates & Live Benchmark

- [x] 4.1 Add unit and integration tests for `ast-index`, default concurrency, and parallel Pass 1 equivalence
      `packages/code-graph/test/application/use-cases/index-performance.spec.ts`: cover `buildAstKindIndex` / `hasDescendantOfKind`, `resolveDefaultPass1Concurrency`, and multi-workspace SQLite equivalence across `pass1Concurrency: 2`, `pass1Concurrency: 1`, and in-process execution
      Approach: use real `SQLiteGraphStore` in `os.tmpdir()` cleaned up in `afterEach`
      (Req: Out-of-process Pass 1 chunk analysis, Single-pass AST traversal and linear extraction)
- [x] 4.2 Build, run full monorepo tests/lint/typecheck, and benchmark `specd` + sibling repo
      Run `pnpm --filter @specd/code-graph build`, `pnpm --filter @specd/cli build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, and `bench-graph.mjs` verifying speedup, bounded RSS, and 15/15 SQLite table SHA-256 equivalence (0 diffs)
      Approach: record before/after wall-clock time and maxRSS on both repositories
      (Req: Out-of-process Pass 1 chunk analysis)
- [x] 4.3 Address compliance audit findings (stat cache, O(1) Pass 2 workspace lookup, non-finite concurrency guard, and missing test coverage)
      `packages/code-graph/src/application/use-cases/index-code-graph.ts` & `packages/code-graph/test/application/use-cases/index-performance.spec.ts`: cache `mtimeMs` alongside `size` during discovery to eliminate `statSync` in bulk persistence, replace remaining `options.workspaces.find(...)` in Pass 2 with `workspaceByName.get(...)`, guard non-finite `IndexOptions.pass1Concurrency` (`NaN`/`Infinity` fall back to default), and add unit/integration tests for adaptive worker GC thresholds, PHP Pass 2 namespace caching, FTS `search()`/`findRelations()` equivalence, worker failure cleanup, and invalid `pass1Concurrency` inputs
      Approach: verify all 4 compliance items with unit/integration tests and re-run quality gates
      (Req: Out-of-process Pass 1 chunk analysis, Single-pass AST traversal and cached namespace resolution)
