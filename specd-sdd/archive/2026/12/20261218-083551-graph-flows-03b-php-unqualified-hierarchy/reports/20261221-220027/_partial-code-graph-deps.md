# Partial audit: code-graph dependencies

Change: `graph-flows-03b-php-unqualified-hierarchy` (`20261218-083551-graph-flows-03b-php-unqualified-hierarchy`)
Mode: change audit of direct dependency specs (canonical specs; these are not change-delta specs)
Change spec in scope for contradiction checks: `code-graph:php-language-adapter` (previewed via `changes spec-preview`)
Graph: current (`stale: false`, `lastIndexedAt: 2026-12-21T20:53:17.755Z`, `currentRef: e66e68fb1`)
Neither spec nor code is treated as automatically correct.

Assigned specs:

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`

Primary implementation surfaces inspected after graph search/impact:

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`analyzeFile`, `resolveImports`, `buildRelations`, `resolveWrittenType`, `hierarchyClauseMetadata`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`)
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (`hydratePersistedFile`, `registerAnalysis`, `addRelations`, `getHierarchyFacts`, qualified-name map)
- `packages/code-graph/src/infrastructure/tree-sitter/reference-fact-helpers.ts` (`buildHierarchyReferenceFacts`)
- `packages/code-graph/src/domain/value-objects/symbol-reference.ts` (`HierarchyFact`, `HierarchyImportProvenance`)
- `packages/code-graph/src/domain/services/split-workspace-identity.ts`
- `packages/code-graph/src/application/use-cases/index-code-graph.ts` (production `compactMemory: true`; persisted `ReferenceFactsWrite` has steps, not hierarchy facts)
- `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts` (walks persisted resolution steps)
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/language-adapter-conformance.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`

Re-evaluation versus `reports/20261221-204048/_partial-code-graph-deps.md`:

- Previous MT2 (Pass 2 hierarchy candidate-group filesystem I/O) is now covered by `given a hierarchy clause, when Pass 2 builds relations, then candidate groups perform no filesystem I/O`.
- Previous MT3 (non-compact `getHierarchyFacts` for no-`use` qualified-name edges) is now covered for `Other\Base` and `\A\Base`.
- Compact `HierarchyFact` versus `language-adapter` remains a live discrepancy. The follow-up did not change compact retention: `InMemoryIndexSession.addRelations` still writes `HierarchyFact`s only when `compactMemory` is false. Compact tests still assert fallback edges and hierarchy resolution steps, not matching hierarchy facts.

---

# Partial audit: code-graph:language-adapter

## Requirements Summary

This spec defines the shared `LanguageAdapter` port: required core (`languages`, `extensions`, `resolutionManifests`, `analyzeFile`, `resolveImports`, `buildRelations`), optional facets, parser-owned resource registration, parser-authoritative facts, Pass 2 without filesystem metadata I/O, hierarchy extraction (`EXTENDS` / `IMPLEMENTS` / `OVERRIDES`), and hierarchy-evidence consistency with shared facts and provenance steps.

Change-relevant obligations:

- `analyzeFile` / `resolveImports` / `buildRelations` remain the only built-in contract.
- Parser resources are registered inside `analyzeFile` immediately after parse and before traversal, and released at epoch end even if analysis throws.
- Hierarchy relations are emitted only for deterministically resolvable targets. Unresolvable targets are dropped.
- Every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying the parser-derived range, resolution provenance, and resolved target.
- Imported hierarchy relations keep matching provenance.
- Pass 2 consumes session data and performs no metadata filesystem I/O.
- Adapters advertising `hierarchy: true` emit shared hierarchy facts and ordered provenance steps consistent with persisted hierarchy relations.
- A specific adapter spec MAY impose stricter language semantics but MUST NOT weaken shared safety or determinism.
- PHP-specific behaviour lives in `code-graph:php-language-adapter` and must not leak into generic resolver branches.

## Implementation Status

**Unified contract — conformant.** `PhpLanguageAdapter` implements `analyzeFile`, `resolveImports`, and `buildRelations`. It exposes `packageResolution` (`ecosystem: 'composer'`), `qualifiedNameResolution`, and `resolutionManifests()` returning `['composer.json']`. Hierarchy fallback runs in `buildRelations` via `extractHierarchyRelationsFromState` → `resolveWrittenType`. `buildRelations` then calls `session.addRelations` for `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE`.

**Parser-owned resource registration — conformant in code.** `analyzeFile` parses, then immediately calls `context.session.parserResources.register(sgRoot)` before `sgRoot.root()` / AST indexing.

```1850:1854:packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts
    const sgRoot = parse('php', content)
    // Register the parsed root in the session's parser resource scope for epoch lifecycle management.
    context.session.parserResources.register(sgRoot)
    const root = sgRoot.root()
    const astIndex = buildAstKindIndex(root, PHP_INDEXED_KINDS)
