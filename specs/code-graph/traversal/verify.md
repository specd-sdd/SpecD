# Verification: Traversal

## Requirements

### Requirement: Upstream traversal

#### Scenario: Direct callers returned at depth 1

- **GIVEN** symbol C is called by symbols A and B
- **WHEN** `getUpstream(store, C.id)` is called
- **THEN** `levels.get(1)` contains A and B

#### Scenario: Transitive callers at correct depth

- **GIVEN** D calls C, C calls B, B calls A
- **WHEN** `getUpstream(store, A.id, { maxDepth: 3 })` is called
- **THEN** B is at depth 1, C is at depth 2, D is at depth 3

#### Scenario: Cycle broken at shallowest depth

- **GIVEN** A calls B, B calls C, C calls A (cycle)
- **WHEN** `getUpstream(store, A.id)` is called
- **THEN** A is not revisited and the traversal terminates

#### Scenario: maxDepth limits traversal

- **GIVEN** a call chain of depth 5
- **WHEN** `getUpstream(store, target.id, { maxDepth: 2 })` is called
- **THEN** only depths 1 and 2 are returned and `truncated` is true

### Requirement: Downstream traversal

#### Scenario: Direct callees at depth 1

- **GIVEN** symbol A calls B and C
- **WHEN** `getDownstream(store, A.id)` is called
- **THEN** `levels.get(1)` contains B and C

#### Scenario: Downstream with includeFiles

- **GIVEN** file X imports file Y and symbol A in X calls symbol B in Y
- **WHEN** `getDownstream(store, A.id, { includeFiles: true })` is called
- **THEN** both the `CALLS` relation to B and the `IMPORTS` relation to Y are reflected in the result

### Requirement: Bounded batched traversal execution

#### Scenario: Wide upstream and downstream frontiers use logical batches

- **GIVEN** one breadth-first frontier contains many distinct symbols and all supported traversal relation types
- **WHEN** upstream and downstream traversal advance one level
- **THEN** each direction uses a batch relation lookup and a batch symbol lookup for the frontier
- **AND** no store request is issued per frontier symbol or relation type

#### Scenario: Wide multi-file impact respects store backpressure

- **GIVEN** many input files and symbols form wide overlapping frontiers
- **AND** the SQLite store is configured with `maxPendingOperations: 32`
- **WHEN** multi-file impact is analyzed to the configured depth
- **THEN** the operation completes without `StoreOverloadError`
- **AND** active store operations remain within one fixed concurrency budget independent of input width
- **AND** repeated reads across files share one memoized read view

#### Scenario: Batching preserves traversal semantics

- **GIVEN** an equivalent graph containing cycles, hierarchy relations, static type dependencies, and covering specs
- **WHEN** it is traversed with bounded batch scheduling
- **THEN** direction, shallowest depth, truncation, affected symbols and files, and covering-spec evidence remain unchanged
- **AND** deterministic ordering, dependent counts, and risk calculation remain unchanged

### Requirement: Bounded hotspot hierarchy retrieval

#### Scenario: Hierarchy signals arrive in one logical batch

- **GIVEN** a hotspot candidate set with many distinct symbols
- **WHEN** extender, implementor, and overrider signals are retrieved
- **THEN** all candidate symbol ids and the `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` relation types are requested together in one logical batch relation lookup
- **AND** per-candidate hierarchy queries are not issued

#### Scenario: Wide-graph hotspot ranking completes

- **GIVEN** a wide graph containing many symbols
- **AND** the SQLite store is configured with `maxPendingOperations: 16`
- **WHEN** hotspot ranking is computed
- **THEN** the computation completes without `StoreOverloadError`
- **AND** score composition, scoped filters, ranking order, and risk classification remain unchanged

### Requirement: Impact analysis

#### Scenario: LOW risk — no dependents

- **GIVEN** a symbol with 0 callers
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `LOW` and `directDependents` is 0

#### Scenario: MEDIUM risk — few direct dependents

