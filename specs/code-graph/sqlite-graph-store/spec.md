# SQLite Graph Store

## Purpose

`GraphStore` is the storage contract for the code graph, but SQLite has backend-specific behavior that should not leak into the abstract port spec. This spec defines the requirements specific to `SQLiteGraphStore`: its physical schema, persistence layout, full-text search behavior, transaction model, and role as the sole built-in graph-store backend.

## Requirements

### Requirement: SQLite-backed implementation

`SQLiteGraphStore` SHALL implement the abstract `GraphStore` contract using
`better-sqlite3` as its SQLite engine while preserving the storage-neutral
semantics defined by `code-graph:graph-store`.

All synchronous SQLite queries, mutations, transactions, schema initialization,
full-text search, and backend-owned maintenance MUST execute inside a dedicated,
persistent Node.js Worker Thread (`node:worker_threads`) owned by the open store
instance. Synchronous SQLite work MUST NOT execute on the host event-loop thread.

The stable backend id SHALL remain `sqlite`. Runtime-specific native binding
resolution MUST be deferred until `open()`, and `close()` MUST remain
idempotent.

### Requirement: Worker-backed non-blocking execution

`SQLiteGraphStore` SHALL manage worker isolation and communication according
to these invariants:

1. Each open store owns exactly one persistent worker and one SQLite connection.
   Workers MUST NOT be created per operation or pooled. Concurrent `open()` or
   `close()` calls MUST share their respective in-flight lifecycle Promise.
2. The worker owns the `better-sqlite3` connection, prepared statements,
   transactions, schema work, FTS maintenance, and backend-owned filesystem work.
   Native handles and prepared statements MUST NOT cross the worker boundary.
3. Host and worker communicate through strongly typed, structured-cloneable
   request, result, error, and progress DTOs with monotonic correlation ids.
   Functions, native objects, and class instances MUST NOT cross the boundary.
4. The worker MUST process operations through an explicit FIFO serial queue so
   lifecycle, maintenance, reads, and mutations do not interleave.
5. The host client MUST validate `maxPendingOperations >= 1` and enforce a
   default limit of 256 outstanding operations. A request beyond the limit MUST
   reject immediately with `StoreOverloadError` without disturbing accepted work.
6. `close()` MUST reject new work, drain accepted operations within
   `drainTimeoutMs` (default 5 000 ms), request worker-side database closure,
   and force termination after the graceful deadline. Unsettled requests MUST
   reject with `StoreWorkerError`. The store MUST await forced termination but
   MUST NOT claim a hard wall-clock bound while native code is executing.
7. SQLite runtime configuration crossing the boundary MUST use a serializable
   `SqliteRuntimeDescriptor`. A custom `modulePath` MAY select a compatible
   runtime binding. When `modulePath` is an absolute filesystem path, the loader
   MUST convert it to a `file:` URL before dynamic `import()` so Windows
   drive-letter paths are not misread as URL schemes. Package specifiers and
   already-qualified `file:`, `data:`, and `node:` URLs MUST pass through unchanged.
   Internal worker-path test overrides MUST NOT be public options.
8. Unexpected worker error or exit MUST fault the store and reject outstanding
   operations with `StoreWorkerError`. Recovery is explicit `close()` then
   `open()`; the store MUST NOT silently restart.
9. If `close()` begins while `open()` is pending, shutdown MUST own the final
   lifecycle state and `open()` MUST NOT subsequently publish `open`.
10. Bulk indexing MUST use a worker-side session identified by `sessionId`.
    Only session start creates state; staging, commit, and rollback against a
    missing or finalized session MUST reject. Host sessions MUST enforce explicit
    active, committing, rolling-back, and finished states and bind to the current
    store lifecycle generation.
11. Progress callbacks are observational. Callback failures MUST be isolated and
    MUST NOT abort the worker operation or transaction.
12. Closed-store recreation MUST use non-blocking host filesystem APIs for cleanup
    and storage-generation rotation.

### Requirement: Worker-efficient batch reads

SQLite SHALL implement the batch symbol and relation queries defined by
`GraphStore` as set-based worker operations. One batch call MUST cross the
worker boundary as one RPC rather than one RPC per symbol or relation type.

Batch symbol lookup SHALL use set-based predicates. Incoming and outgoing
relation lookup SHALL query all requested symbol ids and relation types together.
Set-based batch reads that bind caller-provided collections as SQL parameters
MUST divide those collections into deterministic chunks that remain within the
configured safe parameter budget after accounting for fixed parameters and for
inputs referenced more than once by a statement. The logical batch MUST still
cross the worker boundary as one RPC. Results merged from multiple SQL chunks
MUST preserve the abstract contract's deterministic ordering, de-duplication,
unknown-value behavior, and empty-input semantics.

