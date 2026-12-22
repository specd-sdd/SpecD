# Partial audit: code-graph dependency specs

Change: `graph-flows-03b-php-unqualified-hierarchy` (`20261218-083551-graph-flows-03b-php-unqualified-hierarchy`)
Mode: change audit of direct dependency specs (not modified by the change)
Change spec in scope for contradiction checks: `code-graph:php-language-adapter` (previewed via `changes spec-preview`)
Graph: current (`stale: false`, `lastIndexedAt: 2026-12-21T18:24:06.566Z`)
Neither spec nor code is treated as automatically correct.

Assigned specs:

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`

Primary implementation surfaces inspected after graph search/impact:

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/src/application/use-cases/index-code-graph.ts`
- `packages/code-graph/src/infrastructure/tree-sitter/reference-fact-helpers.ts`
- `packages/code-graph/src/domain/services/split-workspace-identity.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`

---

## code-graph:language-adapter

### Requirements Summary

This spec defines the shared `LanguageAdapter` port: required core (`languages`, `extensions`, `resolutionManifests`, `analyzeFile`, `resolveImports`, `buildRelations`), optional facets, parser-owned resource registration, parser-authoritative facts, Pass 2 without filesystem metadata I/O, hierarchy extraction (`EXTENDS` / `IMPLEMENTS` / `OVERRIDES`), and hierarchy-evidence consistency with shared facts and provenance steps.

Change-relevant obligations:

- `analyzeFile` / `resolveImports` / `buildRelations` remain the only built-in contract.
- Parser resources are registered inside `analyzeFile` immediately after parse and before traversal.
- Hierarchy relations are emitted only for deterministically resolvable targets.
- Imported hierarchy relations keep one matching shared hierarchy fact with parser range, provenance, and resolved target.
- Pass 2 consumes session data and performs no metadata filesystem I/O.
- Adapters advertising `hierarchy: true` emit shared hierarchy facts and ordered provenance steps consistent with persisted hierarchy relations.
- Built-in adapter specialization: PHP-specific behaviour lives in `code-graph:php-language-adapter` and must not weaken shared safety.

### Implementation Status

**Unified contract — conformant.** `PhpLanguageAdapter` implements `analyzeFile`, `resolveImports`, and `buildRelations`. Hierarchy fallback runs in `buildRelations` via `extractHierarchyRelationsFromState` → `resolveWrittenType`.

**Parser-owned resource registration — conformant in code.** `analyzeFile` parses, then immediately calls `context.session.parserResources.register(sgRoot)` before `sgRoot.root()` / AST indexing.

```1848:1854:packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts
    this.prepareResolutionMetadata(context)
    ensureLanguagesRegistered()
    const sgRoot = parse('php', content)
    // Register the parsed root in the session's parser resource scope for epoch lifecycle management.
    context.session.parserResources.register(sgRoot)
    const root = sgRoot.root()
    const astIndex = buildAstKindIndex(root, PHP_INDEXED_KINDS)
```

**Pass 2 no filesystem I/O — conformant for the hierarchy path.** `getOrBuildHierarchyCandidateGroups` walks `session.getAllFilePaths()`, `getAnalysis`, `getFileCategory`, and session symbols. Graph impact of that method lists session lookups and `splitWorkspaceIdentity`, not filesystem helpers. The PHP adapter source has no `readFile` / `existsSync` / `realpathSync` calls. Composer I/O stays in Pass 1 `prepareResolutionMetadata` / `packageResolution.prepare`.

