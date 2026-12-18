# Design: code-graph-indexing-performance

## Context & Goal

With memory bounded in O(1), full `graph index --force` still takes **~224 s** on this repository (1,343 code files) and **~53.7 s** on a 521-file PHP/JS repository. V8 CPU profiling + `SgNode.prototype` instrumentation proved:

- **~96% of total runtime is Pass 1 (`analyzeFile`)** (~215 s / 224 s).
- One 202 KB TS file (`sqlite-graph-database.ts`) spends **12 ms** in `parse()` vs **915 ms** in `analyzeFile()` (**76× slower**), making **1,065,490 N-API `SgNode` crossings** (`470,346` `children()`, `539,464` `kind()`).
- PHP averages **378 ms/file** with **89.1% CPU** in N-API calls across **12 separate full-AST walks** per file.

This design implements all 4 optimization blocks in a single cohesive change while preserving **100% bit-for-bit SQLite + FTS graph-content equivalence**:

1. Shared single-pass AST bucketing (`ast-index.ts`) + N-API call reduction across all 4 built-in adapters (`TypeScript`, `PHP`, `Python`, `Go`).
2. Bounded CPU+RAM-aware parallel Pass 1 chunk worker execution with deterministic `chunkIndex` ingestion.
3. O(N²) elimination in PHP Pass 2 `sameNamespaceRelations`, TS/Python `buildReferenceFacts`, and Go `locationFromIndex`.
4. Adaptive GC inside short-lived `pass1-worker-child` processes + `IndexCodeGraph` pipeline I/O and lookup deduplication.

---

## New constructs

### 1. Shared Single-Pass AST Index — `packages/code-graph/src/infrastructure/tree-sitter/ast-index.ts`

```ts
import { type SgNode } from '@ast-grep/napi'

/**
 * Pre-bucketed single-pass AST index mapping syntax node `kind` strings to
 * matching `SgNode` instances in deterministic pre-order DFS order.
 */
export interface AstKindIndex {
  /** Returns all nodes of the given `kind` in pre-order DFS order (empty readonly array if absent). */
  get(kind: string): readonly SgNode[]
  /** Collects all nodes matching any of the provided `kinds` in pre-order DFS order. */
  getMany(kinds: ReadonlySet<string>): SgNode[]
}

/**
 * Walks the AST rooted at `root` exactly ONCE in pre-order DFS order, bucketing
 * every node whose `String(node.kind())` is in `interestedKinds`.
 *
 * Also stores pre-order sequence indices in a `WeakMap` or parallel array so
 * `getMany(subset)` can return nodes in exact original pre-order DFS order without
 * re-walking the AST.
 *
 * @param root - Root `SgNode` of the parsed file.
 * @param interestedKinds - Complete set of syntax kinds needed by all extractors for this language.
 * @returns An {@link AstKindIndex} supporting O(1) per-kind lookups and pre-order multi-kind merges.
 */
export function buildAstKindIndex(root: SgNode, interestedKinds: ReadonlySet<string>): AstKindIndex
```

**Implementation detail (critical for exact ordering equivalence):**

- During the single pre-order DFS walk over `root`:
  - Assign a monotonically increasing `order = 0, 1, 2, ...` to each visited node whose `kind` is in `interestedKinds`.
  - Store `{ node, order }` in `buckets.get(kind)`.
- `get(kind)` returns the cached `SgNode[]` for that kind (exact pre-order DFS!).
- `getMany(kinds)`: if `kinds.size === 1`, returns `[...get(singleKind)]`; otherwise merges the small bucket arrays for `kinds` and sorts by `order` (`a.order - b.order`) — **exact same order as `collectByKind(root, kinds)` with zero extra N-API calls**!
- Also export `hasDescendantOfKind(root: SgNode, kinds: ReadonlySet<string>): boolean` (short-circuiting DFS that returns `true` on the first matching descendant, replacing non-short-circuiting `containsCallExpression`).

### 2. Default Pass 1 Concurrency Resolver — `packages/code-graph/src/application/ports/pass1-chunk-analyzer.ts`

```ts
/**
 * Computes the default CPU- and RAM-aware concurrency limit for parallel Pass 1 chunk workers.
 *
 * Formula: `min(max(1, min(4, availableParallelism - 1)), max(1, floor(totalMemBytes / 2 GiB)))`.
 *
 * @param availableParallelism - Available logical CPU count (e.g., `os.availableParallelism()`).
 * @param totalMemBytes - Total host memory in bytes (e.g., `os.totalmem()`).
 * @returns Concurrency count clamped to `[1, 4]`.
 */
export function resolveDefaultPass1Concurrency(
  availableParallelism: number,
  totalMemBytes: number,
): number
```

---

## Affected areas

### 1. `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`