### Requirement: Query-time filtered impact reads

The SQLite graph database SHALL implement the backend-neutral filtered-impact query contract using parameterized SQL predicates for requested result types, symbol kinds, included workspaces, and excluded workspaces. Workspace predicates SHALL use the persisted canonical workspace columns for files, specs, and logical symbols, or the owning file join for declaration symbols. Exclusions SHALL be applied in SQL after inclusion normalization and SHALL take precedence.

SQLite SHALL constrain each impact frontier before materializing candidate rows. Result-type selection SHALL avoid hydrating unrequested file, symbol, or spec collections; symbol-kind predicates SHALL be part of the symbol query; and workspace predicates SHALL be part of every requested category query. Excluded rows MUST NOT cross from `SQLiteGraphDatabase` to `SQLiteGraphStore` for TypeScript post-filtering.

The worker operation map SHALL define a serializable filtered-impact payload and result. `SQLiteGraphStore` SHALL send the normalized filter unchanged, the worker dispatcher SHALL pass it unchanged to `SQLiteGraphDatabase`, and database results SHALL be returned without widening. The generic worker client SHALL retain its existing typed request, overload, lifecycle, and error behavior.

Filtered reads SHALL remain bounded and deterministic. Empty inclusion lists SHALL omit the inclusion predicate, empty exclusion or kind lists SHALL omit their predicates, duplicate filter values SHALL be normalized before the worker request, and all dynamic values SHALL use bound parameters rather than SQL interpolation.

### Requirement: Worker-backed exact batch node lookups

SQLite SHALL implement the exact batch node lookups defined by `GraphStore`
(`getFilesByPaths`, `getFileSummariesByPaths`, `getDocumentsByPaths`, `getSpecsByIds`, and the existing
`getSymbolsByIds`) as set-based worker operations. Each logical batch MUST cross
the worker boundary once as one typed RPC and MUST NOT issue one RPC per node.

File, document, spec, and symbol lookups SHALL use set-based predicates
(`path IN (...)`, `id IN (...)`). Large input sets MUST be divided into
deterministic bounded SQL parameter chunks inside the worker. Results MUST
deduplicate repeated identities, omit unknown identities, preserve first
requested-identity order, and return an empty array for empty input without RPC.

`getFileSummariesByPaths` MUST select only summary columns. File `content` and
`description` MUST NOT be selected.

### Requirement: Worker-backed logical declaration mapping

SQLite SHALL implement the abstract logical-to-declaration and declaration-to-logical batch lookups as set-based worker operations. Each logical batch MUST cross the worker boundary as one typed RPC and MUST NOT issue one RPC per logical symbol or declaration.

The database SHALL query `logical_symbols`, `logical_declarations`, and physical symbol rows using bounded parameter chunks inside the worker. Merged results MUST preserve first-request ordering, deterministic declaration ordering, deduplication, unknown-value omission, and empty-input no-RPC semantics.

Worker protocol payloads and database row DTOs MUST distinguish `logicalSymbolIds` from `declarationSymbolIds`. The implementation MUST NOT parse canonical IDs or infer an identity domain from string shape.

### Requirement: Config-derived persistence layout

`SQLiteGraphStore` SHALL use the project-level `configPath` as the root for its
persisted and temporary filesystem artifacts.

The adapter MUST derive:

- a graph persistence directory at `{configPath}/graph`
- a temporary scratch directory at `{configPath}/tmp`

The concrete SQLite database file and any backend-owned companion artifacts such as
WAL or shared-memory files SHALL live only under those derived directories. The adapter
MUST create the required directories on demand.

### Requirement: Default backend role

The built-in code-graph composition SHALL register `sqlite` as its sole built-in backend and SHALL select it when no explicit `graphStoreId` is provided.

SQLite MUST satisfy the current `GraphStore` contract and all code-graph consumer requirements directly, including:

- durable persistence of file, document, symbol, spec, relation, and metadata state
- atomic mutation semantics required by the abstract `GraphStore` contract
- full-text and identity-aware search required by symbol, file, spec, and document discovery
- bulk indexing and full re-index operations
- structured query support for traversal, references, coverage, impact, hotspots, search, and statistics

SQLite defines its own storage layout, query behavior, and output contract. If an existing graph cannot be read after a backend change, a full SQLite re-index is the supported recovery path.

### Requirement: Destructive recreation

`SQLiteGraphStore.recreate()` SHALL implement physical recovery only after the
SQLite worker and database are closed. It MUST reject while open, remove the SQLite database file and its `-wal` and `-shm` companion files, rotate the storage
generation, and return with no worker or database handle reopened. It MUST NOT remove `index.lock`, and `storage.epoch` MUST be rotated rather than deleted.