- **GIVEN** a symbol with 4 direct callers and 0 indirect
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `MEDIUM`

#### Scenario: HIGH risk — many direct dependents

- **GIVEN** a symbol with 8 direct callers
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `HIGH`

#### Scenario: CRITICAL risk — widely used symbol

- **GIVEN** a symbol with 25 total dependents across all depths
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `CRITICAL`

#### Scenario: Risk thresholds map dependent counts to levels

- **GIVEN** a symbol with 0 total dependents
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `LOW`
- **GIVEN** a symbol with 4 direct callers and 0 indirect callers
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `MEDIUM`
- **GIVEN** a symbol with 8 direct callers
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `HIGH`
- **GIVEN** a symbol with 25 total dependents across all depths
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called
- **THEN** `riskLevel` is `CRITICAL`

#### Scenario: affectedFiles deduplication

- **GIVEN** symbols A and B are both in `src/utils.ts` and both are callers of target
- **WHEN** `analyzeImpact` is called
- **THEN** `affectedFiles` contains `src/utils.ts` only once

#### Scenario: affectedSymbols include depth

- **GIVEN** a call chain: D calls C, C calls B, B calls target
- **WHEN** `analyzeImpact(store, target.id, 'upstream')` is called
- **THEN** `affectedSymbols` contains B with `depth: 1`, C with `depth: 2`, D with `depth: 3`

#### Scenario: custom maxDepth limits traversal

- **GIVEN** a call chain of depth 5
- **WHEN** `analyzeImpact(store, target.id, 'upstream', 5)` is called
- **THEN** symbols up to depth 5 are included in `affectedSymbols`
- **AND** `transitiveDependents` counts depths 3 through 5

#### Scenario: default maxDepth is 3

- **GIVEN** a call chain of depth 5
- **WHEN** `analyzeImpact(store, target.id, 'upstream')` is called without maxDepth
- **THEN** only symbols up to depth 3 are included

#### Scenario: maxDepth 1 returns only direct dependents

- **GIVEN** a symbol with direct and indirect callers
- **WHEN** `analyzeImpact(store, target.id, 'upstream', 1)` is called
- **THEN** only depth-1 symbols are returned
- **AND** `indirectDependents` and `transitiveDependents` are 0

#### Scenario: Base type change affects inheritors and implementors

- **GIVEN** a type symbol with persisted `EXTENDS` and `IMPLEMENTS` dependents
- **WHEN** `analyzeImpact(store, target.id, 'upstream')` is called
- **THEN** those hierarchy-dependent symbols are included in `affectedSymbols`
- **AND** their files contribute to `affectedFiles`

#### Scenario: Base method change affects overriding methods

- **GIVEN** a method symbol with persisted `OVERRIDES` dependents
- **WHEN** `analyzeImpact(store, target.id, 'upstream')` is called
- **THEN** overriding methods are included in `affectedSymbols`

#### Scenario: Test callers do not inflate risk level or dependents

- **GIVEN** a production symbol called by 1 production module and 20 test files
- **WHEN** `analyzeImpact(store, symbol.id, 'upstream')` is called with default categories
- **THEN** `directDependents` is 1
- **AND** `riskLevel` is `LOW`
- **AND** `omittedCounts.tests` is 20

#### Scenario: Anchored test target traverses dependencies

- **GIVEN** a test file target `test/my.spec.ts`
- **WHEN** `analyzeFileImpact(store, 'test/my.spec.ts', 'downstream')` is called
- **THEN** downstream dependencies of `test/my.spec.ts` are returned in `affectedFiles`

### Requirement: Filtered impact results

#### Scenario: Omitted filter preserves legacy impact

- **GIVEN** the same graph and impact target
- **WHEN** impact analysis runs once without a filter and once with an omitted optional filter
- **THEN** both results have identical traversal evidence, aggregates, risk, and deterministic ordering

#### Scenario: Kind and workspace eligibility shape aggregates

