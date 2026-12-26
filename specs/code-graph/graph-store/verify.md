# Verification: Graph Store

## Requirements

### Requirement: GraphStore port

#### Scenario: GraphStore is an abstract class

- **WHEN** a concrete implementation of `GraphStore` is instantiated
- **THEN** it receives `storagePath` as a constructor parameter
- **AND** it is defined in `domain/ports/` following hexagonal architecture

### Requirement: Connection lifecycle

#### Scenario: Recoverable open failure leaves the store closed

- **GIVEN** corrupt or non-migratable persisted storage
- **WHEN** `open()` is attempted
- **THEN** it rejects with the typed recoverable storage-open error
- **AND** a subsequent `close()` is safe and the store is closed

#### Scenario: Ordinary open failure does not authorize deletion

- **WHEN** opening fails due to permission, configuration, or unrelated I/O
- **THEN** that failure identity propagates without an implicit clear or recreate

### Requirement: Minimum graph semantics

#### Scenario: Backend preserves canonical and project-relative file identity

- **WHEN** indexing and query features use the abstract `GraphStore`
- **THEN** file nodes retain both canonical workspace-prefixed `path` values and `projectRelativePath` values needed for CLI lookup
- **AND** storage-agnostic consumers do not depend on backend-specific column or label names

#### Scenario: Backend persists file source content for preview extraction

- **WHEN** a backend advertises conformance to `GraphStore`
- **THEN** persisted file nodes carry source content sufficient to derive symbol snippets from file-backed context
- **AND** consumers do not need per-symbol persisted snippet blobs to render symbol previews

#### Scenario: Backend persists scoped-binding dependency relations

- **WHEN** a backend advertises conformance to `GraphStore`
- **THEN** its persisted relation model includes `CALLS`, `CONSTRUCTS`, and `USES_TYPE`
- **AND** these relations remain queryable through the abstract dependency methods

#### Scenario: Backend persists derivation metadata

- **WHEN** a graph has been indexed successfully
- **THEN** the store can persist and later return `lastIndexedAt`, `lastIndexedRef`, and the graph fingerprint

#### Scenario: Backend persists spec coverage relation families

- **WHEN** a backend advertises conformance to `GraphStore`
- **THEN** its persisted relation model includes `COVERS_FILE` and `COVERS_SYMBOL`
- **AND** these relations remain queryable through the abstract coverage methods

#### Scenario: Symbol coverage metadata survives round-trip

- **GIVEN** a `COVERS_SYMBOL` relation with metadata `{ "stale": true }`
- **WHEN** it is persisted and loaded back through the abstract `GraphStore`
- **THEN** the returned relation preserves that metadata without backend-specific decoding

#### Scenario: Backend persists file category

- **GIVEN** a file node with category `'test'` or `'ignored'`
- **WHEN** it is persisted in the store and loaded back
- **THEN** the returned `FileNode` preserves its `category` attribute
- **AND** files without explicit category default to `'source'`

### Requirement: Store recreation

#### Scenario: Closed recreation rotates physical storage

- **GIVEN** a closed store with recoverably unusable persistence
- **WHEN** `recreate()` succeeds and the caller later opens it
- **THEN** the new storage generation is empty and usable

#### Scenario: Clear preserves physical generation

- **GIVEN** an opened healthy store
- **WHEN** `clear()` is called for a forced reindex
- **THEN** logical graph data is removed without physical recreation or generation rotation

### Requirement: Complete logical clear

#### Scenario: Clear removes every prior indexing authority

- **GIVEN** an open store containing physical and logical nodes, specs, relations, coverage hashes, observations, reference facts, latches, derivation metadata, and search entries
- **WHEN** `clear()` completes
- **THEN** all graph and incremental-state queries return no artifact from the prior generation
- **AND** a subsequent index cannot obtain a prior content hash or semantic row with which to skip a discovered input
- **AND** the physical store remains open with the same storage generation

#### Scenario: Clear contract is backend-neutral

- **GIVEN** each built-in `GraphStore` contract implementation contains equivalent indexed state
- **WHEN** the shared clear contract suite runs
- **THEN** every implementation exposes the same empty logical state
- **AND** backend-only schema metadata does not appear through abstract graph queries

### Requirement: Storage generation tracking

#### Scenario: Recreate rotates the persisted storage generation

- **GIVEN** a persisted graph store with an existing storage-generation marker
- **WHEN** `recreate()` completes
- **THEN** the next opened provider observes a different storage generation
- **AND** previously opened providers can detect that they are stale

### Requirement: Atomic file-level upsert

#### Scenario: Upsert replaces all data for a file

- **GIVEN** a file `src/utils.ts` with 3 symbols and 2 relations in the store
- **WHEN** `upsertFile()` is called for `src/utils.ts` with 2 symbols and 1 relation
- **THEN** the store contains exactly 2 symbols and 1 relation for that file

#### Scenario: Failed upsert preserves previous state

- **GIVEN** a file `src/utils.ts` with existing data in the store
- **WHEN** `upsertFile()` fails mid-transaction (e.g. invalid data)
- **THEN** the previous symbols and relations for that file remain intact

#### Scenario: Upsert creates file node if not exists

- **WHEN** `upsertFile()` is called for a file path not yet in the store
- **THEN** a new `FileNode` is created along with its symbols and relations

