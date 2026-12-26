# Verification: Composition

## Requirements

### Requirement: CodeGraphProvider facade

#### Scenario: All operations delegate correctly

- **GIVEN** a `CodeGraphProvider` created via the factory and opened
- **WHEN** `findSymbols()` is called
- **THEN** it delegates to `GraphStore.findSymbols()` and returns the result

#### Scenario: Index delegates to IndexCodeGraph

- **GIVEN** an opened `CodeGraphProvider`
- **WHEN** `index(options)` is called
- **THEN** `IndexCodeGraph.execute()` is invoked and the result is returned

#### Scenario: Clear removes all data for full re-index

- **GIVEN** an opened `CodeGraphProvider` with indexed data
- **WHEN** `clear()` is called followed by `index()`
- **THEN** all files and symbols are re-processed (none skipped)

#### Scenario: Provider normalizes file selectors

- **WHEN** `resolveFileSelector()` is called with a project-relative path
- **THEN** it resolves correctly to the canonical graph identity

### Requirement: Pass 1 chunk analyzer wiring

#### Scenario: CodeGraphProvider wires ChildProcessPass1ChunkAnalyzer by default

- **GIVEN** a `CodeGraphProvider` created through `createCodeGraphProvider`
- **WHEN** `provider.index(...)` runs on a qualifying repository
- **THEN** `IndexCodeGraph` receives a `ChildProcessPass1ChunkAnalyzer` instance without altering public `CodeGraphProvider` signatures or graph outputs

#### Scenario: Pass 1 worker implementation stays internal to infrastructure

- **WHEN** the public package entry point (`src/public.ts`) is inspected
- **THEN** `ChildProcessPass1ChunkAnalyzer`, worker protocol types, and the worker child entry point are not exported

### Requirement: Filtered-impact provider surface

#### Scenario: Facade delegates one complete filtered request

- **GIVEN** an opened provider and a typed impact filter
- **WHEN** each symbol, file, multi-file, spec, and public-binding impact operation is invoked
- **THEN** the facade performs its single availability validation and delegates the complete filter once
- **AND** it returns the deterministic filtered result without facade-side projection

#### Scenario: Symbol and public-binding results expose specs

- **GIVEN** admitted impact evidence with covering specs
- **WHEN** symbol and public-binding impact request the `specs` category
- **THEN** each provider result contains the coverage-derived `affectedSpecs`
- **AND** the facade does not synthesize the collection

#### Scenario: SQLite composition preserves predicates

- **GIVEN** the built-in SQLite provider composition
- **WHEN** a host invokes filtered impact
- **THEN** traversal and the active store receive the same normalized predicates
- **AND** the provider does not first request an unrestricted impact result

#### Scenario: Hosts can import filtered-impact contracts

- **WHEN** a delivery adapter imports from `@specd/code-graph`
- **THEN** the public impact filter, result-type, and request types are available
- **AND** SQLite predicate builders, worker DTOs, and backend candidate types are not available from the curated entrypoint

### Requirement: Factory function

#### Scenario: Primary factory with SpecdConfig

- **WHEN** `createCodeGraphProvider(config)` is called with a `SpecdConfig`
- **THEN** the graph storage root is derived from `config.configPath`
- **AND** the returned SQLite-backed provider can be opened, used for indexing and queries, and closed without error

#### Scenario: SQLite is the only built-in registration

- **WHEN** provider composition is created without `graphStoreId` or external factories
- **THEN** the `sqlite` factory is selected
- **AND** no `ladybug` factory is present in the built-in registry

#### Scenario: External graph-store factory remains selectable

- **GIVEN** `graphStoreFactories` contains a factory registered as `external-test`
- **WHEN** `createCodeGraphProvider` is called with `graphStoreId: 'external-test'`
- **THEN** that factory receives the derived storage root and creates the active store
- **AND** the SQLite factory is not instantiated

#### Scenario: Duplicate graph-store id is rejected

