# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit  
Merged spec source: `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter`  
Graph: current (`stale: false`, `lastIndexedAt: 2026-12-21T19:15:30.762Z`)  
Auditor stance: neither spec nor code is automatically right.  
Previous audit re-evaluated: `reports/20261221-194745/_partial-php-language-adapter.md` (findings not copied blindly).

## Requirements Summary

The merged spec defines **16** requirements. This change’s new behaviour is concentrated in:

- **Requirement: PHP unqualified and global hierarchy resolution**
- **Requirement: Single-pass AST traversal and cached namespace resolution** (new bullet: session-cached hierarchy candidate groups)

The remaining 14 requirements are the pre-existing PHP adapter contract and were audited against the same implementation and tests.

| #   | Requirement                                                       | Status      |
| --- | ----------------------------------------------------------------- | ----------- |
| 1   | Supported files and deterministic analysis                        | Implemented |
| 2   | PHP parser-authoritative structural extraction                    | Implemented |
| 3   | Declaration extraction and ranges                                 | Implemented |
| 4   | PHP logical identity and declaring owners                         | Implemented |
| 5   | Namespaces, use aliases, and Composer resolution                  | Implemented |
| 6   | Resolution manifests                                              | Implemented |
| 7   | Static and framework dependency facts                             | Implemented |
| 8   | Scoped bindings, calls, types, and construction                   | Implemented |
| 9   | PHP enclosing this, promoted properties, and same-namespace calls | Implemented |
| 10  | PHP caller containment and declaration classification             | Implemented |
| 11  | PHP hierarchy and provenance evidence                             | Implemented |
| 12  | PHP unqualified and global hierarchy resolution                   | Implemented |
| 13  | Public surface and capability truthfulness                        | Implemented |
| 14  | Bounded PHP member classification and compact state               | Implemented |
| 15  | PHP symbol contracts and file descriptions                        | Implemented |
| 16  | Single-pass AST traversal and cached namespace resolution         | Partial     |

## Implementation Status

### 1. Supported files and deterministic analysis — Implemented

`PhpLanguageAdapter.extensions()` maps `.php` → `php`. `analyzeFile` parses once with `parse('php', content)`, registers `sgRoot` in `session.parserResources` immediately after parse and before `buildAstKindIndex` / traversal, and returns a serializable `FileAnalysisDraft` (namespace, symbols, imports, binding/call facts, reference facts, compact `parserState` with `typeInfos`, `requireRelations`, `dynamicLoaders`). Adapter instance fields hold only facet objects. Parser objects are not stored on the adapter or in adapter session state.

Evidence: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`analyzeFile` ~1843–2011). Tests: parser-resource registration in `php-language-adapter.spec.ts`; PHP fixtures in `language-adapter-conformance.spec.ts`.

Gap: verify scenario “PHP analysis is static and reusable” has no dedicated identical-draft assertion (see Missing Tests).

### 2. PHP parser-authoritative structural extraction — Implemented

Declaration bodies, hierarchy clauses, calls, requires, and loader facts are taken from parser nodes / `AstKindIndex`. Framework rules run after call nodes are established. Unresolved loaders emit no guessed relation. Imported hierarchy edges carry clause range and import provenance. Lookalike comment/string/heredoc tests exist.

Evidence: `collectPhpTypeInfo`, `extractHierarchyRelationsFromState`, lookalike tests, unresolved-loader tests, imported-hierarchy provenance test.

### 3. Declaration extraction and ranges — Implemented

Functions, classes, interfaces, traits (`SymbolKind.Type`), enums, methods, properties, class constants, and enum cases (`SymbolKind.Property`) are extracted with construct range and `selectionRange`. Missing selection nodes omit the symbol (`addSymbol` returns undefined without `selectionNode`).

Evidence: `extractSymbolsFromNode`, declaration-range tests, property/enum-case tests.

### 4. PHP logical identity and declaring owners — Implemented

