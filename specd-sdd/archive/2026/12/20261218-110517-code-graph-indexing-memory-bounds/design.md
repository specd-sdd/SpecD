# Design: code-graph-indexing-memory-bounds

## Overview

This design bounds peak host and worker memory during `@specd/code-graph` indexing across two coordinated layers while preserving strict hexagonal separation (`GraphStore` stays 100% backend-neutral so `SQLiteGraphStore` can be swapped for any other storage backend without touching `IndexCodeGraph` or domain/application layers) and exact persisted graph-content equivalence:

1. **Block A — Storage-neutral summary queries, streaming SQLite `TEMP`-table bulk staging, SQL-side/cursor FTS rebuilds, and chunked RPCs:**
   - Add explicit abstract summary query methods (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`) on `GraphStore` returning lightweight metadata/resolution projections without raw `content` or persistence-only symbol text.
   - Replace `WorkerBulkSession` unbounded JS arrays in `sqlite-worker.ts` with SQLite `TEMP` staging tables (backed by `{configPath}/tmp`), keeping **no transaction open across RPCs** and committing atomically in one single SQLite transaction via set-based `INSERT ... SELECT`, then dropping `TEMP` tables **before** FTS5 rebuilds.
   - Rebuild `file_content_fts`, `document_fts`, and `spec_fts` with pure SQL `INSERT INTO ... SELECT ...` (zero worker JS heap), and stream `symbol_fts` via `.iterate()`.
   - Stream `referenceFacts`, `observations`, `specs`, and final relations into `writeSession` in bounded chunks, and read file/document `content` from disk in small bounded mini-batches (2–4 MiB) during bulk persistence instead of duplicating raw source text into `chunkFiles` / `pass1-*.json`.

2. **Block B — Slim `InMemoryIndexSession` and disk-staged per-file analysis facts:**
   - Remove dead write-only retention (`session.documents`, `relationsList`, `relationsKeys`, `hierarchyFactsByKey`, unused `specs`/`specsBySymbolId`/`symbolsBySpecId`).
   - Store lightweight resolution-only symbol projections (`SessionSymbol`) in `InMemoryIndexSession`, stripping persistence-only heavy fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`).
   - Stage heavy per-file `FileAnalysis` facts (`imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, `returnPrincipalFacts`, local `parserState`, `localBindings`) to Pass 1 disk stage chunks and read them chunk-by-chunk during Pass 2, retaining only compact cross-file metadata (`reExports`, `allExport`, `packageName`, `namespace`) in memory.
   - Release Pass 2 intermediate maps (`resolvedImportsByFile`, `importedSymbolByLocalName`) once consumed and eliminate the incremental double-hydration bug.

## Affected areas

### Blast Radius Assessment (`specd graph impact`)

- **Risk Level:** `CRITICAL` (98 affected files across `packages/code-graph` and `packages/cli`, 424 direct dependents).
- **Writable Scope:** All modified files live inside `packages/code-graph` (`owned` workspace). No `readOnly` workspaces or CLI/core/SDK files require changes.

### Files to Modify

| File (`packages/code-graph/...`)                                       | Symbols / Areas                                                                                                                                                                                                                     | Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/ports/graph-store.ts`                                      | `FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary`, `GraphStore`                                                                                                                                                      | Export 4 new readonly summary interfaces; add 4 explicit `abstract` methods (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`) on `GraphStore` with complete JSDoc. Update `CompatibilityIndexWriteSession` only if needed for test helpers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/domain/index.ts`, `src/ports.ts`, `src/public.ts`, `src/index.ts` | Barrel re-exports                                                                                                                                                                                                                   | Re-export `FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary` alongside `GraphStore` types per public export conventions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/domain/value-objects/index-session.ts`                            | `IndexSession`, `CrossFileMetadata`                                                                                                                                                                                                 | Keep `IndexSession` clean; expose compact cross-file lookup / lightweight symbol contract (`SessionSymbol` or `SymbolNode` with optional persistence-only fields undefined) and remove dead `registerDocument` retention requirement (or make `registerDocument` a no-op/removed if unused externally).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/application/use-cases/in-memory-index-session.ts`                 | `InMemoryIndexSession`                                                                                                                                                                                                              | Remove `documents` map content retention, remove dead `relationsList`/`relationsKeys`/`hierarchyFactsByKey`/`specs`/`specsBySymbolId`/`symbolsBySpecId` storage (keep `addRelations` deriving `ResolutionStep` directly into `resolutionStepsByKey`). Strip persistence-only fields when indexing symbols in `symbolsById`/`symbolsByFile`/`symbolsByName`. Store only compact cross-file analysis metadata in `analyses` (or `crossFileAnalysis`) instead of full `FileAnalysis` with duplicated `referenceFacts` and `fileDescription`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/application/use-cases/index-code-graph.ts`                        | `IndexCodeGraph.execute`                                                                                                                                                                                                            | 1) Use `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries()` instead of full-content reads. 2) Stage Pass 1 per-file analysis facts (`pass1-analysis-XXXXX.json`) and metadata-only file/document records + full `SymbolNode`s (`pass1-XXXXX.json`) without raw `content`. 3) In Pass 2.1, 2.2, 2.3, read per-file analysis facts chunk-by-chunk from `pass1-analysis-XXXXX.json` and pass them to `resolveImports` / return-principal resolution / `buildRelations`. 4) Clear `resolvedImportsByFile` and `importedSymbolByLocalName` as soon as consumed. 5) Fix incremental double-hydration (`L966-968` vs `L1522-1547`) by tracking `hydratedPaths` and skipping already-hydrated files. 6) In Bulk Load, read `file.content` / `document.content` from disk (`absPath`) in bounded mini-batches (default 2 MiB) directly into `writeSession.writeFiles`/`writeDocuments`, and stream `referenceFacts`, `observations`, `specs`, and final relations in bounded chunks (e.g. 5,000 items/batch).                                                                                         |
| `src/composition/code-graph-provider.ts`                               | `CodeGraphProviderImpl.runReplacesWholeGraph`                                                                                                                                                                                       | Use `getAllFileSummaries()` and `getAllDocumentSummaries()` instead of `getAllFiles()` and `getAllDocuments()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/infrastructure/sqlite/sqlite-worker-protocol.ts`                  | `SQLiteWorkerOperationMap`                                                                                                                                                                                                          | Add typed RPC operations `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`. Existing `stageBulk*` / `commitBulkIndex` / `rollbackBulkIndexSession` DTOs remain serializable and chunked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/infrastructure/sqlite/sqlite-worker-client.ts`                    | `SQLiteWorkerClient`                                                                                                                                                                                                                | Expose typed client calls for the 4 new summary RPC operations.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/infrastructure/sqlite/sqlite-worker.ts`                           | `WorkerBulkSession`, `bulkSessions`, `stageBulk*`, `commitBulkIndex`, `rollbackBulkIndexSession`                                                                                                                                    | Replace unbounded JS arrays in `WorkerBulkSession` with active SQLite `TEMP`-table staging handles delegated to `SQLiteGraphDatabase`. Keep session state machine (`active` / `committing` / `rolling-back` / `finished`) and lifecycle generation checks intact. Release session state before/on commit completion and drop `TEMP` tables on rollback or error.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/infrastructure/sqlite/sqlite-graph-database.ts`                   | `beginBulkStagingSession`, `stageBulk*`, `commitBulkStagingSession`, `rollbackBulkStagingSession`, `rebuildFtsIndexesInTransaction`, `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries` | 1) Implement `TEMP`-table DDL and per-chunk prepared-statement inserts (`temp.stage_files`, `temp.stage_documents`, `temp.stage_symbols`, `temp.stage_specs`, `temp.stage_relations`, `temp.stage_logical_symbols`, `temp.stage_logical_declarations`, `temp.stage_public_bindings`, `temp.stage_local_bindings`, `temp.stage_resolution_steps`, `temp.stage_index_coverage`, `temp.stage_observations`, `temp.stage_removals`). 2) Set `PRAGMA temp_store = FILE` (with `SQLITE_TMPDIR` / temp path under `{configPath}/tmp` where supported, or fallback cleanly) so large `TEMP` tables spill to disk rather than SQLite page RAM. 3) Implement single-transaction `commitBulkStagingSession` using set-based `INSERT ... SELECT` + `DELETE` from `TEMP` tables, drop all `TEMP` tables **before** calling `rebuildFtsIndexesInTransaction`. 4) Rewrite `rebuildFtsIndexesInTransaction` to use pure SQL `INSERT INTO ... SELECT ...` for `spec_fts`, `document_fts`, `file_content_fts` and `.iterate()` cursor for `symbol_fts`. 5) Implement the 4 summary `SELECT` queries omitting `content` and persistence-only symbol text columns. |
| `src/infrastructure/sqlite/sqlite-graph-store.ts`                      | `SQLiteGraphStore`                                                                                                                                                                                                                  | Implement `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries(filter)` delegating to worker RPCs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/infrastructure/tree-sitter/*-language-adapter.ts`                 | `typescript`, `python`, `go`, `php` adapters                                                                                                                                                                                        | Minimal alignment only where `session.getAnalysis(otherFile)` is called cross-file: `go-language-adapter.ts:1033` can call `session.findSymbolsByFile(peer)` directly; TS/Python/Go/PHP cross-file reads (`reExports`, `allExport`, `packageName`, `namespace`) continue to work transparently against the compact cross-file stub returned by `session.getAnalysis(otherFile)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `test/helpers/in-memory-graph-store.ts` & unit test mocks              | `InMemoryGraphStore` and mocked `GraphStore` ports                                                                                                                                                                                  | Implement the 4 new abstract summary methods on `InMemoryGraphStore` and any test mock `GraphStore` subclasses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### Documentation Updates (`docs/`)

- Check `docs/code-graph/` (e.g. architecture/store/indexer reference docs if they list `GraphStore` methods or indexing memory behavior) and update them to document the 4 new `GraphStore` summary methods (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`) and bounded-memory staging behavior. All new/modified TypeScript symbols MUST include complete JSDoc per `default:_global/docs`.

## New constructs

### 1. Summary Value Types (`packages/code-graph/src/domain/ports/graph-store.ts`)

```ts
/**
 * Content-free file metadata projection returned by {@link GraphStore.getAllFileSummaries}.
 */
