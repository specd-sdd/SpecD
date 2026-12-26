# Composition

## Purpose

Consumers of `@specd/code-graph` should not need to know how the store, indexer, adapters, and traversal functions are wired together. The composition layer provides a single facade and factory function that assembles all internal components, manages lifecycle, and defines the package's public API surface.

## Requirements

### Requirement: CodeGraphProvider facade

`CodeGraphProvider` SHALL be the top-level API object that wraps all code graph
functionality behind one lifecycle-managed facade.

Public responsibilities include:

- Indexing: `index(options: IndexOptions): Promise<IndexResult>` — when
  `options.force` is true, it SHALL clear logical graph contents and ensure the
  indexer reprocesses every selected input. Force MUST NOT invoke physical storage
  recreation.
- Recovery: `recreate(): Promise<void>` — physically recreates unrecoverable graph
  storage only while the provider is closed. It MUST reject a call while open with a
  typed closed-provider precondition error and leave the provider closed after a
  successful recreation.
- Querying: `getSymbol`, `findSymbols`, `getFile`, `getDocument`, config-relative
  file/document lookups, spec/coverage lookups, and statistics delegate to the
  store; exact batch and full-text-search operations retain their existing contracts.
- Traversal, impact, and selector normalization retain their existing facade
  contracts. `clear(): Promise<void>` removes logical graph contents from an opened
  reusable store; it does not replace the physical database or storage generation.
- Lifecycle: `open(): Promise<void>`, `close(): Promise<void>` — manages backend
  resources. `open()` remains parameterless and surfaces a typed recoverable
  storage-open error for corruption or incompatible schema; it MUST NOT recreate
  storage implicitly.

`getSpec(specId)` returns undefined for absent data. Each composite provider
operation performs exactly one availability/staleness validation before bounded
fan-out. Composite availability, delegation, and result semantics remain unchanged. Public
callers MUST NOT use recreation as ordinary indexing maintenance: the SDK forced
reindex orchestration is the supported recovery path. Worker protocol operations and
lock-helper methods remain internal.

### Requirement: Pass 1 chunk analyzer wiring

`CodeGraphProvider` SHALL instantiate a built-in `ChildProcessPass1ChunkAnalyzer` and inject it into `IndexCodeGraph` by default so Pass 1 code parsing runs in recyclable `--expose-gc` child processes for qualifying chunks.

- The concrete `ChildProcessPass1ChunkAnalyzer` adapter, its worker protocol, and the `pass1-worker-child` entry point MUST live under `infrastructure/pass1-worker/` and MUST NOT be exported from the public package barrel (`src/public.ts`).
- All existing `CodeGraphProvider` public method signatures, lifecycle invariants, and persisted graph semantics SHALL remain unchanged.

### Requirement: Filtered-impact provider surface

`CodeGraphProvider` SHALL accept the shared typed impact filter on its symbol, file, multi-file, spec, and public-binding impact operations. Each operation SHALL delegate the complete request through the existing lifecycle and single availability-validation boundary and SHALL return an already-filtered deterministic impact result.

The public `ImpactResult` contract SHALL expose `affectedSpecs` for every impact target family. Provider symbol and public-binding operations requesting the `specs` result type SHALL return coverage-derived specs rather than an empty target-specific projection.

Provider composition SHALL pass filter predicates to traversal and the active `GraphStore`; it MUST NOT recreate filtering by projecting an unrestricted result after traversal. The SQLite composition path SHALL preserve the request through its store and worker boundary so physical queries receive the normalized predicates.

The curated package surface SHALL export the host-facing impact filter, result-type, and request types needed by delivery adapters. Concrete query plans, SQLite predicate builders, worker request DTOs, and backend candidate types SHALL remain internal.

### Requirement: Factory function

Two factory signatures are provided:

Primary (workspace-aware):

`createCodeGraphProvider(config: SpecdConfig, options?: CodeGraphCompositionOptions): CodeGraphProvider`

1. Derives the graph storage root from `config.configPath`
2. Resolves the active graph-store backend id using `options.graphStoreId` when provided, otherwise `sqlite`
3. Builds a graph-store registry containing the built-in SQLite factory plus any additive `options.graphStoreFactories`
4. Validates registrations and rejects an external collision with the built-in backend id instead of silently overriding its factory
5. Creates the selected concrete `GraphStore` from that registry using the derived storage root
6. Creates `AdapterRegistry` and registers the built-in language adapters (TypeScript, Python, Go, PHP)
7. Registers any additive language adapters from `options.adapters`
8. Creates `IndexCodeGraph` with the selected store and language-adapter registry
9. Returns a `CodeGraphProvider` wired to all components