### Requirement: Additive relation insertion

#### Scenario: addRelations preserves existing data

- **GIVEN** a store with symbols A (in file1) and B (in file2) and no CALLS relations
- **WHEN** `addRelations([{ source: A.id, target: B.id, type: 'CALLS' }])` is called
- **THEN** the CALLS relation exists in the store
- **AND** all existing file, symbol, and relation data is preserved

#### Scenario: addRelations survives file re-upsert

- **GIVEN** a CALLS relation from symbol A (file1) to symbol B (file2) added via `addRelations`
- **WHEN** `upsertFile` is called for file2 (re-indexing it)
- **THEN** the CALLS relation from A to B is deleted (because B is removed and re-created)
- **AND** this is expected — the indexer re-adds CALLS in Phase 3 after all upserts

### Requirement: File removal

#### Scenario: Remove deletes file and all associated data

- **GIVEN** a file `src/auth.ts` with symbols A and B, and relations involving those symbols
- **WHEN** `removeFile('src/auth.ts')` is called
- **THEN** the `FileNode`, both `SymbolNode` entries, and all relations referencing those symbols or that file path are removed

#### Scenario: Remove non-existent file is idempotent

- **WHEN** `removeFile('nonexistent.ts')` is called
- **THEN** the operation completes without error

### Requirement: Spec upsert and removal

#### Scenario: Upsert replaces spec DEPENDS_ON relations

- **GIVEN** a spec `core:change` with 2 `DEPENDS_ON` relations in the store
- **WHEN** `upsertSpec()` is called with 3 new `DEPENDS_ON` relations
- **THEN** the store contains exactly 3 `DEPENDS_ON` relations for that spec

#### Scenario: Remove spec cleans up all relations

- **GIVEN** a spec `core:config` that is both a source and target of `DEPENDS_ON` relations
- **WHEN** `removeSpec('core:config')` is called
- **THEN** the `SpecNode` and all `DEPENDS_ON` relations where it appears as source or target are removed

### Requirement: Search with primary-identity prioritization

#### Scenario: Symbol search matches normalized compound names

- **GIVEN** symbols `createUser`, `deleteUser`, and `listOrders` are indexed
- **WHEN** `searchSymbols({ query: 'user' })` is called
- **THEN** `createUser` and `deleteUser` are returned ahead of unrelated symbols

#### Scenario: Symbol search includes comments

- **GIVEN** a symbol with comment text containing `Validates the user's authentication token`
- **WHEN** `searchSymbols({ query: 'authentication token' })` is called
- **THEN** that symbol is returned

#### Scenario: Symbol search result includes file-backed snippet

- **GIVEN** a matching symbol with a persisted source file and recorded location
- **WHEN** `searchSymbols(...)` returns that symbol with `includeSnippet: true`
- **THEN** the result includes a `snippet` preview derived from persisted file source content around the symbol location

#### Scenario: Spec search matches description and content

- **GIVEN** a spec whose description mentions `adapter parsing`
- **AND** another spec whose content contains `lifecycle state transition`
- **WHEN** the corresponding queries are issued through `searchSpecs`
- **THEN** the matching spec is returned in each case with a relevance score

#### Scenario: Spec search result includes snippet

- **WHEN** `searchSpecs(...)` returns a matching spec
- **THEN** each result includes a `snippet` preview explaining the hit

#### Scenario: Exact Spec ID match is prioritized first

- **GIVEN** a spec with ID `core:change`
- **AND** a search query `core:change`
- **WHEN** the spec search is executed
- **THEN** the spec `core:change` appears as the first result

#### Scenario: Exact Document Path match is prioritized first

- **GIVEN** a document with path `root:package.json`
- **AND** a search query `root:package.json`
- **WHEN** the document search is executed
- **THEN** the document `root:package.json` appears as the first result

#### Scenario: Filters are applied before limiting results

- **GIVEN** more than 20 matching symbols exist across multiple workspaces
- **WHEN** `searchSymbols({ query: 'hook', workspace: 'core', limit: 5 })` is called
- **THEN** only workspace `core` contributes candidates
- **AND** at most 5 filtered results are returned

#### Scenario: Document search honours filePattern

- **GIVEN** matching documents whose canonical path or `projectRelativePath` fall inside and outside a `filePattern`
- **WHEN** `searchDocuments` runs with that `filePattern`
- **THEN** only documents matching the pattern are returned
- **AND** the filter is applied before the result limit

#### Scenario: Symbol search honours filePattern on projectRelativePath

- **GIVEN** matching symbols whose canonical file path or `projectRelativePath` fall inside and outside a `filePattern`
- **WHEN** `searchSymbols` runs with that `filePattern`
- **THEN** only symbols matching the pattern on the canonical path or `projectRelativePath` are returned
- **AND** the filter is applied before the result limit

#### Scenario: Search indexes can be rebuilt explicitly

- **GIVEN** a backend whose search indexes are not auto-maintained during bulk writes
- **WHEN** `rebuildFtsIndexes()` is called after bulk data changes
- **THEN** subsequent abstract search queries see the new symbols and specs

#### Scenario: Persisted file content is not a file result category

