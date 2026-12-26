# Verification: SQLite Graph Store

## Requirements

### Requirement: SQLite-backed implementation

#### Scenario: Backend initialization stays inside the adapter

- **WHEN** `SQLiteGraphStore.open()` is called through the abstract `GraphStore`
  lifecycle
- **THEN** the adapter initializes its persistent worker, SQLite-specific connection, and schema state
  before serving queries
- **AND** storage-agnostic callers do not need to know any SQLite DDL or query details

#### Scenario: Host event loop remains responsive during long-running SQLite operation

- **GIVEN** a SQLite operation is executing within the worker thread
- **WHEN** an unrelated timer or microtask is scheduled on the host event loop
- **THEN** the host timer/microtask executes and completes without waiting for the SQLite operation to finish

### Requirement: Worker-backed non-blocking execution

#### Scenario: Single persistent worker per open store lifecycle

- **WHEN** `SQLiteGraphStore.open()` is invoked
- **THEN** exactly one persistent worker thread is spawned and initialized
- **AND** subsequent store operations reuse the running worker thread without spawning new workers
- **AND** `SQLiteGraphStore.close()` cleanly terminates the worker thread and connection

#### Scenario: Concurrent open and close calls share in-flight promises

- **GIVEN** multiple callers invoke `open()` or `close()` concurrently
- **WHEN** initialization or shutdown is in progress
- **THEN** all callers share and resolve the same in-flight Promise without duplicate worker spawns or race conditions

#### Scenario: Concurrent caller request correlation and FIFO execution

- **GIVEN** multiple asynchronous callers dispatch queries concurrently to an open `SQLiteGraphStore`
- **WHEN** the requests are processed serially by the worker execution queue in FIFO order
- **THEN** each caller receives its exact matching result correlated by monotonic request ID

#### Scenario: Bounded operation backpressure rejects on queue overflow

- **GIVEN** an open `SQLiteGraphStore` with a strictly validated positive capacity limit (`maxPendingOperations >= 1`)
- **WHEN** the number of outstanding pending requests reaches the capacity limit
- **THEN** new incoming requests reject immediately with `StoreOverloadError`
- **AND** existing in-flight requests continue processing normally

#### Scenario: Graceful close drains in-flight operations before terminating worker

- **GIVEN** an open `SQLiteGraphStore` with accepted pending operations
- **WHEN** `close()` is invoked
- **THEN** new incoming operations reject with `StoreNotOpenError`
- **AND** all previously accepted pending operations are drained to completion before the worker closes the SQLite database and terminates

#### Scenario: Serializable runtime descriptor loads custom module in worker

- **GIVEN** a `SqliteRuntimeDescriptor` specifying a custom `modulePath`
- **WHEN** `SQLiteGraphStore.open()` starts the worker
- **THEN** the worker dynamically loads the specified SQLite module inside its execution context without requiring function-valued loaders across IPC

#### Scenario: Absolute filesystem modulePath uses a file URL for dynamic import

- **GIVEN** a `SqliteRuntimeDescriptor` whose `modulePath` is an absolute filesystem path, including a Windows drive-letter path
- **WHEN** the SQLite runtime module is loaded during `open()`
- **THEN** the path is converted to a `file:` URL before dynamic `import()`
- **AND** package specifiers and already-qualified `file:`, `data:`, and `node:` URLs are imported unchanged
- **AND** a resolvable absolute path loads the module successfully

#### Scenario: Deterministic error propagation on unexpected worker termination and manual recovery

- **GIVEN** an open `SQLiteGraphStore` with in-flight and pending operations
- **WHEN** the worker thread crashes or is terminated unexpectedly
- **THEN** all outstanding Promises reject immediately with `StoreWorkerError`
- **AND** the store transitions to `faulted` state
- **AND** manual recovery is achieved by calling `close()` followed by `open()`

#### Scenario: close() called while open() is in-flight does not expose open state

- **GIVEN** `open()` has been called but has not yet received the worker ACK
- **WHEN** `close()` is called concurrently
- **THEN** `close()` waits for the in-flight `open()` promise before proceeding
- **AND** `open()` does NOT transition the store to `'open'` state
- **AND** the store completes shutdown and reaches `'closed'` state without ever
  being observable in the `'open'` state

#### Scenario: Drain timeout forces worker termination and rejects stuck requests

- **GIVEN** an open `SQLiteGraphStore` with a pending request that will not complete
- **WHEN** `close()` is called and the drain timeout expires
- **THEN** the `close` RPC is NOT sent to the worker
- **AND** all remaining pending requests reject with `StoreWorkerError`
- **AND** forced worker termination (`worker.terminate()`) is initiated
- **AND** the store reaches `'closed'` state after the forced termination concludes

#### Scenario: Worker crash during opening leaves deterministic faulted state

- **GIVEN** `open()` has been called but the worker exits before sending the `open` ACK
- **WHEN** the unexpected worker exit is detected
- **THEN** the store transitions to `'faulted'` state (not `'closed'`)
- **AND** the `open()` promise rejects with a `StoreWorkerError`
- **AND** callers can recover by calling `close()` followed by `open()`

#### Scenario: closePromise is always cleared after open() fails during concurrent close()

- **GIVEN** `open()` is in-flight and `close()` is called concurrently
- **WHEN** the `open()` operation fails (e.g. worker crashes during startup)
- **THEN** `close()` settles without hanging
- **AND** a subsequent `close()` call executes the correct recovery path (not the
  stale in-flight promise)
- **AND** a subsequent `open()` + `close()` cycle succeeds without error

#### Scenario: close() gives up graceful shutdown and force-terminates when worker ignores the close RPC

- **GIVEN** an open store whose worker responds to `open` but deliberately ignores `close`
- **WHEN** `close(N)` is called (N milliseconds)
- **THEN** graceful shutdown gives up at approximately N milliseconds
- **AND** forced worker termination is initiated and awaited to conclusion
- **AND** the store reaches `'closed'` state

#### Scenario: Bulk session staging rejects writes while a commit or rollback is in flight

