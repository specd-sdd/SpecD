# Proposal: code-graph-bounded-resolution-normalization

## Motivation

`specd changes implementation list <name>` (and any other caller passing large symbol batches to `CodeGraphProvider.resolveSymbolReferences`) crashes with `StoreOverloadError` (`SQLite operation queue overloaded`) when the linked symbols span 128 or more unique files (observed in practice: 204 linked symbols succeeded while 209 failed). This breaks implementation review on large changes even though the underlying resolver and SQLite store already support batched queries.

## Current behaviour

`CodeGraphProviderImpl.resolveSymbolReferences` (`packages/code-graph/src/composition/code-graph-provider.ts`) normalizes raw project-relative `filePath` selectors by calling `this.normalizeResolutionInputs(inputs)` before invoking `ResolveSymbolReference.executeBatch`.

`normalizeResolutionInputs` runs an unbounded `Promise.all` across all inputs and invokes `resolveFileSelector(input.filePath, ...)` concurrently for every unique `filePath`. Each `resolveFileSelector` call (`packages/code-graph/src/application/services/resolve-graph-selector.ts`) issues 2 parallel SQLite worker RPCs in `resolveDirectPath` (`getFile` + `getDocument`), followed by 2 more parallel RPCs (`findFilesByProjectRelativePath` + `findDocumentsByProjectRelativePath`) for project-relative paths.

Because `SQLiteWorkerClient` (`packages/code-graph/src/infrastructure/sqlite/sqlite-worker-client.ts`) enforces a hard backpressure cap of `maxPendingOperations = 256`, any batch spanning 128 or more unique `filePath` values immediately queues 256+ pending worker requests in one tick and fails with `StoreOverloadError`.

## Proposed solution

Deduplicate unique `filePath` selectors in `CodeGraphProviderImpl.normalizeResolutionInputs` and resolve them through the existing `mapWithConcurrency` domain service (`packages/code-graph/src/domain/services/map-with-concurrency.ts`) with a bounded concurrency ceiling (matching `RESOLVER_CONCURRENCY = 16` in `resolve-graph-selector.ts`, keeping peak in-flight worker RPCs at 32 — well below `maxPendingOperations = 256`).

Preserve existing input ordering, per-file selector deduplication, and workspace/path selection semantics without modifying public APIs, `GraphStore` ports, or the SQLite worker protocol.

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:composition`: Clarify and require that `CodeGraphProvider.resolveSymbolReferences` normalizes unique file-selector inputs with bounded concurrency so large batches spanning more than the worker queue ceiling do not trigger `StoreOverloadError`.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Primary code target:** `packages/code-graph/src/composition/code-graph-provider.ts` (`CodeGraphProviderImpl.normalizeResolutionInputs`).
- **Existing helper reused:** `packages/code-graph/src/domain/services/map-with-concurrency.ts` (`mapWithConcurrency`, already used by `resolve-graph-selector.ts`, `index-code-graph.ts`, `analyze-file-impact.ts`, and `analyze-files-impact.ts`).
- **Blast radius:** `specd graph impact --symbol "packages/code-graph/src/composition/code-graph-provider.ts:method:CodeGraphProviderImpl.normalizeResolutionInputs" --direction both` reports `CRITICAL` risk due to `CodeGraphProviderImpl` being the central facade consumed across `code-graph`, `sdk` (`buildImplementationReview`), and `cli` (`changes implementation list` / `review`). However, the change is strictly internal to input normalization and preserves all public signatures and resolution semantics.
- **Hotspots:** `specd graph hotspots --file "code-graph:packages/code-graph/src/composition/code-graph-provider.ts"` reported no high-risk hotspots inside the file itself.
- **No protocol or port changes:** `GraphStore`, `SQLiteWorkerClient`, `ResolveSymbolReference`, `@specd/sdk`, and `@specd/cli` require no changes.

## Technical context

- **Constraint discovered:** `SQLiteWorkerClient.maxPendingOperations` defaults to `256` (`packages/code-graph/src/infrastructure/sqlite/sqlite-worker-client.ts:189,507-511`). Each project-relative `resolveFileSelector` call issues 2 parallel RPCs (`getFile` + `getDocument`) followed by 2 more (`findFilesByProjectRelativePath` + `findDocumentsByProjectRelativePath`), so `>= 128` unique files saturates the queue in a single microtask tick.
- **Verified downstream path:** `ResolveSymbolReference.executeBatch` (`packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts`) already executes batched store queries (~10 RPCs total) and has no unbounded `Promise.all` over inputs or files.
- **Alternatives ruled out:**
  - _Raising `maxPendingOperations` in `SQLiteWorkerClient`:_ Only shifts the failure threshold; any fixed limit still fails on larger batches.
  - _Adding new batch store RPCs (`findFilesByProjectRelativePaths` / `findDocumentsByProjectRelativePaths`):_ Unnecessary to eliminate the overload bug and would widen blast radius into `GraphStore`, `SQLiteGraphStore`, and worker protocol (which have active spec overlaps).
- **Spec overlap awareness:** `code-graph:composition` currently overlaps with `fs-decouple-03c-graph-spec-indexing-via-repository`, `graph-flows-15-call-site-search-surface`, and `graph-search-bounded-symbol-store`. The user confirmed proceeding with `code-graph:composition` in scope.

## Open questions

None.