**Hierarchy extraction — mostly conformant.** Unqualified and leading-backslash names resolve in the PHP-specified order: matching class-like `use`, same-file type, unique same-workspace class-like candidate. Zero or many candidates emit no edge. Unresolved matching class-like `use` does not fall through. `use function` / `use const` are omitted from `analysis.imports` and do not occupy step 1. Relative names with `\` stay on `findSymbolByQualifiedName`. Fallback edges carry precedence, optional `sourceRange`, and reason `php-same-namespace` or `php-global-namespace`, and do not set `importProvenance.kind: 'import'`.

**Hierarchy evidence — partial.** Non-compact sessions project matching `HierarchyFact`s from Pass 2 `session.addRelations` for `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE`. Production indexing constructs `new InMemoryIndexSession({ compactMemory: true })`. Compact mode still records resolution steps (`extends:0`, `implements:0`, `trait:0`) but skips `HierarchyFact` retention. Pass 1 `buildHierarchyReferenceFacts` only records same-file unqualified parents and omits `sourceRange`. Cross-file imported and fallback parents are completed in Pass 2.

**Capability flag — conformant.** PHP advertises `hierarchy: true`.

### Discrepancies

**D1 — Compact production indexing persists PHP fallback hierarchy relations without retaining matching shared hierarchy facts**

- Spec (`language-adapter` Requirement: Parser-authoritative structural fact extraction): every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying the parser-derived range, resolution provenance, and resolved target.
- Spec (`language-adapter` Requirement: Hierarchy evidence consistency): an adapter that advertises `hierarchy: true` SHALL emit shared hierarchy facts and ordered provenance steps consistent with persisted hierarchy relations.
- Code: `IndexCodeGraph` uses `compactMemory: true`. `InMemoryIndexSession.addRelations` records hierarchy resolution steps in compact mode and writes `HierarchyFact`s only when `compactMemory` is false. Pass 1 PHP descriptors cover only same-file unqualified parents and do not carry clause ranges. Production persist writes steps, not hierarchy facts.
- Change spec (`php-language-adapter`): “On a non-compact session the fallback edge SHALL have matching shared hierarchy evidence… Compact indexing SHALL still record the hierarchy resolution step.”
- Interpretation A (code/change spec right, language-adapter incomplete): compact indexing is a memory bound; resolver traversal uses persisted steps (`ResolveSymbolReference` walks resolution steps, not `HierarchyFact` objects). Language-adapter should carve out compact sessions.
- Interpretation B (language-adapter right, code/change spec wrong): compact production still persists hierarchy relations, so matching facts with range and target are required. Compact tests currently assert steps only.
- Neither side is automatically right. This is a live contradiction between the dependency spec and the change’s documented compact behaviour.

No other language-adapter discrepancy was found for the PHP unqualified-hierarchy path: unique-candidate conservatism, no guessed unresolved targets, parser-derived clause ranges, and Pass 2 session-only lookup all match the shared contract.

### Test Coverage

- Parser registration: `php-language-adapter.spec.ts` registers `SgRoot` into `session.parserResources` and closes the epoch.
- Non-compact fallback `EXTENDS` asserts matching hierarchy facts, `sourceRange`, and absence of import provenance.
- Non-compact implements/trait fallback asserts matching facts.
- Imported `extends Base` asserts `sourceRange` and `importProvenance`.
- Compact sessions assert fallback edges and hierarchy resolution steps.
- Pass 2 session isolation tests delete `composer.json` after prepare and resolve imports from session metadata.
- `entrySurface` Pass 2 spies `realpathSync`.
- Indexer test derives cross-file `OVERRIDES` from a fallback `EXTENDS`.

### Missing Tests

- **MT1.** Language-adapter scenario “Registration happens right after parsing and before traversal” is not asserted for PHP. The existing test checks registration after `analyzeFile` returns, not order versus first traversal.
- **MT2.** Language-adapter scenarios “An adapter keeps nothing after analysis” and throw-during-traversal release are not covered by a PHP test that throws after parse.
- **MT3.** No PHP test spies filesystem APIs around Pass 2 unqualified/global hierarchy `buildRelations`. Import/entrySurface I/O tests do not cover the new hierarchy candidate-group path.
- **MT4.** Compact production sessions are not asserted to retain or reconstruct matching `HierarchyFact`s (range + resolved target) for fallback hierarchy relations. Current compact tests assert steps only.

### Spec Dependency Chain

- `code-graph:language-adapter` → `code-graph:symbol-model` (`SymbolNode`, `Relation`, hierarchy edge semantics)
- Change spec `code-graph:php-language-adapter` → `code-graph:language-adapter`
- Downstream consumers of PHP hierarchy: indexer Pass 2, `ResolveSymbolReference` (via resolution steps), impact/hotspot traversal

### Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 40    |
| Requirements reviewed against this change | 12    |
| Conformant (change-relevant)              | 10    |
| Partial                                   | 2     |
| Discrepancies                             | 1     |
| Missing tests                             | 4     |

---

## code-graph:symbol-model

### Requirements Summary

Closed `SymbolKind` (`function`, `class`, `method`, `variable`, `type`, `interface`, `enum`, `property`). Closed relation types including `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`. Hierarchy semantics: `EXTENDS` type-to-type inheritance, `IMPLEMENTS` contract fulfillment, `OVERRIDES` method replacement. Adapters MAY normalize inheritance-adjacent constructs when the edge remains useful. File and symbol identities are workspace-prefixed and forward-slash normalized. Shared lookups include simple-name and qualified-name access. Compact retained analysis must stay plain data.

### Implementation Status

**Traits as `SymbolKind.Type` — conformant.** `trait_declaration` calls `addSymbol(..., SymbolKind.Type, ...)`. `isPhpClassLikeKind` accepts Class, Interface, Enum, and Type. This maps a PHP construct onto the closed enum; it does not add a kind.

**Relation vocabulary — conformant.** Fallback `extends` emits `EXTENDS`, `implements` emits `IMPLEMENTS`, trait use emits `USES_TYPE` with `hierarchyKind: 'trait'`. Cross-file `OVERRIDES` are derived by the indexer from those `EXTENDS`/`IMPLEMENTS` edges. No new relation type is introduced.

**Trait composition as `USES_TYPE` — conformant with the model’s MAY-normalize rule, with a vocabulary tension.** Symbol-model hierarchy semantics name `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`. Trait use is composition, not interface fulfillment. Mapping it to `USES_TYPE` keeps the closed relation set and remains useful for impact (`USES_TYPE` is in `SYMBOL_TRAVERSAL_RELATION_TYPES`). Language-adapter hierarchy extraction lists `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` and also allows normalizing inheritance-adjacent constructs. The change spec explicitly keeps trait `USES_TYPE`. This is pre-existing PHP mapping, not a new contradiction introduced by unqualified fallback.

**Workspace-prefixed identities — conformant.** Hierarchy targets are `SymbolNode.id` values built from workspace-prefixed `filePath`. Tests register `ws:src/Parent.php` and `ws-a:` / `ws-b:` identities.

**Lookups — conformant.** Fallback uses a session-cached workspace → namespace surface → simple name map built from indexed symbols, not a new persisted identity scheme. Qualified names still use `session.findSymbolByQualifiedName`.

**OVERRIDES — conformant for the change’s stated path.** Same-file `addPhpOverrideRelationsFromState` still runs only when `localTarget` is present. Cross-file fallback `EXTENDS` relies on indexer derivation; the indexer test covers that.

### Discrepancies

None against `code-graph:symbol-model` for the current PHP unqualified-hierarchy implementation.

Note (not counted): language-adapter hierarchy-evidence text lists `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`, while PHP trait composition persists `USES_TYPE`. Symbol-model allows that normalization. If a later change wants trait composition inside the named hierarchy triple, that would be a spec change, not a silent model extension.

### Test Coverage

- `extracts trait declarations as type` asserts `SymbolKind.Type`.
- Unqualified implements/trait tests assert `IMPLEMENTS` and trait `USES_TYPE`.
- Local hierarchy test covers `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`.
- Indexer fallback test asserts derived cross-file `OVERRIDES`.
- Hierarchy tests use workspace-prefixed file paths and symbol ids.

### Missing Tests

None required beyond existing coverage for the symbol-model obligations touched by this change. Trait-as-`Type` and the four relation types used by PHP hierarchy are tested.

### Spec Dependency Chain

- `code-graph:symbol-model` → `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`
- `code-graph:language-adapter` → `code-graph:symbol-model`
- `code-graph:graph-path-identity` → `code-graph:symbol-model`
- Change spec → `code-graph:symbol-model`

### Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 24    |
| Requirements reviewed against this change | 8     |
| Conformant (change-relevant)              | 8     |
| Partial                                   | 0     |
| Discrepancies                             | 0     |
| Missing tests                             | 0     |

---

## code-graph:workspace-integration

### Requirements Summary

File and symbol identities are `{workspace}:{relativePath}`. Drive letters are not workspace names. Pass 2 may resolve across workspaces only through the defined channels:

- relative imports stay in the same workspace
- package imports use manifest-backed entry surfaces; the imported name is never searched among the target workspace’s symbols
- a fully qualified name that a language declares as a symbol identity (example: a PHP class) resolves in any workspace through the exact qualified-name map

Canonical package resolution MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match inside the target workspace, or from uniqueness of a name.

### Implementation Status

**Workspace-prefixed identities — conformant.** Hierarchy candidate grouping keys on `splitWorkspaceIdentity(filePath)?.workspace`. Lookup uses the caller workspace only. Drive-letter paths return null from `splitWorkspaceIdentity`, so they are not treated as workspace names.

**No cross-workspace short-name matching — conformant.** `lookupUniqueHierarchyCandidate` reads `byWorkspace.get(workspace)` only. Tests assert that `Parent` in `ws-a` does not satisfy `extends Parent` or `extends \Parent` in `ws-b`.

**`\Parent` is not treated as an any-workspace FQN — conformant with the change spec and compatible with workspace-integration if `\Parent` is a global simple name.** `resolveWrittenType` handles leading-backslash simple names before the qualified-name branch and never calls `findSymbolByQualifiedName('\Parent')` or `findSymbolByQualifiedName('Parent')`. Hydration fills the qualified-name map only when `file.namespace` is present, so a namespace-less `Parent` is not stored as a qualified-name identity.

**FQN any-workspace rule preserved for real qualified names.** Names containing `\` other than a leading-backslash simple name still use `session.findSymbolByQualifiedName`, which is the any-workspace exact map required by workspace-integration.

**Package-import uniqueness prohibition — not violated by this fallback.** Unqualified hierarchy is same-workspace language lookup, not a package import of a short name across workspaces. PHP `use` of a qualified name still goes through the exact map / PSR-4 path.

**Change spec vs workspace-integration.** The PHP change spec states `\Parent` MUST NOT be resolved as an any-workspace qualified-name identity and MUST stay inside the caller workspace. That is a stricter language rule than workspace-integration’s FQN rule, and it does not authorize short-name matching across workspaces. No contradiction found.

### Discrepancies

None. The implementation’s same-workspace unique surface lookup does not create cross-workspace short-name edges. `\Parent` stays a same-workspace global simple name.

Residual reading risk (not counted as a discrepancy): workspace-integration says a PHP class FQN resolves in any workspace. A reader could treat `\Parent` as an FQN. The change spec and code reject that reading. Workspace-integration itself never says a leading-backslash simple name is an FQN.

### Test Coverage

- `given Parent in ws-a, when a ws-b child extends Parent, then no EXTENDS crosses the workspace`
- `given a global Parent in ws-a, when a ws-b namespaced child extends \Parent, then no EXTENDS crosses the workspace`
- Same-namespace call test `does not match the same namespace in another workspace`
- Package-import language test: PHP qualified import crosses workspaces; a same short name elsewhere is not used
- Hierarchy tests use `ws:`, `ws-a:`, and `ws-b:` identities

### Missing Tests

None for the workspace-integration obligations touched by this change. Cross-workspace short-name isolation for both unqualified `Parent` and `\Parent` is tested.

### Spec Dependency Chain

- Change spec → `code-graph:workspace-integration`
- Workspace integration constrains indexer Pass 2, package registry, and PHP qualified-name / short-name boundaries
- Related but out of this batch: `code-graph:indexer`, `core:config`

### Summary counts

| Metric                                    | Count |
| ----------------------------------------- | ----- |
| Requirements in spec                      | 13    |
| Requirements reviewed against this change | 5     |
| Conformant (change-relevant)              | 5     |
| Partial                                   | 0     |
| Discrepancies                             | 0     |
| Missing tests                             | 0     |

---

## code-graph:graph-path-identity

### Requirements Summary

When a filesystem resolve becomes a graph key, identity, or relation target, consumers MUST use portable helpers: `toPortableGraphPath`, drive-letter/UNC/absolute detection, and `resolveGraphPath`. Workspace identities such as `core:src/a.ts` are not absolute filesystem paths. Drive-letter paths are not `workspace:path`. Helpers are pure and perform no I/O.

### Implementation Status

**Hierarchy resolution does not use filesystem paths as graph keys — conformant / not triggered.** Unqualified hierarchy resolves to `SymbolNode.id` values already stored on indexed symbols. Candidate grouping uses workspace-prefixed `filePath` strings from the session. No `path.resolve` result is turned into a hierarchy target.

**`splitWorkspaceIdentity` is used correctly.** Hierarchy grouping and caller workspace extraction go through `splitWorkspaceIdentity`, which refuses drive-letter paths. That matches “drive-letter paths MUST NOT be parsed as `workspace:path`.”

**PHP adapter still uses the portable helpers where filesystem paths become keys.** The adapter imports `resolveGraphPath`, `toPortableGraphPath`, `isAbsoluteGraphFilesystemPath`, and `splitWorkspaceIdentity`. Require/include and PSR-4 candidate construction are outside this change’s hierarchy fallback, and existing PHP tests cover portable require targets and PSR-4 directory storage.

**Change spec dependency.** PHP spec requires `resolveGraphPath` for require/include and absolute loader candidates. The unqualified-hierarchy change does not add a new filesystem-to-graph-key conversion.

### Discrepancies

None. Hierarchy fallback does not introduce a new filesystem identity path. Portable-helper obligations remain on the existing PHP require/PSR-4 paths.

### Test Coverage

- `split-workspace-identity.spec.ts` covers `toPortableGraphPath`, drive-letter/UNC detection, and `resolveGraphPath` workspace/Windows/UNC cases, including PHP-shaped paths.
- PHP adapter tests use `toPortableGraphPath` for require/include and Composer PSR-4 directories.
- Hierarchy tests use already-portable `ws:src/...` identities.

### Missing Tests

None required for this change. Hierarchy resolution never forms a graph key from a filesystem resolve, so a dedicated `resolveGraphPath` hierarchy test is not required by the current helper contract.

### Spec Dependency Chain

- `code-graph:graph-path-identity` → `code-graph:symbol-model`
- Change spec → `code-graph:graph-path-identity`
- PHP adapter uses the helpers for require/include and PSR-4; hierarchy uses workspace-prefixed symbol ids

### Summary counts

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

| Topic                                                                           | Result                                                                                                                      |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `analyzeFile` / `resolveImports` / `buildRelations`, parser registration        | Consistent with language-adapter                                                                                            |
| Pass 2 no filesystem I/O                                                        | Consistent                                                                                                                  |
| Traits as `SymbolKind.Type`                                                     | Consistent with closed SymbolKind                                                                                           |
| `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`; trait `USES_TYPE`                       | Consistent with symbol-model closed relations and MAY-normalize                                                             |
| Same-workspace unique short-name hierarchy; no cross-workspace short-name match | Consistent with workspace-integration                                                                                       |
| `\Parent` as same-workspace global simple name, not any-workspace FQN           | Consistent if `\Parent` is not an FQN; workspace-integration does not say otherwise                                         |
| Hierarchy keys are symbol ids, not filesystem paths                             | Consistent with graph-path-identity                                                                                         |
| Compact sessions omit in-memory hierarchy facts and keep resolution steps       | **Contradicts language-adapter** requirements that every persisted hierarchy relation have a matching shared hierarchy fact |

---

## Batch summary

| Spec                               | Requirements | Change-relevant reviewed | Discrepancies | Missing tests |
| ---------------------------------- | ------------ | ------------------------ | ------------- | ------------- |
| `code-graph:language-adapter`      | 40           | 12                       | 1             | 4             |
| `code-graph:symbol-model`          | 24           | 8                        | 0             | 0             |
| `code-graph:workspace-integration` | 13           | 5                        | 0             | 0             |
| `code-graph:graph-path-identity`   | 3            | 3                        | 0             | 0             |
| **Total**                          | **80**       | **28**                   | **1**         | **4**         |

**Discrepancy total: 1**
**Missing-test total: 4**

The PHP unqualified-hierarchy implementation is otherwise aligned with the four dependency specs: unified adapter phases, parser registration, Pass 2 session lookups, closed symbol/relation vocabulary, workspace-prefixed identities, no cross-workspace short-name matching, and no new filesystem graph keys. The open issue is compact production indexing versus language-adapter’s matching hierarchy-fact rule, plus missing tests for parser-registration order, throw-release, hierarchy Pass 2 I/O, and compact-session hierarchy facts.