- Define module-level `TS_INDEXED_KINDS: ReadonlySet<string>` unioning all target kinds across symbol, import, class-receiver, parameter, return-type, property-type, construction-alias, call-initialized binding, type-alias, call/new, and type-declaration extractors.
- Build `const astIndex = buildAstKindIndex(root, TS_INDEXED_KINDS)` **once** in `analyzeFile` and pass `astIndex` into all extractors, replacing all 11 `collectByKind(root, ...)` calls.
- Replace `containsCallExpression(node)` body with `hasDescendantOfKind(node, TS_CALL_OR_NEW_KINDS)` (short-circuits on first match).
- Share a per-file `assignedBindingCache = new Map<string, string | null>()` (keyed by call node `start.index:end.index`) between `extractCallInitializedBindingFacts` and `extractCallFactsFromData` so `extractAssignedBindingName` + `isBindingReassignedInScope` runs at most once per call node.
- Cache `const nr = node.range(); const sr = selectionNode.range()` in `addSymbol` (8→2 N-API calls), cache `fn.text().trim()` in `extractCallFactsFromData`, cache `parent()` in `extractComment`, hoist all `new Set([...])` to module constants.
- In `buildReferenceFacts`: compute `withEnclosingTypeParents(symbols)` once, pre-index `symbolsByName` and `memberIdsByOwner` maps to eliminate O(N²) `symbols.filter(...)` and `.some(...)` loops.

### 2. `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`

- Build `const astIndex = buildAstKindIndex(root, PHP_INDEXED_KINDS)` **once** in `analyzeFile`:
  - Use `astIndex` for namespace lookup, `use` imports, `require`/`include` extraction (eliminating duplicate `walkRequires` vs `extractRequireRelations`), type info, and dynamic loaders.
  - Compute `collectPhpScopeVariableWriteCounts(root, filePath)` **once** and pass it into both `extractBindingFactsFromData` and `extractCallFactsFromData` (eliminating the exact duplicate walk!).
  - Replace linear `symbols.find(...)` in `extractBindingFactsFromData` with `Map` lookup keyed by `(kind, name, line)` / `declarationIndex`.
  - Cache `node.range()` in `addSymbol` and extractors; hoist `['name', 'qualified_name']` to a module-level `Set`.
- In Pass 2 `sameNamespaceRelations`: cache the workspace namespace-to-symbols index once per run in `context.session.getAdapterState` / `setAdapterState` (keyed by `PHP_NAMESPACE_SYMBOL_INDEX_KEY`) so it is built in O(F + S) once instead of O(F² × S) across all PHP files!

### 3. `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`

- Build `const astIndex = buildAstKindIndex(root, PYTHON_INDEXED_KINDS)` **once** in `analyzeFile` and replace all `collectByKind(root, ...)` calls (including the 3 separate scans for `call`).
- Create one `scopeWriteCache = new Map<string, PythonScopeWriteSummary>()` per file and share it between `extractBindingFactsFromData` and `extractCallFactsFromData`.
- In `buildReferenceFacts`: precompute nested-function flags in O(N) using parent/range tracking instead of 2 × O(N²) `symbols.some(...)`.
- Cache `node.range()` in `addSymbol`, cache `const parent = node.parent()` in parent-walking loops, hoist `identPattern` regex and exclusion arrays to module-level constants.

### 4. `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`

- Replace `locationFromIndex(filePath, content, index)` (`content.slice(0, index).split('\n')`) with direct `node.range()` coordinates (`line: range.start.line + 1, column: range.start.column`).
- Build `const astIndex = buildAstKindIndex(root, GO_INDEXED_KINDS)` **once** in `analyzeFile` to feed binding, call, and qualified-reference extraction; share a per-file `assignedBindingCache` between binding and call extraction so `resolveGoAssignedBindingName` / `isGoBindingReassigned` runs once per call node.
- Hoist the 49-element `isExcludedFreeCall` array to a module-level `GO_EXCLUDED_FREE_CALLS: ReadonlySet<string>`.
- Cache `node.range()` in `addSymbol`; compute `withEnclosingTypeParents(symbols)` and owner/type maps once per file.

### 5. `packages/code-graph/src/domain/value-objects/index-options.ts`

- Add optional `readonly pass1Concurrency?: number | undefined` to `IndexOptions`.

### 6. `packages/code-graph/src/application/use-cases/index-code-graph.ts`

- **Parallel Pass 1 chunk execution with deterministic ingestion:**
  - Pre-partition all chunks into `(chunkIndex, chunkCodeInputs, chunkNonCodeEntries, useOutOfProcessWorker)` up front.
  - Determine `concurrency = Math.max(1, Math.floor(options.pass1Concurrency ?? resolveDefaultPass1Concurrency(availableParallelism(), totalmem())))`.
  - When `useOutOfProcessWorker` chunks exist and `concurrency > 1`:
    - Launch up to `concurrency` qualifying chunk workers in parallel using `mapWithConcurrency` (already imported in `index-code-graph.ts`!), each writing its own `pass1-drafts-0000N.jsonl` to `stageDir`.
    - Ingest chunks in strict `chunkIndex = 0, 1, 2, ...` order (streaming each JSONL line-by-line, registering into `session`, writing `pass1-meta-0000N.json` & `pass1-analysis-0000N.json`, and closing stream + unlinking JSONL in `finally`).
    - If any worker fails, cancel/await pending workers and clean up all temporary `pass1-drafts-*.jsonl` files in `finally`.