export interface FileSummary {
  /** Workspace-prefixed canonical file path (e.g. `core:src/index.ts`). */
  readonly path: string
  /** Forward-slash project-relative path. */
  readonly projectRelativePath: string
  /** Detected language identifier. */
  readonly language: string
  /** Content hash of the indexed file. */
  readonly contentHash: string
  /** Owning workspace name. */
  readonly workspace: string
  /** Classification category (`source`, `test`, or `ignored`). */
  readonly category: FileCategory
  /** Optional enclosing namespace persisted for cross-file hydration. */
  readonly namespace?: string | undefined
  /** Optional separator joining namespace and symbol name. */
  readonly namespaceSeparator?: string | undefined
}

/**
 * Content-free document metadata projection returned by {@link GraphStore.getAllDocumentSummaries}.
 */
export interface DocumentSummary {
  /** Workspace-prefixed canonical document path. */
  readonly path: string
  /** Forward-slash project-relative path. */
  readonly projectRelativePath: string
  /** Content hash of the indexed document. */
  readonly contentHash: string
  /** Owning workspace name. */
  readonly workspace: string
}

/**
 * Content-free spec metadata projection returned by {@link GraphStore.getAllSpecSummaries}.
 */
export interface SpecSummary {
  /** Canonical workspace-prefixed spec identifier. */
  readonly specId: string
  /** Workspace-relative spec path. */
  readonly path: string
  /** Normalized spec title. */
  readonly title: string
  /** Metadata fingerprint / content hash of the indexed spec. */
  readonly contentHash: string
  /** Owning workspace name. */
  readonly workspace: string
}