- **GIVEN** an active `IndexWriteSession` with a `commit()` or `rollback()` already invoked
- **WHEN** another write, removal, commit, or rollback is attempted concurrently
- **THEN** the concurrent operation rejects with a session-state error
- **AND** the original commit or rollback completes unaffected

#### Scenario: Staging cannot resurrect a committed or rolled-back session

- **GIVEN** a bulk index session that has been committed, rolled back, closed, or recreated
- **WHEN** a subsequent staging RPC targets the same session id
- **THEN** the staging operation rejects and does not create a new worker-side session

#### Scenario: Reference-facts chunks staged in one session are merged, not replaced

- **GIVEN** two `writeReferenceFacts()` calls against the same `IndexWriteSession`
- **WHEN** the session is committed
- **THEN** reference facts from both chunks are persisted together

#### Scenario: Bulk session staging works under maxPendingOperations = 1

- **GIVEN** an open `SQLiteGraphStore` configured with `maxPendingOperations: 1`
- **WHEN** a full bulk session performs begin, staging, and commit
- **THEN** no `StoreOverloadError` is raised because the begin RPC is shared and awaited
  rather than dispatched fire-and-forget

#### Scenario: bulkLoad() stages chunked data instead of one giant payload

- **GIVEN** a large set of files, symbols, specs, and relations passed to `bulkLoad()`
- **WHEN** the bulk load commits
- **THEN** entities are staged in bounded chunks and committed atomically in one
  worker transaction without a single complete-graph structured-clone message

#### Scenario: Progress callback exceptions are isolated silently

- **GIVEN** a bulk index operation registered with an `onProgress` handler that throws an Error
- **WHEN** progress stage events are emitted by the worker
- **THEN** the progress handler exception is isolated silently
- **AND** the bulk index operation completes successfully without unhandled rejections

#### Scenario: SpecNotFoundError preserves specId across worker error serialization roundtrip

- **GIVEN** a `SpecNotFoundError` for spec `"core:specs/auth.spec.md"` thrown in worker
- **WHEN** the error payload is serialized and deserialized on the host
- **THEN** the reconstructed error is an instance of `SpecNotFoundError`
- **AND** `error.specId` matches `"core:specs/auth.spec.md"`

#### Scenario: Closed store recreate executes non-blocking async filesystem cleanup

- **GIVEN** a closed `SQLiteGraphStore`
- **WHEN** `recreate()` is invoked
- **THEN** `rm` and `rotateStorageGenerationAsync` execute asynchronously on host
- **AND** no worker thread is spawned
- **AND** subsequent store `open()` starts with a fresh schema without residual WAL/SHM files

#### Scenario: Chunked bulk sessions are invalidated on store close, worker crash, or recreate

- **GIVEN** an active `IndexWriteSession` created via `beginBulkIndexSession()`
- **WHEN** the store is closed, the worker crashes, or `recreate()` is called
- **THEN** subsequent calls to `session.writeFiles()`, `session.commit()`, or `session.rollback()` reject with `StoreNotOpenError`

### Requirement: Worker-efficient batch reads

#### Scenario: Logical batch crosses the worker boundary once

- **GIVEN** a batch contains several symbol ids and several supported relation types
- **WHEN** symbols, incoming relations, or outgoing relations are requested
- **THEN** each logical batch is sent as one worker RPC
- **AND** the worker executes set-based lookup rather than one RPC per symbol or relation type

#### Scenario: Collection-binding batch reads are chunked transparently inside the worker

- **GIVEN** each set-based batch-read family receives a caller collection larger than the configured safe parameter budget
- **AND** the collection includes duplicate and unknown values
- **WHEN** the worker executes each logical batch
- **THEN** every SQL statement remains within the configured safe parameter budget
- **AND** the merged result preserves the abstract contract's deterministic order, de-duplication, and unknown-value behavior
- **AND** no SQLite variable limit error is raised

#### Scenario: Fixed and repeated parameters count toward the chunk budget

- **GIVEN** a set-based lookup has fixed parameters or references each caller-provided value more than once
- **AND** the unchunked statement would exceed the configured safe parameter budget even though the input collection alone would not
- **WHEN** the worker executes the logical batch
- **THEN** it chooses chunks small enough for the complete statement parameter count
- **AND** it returns the same deterministic result as the equivalent smaller lookups
- **AND** no SQLite variable limit error is raised

#### Scenario: Empty batch avoids worker and SQLite work

- **WHEN** a batch symbol query has no symbol ids or a relation query has no ids or relation types
- **THEN** it returns an empty array without dispatching a worker RPC or executing SQL

### Requirement: Query-time filtered impact reads

#### Scenario: Category predicates prevent unrequested hydration

- **GIVEN** one impact frontier has matching file, symbol, and spec rows
- **WHEN** the query requests only `files` and `specs`
- **THEN** SQLite does not execute or hydrate the symbol-result collection
- **AND** the returned file and spec rows remain deterministically ordered

#### Scenario: SQL applies kind and workspace predicates

- **GIVEN** symbols of several kinds whose owning files span included and excluded workspaces
- **WHEN** SQLite executes the filtered symbol frontier
- **THEN** bound SQL parameters constrain symbol kind and owning workspace before materialization
- **AND** a workspace present in both sets is excluded

#### Scenario: Empty filters do not generate invalid SQL

- **WHEN** normalized inclusion, exclusion, or kind lists are empty
- **THEN** SQLite omits the corresponding `IN` or `NOT IN` clause
- **AND** the query remains valid and preserves unfiltered compatibility

#### Scenario: Worker transports the normalized request losslessly

- **GIVEN** a typed filtered-impact payload containing all filter fields
- **WHEN** `SQLiteGraphStore` sends it through the worker operation map
- **THEN** the dispatcher invokes `SQLiteGraphDatabase` with the same values and ordering
- **AND** the generic worker client's lifecycle, overload, and typed error behavior remain unchanged

#### Scenario: Dynamic filter values are parameterized