- **GIVEN** an external factory uses the built-in id `sqlite`
- **WHEN** provider composition builds the merged registry
- **THEN** it throws the graph-store registry collision error
- **AND** the built-in SQLite factory is not silently replaced

#### Scenario: Unknown graph-store id is rejected

- **WHEN** `graphStoreId` names neither `sqlite` nor an externally registered factory
- **THEN** provider composition throws the graph-store registry unknown-backend error

#### Scenario: Provider construction is factory-only

- **WHEN** a consumer imports from `@specd/code-graph`
- **THEN** `CodeGraphProvider` is available only as a type
- **AND** constructing a provider directly is rejected at compile time

#### Scenario: Custom SQLite runtime descriptor is accepted by factory

- **GIVEN** a custom `SqliteRuntimeDescriptor` specifying `modulePath`
- **WHEN** `createCodeGraphProvider` or `createSqliteGraphStoreFactory` is configured with that descriptor
- **THEN** the factory creates the provider synchronously without error
- **AND** the descriptor is passed to the underlying SQLite worker during `open()`
- **AND** an absolute filesystem `modulePath` is loaded via a `file:` URL so Windows drive-letter paths succeed

### Requirement: Package exports

#### Scenario: Internal components not exported

- **WHEN** a consumer imports from `@specd/code-graph`
- **THEN** `LadybugGraphStore`, `SQLiteGraphStore`, `AdapterRegistry`, built-in
  language adapters, and `IndexCodeGraph` are not available as imports

#### Scenario: LanguageAdapter interface is exported

- **WHEN** a consumer wants to write a custom language adapter
- **THEN** they can import the `LanguageAdapter` interface from `@specd/code-graph`

#### Scenario: Graph-store composition types are exported

- **WHEN** a consumer wants to register or select a backend explicitly
- **THEN** `GraphStoreFactory`, `CodeGraphOptions`, `CodeGraphCompositionOptions`,
  `SqliteRuntimeDescriptor`, `SQLiteGraphStoreOptions`, and
  `createSqliteGraphStoreFactory` are available as imports

#### Scenario: Model types are exported

- **WHEN** a consumer needs to type-annotate results
- **THEN** `FileNode`, `SymbolNode`, `SpecNode`, `Relation`, `SymbolKind`, and
  `RelationType` are available as imports

#### Scenario: Workspace integration types are exported

- **WHEN** a consumer needs to build workspace targets
- **THEN** `WorkspaceIndexTarget`, `WorkspaceIndexBreakdown`, and
  `DiscoveredSpec` are available as imports

#### Scenario: SpecNotFoundError is exported

- **WHEN** a consumer imports from `@specd/code-graph`
- **THEN** `SpecNotFoundError` is available as an import
- **AND** thrown instances expose machine-readable code `SPEC_NOT_FOUND` and the
  requested spec id

#### Scenario: Isolated index worker is exported as a high-level capability

- **WHEN** a host imports from `@specd/code-graph`
- **THEN** `runIsolatedGraphIndex` and its host-facing input, progress, result,
  and typed failure contracts are available
- **AND** the API does not require the host to acquire a lock, fork a process, or
  exchange raw protocol messages

#### Scenario: Recovery is explicit and closed-only

- **GIVEN** an opened provider with healthy indexed data
- **WHEN** `index({ force: true })` runs
- **THEN** logical contents are cleared and every selected input is reconsidered
- **AND** `recreate()` is not invoked

#### Scenario: Recreation rejects an open provider

- **WHEN** `recreate()` is invoked while the provider is open
- **THEN** it rejects with `GraphStoreRecreateRequiresClosedError`

#### Scenario: Raw index coordination remains internal

- **WHEN** the curated `@specd/code-graph` declarations are inspected
- **THEN** raw lock acquisition, assertion, path derivation, release tokens,
  process adapters, child bootstrap functions, and IPC envelopes are absent
- **AND** the internal entry retains only the raw primitives required by package
  internals and repository tests

#### Scenario: Recovery error contracts are public

