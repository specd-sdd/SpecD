# Design: code-graph-bounded-resolution-normalization

## Overview

`CodeGraphProviderImpl.resolveSymbolReferences` normalizes raw project-relative `filePath` values to canonical workspace paths via `normalizeResolutionInputs` before invoking `ResolveSymbolReference.executeBatch`. Today, `normalizeResolutionInputs` fans out `resolveFileSelector` across every unique `filePath` with an unbounded `Promise.all`. Because each project-relative `resolveFileSelector` call issues 2 parallel SQLite worker RPCs (`getFile` + `getDocument`) followed by 2 more (`findFilesByProjectRelativePath` + `findDocumentsByProjectRelativePath`), any batch touching 128 or more unique files immediately queues 256+ concurrent operations on `SQLiteWorkerClient` (`maxPendingOperations = 256`) and throws `StoreOverloadError`.

This change bounds file-selector normalization concurrency in `CodeGraphProviderImpl.normalizeResolutionInputs` using the existing `mapWithConcurrency` domain helper with a concurrency ceiling of `16`, keeping peak in-flight worker RPCs at `32` (`16 * 2`) regardless of batch size.

## Affected areas

- `packages/code-graph/src/composition/code-graph-provider.ts`
  - Import `mapWithConcurrency` from `../domain/services/map-with-concurrency.js`.
  - Add module-private constant `RESOLUTION_NORMALIZATION_CONCURRENCY = 16` with JSDoc explaining the bound relative to `resolveFileSelector` (2 concurrent store RPCs per step -> peak 32 in-flight RPCs vs `SQLiteWorkerClient.maxPendingOperations = 256`).
  - Refactor `CodeGraphProviderImpl.normalizeResolutionInputs` (lines 1123–1153) to:
    1. Extract deduplicated unique non-undefined `input.filePath` values in encounter order.
    2. Resolve those unique paths via `mapWithConcurrency(uniqueFilePaths, RESOLUTION_NORMALIZATION_CONCURRENCY, (filePath) => resolveFileSelector(filePath, { store: this.store, ...(this.projectRoot !== undefined ? { projectRoot: this.projectRoot } : {}) }))`.
    3. Build a `Map<string, ResolvedFileSelector[]>` from `uniqueFilePaths` to their resolved arrays.
    4. Synchronously map `inputs` in original order using the map, preserving exact workspace/path disambiguation semantics.
- `packages/code-graph/test/composition/code-graph-provider.spec.ts`
  - Add unit test verifying deduplication, bounded concurrency ceiling (`<= 16` concurrent `resolveFileSelector` / `<= 32` concurrent store operations), and order/disambiguation preservation on a batch with > 128 unique `filePath` values plus duplicates.
  - Add SQLite integration test (using `os.tmpdir()` with cleanup) calling `provider.resolveSymbolReferences` on > 130 unique project-relative `filePath` values (210+ total inputs including repeated files) against the real default `SQLiteWorkerClient` (`maxPendingOperations = 256`) and verifying it completes without `StoreOverloadError` and returns ordered results.

## Architecture & Layering Compliance

Checked against `default:_global/architecture`, `default:_global/conventions`, `default:_global/testing`, `default:_global/docs`, and `default:_global/cross-platform`:

- **Hexagonal layers:** `composition/code-graph-provider.ts` imports `mapWithConcurrency` from `domain/services/map-with-concurrency.js` (outer composition layer importing pure domain service; no reverse dependency, no I/O added to domain).
- **TypeScript conventions:** Strict mode (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESM `.js` import specifier, named exports only, no `any`, explicit return types preserved.
- **Documentation (`default:_global/docs`):** No public API, factory signature, CLI option, or config contract changes, so no updates to `docs/` are required. JSDoc is added to the new module-private constant and kept accurate on `normalizeResolutionInputs`.
- **Cross-platform:** No platform-specific path logic is introduced; tests use `node:path` and `os.tmpdir()` with cleanup.

## Data flow & Control flow

```
inputs: readonly ResolveSymbolReferenceInput[]
  │
  ├─ 1. Collect uniqueFilePaths: string[]
  │     (unique non-undefined input.filePath values, preserving first-seen order)
  │
  ├─ 2. If uniqueFilePaths.length === 0 → return inputs
  │
  ├─ 3. resolvedLists = await mapWithConcurrency(
  │       uniqueFilePaths,
  │       RESOLUTION_NORMALIZATION_CONCURRENCY, // 16
  │       (filePath) => resolveFileSelector(filePath, {
  │         store: this.store,
  │         ...(this.projectRoot !== undefined ? { projectRoot: this.projectRoot } : {}),
  │       }),
  │     )
  │
  ├─ 4. Build resolvedByPath = new Map<string, ResolvedFileSelector[]>()
  │     for i in 0..uniqueFilePaths.length - 1:
  │       resolvedByPath.set(uniqueFilePaths[i]!, resolvedLists[i]!)
  │
  └─ 5. Return inputs.map((input) => {
          if (input.filePath === undefined) return input
          const resolved = resolvedByPath.get(input.filePath) ?? []
          const workspaceMatch = resolved.filter((entry) => entry.workspace === input.workspace)
          const selected =
            workspaceMatch.length === 1
              ? workspaceMatch[0]
              : resolved.length === 1
                ? resolved[0]
                : undefined
          if (selected === undefined) return input
          return {
            ...input,
            workspace: selected.workspace,
            filePath: selected.canonicalPath,
          }
        })
```

## Error handling & Edge cases

- **Empty `inputs` or no `filePath` values:** `uniqueFilePaths.length === 0` short-circuits immediately with zero store calls and returns `inputs`.
- **Empty string `filePath` (`""` or whitespace):** `resolveFileSelector` rejects with `InvalidGraphSelectorError` (`INVALID_GRAPH_SELECTOR`); `mapWithConcurrency` stops scheduling further work after the first rejection, allows in-flight mappers to settle, and rethrows that exact error.
- **Duplicate `filePath` values across multiple symbols:** Deduplicated before `mapWithConcurrency`, so each unique `filePath` invokes `resolveFileSelector` at most once.
- **Ambiguous or missing file selectors:** When neither `workspaceMatch.length === 1` nor `resolved.length === 1`, the original `input` is returned unchanged (preserving existing behavior).
- **Large batches (e.g., 150–1000+ unique files):** Peak concurrent `resolveFileSelector` calls = `16`, peak concurrent `GraphStore` RPCs = `32` (2 per `resolveFileSelector` phase), well below `SQLiteWorkerClient.maxPendingOperations = 256`.

## Key decisions

- **Decision:** Bound concurrency inside `CodeGraphProviderImpl.normalizeResolutionInputs` using `mapWithConcurrency` with `RESOLUTION_NORMALIZATION_CONCURRENCY = 16`.
  - **Rationale:** Matches `RESOLVER_CONCURRENCY = 16` already established in `packages/code-graph/src/application/services/resolve-graph-selector.ts:117`, requires zero `GraphStore` port or SQLite worker protocol changes, and keeps peak in-flight RPCs at 32 (8x headroom below 256).
- **Alternatives rejected:**
  - _Raising `SQLiteWorkerClient.maxPendingOperations`:_ Merely postpones failure to a higher file count instead of fixing unbounded fan-out.
  - _Adding batch `findFilesByProjectRelativePaths` / `findDocumentsByProjectRelativePaths` RPCs:_ Unnecessary to eliminate `StoreOverloadError` and would touch `code-graph:graph-store` and `code-graph:sqlite-graph-store` (both under heavy active overlap).

## Trade-offs

- **Sequentialized waves vs single batch SQL query:** For batches of 200+ unique files, bounded concurrency of 16 executes ~13–26 small worker waves instead of 1 SQL `IN (...)` query → Acceptable because each SQLite indexed lookup is sub-millisecond and total wall time for 200 files stays in the tens of milliseconds, while keeping port/protocol surface unchanged.

## Spec impact

`specd graph impact --spec "code-graph:composition" --direction dependents` reports `CRITICAL` risk with 29 affected specs (`sdk:build-implementation-review`, `cli:change-implementation`, `cli:graph-*`, `sdk:run-graph-*`, etc.) because `CodeGraphProvider` is the central facade.

- **Direct & transitive dependents assessment:** Every dependent spec continues to rely on the exact same `CodeGraphProvider.resolveSymbolReferences` signature, ordering, and disambiguation semantics. No dependent spec requires modification; `sdk:build-implementation-review` and `cli:change-implementation` benefit transparently because large symbol batches no longer fail with `StoreOverloadError`.

## Testing

**Automated tests** (in `packages/code-graph/test/composition/code-graph-provider.spec.ts`):

1. **Bounded concurrency & deduplication unit/facade test** (maps to `verify.md` scenario _"Batch symbol resolution bounds file-selector normalization concurrency"_):
   - **Given** a `CodeGraphProvider` wired to a custom/instrumented `GraphStore` that tracks `inFlight` and `maxInFlight` counts across `getFile`, `getDocument`, `findFilesByProjectRelativePath`, and `findDocumentsByProjectRelativePath` (yielding on a microtask/timer so concurrent calls overlap) and counts calls per `projectRelativePath`.
   - **When** `provider.resolveSymbolReferences(inputs)` is called with 150 unique project-relative `filePath` values plus 60 duplicate entries (210 total inputs, mixed order, including a workspace-disambiguated path and an unmapped path).
   - **Then** every unique `filePath` is queried at most once, `maxInFlight <= 32` (well below 256), and all 210 resolution results match exact input order and disambiguation semantics.
2. **Real SQLite worker integration test** (maps to `verify.md` scenario _"Batch symbol resolution bounds file-selector normalization concurrency"_):
   - **Given** an open `CodeGraphProvider` backed by the default `SQLiteGraphStore` (default `maxPendingOperations = 256`) in a unique `os.tmpdir()` directory (cleaned up in `finally`/`afterEach`) with 140 indexed files across a workspace.
   - **When** `provider.resolveSymbolReferences` is called with 210+ inputs spanning all 140 unique project-relative file paths.
   - **Then** the call succeeds without throwing `StoreOverloadError`, returns 210+ results in exact input order, and resolves the indexed symbols cleanly.

**Verification commands:**

- `pnpm --filter @specd/code-graph test -- test/composition/code-graph-provider.spec.ts`
- `pnpm build && pnpm typecheck && pnpm --filter @specd/code-graph test`