- **WHEN** workspace or kind values contain SQL metacharacters
- **THEN** they are passed only as bound values
- **AND** they cannot alter the generated statement structure

### Requirement: Worker-backed exact batch node lookups

#### Scenario: Exact batch node lookup crosses the worker boundary once

- **GIVEN** many file paths, document paths, spec ids, or symbol ids are requested together
- **WHEN** `getFilesByPaths`, `getDocumentsByPaths`, `getSpecsByIds`, or `getSymbolsByIds` is invoked
- **THEN** the whole logical batch is sent as one typed worker RPC
- **AND** the worker executes one set-based query rather than one RPC per node

#### Scenario: Large exact batch is chunked transparently inside the worker

- **GIVEN** an exact batch exceeds SQLite's safe parameter count
- **WHEN** the worker executes the batch query
- **THEN** it divides the query into deterministic bounded SQL parameter chunks
- **AND** the merged result deduplicates repeated identities, omits unknown identities,
  and preserves first requested-identity order

#### Scenario: Empty exact batch avoids worker and SQLite work

- **WHEN** an exact batch node query has no paths, ids, or spec ids
- **THEN** it returns an empty array without dispatching a worker RPC or executing SQL

#### Scenario: File summary batch selects no content

- **GIVEN** several persisted files with content
- **WHEN** `getFileSummariesByPaths` is invoked for some of them
- **THEN** the statement selects neither `content` nor `description`
- **AND** only rows for the requested paths are read

### Requirement: Worker-backed logical declaration mapping

#### Scenario: Mapping batch crosses the worker boundary once

- **GIVEN** multiple logical symbols or declarations require mapping
- **WHEN** the SQLite store executes the batch lookup
- **THEN** one typed RPC crosses the worker boundary
- **AND** SQL parameter chunking does not create per-identity worker calls

#### Scenario: Chunked results preserve abstract-store semantics

- **GIVEN** a batch larger than the SQLite parameter bound with duplicates and unknown IDs
- **WHEN** worker results are merged
- **THEN** first-request and declaration ordering remain deterministic
- **AND** duplicates and unknowns follow the abstract store contract

#### Scenario: Empty mapping batch sends no RPC

- **GIVEN** an empty mapping input
- **WHEN** the host store handles it
- **THEN** an empty result is returned without contacting the worker

### Requirement: Config-derived persistence layout

#### Scenario: Graph and tmp directories are derived from configPath

- **GIVEN** project config resolves `configPath` to `/repo/.specd/config`
- **WHEN** `SQLiteGraphStore.open()` or a backend-owned indexing operation needs
  filesystem storage
- **THEN** persistent SQLite files are created only under `/repo/.specd/config/graph`
- **AND** scratch artifacts are created only under `/repo/.specd/config/tmp`

### Requirement: Default backend role

#### Scenario: SQLite is the sole built-in default backend

- **GIVEN** no external graph-store factories are supplied
- **WHEN** provider composition is created without an explicit `graphStoreId`
- **THEN** `sqlite` is selected
- **AND** no other backend id is registered

#### Scenario: SQLite satisfies current Code Graph consumers directly

- **WHEN** indexing, references, coverage, search, stats, traversal, impact, and hotspot flows run through the default backend
- **THEN** they satisfy their current graph contracts through `SQLiteGraphStore`
- **AND** their assertions rely only on the current SQLite-backed contract

#### Scenario: Re-index is the recovery boundary

- **GIVEN** persisted graph data is absent or incompatible after changing backend ownership
- **WHEN** the user performs a full graph re-index
- **THEN** SQLite rebuilds the graph from source and specs without a compatibility-migration path

### Requirement: Destructive recreation

#### Scenario: SQLite recreation requires a closed worker

- **GIVEN** an open SQLite graph store
- **WHEN** `recreate()` is requested
- **THEN** it rejects with the typed closed-store precondition error

#### Scenario: Closed SQLite recreation leaves no native handle

- **GIVEN** a closed SQLite store with an incompatible schema
- **WHEN** `recreate()` completes
- **THEN** the graph directory and companion files were replaced and generation rotated
- **AND** no database or worker is reopened until explicit `open()`

#### Scenario: Healthy force clears without delete-reopen lifecycle

- **GIVEN** an opened healthy SQLite store
- **WHEN** force indexing runs
- **THEN** it uses logical clear and full reanalysis without physical recreation

#### Scenario: Recreation preserves lock and rotates the epoch

- **GIVEN** a closed store whose graph directory contains the database, `-wal`, `-shm`, `index.lock` and `storage.epoch`
- **WHEN** `recreate()` runs
- **THEN** only the database, `-wal` and `-shm` files are removed
- **AND** `index.lock` is untouched and `storage.epoch` holds a new generation

### Requirement: Locked recreation preserves the index lease

#### Scenario: A locked WAL file surfaces the original error after retries

- **GIVEN** deleting a WAL sidecar keeps failing with `EBUSY`
- **WHEN** `recreate()` exhausts its bounded retries
- **THEN** the original error is surfaced

#### Scenario: A live index lock is not deleted

- **GIVEN** an index process holds `index.lock`
- **WHEN** `recreate()` removes the database files
- **THEN** `index.lock` is still present

### Requirement: SQLite logical clear parity

#### Scenario: Healthy force clear empties all generation-owned tables

- **GIVEN** an open healthy SQLite store populated with physical nodes, logical symbols, declarations, bindings, reference facts, coverage records, observations, latches, relations, metadata, and FTS content
- **WHEN** `clear()` commits
- **THEN** set-based inspection and every abstract read observe no row owned by the prior logical generation
- **AND** `index_coverage` cannot cause a following run to skip an input
- **AND** the worker remains open and the storage-generation sidecar is unchanged

#### Scenario: Logical clear rolls back atomically

- **GIVEN** a populated SQLite logical generation
- **AND** an injected SQLite failure occurs after some clear statements have executed
- **WHEN** the clear transaction rejects
- **THEN** the previously committed physical, semantic, incremental, relation, and metadata state remains queryable together