/**
 * Resolution-only symbol projection returned by {@link GraphStore.findSymbolSummaries}.
 * Omits persistence-only heavy text fields (`comment`, `declarationText`, `returnTypeText`,
 * `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`).
 */
export interface SymbolSummary {
  /** Unique physical symbol identifier. */
  readonly id: string
  /** Declared symbol name. */
  readonly name: string
  /** Language-neutral symbol kind. */
  readonly kind: SymbolKind
  /** Owning workspace-prefixed canonical file path. */
  readonly filePath: string
  /** Optional enclosing parent symbol identifier. */
  readonly parentId?: string | undefined
  /** 1-based start line. */
  readonly line: number
  /** 0-based start column. */
  readonly column: number
  /** 1-based end line. */
  readonly endLine: number
  /** 0-based end column. */
  readonly endColumn: number
  /** Optional resolved logical return principal identifier. */
  readonly returnPrincipalLogicalId?: string | undefined
  /** Whether the resolved return principal requires promise/wrapper unwrapping. */
  readonly returnPrincipalRequiresUnwrap?: boolean | undefined
}
```

### 2. Explicit Abstract Methods on `GraphStore` (`packages/code-graph/src/domain/ports/graph-store.ts`)

```ts
  /**
   * Retrieves content-free metadata summaries for all persisted files.
   * @returns File summaries without raw source content or file descriptions.
   */
  abstract getAllFileSummaries(): Promise<FileSummary[]>

  /**
   * Retrieves content-free metadata summaries for all persisted documents.
   * @returns Document summaries without raw text content.
   */
  abstract getAllDocumentSummaries(): Promise<DocumentSummary[]>

  /**
   * Retrieves content-free metadata summaries for all persisted specs.
   * @returns Spec summaries without full markdown content or descriptions.
   */
  abstract getAllSpecSummaries(): Promise<SpecSummary[]>

  /**
   * Finds resolution-only symbol projections matching the given filter,
   * omitting persistence-only text fields and preserving `findSymbols` ordering.
   * @param filter - Symbol query filter.
   * @returns Matching lightweight symbol projections.
   */
  abstract findSymbolSummaries(filter: SymbolFilter): Promise<SymbolSummary[]>
```

### 3. Compact Cross-File Analysis Metadata (`packages/code-graph/src/application/use-cases/in-memory-index-session.ts`)

When `session.registerAnalysis` registers a file in Pass 1:

- Unpacks `referenceFacts` into `session`'s top-level maps (`declarationsByLogicalId`, `logicalSymbolsById`, `publicBindingsById`, `publicBindingsByRoute`, `localBindingsById`, `logicalDiagnosticsByKey`, `resolutionStepsByKey`, `hierarchyFactsByKey` -> only `resolutionStepsByKey`).
- Strips persistence-only fields from `SymbolNode` via a pure helper `toSessionSymbol(symbol: SymbolNode | SymbolSummary): SymbolNode` (producing a compact object with only `id`, `name`, `kind`, `filePath`, `parentId`, `line`, `column`, `endLine`, `endColumn`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`, plus empty/omitted heavy strings).
- Retains in `this.analyses` ONLY a minimal cross-file `FileAnalysis` stub containing:
  - `fileId`, `filePath`, `contentHash`, `workspace`, `projectRelativePath`, `language`, `namespace`, `namespaceSeparator`
  - `symbols`: reference to the already-indexed `this.symbolsByFile.get(filePath)` array (no duplicate array)
  - `imports: []`, `bindingFacts: []`, `callFacts: []`
  - `parserState`: ONLY cross-file keys when present (`reExports`, `allExport`, `packageName`), omitting `declarations`, `exportedNames`, `classes`, `fieldTypes`, `typeInfos`, `methodReceivers`, `pointerReceiverMethodIds`, `interfaceMethods`, `explicitAliases`, `returnTypeQualifiedKeys`, `requireRelations`, `dynamicLoaders`.
  - No `fileDescription`, no `referenceFacts`, no `throwFacts`, no `returnPrincipalFacts`, no `qualifiedReferenceFacts`.

### 4. Pass 1 Disk Staging Chunk Contracts (`packages/code-graph/src/application/use-cases/index-code-graph.ts`)