- **GIVEN** reachable symbols of several kinds across included and excluded workspaces
- **WHEN** impact analysis receives symbol-kind, workspace-inclusion, and workspace-exclusion predicates
- **THEN** returned symbols contain only admitted kinds and workspaces
- **AND** depth counts, risk, affected files, and covering-spec evidence are derived from the admitted traversal evidence

#### Scenario: Result types control materialized categories

- **GIVEN** admitted reachability can produce file, symbol, and spec results
- **WHEN** the filter requests only `files` and `specs`
- **THEN** Code Graph materializes those categories without returning a symbol collection for CLI-side removal
- **AND** it may use admitted symbol reachability internally to derive the requested categories

#### Scenario: Symbol specs are derived from admitted coverage

- **GIVEN** an impacted symbol or its admitted file is covered by indexed specs
- **WHEN** symbol impact requests only the `specs` result type
- **THEN** `affectedSpecs` contains the deterministic covering spec identifiers
- **AND** `affectedFiles` and `affectedSymbols` remain present as empty arrays

#### Scenario: Spec impact derives files from symbol coverage under files-only filter

- **GIVEN** a spec covers only symbols whose owning files are in the graph
- **WHEN** spec impact requests only the `files` result type
- **THEN** `affectedFiles` contains the owning files of those covered symbols
- **AND** `affectedSymbols` remains an empty array

#### Scenario: File impact derives specs from call-affected symbols under specs-only filter

- **GIVEN** a file's root symbols have call-affected dependents that have spec coverage
- **WHEN** file impact requests only the `specs` result type
- **THEN** `affectedSpecs` and `coveringSpecs` contain the covering specs discovered through the full blast-radius traversal
- **AND** `affectedFiles` and `affectedSymbols` remain empty arrays while impact counts and risk reflect the full admitted traversal

#### Scenario: Filtering precedes result limits

- **GIVEN** excluded candidates would otherwise occupy the available result limit
- **WHEN** filtered impact analysis executes
- **THEN** the store predicates exclude those candidates before the final limit
- **AND** admitted candidates fill the deterministic result up to that limit

#### Scenario: Category filter prunes BFS traversal through test files

- **GIVEN** module A called by test file T, and test file T also imports module B
- **WHEN** `analyzeImpact(store, A.id, 'both')` is called with default categories
- **THEN** BFS expansion halts at test file T
- **AND** module B is NOT reached through test file T

### Requirement: Spec impact

#### Scenario: Upstream spec impact includes dependent specs

- **GIVEN** spec `core:archive-change` depends on `core:spec-lock`
- **WHEN** `analyzeSpecImpact(store, 'core:spec-lock', 'upstream')` is called
- **THEN** `core:archive-change` appears in the affected specs

#### Scenario: Downstream spec impact includes covered files and symbols

- **GIVEN** spec `core:change` has archived coverage for file `core:src/change.ts`
- **AND** symbol `core:Change.transition` is linked through `COVERS_SYMBOL`
- **WHEN** `analyzeSpecImpact(store, 'core:change', 'downstream')` is called
- **THEN** the affected files include `core:src/change.ts`
- **AND** the affected symbols include `core:Change.transition`

#### Scenario: Spec impact deduplicates file and symbol coverage

- **GIVEN** a spec covers symbol `core:Change.transition` inside file `core:src/change.ts`
- **WHEN** `analyzeSpecImpact(store, 'core:change', 'downstream')` is called
- **THEN** the affected files list contains `core:src/change.ts` once
- **AND** the symbol still appears in the affected symbols list

### Requirement: Static type dependency impact

#### Scenario: USES_TYPE dependent contributes to upstream impact

- **GIVEN** class `ArtifactParserRegistry` has an incoming `USES_TYPE` relation from `GenerateSpecMetadata`
- **WHEN** `analyzeImpact(store, ArtifactParserRegistry.id, 'upstream')` is called
- **THEN** `GenerateSpecMetadata` appears in `affectedSymbols`
- **AND** its file contributes to `affectedFiles`

#### Scenario: CONSTRUCTS dependency contributes to downstream impact