### Requirement: Storage generation sidecar

#### Scenario: SQLite exposes generation changes through the sidecar

- **GIVEN** a SQLite-backed graph root using a sidecar such as `graph/storage.epoch`
- **WHEN** the store is opened before and after a destructive recreate
- **THEN** the owning provider can observe that the generation changed

### Requirement: SQLite schema ownership

#### Scenario: Physical schema remains backend-specific

- **WHEN** storage-agnostic use cases depend on `GraphStore`
- **THEN** they rely only on abstract node and relation semantics
- **AND** SQLite table names, virtual tables, indexes, and storage columns remain
  internal to `SQLiteGraphStore`

### Requirement: Persisted node storage

#### Scenario: Logical node kinds survive backend-specific layout choices

- **WHEN** files, symbols, specs, and metadata are persisted by `SQLiteGraphStore`
- **THEN** the abstract graph-store queries can retrieve the expected logical node kinds
- **AND** callers do not need to know whether SQLite uses one table per kind or another internal layout

#### Scenario: File node persistence includes source content for symbol snippets

- **WHEN** a source file is persisted by `SQLiteGraphStore`
- **THEN** the persisted file record includes source content sufficient to derive symbol snippets from file-backed context
- **AND** symbol preview extraction does not require a separate persisted snippet field per symbol

#### Scenario: File and document tables store project_relative_path

- **WHEN** files and documents are persisted by `SQLiteGraphStore`
- **THEN** their table records persist `project_relative_path` and do not contain `config_relative_path`

#### Scenario: Symbols table stores denormalized project_relative_path

- **WHEN** symbols are persisted by `SQLiteGraphStore`
- **THEN** the `symbols` table record stores `project_relative_path` matching the owning file's project-relative path
- **AND** symbol retrieval does not require a join against the `files` table

### Requirement: Persisted relation storage

#### Scenario: All required relation families are stored

- **WHEN** the SQLite schema is initialized for a fresh graph database
- **THEN** persisted storage exists for `IMPORTS`, `DEFINES`, `CALLS`, `CONSTRUCTS`,
  `USES_TYPE`, `EXPORTS`, `DEPENDS_ON`, `COVERS_FILE`, `COVERS_SYMBOL`, `EXTENDS`,
  `IMPLEMENTS`, and `OVERRIDES`

#### Scenario: COVERS_SYMBOL metadata survives SQLite persistence

- **GIVEN** a persisted `COVERS_SYMBOL` relation with metadata `{ "stale": true }`
- **WHEN** the relation is loaded through abstract graph-store queries
- **THEN** the metadata still marks the relation as stale

### Requirement: SQLite logical coverage integrity

#### Scenario: Bulk generation persists logical-symbol coverage

- **GIVEN** one staged generation contains a spec, a logical symbol with declaration, and `COVERS_SYMBOL` targeting that logical ID
- **WHEN** the SQLite bulk session commits
- **THEN** endpoint validation accepts the relation after logical symbols are staged
- **AND** forward and reverse coverage reads return the unchanged logical target and metadata
- **AND** graph statistics report one `COVERS_SYMBOL`

#### Scenario: Invalid logical coverage is diagnosed without retargeting

- **GIVEN** a staged `COVERS_SYMBOL` references a missing spec or missing logical symbol
- **WHEN** the generation is validated and committed
- **THEN** the invalid relation is absent from SQLite
- **AND** the indexing result identifies the rejected source and target
- **AND** no physical symbol row is substituted as the relation target

### Requirement: SQLite batched logical coverage reads

#### Scenario: Reverse coverage joins committed logical targets

- **GIVEN** a physical row and a logical target have equal-looking identifiers
- **WHEN** reverse logical coverage is queried
- **THEN** only the committed logical target can satisfy the relation
- **AND** the physical row neither shadows nor widens the result

#### Scenario: Coverage batch remains one worker operation

- **GIVEN** many logical IDs require SQL parameter chunking
- **WHEN** reverse coverage is loaded
- **THEN** the host sends one serializable worker request
- **AND** merged results preserve deterministic abstract-store ordering

### Requirement: SQLite full-text search

#### Scenario: Symbol and spec search use SQLite full-text search

- **GIVEN** symbols and specs have been indexed into SQLite
- **WHEN** abstract search methods are called
- **THEN** results come back in descending relevance order from SQLite-backed full-text search structures

#### Scenario: Multi-token search uses OR logic for discovery

- **GIVEN** symbols "effectiveStatus" and "findBlockingParent" exist in different files
- **WHEN** `searchSymbols({ query: 'effectiveStatus findBlockingParent' })` is called
- **THEN** both symbols are returned in the results
- **AND** the FTS5 MATCH clause uses the `OR` operator between tokens

#### Scenario: BM25 ranking prioritizes multiple matches for precision

- **GIVEN** symbol A contains "status", symbol B contains "effective status"
- **WHEN** `searchSymbols({ query: 'effective status' })` is called
- **THEN** symbol B has a higher relevance score than symbol A
- **AND** symbol B appears first in the results

#### Scenario: Symbol result derives snippet from file content even for comment-driven hit

- **GIVEN** a symbol whose query match comes primarily from its comment
- **AND** the symbol has a persisted file path and source location
- **WHEN** `searchSymbols()` returns the symbol with a snippet requested
- **THEN** the result snippet is derived from persisted file source content at the symbol location

#### Scenario: FTS structures can be refreshed after bulk writes

- **GIVEN** the backend has inserted symbols and specs through bulk-loading operations
- **WHEN** `rebuildFtsIndexes()` is invoked
- **THEN** subsequent abstract search queries see the newly indexed data

#### Scenario: Queries with hyphens do not crash FTS5

- **GIVEN** symbols and specs have been indexed into SQLite
- **WHEN** `searchSymbols({ query: 'pending-parent-artifact-review' })` is called
- **THEN** no `SqliteError` is thrown
- **AND** results matching the literal search term are returned

#### Scenario: Queries with FTS5 operators are treated as literal text