- **GIVEN** a backend persists file source content
- **WHEN** consumers use the `GraphStore` `searchSymbols`, `searchSpecs`, and `searchDocuments` contract
- **THEN** those methods return symbols, specs, and documents only, and the store adds no persisted-file result category to them
- **AND** matches in source text that are not symbols are served only by `searchSourceContentCandidates`, which the reference-aware search surfaces as its `files` category

#### Scenario: Spec-id segment outranks content-only hit

- **GIVEN** a spec with ID `default:_global/architecture`
- **AND** another spec contains `architecture` repeatedly only in its body content
- **WHEN** `searchSpecs({ query: 'architecture' })` is executed
- **THEN** the spec-id hit appears ahead of the content-only hit

#### Scenario: Symbol declared name outranks comment-only hit

- **GIVEN** a symbol whose declared name is `SearchSpecs`
- **AND** another symbol contains `search specs` only in its comment text
- **WHEN** `searchSymbols({ query: 'SearchSpecs' })` is executed
- **THEN** the declared-name hit appears ahead of the comment-only hit

#### Scenario: Document path component outranks body-only hit

- **GIVEN** a document whose canonical path contains `graph-search`
- **AND** another document contains `graph search` only in its body content
- **WHEN** `searchDocuments({ query: 'graph-search' })` is executed
- **THEN** the path-identity hit appears ahead of the body-only hit

#### Scenario: Search expands specd-shaped tokens before identity ranking

- **GIVEN** a spec with ID `core:change`
- **AND** another spec mentions `core change` only in body content
- **WHEN** `searchSpecs({ query: 'core:change' })` is executed
- **THEN** the backend may use tokens including `core:change`, `core`, and `change`
- **AND** the spec-id hit appears ahead of the body-only hit

#### Scenario: Strong identity hit may be discovered outside backend-native FTS tokenization

- **GIVEN** a backend whose native tokenizer does not surface every suffix or substring identity hit through its default full-text candidate set
- **AND** one candidate still has the strongest observable identity evidence required by this contract
- **WHEN** `searchSymbols(...)`, `searchSpecs(...)`, or `searchDocuments(...)` is executed
- **THEN** that strong identity hit is still returned
- **AND** it is ordered according to the required identity-strength ladder rather than being dropped for lack of native tokenizer coverage

#### Scenario: Search expands CamelCase tokens before identity ranking

- **GIVEN** a symbol named `ArchiveChange`
- **AND** another symbol contains `archive change` only in comment text
- **WHEN** `searchSymbols({ query: 'ArchiveChange' })` is executed
- **THEN** the backend may use tokens including `archivechange`, `archive`, and `change`
- **AND** the declared-name hit appears ahead of the comment-only hit

#### Scenario: Exact token match outranks prefix token match

- **GIVEN** one candidate identity matches token `change` exactly
- **AND** another candidate identity matches `change` only by prefix
- **WHEN** `searchSymbols({ query: 'change' })` is executed
- **THEN** the exact-token hit appears ahead of the prefix-only hit

#### Scenario: Prefix token match outranks suffix token match

- **GIVEN** one candidate identity matches token `repo` by prefix
- **AND** another candidate identity matches `repo` only by suffix
- **WHEN** `searchSymbols({ query: 'repo' })` is executed
- **THEN** the prefix-token hit appears ahead of the suffix-only hit

#### Scenario: Suffix token match outranks arbitrary substring token match

- **GIVEN** one candidate identity matches token `repository` by suffix
- **AND** another candidate identity matches `repository` only as an arbitrary substring
- **WHEN** `searchDocuments({ query: 'repository' })` is executed
- **THEN** the suffix-token hit appears ahead of the arbitrary-substring hit

#### Scenario: Real identity component outranks arbitrary substring match

- **GIVEN** one spec ID is `core:change`
- **AND** another spec ID contains substring `core` only inside a larger token such as `score`
- **WHEN** `searchSpecs({ query: 'core' })` is executed
- **THEN** the real component match appears ahead of the arbitrary-substring hit

### Requirement: Bounded search result materialisation

#### Scenario: Filtered-out top candidates do not consume the limit

- **GIVEN** more than `limit` higher-ranked candidates that a filter rejects
- **AND** one lower-ranked candidate that the filter accepts
- **WHEN** the search runs with that filter and limit
- **THEN** the accepted candidate is returned
- **AND** this holds for symbol, spec, and document search

#### Scenario: Backend hands over no more rows than the limit

- **GIVEN** many more matching candidates than the limit, spread over several files
- **WHEN** `searchSymbols`, `searchSpecs`, or `searchDocuments` runs with `limit: 3`
- **THEN** at most 3 result rows cross from the backend to the application
- **AND** no persisted content is read and no snippet is built for a candidate outside those rows

#### Scenario: Ties are ordered by a unique key

- **GIVEN** two symbols with equal ranking, name, and declaration line in different files
- **WHEN** the same search is repeated with `limit: 1`
- **THEN** every run returns the same symbol, the one with the lower id

#### Scenario: Non-positive limit returns nothing

- **WHEN** a search runs with `limit: 0` or `limit: -1`
- **THEN** the result is empty

### Requirement: Indexed symbol identity search

#### Scenario: Fragment and partial identity queries preserve discovery and ranking without full symbol scan