- **GIVEN** function `createKernel` has an outgoing `CONSTRUCTS` relation to `TemplateExpander`
- **WHEN** `analyzeImpact(store, createKernel.id, 'downstream')` is called
- **THEN** `TemplateExpander` appears in `affectedSymbols`

#### Scenario: Static type and hierarchy dependents affect depth and risk

- **GIVEN** a target symbol has one direct `USES_TYPE` dependent, one depth-2 `CALLS` dependent, and one overriding method dependent
- **WHEN** `analyzeImpact(store, target.id, 'upstream')` is called
- **THEN** all three relations contribute to depth counts
- **AND** risk calculation treats them the same as ordinary call-derived dependents

#### Scenario: File impact aggregates USES_TYPE-derived dependents

- **GIVEN** a file defines a type symbol with upstream `USES_TYPE` dependents in other files
- **WHEN** `analyzeFileImpact(store, filePath, 'upstream')` is called
- **THEN** those dependents are included in the aggregate `affectedSymbols` and `affectedFiles`

### Requirement: File impact

#### Scenario: Aggregate risk is maximum across symbols

- **GIVEN** file `src/auth.ts` contains symbols X (LOW risk) and Y (HIGH risk)
- **WHEN** `analyzeFileImpact(store, 'src/auth.ts', 'upstream')` is called
- **THEN** `riskLevel` is `HIGH` (the maximum)

#### Scenario: Affected symbols deduplicated across file symbols

- **GIVEN** symbols X and Y in the file share a common upstream dependent Z
- **WHEN** `analyzeFileImpact` is called
- **THEN** Z appears once in the aggregate result with the shallowest depth

#### Scenario: maxDepth passed through to per-symbol analysis

- **GIVEN** file `src/auth.ts` with symbols that have deep call chains
- **WHEN** `analyzeFileImpact(store, 'src/auth.ts', 'upstream', 5)` is called
- **THEN** each per-symbol `analyzeImpact` call uses `maxDepth: 5`
- **AND** the file-level IMPORTS BFS also uses depth limit 5

#### Scenario: Hierarchy-derived impact is aggregated at file level

- **GIVEN** a file defines a base type or base method with hierarchy dependents
- **WHEN** `analyzeFileImpact(store, filePath, 'upstream')` is called
- **THEN** those hierarchy-derived affected symbols are included in the aggregate result

### Requirement: Change detection

#### Scenario: Single changed file impact

- **GIVEN** `src/utils.ts` was modified and contains symbol `hash` with 3 callers
- **WHEN** `detectChanges(store, ['src/utils.ts'])` is called
- **THEN** `changedSymbols` includes `hash` and `affectedSymbols` includes its 3 callers

#### Scenario: Multiple changed files aggregated

- **GIVEN** two files were modified, each with different sets of upstream dependents
- **WHEN** `detectChanges(store, [file1, file2])` is called
- **THEN** `affectedSymbols` is the union of both files' upstream dependents

#### Scenario: Summary is human-readable

- **WHEN** `detectChanges` completes
- **THEN** `summary` contains the number of changed files, affected symbols, and risk level in readable form

### Requirement: Pure functions

#### Scenario: Traversal does not mutate store

- **GIVEN** a store with known state
- **WHEN** `getUpstream`, `getDownstream`, or `analyzeImpact` is called
- **THEN** `getStatistics()` returns the same counts before and after the call

### Requirement: TraversalOptions and TraversalResult

#### Scenario: TraversalOptions defaults

- **WHEN** `getUpstream` is called without options
- **THEN** default maxDepth is 3
- **AND** default includeFiles is true

#### Scenario: TraversalResult structure

- **WHEN** `getUpstream(store, symbol.id)` returns
- **THEN** result contains root, levels (Map), totalCount, and truncated fields

### Requirement: Resolved canonical and public-binding impact

#### Scenario: Export impact separates route and target

- **GIVEN** one symbol is consumed through two public exports and directly
- **WHEN** impact targets one export
- **THEN** exact-binding impact includes only its proven route
- **AND** canonical impact includes all three routes with deterministic hierarchy traversal