- **WHEN** a delivery host imports from the curated package entry
- **THEN** it can distinguish `GraphStorageRecoveryRequiredError` and
  `GraphStoreRecreateRequiresClosedError` without importing store internals

#### Scenario: Concrete store adapters are available only from the internal entry

- **GIVEN** a consumer importing from `@specd/code-graph/internal`
- **WHEN** the internal entry is queried for concrete store adapter symbols
- **THEN** `SQLiteGraphStore`, `AdapterRegistry`, and the built-in language adapters
  are importable
- **AND** none of those symbols are importable from `@specd/code-graph` (`"."`)
- **AND** `LadybugGraphStore` is not importable from either entrypoint

#### Scenario: Barrel contains the enumerated list and no forbidden internals

- **GIVEN** the built `@specd/code-graph` `"."` entrypoint
- **WHEN** its runtime export names are compared with the enumerated "Package exports" list
- **THEN** every enumerated export is present
- **AND** no concrete store class, raw IPC envelope, or index-lock helper is exported

#### Scenario: Symbol search hit type is public

- **WHEN** a host imports `SymbolSearchHit` as a type from `@specd/code-graph`
- **THEN** it resolves and matches the result element of `CodeGraphProvider.searchSymbols`

### Requirement: Public and internal entry points

#### Scenario: package.json exports public and internal

- **WHEN** `packages/code-graph/package.json` `exports` is inspected
- **THEN** `"."` and `"./internal"` entry points exist

#### Scenario: InMemoryIndexSession only on internal entry

- **WHEN** importing from `@specd/code-graph` `"."`
- **THEN** `InMemoryIndexSession` is not available at compile time
- **AND** importing from `@specd/code-graph/internal` succeeds

#### Scenario: Built package resolves the isolated child entry

- **GIVEN** `@specd/code-graph` has been built and installed as a package
- **WHEN** `runIsolatedGraphIndex` starts its child using the module-relative URL
  compiled into the public implementation
- **THEN** the ESM child file resolves from the package `dist` tree and starts
  without source-tree paths or TypeScript loaders

#### Scenario: Child runtime has no public package subpath

- **WHEN** package exports and generated declarations are inspected
- **THEN** no public export subpath resolves the isolated child runtime
- **AND** consumers interact with it only through `runIsolatedGraphIndex`

### Requirement: Lifecycle management

#### Scenario: Method before open throws

- **GIVEN** a `CodeGraphProvider` created but not opened
- **WHEN** `findSymbols()` is called
- **THEN** `StoreNotOpenError` is thrown

#### Scenario: Method after close throws

- **GIVEN** a `CodeGraphProvider` that was opened and then closed
- **WHEN** `analyzeImpact()` is called
- **THEN** `StoreNotOpenError` is thrown

#### Scenario: Open and close are idempotent-safe

- **GIVEN** an opened `CodeGraphProvider`
- **WHEN** `close()` is called twice
- **THEN** the second call completes without error
- **AND** underlying worker threads and connections are terminated cleanly

### Requirement: Dependency on @specd/core

#### Scenario: Package depends on @specd/core

- **WHEN** the `@specd/code-graph` package is inspected
- **THEN** its `package.json` has a dependency on `@specd/core`
- **AND** the primary factory accepts `SpecdConfig` from `@specd/core`

### Requirement: Host use cases

#### Scenario: Package exports host use case factories

- **WHEN** `@specd/code-graph` is imported
- **THEN** `createGetGraphHealth`, `createIndexProjectGraph`, `createGetSpecCoverage`, and `createGetChangeSpecCoverage` are available as named exports

### Requirement: Symbol-reference provider surface

#### Scenario: Public facade delegates resolver lifecycle

- **WHEN** a host invokes batch resolution and export impact
- **THEN** the provider delegates under its availability checks
- **AND** only public reference/result types are exported from `"."`

#### Scenario: Provider returns bounded selector ambiguity