- **GIVEN** a store populated with symbols spanning exact, prefix, suffix, component, fragment-only, and comment-only matches
- **WHEN** `searchSymbols` executes queries whose expanded tokens are at least three characters long (including fragment-only queries such as `pository` and qualified queries such as `core:change`)
- **THEN** candidate discovery uses the substring-capable symbol identity index rather than an unconditional full-corpus symbol scan
- **AND** exact, prefix, suffix, structured component, arbitrary substring, and token-coverage ranking order, filter-before-limit behavior, and deterministic tie-breaking remain identical

#### Scenario: Short-token queries preserve identity discovery through bounded fallback

- **GIVEN** a store populated with symbols containing one- and two-character names and components
- **WHEN** `searchSymbols` executes a query containing expanded tokens shorter than three characters
- **THEN** matching symbols are still discovered and ranked according to primary-identity prioritization

#### Scenario: LF and CRLF indexed sources produce identical symbol identity search results

- **GIVEN** two stores populated from equivalent source files using LF and CRLF line endings respectively
- **WHEN** the same `searchSymbols` queries run against both stores
- **THEN** both stores return identical symbol IDs, ranking order, and scores

### Requirement: Optional symbol search previews

#### Scenario: Each combination of preview options

- **GIVEN** a matching symbol with persisted file content
- **WHEN** `searchSymbols` runs with each combination of `includeSnippet` and `includePreviewRange`
- **THEN** `snippet` is present only when `includeSnippet` is true
- **AND** `startLine` and `endLine` are present only when `includePreviewRange` is true
- **AND** the symbols, order, scores, and selection ranges are identical across the four combinations

#### Scenario: No preview requested reads no content

- **WHEN** `searchSymbols` runs without either preview option
- **THEN** no file content is read

#### Scenario: LF and CRLF previews are identical

- **GIVEN** two copies of one source file that differ only in LF and CRLF line endings
- **WHEN** their symbols are searched with both preview options
- **THEN** `startLine`, `endLine`, and `snippet` are identical
- **AND** neither snippet contains `\r`

#### Scenario: Lone carriage return does not split a line

- **GIVEN** a source line containing a `\r` that is not followed by `\n`
- **WHEN** a preview covering that line is built
- **THEN** the `\r` stays inside the line and line numbers do not change

#### Scenario: Missing file content omits preview fields

- **GIVEN** a matching symbol whose file has no persisted content
- **WHEN** both preview options are requested
- **THEN** the hit is returned without `snippet`, `startLine`, or `endLine`

### Requirement: Query methods

#### Scenario: findFilesByProjectRelativePath returns exact matches

- **GIVEN** indexed files `core:src/index.ts` with `projectRelativePath` `packages/core/src/index.ts`
- **AND** `cli:src/index.ts` with `projectRelativePath` `packages/cli/src/index.ts`
- **WHEN** `findFilesByProjectRelativePath('packages/core/src/index.ts')` is called
- **THEN** only the `core:src/index.ts` file node is returned

#### Scenario: findFilesByProjectRelativePath may return multiple canonical files

- **GIVEN** two indexed files from different workspaces share the same `projectRelativePath`
- **WHEN** `findFilesByProjectRelativePath('src/index.ts')` is called
- **THEN** both canonical file nodes are returned so the caller can raise an ambiguity error

#### Scenario: getCallers includes USES_TYPE and CONSTRUCTS dependents

- **GIVEN** symbol `TemplateExpander` has one incoming `CALLS`, one incoming `CONSTRUCTS`, and one incoming `USES_TYPE` relation
- **WHEN** `getCallers(TemplateExpander.id)` is called
- **THEN** all three dependency relations are returned

#### Scenario: getCallees includes USES_TYPE and CONSTRUCTS dependencies

- **GIVEN** symbol `createKernel` has outgoing `CALLS`, `CONSTRUCTS`, and `USES_TYPE` relations
- **WHEN** `getCallees(createKernel.id)` is called
- **THEN** all three dependency relations are returned

#### Scenario: getCoveredFiles returns spec file coverage

- **GIVEN** spec `core:change` covers files `core:src/change.ts` and `core:src/state.ts`
- **WHEN** `getCoveredFiles('core:change')` is called
- **THEN** both persisted `COVERS_FILE` relations are returned

#### Scenario: getCoveringSpecsForFile returns specs covering a file

- **GIVEN** file `core:src/change.ts` is covered by specs `core:change` and `core:change-manifest`
- **WHEN** `getCoveringSpecsForFile('core:src/change.ts')` is called
- **THEN** both `COVERS_FILE` relations are returned

#### Scenario: getCoveredSymbols returns spec symbol coverage

- **GIVEN** spec `core:change` covers symbol `core:Change.transition`
- **WHEN** `getCoveredSymbols('core:change')` is called
- **THEN** the persisted `COVERS_SYMBOL` relation is returned

#### Scenario: getCoveringSpecsForSymbol returns specs covering a symbol

- **GIVEN** symbol `core:Change.transition` is covered by spec `core:change`
- **WHEN** `getCoveringSpecsForSymbol('core:Change.transition')` is called
- **THEN** the persisted `COVERS_SYMBOL` relation is returned

#### Scenario: findSymbols filters by category

- **GIVEN** symbols declared in files with category `'source'`, `'test'`, and `'ignored'`
- **WHEN** `findSymbols({ categories: ['source'] })` is called
- **THEN** only symbols declared in files with category `'source'` are returned