```ts
/**
 * Metadata-only file node record staged in Pass 1 without raw source `content`.
 */
interface StagedFileMetadata {
  readonly path: string
  readonly projectRelativePath: string
  readonly language: string
  readonly contentHash: string
  readonly workspace: string
  readonly category: FileCategory
  readonly description?: string | undefined
  readonly namespace?: string | undefined
  readonly namespaceSeparator?: string | undefined
}

/**
 * Metadata-only document node record staged in Pass 1 without raw text `content`.
 */
interface StagedDocumentMetadata {
  readonly path: string
  readonly projectRelativePath: string
  readonly contentHash: string
  readonly workspace: string
}

/**
 * Per-file Pass 1 analysis payload staged to disk and read back chunk-by-chunk during Pass 2.
 */
interface StagedFileAnalysisEntry {
  readonly filePath: string
  readonly analysis: FileAnalysis
}
```

Two stage file families per chunk index under `{storagePath}/tmp/index-stage-{ts}/`:

- `pass1-meta-XXXXX.json`: `{ files: StagedFileMetadata[], documents: StagedDocumentMetadata[], symbols: SymbolNode[] }` (full `SymbolNode` for persistence, zero file/document `content`).
- `pass1-analysis-XXXXX.json`: `StagedFileAnalysisEntry[]` (per-file `FileAnalysis` with `imports`, `bindingFacts`, `callFacts`, `returnPrincipalFacts`, `throwFacts`, `qualifiedReferenceFacts`, full `parserState`, and `referenceFacts: { localBindings }` only — omitting already-unpacked `declarations`/`logicalSymbols`/`publicBindings`/`steps`/`hierarchy`/`diagnostics` and omitting `fileDescription`).
- `pass2-XXXXX.json`: `{ relations: Relation[] }` (unchanged).

Constants:

- `CONTENT_PERSIST_BATCH_BYTES = 2 * 1024 * 1024` (2 MiB mini-batch ceiling when reading `content` from disk during bulk persistence).
- `BULK_FACT_CHUNK_SIZE = 5000` (bounded chunk size for `writeReferenceFacts`, `writeObservations`, `writeSpecs`, and final cross-file/spec `writeRelations`).

## Data models & Contracts

### SQLite `TEMP` Staging Schema (`packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`)

Because each open `SQLiteGraphStore` owns a single persistent worker connection and serializes operations FIFO, at most one active bulk staging session exists per connection (guarded by `sessionId` + `activeBulkSessionId`).

On `beginBulkStagingSession(sessionId, options)`:

1. Reject if another bulk staging session is already active on this connection.
2. Execute `DROP TABLE IF EXISTS temp.stage_*` defensively, then create `TEMP` tables mirroring the main v17 table columns:
   - `temp.stage_removals (kind TEXT NOT NULL, id TEXT NOT NULL)` (`kind IN ('file','document','spec')`)
   - `temp.stage_files` (columns matching `files`)
   - `temp.stage_documents` (columns matching `documents`)
   - `temp.stage_symbols` (columns matching `symbols`)
   - `temp.stage_specs` (columns matching `specs`)
   - `temp.stage_relations (source TEXT NOT NULL, target TEXT NOT NULL, type TEXT NOT NULL, metadata TEXT)`
   - `temp.stage_logical_symbols` (columns matching `logical_symbols`)
   - `temp.stage_logical_declarations` (columns matching `logical_declarations`)
   - `temp.stage_public_bindings` (columns matching `public_bindings`)
   - `temp.stage_local_bindings` (columns matching `local_bindings`)
   - `temp.stage_resolution_steps` (columns matching `resolution_steps`)
   - `temp.stage_index_coverage` (columns matching `index_coverage`)
   - `temp.stage_observations` (columns matching `indexed_input_observations`)
3. Track lightweight boolean flags / counts on `WorkerBulkSession` (`hasReferenceFacts: boolean`, `hasRemovals`, `replaceCodeGraph`, `rebuildSearchIndexes`, `vcsRef`, `graphFingerprint`, `indexedWorkspaces`, `clearGraphStaleLatch`) — **zero row arrays**.

On each `stageBulk*` RPC:

- Insert the incoming bounded chunk directly into the corresponding `temp.stage_*` table inside a short local transaction on `TEMP` tables (no write lock or transaction on the main database spans RPCs).
- Immediately return so the chunk array is GC'd in the worker.

On `commitBulkStagingSession(sessionId, onProgress)`:

