# Tasks: code-graph-indexing-memory-bounds

## 1. Baseline Benchmark & Graph Snapshot Capture

- [x] 1.1 Capture baseline indexing memory, timing, and graph-content snapshots on `specd` and `../iccms`
      `scratch/`: baseline script and snapshot outputs — record pre-change peak RSS, heap, duration, and canonical sorted table/FTS snapshots for both this repository and `../iccms`
      Approach: run `node packages/cli/dist/index.js graph index --force` with memory/timing instrumentation on both repos and export deterministic SQLite table counts/hashes and sample FTS query results for post-change exact equivalence diffing
      (Req: Bounded analysis memory, scenario: Bounded-memory indexing produces exact graph-content equivalence)

## 2. GraphStore Port Summary Contracts (Block A)

- [x] 2.1 Add summary value types and explicit abstract summary methods to `GraphStore`
      `packages/code-graph/src/domain/ports/graph-store.ts`: `FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary`, `GraphStore` — declare readonly interfaces and 4 explicit `abstract` methods (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`) with complete JSDoc
      Approach: omit `content` and `description` from file/document/spec summaries, and omit `comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath` from `SymbolSummary`
      (Req: Metadata-only and lightweight summary queries)
- [x] 2.2 Re-export new summary types from package barrels
      `packages/code-graph/src/domain/index.ts`, `src/ports.ts`, `src/public.ts`, `src/index.ts` — export `FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary`
      Approach: add named type re-exports alongside `GraphStore` exports per `default:_global/architecture`
      (Req: Metadata-only and lightweight summary queries)
- [x] 2.3 Implement summary methods on `InMemoryGraphStore` and test mocks
      `packages/code-graph/test/helpers/in-memory-graph-store.ts` (and any unit-test mock `GraphStore` subclasses) — implement `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`
      Approach: project stored nodes to summary shapes preserving exact filtering and `line, column, id` ordering semantics
      (Req: Metadata-only and lightweight summary queries)

## 3. SQLite Database: Summary Queries, TEMP-Table Staging & SQL-Side FTS (Block A)

- [x] 3.1 Implement content-free summary queries in `SQLiteGraphDatabase`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries` — targeted SQL `SELECT` projections
      Approach: omit `content`/`description` and persistence-only symbol text columns in SQL `SELECT` clauses; keep exact `WHERE` predicates, parameter chunking, and `ORDER BY line ASC, column ASC, id ASC` for `findSymbolSummaries`; return `[]` immediately for empty `filePaths`
      (Req: Bounded-memory FTS rebuild and summary queries)
- [x] 3.2 Implement SQLite `TEMP` staging table lifecycle and per-chunk stage methods in `SQLiteGraphDatabase`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `beginBulkStagingSession`, `stageBulkFiles`, `stageBulkDocuments`, `stageBulkSymbols`, `stageBulkSpecs`, `stageBulkRelations`, `stageBulkReferenceFacts`, `stageBulkObservations`, `stageBulkRemovals`, `rollbackBulkStagingSession` — write incoming chunks straight into `temp.stage_*` tables
      Approach: configure temp storage under `{configPath}/tmp`, create `temp.stage_*` tables on session start, insert each bounded chunk via prepared statements inside a local temp-table transaction (no main-DB transaction spanning RPCs), and drop all `temp.stage_*` tables on rollback or error
      (Req: Bulk indexing support)
- [x] 3.3 Implement single-transaction set-based `commitBulkStagingSession` in `SQLiteGraphDatabase`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `commitBulkStagingSession` — transfer all `temp.stage_*` tables into main tables atomically in one transaction
      Approach: run one `db.transaction(...)` performing replace/removals via `temp.stage_removals`, `INSERT OR REPLACE INTO ... SELECT ... FROM temp.stage_*`, SQL-side relation endpoint validation and deduplication across all relation families, metadata updates, dropping all `temp.stage_*` tables BEFORE calling `rebuildFtsIndexesInTransaction`, and emitting all serializable progress stages
      (Req: Bulk indexing support, Single-session bulk indexing)
- [x] 3.4 Rewrite `rebuildFtsIndexesInTransaction` for zero-JS-heap content FTS and cursor `symbol_fts`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `rebuildFtsIndexesInTransaction` — eliminate `.all()` over `files`, `documents`, `specs`, and `symbols`
      Approach: use pure SQL `INSERT INTO spec_fts/document_fts/file_content_fts SELECT ...` and `.iterate()` cursor for `symbol_fts` with minimal `logicalNames` lookup cleared immediately after loop
      (Req: Bounded-memory FTS rebuild and summary queries)

## 4. SQLite Worker Protocol, Client, Worker & Store Wiring (Block A)

- [x] 4.1 Add summary RPC operations to SQLite worker protocol and client
      `packages/code-graph/src/infrastructure/sqlite/sqlite-worker-protocol.ts`, `sqlite-worker-client.ts` — add `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`
      Approach: declare serializable request/result DTOs in `SQLiteWorkerOperationMap` and typed wrappers on `SQLiteWorkerClient`
      (Req: Bounded-memory FTS rebuild and summary queries)
- [x] 4.2 Switch `sqlite-worker.ts` bulk session handlers from JS arrays to `SQLiteGraphDatabase` `TEMP` staging
      `packages/code-graph/src/infrastructure/sqlite/sqlite-worker.ts`: `WorkerBulkSession`, `beginBulkIndexSession`, `stageBulk*`, `commitBulkIndex`, `rollbackBulkIndexSession` — remove all row arrays from `WorkerBulkSession`
      Approach: keep only session state (`active`/`committing`/`rolling-back`/`finished`), generation, and scalar metadata on `WorkerBulkSession`; forward every `stageBulk*` directly to `database.stageBulk*`, `commitBulkIndex` to `database.commitBulkStagingSession`, and `rollbackBulkIndexSession` to `database.rollbackBulkStagingSession`; wire summary RPC handlers
      (Req: Bulk indexing support)
- [x] 4.3 Wire summary query methods on `SQLiteGraphStore` and update `CodeGraphProviderImpl`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-store.ts`, `packages/code-graph/src/composition/code-graph-provider.ts` — implement the 4 summary methods on `SQLiteGraphStore` and switch `runReplacesWholeGraph` to `getAllFileSummaries()` / `getAllDocumentSummaries()`
      Approach: forward directly to worker client RPCs; guard empty `filePaths` before RPC in `findSymbolSummaries`
      (Req: Metadata-only and lightweight summary queries, Bounded-memory FTS rebuild and summary queries)

## 5. Slim `InMemoryIndexSession` (Block B)

- [x] 5.1 Remove dead document, spec, and relation/hierarchy retention from `InMemoryIndexSession`
      `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`: `documents`, `registerDocument`, `relationsList`, `relationsKeys`, `hierarchyFactsByKey`, `specs`, `specsBySymbolId`, `symbolsBySpecId` — eliminate write-only memory leaks
      Approach: make `registerDocument` not store `DocumentNode` content in memory, and keep `addRelations` computing only `ResolutionStep` entries into `resolutionStepsByKey` without retaining `relationsList`/`relationsKeys`/`hierarchyFactsByKey`
      (Req: Bounded analysis memory)
- [x] 5.2 Store lightweight resolution-only symbol projections and compact cross-file analysis stubs in `InMemoryIndexSession`
      `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`: `toSessionSymbol`, `hydratePersistedFile`, `registerAnalysis` — strip persistence-only symbol text and heavy per-file analysis fields
      Approach: project symbols to resolution-only fields (`id`, `name`, `kind`, `filePath`, `parentId`, line/column bounds, `returnPrincipal*`); retain in `this.analyses` only compact cross-file metadata (`fileId`, `filePath`, `contentHash`, `workspace`, `projectRelativePath`, `language`, `namespace`, `namespaceSeparator`, shared `symbols` array reference, and cross-file `parserState` keys `reExports`/`allExport`/`packageName` only), dropping `fileDescription`, duplicated `referenceFacts`, `imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, and local `parserState`
      (Req: Bounded analysis memory)
- [x] 5.3 Verify cross-file adapter lookups against compact session stubs
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts` (and verify TS/Python/PHP adapters) — ensure cross-file calls only rely on `findSymbolsByFile` or compact cross-file stub fields
      Approach: update `go-language-adapter.ts:1033` to use `session.findSymbolsByFile(peer)` directly if cleaner, and confirm TS (`reExports`), Python (`reExports`, `allExport`), Go (`packageName`), and PHP (`namespace`, `symbols`) work unchanged
      (Req: Bounded analysis memory)

## 6. IndexCodeGraph Pipeline Streaming & Cleanup (Block B)

- [x] 6.1 Switch discovery, spec diffing, and incremental hydration to summary reads and fix double-hydration
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `execute` — use `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries()` and track `hydratedPaths`
      Approach: replace `getAllFiles()`/`getAllDocuments()`/`getAllSpecs()`/`findSymbols()` in discovery, specs, and hydration; track `hydratedPaths: Set<string>` so Pass 1 end loop never re-fetches or re-registers already-hydrated unchanged files
      (Req: Bounded analysis memory)
- [x] 6.2 Stage Pass 1 metadata (without `content`) and per-file analysis facts to disk chunks
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `StagedFileMetadata`, `StagedDocumentMetadata`, `StagedFileAnalysisEntry`, Pass 1 loop — separate `pass1-meta-XXXXX.json` and `pass1-analysis-XXXXX.json`
      Approach: omit raw `content` from `chunkFiles`/`chunkDocuments` and `pass1-meta-*.json`; write compact own-file `FileAnalysis` (with `referenceFacts: { localBindings }` only, no `fileDescription`) to `pass1-analysis-XXXXX.json`; stop calling `session.registerDocument(document)`
      (Req: Bounded analysis memory)
- [x] 6.3 Read `pass1-analysis-*.json` chunk-by-chunk in Pass 2 and clear intermediate maps
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: Pass 2.1, Pass 2.2, Pass 2.3 — stream staged per-file analyses per chunk
      Approach: iterate `pass1AnalysisChunkFiles` for import resolution (2.1), return-principal resolution (2.2, skipping chunks with `hasReturnPrincipalFacts === false`), and relation building (2.3); delete each file from `resolvedImportsByFile` as Pass 2.3 processes it, and clear `importedSymbolByLocalName` after local bindings are mapped
      (Req: Bounded analysis memory)
- [x] 6.4 Stream file/document `content` from disk in 2 MiB mini-batches and chunk all bulk writes
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: Bulk Load phase — read `content` from `absPath` in `CONTENT_PERSIST_BATCH_BYTES` (2 MiB) mini-batches directly into `writeSession.writeFiles`/`writeDocuments`, and chunk `writeSpecs`, `writeReferenceFacts`, `writeObservations`, and final `writeRelations` (`BULK_FACT_CHUNK_SIZE = 5000`)
      Approach: wrap disk re-reads in `try/catch` to handle vanished/unreadable files with a non-fatal diagnostic; release `allSpecs` and chunk buffers as each batch completes
      (Req: Bounded analysis memory, Single-session bulk indexing)

## 7. Automated Tests, Documentation & Quality Gates

- [x] 7.1 Add SQLite store & worker tests for summary queries, `TEMP`-table staging, rollback, and SQL-side FTS
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` (and worker/database tests) — verify summary projections omit `content`/heavy text, multi-chunk `TEMP` staging commits atomically and cleans up on rollback/failure, and SQL-side/cursor FTS produces identical search hits
      Approach: add focused Given/When/Then Vitest integration tests using temporary `os.tmpdir()` directories
      (Req: Metadata-only and lightweight summary queries, Bulk indexing support, Bounded-memory FTS rebuild and summary queries)
- [x] 7.2 Add `IndexCodeGraph` and `InMemoryIndexSession` tests for memory bounds, staging, and hydration deduplication
      `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`, `in-memory-index-session.spec.ts` — verify summary read calls, no `DocumentNode` content in session, stripped session symbol fields, no `content` in `pass1-meta-*.json`, disk-streamed content persistence, and single-entry `symbolsByName` after incremental hydration
      Approach: add unit/integration Vitest cases with mocked `GraphStore` spy assertions and real staging-dir inspection
      (Req: Bounded analysis memory)
- [x] 7.3 Update `docs/code-graph/` if affected and verify JSDoc compliance
      `docs/code-graph/` — check and update any `GraphStore` or indexer docs referencing store methods or memory staging; ensure all new/modified symbols have complete JSDoc
      Approach: inspect `docs/code-graph/` files and align with new summary methods and bounded-memory staging
      (Req: Metadata-only and lightweight summary queries)
- [x] 7.4 Run full build, typecheck, lint, and test suites
      `packages/code-graph` and workspace root — run `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm --filter @specd/code-graph test`
      Approach: fix any TypeScript strict-mode, ESLint, or test regressions until completely green
      (Req: Bounded analysis memory, Bulk indexing support)

## 8. Post-Change Benchmark, Equivalence Verification & Follow-Up Issue

- [x] 8.1 Re-run memory/timing benchmarks and verify exact graph-content equivalence on `specd` and `../iccms`
      `scratch/`: post-change benchmark & diff script — compare peak RSS, heap, duration, and full SQLite graph content against Task 1.1 baselines on both this repository and `../iccms`
      Approach: run `graph index --force` and incremental re-index on both repos, diff all persisted tables and sample FTS queries against baseline snapshots, and confirm 0 content differences plus measurable RAM reduction
      (Req: Bounded analysis memory, scenario: Bounded-memory indexing produces exact graph-content equivalence)
- [x] 8.2 Create follow-up issue for Block C (independent indexing-only database behind a storage-neutral port)
      Issue tracker (confirm GitHub `gh issue create` with user) — document Block C scope: moving remaining `InMemoryIndexSession` lookup maps (`symbolsBy*`, `logicalSymbols`, `publicBindings`, `localBindings`, `resolutionSteps`) into an independent indexing-only database accessed via a dedicated storage-neutral port decoupled from SQLite
      Approach: include before/after metrics from Task 8.1 and hexagonal port design constraints
      (Req: Bounded analysis memory)