#### Scenario: Symbol impact uses exact selector precedence

- **GIVEN** one `Change` declaration and many `change` variables
- **WHEN** unqualified symbol impact targets `Change`
- **THEN** only the case-exact declaration is traversed
- **AND** if several case-exact candidates exist, bounded ambiguity is returned with no traversal
- **AND** prefix and textual discovery matches are ignored

### Requirement: Logical-target impact aggregation

#### Scenario: Every declaration seeds logical impact

- **GIVEN** one logical target has several physical declarations with different dependency routes
- **WHEN** logical symbol impact is analyzed
- **THEN** traversal starts from every contributing declaration
- **AND** all physical routes remain available as evidence

#### Scenario: Logical aggregation preserves physical counts

- **GIVEN** several reached declarations map to the same logical target
- **WHEN** impact results are aggregated
- **THEN** the logical target appears once at its shallowest semantic depth
- **AND** logical-target counts and physical-occurrence counts remain explicitly distinct

#### Scenario: Exact impact is not implicitly widened

- **GIVEN** an exact declaration or public binding route is selected
- **WHEN** impact is analyzed
- **THEN** traversal preserves the selected physical or binding semantics
- **AND** it does not silently widen to every declaration of the logical target

#### Scenario: Public-binding canonical impact aggregates logically

- **GIVEN** a public export route whose canonical target has several declarations reached through distinct physical relations
- **WHEN** public-binding impact is analysed
- **THEN** the canonical target appears once in the semantic affected targets with `semanticCounts`
- **AND** the exact binding route impact remains reported separately

### Requirement: Owner-qualified impact target

#### Scenario: Qualified member traverses only that member

- **GIVEN** the request is anchored to the TypeScript file that declares `EditChange`
- **AND** other types declare `execute`
- **WHEN** symbol impact is requested for `EditChange.execute`
- **THEN** traversal starts at that member's id
- **AND** the other `execute` symbols are not start nodes

#### Scenario: Unanchored qualified member is the start node

- **GIVEN** one logical symbol stores `qualified_name` `EditChange.execute`
- **AND** no file is supplied
- **WHEN** symbol impact is requested for `EditChange.execute`
- **THEN** traversal starts at that member's id
- **AND** other symbols named `execute` are not start nodes

#### Scenario: Several equal qualified names do not traverse one

- **GIVEN** two logical symbols store `GetStatus.execute`
- **WHEN** symbol impact is requested for `GetStatus.execute`
- **THEN** both are reported
- **AND** traversal does not start on a guessed member
- **AND** the terminal name `execute` is not used as a fallback query

#### Scenario: Unresolved qualified reference does not traverse

- **GIVEN** `EditChange.missing` resolves as unresolved
- **WHEN** symbol impact is requested
- **THEN** no start symbol is selected

#### Scenario: Legacy location id still traverses

- **GIVEN** a location-backed symbol id resolves to one logical symbol
- **WHEN** symbol impact is requested with that id
- **THEN** traversal starts at that symbol
- **AND** the traversal algorithm does not parse the id as human text

#### Scenario: Public binding target is the start node

- **GIVEN** a public binding on `sdk:src/index.ts` targets a code-graph logical id
- **WHEN** impact is requested for that exported name on that surface
- **THEN** traversal starts at the code-graph logical id

### Requirement: File-impact covering specs

#### Scenario: Direct file coverage survives empty symbol coverage

- **GIVEN** an input file has a `COVERS_FILE` relation and the graph has no `COVERS_SYMBOL` relations
- **WHEN** file impact is analyzed
- **THEN** the covering spec is returned once with minimum depth `0`
- **AND** its evidence identifies the input file at depth `0`

#### Scenario: Blast radius aggregates and deduplicates coverage evidence

- **GIVEN** a spec covers a directly selected symbol and two resources reached at different depths
- **WHEN** impact is analyzed to the configured depth
- **THEN** the spec appears once at its minimum evidence depth
- **AND** all distinct file and symbol evidence is retained in deterministic order