1. Run **one single atomic `db.transaction(...)`** on the main database:
   - If `replaceCodeGraph`: clear main tables (same logic as `clearInTransaction`).
   - Otherwise, apply removals from `temp.stage_removals` (`file`, `document`, `spec`) using set-based `DELETE ... WHERE path IN (SELECT id FROM temp.stage_removals WHERE kind = 'file')` (avoiding huge JS `IN (...)` parameter lists!).
   - Transfer staged rows into main tables via set-based SQL:
     - `INSERT OR REPLACE INTO files SELECT ... FROM temp.stage_files` (emit `files` progress)
     - `INSERT OR REPLACE INTO documents SELECT ... FROM temp.stage_documents` (emit `documents` progress)
     - `INSERT OR REPLACE INTO symbols SELECT ... FROM temp.stage_symbols` (emit `symbols` progress)
     - `INSERT OR REPLACE INTO specs SELECT ... FROM temp.stage_specs` (emit `specs` progress)
     - If `hasReferenceFacts`: replace `logical_symbols`, `logical_declarations`, `public_bindings`, `local_bindings`, `resolution_steps`, `index_coverage` via `DELETE` + `INSERT OR REPLACE INTO ... SELECT ... FROM temp.stage_*` (emit `reference-facts` progress).
     - Transfer `temp.stage_observations` into `indexed_input_observations` (emit `observations` progress).
     - Deduplicate and validate `temp.stage_relations` in pure SQL against main endpoint tables (`files`, `symbols`, `logical_symbols`, `public_bindings`, `specs`) before `INSERT OR IGNORE INTO relations SELECT DISTINCT source, target, type, metadata FROM temp.stage_relations WHERE ...` — preserving exact endpoint-validation semantics for `IMPORTS`, `DEFINES`, `COVERS_FILE`, `COVERS_SYMBOL`, `DEPENDS_ON`, `SYMBOL_DEPENDENCY_RELATION_TYPES`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES` without loading all relations or endpoint sets into JS RAM (emit `relations` progress).
   - Persist `meta` (`lastIndexedRef`, `graphFingerprint`, `lastIndexedAt`, stale latch clearing).
   - **Drop all `temp.stage_*` tables** inside/before FTS rebuild so temp storage is freed before FTS work begins.
   - If `rebuildSearchIndexes`: emit `search-indexes` progress and call `rebuildFtsIndexesInTransaction(db)`.
2. In `finally`, ensure `temp.stage_*` tables are dropped and session map entry deleted.

On `rollbackBulkStagingSession(sessionId)`:

- Drop all `temp.stage_*` tables and delete session map entry. Main database is untouched.

## Approach & Execution flow

### Indexing Pipeline (`IndexCodeGraph.execute`)

1. **Discovery (0–5%)**:
   - Discover files/documents across workspaces and root `includePaths`, applying `sizeGate`.
   - Call `await this.store.getAllFileSummaries()` and `await this.store.getAllDocumentSummaries()` (no `content` loaded).
   - Compute fingerprints, diff new/changed/deleted/skipped files, and compute `affectedClosure` when `semanticRefreshRequired`.
2. **Incremental Hydration (before Pass 1)**:
   - Track `const hydratedPaths = new Set<string>()`.
   - If `persistedReferenceFacts !== undefined`:
     - Filter `retainedFiles` (unchanged `FileSummary[]`).
     - Call `await this.store.findSymbolSummaries({ filePaths: retainedFiles.map(f => f.path) })` (no heavy symbol text loaded).
     - Hydrate each retained file via `session.hydratePersistedFile(file, symbols)` and add `file.path` to `hydratedPaths`.
     - Hydrate retained reference facts via `session.hydrateReferenceFacts(...)`.
3. **Pass 1 — Per-File Extraction (7–50%)**:
   - Iterate chunks sequentially (20 MiB budget). For each file:
     - Read file buffer once, decode/analyze with adapter.
     - For non-code documents: push `StagedDocumentMetadata` (no `content`) to `chunkDocuments`; do **not** call `session.registerDocument(document)`.
     - For code files:
       - Register file metadata + analysis in `session` (which stores lightweight symbols + compact cross-file stub only).
       - Push `StagedFileMetadata` (no `content`) to `chunkFiles` and full `SymbolNode[]` to `chunkSymbols`.
       - Push `{ filePath, analysis: compactOwnFileAnalysis }` to `chunkAnalyses`.
     - In `finally`: `closeParserResourceEpoch(...)` and periodic `setImmediate` yield.
   - At chunk end, write `pass1-meta-XXXXX.json` and `pass1-analysis-XXXXX.json` to `stageDir`, letting `chunkFiles`, `chunkDocuments`, `chunkSymbols`, `chunkAnalyses` be GC'd.
   - For any unchanged file NOT in `processedPaths` AND NOT in `hydratedPaths` (e.g. when `persistedReferenceFacts === undefined`): fetch `findSymbolSummaries({ filePath })` and call `session.hydratePersistedFile(...)` (fixing the double-hydration bug — never call `registerAnalysis` on already-hydrated files).
4. **Between Passes — Package Preparation & Re-export Linking**:
   - Run `adapter.packageResolution.prepare` and `adapter.reExportLinking.link` using `session` (which has all compact cross-file metadata `reExports`, `allExport`, `packageName`, `namespace`, logical symbols, public bindings, and lightweight symbols).
5. **Pass 2.1 — Import Resolution (50–65%)**:
   - Iterate `pass1AnalysisChunkFiles` chunk-by-chunk: read `pass1-analysis-XXXXX.json` for the current chunk, resolve imports for each file using its staged `analysis`, record `resolvedImportsByFile` and `importedSymbolByLocalName`, then discard the chunk's `StagedFileAnalysisEntry[]`.
6. **Pass 2.2 — Return Principal Resolution**:
   - Seed `resolvedPrincipalBySymbolId` from hydrated lightweight symbols.
   - Iterate `pass1AnalysisChunkFiles` chunk-by-chunk: for files with `returnPrincipalFacts`, resolve against `resolvedImportsByFile.get(filePath)` and update `resolvedPrincipalBySymbolId` / `principalResolutionSteps`.
7. **Pass 2.3 — Relation Building (65–80%)**:
   - Iterate `pass1AnalysisChunkFiles` chunk-by-chunk: for each file, build scoped binding environment, resolve dependency facts, call `adapter.buildRelations(analysis, ...)`, emit `chunkRelations`, and **delete `resolvedImportsByFile.delete(prefixedPath)`** as each file finishes!
   - Write deduplicated `chunkRelations` to `pass2-XXXXX.json`.
   - After Pass 2.3 completes, `resolvedImportsByFile.clear()` (already empty) and delete `pass1-analysis-*.json` files if desired.
8. **Specs Indexing (80–83%)**:
   - Call `await this.store.getAllSpecSummaries()` (no `content` loaded) to build `existingSpecMap` and `knownSpecIds`.
   - Process specs, compute `coverageProjection` (hydrating retained files via `findSymbolSummaries` only if not already hydrated in `hydratedPaths`).
9. **Bulk Persistence (83–95%)**:
   - Build `referenceFacts` and `observations`, then `importedSymbolByLocalName.clear()`.
   - Open `writeSession = this.store.beginBulkIndexSession(...)`.
   - Send removals (`removeFiles`, `removeDocuments`, `removeSpecs`).
   - Iterate `pass1MetaChunkFiles`:
     - Read `pass1-meta-XXXXX.json`.
     - Stream `staged.files` to `writeSession.writeFiles` in mini-batches capped at `CONTENT_PERSIST_BATCH_BYTES` (2 MiB): for each file metadata, read `content` from `absolutePaths.get(file.path)` on disk, construct full `FileNode`, and flush batch when byte budget is reached.
     - Stream `staged.documents` to `writeSession.writeDocuments` in mini-batches capped at `CONTENT_PERSIST_BATCH_BYTES` (2 MiB): read and decode text `content` from `absolutePaths.get(doc.path)` on disk, construct full `DocumentNode`, and flush batch.
     - Enrich `staged.symbols` with `resolvedPrincipalBySymbolId` and call `writeSession.writeSymbols(enrichedSymbols)`.
   - Stream `allSpecs` to `writeSession.writeSpecs` in bounded chunks (`BULK_FACT_CHUNK_SIZE` / 2 MiB content budget), then clear `allSpecs`.
   - Iterate `pass2ChunkFiles`: read `pass2-XXXXX.json` and call `writeSession.writeRelations(staged.relations)`.
   - If `coverageProjectionRequired`: stream `referenceFacts` into `writeSession.writeReferenceFacts` in bounded chunks (`BULK_FACT_CHUNK_SIZE` per array: `logicalSymbols`, `declarations`, `publicBindings`, `localBindings`, `steps`, `coverage`).
   - Stream `observations` in chunks of `BULK_FACT_CHUNK_SIZE`.
   - Stream final `[...specDependencyRelations, ...coverageProjection.relations, ...crossFileOverrides]` in chunks of `BULK_FACT_CHUNK_SIZE`.
   - Call `await writeSession.commit()`.
10. **Cleanup (`finally`)**:
    - Close parser resource epoch and remove `stageDir`.

### Streaming FTS5 Rebuild (`SQLiteGraphDatabase.rebuildFtsIndexesInTransaction`)

1. `DELETE FROM symbol_fts; DELETE FROM spec_fts; DELETE FROM document_fts; DELETE FROM file_content_fts;`
2. `symbol_fts`:
   - Load minimal `logicalNames` map (`SELECT id, name, owner_id FROM logical_symbols` via `.iterate()`).
   - Prepare the existing `symbols` LEFT JOIN query and iterate with `.iterate()` (one row at a time — never `.all()`), computing `expandSymbolName(...)` and inserting into `symbol_fts`.
   - Clear `logicalNames`.
3. `spec_fts`, `document_fts`, `file_content_fts` (pure SQL, 0 JS heap):

   ```sql
   INSERT INTO spec_fts (spec_id, title, description, content)
   SELECT spec_id, title, description, content FROM specs;

   INSERT INTO document_fts (path, project_relative_path, content)
   SELECT path, project_relative_path, content FROM documents;

   INSERT INTO file_content_fts (path, content)
   SELECT path, content FROM files WHERE content IS NOT NULL;
   ```

## Error handling & Edge cases

- **File deleted or unreadable on disk between Pass 1 and Bulk Load**:
  - When re-reading `absPath` during Bulk Load to attach `content`, wrap `readFileSync(absPath)` in `try/catch`: if `ENOENT` or read failure occurs, persist `content: ''` (or omit optional `content` on `FileNode` / skip vanished document) and record a non-fatal diagnostic rather than crashing the entire bulk commit.
- **Empty collections in summary queries or chunked writes**:
  - `findSymbolSummaries({ filePaths: [] })` returns `[]` immediately without issuing a worker RPC (matching `findSymbols` behavior).
  - Empty chunks in `writeFiles`, `writeDocuments`, `writeSymbols`, `writeSpecs`, `writeRelations`, `writeReferenceFacts`, `writeObservations` are skipped cleanly.
- **SQLite `TEMP` table lifecycle on error / rollback / worker crash**:
  - If any `stageBulk*` RPC fails, `rollbackBulkStagingSession` drops all `temp.stage_*` tables; if `commitBulkStagingSession` fails inside `db.transaction`, SQLite rolls back the main DB transaction automatically and the `finally` block drops `temp.stage_*` tables.
  - If the worker terminates unexpectedly, SQLite automatically destroys all `TEMP` tables when the connection closes.
- **Concurrent bulk sessions on one worker**:
  - `beginBulkStagingSession` rejects with `StoreWorkerError` if another bulk session is already active on the same worker connection (preserving the single-active-writer invariant).
- **Cross-platform temp directory (`default:_global/cross-platform`)**:
  - Pass `stageDir` / `{configPath}/tmp` paths using `node:path`; never hardcode POSIX separators or `/tmp`. Ensure `{configPath}/tmp` exists before configuring SQLite temp storage.
- **Relation endpoint validation parity**:
  - SQL-based endpoint filtering from `temp.stage_relations` MUST match the exact endpoint rules currently enforced by `insertRelations` + `loadRelationEndpointIds`:
    - `IMPORTS`: `source` in `files` AND `target` in `files`
    - `DEFINES`: `source` in `files` AND `target` in `symbols`
    - `COVERS_FILE`: `source` in `specs` AND `target` in `files`
    - `COVERS_SYMBOL`: `source` in `specs` AND `target` in `logical_symbols`
    - `DEPENDS_ON`: `source` in `specs` AND `target` in `specs`
    - `SYMBOL_DEPENDENCY_RELATION_TYPES` (`CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`): `source` in `symbols` AND (`target` in `symbols` OR `target` in `public_bindings`)
    - `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`: `source` in `symbols` AND `target` in `symbols`
  - Deduplication across chunks uses `(source, target, type)` uniqueness (preserving first/deterministic metadata via `GROUP BY source, target, type` or `INSERT OR IGNORE` into `relations` which has `PRIMARY KEY (source, target, type)`).

## Key decisions

- **Decision 1: Explicit `abstract` summary methods on `GraphStore` (no default fallback methods)**
  - _Rationale_: Project is in alpha with `SQLiteGraphStore` as the sole production adapter, and `default:_global/architecture` requires explicit `abstract` methods on ports. Making them explicit ensures every future backend adapter implements content-free summary queries natively rather than silently falling back to full-content scans.
  - _Rejected alternative_: Optional/default fallback methods delegating to `getAllFiles()` — risks silent full-content scans in future adapters.
- **Decision 2: SQLite `TEMP` staging tables instead of cross-RPC transactions**
  - _Rationale_: `code-graph:sqlite-graph-store` forbids transactions spanning RPCs. `TEMP` tables allow each `stageBulk*` RPC to flush straight to SQLite without holding a main-DB write lock across RPCs, while `commitBulkStagingSession` commits atomically in one single main-DB transaction and drops `TEMP` tables before FTS rebuild.
  - _Rejected alternative_: Holding `BEGIN IMMEDIATE` across RPCs — violates the spec invariant and blocks concurrent reads on the worker.
- **Decision 3: Read file/document `content` from disk in 2 MiB mini-batches during Bulk Load**
  - _Rationale_: Eliminates both `chunkFiles` RAM accumulation and duplicating gigabytes of raw source code into `pass1-*.json` under `/tmp`, while keeping `files.content`/`documents.content` persisted in SQLite for `file_content_fts`, `document_fts`, and `--snippet`.
  - _Rejected alternative_: Writing raw `content` into `pass1-*.json` — doubles disk I/O and `/tmp` usage on large repos.
- **Decision 4: Keep `session.getAnalysis(otherFile)` returning a compact cross-file stub**
  - _Rationale_: Preserves the `IndexSession` / `LanguageAdapter` contract cleanly without forcing invasive rewrites across all 4 language adapters, while moving 95%+ of `FileAnalysis` memory (`imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, `returnPrincipalFacts`, local `parserState`) to Pass 1 chunk files on disk.
  - _Rejected alternative_: Replacing `InMemoryIndexSession` entirely with an independent indexing DB (Block C) — deferred to a dedicated follow-up issue behind a storage-neutral port once A + B are benchmarked and verified.

