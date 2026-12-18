# Proposal: code-graph-indexing-memory-bounds

## Motivation

Indexing large repositories with `@specd/code-graph` currently consumes gigabytes of RAM because multiple full copies of repository source code and per-file semantic analysis facts are retained simultaneously across the host V8 heap and the SQLite worker thread heap. Bounding indexing memory now is critical to keep `@specd/code-graph` viable on large monorepos and production codebases without OOM failures.

## Current behaviour

Although `IndexCodeGraph` parses files one by one inside 20 MiB chunks, closes native parser resources per file (`closeParserResourceEpoch`), and writes `pass1-*.json` / `pass2-*.json` staging files to disk, five concrete retention points defeat memory bounds:

1. **SQLite worker buffers the entire generation in RAM (`WorkerBulkSession`)**: `SQLiteGraphStore.beginBulkIndexSession` forwards `stageBulk*` RPC chunks to `sqlite-worker.ts`, which appends every chunk into unbounded JS arrays (`files`, `documents`, `symbols`, `specs`, `relations`, `referenceFacts`, `observations`) until `commitBulkIndex()`. During commit, each `insert*` allocates a parallel `SqliteBindValue[][]` array, `insertRelations` materializes endpoint candidate sets across 5 tables, and `bulkSessions.delete()` runs only in `finally` after FTS rebuild.
2. **FTS5 rebuild loads all full tables into worker JS RAM**: `rebuildFtsIndexesInTransaction` runs `.all()` on `symbols` (+ joins), `logical_symbols`, `specs`, `documents`, and `files` (including full `files.content` for the entire repository), pinning all 5 arrays in the same scope while `WorkerBulkSession` still holds another copy of `files.content`. Three of the four FTS tables (`file_content_fts`, `document_fts`, `spec_fts`) do zero JS transformation.
3. **Discovery loads full `content` of all existing files and documents on every run**: `IndexCodeGraph.execute()` calls `store.getAllFiles()` and `store.getAllDocuments()`, which `SELECT *` including full `content`, structured-clone the entire repo text across the worker boundary, and keep `existingFiles` / `existingDocuments` in scope for the entire run, even though indexing only uses metadata (`path`, `contentHash`, `workspace`, `language`, `category`, `projectRelativePath`, `namespace`, `namespaceSeparator`).
4. **Host `InMemoryIndexSession` and `IndexCodeGraph` retain dead, duplicated, and per-file-only data**:
   - `session.documents` stores full `DocumentNode` (including full text `content`) for every non-code file and is never read anywhere (write-only leak).
   - `session.relationsList`, `relationsKeys`, and `hierarchyFactsByKey` are write-only (`addRelations` is only called to populate `resolutionStepsByKey`).
   - `session.analyses` pins every file's complete `FileAnalysis` (`imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, `returnPrincipalFacts`, `parserState`, `fileDescription`, plus duplicated `referenceFacts` and `symbols`) until run end, even though cross-file `getAnalysis` calls only ever read 4 compact facts (`reExports`, `allExport`, `packageName`, `namespace`).
   - `symbolsById` / `symbolsByFile` / `symbolsByName` retain persistence-only heavy text fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`) that Pass 2 never reads.
   - `chunkFiles` / `pass1-*.json` copy full file `content` into memory and `/tmp` staging even though the source files already exist on disk.
   - Incremental runs double-hydrate unchanged files (`hydratePersistedFile` + re-fetching `findSymbols` and calling `registerAnalysis`), duplicating entries in `symbolsByName`.
5. **Monolithic worker RPC transfers**: `writeReferenceFacts`, `writeSpecs`, `writeObservations`, and the final cross-file/spec `writeRelations` cross `postMessage` in single giant payloads while host-side session structures remain pinned, causing a 2x structured-clone peak.

## Proposed solution

Address both the storage/worker layer (**Block A**) and the host indexing session (**Block B**) while preserving exact graph-content equivalence:

### Block A — Storage-neutral port contracts + SQLite adapter streaming, FTS rebuilds, and chunked RPCs

All changes respect the hexagonal boundary: `GraphStore` remains completely storage-neutral (so `SQLiteGraphStore` can be replaced by any other backend adapter without changing `IndexCodeGraph` or domain/application code), while SQLite-specific optimizations stay encapsulated inside `SQLiteGraphStore`:

- **Storage-neutral `GraphStore` port contracts (`code-graph:graph-store`)**:
  - **Metadata-only summary reads**: Add explicit abstract methods `getAllFileSummaries()`, `getAllDocumentSummaries()`, and `getAllSpecSummaries()` returning metadata without `content`, plus `findSymbolSummaries(filter)` returning resolution-only symbol fields without heavy persistence-only text (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`). Use them in `IndexCodeGraph` (discovery, spec diffing, and incremental unchanged-file hydration) and `CodeGraphProviderImpl.runReplacesWholeGraph`.
  - **Bounded-memory bulk write session & search rebuild expectations**: Clarify that `beginBulkIndexSession` accepts bounded chunks for every node, reference-fact, observation, and relation family, and that backend implementations SHOULD stream/stage chunks without buffering the entire generation or full file/document/spec contents in JS heap memory.