Legacy (standalone):

`createCodeGraphProvider(options: CodeGraphOptions): CodeGraphProvider` accepts:

- `storagePath` (string, required) — filesystem root allocated to the selected concrete graph-store backend
- `graphStoreId` (string, optional) — selected backend id; when omitted, uses `sqlite`
- `graphStoreFactories` (optional additive registrations) — external graph-store factories merged with the built-in SQLite registration before backend selection
- `adapters` (`LanguageAdapter[]`, optional) — additional language adapters to register beyond the built-in language adapters

The provider is stateless regarding project configuration; it uses `SpecdConfig` only to derive composition inputs such as storage path and project root.

`CodeGraphCompositionOptions` SHALL support the same additive graph-store selection model and language-adapter extension model as `CodeGraphOptions`.

The factory detects which overload is being used by checking for the project-root-bearing `SpecdConfig` shape.

The built-in graph-store registry SHALL contain exactly the `sqlite` backend. The built-in default graph-store id SHALL be `sqlite`. Selecting any other id MUST succeed only when the caller supplied a factory for that id; otherwise composition MUST throw the graph-store registry's unknown-backend error.

`graphStoreFactories` SHALL remain a supported additive registration seam for future graph-store plugins. External factories MUST obey the same lifecycle and storage-root contract as the built-in factory. A registration whose id collides with the built-in `sqlite` id MUST fail deterministically and MUST NOT replace the built-in factory. The `Readonly<Record<string, GraphStoreFactory>>` input structurally provides at most one external factory per id.

`createSqliteGraphStoreFactory()` SHALL accept `SqliteGraphStoreFactoryOptions`, including an optional serializable `SqliteRuntimeDescriptor`. Factory creation MUST remain synchronous. Native SQLite module loading, worker startup, schema preparation, and runtime-specific binding resolution MUST happen during `open()`, not during `createCodeGraphProvider(...)`. Absolute `modulePath` values MUST be converted to `file:` URLs before dynamic import so Windows drive-letter paths load correctly.

`CodeGraphProvider` SHALL be a type-only public interface describing the provider lifecycle and query surface. The concrete implementation class, its constructor, `GraphStore`, worker protocol, and `IndexCodeGraph` inputs MUST remain internal to the package. Callers MUST obtain the interface only from `createCodeGraphProvider(...)` and MUST NOT construct a provider directly.

### Requirement: Package exports

The `@specd/code-graph` `"."` public barrel SHALL export only the runtime values
below plus the type-only contracts of the same areas:

- composition and wiring: `createCodeGraphProvider`,
  `createSqliteGraphStoreFactory`, and type-only `CodeGraphProvider`,
  `CodeGraphCompositionOptions` (including the optional `onWarning` receiver),
  `CodeGraphOptions`, `GraphStoreFactory`, `GraphStoreFactoryOptions`,
  `SqliteGraphStoreFactoryOptions`, `SqliteRuntimeDescriptor`, and
  `SQLiteGraphStoreOptions`;
- isolated graph indexing: `runIsolatedGraphIndex` plus its host-facing input,
  progress, result, and typed worker failure contracts;
- host use cases: `GetGraphHealth`, `createGetGraphHealth`,
  `IndexProjectGraph`, `createIndexProjectGraph`, `GetSpecCoverage`,
  `createGetSpecCoverage`, `GetChangeSpecCoverage`,
  `createGetChangeSpecCoverage`, and their input and result types;
- VCS and config: `buildProjectGraphConfig`, `createBootstrapGraphConfig`, and
  `GraphConfigOverrides`;
- public indexer and discovery: `DEFAULT_EXCLUDE_PATHS`, `FILE_CATEGORIES`,
  `classifyFileCategory`, and the types `IndexOptions`,
  `IndexProgressCallback`, `ProjectGraphConfig`, `WorkspaceIndexTarget`,
  `DiscoveredSpec`, `IndexResult` (including `logicalDiagnostics`),
  `IndexError`, `WorkspaceIndexBreakdown`, `DiscoverFilesOptions`,
  `FileCategory`, and the index phase, coverage, and diagnostic summaries;