- **GIVEN** symbols and specs have been indexed into SQLite
- **WHEN** `searchSpecs({ query: 'AND OR NOT' })` is called
- **THEN** the query does not perform boolean logic
- **AND** results matching the literal terms are returned

#### Scenario: Exact identity matches boosted in SQLite FTS

- **GIVEN** a spec with ID `core:change`
- **WHEN** searching for `core:change` in the SQLite backend
- **THEN** that spec is the first result returned

#### Scenario: Persisted file content is not a SQLite file result category

- **GIVEN** SQLite persists file source content
- **WHEN** symbol, spec, and document search runs
- **THEN** no file result category is introduced
- **AND** source-content search is served by its own substring-capable index

#### Scenario: Spec-id segment outranks content-only hit in SQLite

- **GIVEN** a spec with ID `default:_global/architecture`
- **AND** another spec contains `architecture` more times only in its body content
- **WHEN** `searchSpecs({ query: 'architecture' })` is called on the SQLite backend
- **THEN** `default:_global/architecture` is ranked ahead of the body-only hit

#### Scenario: Symbol declared name outranks comment-only hit in SQLite

- **GIVEN** one symbol is named `SearchSpecs`
- **AND** another symbol contains `search specs` only in comment text
- **WHEN** `searchSymbols({ query: 'SearchSpecs' })` is called on the SQLite backend
- **THEN** the declared-name hit is ranked ahead of the comment-only hit

#### Scenario: Config-relative document path participates in identity ranking

- **GIVEN** a document whose canonical path or `configRelativePath` contains `docs/cli/graph-search.md`
- **AND** another document mentions `graph search` only in body text
- **WHEN** `searchDocuments({ query: 'graph-search' })` is called on the SQLite backend
- **THEN** the document-path hit is ranked ahead of the body-only hit

#### Scenario: SQLite expands specd-shaped tokens before identity ranking

- **GIVEN** a spec with ID `core:change`
- **AND** another spec mentions `core change` only in body content
- **WHEN** `searchSpecs({ query: 'core:change' })` is called on the SQLite backend
- **THEN** the backend treats `core:change`, `core`, and `change` as usable identity-ranking tokens
- **AND** the spec-id hit is ranked ahead of the body-only hit

#### Scenario: SQLite expands CamelCase tokens before identity ranking

- **GIVEN** a symbol named `ArchiveChange`
- **AND** another symbol contains `archive change` only in comment text
- **WHEN** `searchSymbols({ query: 'ArchiveChange' })` is called on the SQLite backend
- **THEN** the backend treats `archivechange`, `archive`, and `change` as usable identity-ranking tokens
- **AND** the declared-name hit is ranked ahead of the comment-only hit

#### Scenario: SQLite exact token match outranks prefix token match

- **GIVEN** one candidate identity matches token `change` exactly
- **AND** another candidate identity matches `change` only by prefix
- **WHEN** `searchSymbols({ query: 'change' })` is called on the SQLite backend
- **THEN** the exact-token hit is ranked ahead of the prefix-only hit

#### Scenario: SQLite prefix token match outranks suffix token match

- **GIVEN** one candidate identity matches token `repo` by prefix
- **AND** another candidate identity matches `repo` only by suffix
- **WHEN** `searchSymbols({ query: 'repo' })` is called on the SQLite backend
- **THEN** the prefix-token hit is ranked ahead of the suffix-only hit

#### Scenario: SQLite suffix token match outranks arbitrary substring token match

- **GIVEN** one candidate identity matches token `repository` by suffix
- **AND** another candidate identity matches `repository` only as an arbitrary substring
- **WHEN** `searchDocuments({ query: 'repository' })` is called on the SQLite backend
- **THEN** the suffix-token hit is ranked ahead of the arbitrary-substring hit

#### Scenario: SQLite real component match outranks arbitrary substring match

- **GIVEN** one spec ID is `core:change`
- **AND** another spec ID contains substring `core` only inside a larger token such as `score`
- **WHEN** `searchSpecs({ query: 'core' })` is called on the SQLite backend
- **THEN** the real component match is ranked ahead of the arbitrary-substring hit

#### Scenario: SQLite supplements FTS discovery for a strong suffix identity hit

- **GIVEN** one symbol identity matches token `change` by suffix
- **AND** SQLite FTS tokenization alone would not surface that symbol through the default `MATCH` candidate set
- **WHEN** `searchSymbols({ query: 'change' })` is called on the SQLite backend
- **THEN** the backend still returns that symbol as a candidate
- **AND** it is ordered by the same identity-strength ladder instead of being omitted for lack of FTS coverage

#### Scenario: Kind-tiered ranking acts as tie-breaker for equal relevance matches

- **GIVEN** a query matches a class, a function, a type, and a property with identical identity and relevance scores
- **WHEN** `searchSymbols()` is executed on the SQLite backend
- **THEN** the class (Tier 4) ranks above the function (Tier 3), which ranks above the type (Tier 2), which ranks above the property (Tier 1)
- **AND** fine-grained property and variable symbols do not displace foundational classes and functions in equal-relevance rankings

### Requirement: SQLite filtered and limited search statements

#### Scenario: Candidate statement excludes file content

- **WHEN** symbol search runs, with or without preview options
- **THEN** the candidate statement does not select `files.content`

#### Scenario: One content read per retained file

- **GIVEN** several retained symbol hits in the same file
- **WHEN** a preview is requested
- **THEN** that file content is read once
- **AND** files whose candidates were all cut by the limit are not read

#### Scenario: Spec and document content is read only for retained rows

- **GIVEN** more matching specs and documents than the limit
- **WHEN** `searchSpecs` or `searchDocuments` runs with `limit: 2`
- **THEN** the ranking statement selects no `content` and calls no `snippet()`
- **AND** the follow-up read returns content and snippets for at most the 2 retained rows

#### Scenario: Identity-only hit keeps an empty snippet