## Trade-offs

- **Extra disk read of source files during Bulk Load** → Mitigated by streaming in 2 MiB sequential mini-batches while files are still hot in the OS page cache from Pass 1; avoids writing/reading gigabytes of JSON in `/tmp`.
- **Two extra chunk reads of `pass1-analysis-*.json` in Pass 2 (Pass 2.1, 2.2, 2.3)** → Mitigated because Pass 2.2 only parses chunks that contain files with `returnPrincipalFacts` (can track a boolean `hasReturnPrincipalFacts` per chunk to skip chunks with none), and JSON chunks are bounded and OS-cached.
- **Remaining in-memory session lookup maps (`symbolsBy*`, `logicalSymbols`, `publicBindings`, `localBindings`, `resolutionSteps`)** → Much smaller once heavy text and per-file facts are stripped; if repositories with millions of symbols still need strictly $O(1)$ RAM, Block C (tracked in a follow-up issue behind an independent indexing-only port) will address them cleanly.

## Spec impact

- **Direct dependents of `code-graph:graph-store`**: `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:composition`, `code-graph:traversal`, `code-graph:hotspots`, `code-graph:resolve-symbol-reference`, `code-graph:staleness-detection`, `code-graph:get-graph-health`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`.
  - All existing `GraphStore` query/write methods (`getAllFiles`, `getAllDocuments`, `getAllSpecs`, `findSymbols`, etc.) remain intact with identical semantics; the 4 new summary methods are strictly additive. No downstream query spec breaks.
- **Direct dependents of `code-graph:indexer` and `code-graph:sqlite-graph-store`**: `code-graph:index-project-graph`, `code-graph:isolated-index-worker`, `code-graph:composition`, `sdk:run-graph-index`.
  - Persisted graph content, schema v17, `IndexResult`, progress events, and error contracts are unchanged. No downstream spec requires modification.

## Dependency map

```mermaid
graph LR
  IndexCodeGraph["IndexCodeGraph (application)"] --> GraphStore["GraphStore port (domain)"]
  IndexCodeGraph --> InMemoryIndexSession["InMemoryIndexSession (application)"]
  IndexCodeGraph --> DiskStage["Pass 1/2 Disk Stage (tmp)"]
  CodeGraphProvider["CodeGraphProviderImpl (composition)"] --> GraphStore
  SQLiteGraphStore["SQLiteGraphStore (infrastructure)"] -. implements .-> GraphStore
  SQLiteGraphStore --> SQLiteWorker["SQLiteWorker (worker_threads)"]
  SQLiteWorker --> SQLiteGraphDatabase["SQLiteGraphDatabase (TEMP staging + SQL FTS)"]