SQLite open validation SHALL translate only known corruption and non-migratable
schema conditions to the abstract typed recoverable storage-open error after closing
any partial database resources. A non-migratable schema condition includes both a persisted schema version other than the expected one and a persisted table shape that lacks a column required by the expected version. Permission, configuration, native-runtime, and
unrelated I/O errors MUST propagate without recreation authority.

A healthy forced reindex SHALL use the existing opened-store logical clear path and
MUST NOT implement force by closing, deleting, reopening, or re-closing SQLite.

### Requirement: Locked recreation preserves the index lease

When `recreate()` deletes the SQLite database or its WAL sidecars and the deletion fails with `EPERM`, `EBUSY`, or `EACCES`, it MUST retry a bounded number of times and then MUST surface the original error.

`recreate()` MUST NOT delete a live `index.lock`. A lock that is held by a running index MUST survive recreation of the database files.

### Requirement: SQLite logical clear parity

The SQLite implementation of `clear()` SHALL execute one atomic logical-generation reset while the worker remains open. The transaction MUST remove physical graph rows, specs, relations, indexed-input observations, index-coverage rows, logical symbols and declarations, public and local bindings, reference and resolution facts, freshness latches, derivation metadata, and full-text index contents that belong to the cleared generation.

After commit, an indexing run MUST NOT observe a content hash, semantic row, or coverage record from the cleared generation as authority to skip a discovered input. Failure during clear MUST roll back to the previously committed logical generation.

### Requirement: Storage generation sidecar

The SQLite-backed graph persistence under `{configPath}/graph` SHALL persist a storage-generation sidecar compatible with the shared `code-graph:graph-store` stale-detection contract.

A sidecar such as `graph/storage.epoch` is an acceptable realization.

On `open()`, the adapter MUST make the current generation observable to the owning provider. On destructive recreation, the adapter MUST rotate that generation so older open providers can detect that they are stale and must be reopened.

### Requirement: SQLite schema ownership

`SQLiteGraphStore` SHALL own the SQLite-specific persisted schema for files, symbols,
specs, relations, full-text indexes, and store metadata.

That schema MUST define:

- persisted records for `File`, `Symbol`, `Spec`, and `Meta`
- persisted relation storage matching the `RelationType` values used by the code graph,
  including `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`
- any derived or backend-specific storage columns required by the implementation, such
  as normalized search text

The physical schema is an implementation concern of the SQLite adapter. Storage-agnostic
consumers MUST depend on `code-graph:graph-store` instead of this spec.

### Requirement: Persisted node storage

The SQLite schema SHALL persist the logical node kinds required by the abstract graph model:

- `File` nodes for indexed source files, including persisted source content used for symbol snippet extraction
- `Symbol` nodes for extracted code symbols
- `Spec` nodes for indexed specification documents
- **`Document`** nodes for textual non-code resources
- `Meta` records for store-level metadata

The `File` table SHALL include columns for `path` (PK), `project_relative_path`, `language`, `content_hash`, `workspace`, `category`, `content`, `namespace`, and `namespace_separator`. `namespace` and `namespace_separator` are nullable and are both null or both set.

The `Document` table SHALL include columns for `path` (PK), `project_relative_path`, `content_hash`, `content`, and `workspace`.

The `Symbol` table SHALL include columns for `id` (PK), `name`, `kind`, `file_path`, `project_relative_path`, `parent_id`, line, column, end_line, end_column, selection coordinates, `comment`, and `search_text`.

### Requirement: Persisted relation storage

The SQLite schema SHALL persist every relation family required by the abstract
graph model:

- `IMPORTS`
- `DEFINES`
- `CALLS`
- `CONSTRUCTS`
- `USES_TYPE`
- `EXPORTS`
- `DEPENDS_ON`
- `COVERS_FILE`
- `COVERS_SYMBOL`
- `EXTENDS`
- `IMPLEMENTS`
- `OVERRIDES`

The adapter MAY choose a SQLite-appropriate physical layout, provided all
observable `GraphStore` semantics remain preserved. `COVERS_SYMBOL` entries
MUST preserve relation metadata so stale symbol-level links survive reload.

### Requirement: SQLite logical coverage integrity

SQLite bulk relation validation SHALL treat a logical-symbol row as the required target endpoint for `COVERS_SYMBOL`. A physical declaration-occurrence symbol row alone MUST NOT satisfy that endpoint contract for newly projected coverage.

The same committed transaction SHALL persist logical symbols before validating and inserting their coverage relations. Valid logical coverage MUST survive relation deduplication, reverse-coverage indexing, statistics, worker serialization, and subsequent abstract `GraphStore` reads with its target ID and metadata unchanged.