- **GIVEN** a spec or document found through its identity but not through the full-text `MATCH`
- **WHEN** it is among the retained rows
- **THEN** it is returned with an empty snippet

#### Scenario: SQL filtering matches the domain path rules

- **GIVEN** paths containing `(`, `[`, `+`, `%`, and `_`, and a path that matches only through `projectRelativePath`
- **WHEN** search runs with `filePattern` or `excludePaths` selectors over them
- **THEN** the accepted rows are exactly those accepted by the shared domain path rules
- **AND** no selector raises a pattern syntax error

#### Scenario: Negative limit is not treated as unlimited

- **WHEN** a search runs with `limit: -1`
- **THEN** no rows are returned

### Requirement: Transactional mutation model

#### Scenario: File upsert and removal are all-or-nothing

- **WHEN** `upsertFile()` or `removeFile()` is invoked
- **THEN** the complete file-level mutation executes within a single worker-side transaction
- **AND** if an error occurs after cleanup begins, the previously committed file, symbols, and relations remain intact

#### Scenario: Direct file upsert rolls back a failure after cleanup begins

- **GIVEN** a committed file has symbols, incoming and outgoing relations, and searchable content
- **AND** a replacement `upsertFile()` is constructed to fail after the existing file-local state has been cleaned up
- **WHEN** the direct upsert is attempted
- **THEN** the operation rejects
- **AND** the previously committed file, symbols, incoming and outgoing relations, and searchable content remain intact
- **AND** none of the failed replacement state becomes visible

#### Scenario: Bulk indexing batch is all-or-nothing

- **GIVEN** bulk index data is staged to a worker-side session in bounded chunks
- **WHEN** the batch commit is requested
- **THEN** the complete session becomes visible atomically within a single worker transaction
- **AND** a failure before or during commit leaves previously committed graph state intact

#### Scenario: Direct file mutations clean up a file with a large symbol count

- **GIVEN** a file has enough symbols and associated incoming and outgoing relations that expanding every symbol id into the cleanup statement would exceed SQLite's host parameter limit
- **WHEN** `upsertFile()` or `removeFile()` replaces or removes the file
- **THEN** the mutation completes without a SQLite variable-limit error
- **AND** none of the file's previous symbols or their incoming or outgoing relations remain
- **AND** an upsert exposes only the replacement file state

#### Scenario: Bulk commit cleans up a file with a large symbol count

- **GIVEN** a committed file has enough symbols and associated relations that expanding every symbol id into the cleanup statement would exceed SQLite's host parameter limit
- **AND** a bulk index session stages replacement state for that file
- **WHEN** the session commits
- **THEN** the commit completes without a SQLite variable-limit error
- **AND** none of the file's previous symbols or their incoming or outgoing relations remain
- **AND** the replacement state becomes visible atomically

### Requirement: Bulk indexing support

#### Scenario: Large indexing runs use backend-specific batching safely

- **WHEN** a repository is indexed in bulk through `SQLiteGraphStore`
- **THEN** the staged payload is committed atomically in the worker
- **AND** serializable progress events are received and forwarded to the caller's progress callback

#### Scenario: Bulk session stages chunks directly into SQLite TEMP tables without cross-RPC transactions

- **GIVEN** an open `SQLiteGraphStore` bulk session receiving multiple chunks of files, documents, symbols, specs, reference facts, observations, relations, and removals
- **WHEN** chunks are staged prior to `commit()`
- **THEN** rows are written into SQLite `TEMP` staging tables rather than retained in unbounded worker JS arrays
- **AND** no SQLite transaction on the main database remains open across RPCs
- **AND** `commit()` transfers all staged rows into the main tables atomically in one transaction and drops the `TEMP` tables before rebuilding FTS indexes

#### Scenario: Bulk session rollback discards TEMP staging tables without mutating main tables

- **GIVEN** a `SQLiteGraphStore` bulk session with staged chunks in `TEMP` tables
- **WHEN** `rollback()` is called or `commit()` fails
- **THEN** the `TEMP` staging tables are dropped
- **AND** the previously committed main database state remains completely unchanged

### Requirement: Bounded-memory FTS rebuild and summary queries

#### Scenario: SQL-side FTS rebuild produces identical search results for files, documents, specs, and symbols

- **GIVEN** files, documents, specs, symbols, and reference facts committed via `SQLiteGraphStore`
- **WHEN** `rebuildFtsIndexesInTransaction` runs using pure SQL `INSERT INTO ... SELECT ...` for `file_content_fts`, `document_fts`, and `spec_fts` and bounded keyset-paginated batches for `symbol_fts`
- **THEN** `searchSymbols()`, `searchSpecs()`, `searchDocuments()`, and source-content candidate queries return the exact same ranked hits and snippets as before

#### Scenario: Summary queries in SQLite omit content and heavy symbol columns

- **GIVEN** persisted files, documents, specs, and symbols with full `content`, `comment`, and `declarationText`
- **WHEN** `getAllFileSummaries()`, `getAllDocumentSummaries()`, `getAllSpecSummaries()`, and `findSymbolSummaries()` are executed through `SQLiteGraphStore`
- **THEN** the SQLite queries project only metadata/resolution columns and return objects without `content` or persistence-only symbol text fields

### Requirement: Schema versioning

#### Scenario: Incompatible schema version permits rebuild strategy

- **GIVEN** the persisted SQLite metadata records a schema version older than the
  adapter expects
- **WHEN** the adapter opens the database and determines it cannot migrate safely
- **THEN** it may require a destructive rebuild instead of applying an incremental
  migration

#### Scenario: Version 15 database missing a required column is recreated

- **GIVEN** a database persisted as schema version 15 whose `local_bindings` table lacks `start_line`
- **WHEN** the adapter opens it
- **THEN** open fails with `GraphStorageRecoveryRequiredError` and recovery reason `SCHEMA_INCOMPATIBLE`
- **AND** any low-level `GraphSchemaIncompatibleError` remains internal cause or diagnostic evidence
- **AND** `graph index`, with or without `--force`, recreates the database as version 18 and completes without a raw SQLite error