#### Scenario: Multi-file inputs all start at depth zero

- **GIVEN** several input files and their declared symbols reach overlapping covered resources
- **WHEN** multi-file impact is analyzed
- **THEN** every input file and its symbols contribute depth-0 evidence
- **AND** reverse coverage is requested in batches over deduplicated file and symbol sets
- **AND** no store call is issued per affected resource

### Requirement: Logical symbol coverage during impact

#### Scenario: Reached declarations are mapped before coverage lookup

- **GIVEN** reached physical declarations map to repeated logical targets
- **WHEN** reverse symbol coverage is requested
- **THEN** logical IDs are deduplicated and queried in one bounded batch
- **AND** no physical declaration ID is used as a logical coverage target

#### Scenario: Coverage retains contributing declaration evidence

- **GIVEN** a spec covers a logical symbol reached through multiple declarations
- **WHEN** covering specs are assembled
- **THEN** the result identifies the logical coverage target
- **AND** it retains every contributing physical declaration as evidence

#### Scenario: Physical-only declarations are classified explicitly

- **GIVEN** a reached physical declaration has no logical mapping
- **WHEN** coverage is evaluated
- **THEN** it is classified as physical-only or coverage-not-applicable
- **AND** it is not falsely reported as lacking logical coverage

#### Scenario: All-physical-only traversal skips logical coverage storage

- **GIVEN** neither the target's own declarations nor any reached declaration has a logical mapping
- **WHEN** traversal constructs the coverage frontier
- **THEN** the logical frontier is empty
- **AND** the reverse logical-coverage store method is not called
- **AND** no physical declaration ID is passed as a fallback logical ID

#### Scenario: Logical target with only physical-only dependents still queries its own coverage

- **GIVEN** the target maps to a logical symbol and every reached declaration lacks a logical mapping
- **WHEN** traversal constructs the coverage frontier
- **THEN** the logical frontier contains only the target's logical symbol
- **AND** the reverse logical-coverage store method is called once for that frontier

#### Scenario: Target's own coverage is reported at depth zero

- **GIVEN** a spec covers the logical symbol that is the impact target
- **WHEN** symbol impact is analysed with no dependents
- **THEN** that spec appears in `coveringSpecs` at depth 0
- **AND** its evidence names the target's contributing declarations

### Requirement: Shared relation vocabulary and shape-member-to-container impact propagation

#### Scenario: Impact recall is preserved after RETURNS and THROWS split

- **GIVEN** symbol `loadChange` with a `RETURNS` edge to `Change` and symbol `validateChange` with a `THROWS` edge to `InvalidChangeError`
- **WHEN** `analyzeImpact` runs in the `dependents` direction for `Change` and for `InvalidChangeError`
- **THEN** `loadChange` is reported as a dependent of `Change`
- **AND** `validateChange` is reported as a dependent of `InvalidChangeError`

#### Scenario: Shape member propagates upward to container and declaration-merged siblings

- **GIVEN** `SymbolNode.selectionRange` (`SymbolKind.Property`, `parentId = SymbolNode`) referencing `SourceRange`, and `SymbolNode` having dependents across files (including a declaration-merged sibling declaration)
- **WHEN** `analyzeResolvedSymbolImpact` runs in the `dependents` direction for `SourceRange`
- **THEN** impact reaches `SymbolNode.selectionRange` at depth 1, climbs to `SymbolNode` (and its logical sibling declarations) at depth 2, and reaches dependents of `SymbolNode` at depth 3

#### Scenario: Implemented methods and routine-local variables do not propagate upward

- **GIVEN** an implemented class method (`DeclarationOccurrenceForm.Definition`) and a routine-local variable (`SymbolKind.Variable`) that reference `HelperType`
- **WHEN** `analyzeResolvedSymbolImpact` runs in the `dependents` direction for `HelperType`
- **THEN** neither the implemented method nor the local variable causes impact to climb to its enclosing class or routine container