- **GIVEN** an unqualified selector has several case-exact candidates
- **WHEN** a host resolves it for impact
- **THEN** the provider returns a bounded deterministic ambiguity without traversal
- **AND** it does not widen the selector to prefix or textual matches

#### Scenario: Exact public binding lookup bypasses search pagination

- **GIVEN** more than one search page of bindings shares an exported name
- **WHEN** a host requests one binding by surface, exported name, space, and target identity
- **THEN** the provider returns that exact binding and its declarations
- **AND** no ranked or paginated symbol search is used

#### Scenario: Concrete resolver implementation stays internal

- **WHEN** a consumer imports from `@specd/code-graph`
- **THEN** the concrete `ResolveSymbolReference` implementation is not available as an import from `"."`
- **AND** resolver input/result/status/reason/provenance types and factories remain available from `"."`

#### Scenario: Empty selector input rejects with a typed error

- **GIVEN** an opened provider
- **WHEN** a host resolves an empty file selector or an empty symbol selector
- **THEN** the rejection is a typed graph error with code `INVALID_GRAPH_SELECTOR`
- **AND** the descriptive message is preserved instead of a generic `Error`

#### Scenario: Ambiguity presentation enriches candidates through one batch lookup

- **GIVEN** a symbol selector resolves to several bounded ambiguity candidates
- **WHEN** presentation loads symbol details for those candidates
- **THEN** exactly one exact batch symbol lookup serves all candidates
- **AND** candidate order, missing-symbol handling, and deterministic output are preserved

#### Scenario: Batch symbol resolution bounds file-selector normalization concurrency

- **GIVEN** an open `CodeGraphProvider` backed by a store with a bounded pending-operation ceiling (such as the default SQLite worker queue)
- **AND** a `resolveSymbolReferences` batch containing more than 128 unique project-relative `filePath` values (plus repeated `filePath` values for multiple symbols in the same file)
- **WHEN** `provider.resolveSymbolReferences(inputs)` executes
- **THEN** each unique `filePath` is normalized through `resolveFileSelector` at most once
- **AND** concurrent file-selector store lookups remain bounded well below the worker queue ceiling so the batch completes without throwing `StoreOverloadError`
- **AND** the returned resolutions preserve the exact order and disambiguation semantics of `inputs`

### Requirement: Resolution-aware impact provider surface

#### Scenario: Logical resolution reaches traversal intact

- **GIVEN** resolution returns one logical target with several declarations and ordered evidence
- **WHEN** provider symbol impact is requested
- **THEN** the complete discriminated resolution is passed to traversal
- **AND** no arbitrary primary declaration replaces it

#### Scenario: Exact and public-binding semantics remain distinct

- **GIVEN** an exact declaration or public binding is resolved
- **WHEN** provider impact is requested
- **THEN** exact physical or binding-route semantics are preserved
- **AND** canonical-target impact remains separately identifiable

#### Scenario: Provider delegates semantic aggregation

- **GIVEN** traversal returns logical aggregation, physical evidence, coverage, counts, and risk
- **WHEN** the provider constructs its result
- **THEN** it exposes those semantics without reimplementing language identity rules
- **AND** every compatibility field is explicitly derived

### Requirement: Adapter-backed reference normalization

#### Scenario: Indexing and resolution share one registry

- **WHEN** a provider is created
- **THEN** symbol resolution uses the same adapter registry instance as indexing
- **AND** no second registry is built

#### Scenario: Unanchored qualified spelling does not guess a language

- **GIVEN** `EditChange.execute` is stored and the request has no explicit language, anchored file, or public surface
- **WHEN** the provider resolves it
- **THEN** the result is that member
- **AND** no adapter is selected

#### Scenario: Other text without context stays unresolved

- **GIVEN** reference text is not a `Tipo.miembro` or `Tipo::miembro` spelling
- **AND** it has no explicit language, anchored file, or public surface
- **WHEN** the provider normalizes it
- **THEN** the result is unresolved

#### Scenario: Anchored file filters a qualified spelling