- traversal and impact: `analyzeFilesImpact`, `analyzeImpact`,
  `analyzeResolvedSymbolImpact`, `analyzePublicBindingImpact`,
  `collectImpactSpecIds`, `collectLogicalCoveringSpecs`,
  `IMPACT_RESULT_TYPES`, and the types `TraversalOptions`, `TraversalResult`,
  `ImpactResult`, `FileImpactResult`, `ChangeDetectionResult`, `RiskLevel`,
  `ImpactResultFilter`, `ImpactResultType`, `CoveringSpecImpact`,
  `CoveringSpecEvidence`, `PhysicalDependencyEvidence`,
  `LogicalAffectedTarget`, `PhysicalOnlyAffectedTarget`,
  `SemanticAffectedTarget`, `SemanticImpactCounts`,
  `ResolvedSymbolImpactResult`, `ResolvedPublicBindingImpactInput`, and
  `PublicBindingImpactResult`;
- semantic identity and reference facts: `createLogicalSymbol`,
  `createPublicBinding`, `createLocalBinding`, `parseLogicalSymbol`,
  `SymbolSpace`, `MemberKind`, `MemberDispatch`, `MemberAccessor`,
  `DeclarationOccurrenceForm`, and the types `LogicalSymbol`,
  `MemberSemantics`, `DeclarationOccurrence`, `PublicBinding`,
  `LocalBinding`, `HierarchyFact`, `ResolutionStep`, `ReferenceFacts`,
  `AdapterCapabilities`, and `AdapterDeclarationPolicy`;
- symbol resolution and selectors: `normalizeFileSelectorPath` and the types
  `ResolveSymbolReferenceInput`, `SourcePosition`, `SymbolResolutionResult`,
  `ResolutionStatus`, `ResolutionHealth`, `ResolutionCandidate`,
  `ResolvedSymbolTarget`, `LogicalResolutionTarget`,
  `DeclarationResolutionTarget`, `PublicBindingResolutionTarget`,
  `ExactPublicBindingSelector`, `ExactPublicBindingResult`,
  `ResolvedFileSelector`, `ResolvedSymbolSelector`, and
  `ResolvedSymbolSelectorResult`;
- freshness and coverage: `FreshnessMode`, `FreshnessState`,
  `IndexCoverageStatus`, `IndexedInputKind`, `IndexedResourceKind`, and the
  types for indexed input observations, resource keys, freshness results,
  freshness latches, and coverage health summaries;
- hotspots: `DEFAULT_HOTSPOT_KINDS`, `HotspotEntry`, `HotspotOptions`, and
  `HotspotResult`;
- search: `expandSymbolName`, `expandSearchQuery`, `expandSearchToken`,
  `matchesFilePattern` (the shared `filePattern` path-matching rule), and the
  types `SearchOptions`, `SearchCategory`, `SearchCodeGraphInput`,
  `SearchCodeGraphResult`, `SymbolSearchHit`, the reference-aware symbol results, and the
  source-content, spec, and document search results;
- staleness and fingerprint: `isGraphStale`, `computeGraphFingerprint`,
  `computeRootFingerprint`, `computeWorkspaceFingerprint`,
  `parseFingerprintMap`, `serializeFingerprintMap`,
  `detectFingerprintMismatch`, and `GraphFingerprintInput`;
- language adapter: `LanguageAdapter`;
- model vocabulary: `SymbolKind`, `RelationType`, `ImportDeclarationKind`,
  `BindingScopeKind`, `BindingSourceKind`, `CallForm`, and the types
  `FileNode`, `DocumentNode`, `SymbolNode`, `SpecNode`, `Relation`,
  `SymbolQuery`, `GraphStatistics`, `ImportDeclaration`, `SourceLocation`,
  `BindingScope`, `BindingFact`, `CallFact`, and `ResolvedDependency`;
- `SpecdCodeGraphError` and public subclasses including `StoreNotOpenError`,
  `InvalidSymbolKindError`, `InvalidRelationTypeError`,
  `DuplicateSymbolIdError`, `SpecNotFoundError`, `GraphProviderStaleError`,
  `StoreOverloadError`, `StoreWorkerError`, `BulkSessionStateError`,
  `InvalidGraphStoreConfigurationError`, `InvalidGraphSelectorError`,
  `GraphSchemaIncompatibleError`, `GraphStorageRecoveryRequiredError`,
  `GraphStoreRecreateRequiresClosedError`, `GraphDerivationMismatchError`,
  `GraphBusyError`, and the isolated-worker failure subclasses;
