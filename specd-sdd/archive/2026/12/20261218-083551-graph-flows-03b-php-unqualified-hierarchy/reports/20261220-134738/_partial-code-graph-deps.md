# Partial audit: code-graph dependency specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of direct dependencies of `code-graph:php-language-adapter`  
Change state: verifying  
Change specIds: `code-graph:php-language-adapter` only  
These four specs are **not** change deltas.  
Graph: `stale: false`, `state: current`, lastIndexedAt `2026-12-20T12:44:36.138Z`  
Neither spec nor code is treated as source of truth.

Implementation surface inspected:

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/src/application/use-cases/index-code-graph.ts`
- `packages/code-graph/src/domain/services/split-workspace-identity.ts`
- tests under `packages/code-graph/test/`

Graph notes:

- `PhpLanguageAdapter.resolveWrittenType` is HIGH risk; direct caller is `extractHierarchyRelationsFromState`.
- New helpers: `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`.
- `hydratePersistedFile` now always stores compact analysis.

---

## code-graph:language-adapter

Fetched with `specs show code-graph:language-adapter --format toon`. Spec and verify loaded from `specs/code-graph/language-adapter/`.

### Requirements Summary

Shared adapter contract: required core (`languages`, `extensions`, `resolutionManifests`, `analyzeFile`, `resolveImports`, `buildRelations`) plus optional facets. Adapters must be synchronous, deterministic, parser-authoritative, and must emit hierarchy only when targets resolve. Imported hierarchy relations must carry matching shared facts, parser range, provenance, and resolved target. Unresolvable hierarchy is dropped. Capability `hierarchy: true` requires shared facts and ordered provenance sufficient for resolver traversal. Specific adapter specs may be stricter and must not weaken shared safety.

Change-relevant requirements:

- LanguageAdapter interface / unified `buildRelations`
- Parser-authoritative structural fact extraction (imported hierarchy provenance)
- Hierarchy extraction
- Hierarchy evidence consistency
- Resolver capability declaration
- Import specifier resolution (session lookups, no Pass 2 filesystem probes)
- Detectable dependency boundary
- Built-in adapter specialization
- Cross-language semantic conformance suite
- Qualified-name resolution facet (PHP)

### Implementation Status

| Requirement                                                 | Status vs this change                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LanguageAdapter interface                                   | Conformant. PHP still implements the unified core. Hierarchy fallback stays inside private Pass 2 helpers.                                                                                                                                                                                                          |
| Adapter facet model                                         | Conformant. No facet change.                                                                                                                                                                                                                                                                                        |
| Package resolution facet                                    | Out of change interaction. PHP still provides `composer` packageResolution.                                                                                                                                                                                                                                         |
| Relative import resolution facet                            | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Qualified-name resolution facet                             | Conformant with an intentional gap: `findSymbolByQualifiedName('Parent')` still misses a global `Parent`. `\Parent` uses the new global-surface cache instead of that map.                                                                                                                                          |
| Symbol reference syntax facet                               | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Re-export linking facet                                     | Out of change interaction. PHP publishes no public bindings.                                                                                                                                                                                                                                                        |
| Package import resolution context                           | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Full-file analysis contract                                 | Conformant. Pass 2 still reads current-file `typeInfos`; other files use session symbols.                                                                                                                                                                                                                           |
| Parser-owned resource registration                          | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Parser-authoritative structural fact extraction             | Partial. Hierarchy clauses still come from parser `typeInfos`. Fallback edges omit `importProvenance.kind: 'import'`. Pass 1 `buildReferenceFacts` still records only same-file unqualified parents (`parentName.includes('\\')` skips; otherwise same-file `typeSymbolIdByName`).                                  |
| Unified built-in adapter migration                          | Conformant.                                                                                                                                                                                                                                                                                                         |
| Language detection                                          | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Import declaration extraction                               | Conformant. PHP `use` remains `isRelative: false`. Fallback is not modeled as an import declaration.                                                                                                                                                                                                                |
| Call resolution                                             | Out of change interaction. Same-namespace calls still use the older cache that skips empty namespaces.                                                                                                                                                                                                              |
| Qualified reference resolution                              | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Semantic caller containment                                 | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Scoped binding fact extraction                              | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Built-in multi-language dependency coverage                 | Conformant. Generic indexer still has no PHP-name branch for this fallback.                                                                                                                                                                                                                                         |
| Detectable dependency boundary                              | Conformant. Zero or many candidates emit no edge. Test-category files stay out of the candidate set.                                                                                                                                                                                                                |
| Hierarchy extraction                                        | Conformant for physical edges. Unique same-namespace / global / `\Parent` targets now emit `EXTENDS`, `IMPLEMENTS`, or trait `USES_TYPE`. Unresolvable targets still drop silently. Trait use remains `USES_TYPE` with `hierarchyKind: 'trait'`, which this spec allows as inheritance-adjacent normalization.      |
| Package identity extraction                                 | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Import specifier resolution                                 | Conformant. Fallback uses `session.getAllFilePaths`, `getAnalysis`, `findSymbolsByFile`, and a session cache. It does not scan `findSymbolsByName` without a workspace key.                                                                                                                                         |
| Tree-sitter query patterns                                  | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Adapter registry                                            | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Resolver capability declaration                             | Partial. Adapter still advertises `hierarchy: true`. Resolver traversal uses persisted resolution steps (`extends:N`). Pass 2 `addRelations` records those steps when both logical ids exist, including under `compactMemory`. Tests do not prove fallback steps or inherited-member lookup.                        |
| Built-in adapter specialization                             | Conformant at the change-spec layer: PHP-specific unqualified/global rules live in the change delta. Shared safety (unique match, no guessed target, no import label on fallback) is preserved in code.                                                                                                             |
| Logical declaring-owner facts                               | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Member semantics and declaration parent                     | Out of change interaction. Cache keeps `parentId === undefined` top-level symbols.                                                                                                                                                                                                                                  |
| Human reference parse and render                            | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Re-export public bindings                                   | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Hierarchy evidence consistency                              | Partial / possible discrepancy. Physical fallback edges exist. Pass 1 shared hierarchy facts still omit cross-file unqualified parents. Production indexer uses `compactMemory: true`, so session hierarchy facts are not retained; steps are. Whether persisted steps always exist for fallback edges is untested. |
| Complete symbol source ranges                               | Out of change interaction. Fallback metadata copies clause `sourceRange` when the parser recorded it.                                                                                                                                                                                                               |
| Declaration classification policy                           | Out of change interaction. Class-like set is Class/Interface/Enum/Type (traits map to `SymbolKind.Type`).                                                                                                                                                                                                           |
| Cross-language semantic conformance suite                   | Partial. PHP fixture still uses imported `use App\Base`. Unqualified/global fallback is not in the shared suite.                                                                                                                                                                                                    |
| Adding a language adapter                                   | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Bounded per-file structural analysis                        | Conformant for this change. Hierarchy groups are built once per session and cached under `php-hierarchy-candidate-groups`.                                                                                                                                                                                          |
| File description and comment cleaning                       | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Symbol contract extraction                                  | Out of change interaction.                                                                                                                                                                                                                                                                                          |
| Return principal, throw, and call-initialized binding facts | Out of change interaction.                                                                                                                                                                                                                                                                                          |

Observed resolution order in `resolveWrittenType`:

1. `\Parent` → same-file only if caller is global; else unique global-surface candidate. A `use` alias of `Parent` is not consulted.
2. Unqualified `Parent` → `importMap`, then same-file `infoByName`; if either hits, no fallback.
3. Else unique same-workspace candidate on declared namespace, or global surface if the caller has no namespace.
4. Relative `Other\Base` stays on `findSymbolByQualifiedName`.

Fallback metadata writes `reason: php-same-namespace | php-global-namespace`, `precedence`, optional `sourceRange`, and never `importProvenance`.

### Discrepancies

1. **Hierarchy evidence consistency vs Pass 1 facts**
   - Spec: adapter advertising `hierarchy: true` must emit shared hierarchy facts and ordered provenance for supported resolvable hierarchy; empty provenance for resolvable syntax is a capability violation. Imported hierarchy must keep matching facts.
   - Code: Pass 2 now emits physical fallback `EXTENDS`/`IMPLEMENTS`/trait `USES_TYPE`. Pass 1 descriptors still skip every cross-file unqualified or `\` name. Under indexer `compactMemory`, `addRelations` records resolution steps but not hierarchy facts.
   - Possibility A: code is correct because Pass 2 steps are the persisted provenance, and Pass 1 facts were already same-file-only before this change.
   - Possibility B: spec is correct and fallback hierarchy is a capability gap until matching facts/steps are proven for unique same-namespace and `\Parent` cases.
   - Possibility C: both are incomplete; physical edges landed without a matching evidence test.

2. **Imported-hierarchy provenance rule is import-specific; fallback is a second path**
   - Language-adapter requires imported hierarchy to carry import provenance.
   - Code correctly withholds `importProvenance` on fallback edges.
   - Possibility A: this is the intended split.
   - Possibility B: language-adapter should be updated so non-import resolvable hierarchy still requires range + non-import provenance, which the PHP change spec already states.

3. **Trait `USES_TYPE` vs `IMPLEMENTS`**
   - Language-adapter: emit `IMPLEMENTS` for a resolvable contract; MAY normalize inheritance-adjacent constructs.
   - Code: trait use emits `USES_TYPE` + `hierarchyKind: 'trait'`.
   - Possibility A: PHP trait composition is the allowed adjacent construct.
   - Possibility B: language-adapter `IMPLEMENTS` wording is broader than PHP behavior. Pre-existing; this change extends the same mapping to unqualified trait names.

### Test Coverage

Present and relevant:

- `php-language-adapter.spec.ts` describe `unqualified and global hierarchy resolution`: unique same-namespace `EXTENDS` without import provenance; implements + trait use; global parent; `\Parent` from namespaced caller; ambiguity; zero candidates; `use` wins; same-file wins; relative `Other\Base`; function homonym; test-category exclusion; other workspace; compact session; hydrated namespaced and global parents; cache reuse.
- Existing imported-hierarchy provenance test still asserts `importProvenance.kind: 'import'` and `getHierarchyFacts()`.
- `index-code-graph.spec.ts` PHP fallback `EXTENDS` + derived `OVERRIDES`.
- `language-adapter-conformance.spec.ts` PHP imported hierarchy with `use App\Base`.
- Qualified-name facet tests still cover PSR-4 `build` / `resolveToPath`.

### Missing Tests

- Fallback `EXTENDS`/`IMPLEMENTS`/trait `USES_TYPE` produce matching session hierarchy facts on a non-compact session, with `sourceRange` and without `importProvenance`.
- Fallback edges produce persisted resolution steps (`extends:0`) and let `ResolveSymbolReference` query an inherited member.
- `\Parent` does not bind through a `use Parent` alias of a different class.
- `\Parent` workspace isolation (current workspace test covers only unqualified `Parent`).
- Incremental indexer run: hydrated namespace-less parent, child reanalyzed, fallback edge and override appear.
- Conformance fixture for unqualified same-namespace hierarchy, not only imported `use`.
- Leading-backslash test asserts `reason: php-global-namespace` and absent `importProvenance` (current test checks target only).
- Unique same-namespace test asserts clause `sourceRange` on the fallback edge.

### Spec Dependency Chain

- `code-graph:language-adapter` → `code-graph:symbol-model`
- Change spec `code-graph:php-language-adapter` → this spec
- This spec is not a change delta

### Summary counts

- Requirements: 40
- Implemented / conformant for this change or out of interaction with existing implementation: 35
- Partial: 5 (parser-authoritative imported/fallback evidence, resolver capability, hierarchy evidence consistency, conformance suite, qualified-name facet interaction with global names)
- Missing implementation: 0 confirmed
- Discrepancies / possible discrepancies: 3
- Missing tests listed: 8

---

## code-graph:symbol-model

Fetched with `specs show code-graph:symbol-model --format toon`. Spec and verify loaded from `specs/code-graph/symbol-model/`.

### Requirements Summary

Language-agnostic graph vocabulary: workspace-prefixed `FileNode.path`, optional paired `namespace` / `namespaceSeparator`, location-based `SymbolNode.id`, closed `SymbolKind` and `RelationType`, hierarchy semantics for `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`, analysis drafts distinct from persisted entities, qualified-name lookups, logical symbols whose `qualified_name` is a dotted owner path and is not the canonical id. File namespace is stored so hydrated files still contribute qualified names. Namespace-less files omit both namespace fields.

Change-relevant requirements:

- File node (`namespace`, `namespaceSeparator`, forward-slash path)
- Symbol node (workspace-prefixed id)
- File analysis model / shared indexing lookups / compact retained state
- Relation types and hierarchy relation semantics
- Logical symbol and canonical reference model (qualified names vs simple names)
- Declaration / binding / logical identity layers

### Implementation Status

| Requirement                                       | Status vs this change                                                                                                                                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File node                                         | Conformant. PHP emits `namespace` + `namespaceSeparator: '\\'` only when a namespace exists. Hydration copies those fields only when `file.namespace` is present. Global PHP files hydrate with analysis and no namespace. |
| Spec node                                         | Out of change interaction.                                                                                                                                                                                                 |
| Symbol node                                       | Conformant. Fallback targets are physical `SymbolNode.id` values that already include workspace-prefixed `filePath`.                                                                                                       |
| File analysis model                               | Conformant. Namespace context remains on analysis. Compact session copies drop PHP `typeInfos`; fallback reads session symbols instead.                                                                                    |
| Shared indexing lookups                           | Conformant. Candidate cache uses `getAllFilePaths`, `getAnalysis`, `findSymbolsByFile`. Qualified-name map still fills only when namespace is truthy.                                                                      |
| Compact retained analysis state                   | Conformant. Hydrated analysis stores compact symbols, no parser state.                                                                                                                                                     |
| Document category                                 | Out of change interaction.                                                                                                                                                                                                 |
| SymbolKind enum                                   | Conformant. Traits remain `SymbolKind.Type`. Functions are excluded from hierarchy candidates. No new kind.                                                                                                                |
| Relation types                                    | Conformant. No new relation type. Trait hierarchy stays `USES_TYPE`.                                                                                                                                                       |
| Relation value object                             | Conformant. Fallback metadata is optional and does not change equality.                                                                                                                                                    |
| Hierarchy relation semantics                      | Conformant for physical edges. `EXTENDS` / `IMPLEMENTS` connect type symbols. Trait `USES_TYPE` is PHP-specific adjacent mapping. `OVERRIDES` still derived by indexer from `EXTENDS`/`IMPLEMENTS`.                        |
| Import declaration                                | Conformant. Fallback does not invent import declarations.                                                                                                                                                                  |
| Scoped binding model                              | Out of change interaction. Binding facts still use workspace-prefixed ids.                                                                                                                                                 |
| Scoped binding relation output                    | Out of change interaction except hierarchy emission.                                                                                                                                                                       |
| Owner-aware member and static call resolution     | Out of change interaction.                                                                                                                                                                                                 |
| Qualified reference facts                         | Out of change interaction.                                                                                                                                                                                                 |
| Immutability                                      | Out of change interaction.                                                                                                                                                                                                 |
| Error types                                       | Out of change interaction. Unresolved hierarchy throws nothing.                                                                                                                                                            |
| Logical symbol and canonical reference model      | Conformant with a deliberate non-fill: global simple name `Parent` is not inserted into the session qualified-name map. Logical `qualified_name` remains the dotted owner path and is not used as hierarchy identity.      |
| Declaration, binding, and logical identity layers | Conformant. Fallback resolves to a physical declaration id; Pass 2 steps map through logical ids when present.                                                                                                             |
| Member semantics and symbol spaces                | Out of change interaction. Class-like candidates use type space kinds.                                                                                                                                                     |
| First-class binding model                         | Conformant. A `use` import still wins; fallback is not a public binding.                                                                                                                                                   |
| Evidence-preserving semantic projection           | Partial. Physical fallback relations are emitted. Projection/resolver tests for inherited members through fallback edges are absent.                                                                                       |
| Index coverage facts                              | Out of change interaction.                                                                                                                                                                                                 |

Hydration change that this spec cares about: `hydratePersistedFile` always stores compact analysis, including namespace-less files, so `FileAnalysis` still carries language and symbols after incremental restore. Qualified-name map fill remains behind `if (file.namespace)`.

### Discrepancies

1. **Global PHP class identity vs qualified-name map**
   - Symbol-model: file namespace is stored so a hydrated file still contributes qualified names; lookups include qualified name.
   - Code: namespace-less files never enter the qualified-name map, so `Parent` is not a qualified-name key. Hierarchy uses a separate simple-name cache.
   - Possibility A: code is correct; a global simple name is not a namespaced qualified name, and filling the map would change every consumer of `findSymbolByQualifiedName('Parent')`.
   - Possibility B: spec is correct that hydrated files must contribute qualified names, and a global class identity should be lookup-able as `Parent`.
   - Possibility C: both need a clearer split between namespaced qualified names and global simple names.

2. **Trait hierarchy as `USES_TYPE`**
   - Symbol-model hierarchy semantics name `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`. `USES_TYPE` is a non-return type reference.
   - Code models trait use as `USES_TYPE` with `hierarchyKind: 'trait'`.
   - Possibility A: PHP adapter spec owns this mapping; symbol-model allows adjacent constructs when useful.
   - Possibility B: trait composition should be `IMPLEMENTS` or `EXTENDS` under the shared hierarchy vocabulary. Pre-existing; this change reuses it for unqualified trait names.

### Test Coverage

- `file-node.spec.ts`: namespace optional and paired.
- `in-memory-index-session.spec.ts`: hydrated namespace-less file keeps `getAnalysis`, symbols, and `findSymbolByQualifiedName('Parent') === undefined`.
- PHP adapter tests use workspace-prefixed ids and class/interface/type symbols.
- SQLite store tests persist PHP namespace separator.
- Indexer test asserts physical `EXTENDS` and derived `OVERRIDES` for unqualified same-namespace parents.

### Missing Tests

- After fallback resolution, logical declaration mapping exists for both child and hydrated parent so a resolution step can be recorded.
- Incremental indexer hydration of a namespaced parent and a namespace-less parent, asserting `FileNode.namespace` pairing survives the store round-trip used by Pass 2.
- Trait fallback edge remains `USES_TYPE` and is not rewritten to `IMPLEMENTS`.
- Two same-name class-like symbols in one file (`parentId === undefined`) make the surface ambiguous and emit no fallback edge.

### Spec Dependency Chain

- `code-graph:symbol-model` → `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`
- `code-graph:language-adapter` → this spec
- `code-graph:graph-path-identity` → this spec
- Change spec `code-graph:php-language-adapter` → this spec
- This spec is not a change delta

### Summary counts

- Requirements: 24
- Implemented / conformant or out of interaction: 21
- Partial: 3 (logical/qualified-name interaction with global names, evidence-preserving projection, hierarchy mapping for traits)
- Missing implementation: 0 confirmed
- Discrepancies / possible discrepancies: 2
- Missing tests listed: 4

---

## code-graph:workspace-integration

Fetched with `specs show code-graph:workspace-integration --format toon`. Spec and verify loaded from `specs/code-graph/workspace-integration/`. The `specs show` payload includes spec and verify; both files were also read in full.

### Requirements Summary

Graph identities are `{workspace}:{relativeToCodeRoot}` or `root:{...}`. Drive letters are not workspace names. Pass 2 resolves relative imports inside one workspace, package imports through entry surfaces, and fully qualified names that a language declares as symbol identity in any workspace through the exact qualified-name map. Resolution must not infer a target from a global same-name match, a same-name match inside the target workspace, or uniqueness of a name. Test files are never package entries; exact qualified-name import lookup must not resolve to a test symbol.

Change-relevant requirements:

- FileNode path and workspace semantics
- Drive letters are not workspace names
- SymbolNode ID includes workspace
- Cross-workspace import resolution (qualified names vs short names)
- Canonical module and package resolution identity

### Implementation Status

| Requirement                                       | Status vs this change                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FileNode path and workspace semantics             | Conformant. Hierarchy cache keys by `splitWorkspaceIdentity(filePath).workspace`. Tests use `ws:src/...`.                                                                                                                                                                                                                                                                                           |
| Drive letters are not workspace names             | Conformant for this change. `splitWorkspaceIdentity` returns null for drive-letter paths; hierarchy cache skips files whose workspace cannot be determined. No new parser treats `C:` as a workspace.                                                                                                                                                                                               |
| SymbolNode ID includes workspace                  | Conformant. Fallback edges target existing symbol ids.                                                                                                                                                                                                                                                                                                                                              |
| SpecNode workspace field                          | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| File discovery from codeRoot                      | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| Project-relative file lookup                      | Out of change interaction. Tests set `projectRelativePath` beside canonical ids.                                                                                                                                                                                                                                                                                                                    |
| Workspace ownership is decided by discovery rules | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| Spec resolution via SpecRepository                | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| Cross-workspace import resolution                 | Partial / possible discrepancy. Unqualified fallback is same-workspace only, matching “short name must not cross workspaces”. Relative qualified names still use the exact qualified-name map, which is not workspace-keyed. `\Parent` is treated as a same-workspace global simple name, not as an any-workspace qualified-name lookup. Test-category files are excluded from fallback candidates. |
| WorkspaceIndexTarget                              | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| Per-workspace IndexResult breakdown               | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| .gitignore handling for codeRoot                  | Out of change interaction.                                                                                                                                                                                                                                                                                                                                                                          |
| Canonical module and package resolution identity  | Conformant for the new fallback: unique same-workspace surface match, no other-workspace same-name pick. Qualified-name map last-write-wins across workspaces remains a pre-existing path for `Other\Base`.                                                                                                                                                                                         |

Workspace isolation in the new cache:

- File included only when `analysis.language === 'php'`.
- Workspace from `splitWorkspaceIdentity`; missing workspace skips the file.
- Lookup uses the caller workspace only.
- Missing caller workspace emits no fallback edge.

### Discrepancies

1. **`\Parent` as fully qualified global name vs same-workspace fallback**
   - Workspace-integration: a fully qualified name that a language declares as symbol identity (example: a PHP class) resolves in any workspace through the exact qualified-name map.
   - PHP language rules: `\Parent` is fully qualified and global.
   - Code: `\Parent` does not use the qualified-name map; it looks up a unique global `Parent` in the caller workspace only. Cross-workspace implicit hierarchy is an explicit change non-goal.
   - Possibility A: code and the PHP change spec are correct; `\Parent` is a global simple name, and any-workspace FQN lookup would violate the short-name / implicit-hierarchy boundary.
   - Possibility B: workspace-integration is correct; `\Parent` should resolve to a unique `Parent` in another workspace through qualified identity.
   - Possibility C: both specs need an explicit rule for global PHP names that the qualified-name map does not store.

2. **Qualified-name map is not workspace-scoped**
   - Workspace-integration: FQN resolves in any workspace; package imports must not search by name.
   - Code: `qualifiedNameSymbolMap` is keyed only by qualified string. Two workspaces declaring `Other\Base` overwrite. Relative `Other\Base` still uses this path.
   - Possibility A: any-workspace FQN identity is intended, and last write is a latent collision bug.
   - Possibility B: FQN lookup should still be workspace-aware unless a package/qualified facet proves the other workspace. Pre-existing; this change leaves that path unchanged.

3. **Canonical resolution vs uniqueness**
   - Spec: must not infer from uniqueness of a name.
   - Code: fallback emits only when exactly one candidate remains on the surface.
   - Possibility A: uniqueness here is uniqueness of a proven namespace-surface candidate set, which is allowed deterministic evidence.
   - Possibility B: uniqueness-based matching is exactly what the spec forbids, even inside one workspace. The PHP change spec explicitly requires the unique-candidate rule, so this is a spec-vs-spec tension.

### Test Coverage

- PHP adapter: other-workspace unqualified `Parent` emits no `EXTENDS`.
- PHP adapter: test-category parent is not a candidate; test caller may still resolve to a non-test parent.
- Session tests: test symbols stay out of the default qualified-name map.
- Existing package-import language tests: PHP qualified import can cross workspaces; same short name elsewhere is not used.
- `split-workspace-identity.spec.ts`: drive letters are not workspace identities.

### Missing Tests

- `\Parent` in `ws-a` is not selected by a `ws-b` namespaced child.
- Two workspaces declare the same namespaced FQN `Other\Base`; document which target relative `extends Other\Base` selects.
- Drive-letter or unprefixed file path in the session is skipped by the hierarchy cache and does not become workspace `C`.
- Incremental multi-workspace index: hydrated parent in `ws-a` is invisible to `ws-b` fallback.
- Test-category file in another workspace is irrelevant; same-workspace test parent remains excluded after hydration.

### Spec Dependency Chain

- `code-graph:workspace-integration` → `core:config`
- Change spec `code-graph:php-language-adapter` → this spec
- This spec is not a change delta

### Summary counts

- Requirements: 13
- Implemented / conformant or out of interaction: 10
- Partial: 3 (cross-workspace qualified names, canonical uniqueness, drive-letter skip untested in hierarchy cache)
- Missing implementation: 0 confirmed
- Discrepancies / possible discrepancies: 3
- Missing tests listed: 5

---

## code-graph:graph-path-identity

Fetched with `specs show code-graph:graph-path-identity --format toon`. Spec and verify are complete in that payload and were also read from `specs/code-graph/graph-path-identity/`.

### Requirements Summary

`toPortableGraphPath` replaces `\` with `/` without collapsing `.` or `..`. Drive-letter and UNC helpers must not treat workspace identities as absolute paths. `resolveGraphPath` preserves `workspace:` prefixes and returns portable identities. Any `path.resolve` whose result becomes a graph key, relation target, or indexed-file lookup key must go through `resolveGraphPath` or an equivalent portable helper. Helpers perform no I/O.

Change-relevant requirements: all three, because PHP hierarchy resolution consumes workspace-prefixed file identities and the PHP adapter still resolves some filesystem paths.

### Implementation Status

| Requirement                      | Status vs this change                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Portable separator normalization | Conformant for the new hierarchy path. Candidate grouping uses already-canonical session file paths. No new backslash graph keys are introduced by fallback lookup.                                                                                                                                                                                                                  |
| Absolute and UNC detection       | Conformant for this change. Hierarchy workspace extraction uses `splitWorkspaceIdentity`, which rejects drive-letter paths. `splitWorkspacePath` uses `isAbsoluteGraphFilesystemPath` so absolute paths are not parsed as `workspace:path`.                                                                                                                                          |
| resolveGraphPath                 | Partial for the PHP adapter as a whole. Require/include targets use `resolveGraphPath`. Relative import resolution portable-normalizes then joins segments, which is equivalent for relative specifiers. PSR-4 directory preparation still uses `path.resolve` / `path.join` / `path.relative`, then `toPortableGraphPath`. The new hierarchy fallback does not call `path.resolve`. |

The change itself adds no filesystem resolve. Hierarchy lookup is name/symbol based on workspace-prefixed ids.

### Discrepancies

1. **PSR-4 `path.resolve` results used as lookup keys**
   - Spec: filesystem `path.resolve` whose result is a graph key or indexed-file lookup key must use `resolveGraphPath` or equivalent portable output.
   - Code: `inspectComposerManifest` stores `toPortableGraphPath(canonical(path.resolve(manifestDir, relDir)))`. Candidate class files later use `path.join` / `path.relative`.
   - Possibility A: code is acceptable because these are real filesystem I/O paths during `prepare`, later normalized, and not `workspace:relative` identities.
   - Possibility B: spec is correct; Windows/UNC hosts can produce non-portable keys before `toPortableGraphPath`, and `path.resolve` on POSIX can mishandle UNC. Pre-existing; not introduced by this change.
   - Possibility C: `toPortableGraphPath` after `path.resolve` is the “equivalent” the spec allows on POSIX, but not on UNC.

2. **Relative import helper vs `resolveGraphPath`**
   - Spec: relative workspace-prefixed resolution should preserve the workspace prefix and treat `\` as a separator.
   - Code: `resolveRelativeImportPath` does that with `toPortableGraphPath` and manual `..` handling, not `resolveGraphPath`.
   - Possibility A: equivalent portable output.
   - Possibility B: divergence on empty targets, UNC, or mixed separators. Pre-existing.

No new graph-path-identity discrepancy was introduced by unqualified hierarchy resolution.

### Test Coverage

- `split-workspace-identity.spec.ts` covers all verify scenarios: backslash normalization, drive letters, UNC, workspace-prefixed PHP relatives, Windows/UNC absolute importers, empty target.
- PHP adapter tests use portable `ws:src/*.php` identities.
- Hierarchy tests do not exercise Windows separators.

### Missing Tests

- Hierarchy candidate grouping when a session file path uses `ws:src\\Parent.php` still keys workspace `ws` and matches a portable caller path. Current indexer stores portable paths, so this is a contract test for the helper boundary.
- `splitWorkspaceIdentity('C:/repo/src/Parent.php')` is null and that file cannot enter another workspace’s candidate set.
- No new test is required solely for fallback name lookup, but the PHP adapter still lacks a Windows/UNC PSR-4 lookup test against `resolveGraphPath` equivalence.

### Spec Dependency Chain

- `code-graph:graph-path-identity` → `code-graph:symbol-model`
- Change spec `code-graph:php-language-adapter` → this spec
- This spec is not a change delta

### Summary counts

- Requirements: 3
- Implemented / conformant for the change path: 2
- Partial: 1 (`resolveGraphPath` / equivalent on remaining PHP filesystem resolves)
- Missing implementation: 0 for the new hierarchy fallback
- Discrepancies / possible discrepancies: 2 (both pre-existing PHP adapter path handling)
- Missing tests listed: 3

---

## Combined totals

| Spec                             | Requirements | Conformant / out of interaction | Partial | Missing impl | Possible discrepancies | Missing tests |
| -------------------------------- | -----------: | ------------------------------: | ------: | -----------: | ---------------------: | ------------: |
| code-graph:language-adapter      |           40 |                              35 |       5 |            0 |                      3 |             8 |
| code-graph:symbol-model          |           24 |                              21 |       3 |            0 |                      2 |             4 |
| code-graph:workspace-integration |           13 |                              10 |       3 |            0 |                      3 |             5 |
| code-graph:graph-path-identity   |            3 |                               2 |       1 |            0 |                      2 |             3 |
| **Total**                        |       **80** |                          **68** |  **12** |        **0** |                 **10** |        **20** |

Change conformance snapshot:

- PHP fallback respects language-adapter drop-unresolved, unique-target, session-lookup, and no-import-label rules for physical edges.
- Symbol identity, namespace pairing, and compact hydration match the symbol-model fields this change depends on.
- Unqualified fallback is workspace-scoped and does not use unfiltered `findSymbolsByName`.
- Graph path helpers are used for workspace extraction; the new lookup does not add `path.resolve`.

Highest-priority review items:

1. Prove Pass 2 fallback hierarchy records resolver steps / facts (`language-adapter` hierarchy evidence consistency).
2. Decide whether `\Parent` is an any-workspace FQN or a same-workspace global simple name (`workspace-integration` vs PHP change spec).
3. Keep the qualified-name map free of global `Parent` only if specs explicitly say global simple names are not qualified names (`symbol-model`).
4. Add the missing fallback evidence, `\Parent` workspace, and incremental indexer tests.