- **GIVEN** the anchored file is indexed as TypeScript and declares `EditChange.execute`
- **WHEN** the provider resolves `EditChange.execute`
- **THEN** the member in that file is returned
- **AND** the provider does not read `package.json`

#### Scenario: Custom adapter is visible to resolution

- **GIVEN** a custom adapter is registered on the indexing registry
- **WHEN** resolution needs that adapter's language
- **THEN** the same registry returns it
- **AND** no hardcoded built-in language list is consulted instead

### Requirement: Code Graph-orchestrated search surface

#### Scenario: One provider call owns the unified search

- **GIVEN** symbols, files, specs, and documents are requested together
- **WHEN** a host invokes unified search
- **THEN** one Code Graph application use case expands the query, executes candidate lanes, suppresses duplicates, ranks, groups, and applies limits
- **AND** the provider returns one deterministic category-grouped result

#### Scenario: Provider normalizes exact file filters

- **GIVEN** canonical, config-relative, and absolute selectors identify one source file or one document
- **WHEN** unified search receives each selector
- **THEN** it returns the same file or document with all retained occurrences
- **AND** wildcard search keeps its pattern and per-file cap

#### Scenario: Unified search applies filePattern to documents

- **GIVEN** matching documents in more than one path
- **WHEN** unified search receives a `filePattern`
- **THEN** document results include only documents whose canonical path or `projectRelativePath` matches that selector

#### Scenario: Unified search applies a project-relative wildcard filePattern

- **GIVEN** matching symbols and source files whose `projectRelativePath` values fall inside and outside a wildcard `filePattern`
- **WHEN** unified search receives that project-relative wildcard
- **THEN** symbol and source-file results include only resources whose canonical path or `projectRelativePath` matches the pattern

#### Scenario: Delivery adapter cannot recreate cross-category behavior

- **WHEN** the CLI invokes graph search
- **THEN** it delegates one unified request
- **AND** lower-level compatibility methods are not used to merge, rerank, deduplicate, or limit the response

#### Scenario: Public surface exposes contracts but not backend candidates

- **WHEN** a host imports unified search types from the curated package entrypoint
- **THEN** request, result, and source-match value objects are available
- **AND** backend candidate helpers remain internal

#### Scenario: filePattern metacharacters are literal

- **GIVEN** resources whose paths contain regular-expression metacharacters
- **WHEN** unified search receives an exact or wildcard `filePattern` containing them
- **THEN** only `*` acts as a wildcard and the search does not raise a pattern error

#### Scenario: Case-insensitive matches keep original offsets

- **GIVEN** content where `İ` characters precede a `Needle` occurrence on the same line
- **WHEN** source-content search runs for `needle`
- **THEN** the range and matched text address `Needle` in the original content

#### Scenario: Public surface exports the path-matching rule

- **GIVEN** a host that imports only from `@specd/code-graph`
- **WHEN** it imports `matchesFilePattern`
- **THEN** the function is available and applies the same selector rule as unified search
- **AND** `compileFilePattern` is not exported from the public surface

#### Scenario: Preview preferences are independent

- **GIVEN** a query with symbol, source-file, spec, and document matches
- **WHEN** the unified search runs with each combination of snippet and preview range preferences
- **THEN** symbol hits carry `snippet` only when a snippet was requested and `startLine`/`endLine` only when a preview range was requested
- **AND** file match ranges, spec and document line ranges, and symbol selection ranges are unchanged

#### Scenario: Preview range defaults to off

- **WHEN** the unified search runs with a snippet preference and no preview range preference
- **THEN** symbol hits carry `snippet` without `startLine` or `endLine`

#### Scenario: Symbol classification reads only the needed file summaries

- **GIVEN** symbol matches in source and test files, and unrelated files in the graph
- **WHEN** the unified search runs on symbols with a wildcard `filePattern`
- **THEN** test results are omitted and counted as before
- **AND** no full file node is loaded and no unfiltered file summary read occurs
- **AND** only summaries for files of the matched symbols and target surfaces are requested