A `COVERS_SYMBOL` relation with a missing spec source or missing logical-symbol target SHALL be rejected from the committed relation set and reported through the indexing diagnostic contract rather than being silently accepted or retargeted.

### Requirement: SQLite batched logical coverage reads

Reverse `COVERS_SYMBOL` reads SHALL join and filter against committed logical-symbol targets and SHALL accept only logical-symbol IDs. A physical symbol row with an equal-looking identifier MUST NOT satisfy, shadow, or widen the logical endpoint.

The host store, worker protocol, dispatcher, and database SHALL carry one serializable batch request for all requested logical IDs. SQL parameter chunking MAY divide the database query, but the logical operation MUST remain one worker RPC and its merged output MUST preserve deterministic abstract-store ordering.

### Requirement: SQLite full-text search

`SQLiteGraphStore` SHALL implement symbol, spec, and document search using SQLite full-text search (FTS5).

The adapter MUST:

- provide full-text search over `Document` content and paths
- keep SQLite FTS candidate generation in place for `searchSymbols()`, `searchSpecs()`, and `searchDocuments()` using the existing `MATCH` query path
- sanitize and join multi-token queries using `OR` logic for broad discovery
- expand raw query tokens with the shared specd/code-aware lexical policy before applying identity-aware ranking
- supplement the FTS candidate set with identity-derived candidates when FTS tokenization alone would miss a strong identity hit required by the abstract contract
- compute identity-aware ranking in SQL with explicit ordering columns rather than relying on BM25 weights alone
- prioritize **exact canonical identity matches** (Spec ID, Symbol Name/ID, Document Path) by boosting results where the query matches the primary identity column exactly
- prioritize **strong non-exact identity matches** ahead of generic content-only matches, including:
  - symbol declared-name equality when comment/body-only hits would otherwise rank higher
  - spec-id prefix, suffix, substring, and real component matches
  - document canonical-path or project-relative-path prefix, suffix, substring, and real component matches
- count how many expanded query tokens match the selected identity fields and use that token coverage to rank candidates that satisfy more of the query intent above candidates satisfying fewer identity tokens
- use kind-tiered ranking as a deterministic tie-breaker when symbol identity and relevance scores are equal:
  - Tier 4: `class` and `interface`
  - Tier 3: `function` and `method`
  - Tier 2: `type` and `enum`
  - Tier 1: `variable` and `property`
    This prevents high-volume fine-grained property and variable symbols from displacing foundational types and callable routines in broad keyword queries.
- use BM25 ranking for remaining textual matches across searchable columns after identity preference is applied
- derive spec and document match-aware snippets and the corresponding 1-based line range from persisted content and FTS matches
- derive requested symbol previews from persisted file source content

Observable SQLite ordering semantics MUST hold:

- exact canonical identity matches rank first
- identity-oriented non-exact hits rank ahead of body-only/comment-only/content-only hits
- exact token identity matches outrank prefix token matches
- prefix token matches outrank suffix token matches
- suffix token matches outrank arbitrary substring token matches
- real identity-component matches outrank arbitrary substring-only hits on the same identity field
- candidates matching more expanded identity tokens outrank candidates matching fewer expanded identity tokens when generic text relevance is otherwise competing
- higher kind tiers outrank lower kind tiers as a tie-breaker when identity and relevance matches are equal
- generic term frequency in spec/document body content MUST NOT outrank a stronger spec-id, symbol-name, or document-path match for the same query intent

The SQLite FTS schema MUST include:

- **`symbol_fts`** virtual table covering `Symbol.name` and `Symbol.comment`
- **`spec_fts`** virtual table covering `Spec.title`, `Spec.description`, and `Spec.content`
- **`document_fts`** virtual table covering `Document.path` and `Document.content`

The implementation MAY use stemming, weighted BM25, identity boost unions, or other SQLite-supported ranking/indexing options, provided the abstract graph-store contract remains satisfied.

SQLite identity-aware ranking MUST be expressed through explicit SQL ordering logic over the discovered candidate set, such as computed rank columns or `CASE`-based ordering. Candidate discovery MAY combine FTS `MATCH` results with identity-derived candidates, but it MUST NOT replace FTS retrieval with plain whole-query `LIKE` filtering only.

Persisted `File` content used for snippet extraction SHALL NOT, by itself, become a separate full-text searchable file category in this change.

### Requirement: SQLite filtered and limited search statements

`searchSymbols`, `searchSpecs`, and `searchDocuments` SHALL apply kind, path-pattern, workspace, excluded-path, and excluded-workspace filters inside the SQL statement, before `ORDER BY` and a bound `LIMIT`. They MUST NOT filter or slice an unlimited row set in JavaScript.