- **SQLite adapter implementation (`code-graph:sqlite-graph-store`, encapsulated in `infrastructure/sqlite/`)**:
  - **Temp-table staging in the SQLite worker**: Replace `WorkerBulkSession` JS arrays with SQLite `TEMP` staging tables on the worker connection (using `{configPath}/tmp` for SQLite temp store). Each `stageBulk*` RPC inserts its bounded chunk directly into `TEMP` tables and immediately releases JS references. `commitBulkIndex` still runs as **one atomic SQLite transaction** (no transaction spans RPCs) using set-based `INSERT ... SELECT` from `TEMP` tables into main tables, followed by dropping the `TEMP` tables _before_ FTS rebuild.
  - **SQL-side / cursor-based FTS5 rebuilds**: Rebuild `file_content_fts`, `document_fts`, and `spec_fts` via pure SQL `INSERT INTO ... SELECT ...` (0 JS heap allocation). Rebuild `symbol_fts` using a streaming `.iterate()` cursor instead of `.all()`.
  - **Content-free / lightweight summary queries**: Implement `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, and `findSymbolSummaries()` with targeted `SELECT` projections that omit `content` and persistence-only symbol text columns so those payloads never cross the worker boundary during indexing.
- **Indexer persistence streaming (`code-graph:indexer`, storage-neutral)**:
  - Stream `referenceFacts`, `observations`, `specs`, and final relations in bounded batches into `writeSession` through the `GraphStore` port.
  - Omit `content` from `chunkFiles` / `chunkDocuments` and `pass1-*.json`, reading file/document `content` from disk in small bounded batches (e.g. 2–4 MiB) during bulk persistence straight into `writeSession.writeFiles` / `writeDocuments` (verifying consistency / handling concurrent disk edits cleanly).

### Block B — Slim `InMemoryIndexSession` and disk-staged per-file analysis facts

- **Eliminate dead retention**: Remove `session.documents` retention and dead `relationsList` / `hierarchyFactsByKey` storage in `InMemoryIndexSession` (keep only the `ResolutionStep` derivation needed from `addRelations`).
- **Lightweight in-memory symbol projections**: Strip persistence-only heavy fields (`comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, `projectRelativePath`) from symbols stored in `InMemoryIndexSession` (full `SymbolNode` objects remain in `pass1-*.json` for bulk persistence).
- **Stage per-file `FileAnalysis` facts to disk**: Keep only the minimal cross-file metadata (`reExports`, `allExport`, `packageName`, `namespace`) in `InMemoryIndexSession`; write heavy per-file facts (`imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, `returnPrincipalFacts`, local `parserState`, `localBindings`) to Pass 1 disk stage chunks and read them back chunk-by-chunk during Pass 2. Drop `fileDescription` and redundant `referenceFacts` copies from `FileAnalysis`.
- **Release Pass 2 intermediates & fix incremental double-hydration**: Clear `resolvedImportsByFile` (and `importedSymbolByLocalName` once consumed) before Specs / Bulk Load, and eliminate the duplicate `findSymbols` + `registerAnalysis` loop for already-hydrated unchanged files.

### Verification & Follow-up

- Benchmark memory (peak RSS / heap) and duration **before vs. after** on both this repository (`specd`) and `../iccms`, verifying **exact graph-content equivalence** on both repositories.
- Once Blocks A + B are completed, create a follow-up issue for **Block C**: backing the remaining index-session lookup structures (`symbolsBy*`, `logicalSymbols`, `publicBindings`, `localBindings`, `resolutionSteps`) with an independent indexing-only database behind a dedicated storage-neutral port (not coupled to SQLite).

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:graph-store`: Add metadata-only / lightweight summary read contract (`getAllFileSummaries`, `getAllDocumentSummaries`, `getAllSpecSummaries`, `findSymbolSummaries`) without `content` or persistence-only symbol text, and clarify bounded chunked staging for all bulk write families (including `referenceFacts`, `observations`, `specs`).
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:sqlite-graph-store`: Specify SQLite `TEMP`-table-backed bulk session staging (eliminating JS array buffering in `WorkerBulkSession` while preserving single-transaction atomic commit with no cross-RPC transactions), SQL-side / cursor-based FTS5 rebuilds without loading full table contents into JS memory, and content-free / lightweight summary queries.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:indexer`: Specify bounded memory behavior during indexing — metadata-only discovery, spec-diff, and symbol-hydration reads, disk-staged per-file analysis facts, lightweight in-memory symbol projections without persistence-only text fields, no retention of document contents in `IndexSession`, disk-streamed content persistence without duplicating full file content into staging JSON, chunked bulk writes, and no duplicate hydration on incremental runs — while preserving exact graph-content equivalence.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Blast radius (`specd graph impact`)**: `CRITICAL` — 98 affected files across `packages/code-graph` and `packages/cli` (424 direct dependents). All affected workspaces are `owned`.
- **Core files to modify** (minimum surface inside `packages/code-graph`):
  - `src/domain/ports/graph-store.ts` — add `FileSummary`, `DocumentSummary`, `SpecSummary`, `SymbolSummary` types and explicit abstract methods `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, `findSymbolSummaries()` on `GraphStore`.
  - `src/infrastructure/sqlite/sqlite-worker-protocol.ts`, `sqlite-worker-client.ts`, `sqlite-worker.ts`, `sqlite-graph-database.ts`, `sqlite-graph-store.ts` — `TEMP`-table bulk staging, SQL-side/cursor FTS5 rebuild, summary queries, chunked RPC handling.
  - `src/application/use-cases/index-code-graph.ts` — summary discovery reads, disk-staged per-file Pass 1 analysis facts, disk-streamed file/document `content` persistence in small batches, chunked `writeReferenceFacts`/`writeObservations`/`writeSpecs`, Pass 2 map cleanup, incremental double-hydration fix.
  - `src/application/use-cases/in-memory-index-session.ts` — remove `documents` and dead `relationsList`/`hierarchyFactsByKey` retention, strip persistence-only fields from in-memory symbols, retain only compact cross-file metadata.
  - `src/composition/code-graph-provider.ts` — use summary reads in `runReplacesWholeGraph`.
  - Language adapters (`typescript-language-adapter.ts`, `python-language-adapter.ts`, `go-language-adapter.ts`, `php-language-adapter.ts`) — minimal read adjustments if cross-file metadata is exposed via compact session accessors (no changes to extraction semantics or adapter caches, which were verified clean).
- **Schema compatibility**: Physical SQLite schema remains v17 (`SQLITE_SCHEMA_VERSION` unchanged); no destructive migration required.
- **Known spec overlap**: `code-graph:graph-store`, `code-graph:indexer`, and `code-graph:sqlite-graph-store` overlap with active `designing`/`drafting` changes (`code-graph-file-outline`, `code-graph-symbol-semantic-context`, `fs-decouple-03c-graph-spec-indexing-via-repository`, `graph-flows-*`, `graph-language-associations`); user confirmed proceeding with this scope.

## Technical context

- **Hexagonal port boundary**: `GraphStore` (`code-graph:graph-store`) remains strictly backend-neutral — no SQLite concepts (`TEMP` tables, FTS5, worker threads) leak into the port or into `IndexCodeGraph`. Any future `GraphStore` adapter (another embedded or remote DB) implements the exact same `getAllFileSummaries` / `getAllDocumentSummaries` and chunked `beginBulkIndexSession` contracts using its own native staging and search-index mechanisms.
- **SQLite transaction invariant (`code-graph:sqlite-graph-store`)**: "Every atomic mutation wholly inside one worker operation/SQLite transaction; no transaction spans RPCs." Using SQLite `TEMP` staging tables per bulk session satisfies this invariant strictly: each `stageBulk*` RPC writes into `TEMP` tables on the worker connection (zero JS RAM retention), and `commitBulkIndex` performs a single atomic transaction against the main tables, then drops the `TEMP` tables before running FTS5 rebuilds.
- **Cross-file `getAnalysis` audit**: Across all 4 built-in language adapters, cross-file `session.getAnalysis(otherFile)` reads only:
  - TypeScript: `parserState.reExports`
  - Python: `parserState.reExports`, `parserState.allExport`
  - Go: `parserState.packageName` and `symbols`
  - PHP: `namespace` and `symbols`
    All other `FileAnalysis` fields (`imports`, `bindingFacts`, `callFacts`, `throwFacts`, `qualifiedReferenceFacts`, `returnPrincipalFacts`, local `parserState`, `localBindings`) are own-file only.
- **Symbol fields audit**: Pass 2 never reads `comment`, `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `selectionRange`, or `projectRelativePath` from `IndexSession`.
- **Disk-read content insight**: User noted full file content should not be accumulated in RAM and can be read from disk. Reading `content` from `absPath` in small bounded mini-batches during bulk persistence avoids both RAM accumulation and `/tmp` JSON duplication while keeping `files.content` / `documents.content` persisted in SQLite for `file_content_fts` / `document_fts` and `--snippet`.
- **Deferred alternative (Block C)**: Moving the remaining in-memory session lookup maps (`symbolsBy*`, `logicalSymbols`, `publicBindings`, `localBindings`, `resolutionSteps`) into an independent indexing-only database behind a storage-neutral port is deferred to a follow-up issue after A + B are verified.
- **Reference benchmarks**: Before/after memory and exact graph-content equivalence will be verified on both this repository (`specd`) and `../iccms`.

## Open questions

None. All architectural constraints, scope boundaries, and verification criteria are resolved and ready for spec delta authoring.