### Requirement: Backend-specific companion files

#### Scenario: SQLite companion files stay under graph persistence root

- **WHEN** SQLite creates a primary database file together with WAL or shared-memory
  companions
- **THEN** all of those files live under `{configPath}/graph`
- **AND** callers do not configure or address those files individually through the
  abstract port

### Requirement: Reference schema upgrade

#### Scenario: SQLite schema 14 rebuilds safely as 18

- **GIVEN** `meta.schemaVersion` is 14 and the reference schema expects 18
- **WHEN** a normal read and then `graph index` are attempted
- **THEN** the read rejects with `GraphStorageRecoveryRequiredError` and recovery reason `SCHEMA_INCOMPATIBLE` without empty recreation
- **AND** indexing rotates the storage epoch, rebuilds fields and search indexes, and opens schema 18
- **AND** no in-place `ALTER TABLE` migration is executed

#### Scenario: Version 15 persists occurrence form and project-relative paths

- **WHEN** a schema 15 database is created
- **THEN** `files` and `documents` have `project_relative_path` and no `config_relative_path`
- **AND** `symbols` has `project_relative_path`
- **AND** `logical_declarations` has `occurrence_form`
- **AND** `logical_symbols` has `member_kind`, `member_dispatch`, `member_accessor`, `native_kind`, and indexed `qualified_name`

#### Scenario: Unsupported schema versions are incompatible

- **GIVEN** `meta.schemaVersion` is any value other than 18
- **WHEN** the store opens
- **THEN** the public error is `GraphStorageRecoveryRequiredError` with recovery reason `SCHEMA_INCOMPATIBLE`
- **AND** any low-level `GraphSchemaIncompatibleError` remains internal cause or diagnostic evidence
- **AND** no rows are read from the incompatible store
- **AND** no `ALTER TABLE` is executed

#### Scenario: Qualified spelling is an equality column

- **GIVEN** `EditChange` owns `execute`
- **WHEN** the member is indexed
- **THEN** `logical_symbols.qualified_name` is `EditChange.execute`
- **AND** `symbols.search_text` is the expanded bare name
- **AND** `symbol_fts` has no extra column

#### Scenario: Worker row uses schema 15 declaration columns

- **WHEN** logical symbols and physical declarations are inserted and selected through the worker
- **THEN** logical rows carry `member_kind`, `member_dispatch`, `member_accessor`, `native_kind`, and `qualified_name`
- **AND** logical declaration rows round-trip `occurrence_form`
- **AND** a physical-only declaration persists no occurrence form and remains retrievable by physical symbol ID
- **AND** statements do not reference the removed `member_form`

#### Scenario: SQLite source search preserves occurrence and range semantics

- **GIVEN** source content, occurrence forms, construct ranges, and selection ranges were bulk indexed
- **WHEN** full, raw, expanded, and short source queries are executed with filters
- **THEN** SQLite returns bounded substring candidates equivalent to the abstract Store contract
- **AND** ranges and occurrence forms round-trip without converting half-open coordinates

#### Scenario: SQLite semantic queries use structured indexes

- **GIVEN** logical symbols and bindings with canonical ids containing overlapping serialized components
- **WHEN** exact-name, owner/member, surface/export, case-precedence, and ambiguity queries run
- **THEN** SQLite resolves them through indexed structured columns without parsing or substring-ranking canonical ids
- **AND** provider-visible canonical ids remain unchanged

#### Scenario: SQLite batches reverse coverage and rebuilds search indexes once

- **WHEN** a bulk schema 15 generation containing coverage and source content commits
- **THEN** reverse file/symbol coverage is queryable in batches
- **AND** semantic and source-content search indexes are rebuilt once after commit

#### Scenario: Version 15 persists local binding source ranges

- **GIVEN** two lexical bindings with the same name and scope but different source ranges
- **WHEN** they are written and read back through the store
- **THEN** both rows exist with their own `start_line`, `start_column`, `end_line`, and `end_column`
- **AND** their identities differ

#### Scenario: Namespace round-trips through the files table