- `CODE_GRAPH_VERSION`.

The runtime value list above is exact: the barrel test compares the barrel's
runtime exports with it. Type-only contracts are limited to the areas listed.

Raw index-lock acquisition, release, path, and unlocked-assertion helpers MUST
NOT be available from `"."`. Raw IPC envelopes, child bootstrap commands,
process-launcher adapters, the executable child implementation, concrete store
classes, and test-only worker protocol helpers MUST also remain internal.
Host-facing isolated-worker input/progress/result/error contracts are not raw IPC
DTOs and SHALL remain public.

`InMemoryIndexSession`, the concrete SQLite adapter, and other composition
internals SHALL remain available only from `"./internal"` where currently
supported. Removed Ladybug symbols MUST NOT be reintroduced.

### Requirement: Public and internal entry points

`@specd/code-graph` MUST publish:

- `src/public.ts` (or equivalent) as `"."` — the curated public surface aligned
  with **Package exports**;
- `src/index.ts` as `"./internal"` — the full development barrel including
  indexer internals, store adapter symbols, raw lock helpers, process-launcher
  adapters, and `InMemoryIndexSession`;
- a built ESM isolated-worker child entrypoint under `dist/`, resolved internally
  by `runIsolatedGraphIndex` relative to its installed module location.

`package.json` exports MUST map the public and internal import entrypoints. The
executable child file MUST be included in published package contents but MUST NOT
be exposed as a host-selectable package export. The `"."` barrel MUST NOT use
unrestricted star exports that leak internal symbols.

### Requirement: Lifecycle management

Callers MUST call `open()` before using any query, traversal, or indexing method, unless a higher-level helper such as `withOpenGraphProvider` manages that lifecycle on their behalf.

The provider does not auto-open or auto-close. Lifecycle remains explicit.

`open()` is the required async boundary for backend readiness. Built-in or external backends MAY defer runtime-specific binding resolution, native module loading, worker startup, schema preparation, or storage-generation checks until `open()`.

`close()` MUST be idempotent. Calling it more than once, or combining it with future async-dispose support, MUST NOT fail merely because the provider was already closed. Closing MUST deterministically settle or reject outstanding requests before the underlying worker and database connection finish shutdown.

Long-lived hosts such as HTTP APIs, MCP servers, and Electron processes MUST be able to create a provider synchronously, `await open()` it under host control, reuse it while healthy without synchronous SQLite work blocking the host event loop, and explicitly close it during shutdown or replacement.

### Requirement: Dependency on @specd/core

`@specd/code-graph` depends on `@specd/core` as a runtime dependency. It uses types (`SpecdConfig`, `SpecdWorkspaceConfig`) and may use domain services (e.g. `parseMetadata`, `SpecRepository`) for spec resolution. The primary factory function accepts `SpecdConfig` to derive `storagePath` only — the provider is stateless and does not cache the config. Workspace targets and spec sources are built by the caller and passed via `IndexOptions` at each `index()` call.

### Requirement: Host use cases

`@specd/code-graph` SHALL expose application use cases for host orchestration above `CodeGraphProvider`:

- `GetGraphHealth` / `createGetGraphHealth` — statistics plus staleness and fingerprint diagnostics
- `IndexProjectGraph` / `createIndexProjectGraph` — project index execution with optional force recreate
- `GetSpecCoverage` / `createGetSpecCoverage` — single-spec implementation coverage
- `GetChangeSpecCoverage` / `createGetChangeSpecCoverage` — change-scoped coverage aggregation

Host use cases receive an already-open `CodeGraphProvider`. They MUST NOT replace direct provider methods for search, hotspots, impact, or traversal — those remain facade delegates.

### Requirement: Symbol-reference provider surface

`CodeGraphProvider` SHALL expose single and batch symbol-reference resolution plus canonical-symbol and public-binding impact operations. These operations SHALL delegate to the shared resolver/traversal services under the provider's existing lifecycle and availability checks.