```

```
┌──────────────────────┐       ┌────────────────────────┐
│ IndexCodeGraph       │──────▶│ GraphStore (abstract)  │
│ (Pass 1 / 2 / Bulk)  │       │ + getAll*Summaries()   │
│   [CRITICAL]         │       │ + findSymbolSummaries()│
└──────────┬───────────┘       │ + beginBulkIndexSession│
           │                   └───────────┬────────────┘
           ▼                               │ implements
┌──────────────────────┐       ┌───────────▼────────────┐
│ InMemoryIndexSession │       │ SQLiteGraphStore       │
│ (lightweight symbols │       │   └─▶ SQLiteWorker     │
│  + cross-file stubs) │       │         └─▶ TEMP tables│
└──────────────────────┘       │             + SQL FTS5 │
                               └────────────────────────┘
```

## Migration / Rollback

- **Schema version**: Remains SQLite v17 (`SQLITE_SCHEMA_VERSION = 17`). No destructive database rebuild or migration is required.
- **Rollback**: Purely code-level; reverting the commit restores prior behavior with full compatibility against existing v17 databases.

## Testing

### Automated Tests (Vitest)

1. **`packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` (and `sqlite-graph-database.spec.ts` / `sqlite-worker.spec.ts`)**:
   - `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()` return exact metadata without `content` or `description`.
   - `findSymbolSummaries(filter)` matches `findSymbols(filter)` filtering and deterministic `line, column, id` ordering while omitting `comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`.
   - Bulk session stages multiple chunks of files, documents, symbols, specs, reference facts, observations, relations, and removals into SQLite `TEMP` tables; `commit()` persists atomically in one transaction and drops `TEMP` tables before FTS rebuild; `rollback()` and commit failure drop `TEMP` tables and leave main tables unchanged.
   - Multi-chunk `writeReferenceFacts` and `writeObservations` merge identically to single-chunk writes.
   - SQL-side `rebuildFtsIndexesInTransaction` (`file_content_fts`, `document_fts`, `spec_fts`) and cursor-based `symbol_fts` produce identical `searchSymbols()`, `searchSpecs()`, `searchDocuments()`, and source-content search results.
2. **`packages/code-graph/test/application/use-cases/index-code-graph.spec.ts` & `in-memory-index-session.spec.ts`**:
   - Discovery, spec diffing, and incremental hydration invoke `getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries` (never `getAllFiles`/`getAllDocuments`/`getAllSpecs`).
   - `InMemoryIndexSession` retains no `DocumentNode` content, strips persistence-only fields from symbols, and retains only compact cross-file metadata (`reExports`, `allExport`, `packageName`, `namespace`).
   - Pass 1 staging JSON files (`pass1-meta-*.json`) do not contain raw file/document `content`; bulk persistence streams `content` from disk in bounded mini-batches and persists exact `content` into the store.
   - Incremental run hydrates unchanged files once without duplicating entries in `symbolsByName`.
   - Full vs. incremental equivalence tests across TypeScript, Python, Go, PHP remain green.
3. **Full test suite & quality gates**:
   - `pnpm build`
   - `pnpm typecheck`
   - `pnpm --filter @specd/code-graph test`
   - `pnpm lint`

### Manual / Benchmark & Exact Graph-Content Equivalence Verification

1. **Baseline capture (before implementation, on current `HEAD`)**:
   - Run `node packages/cli/dist/index.js graph index --force` with memory/timing instrumentation (peak RSS, heapUsed, duration) on:
     1. This repository (`specd`)
     2. `../iccms`
   - Export a deterministic snapshot of the resulting SQLite graph tables (counts + sorted canonical hashes/rows of `files`, `documents`, `symbols`, `relations`, `specs`, `logical_symbols`, `logical_declarations`, `public_bindings`, `local_bindings`, `resolution_steps`, `index_coverage`, and sample FTS queries) for both repositories into scratch files.
2. **Post-implementation comparison**:
   - Rebuild (`pnpm build`), re-run `graph index --force` (and an incremental run) with the same instrumentation on both `specd` and `../iccms`.
   - Diff the full graph snapshots against the baselines: **0 content differences** on both repositories.
   - Report before/after peak RSS, heap, and duration for both repositories.
3. **Follow-up Issue (Block C)**:
   - After verification passes, create a tracking issue for Block C: backing remaining index-session state (`symbolsBy*`, `logicalSymbols`, `publicBindings`, `localBindings`, `resolutionSteps`) with an independent indexing-only database behind a dedicated storage-neutral port (not coupled to SQLite).

## Open questions

None. All architectural, port-boundary, and verification questions are resolved.