Members use the declaring class-like owner. Same-name methods on different owners stay distinct, including compact same-line declarations. Identities remain case-preserving.

Evidence: owner-qualification tests, compact same-line method test, property `parentId` tests.

### 5. Namespaces, use aliases, and Composer resolution — Implemented

Class-like `use` aliases become namespace-scoped local bindings, not public exports or hierarchy edges. `packageResolution` (`ecosystem: 'composer'`) and `qualifiedNameResolution` are present. `inspectComposerManifest` parses one content string; `readComposerManifest` caches by `codeRoot` on the session. `findPackageManifest` reads and inspects each candidate once during the bounded walk. PSR-4 merge keeps `autoload` dirs before `autoload-dev`. Pass 2 `resolveToPath` / own-PSR-4 fallback read session maps and return indexed ids only. Unresolved imports produce diagnostics; no `import:package` step. Own-PSR-4 fallback is skipped when `packageEntryFiles` reports `ambiguous-package`.

Evidence: `extractNamespaceUse`, `resolveImports`, `preparePackages`, Composer scenario tests. Some verify scenarios that demand exact read/parse counts are only indirectly covered (see Missing Tests).

### 6. Resolution manifests — Implemented

`resolutionManifests()` returns `['composer.json']`. Tested.

### 7. Static and framework dependency facts — Implemented

Literal require/include resolve through `resolveGraphPath`. Variable/concatenated requires are dropped. Framework loaders stay scoped. Windows drive and UNC require tests exist. PSR-4 prepared directories are stored with `toPortableGraphPath`.

### 8. Scoped bindings, calls, types, and construction — Implemented

Facts cover aliases, `$this`/`self`/`static`/`parent`, `new`, typed members, and framework bindings. Runtime container lookups do not guess.

### 9. PHP enclosing this, promoted properties, and same-namespace calls — Implemented

`$this` binds on class/trait/enum, not interface. Unique child method required. Promoted properties require one class-like type. Same-namespace short names use a separate class-like vs function candidate set, skip tests, skip qualified spellings, and record `phpQualifiedName`. Extensive scenario tests exist under `describe('enclosing this, promoted properties, and same-namespace calls')`.

### 10. PHP caller containment and declaration classification — Implemented

Callers are innermost function/method. Locals, parameters, and closures are not logical declarations. Classification tests exist.

### 11. PHP hierarchy and provenance evidence — Implemented

`EXTENDS` / `IMPLEMENTS` / trait `USES_TYPE` / same-file `OVERRIDES` are emitted. Trait adaptation with `{` is skipped. Namespace `use` is not treated as trait use. Cross-file overrides are derived later from hierarchy edges.

### 12. PHP unqualified and global hierarchy resolution — Implemented

This is the change’s core requirement. Current code matches the specified order, occupancy, qualified-path split, and provenance split. Group-10 provenance split is implemented and tested.

**Resolution order** (`resolveWrittenType`, ~2812–2917):

1. Unqualified name with a matching class-like `use` (`ImportDeclarationKind.Named` + `localName`) occupies step 1 even when `importMap` has no target. Unresolved matching use returns no same-file target and no fallback.
2. Else same-file `infoByName`.
3. Else exactly one class-like candidate on the applicable surface in the caller workspace.

**Target selection** (`extractHierarchyRelationsFromState`): `importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId`.

**Class-like use occupancy:** `extractNamespaceUse` records simple, qualified, aliased, and grouped class-like uses, including clauses under `namespace_use_group`. `use function` / `use const` are skipped at declaration and clause level (`isPhpFunctionOrConstUse`).