When normalizing raw `filePath` selectors for batch symbol-reference resolution (`resolveSymbolReferences`), the provider SHALL deduplicate unique file selectors and bound concurrent file-selector store lookups so that large batches (including batches spanning more unique files than the store worker's pending-operation ceiling) MUST NOT exhaust the store operation queue or fail with `StoreOverloadError`, while preserving input ordering and selector disambiguation semantics.

The provider SHALL expose an exact public-binding lookup keyed by public surface, exported name, symbol space, and canonical target identity. The lookup SHALL return the selected binding and its declarations without passing through ranked or paginated search, so common export names cannot hide an already-resolved binding behind a result limit.

Selector resolution SHALL distinguish unique, ambiguous, and missing outcomes. Unqualified impact selectors SHALL use case-exact names first, fall back only to case-insensitive exact names, never widen to prefixes/text, and bound ambiguity candidates before returning them to a host.

Selector validation failures that are reachable from host input (for example an empty selector) SHALL reject with a typed graph error carrying a stable machine-readable code (`INVALID_GRAPH_SELECTOR`) rather than a generic `Error`, preserving the descriptive message. When ambiguous-symbol presentation must enrich candidates with symbol details, it SHALL issue exactly one exact batch lookup rather than one call per candidate.

The curated package surface SHALL export resolver input/result/status/reason/provenance types and factories, logical-symbol/public-binding/member/coverage vocabulary, and the enriched health/index result types. Concrete resolver implementations and backend storage details SHALL remain internal.

### Requirement: Resolution-aware impact provider surface

`CodeGraphProvider` SHALL expose an impact operation that accepts or internally preserves the discriminated resolution produced for the requested selector. For a logical-target resolution, the provider MUST pass the canonical target, complete declaration set, and ordered evidence to traversal. It MUST NOT load one primary declaration and call physical impact with only that `SymbolNode.id`.

For an exact-declaration resolution, the provider SHALL preserve exact physical impact semantics. For a public-binding resolution, it SHALL preserve the selected binding and separate exact-route impact from canonical-target impact.

Provider result types SHALL expose the semantic target and physical evidence required by SDK and delivery hosts. Deprecated compatibility fields MAY remain during a documented migration only as display projections derived explicitly from the typed result after traversal. They MUST NOT select what is traversed and MUST NOT obscure whether an identifier is logical or physical.

The provider SHALL delegate aggregation, coverage projection, counts, and risk to domain traversal. Composition MUST NOT reimplement semantic identity or language-specific rules.

### Requirement: Adapter-backed reference normalization

`createCodeGraphProvider` SHALL pass the same `AdapterRegistry` used for indexing into provider symbol resolution. The provider MUST NOT build a second registry and MUST NOT hardcode language names to choose an adapter.

An unanchored `Tipo.miembro` or `Tipo::miembro` request SHALL resolve by stored `qualified_name` equality and MUST NOT require an adapter. Other text normalization SHALL select an adapter only from an explicit language, an anchored indexed file, or indexed public-surface metadata. When none of those is present, that other text MUST return unresolved. The provider MUST NOT parse package manifests or member syntax itself.

### Requirement: Code Graph-orchestrated search surface

`CodeGraphProvider` SHALL expose one multi-category search operation accepting the query, requested `symbols | files | specs | documents` categories, shared filters, per-category limit, snippet preference, and symbol preview range preference. Shared filters SHALL include `filePattern` for symbols, source files, and documents. It SHALL normalize an exact file filter from canonical workspace-relative, config/project-relative, or absolute form to one graph file or one document when that selector uniquely identifies the resource; wildcard filters SHALL remain patterns. A wildcard `filePattern` SHALL match a symbol, source file, or document when the pattern matches that resource canonical graph path or `projectRelativePath`. `*` is the only wildcard; every other character in a `filePattern` SHALL match literally. The curated package surface SHALL export this path-matching rule as `matchesFilePattern` so that hosts apply the same semantics.

The snippet preference and the preview range preference SHALL be independent; the preview range preference defaults to `false`. The unified operation SHALL forward both to symbol search, so a symbol hit carries `snippet` only when a snippet was requested and `startLine`/`endLine` only when a preview range was requested. These preferences MUST NOT remove the match ranges of source-file, spec, or document results, or symbol declaration and selection ranges.

To classify symbol results by file category and to match logical-target surfaces against `filePattern`, the unified search SHALL read content-free summaries of only the files involved. It MUST NOT load file content, or every file summary, for those two purposes.

Source-content matching SHALL be case-insensitive, and every returned range and matched text SHALL address the original persisted content, including content with characters whose lowercase form has a different UTF-16 length (for example `İ`).

A Code Graph application use case SHALL build the shared query plan, execute semantic-symbol and backend content lanes, locate precise file occurrences, suppress only occurrences represented by returned symbol selection ranges, group and rank results, cap general/wildcard occurrences per file, and apply category limits after logical grouping and suppression. Exact single-file searches SHALL return every retained occurrence. The provider SHALL return the unified deterministic projection under its existing lifecycle and availability checks.

Delivery adapters MUST NOT reproduce query expansion, invoke category searches independently to merge them, deduplicate symbol/file matches, or apply final limits. Existing lower-level provider search methods MAY remain for compatibility, but the unified operation is authoritative for cross-category behavior.

The curated package surface SHALL export the unified search input/result and source-match value objects needed by hosts. It SHALL also export the `SymbolSearchHit` type, the result of the provider symbol search. Apart from `matchesFilePattern` and `SymbolSearchHit`, backend candidate types and implementation helpers SHALL remain internal.

## Constraints

- `createCodeGraphProvider` is the only construction path — `CodeGraphProvider` is exported type-only and no provider constructor is exported
- Internal components and store adapter implementations are exported only from `"./internal"`
- The `LanguageAdapter` interface is exported from `"."` so consumers can write custom adapters
- Graph-store backend selection is registry-driven and internal to composition; it is not a `specd.yaml` setting
- The provider builds exactly one active `GraphStore` per construction path, selected by backend id from the merged graph-store registry
- `CodeGraphProvider` holds no domain logic — it delegates and enforces provider-owned lifecycle and availability policy
- Lifecycle is explicit — no auto-open, no auto-close
- Provider-owned indexing locks and destructive recreation helpers are internal implementation details, not part of the public facade
- Depends on `@specd/core` for `SpecdConfig` type

## Examples

```typescript
import { createCodeGraphProvider, SymbolKind } from '@specd/code-graph'

// Primary usage — with SpecdConfig
const provider = createCodeGraphProvider(config)
await provider.open()

// Index all workspaces
const result = await provider.index({
  workspaces: [
    { name: 'core', codeRoot: '/project/packages/core', specs: async () => [...] },
    { name: 'cli', codeRoot: '/project/packages/cli', specs: async () => [...] },
  ],
  projectRoot: '/project',
})
console.log(`Indexed ${result.filesIndexed} files in ${result.duration}ms`)

// Legacy usage — with CodeGraphOptions
const legacyProvider = createCodeGraphProvider({ storagePath: '/my/project' })

// Query symbols (workspace-qualified paths)
const symbols = await provider.findSymbols({ kind: SymbolKind.Function, name: 'create*' })
// symbols[0].filePath === 'core:src/domain/entities/change.ts'

await provider.close()
```

## Spec Dependencies

- [`code-graph:symbol-model`](../symbol-model/spec.md) — graph and reference vocabulary
- [`code-graph:graph-store`](../graph-store/spec.md) — persistence contract
- [`code-graph:indexer`](../indexer/spec.md) — indexing pipeline
- [`code-graph:traversal`](../traversal/spec.md) — query-side traversal
- [`default:_global/architecture`](../../_global/architecture/spec.md) — hexagonal layering
- [`code-graph:get-graph-health`](../get-graph-health/spec.md) — health orchestration
- [`code-graph:index-project-graph`](../index-project-graph/spec.md) — index orchestration
- [`code-graph:get-spec-coverage`](../get-spec-coverage/spec.md) — spec coverage
- [`code-graph:get-change-spec-coverage`](../get-change-spec-coverage/spec.md) — change coverage
- [`code-graph:resolve-symbol-reference`](../resolve-symbol-reference/spec.md) — conservative reference resolution
- [`code-graph:isolated-index-worker`](../isolated-index-worker/spec.md) — lock-aware child-process execution for graph indexing

## ADRs

- [ADR-0025: Non-Blocking Worker-Thread SQLite Graph Store](../../../docs/adr/0025-nonblocking-worker-sqlite-graph-store.md) — provider composition starts and owns the worker-backed SQLite lifecycle