- **Pipeline micro-optimizations:**
  - Build `workspaceByName = new Map(options.workspaces.map((ws) => [ws.name, ws]))` once and replace linear `options.workspaces.find(...)` calls.
  - On the in-process Pass 1 path, check `this.registry.getAdapterForFile(relPath)` BEFORE calling `decodeTextualContent(contentBuffer)` so code files decode once instead of twice.
  - In bulk persistence (`:2676`), reuse cached `fileSizes.get(prefixedPath)` when present instead of calling `statSync` again.
  - Deduplicate `symbolId -> logicalId` map construction when building persisted observations/coverage/relations.

### 7. `packages/code-graph/src/infrastructure/pass1-worker/pass1-worker-child.ts`

- Keep `session.parserResources.close()` running after **every** file (immediately dropping JS references and running any registered disposers).
- Track `bytesSinceLastGc += content.length`; trigger `requestGarbageCollection()` + `await new Promise<void>((r) => globalThis.setImmediate(r))` when `closeResult.registered > 0 && (bytesSinceLastGc >= 128 * 1024 || content.length >= 32 * 1024)`, then reset `bytesSinceLastGc = 0`.

---

## Error handling & Edge cases

- **Parallel worker failure:** If any concurrent Pass 1 worker throws or exits non-zero, `IndexCodeGraph` rejects the run cleanly without committing partial state, and removes all `pass1-drafts-*.jsonl` files created in `stageDir` inside `finally`.
- **Concurrency clamping:** Non-integer, `0`, or negative `pass1Concurrency` values clamp to `Math.max(1, Math.floor(value))`.
- **Single-chunk or small incremental runs:** Never spawn parallel workers unnecessarily (`canAnalyzeChunk` still gates on `minFilesForWorker = 20` / `minBytesForWorker = 256 KiB`).
- **Exact AST node order:** `buildAstKindIndex` preserves exact pre-order DFS order across `get(kind)` and `getMany(kinds)`, guaranteeing 100% identical symbol IDs, binding facts, call facts, and relations.

---

## Key decisions & Trade-offs

- **Pre-order `AstKindIndex` instead of rewriting every adapter into one giant monolithic visitor:** Keeps each extractor function (`extractSymbols`, `extractBindingFacts`, `extractCallFacts`, etc.) clean, readable, and modular while reducing N-API `children()` / `kind()` crossings by **10×–15×** in a single DFS pass.
- **CPU+RAM-aware default concurrency capped at 4:** Safely scales from 1 worker on 2-core CI runners to 4 workers on developer workstations without risking OOM even if multiple chunks contain large files.
- **Adaptive GC inside recyclable `pass1-worker-child` only:** Keeps the in-process `Parser resource lifecycle` contract 100% unchanged while eliminating ~85% of redundant full GCs inside short-lived `1 MiB` child processes.

---

## Documentation

- No standalone files in `docs/` require changes; all new exported functions/interfaces (`buildAstKindIndex`, `hasDescendantOfKind`, `resolveDefaultPass1Concurrency`) MUST include complete JSDoc comments per `default:_global/docs`.

---

## Testing

### Automated tests (`packages/code-graph/test/application/use-cases/index-performance.spec.ts`)

1. **`buildAstKindIndex` & `hasDescendantOfKind` unit tests:** Verifies single-pass pre-order DFS ordering matches `collectByKind` for single and multi-kind queries, and verifies `hasDescendantOfKind` short-circuits on the first matching node.
2. **`resolveDefaultPass1Concurrency` unit tests:** Verifies `(2, 4 GiB) -> 1`, `(4, 8 GiB) -> 3`, `(10, 16 GiB) -> 4`, `(16, 4 GiB) -> 2`, `(1, 1 GiB) -> 1`.
3. **Parallel (`pass1Concurrency: 2`) vs serial (`pass1Concurrency: 1`) vs in-process SQLite equivalence:** Indexes a multi-chunk, multi-workspace fixture (TS + PHP + Python + Go files) across all 3 modes and asserts 100% identical `getAllFiles`, `getAllDocuments`, `findSymbols`, `getAllReferenceFacts`, `getIncomingSymbolDependencies`, `getStatistics` (excluding `lastIndexedAt`), and FTS search results.
4. **Existing 1,990+ tests across `@specd/code-graph`:** All language adapter specs (`typescript`, `php`, `python`, `go`) and indexer specs must pass without regressions.

### Manual / E2E benchmark

- Run `bench-graph.mjs` on this repository (`specd`) and `../iccms`, verifying:
  - Substantial wall-clock speedup on both repositories (target: multi-fold reduction from 224 s / 53.7 s).
  - Bounded peak RSS.
  - **15/15 SQLite + FTS tables 100% bit-for-bit SHA-256 identical (0 diffs)** against `baseline.json`.