### Requirement: Filtered impact query contract

#### Scenario: Store applies canonical filter precedence

- **GIVEN** candidates span included, excluded, and unrelated canonical workspaces and symbol kinds
- **WHEN** a filtered impact read executes
- **THEN** it returns only candidates admitted by type, kind, inclusion, and exclusion predicates
- **AND** exclusion wins when the same workspace is also included

#### Scenario: SQLite filters before crossing the adapter boundary

- **GIVEN** an SQLite graph containing both admitted and excluded impact candidates
- **WHEN** the store executes a filtered impact query
- **THEN** its physical statements include the normalized predicates before rows are materialized
- **AND** excluded rows are not returned to TypeScript for post-query removal

#### Scenario: Worker request preserves filters

- **GIVEN** the SQLite store runs through its worker-backed protocol
- **WHEN** a filtered impact request crosses the worker boundary
- **THEN** all normalized filter fields reach the database query unchanged
- **AND** the worker response contains no candidates excluded by those fields

#### Scenario: Port remains storage neutral

- **WHEN** a non-SQLite test store implements the filtered impact contract
- **THEN** it requires no SQLite table, statement, worker-message, or pagination type

#### Scenario: Store frontier query supports candidate resource category and depth-zero reads

- **GIVEN** a frontier of symbol or file nodes and a request for covering specs
- **WHEN** `queryImpactFrontier` is invoked with candidate resource category `spec` and depth `0`
- **THEN** it queries and hydrates the admitted spec nodes directly without requiring a positive traversal depth

#### Scenario: Category filter excludes non-admitted categories in physical query

- **GIVEN** an SQLite store with callers located in both `'source'` and `'test'` files
- **WHEN** `queryImpactFrontier` executes with default categories (`['source']`)
- **THEN** callers located in `'test'` files are excluded directly in the SQL statement
- **AND** only callers from `'source'` files are returned across the boundary

### Requirement: Batched symbol traversal reads

#### Scenario: Batch symbol lookup deduplicates and preserves requested order

- **GIVEN** a requested id list contains duplicates, existing symbols, and an unknown id
- **WHEN** `getSymbolsByIds()` is called
- **THEN** each existing symbol is returned once in requested-id order
- **AND** the unknown id is omitted

#### Scenario: Relation batches filter and order the requested relation set

- **GIVEN** the graph contains incoming and outgoing traversal relations of requested and unrequested types
- **WHEN** incoming and outgoing batch queries request several symbol ids and relation types
- **THEN** only relations matching the requested direction, ids, and types are returned
- **AND** results are ordered by source, type, then target
- **AND** `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` are supported

#### Scenario: Empty batch performs no backend work

- **WHEN** a symbol batch has no ids or a relation batch has no ids or relation types
- **THEN** the result is an empty array
- **AND** the backend query primitive is not invoked

#### Scenario: Logical batch does not fan out by symbol or relation type

- **GIVEN** a logical batch contains many distinct symbols and several relation types
- **WHEN** a conforming backend executes it
- **THEN** backend instrumentation observes a bounded batch operation rather than one storage call per symbol or relation type
- **AND** transparent physical parameter chunking does not change the result

### Requirement: Exact batch node retrieval

#### Scenario: Exact file, document, and spec batches deduplicate and preserve requested order

- **GIVEN** each requested path/id list contains duplicates, existing nodes, and an unknown identity
- **WHEN** `getFilesByPaths()`, `getDocumentsByPaths()`, and `getSpecsByIds()` are called
- **THEN** each existing node is returned once in first-requested identity order
- **AND** unknown identities are omitted

#### Scenario: Exact batch accepts arbitrary input order and empty input

- **GIVEN** node identities supplied in arbitrary order, and separately an empty list
- **WHEN** exact batch node operations are invoked
- **THEN** results preserve first-requested identity order
- **AND** empty input returns an empty array without backend work

#### Scenario: Exact batch does not fan out by identity

- **GIVEN** a logical batch contains many distinct identities
- **WHEN** a conforming backend executes an exact batch node operation
- **THEN** backend instrumentation observes a bounded batch operation rather than one storage call per identity

#### Scenario: Display-path derivation never uses exact batch node retrieval

- **GIVEN** an impact presentation task that must render project-relative paths
- **WHEN** display paths are derived
- **THEN** derivation uses project and workspace configuration only
- **AND** `getFilesByPaths`, `getDocumentsByPaths`, `getSpecsByIds`, or `getSymbolsByIds` is not invoked for path derivation

#### Scenario: File summaries by path omit content and follow exact batch rules

- **GIVEN** a requested path list with duplicates, existing files with content, and an unknown path
- **WHEN** `getFileSummariesByPaths()` is called
- **THEN** each existing file summary is returned once in first-requested order
- **AND** unknown paths are omitted
- **AND** no summary includes `content` or `description`
- **AND** empty input returns an empty array without backend work

### Requirement: Metadata-only and lightweight summary queries

#### Scenario: Summary reads omit full content and preserve metadata