SQL filtering SHALL give the same accept or reject decision as the shared domain path rules for `filePattern` and exclusions, including literal treatment of every character other than `*`. The adapter MAY register scalar SQL functions on its connection to reuse those rules. It MUST NOT approximate them with `GLOB` or `LIKE` translations that differ for any path.

The symbol candidate statement MUST NOT select `files.content`. When a symbol preview is requested, content SHALL be read after the limit, at most once per distinct file among the retained rows. When no preview is requested, symbol search MUST NOT select file content at all.

The statement that ranks and limits spec or document candidates MUST NOT select `content` and MUST NOT call `snippet()`. After the limit, content and FTS snippets SHALL be read only for the retained identifiers, using the same `MATCH` expression, in bounded parameter chunks. A retained row that the `MATCH` expression does not select carries an empty snippet. When no row is retained, the follow-up read MUST NOT run.

`LIMIT` MUST receive a non-negative integer; a negative value, which SQLite treats as unlimited, MUST NOT be bound.

These statements MUST NOT require a schema version change.

### Requirement: Transactional mutation model

`SQLiteGraphStore` SHALL execute SQLite transactions entirely inside the worker
to preserve the atomic mutation semantics required by `GraphStore`.

A transaction MUST NOT span multiple host/worker round trips. Each atomic
mutation, including `upsertFile()`, `removeFile()`, `upsertSpec()`,
`removeSpec()`, and bulk commit, MUST execute as one self-contained worker
operation. Failure MUST preserve the previously committed graph state.

File-local state cleanup during `upsertFile()`, `removeFile()`, and bulk commit
MUST use a number of SQL parameters that is independent of the number of symbols
previously stored for the file. Cleanup MUST remove every relation whose source or
target is one of those symbols before removing the symbols themselves. A cleanup
failure MUST roll back the complete mutation without leaving dangling relations,
partially removed symbols, or other partially committed file state.

### Requirement: Bulk indexing support

`SQLiteGraphStore` SHALL support efficient, bounded-memory bulk indexing for large repositories.

Bulk data MUST be staged to a worker-side session in bounded chunks rather than
transferred as one repository-sized structured-clone payload. Incoming staged chunks
(files, documents, symbols, specs, reference facts, observations, relations, and
removals) MUST be persisted directly into SQLite `TEMP` staging tables on the worker
connection (using `{configPath}/tmp` for temporary storage) rather than accumulated
in unbounded JavaScript arrays inside `WorkerBulkSession`. Reference-fact chunks
MUST merge into the session's temporary staging tables across calls.

No SQLite write transaction on the main database SHALL span multiple worker RPCs.
Commit MUST make the complete session visible atomically in one SQLite transaction
via set-based SQL transfers from the `TEMP` staging tables into the main tables,
preserving endpoint validation and cross-chunk relation deduplication. All session
`TEMP` staging tables MUST be dropped and any session references released BEFORE
post-commit FTS index rebuilds run, and rollback or worker error MUST discard the
staging tables without mutating the main database.

The worker MUST emit serializable progress stages for cleanup, files, documents,
symbols, specs, reference facts, observations, relations, and search indexes.
The host SHALL forward them to the optional observational callback.

Prepared statements, temporary tables, and bounded SQL chunks SHALL be used to keep
memory and parameter counts bounded. Any scratch artifacts MUST remain under
`{configPath}/tmp`.

### Requirement: Bounded-memory FTS rebuild and summary queries

`SQLiteGraphStore` SHALL avoid loading full repository file, document, spec, or symbol tables into worker JavaScript memory during FTS maintenance and summary queries:

- `rebuildFtsIndexesInTransaction` MUST rebuild `file_content_fts`, `document_fts`, `spec_fts`, and `symbol_name_tri` using pure SQL `INSERT INTO ... SELECT ...` statements so that file, document, spec `content` columns, and symbol trigram rows never enter the worker JavaScript heap.
- `rebuildFtsIndexesInTransaction` MUST process `symbol_fts` rows in bounded keyset-paginated batches (`WHERE id > ? ORDER BY id ASC LIMIT N`) rather than materializing the full join result via an unbounded `.all()`, keeping only minimal lookup state needed for qualified name resolution (and using `.iterate()` for read-only lookup queries such as `logical_symbols`).
- `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, and `findSymbolSummaries(filter)` MUST execute targeted SQL `SELECT` projections that omit `content`, `description`, and persistence-only symbol text columns (`comment`, `declaration_text`, `return_type_text`, `return_type_supplement`, `throws_text`, `throws_supplement`, `selection_*`, `project_relative_path`), so those heavy payloads never cross the worker `postMessage` boundary.

### Requirement: Schema versioning

`SQLiteGraphStore` SHALL track a backend-specific schema version for its persisted
SQLite schema.

When the adapter opens a database it SHALL, in this order:

1. read the persisted schema version, if any, and reject a mismatch before any DDL runs;
2. execute the current SQLite schema definition;
3. verify the table shape: for every table that the current definition creates, every column that the current version requires MUST exist (as reported by `PRAGMA table_info`); a missing column MUST be rejected with `GraphSchemaIncompatibleError` and recovery reason `SCHEMA_INCOMPATIBLE` after closing partial resources;
4. record the current schema version in persisted metadata; and
5. prepare any required FTS structures.

If the persisted SQLite schema version or table shape is incompatible with the expected one, the
implementation SHALL require a destructive rebuild rather than attempting incremental
migration, and ordinary reads and `graph index` (including `--force`) MUST reach the recreate-and-retry recovery path rather than a raw SQLite error.

### Requirement: Backend-specific companion files

The SQLite-backed graph persistence under `{configPath}/graph` MAY create backend-specific
companion files such as WAL or shared-memory files next to the primary database file.

Those files are part of the SQLite implementation detail and are not part of the
abstract `GraphStore` contract.

### Requirement: Reference schema upgrade

SQLite SHALL persist the logical-symbol, declaration, member-semantics, symbol-space, binding, provenance, coverage, construct-range, selection-range, and declaration-occurrence-form fields required by `GraphStore`. Structured lookup columns SHALL be indexed. Serialized canonical ids MUST NOT be parsed or substring-ranked to implement semantic lookup. Canonical ids remain unique external identities; backend-local integer row keys MAY be used for physical joins when provider-visible ids do not change.

The reference schema version MUST be **18**. `SQLITE_SCHEMA_VERSION` MUST be 18. `CREATE TABLE IF NOT EXISTS` does not alter an existing database, so opening a persisted version 17 or older database MUST trigger `GRAPH_STORAGE_RECOVERY_REQUIRED` (public `GraphStorageRecoveryRequiredError` with recovery reason `SCHEMA_INCOMPATIBLE`); the low-level `GraphSchemaIncompatibleError` MAY be retained as internal cause or diagnostic evidence but MUST NOT replace the public recovery wrapper. `graph index` SHALL recreate derived storage as version 18, rotate `storage.epoch`, and rebuild search indexes before readiness. Versions other than 18 MUST be rejected through the same public recovery contract. The implementation MUST NOT mix rows from different schema versions or use an in-place `ALTER TABLE` migration.

In schema version 15:

- `files` SHALL persist `project_relative_path` and omit `config_relative_path`.
- `documents` SHALL persist `project_relative_path` and omit `config_relative_path`.
- `symbols` SHALL persist `project_relative_path`.
- `logical_declarations` SHALL persist the declaration `occurrence_form` used to distinguish signature, implementation, and other physical occurrence roles without changing logical identity. A physical-only declaration has no `logical_declarations` row and therefore persists no occurrence form; it remains navigable by physical symbol ID and range.

In schema version 16, `files` SHALL additionally persist the nullable `namespace` and `namespace_separator` of the file analysis. Upserting a file writes both from the analysis; reading a file returns both so an unchanged file can be hydrated into a later run without re-analysis.

In schema version 17, SQLite SHALL add the symbol contract columns, file `description`, remove `embedding`, and extend `symbol_fts` as defined in Requirement: Symbol contract schema v17 and weighted FTS.

In schema version 18, SQLite SHALL add stored normalized symbol identity columns (`name_lc`, `name_comp`) on `symbols` and the standalone trigram FTS5 virtual table `symbol_name_tri` as defined in Requirement: Indexed symbol identity schema v18 and trigram FTS.

`logical_symbols` SHALL keep `member_kind`, `member_dispatch`, `member_accessor`, `native_kind`, and `qualified_name`. `qualified_name` stores the generic dotted owner path and MUST have an equality index. `idx_logical_symbols_member_lookup` SHALL use the member-semantics columns. `id`, `workspace`, `surface`, `name`, `space`, and `owner_id` stay. Stored `id` text MUST use the versioned canonical encoding.

`public_bindings`, `resolution_steps`, `symbols.parent_id`, `symbols.search_text`, the non-form columns of `logical_declarations`, `index_coverage`, and `relations` MUST keep their current columns. New re-export bindings and resolution steps are new rows. Schema version 17 extends `files`, `symbols`, and `symbol_fts` as defined in Requirement: Symbol contract schema v17 and weighted FTS, and schema version 18 extends `symbols` with `name_lc` and `name_comp` and adds `symbol_name_tri` as defined in Requirement: Indexed symbol identity schema v18 and trigram FTS. `symbol_fts.search_text` MAY still contain a qualified spelling for discovery. It MUST NOT be the exact-match key. `symbols.search_text` remains the expanded bare name.

`local_bindings` SHALL keep its current columns and additionally persist the binding's source range as `start_line`, `start_column`, `end_line`, and `end_column`. A local binding's identity MUST include its scope and source range, so shadowed bindings that share a name within one scope remain distinct rows. These columns belong to schema version 15; no separate version is created for them.

SQLite SHALL maintain the substring-capable source-content index and bounded short-query fallback required by the abstract store. Reverse coverage and traversal batch reads SHALL use set-based predicates and deterministic ordering.

Indexed-input observations, freshness latches, VCS evidence, and compact unchanged-file facts SHALL remain persisted. One indexing run SHALL use one transaction, set-based endpoint validation, bounded writes, one commit, and one semantic and content index rebuild. Inserts, selects, and the worker row shape MUST use the version 18 columns in the same revision.

### Requirement: Symbol contract schema v17 and weighted FTS

`SQLiteGraphStore` SHALL bump `SQLITE_SCHEMA_VERSION` from **16 to 17** and apply the following physical schema changes without adding new tables:

- **`files` table**: add nullable `description TEXT` column; remove `embedding BLOB` column and all embedding serialization/deserialization logic.
- **`symbols` table**: add seven nullable columns: `declaration_text TEXT`, `return_type_text TEXT`, `return_type_supplement TEXT`, `throws_text TEXT`, `throws_supplement TEXT`, `return_principal_logical_id TEXT`, and `return_principal_requires_unwrap INTEGER`.
- **`relations` validation and queries**: replace hardcoded `SYMBOL_DEPENDENCY_RELATION_TYPES` and `relationEndpointsExist` copies with the shared `SYMBOL_DEPENDENCY_RELATION_TYPES` vocabulary from `code-graph:symbol-model` so `RETURNS` and `THROWS` participate identically in endpoint validation, `getIncomingSymbolDependencies`, and `findDirectlyAffectedFiles`.
- **Deterministic `findSymbols` ordering**: when filtered by `file_path`, `findSymbols` SHALL order rows by `line ASC, column ASC, id ASC`.
- **`symbol_fts` virtual table**: extend `symbol_fts` to `(id UNINDEXED, search_text, declaration_text, comment, return_type_supplement, throws_supplement, tokenize = 'porter')`, populated in `rebuildFtsIndexesInTransaction` and queried with weighted `bm25(symbol_fts, ...)` where `search_text` weight > `declaration_text` weight > `comment` weight = `return_type_supplement` weight = `throws_supplement` weight.
- **Recovery**: opening a schema v16 (or older) database SHALL trigger the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` incompatible-schema recovery and reindex path.