```

**Pass 2 no filesystem I/O — conformant for the hierarchy path.** `getOrBuildHierarchyCandidateGroups` walks `session.getAllFilePaths()`, `getAnalysis`, `getFileCategory`, and session symbols. The PHP adapter source has no `readFile` / `existsSync` / `realpathSync` calls. Composer I/O stays in Pass 1 `prepareResolutionMetadata` / `packageResolution.prepare`. Hierarchy groups are session-cached once per run.

**Hierarchy extraction — conformant for unique deterministic targets.** Unqualified and leading-backslash names resolve in this order: matching class-like `use`, same-file type, unique same-workspace class-like candidate. Zero or many candidates emit no edge. Unresolved matching class-like `use` does not fall through. `use function` / `use const` are omitted from class-hierarchy step 1 because matching uses require `ImportDeclarationKind.Named`. Relative names with `\` stay on `findSymbolByQualifiedName`. Nested leading-backslash names such as `\A\Base` also stay on that path. `\Parent` is a same-workspace global simple-name lookup and does not call `findSymbolByQualifiedName('Parent')`.

**Import provenance kind `import` — conformant on current code.** `hierarchyClauseMetadata` writes `importProvenance.kind: 'import'` only when `importedId === targetId` and a clause range exists. `importedId` is set only for a resolved matching class-like `use` of an unqualified name. A qualified-name identity hit returns `qualifiedId` with `importedId` undefined, so metadata carries precedence and optional `sourceRange` without import provenance. Fallback edges never set import provenance.

**Fallback edges — conformant.** Fallback metadata uses `reason: 'php-same-namespace'` or `'php-global-namespace'`, hierarchy precedence, and optional clause range. Candidate lookup is unique and same-workspace. Test-category files are excluded from the candidate set.

**Hierarchy evidence — partial.** Non-compact sessions project matching `HierarchyFact`s from Pass 2 `session.addRelations` for `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE`, including `sourceRange` and import provenance when present on the relation. Production indexing constructs `new InMemoryIndexSession({ compactMemory: true })`. Compact mode still records resolution steps (`extends:0`, `implements:0`, `trait:0`) but skips `HierarchyFact` retention in both `registerAnalysis` and `addRelations`. Pass 1 `buildHierarchyReferenceFacts` only records same-file unqualified parents and omits `sourceRange`. Cross-file imported, qualified-name, and fallback parents are completed in Pass 2 `addRelations` only when `compactMemory` is false. Persisted store writes (`ReferenceFactsWrite`) keep resolution steps and relations; they do not include a hierarchy-fact table. `ResolveSymbolReference` walks resolution steps, not `HierarchyFact` objects.

**Capability flag — conformant.** PHP advertises `hierarchy: true`.

## Discrepancies

**D1 — Compact production indexing persists PHP hierarchy relations without retaining matching shared hierarchy facts**

- Spec (`language-adapter` Requirement: Parser-authoritative structural fact extraction): every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying the parser-derived range, resolution provenance, and resolved target.
- Spec (`language-adapter` Requirement: Hierarchy evidence consistency): an adapter that advertises `hierarchy: true` SHALL emit shared hierarchy facts and ordered provenance steps consistent with persisted hierarchy relations.
- Spec (`language-adapter` Requirement: Built-in adapter specialization): a specific adapter spec MUST NOT weaken shared safety or determinism.
- Code: `IndexCodeGraph` uses `compactMemory: true`. `InMemoryIndexSession.addRelations` records hierarchy resolution steps in compact mode and writes `HierarchyFact`s only when `compactMemory` is false. `registerAnalysis` likewise retains Pass 1 hierarchy facts only when `compactMemory` is false. Pass 1 PHP descriptors cover only same-file unqualified parents and do not carry clause ranges. Production persist writes relations and steps, not in-session hierarchy facts.
- Change spec (`php-language-adapter`): “On a non-compact session the fallback edge SHALL have matching shared hierarchy evidence… Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence.” The same non-compact carve-out is stated for no-`use` qualified-name edges.
- Follow-up impact: the latest tests now assert non-compact matching facts for `Other\Base` and `\A\Base`. That closes a coverage gap. It does not change compact retention, production indexing, or the language-adapter matching-fact rule.
- Interpretation A (code/change spec right, language-adapter incomplete): compact indexing is a memory bound; resolver traversal uses persisted steps. Language-adapter should carve out compact sessions the way the change spec already does.
- Interpretation B (language-adapter right, code/change spec wrong): compact production still persists hierarchy relations, so matching facts with range and target are required. Compact tests currently assert steps only. The change spec’s compact carve-out would then weaken the shared language-adapter rule.
- Neither side is automatically right. This remains a live contradiction between the dependency spec and the change’s documented compact behaviour.

No other language-adapter discrepancy was found for the PHP unqualified-hierarchy path: unique-candidate conservatism, no guessed unresolved targets, parser-derived clause ranges, import-provenance restriction, qualified-name hits without import provenance, and Pass 2 session-only lookup all match the shared contract.

## Test Coverage

- Parser registration, throw-during-traversal release, keepalive absence, and plain-data drafts: `language-adapter-conformance.spec.ts` includes `PhpLanguageAdapter`. The throw test tampers with `root()` at registration time, which also proves registration happens before the first traversal.
- Non-compact fallback `EXTENDS` asserts matching hierarchy facts, `sourceRange`, and absence of import provenance.
- Non-compact implements/trait fallback asserts matching facts.
- Imported `extends Base` asserts `sourceRange` and `importProvenance`. Conformance suite asserts imported hierarchy provenance on persisted relations.
- Qualified-name hits (`Other\Base`, `\A\Base`) assert no `importProvenance` and, on a non-compact session, matching `getHierarchyFacts()` with range and resolved target.
- Fallback uniqueness, unresolved `use` suppression, `use function` / `use const`, and test-file exclusion are covered in `php-language-adapter.spec.ts`.
- Compact sessions assert fallback edges and hierarchy resolution steps for same-namespace `Parent` and `\Parent`.
- Pass 2 hierarchy candidate groups are now spied for `readFileSync` / `existsSync` / `realpathSync` around an unqualified `extends Parent` clause.
- Conformance Pass 2 I/O spies `readFileSync` / `statSync` / `existsSync` / `readdirSync` after preparation, using PHP `impactFiles` that do not contain hierarchy clauses. The PHP-specific hierarchy I/O test covers the candidate-group path that the generic fixture does not enter.
- Pass 2 session isolation tests delete `composer.json` after prepare and resolve imports from session metadata.
- `entrySurface` Pass 2 spies `realpathSync`.
- Indexer test derives cross-file `OVERRIDES` from a fallback `EXTENDS`.

## Missing Tests

- **MT1.** Compact production sessions are not asserted to retain or reconstruct matching `HierarchyFact`s (range + resolved target) for fallback, imported, or qualified-name hierarchy relations. Current compact tests assert edges and steps only, and they do not call `getHierarchyFacts()`. This is the coverage gap for D1 / language-adapter’s matching-fact rule.

Previously missing Pass 2 hierarchy I/O coverage and non-compact qualified-name `getHierarchyFacts` assertions are no longer missing.

## Spec Dependency Chain

- `code-graph:language-adapter` → `code-graph:symbol-model` (`SymbolNode`, `Relation`, hierarchy edge semantics)
- Change spec `code-graph:php-language-adapter` → `code-graph:language-adapter`
- Downstream consumers of PHP hierarchy: indexer Pass 2, `ResolveSymbolReference` (via resolution steps), impact/hotspot traversal
- Consistency: unified phases, parser registration, Pass 2 session lookups, unique deterministic hierarchy, and import-provenance restriction are consistent. Compact sessions omitting in-memory hierarchy facts while keeping resolution steps **contradict** language-adapter’s matching hierarchy-fact rule.

## Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 40    |
| Requirements reviewed against this change | 12    |
| Conformant (change-relevant)              | 10    |
| Partial                                   | 2     |
| Discrepancies                             | 1     |
| Missing tests                             | 1     |

---

# Partial audit: code-graph:symbol-model

## Requirements Summary

Closed `SymbolKind` (`function`, `class`, `method`, `variable`, `type`, `interface`, `enum`, `property`). Closed relation types including `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`. Hierarchy semantics: `EXTENDS` type-to-type inheritance, `IMPLEMENTS` contract fulfillment, `OVERRIDES` method replacement. Adapters MAY normalize inheritance-adjacent constructs when the edge remains useful. File and symbol identities are workspace-prefixed and forward-slash normalized.

`FileNode.namespace` / `namespaceSeparator` are stored so a hydrated file still contributes qualified names. Both are absent when the file declares no namespace, and `namespaceSeparator` is present if and only if `namespace` is present. Shared lookups include simple-name and qualified-name access. Compact retained analysis must stay plain data. `HierarchyFact` is a language-adapter / reference-fact vocabulary item; this spec’s hierarchy rules are the persisted relation types.

## Implementation Status

**Traits as `SymbolKind.Type` — conformant.** `trait_declaration` maps to `SymbolKind.Type`. `isPhpClassLikeKind` accepts Class, Interface, Enum, and Type. This maps a PHP construct onto the closed enum.

**Relation vocabulary — conformant.** Fallback `extends` emits `EXTENDS`, `implements` emits `IMPLEMENTS`, trait use emits `USES_TYPE` with `hierarchyKind: 'trait'`. Cross-file `OVERRIDES` are derived by the indexer from those `EXTENDS`/`IMPLEMENTS` edges. No new relation type is introduced.

**Trait composition as `USES_TYPE` — conformant with the model’s MAY-normalize rule, with a vocabulary tension.** Symbol-model hierarchy semantics name `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`. Trait use is composition. Mapping it to `USES_TYPE` keeps the closed relation set and remains useful for impact (`USES_TYPE` is in `SYMBOL_TRAVERSAL_RELATION_TYPES`). The change spec explicitly keeps trait `USES_TYPE`. This is pre-existing PHP mapping, not a new contradiction introduced by unqualified fallback.

**Workspace-prefixed identities — conformant.** Hierarchy targets are `SymbolNode.id` values built from workspace-prefixed `filePath`. Tests register `ws:src/Parent.php` and `ws-a:` / `ws-b:` identities.

**Lookups — conformant.** Fallback uses a session-cached workspace → namespace surface → simple name map built from indexed symbols. Qualified names still use `session.findSymbolByQualifiedName`.

**Namespace-less hydration versus qualified-name map — conformant with this spec.** Symbol-model stores `namespace` so hydrated namespaced files still contribute qualified names. It does **not** require filling the qualified-name map when `namespace` is absent. `hydratePersistedFile` always stores compact analysis (language, symbols, optional namespace) and fills the qualified-name map only when `file.namespace` is present. Simple names such as `Parent` are never inserted. `registerAnalysis` uses the same namespace-present guard.

**OVERRIDES — conformant for the change’s stated path.** Same-file `addPhpOverrideRelationsFromState` still runs only when `localTarget` is present. Cross-file fallback `EXTENDS` relies on indexer derivation; the indexer test covers that.

**Compact analysis — conformant for retained session state.** Compact `registerAnalysis` keeps language, namespace, symbols, and drops own-file parser state (`toCrossFileParserState` keeps only `reExports` / `allExport` / `packageName`, none of which PHP hierarchy uses). Hierarchy of the caller still uses staged Pass 2 analysis (`typeInfos`, imports). Hydrated parents contribute symbols and compact analysis without another file’s Pass 1 parser state.

## Discrepancies

None against `code-graph:symbol-model` for the current PHP unqualified-hierarchy implementation.

Note (not counted): language-adapter hierarchy-evidence text lists `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`, while PHP trait composition persists `USES_TYPE`. Symbol-model allows that normalization. If a later change wants trait composition inside the named hierarchy triple, that would be a spec change, not a silent model extension.

Note (not counted): hydration of namespace-less files does not fill the qualified-name map. This spec does not require that fill. The change spec likewise treats `\Parent` as a global simple name, not a qualified-name identity.

## Test Coverage

- `extracts trait declarations as type` asserts `SymbolKind.Type`.
- Unqualified implements/trait tests assert `IMPLEMENTS` and trait `USES_TYPE`.
- Local hierarchy test covers `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`.
- Indexer fallback test asserts derived cross-file `OVERRIDES`.
- Hierarchy tests use workspace-prefixed file paths and symbol ids.
- `in-memory-index-session.spec.ts`: hydrated namespaced files fill the qualified-name map; a hydrated namespace-less PHP file stores compact analysis and `findSymbolByQualifiedName('Parent')` is undefined.
- Adapter test `extends \Parent` asserts `findSymbolByQualifiedName('Parent')` is undefined.

## Missing Tests

None required beyond existing coverage for the symbol-model obligations touched by this change. Trait-as-`Type`, the four relation types used by PHP hierarchy, namespaced hydration of the qualified-name map, and namespace-less hydration without map fill are tested.

## Spec Dependency Chain

- `code-graph:symbol-model` → `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`
- `code-graph:language-adapter` → `code-graph:symbol-model`
- `code-graph:graph-path-identity` → `code-graph:symbol-model`
- Change spec → `code-graph:symbol-model`
- Consistency: closed kinds/relations, workspace-prefixed ids, namespace co-occurrence, and namespace-less hydration without inventing qualified names are consistent with the change spec. Compact `HierarchyFact` omission is a language-adapter issue, not a symbol-model relation-vocabulary issue.

## Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 24    |
| Requirements reviewed against this change | 9     |
| Conformant (change-relevant)              | 9     |
| Partial                                   | 0     |
| Discrepancies                             | 0     |
| Missing tests                             | 0     |

---

# Partial audit: code-graph:workspace-integration

## Requirements Summary

File and symbol identities are `{workspace}:{relativePath}`. Drive letters are not workspace names. Pass 2 may resolve across workspaces only through the defined channels:

- relative imports stay in the same workspace
- package imports use manifest-backed entry surfaces; the imported name is never searched among the target workspace’s symbols
- a fully qualified name that a language declares as a symbol identity (example: a PHP class) resolves in any workspace through the exact qualified-name map

Canonical package resolution MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from uniqueness of a name.

An exact qualified-name lookup used by an import MUST NOT resolve to a symbol declared in a test file.

## Implementation Status

**Workspace-prefixed identities — conformant.** Hierarchy candidate grouping keys on `splitWorkspaceIdentity(filePath)?.workspace`. Lookup uses the caller workspace only. Drive-letter paths return null from `splitWorkspaceIdentity`, so they are not treated as workspace names.

**No cross-workspace short-name matching — conformant.** `lookupUniqueHierarchyCandidate` reads `byWorkspace.get(workspace)` only. Tests assert that `Parent` in `ws-a` does not satisfy `extends Parent` or `extends \Parent` in `ws-b`.

**`\Parent` is not treated as an any-workspace FQN — conformant with the change spec and compatible with workspace-integration if `\Parent` is a global simple name.** `resolveWrittenType` handles leading-backslash simple names before the qualified-name branch and never calls `findSymbolByQualifiedName('\Parent')` or `findSymbolByQualifiedName('Parent')`. Hydration fills the qualified-name map only when `file.namespace` is present, so a namespace-less `Parent` is not stored as a qualified-name identity. After analyzing a global `Parent`, `findSymbolByQualifiedName('Parent')` is undefined.

**FQN any-workspace rule preserved for real qualified names.** Names containing `\` other than a leading-backslash simple name still use `session.findSymbolByQualifiedName`, which is the any-workspace exact map required by workspace-integration. Same-workspace qualified-path tests exist; this batch did not find a dedicated PHP hierarchy test that a namespaced FQN in another workspace still resolves, but that is pre-existing FQN behaviour rather than the unqualified fallback.

**Package-import uniqueness prohibition — not violated by this fallback.** Unqualified hierarchy is same-workspace language lookup, not a package import of a short name across workspaces. PHP `use` of a qualified name still goes through the exact map / PSR-4 path. A short class name is not matched across workspaces without the qualified name.

**Test files — conformant for fallback candidates.** Hierarchy groups skip `category === 'test'`. Default `findSymbolByQualifiedName` does not search the test map.

**Change spec vs workspace-integration.** The PHP change spec states `\Parent` MUST NOT be resolved as an any-workspace qualified-name identity and MUST stay inside the caller workspace. That is a stricter language rule than workspace-integration’s FQN rule, and it does not authorize short-name matching across workspaces. No contradiction found.

## Discrepancies

None. The implementation’s same-workspace unique surface lookup does not create cross-workspace short-name edges. `\Parent` stays a same-workspace global simple name.

Residual reading risk (not counted as a discrepancy): workspace-integration says a PHP class FQN resolves in any workspace. A reader could treat `\Parent` as an FQN. The change spec and code reject that reading. Workspace-integration itself never says a leading-backslash simple name is an FQN. Current hydration and analysis also keep global `Parent` out of the qualified-name map, so even a mistaken FQN lookup of `Parent` would miss.

## Test Coverage

- `given Parent in ws-a, when a ws-b child extends Parent, then no EXTENDS crosses the workspace`
- `given a global Parent in ws-a, when a ws-b namespaced child extends \Parent, then no EXTENDS crosses the workspace`
- Same-namespace call test `does not match the same namespace in another workspace`
- Package-import language test: PHP qualified import crosses workspaces; a same short name elsewhere is not used
- Hierarchy tests use `ws:`, `ws-a:`, and `ws-b:` identities
- Test-category parent is not a fallback candidate; a test caller may still resolve to a unique non-test parent

## Missing Tests

None for the workspace-integration obligations touched by this change. Cross-workspace short-name isolation for both unqualified `Parent` and `\Parent` is tested.

## Spec Dependency Chain

- Change spec → `code-graph:workspace-integration`
- Workspace integration constrains indexer Pass 2, package registry, and PHP qualified-name / short-name boundaries
- Related but out of this batch: `code-graph:indexer`, `core:config`
- Consistency: same-workspace unique short-name hierarchy, no cross-workspace short-name match, and FQN any-workspace lookup for real qualified names are consistent. `\Parent` as a same-workspace global simple name does not contradict workspace-integration.

## Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 13    |
| Requirements reviewed against this change | 5     |
| Conformant (change-relevant)              | 5     |
| Partial                                   | 0     |
| Discrepancies                             | 0     |
| Missing tests                             | 0     |

---

# Partial audit: code-graph:graph-path-identity

## Requirements Summary

When a filesystem resolve becomes a graph key, identity, or relation target, consumers MUST use portable helpers: `toPortableGraphPath`, drive-letter/UNC/absolute detection, and `resolveGraphPath`. Workspace identities such as `core:src/a.ts` are not absolute filesystem paths. Drive-letter paths are not `workspace:path`. Helpers are pure and perform no I/O.

## Implementation Status

**Hierarchy resolution does not use filesystem paths as graph keys — conformant / not triggered.** Unqualified hierarchy resolves to `SymbolNode.id` values already stored on indexed symbols. Candidate grouping uses workspace-prefixed `filePath` strings from the session. No `path.resolve` result is turned into a hierarchy target.

**`splitWorkspaceIdentity` is used correctly.** Hierarchy grouping and caller workspace extraction go through `splitWorkspaceIdentity`, which refuses drive-letter paths. That matches “drive-letter paths MUST NOT be parsed as `workspace:path`.”

**PHP adapter still uses the portable helpers where filesystem paths become keys.** The adapter imports `resolveGraphPath`, `toPortableGraphPath`, `isAbsoluteGraphFilesystemPath`, and `splitWorkspaceIdentity`. Require/include and PSR-4 candidate construction are outside this change’s hierarchy fallback, and existing PHP tests cover portable require targets and PSR-4 directory storage.

**Change spec dependency.** PHP spec requires `resolveGraphPath` for require/include and absolute loader candidates. The unqualified-hierarchy change does not add a new filesystem-to-graph-key conversion.

## Discrepancies

None. Hierarchy fallback does not introduce a new filesystem identity path. Portable-helper obligations remain on the existing PHP require/PSR-4 paths.

## Test Coverage

- `split-workspace-identity.spec.ts` covers `toPortableGraphPath`, drive-letter/UNC detection, and `resolveGraphPath` workspace/Windows/UNC cases, including PHP-shaped paths.
- PHP adapter tests use `toPortableGraphPath` for require/include and Composer PSR-4 directories.
- Hierarchy tests use already-portable `ws:src/...` identities.

## Missing Tests

None required for this change. Hierarchy resolution never forms a graph key from a filesystem resolve, so a dedicated `resolveGraphPath` hierarchy test is not required by the current helper contract.

## Spec Dependency Chain

- `code-graph:graph-path-identity` → `code-graph:symbol-model`
- Change spec → `code-graph:graph-path-identity`
- PHP adapter uses the helpers for require/include and PSR-4; hierarchy uses workspace-prefixed symbol ids
- Consistency: the change spec’s portable-path dependency is unused by unqualified hierarchy and is not contradicted.

## Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 3     |
| Requirements reviewed against this change | 3     |
| Conformant (change-relevant)              | 3     |
| Partial                                   | 0     |
| Discrepancies                             | 0     |
| Missing tests                             | 0     |

---

## Change-spec vs dependency-spec consistency

Checked `code-graph:php-language-adapter` (change preview) against the four dependency specs:

| Topic                                                                                                                  | Result                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `analyzeFile` / `resolveImports` / `buildRelations`, parser registration                                               | Consistent with language-adapter                                                                                            |
| Pass 2 no filesystem I/O                                                                                               | Consistent; hierarchy candidate-group I/O is now tested                                                                     |
| Traits as `SymbolKind.Type`                                                                                            | Consistent with closed SymbolKind                                                                                           |
| `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`; trait `USES_TYPE`                                                              | Consistent with symbol-model closed relations and MAY-normalize                                                             |
| Import provenance kind `import` only for resolved matching class-like `use`                                            | Consistent with language-adapter imported-hierarchy provenance; fallback and no-`use` qualified-name hits are not imports   |
| Same-workspace unique short-name hierarchy; no cross-workspace short-name match                                        | Consistent with workspace-integration                                                                                       |
| `\Parent` as same-workspace global simple name, not any-workspace FQN                                                  | Consistent if `\Parent` is not an FQN; workspace-integration does not say otherwise                                         |
| Hydration stores compact analysis for namespace-less parents; qualified-name map filled only when namespace is present | Consistent with symbol-model (namespace absent ⇒ no qualified-name contribution required)                                   |
| Hierarchy keys are symbol ids, not filesystem paths                                                                    | Consistent with graph-path-identity                                                                                         |
| Compact sessions omit in-memory hierarchy facts and keep resolution steps                                              | **Contradicts language-adapter** requirements that every persisted hierarchy relation have a matching shared hierarchy fact |
| Non-compact no-`use` qualified-name edges have matching shared hierarchy evidence                                      | Consistent with language-adapter matching-fact rule; now asserted in tests                                                  |

Requested current-code checks:

| Check                                                                                                       | Current result                                                                       |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Import provenance kind `import` only for resolved matching class-like `use`                                 | Holds in `hierarchyClauseMetadata` / `resolveWrittenType`; tested                    |
| Fallback edges are unique same-workspace resolution, not imports                                            | Holds; tested                                                                        |
| Qualified-name identity hits are not imports                                                                | Holds; relation metadata and non-compact facts tested                                |
| Cross-workspace short-name / `\Parent` must not resolve                                                     | Holds; tested for `ws-a` / `ws-b`                                                    |
| Hydration of namespace-less files must not fill the qualified-name map unless a dependency spec requires it | Map is not filled; symbol-model does not require the fill; tested                    |
| Compact HierarchyFacts versus language-adapter after the follow-up                                          | Still a discrepancy; follow-up added non-compact qualified-name fact assertions only |

---

## Batch summary

| Spec                               | Requirements | Change-relevant reviewed | Discrepancies | Missing tests |
| ---------------------------------- | ------------ | ------------------------ | ------------- | ------------- |
| `code-graph:language-adapter`      | 40           | 12                       | 1             | 1             |
| `code-graph:symbol-model`          | 24           | 9                        | 0             | 0             |
| `code-graph:workspace-integration` | 13           | 5                        | 0             | 0             |
| `code-graph:graph-path-identity`   | 3            | 3                        | 0             | 0             |
| **Total**                          | **80**       | **29**                   | **1**         | **1**         |

**Discrepancy total: 1**
**Missing-test total: 1**

The PHP unqualified-hierarchy implementation is otherwise aligned with the four dependency specs: unified adapter phases, parser registration, Pass 2 session lookups, closed symbol/relation vocabulary, workspace-prefixed identities, no cross-workspace short-name matching, import provenance only on resolved matching class-like `use`, fallback and qualified-name hits not recorded as imports, namespace-less hydration without filling the qualified-name map, and no new filesystem graph keys. The follow-up closed the previous missing tests for hierarchy Pass 2 I/O and non-compact qualified-name hierarchy facts. The open issue is compact production indexing versus language-adapter’s matching hierarchy-fact rule, plus the remaining missing compact-session hierarchy-fact assertion.
