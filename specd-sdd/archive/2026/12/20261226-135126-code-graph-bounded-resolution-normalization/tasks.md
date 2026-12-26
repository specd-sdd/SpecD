# Tasks: code-graph-bounded-resolution-normalization

## 1. Composition concurrency bound

- [x] 1.1 Import `mapWithConcurrency` and define concurrency ceiling constant
      `packages/code-graph/src/composition/code-graph-provider.ts`: `RESOLUTION_NORMALIZATION_CONCURRENCY` — import `mapWithConcurrency` from `../domain/services/map-with-concurrency.js` and define `const RESOLUTION_NORMALIZATION_CONCURRENCY = 16` with JSDoc
      Approach: match `RESOLVER_CONCURRENCY = 16` from `resolve-graph-selector.ts` so each wave of 16 `resolveFileSelector` calls issues at most 32 concurrent store RPCs against the 256-entry `SQLiteWorkerClient` queue
      (Req: Symbol-reference provider surface)
- [x] 1.2 Deduplicate unique file selectors and bound concurrency in `normalizeResolutionInputs`
      `packages/code-graph/src/composition/code-graph-provider.ts`: `CodeGraphProviderImpl.normalizeResolutionInputs` — replace unbounded `Promise.all(inputs.map(...))` with unique `filePath` extraction + `mapWithConcurrency(..., RESOLUTION_NORMALIZATION_CONCURRENCY, ...)`
      Approach: collect unique non-undefined `input.filePath` strings (short-circuit returning `inputs` if empty), resolve each once via `mapWithConcurrency`, store results in a `Map<string, ResolvedFileSelector[]>`, and synchronously map `inputs` preserving exact order and existing workspace/single-match disambiguation semantics
      (Req: Symbol-reference provider surface, scenario: Batch symbol resolution bounds file-selector normalization concurrency)

## 2. Automated tests

- [x] 2.1 Add bounded-concurrency and deduplication facade test
      `packages/code-graph/test/composition/code-graph-provider.spec.ts`: new test case under `resolveSymbolReferences` — verify deduplication, bounded store concurrency, and input-order/disambiguation preservation on >128 unique file paths
      Approach: instrument a `GraphStore` adapter to track `inFlight` and `maxInFlight` across `getFile`, `getDocument`, `findFilesByProjectRelativePath`, and `findDocumentsByProjectRelativePath` (yielding asynchronously so concurrent calls overlap) and per-path invocation counts; pass 210 inputs across 150 unique project-relative `filePath` values plus duplicates and assert each unique path is queried once, `maxInFlight <= 32`, and output order and workspace disambiguation match
      (Req: Symbol-reference provider surface, scenario: Batch symbol resolution bounds file-selector normalization concurrency)
- [x] 2.2 Add real SQLite worker integration test for large symbol-reference batches
      `packages/code-graph/test/composition/code-graph-provider.spec.ts`: new integration test — verify `resolveSymbolReferences` with >130 unique project-relative file paths (210+ inputs) succeeds against default `SQLiteGraphStore` (`maxPendingOperations = 256`) without `StoreOverloadError`
      Approach: create a temporary workspace and graph storage directory under `os.tmpdir()` (cleaned up in `finally`), index 140 files via `provider.index(...)`, invoke `provider.resolveSymbolReferences` with 210+ inputs spanning all 140 files, and assert zero `StoreOverloadError` and ordered resolutions
      (Req: Symbol-reference provider surface, scenario: Batch symbol resolution bounds file-selector normalization concurrency)

## 3. Verification

- [x] 3.1 Run package build, typecheck, and test suite
      `packages/code-graph`: verify `pnpm build && pnpm typecheck && pnpm --filter @specd/code-graph test` pass cleanly with zero lint or type errors
      Approach: execute the targeted `code-graph-provider.spec.ts` test first, then run full build, typecheck, and `@specd/code-graph` test suite
      (Req: Symbol-reference provider surface)