### Requirement: Indexed symbol identity schema v18 and trigram FTS

`SQLiteGraphStore` SHALL bump `SQLITE_SCHEMA_VERSION` from **17 to 18** and apply the following physical schema, index-maintenance, and query changes for indexed symbol identity search:

- **Stored identity columns on `symbols` and `temp.stage_symbols`**: add two non-null stored columns `name_lc TEXT NOT NULL` and `name_comp TEXT NOT NULL`, computed in TypeScript at write time (`insertSymbols` and `stageBulkSymbols`). They MUST NOT be defined as SQLite `VIRTUAL` generated columns. Because `REQUIRED_COLUMNS` is derived from `SQLITE_SCHEMA_DDL`, post-open `PRAGMA table_info` validation MUST verify both columns on `symbols`.
- **ASCII-only lowercase parity**: `name_lc` MUST be computed using ASCII-only case folding (`A`–`Z` → `a`–`z`, leaving all non-ASCII code points unchanged) so that `name_lc` matches SQLite's built-in `lower()` identically for both ASCII and non-ASCII symbol names.
- **Stored component normalization**: `name_comp` MUST store the space-padded delimiter-normalized form of `name_lc`, replacing `:`, `/`, `_`, `.`, and `-` with a single space (`' '`) and wrapping with a leading and trailing space, matching `buildIdentityComponentsExpr`.
- **Standalone trigram FTS5 table `symbol_name_tri`**: declare `CREATE VIRTUAL TABLE IF NOT EXISTS symbol_name_tri USING fts5(id UNINDEXED, name_lc, tokenize = 'trigram')` in `SQLITE_SCHEMA_DDL`.
- **Index maintenance**: `symbol_name_tri` MUST remain synchronized with `symbols` across `insertSymbols` / `upsertFile`, `deleteFileLocalState` / `removeFile`, `commitBulkStaging` (including staged file removals), `clearLogicalGeneration`, `recreate`, and `rebuildFtsIndexesInTransaction` (rebuilt via pure SQL `INSERT INTO symbol_name_tri (id, name_lc) SELECT id, name_lc FROM symbols` without loading symbol rows into worker JavaScript memory).
- **Indexed identity candidate lane in `searchSymbols`**:
  - Partition expanded query tokens into trigram tokens (`length >= 3`) and short tokens (`1 <= length <= 2`).
  - When trigram tokens are present, include a `UNION ALL` candidate branch querying `symbol_name_tri MATCH ?` with OR-combined double-quoted escaped tokens (`"tok1" OR "tok2"`). When no trigram tokens are present, omit this branch.
  - When short tokens (`length < 3`) are present, include a bounded fallback `UNION ALL` candidate branch over `symbols s` matching `instr(s.name_lc, ?) > 0` for each short token. When no short tokens are present, omit this branch completely (do NOT emit a dead `WHERE 0` branch).
  - For queries whose expanded tokens all have length ≥ 3, the SQLite query plan (`EXPLAIN QUERY PLAN`) for `searchSymbols` MUST NOT perform a full-table `SCAN symbols`.