- **GIVEN** a file upserted with `namespace` `App\Models` and `namespaceSeparator` `\`
- **WHEN** the file is read back
- **THEN** both values are returned unchanged
- **AND** a file upserted without a namespace reads back with neither value

#### Scenario: Version 15 database is rejected after the bump

- **GIVEN** a database persisted with schema version 15
- **WHEN** the public store is opened for an ordinary read
- **THEN** it fails with `GraphStorageRecoveryRequiredError` and recovery reason `SCHEMA_INCOMPATIBLE`
- **AND** any low-level `GraphSchemaIncompatibleError` remains internal cause or diagnostic evidence
- **AND** `graph index` recreates derived storage as version 18 and rotates `storage.epoch`

### Requirement: Symbol contract schema v17 and weighted FTS

#### Scenario: Schema v17 persists contract columns without files.embedding and rejects v16 stores

- **GIVEN** a freshly opened `SQLiteGraphStore`
- **WHEN** the SQLite schema is inspected
- **THEN** `SQLITE_SCHEMA_VERSION` is `17`
- **AND** `files` contains `description` and does NOT contain `embedding`
- **AND** `symbols` contains all seven contract columns
- **AND** opening a schema v16 database surfaces `GRAPH_STORAGE_RECOVERY_REQUIRED`

#### Scenario: Weighted symbol FTS ranks declaration matches above supplement-only matches

- **GIVEN** one symbol mentioning `"ArchiveError"` in `declarationText` and another mentioning `"ArchiveError"` only in `throwsSupplement`
- **WHEN** `searchSymbols` executes a textual FTS query for `"ArchiveError"`
- **THEN** both symbols match and the `declarationText` match scores higher than the supplement-only match

### Requirement: Indexed symbol identity schema v18 and trigram FTS

#### Scenario: Schema v18 persists name_lc and name_comp, creates symbol_name_tri, and rejects v17 stores

- **GIVEN** a freshly opened `SQLiteGraphStore`
- **WHEN** the SQLite schema is inspected
- **THEN** `SQLITE_SCHEMA_VERSION` is `18`
- **AND** `symbols` contains stored non-null columns `name_lc` and `name_comp` (not virtual generated columns)
- **AND** the standalone trigram FTS5 virtual table `symbol_name_tri` exists
- **AND** opening a schema v17 database fails with `GraphStorageRecoveryRequiredError` (`SCHEMA_INCOMPATIBLE`) and `graph index` recreates derived storage as version `18` with a rotated `storage.epoch`

#### Scenario: Missing name_lc or name_comp columns trigger schema-incompatible recovery

- **GIVEN** a SQLite database stamped with schema version `18` whose `symbols` table lacks `name_lc` or `name_comp`
- **WHEN** `open()` is called
- **THEN** post-open `PRAGMA table_info` validation rejects with `GraphStorageRecoveryRequiredError` (`SCHEMA_INCOMPATIBLE`) and closes partial resources

#### Scenario: Queries with tokens of three or more characters use symbol_name_tri without scanning symbols

- **GIVEN** an open v18 SQLite graph store populated with symbols
- **WHEN** `EXPLAIN QUERY PLAN` is inspected for `searchSymbols` queries whose expanded tokens all have length at least 3 (including `SearchCodeGraph`, `CodeGraphProvider.search`, `core:change`, and fragment-only `pository`)
- **THEN** the query plan accesses `symbol_name_tri` via its FTS5 index
- **AND** the query plan contains no full-table `SCAN symbols` step

#### Scenario: Short-token queries use the fallback lane while long-token queries omit it

- **GIVEN** an open v18 SQLite graph store containing symbols with 1- and 2-character names (such as `id`, `x`, `ab`) alongside longer names
- **WHEN** `searchSymbols` executes a query containing 1- or 2-character tokens
- **THEN** the short-token fallback lane matches those symbols via `s.name_lc`
- **AND** when a query has only tokens of length at least 3, the generated SQL omits the short-token fallback branch rather than emitting a dead `WHERE 0` branch

#### Scenario: Non-ASCII symbol names match SQLite ASCII-only lower() semantics

- **GIVEN** symbols whose names contain non-ASCII uppercase characters (such as `İndex` or `Σymbol`) alongside ASCII uppercase characters
- **WHEN** those symbols are inserted via `upsertFile` and bulk staging
- **THEN** persisted `symbols.name_lc` equals SQLite `lower(symbols.name)` for every row
- **AND** `searchSymbols` returns identical candidates and ranking for non-ASCII queries

#### Scenario: Indexed identity lane preserves exact candidate sets, ranking order, and filters

- **GIVEN** an open v18 SQLite graph store populated with symbols covering exact, prefix, suffix, structured component (`core:change` vs `score`), fragment-only (`pository`, `figuration`), multi-token, comment-only, and multi-workspace/kind cases
- **WHEN** `searchSymbols` runs across the query matrix with and without `kinds`, `filePattern`, `workspace`, `excludePaths`, `excludeWorkspaces`, and `limit`
- **THEN** returned symbol IDs, `identity_tier`, `identity_token_hits`, `identity_match_strength`, `text_score`, and final ordering match the pre-v18 `lower(s.name)` implementation identically

#### Scenario: symbol_name_tri stays synchronized across upsertFile, removeFile, bulk commit, clear, and rebuildFtsIndexes

- **GIVEN** an open v18 SQLite graph store
- **WHEN** symbols are inserted via `upsertFile`, updated via a second `upsertFile`, removed via `removeFile`, committed via `IndexWriteSession` bulk staging (with additions and removals), rebuilt via `rebuildFtsIndexes()`, and cleared via `clear()`
- **THEN** `symbol_name_tri` contains the exact live symbol IDs and `name_lc` values after every operation with no stale or missing trigram entries
- **AND** `rebuildFtsIndexes()` repopulates `symbol_name_tri` via pure SQL without materializing symbol rows in worker JavaScript memory

#### Scenario: LF and CRLF indexed sources yield identical symbol identity search results and rebuilds

- **GIVEN** two v18 SQLite graph stores indexed from identical source files using LF and CRLF line endings respectively
- **WHEN** `searchSymbols` runs before and after `rebuildFtsIndexes()` across exact, component, and fragment queries
- **THEN** both stores return identical symbol IDs, scores, and ordering

### Requirement: SQLite scoped coverage staging

#### Scenario: Coverage-only replacement stages empty and nonempty sources

- **GIVEN** a SQLite store populated with reference facts, multiple specs, coverage and dependency relations
- **WHEN** a single worker-side session receives repeated and chunked source scopes and replacement edges, including one source with no edges, without staging reference facts
- **THEN** the committed semantic facts are unchanged, old coverage for the scoped sources is removed, replacement edges appear once, and unrelated relations survive
- **AND** no main-database transaction spans staging RPCs

#### Scenario: New generation prunes dangling retained coverage

- **GIVEN** a prior generation with coverage to retained and removed logical targets
- **WHEN** a scoped bulk commit replaces reference facts, removes a target or spec, and stages new coverage against the resulting generation
- **THEN** removed endpoints cannot retain coverage, proven unaffected links remain, and newly staged relations use only valid logical targets

#### Scenario: Coverage staging does not publish on rollback or failed commit

- **GIVEN** a prior committed graph and an active session with coverage scope and replacement relation chunks
- **WHEN** rollback, invalid session, or an injected transaction failure occurs before successful commit
- **THEN** prior nodes, reference facts and coverage remain visible and TEMP staging is cleaned up

### Requirement: SQLite semantic reader conformance

#### Scenario: Returned query order agrees with normalized session reader

- **GIVEN** the same normalized generation with duplicate lookup inputs, missing IDs, Unicode including supplementary characters, differing numeric source coordinates and optional member and binding axes
- **WHEN** the shared conformance suite reads both the indexed session and SQLite
- **THEN** semantic rows and evidence have the same ordering and normalized values
- **AND** exact physical queries still return full persisted fields