**Leading-backslash `\Parent`:** handled before the unqualified branch. Same-file lookup only when the caller has no namespace. Otherwise unique lookup on the global surface (`''`). Does not consult `use` aliases. Nested `\A\Base` stays on the qualified-name path (`isPhpLeadingBackslashSimpleName` is false when a further `\` exists).

**Qualified-name path:** relative `Other\Base` and nested `\A\Base` use `findSymbolByQualifiedName`. `importedId` is reserved for a resolved matching class-like `use` of an unqualified name. A no-`use` qualified-name hit is returned as `qualifiedId`.

**Candidate groups** (`getOrBuildHierarchyCandidateGroups`):

- Cached once per session under `php-hierarchy-candidate-groups`.
- Includes namespaced files and the global surface (empty/missing namespace).
- Top-level class/interface/enum/trait (`SymbolKind.Type`); functions excluded.
- Test-category files excluded.
- Workspace-keyed; other workspaces do not count.
- Hydrated files: uses `analysis.symbols` or `session.findSymbolsByFile`. Hydration always stores compact analysis, including namespace-less parents.
- Does not require another file’s Pass 1 `typeInfos`. Compact `toCrossFileParserState` keeps only `reExports` / `allExport` / `packageName`, so PHP `typeInfos` are not retained for other files; fallback uses session symbols.

**Provenance** (`hierarchyClauseMetadata`):

- Import provenance is stamped only when `importedId === targetId` and a clause range exists (`createImportedHierarchyMetadata`).
- Fallback edges set `precedence`, `reason` (`php-same-namespace` or `php-global-namespace`), optional `sourceRange`, and trait `hierarchyKind`. They do not set `importProvenance.kind = 'import'`.
- Qualified-name hits set `precedence` and optional `sourceRange` without import provenance.
- Non-compact `addRelations` projects matching `HierarchyFact`s with range and resolved logical parent. Compact sessions still record `extends:N` / `implements:N` / `trait:N` steps.

**Hydration:** `InMemoryIndexSession.hydratePersistedFile` always stores compact analysis. Qualified-name map is filled only when a namespace is present; `Parent` is not inserted as a qualified name. Incremental indexer hydrates unchanged files through this path, including persisted `namespace` when present (`index-code-graph.ts` ~2044–2063 and ~1122).

**Group-10 provenance split — current status:** implemented. Previous D2 (qualified-name hits labelled as import provenance) is closed. `resolveWrittenType` no longer stores a qualified-name-map hit in `importedId`. Tests now assert `importProvenance` is undefined for `extends Other\Base` and `extends \A\Base`.

Docs: `docs/code-graph/index.md` (“Imported hierarchy evidence”) and `docs/code-graph/language-adapters.md` describe the same fallback, occupancy, function/const exclusion, qualified-path stay, and non-import provenance. See D3 for one over-broad docs sentence.

### 13. Public surface and capability truthfulness — Implemented

`capabilities()` reports `hierarchy: true`, `publicBindings: false`, `buildContext: false`. Use aliases are local bindings only.

### 14. Bounded PHP member classification and compact state — Implemented

Direct members are associated from the owner declaration list. Nested/anonymous members stay with their owner. `__construct` remains a constructor; `static_modifier` proves static dispatch. Parser state has no `scopes` collection and does not retain routine body text. Large-class visit-count tests exist.

### 15. PHP symbol contracts and file descriptions — Implemented

Header PHPDoc, `@return` / `@throws` supplements, nullable/union return terminals, throw-vs-construct replacement, and call-initialized `$var` bindings are implemented and tested. Array-destructuring exclusion is specified; no dedicated PHP test was found (see Missing Tests).

### 16. Single-pass AST traversal and cached namespace resolution — Partial

Implemented pieces:

- Pass 1 builds one `AstKindIndex` over `PHP_INDEXED_KINDS`.
- Namespace, use, require, binding, call, and type extractors consume that index.
- `collectPhpScopeVariableWriteCounts` and require extraction each run once per file.
- Binding extraction uses indexed maps (`symbolByNameAndLine`, declaration-index `find`).
- `sameNamespaceRelations` caches namespace groups in `php-namespace-symbol-groups`.
- Hierarchy candidate groups are cached once, include the global surface, and remain usable for hydrated namespace-less parents.

Partial piece:

- After the index DFS, `extractSymbolsFromNode` still walks the file root and namespace bodies to emit symbols. The spec says `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, **symbol**, binding, call, and type extractors.

See Discrepancy D1.

## Discrepancies

### D1 — Pass 1 still performs a separate symbol walk

**Severity:** Medium  
**Requirement:** Single-pass AST traversal and cached namespace resolution

**Spec:** `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, **symbol**, binding, call, and type extractors.

**Code:** `analyzeFile` calls `buildAstKindIndex(root, PHP_INDEXED_KINDS)`, then `extractSymbolsFromNode(root, ...)`, which recursively walks namespace `compound_statement` bodies and class/interface/enum/trait bodies via `walkClassBody`. `extractPhpFileDescription(root, symbols)` also walks the root. `collectPhpScopeVariableWriteCounts(root, filePath)` is a second full walk, but the spec explicitly allows that walk once.

**Possibility A — implementation bug:** the remaining symbol walk violates the single-pass requirement. Symbol extraction should consume the already-built `AstKindIndex`.

**Possibility B — spec over-states current design:** the index already supplies namespace/use/require/binding/call/type buckets; the remaining symbol walk is declaration extraction with contracts and may have been intended as allowed. Verify scenario “PhpLanguageAdapter indexes AST in one pass…” asks that Pass 1 collect buckets without duplicate scope-write or require walks; it does not instrument symbol-walk count.

**Possibility C — both incomplete:** spec wording is stricter than the verify scenario, and tests never count AST walks.

**Re-evaluation vs 20261221-194745:** still present. Unchanged in current `analyzeFile`.

### D2 — Compact production indexing persists hierarchy steps, not `HierarchyFact` objects

**Severity:** Medium (dependency-chain)  
**Requirement:** PHP unqualified and global hierarchy resolution; language-adapter imported-hierarchy / capability rules

**Spec (language-adapter):** every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying the parser-derived range, resolution provenance, and resolved target. An adapter that advertises `hierarchy: true` SHALL emit shared hierarchy facts and ordered provenance steps.

**Spec (this PHP requirement):** on a non-compact session the fallback edge SHALL have matching shared hierarchy evidence with range and resolved target. Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence.

**Code:** `IndexCodeGraph` uses `InMemoryIndexSession({ compactMemory: true })`. Compact `addRelations` records steps and omits `HierarchyFact`s. `ReferenceFactsWrite` persists `steps`, not hierarchy facts. Resolver traversal uses steps. Non-compact unit tests observe `getHierarchyFacts()` for fallback edges. Compact tests observe `getResolutionSteps()`.

**Possibility A — implementation/architecture bug vs language-adapter:** persisted fallback `EXTENDS` edges lack persisted `HierarchyFact` range/provenance.

**Possibility B — PHP spec is the intended compact contract:** steps are the persisted provenance; full facts are a non-compact session view. Language-adapter wording is broader than the compact indexer. The PHP change spec now states the compact/non-compact split explicitly.

**Possibility C — both:** PHP compact wording is satisfied; language-adapter “every persisted hierarchy relation” is not literally met by the store schema (`ReferenceFactsWrite` has no hierarchy-fact field).

**Re-evaluation vs 20261221-194745:** still present as a dependency-chain finding. The change’s PHP compact scenarios are implemented as written. This is not a regression of the new PHP compact requirement.

### D3 — Docs sentence over-generalizes “not import provenance”

**Severity:** Low  
**Requirement:** PHP unqualified and global hierarchy resolution; docs consistency with imported hierarchy evidence

**Docs (`docs/code-graph/index.md`, Imported hierarchy evidence):** after correctly stating that a no-`use` qualified-name hit is not import provenance, and that import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target, the next sentences say: “The resulting `EXTENDS`, `IMPLEMENTS`, or trait `USES_TYPE` edge is unique same-workspace resolution. It is not import provenance.”

**Code / spec:** a resolved matching class-like `use` still sets import provenance. The imported-hierarchy test asserts `kind: 'import'`. Fallback and no-`use` qualified-name edges do not.

**Possibility A — docs drift:** the last two sentences were meant to describe only the fallback / no-`use` qualified-name cases, but they read as a blanket rule for every resulting hierarchy edge.

**Possibility B — docs intended a narrower reading:** “the resulting edge” refers only to the immediately preceding fallback/`Other\Base`/`\A\Base` cases. The earlier paragraph still describes imported hierarchy provenance.

**Possibility C — both:** the fallback paragraph is accurate, and the closing sentences are easy to misread against the imported-hierarchy paragraph above.

**Re-evaluation vs 20261221-194745:** previous D4 said no material docs contradiction. Current docs now mention qualified-name provenance correctly, but the closing sentences introduce a new over-broad claim. Previous D2 (code stamping import provenance on qualified-name hits) is closed in code and tests.

### Closed since previous audit (not remaining discrepancies)

- **Previous D2 (qualified-name hierarchy edges labelled as import provenance):** closed. `importedId` / `qualifiedId` are split; `hierarchyClauseMetadata` stamps import provenance only for `importedId`. Tests cover `Other\Base` and `\A\Base`.
- **Previous missing tests for unresolved qualified `use`, incremental `\Parent` hydration, and qualified-name non-import provenance:** now present.

## Test Coverage

Focus scenarios for **PHP unqualified and global hierarchy resolution** are covered in `php-language-adapter.spec.ts` (`describe('unqualified and global hierarchy resolution')`):

| Verify scenario                                                                               | Coverage                                     |
| --------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Unique same-namespace parent without use; not import; precedence/range; non-compact facts     | Yes                                          |
| Unique implements + trait use                                                                 | Yes                                          |
| Implements/trait resolve class-like candidate of another kind                                 | Yes                                          |
| Unique enum candidate                                                                         | Yes                                          |
| Unique global parent, both files namespace-less                                               | Yes                                          |
| `\Parent` from namespaced caller; qualified map omits `Parent`; reason `php-global-namespace` | Yes                                          |
| `\Parent` ignores use alias of short name                                                     | Yes                                          |
| Namespace-less caller, same-file `\Parent`                                                    | Yes                                          |
| Namespaced same-file `Parent` does not satisfy `\Parent`                                      | Yes                                          |
| Ambiguous same-surface / global names                                                         | Yes                                          |
| Zero candidates                                                                               | Yes                                          |
| Use import wins over unique same-surface declaration                                          | Yes                                          |
| Unresolved aliased use suppresses fallback                                                    | Yes                                          |
| Unresolved simple `use Parent;` suppresses fallback                                           | Yes                                          |
| Unresolved grouped use suppresses fallback                                                    | Yes                                          |
| Unresolved qualified `use Other\Ns\Parent;` suppresses fallback                               | Yes (added since previous audit)             |
| `use function` / `use const` do not occupy step 1                                             | Yes                                          |
| Same-file declaration keeps type map, one edge                                                | Yes                                          |
| Relative `Other\Base` stays on qualified path; no import provenance                           | Partial (see Missing Tests)                  |
| Nested `\A\Base` does not set import provenance                                               | Yes                                          |
| Resolved matching use still sets import provenance                                            | Yes                                          |
| Function homonym does not suppress class-like candidate                                       | Yes                                          |
| Test-category files stay out; test caller may resolve non-test                                | Yes                                          |
| Same namespace in another workspace                                                           | Yes                                          |
| `\Parent` in another workspace                                                                | Yes                                          |
| Fallback still derives cross-file `OVERRIDES`                                                 | Yes (`index-code-graph.spec.ts`)             |
| Hydrated parent with compact analysis, namespaced and global                                  | Yes                                          |
| Incremental hydration of namespace-less parent, `extends Parent`                              | Yes (`index-code-graph-incremental.spec.ts`) |
| Incremental hydration of namespace-less parent, `extends \Parent`                             | Yes (added since previous audit)             |
| Compact session records fallback steps for same-namespace and `\Parent`                       | Yes                                          |
| Hierarchy candidate groups cached once, include global surface, hydrated parent usable        | Yes                                          |

Supporting coverage:

- `in-memory-index-session.spec.ts`: hydrated namespace-less file stores compact analysis and does not fill the qualified-name map with `Parent`.
- Imported hierarchy provenance test still pairs imported `EXTENDS` with range and `kind: 'import'`.
- Nested `\A\Base` qualified resolution is also covered by the older “fully qualified parent” test.

Other requirements have substantial existing tests (Composer PSR-4, `$this`/promoted/same-namespace calls, loaders, Windows/UNC requires, member classification, symbol contracts, parser resources, namespace-group cache).

## Missing Tests

1. **Prepare / nameless fallback “read exactly once and parsed exactly once”.** Tests delete `composer.json` after `prepare` and check PSR-4 results. They do not spy `readFileSync` / `JSON.parse` counts for named or nameless selected manifests. Verify scenarios “Prepare parses composer.json once” and “Nameless Composer fallback is also read and parsed once” remain uninstrumented.

2. **Nameless Composer fallback is also read and parsed once.** No dedicated count assertion found. Own-PSR-4 fallback behaviour is otherwise tested.

3. **PHP analysis is static and reusable.** No test analyzes identical `.php` content in equivalent sessions and asserts deterministic drafts.

4. **Single-pass instrumentation.** No test proves Pass 1 does not run a second full-AST walk for symbols, or that require/scope-write walks happen once. Namespace-group and hierarchy-group cache tests exist; the single-pass half of that requirement does not.

5. **Call-initialized bindings exclude array destructuring.** Spec: emit call-initialized binding facts only for `$var` local bindings with a single call initializer, excluding `[$a, $b] = ...` / `list(...)`. Tests cover never-reassigned `$x = helper()` and reassignment suppression. No PHP test writes destructuring assignment.

6. **Namespaced `extends Other\Base` does not assert the qualified target.** The namespaced half of the relative-qualified test only asserts the same-surface decoy `Base` is not chosen and that no import provenance is set. It does not assert that an `EXTENDS` edge exists or which qualified name was looked up. Implementation prefixes a relative qualified name with the caller namespace (`App\Demo\Other\Base`), so a namespaced caller in `App\Demo` does not hit `Other\Base`. The global-namespace half of the same test does assert the `Other\Base` target, precedence, range, and absent import provenance. If the verify scenario intends a namespaced caller to resolve to namespace `Other`, the test would currently pass without that edge. If the scenario intends PHP relative-name semantics, the namespaced half is an incomplete assertion rather than a product bug.

Not counted as missing: conformance tests already cover PHP parser resources; `resolveToPath` “never returns a file that is not indexed” covers the absolute-path prohibition for that facet; unresolved qualified `use`, incremental `\Parent`, and qualified-name non-import provenance are now covered.

## Spec Dependency Chain

Direct dependencies of `code-graph:php-language-adapter`:

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`

Project context: `default:_global/*` (architecture, conventions, testing, docs, eslint, and related globals).

### Consistency with `code-graph:language-adapter`

- Parser-resource registration immediately after parse: consistent.
- Parser-authoritative extraction; no guessed unresolved targets: consistent.
- Hierarchy capability requires shared facts/steps: PHP emits Pass 1 same-file facts and Pass 2 fallback steps; non-compact sessions also materialize fallback `HierarchyFact`s. Compact production persistence is steps-only (D2).
- Language-adapter says each built-in adapter’s hierarchy rules belong in its specific spec. The new PHP unqualified/global rules live in this spec. Consistent.
- Language-adapter `prepare` “each manifest of a workspace MUST be read at most once” aligns with the PHP single-read/single-parse rule. Implementation caches by `codeRoot`; tests do not count reads.

### Consistency with `code-graph:symbol-model`

- `FileNode.namespace` / `namespaceSeparator` exist so hydrated files contribute qualified names. Hydration stores compact analysis even when namespace is absent, which this change needs for global-surface candidates. Consistent.
- Hierarchy facts carry optional `sourceRange` and `importProvenance.kind: 'import'`. Fallback and no-`use` qualified-name facts omit import provenance. Consistent with the PHP fallback and group-10 provenance rules.
- Qualified-name map is an exact identity map. Spec forbids storing namespace-less `Parent` there; hydration and `registerAnalysis` only fill the map when a namespace exists. Consistent.
- `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` remain the persisted hierarchy vocabulary. Trait use is `USES_TYPE` with `hierarchyKind: 'trait'`. Consistent with existing PHP hierarchy modelling.

### Consistency with `code-graph:workspace-integration`

- File/symbol identities remain `{workspace}:{relative}`.
- Unqualified/global hierarchy lookup is same-workspace only. Tests cover `ws-a` vs `ws-b`. Consistent.
- Exact qualified-name map may resolve across workspaces; `\Parent` is specified as same-workspace global simple name, not any-workspace qualified identity. Implementation uses workspace-keyed candidate groups for `\Parent`. Consistent.
- Test-category symbols are excluded from fallback candidates. Consistent with “test files are never package entries” spirit; hierarchy fallback is same-workspace, not package import.

### Consistency with `code-graph:graph-path-identity`

- Require/include and absolute loader candidates use `resolveGraphPath` / portable `/` form. PSR-4 prepared directories are stored portably. Unqualified hierarchy resolution uses symbol ids, not filesystem paths. No conflict.

### Consistency with `default:_global/*`

- Adapter remains infrastructure; session hydration remains application. No layer inversion observed in the audited files.
- Tests are Vitest `.spec.ts` under mirrored `test/`. Incremental/index tests use temp dirs.
- Docs under `docs/code-graph/` were updated for the fallback rule. D3 is a wording issue inside those docs, not a directory-structure violation.
- No change-spec contradiction with global architecture, conventions, testing, or docs contracts was found.

### Internal merged-spec consistency

- New unqualified/global requirement aligns with existing “same-namespace calls” rules (unique same-workspace surface, test exclusion, use-import precedence) while remaining hierarchy-specific.
- “Session-cached hierarchy candidate groups” aligns with hydration of namespace-less parents.
- Compact vs non-compact evidence split is explicit in the PHP spec and narrower than language-adapter (D2).
- Group-10 provenance rule (“Import provenance kind `import` SHALL be set only when a matching class-like `use` resolved to that hierarchy target”) is now consistent with implementation and with the imported-hierarchy requirement.

## Summary counts

| Metric               | Count |
| -------------------- | ----- |
| Requirements audited | 16    |
| Implemented          | 15    |
| Partial              | 1     |
| Missing              | 0     |
| Discrepancies        | 3     |
| Missing tests        | 6     |

Notes on counts:

- Partial = requirement 16 (single-pass symbol walk).
- Discrepancies = D1, D2, D3. Closed previous D2 is not counted.
- Missing tests = the six items in **Missing Tests**.
- The change’s focus requirement (unqualified/global hierarchy, use occupancy, function/const exclusion, non-import fallback and qualified-name metadata, namespace-less hydration, session-cached candidate groups, group-10 provenance split) is implemented and mostly tested. Remaining gaps are Pass 1 symbol-walk vs single-pass wording, compact vs language-adapter hierarchy-fact persistence, one over-broad docs sentence, and older Composer/single-pass/determinism/destructuring/namespaced-`Other\Base` assertion holes.