- **Stored-column deduplicated ranking**: `searchSymbols` MUST reference `s.name_lc` and `s.name_comp` as the canonical identity expressions in `buildIdentityRankingSql` and MUST omit redundant identical alternate identity expressions.
- **Observable equivalence and LF/CRLF parity**: candidate sets, `identity_tier`, `identity_token_hits`, `identity_match_strength`, `text_score`, and final ordering MUST remain identical to the prior `lower(s.name)` scan implementation across exact, prefix, suffix, component, fragment-only, qualified, filtered, non-ASCII, and LF/CRLF-indexed queries.
- **Recovery**: opening a schema v17 (or older) database, or a v18 database missing `name_lc` or `name_comp`, SHALL trigger the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` (`SCHEMA_INCOMPATIBLE`) recovery and destructive recreate-and-reindex path.

### Requirement: SQLite scoped coverage staging

The SQLite worker-backed bulk indexing session SHALL stage coverage replacement source scopes separately from reference-fact and spec-node removals, using bounded TEMP staging tied to the existing session ID. On a scoped replacement commit, the same SQLite transaction SHALL replace old coverage of the staged source IDs, insert the deduplicated staged coverage after final-generation endpoint validation, and prune retained coverage with deleted source or target endpoints. Coverage outside the scope whose validity is preserved SHALL remain queryable. Coverage-only indexing SHALL preserve existing reference facts and unrelated relations. Empty staged coverage for a scoped source SHALL remove its old coverage; an empty scope SHALL not implicitly clear all coverage.

Rollback, invalid session, worker failure before commit and storage error SHALL retain the prior committed generation, including previous coverage. The legacy whole-reference-fact replacement operation SHALL preserve its existing documented behavior for callers not opting into scoped replacement.

### Requirement: SQLite semantic reader conformance

The SQLite semantic-reference queries SHALL expose the same normalized fields, matching behavior and deterministic tuple ordering as the shared `SymbolReferenceReader` contract. They SHALL preserve existing first-requested-ID ordering where required and cannot substitute locale-dependent comparison or native byte collation for the canonical returned-row comparison. Complete exact physical-symbol queries SHALL remain supported. No permanent schema change is required for scoped replacement of existing relation rows.

## Constraints

- `SQLiteGraphStore` is an infrastructure adapter, not part of the abstract
  graph-store contract
- `sqlite` is the stable backend id used to select this adapter from a multi-backend
  graph-store registry
- SQLite-specific file layout, FTS behavior, schema shape, and schema-version handling
  are defined here, not in `code-graph:graph-store`
- All SQLite scratch files and persisted database artifacts are rooted under
  `configPath`
- Storage-agnostic use cases and CLI commands MUST NOT depend on this spec unless they
  truly require SQLite-specific behavior

## Spec Dependencies

- [`code-graph:graph-store`](../graph-store/spec.md) — abstract
  graph-store contract implemented by this adapter
- [`core:config`](../../../core/config/spec.md) — `configPath` and
  derived graph/temp directories
- [`code-graph:symbol-model`](../symbol-model/spec.md) — persisted node
  and relation concepts
- [`code-graph:workspace-integration`](../workspace-integration/spec.md)
  — workspace-prefixed file and spec identity rules

## ADRs

- [ADR-0025: Non-Blocking Worker-Thread SQLite Graph Store](../../../docs/adr/0025-nonblocking-worker-sqlite-graph-store.md) — the built-in SQLite backend executes on a persistent worker thread
- [ADR-0028: Denormalized Project-Relative Paths in Code Graph SQLite Store](../../../docs/adr/0028-denormalized-project-relative-paths-in-code-graph-sqlite-store.md) — denormalized project_relative_path in symbols for zero-join query speed