- **GIVEN** a `GraphStore` containing persisted files with `content` and `description`, documents with `content`, and specs with `content`
- **WHEN** `getAllFileSummaries()`, `getAllDocumentSummaries()`, and `getAllSpecSummaries()` are called
- **THEN** each returned summary includes the required metadata fields (`path`/`specId`, `contentHash`, `workspace`, and file `language`/`category`/`namespace`/`namespaceSeparator`)
- **AND** no summary object includes raw `content` text

#### Scenario: Symbol summary queries preserve filtering and ordering without persistence-only text

- **GIVEN** persisted symbols with populated `comment`, `declarationText`, `returnTypeText`, `throwsText`, and `selectionRange`
- **WHEN** `findSymbolSummaries({ filePaths })` or `findSymbolSummaries({ filePath })` is called
- **THEN** the returned projections match the same filter set and deterministic ordering (`line`, `column`, `id`) as `findSymbols`
- **AND** each projection includes resolution fields (`id`, `name`, `kind`, `filePath`, `parentId`, line/column bounds, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`) while omitting persistence-only text fields

### Requirement: Graph statistics

#### Scenario: Statistics include all expected fields

- **WHEN** `getStatistics()` is called on a populated store
- **THEN** the result includes `fileCount`, `symbolCount`, `specCount`, `relationCounts`, `languages`, `lastIndexedAt`, `lastIndexedRef`, and `graphFingerprint`

#### Scenario: graphFingerprint defaults to null

- **GIVEN** no derivation fingerprint has been stored yet
- **WHEN** `getStatistics()` is called
- **THEN** `graphFingerprint` is `null`

#### Scenario: Statistics include scoped-binding relation counts

- **GIVEN** the store contains persisted `CONSTRUCTS` and `USES_TYPE` relations
- **WHEN** `getStatistics()` is called
- **THEN** `relationCounts` includes counts for both relation types

#### Scenario: graphFingerprint reflects stored value

- **GIVEN** the graph fingerprint meta key has been set to `code-graph@0.2.0:workspaces:abc123`
- **WHEN** `getStatistics()` is called
- **THEN** `graphFingerprint` is `code-graph@0.2.0:workspaces:abc123`

### Requirement: Bulk operations

#### Scenario: Clear removes all data

- **GIVEN** a store with files, symbols, and relations
- **WHEN** `clear()` is called
- **THEN** `getStatistics()` returns zero for all counts

#### Scenario: getAllFiles returns all indexed files

- **GIVEN** a store with 5 files
- **WHEN** `getAllFiles()` is called
- **THEN** 5 `FileNode` entries are returned

#### Scenario: getAllSpecs returns all indexed specs

- **GIVEN** a store with 12 specs
- **WHEN** `getAllSpecs()` is called
- **THEN** 12 `SpecNode` entries are returned

### Requirement: Reference and coverage persistence

#### Scenario: Backend round-trip preserves every binding

- **WHEN** logical declarations, parallel aliases, provenance, and failed coverage are persisted and queried in batch
- **THEN** every field and route round-trips in deterministic order without full scans

#### Scenario: Structured identity fields drive lookup

- **GIVEN** canonical ids whose serialized text contains overlapping names and delimiters
- **WHEN** lookup, ranking, and selector resolution run by workspace, surface, name, space, owner, member form, or exported name
- **THEN** the SQLite backend uses indexed structured fields and returns deterministic results
- **AND** the serialized canonical ids are never parsed or substring-ranked

#### Scenario: Incremental hydration and affected lookup have backend parity

- **GIVEN** persisted declarations, bindings, importers, callers, type users, and hierarchy dependents
- **WHEN** the complete reference snapshot and direct affected files are requested
- **THEN** the SQLite backend returns deterministically ordered facts and file paths
- **AND** affected lookup uses a bounded batch operation rather than one query per relation

### Requirement: Logical and declaration batch lookup boundary

#### Scenario: Logical IDs return complete declaration sets

- **GIVEN** repeated, known, and unknown logical-symbol IDs
- **WHEN** declarations are loaded as one batch
- **THEN** every known declaration is returned in deterministic order
- **AND** repeated inputs are deduplicated by first occurrence and unknown inputs are omitted

#### Scenario: Declaration IDs map without inventing logical identity

- **GIVEN** mapped and physical-only declaration IDs
- **WHEN** logical mappings are loaded as one batch
- **THEN** only mapped declarations return a logical symbol
- **AND** the physical-only declaration remains retrievable as a physical symbol

#### Scenario: Empty identity batches do no backend work

- **GIVEN** an empty logical-ID or declaration-ID batch
- **WHEN** the mapping query is executed
- **THEN** an empty result is returned
- **AND** no backend operation is issued

### Requirement: Member-semantics persistence

#### Scenario: Lookup uses the four member axes

- **GIVEN** two logical symbols share workspace, surface, name, space, and owner
- **AND** their dispatch or accessor differs
- **WHEN** a lookup supplies one member-semantics value
- **THEN** only the matching symbol is returned
- **AND** the query does not parse the canonical id

#### Scenario: Qualified name equality returns every match

- **GIVEN** two logical symbols store `qualified_name` `GetStatus.execute`
- **WHEN** the store looks up that spelling
- **THEN** both symbols are returned
- **AND** the lookup is equality, not full-text search
- **AND** there is no alias table
- **AND** a cross-workspace public binding remains readable by surface, exported name, space, and target id

#### Scenario: Partial member axes do not match a different member

- **GIVEN** a lookup sets dispatch to instance and leaves accessor unset
- **AND** the stored member is a static getter
- **WHEN** the lookup runs
- **THEN** that static getter is not returned

#### Scenario: Non-member leaves member axes empty

- **GIVEN** a top-level function has no member semantics
- **WHEN** it is persisted and looked up by name and space
- **THEN** the row is returned
- **AND** its member axes are null

#### Scenario: Search text is not identity

- **GIVEN** search text contains the qualified spelling `EditChange.execute`
- **WHEN** an exact logical lookup asks for that string as a simple name
- **THEN** no logical symbol is returned from search text alone

### Requirement: Logical-symbol coverage endpoints

#### Scenario: Logical coverage round-trips through the abstract store

- **GIVEN** a committed spec, logical symbol, and declaration occurrence for that logical symbol
- **WHEN** `COVERS_SYMBOL` is persisted from the spec to the logical symbol ID
- **THEN** covered-symbol and reverse-covering-spec queries return the relation with the same logical target ID and metadata
- **AND** relation statistics count it exactly once

#### Scenario: Missing and occurrence-only targets fail endpoint validation

- **GIVEN** one `COVERS_SYMBOL` targets an unknown ID and another targets a physical declaration occurrence without a matching logical target endpoint
- **WHEN** the relations are validated for commit
- **THEN** neither invalid relation becomes visible
- **AND** no backend retargets either relation implicitly

#### Scenario: Physical symbol is rejected as coverage target

- **GIVEN** a `COVERS_SYMBOL` relation whose target is a location-backed physical symbol ID
- **WHEN** the relation is persisted through the store
- **THEN** the relation is rejected and is not persisted under any identity
- **AND** no logical reverse-coverage query returns it

### Requirement: Batched logical coverage lookup

#### Scenario: Physical IDs cannot satisfy logical coverage

- **GIVEN** a physical declaration ID is passed to the logical reverse-coverage endpoint
- **WHEN** coverage is queried
- **THEN** it does not match or retarget any logical-symbol relation

#### Scenario: Impact coverage uses one bounded batch

- **GIVEN** an impact operation reaches several logical targets
- **WHEN** reverse coverage is loaded
- **THEN** all targets are queried through one bounded batch operation
- **AND** returned relations retain deterministic logical targets and coverage metadata

### Requirement: Incompatible store handling

#### Scenario: Normal open never masks incompatibility

- **GIVEN** a previous backend schema
- **WHEN** a read provider opens it
- **THEN** it rejects the store without replacing it
- **AND** only index repair rotates generation and exposes rebuilt FTS data

### Requirement: Source-content search candidates

#### Scenario: Indexed content produces bounded substring candidates

- **GIVEN** indexed source contains a multi-word phrase and separator/CamelCase variants
- **WHEN** candidate search receives the shared full, raw, and expanded query terms
- **THEN** the substring-capable index returns a bounded filtered candidate set with enough evidence to verify exact occurrences
- **AND** ordinary search does not return every stored file to the application layer

#### Scenario: Short query uses bounded fallback

- **WHEN** a one- or two-character source query is executed
- **THEN** the defined short-query path remains bounded and honors path, workspace, and exclusion filters before its candidate page size

#### Scenario: Store does not own unified result semantics

- **WHEN** source candidates are returned
- **THEN** the Store exposes backend relevance and occurrence evidence only
- **AND** Code Graph owns exact verification, symbol-aware suppression, snippet construction, grouping, final ranking, and post-suppression limits

#### Scenario: Candidate page size is independent of the caller category limit

- **GIVEN** a source-content search whose caller category limit is smaller than the store page bound
- **WHEN** Code Graph requests candidate pages
- **THEN** each request carries a bounded page size rather than the caller category limit
- **AND** the SQLite store clamps a requested page size above 512 to 512
- **AND** a next cursor is returned while more candidates remain

#### Scenario: Candidate query does not carry snippet preference

- **WHEN** source-content search runs with snippets requested
- **THEN** the candidate query does not include snippet preference
- **AND** snippets are built from persisted `FileNode.content` after candidate verification

#### Scenario: Source-content candidates honour filePattern on projectRelativePath

- **GIVEN** matching source files whose canonical path or `projectRelativePath` fall inside and outside a `filePattern`
- **WHEN** source-content candidate search runs with that `filePattern`
- **THEN** only files matching the pattern on the canonical path or `projectRelativePath` are returned

#### Scenario: Reverse coverage lookup is batched

- **GIVEN** duplicate file paths and symbol ids in an impact blast radius
- **WHEN** reverse coverage is requested
- **THEN** one deduplicated batch per resource kind returns deterministic `COVERS_FILE` and `COVERS_SYMBOL` evidence
- **AND** empty batches perform no backend work

#### Scenario: Candidate filePattern is literal and applied before paging

- **GIVEN** more matching files than one page, some inside a `filePattern` containing `(`, `+`, `[`, `%`, or `_`
- **WHEN** candidate pages are requested until no cursor remains
- **THEN** every file matching the literal pattern is returned exactly once and no other file is returned
- **AND** each page except the last contains as many candidates as the page bound

### Requirement: Indexed-input freshness persistence

#### Scenario: Observation cache distinguishes equal and changed content

- **GIVEN** persisted observations for file, document, aggregate-spec, and repository inputs
- **WHEN** batch comparison sees unchanged stamps, changed stamps with equal hashes, missing content, and changed hashes
- **THEN** unchanged inputs avoid reads and equal-content observations refresh
- **AND** missing or different content is monotonically marked stale
- **AND** an assessment from an older generation cannot mutate newer evidence

#### Scenario: Successful indexing alone clears freshness latches

- **GIVEN** workspace and aggregate `knownStaleSinceLastIndex` latches are true
- **WHEN** transient assessments return unknown
- **THEN** the latches remain true
- **AND** only a successful atomic index clears observations and latches

### Requirement: Single-session bulk indexing

#### Scenario: Bulk indexing commits one complete generation

- **GIVEN** files, documents, specs, symbols, semantic facts, observations, and relations span multiple bounded chunks
- **WHEN** a bulk indexing session succeeds
- **THEN** it begins once, commits once, and rebuilds semantic and source-content search indexes once
- **AND** equivalent relations are deduplicated across chunks

#### Scenario: Bulk failure is not partially visible

- **WHEN** endpoint validation, hierarchy lookup, or persistence fails during a bulk session
- **THEN** no partial generation becomes readable
- **AND** validation and lookup are not issued as one Store call per relation

#### Scenario: Multi-chunk reference facts and observations merge atomically

- **GIVEN** reference facts, observations, and specs are written across multiple bounded chunk calls in one bulk session
- **WHEN** the session commits
- **THEN** all chunks are persisted atomically as one complete generation equivalent to a single-chunk write

### Requirement: Symbol contract and file description persistence

#### Scenario: Existing reads round-trip file description and all seven symbol contract fields

- **GIVEN** a file with `description` and symbols with all seven contract fields upserted into `GraphStore`
- **WHEN** the file and symbols are fetched via `getFilesByPaths`, `getSymbolsByIds`, and `findSymbols({ filePath })`
- **THEN** `description` and all seven contract fields round-trip losslessly
- **AND** `findSymbols({ filePath })` returns symbols ordered by `line ASC, column ASC, id ASC`

#### Scenario: RETURNS and THROWS follow symbol-dependency endpoint validation

- **GIVEN** `RETURNS` and `THROWS` relations targeting an indexed symbol or a `public_bindings` entry
- **WHEN** the relations are inserted into `GraphStore`
- **THEN** they are persisted identically to `CALLS`, `CONSTRUCTS`, and `USES_TYPE`

### Requirement: Incoming symbol dependencies query

#### Scenario: getIncomingSymbolDependencies returns dependent identity across all five dependency relation types

- **GIVEN** a target symbol with incoming `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, and `THROWS` relations from both logical-mapped and physical-only symbols
- **WHEN** `getIncomingSymbolDependencies()` is called
- **THEN** one row per incoming dependency relation is returned with `symbol`, `dependentSymbolId`, nullable `dependentLogicalId`, and `dependentFilePath`

### Requirement: Contract-aware symbol search

#### Scenario: Exact symbol name outranks signature-only match

- **GIVEN** a symbol named `Change` and another symbol `loadRecord` whose `declarationText` returns `Promise<Change>`
- **WHEN** symbol search runs for `"Change"`
- **THEN** both symbols are returned
- **AND** `Change` ranks strictly ahead of `loadRecord`

#### Scenario: File description does not pollute symbol search

- **GIVEN** a file whose `description` contains a unique token `"quantum-ledger"` that appears in no symbol name, comment, or contract
- **WHEN** symbol search runs for `"quantum-ledger"`
- **THEN** no symbol from that file is returned by symbol search

### Requirement: Shared semantic reference reader

#### Scenario: Common query contract returns equivalent rows

- **GIVEN** one normalized snapshot with logical identities, qualified names, multiple public/local bindings, provenance, declaration forms, omitted targets and indexed/unsupported/partial coverage
- **WHEN** each semantic query is exercised against the in-memory and persisted readers using duplicates, unknown IDs, optional axes, empty inputs and Unicode names
- **THEN** the complete ordered results are deeply equal, including declaration defaults and real coverage
- **AND** first-requested-ID order is preserved for queries whose contract requires it
- **AND** exact physical queries on the committed graph are unaffected

### Requirement: Atomic scoped implementation coverage replacement

#### Scenario: Coverage-only replacement can remove every link

- **GIVEN** a committed graph with two specs covering files and logical symbols and dependency relations into and out of them
- **WHEN** a session stages duplicate replacement IDs for one spec and zero edges for it without writing reference facts
- **THEN** only that spec's outgoing coverage disappears and all unrelated valid edges, nodes and reference facts remain

#### Scenario: Scope and endpoint validation are atomic

- **GIVEN** a prior generation with existing coverage, plus an invalid endpoint in a replacement request
- **WHEN** the session stages removals and replacements and commits
- **THEN** only valid final-generation endpoints receive coverage
- **AND** a failure before publication keeps the prior generation unchanged

#### Scenario: Unsupported writer rejects before mutation

- **GIVEN** a compatibility writer that cannot atomically publish scoped coverage together with other staged writes
- **WHEN** scoped replacement is requested
- **THEN** it rejects before changing the previously committed graph
- **AND** callers that do not request scoped replacement retain their existing contract
