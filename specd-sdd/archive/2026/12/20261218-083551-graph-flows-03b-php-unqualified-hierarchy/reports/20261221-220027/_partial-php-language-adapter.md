# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit  
Merged spec source: `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter`  
Graph: current (`stale: false`, `lastIndexedAt: 2026-12-21T20:53:17.755Z`)  
Auditor stance: neither spec nor code is automatically right.  
Previous audit re-evaluated: `reports/20261221-204048/_partial-php-language-adapter.md` (findings not copied blindly).

This follow-up implemented:

- namespaced relative `Other\Base` looks up current-namespace prefix `App\Demo\Other\Base`
- non-compact `getHierarchyFacts` for no-use `Other\Base` and `\A\Base`
- Pass 2 hierarchy candidate groups filesystem spy
- `docs/code-graph/index.md` closing sentence restricted so a resolved matching class-like `use` still writes import provenance

## Requirements Summary

The merged spec defines **16** requirements. This change’s new behaviour is concentrated in:

- **Requirement: PHP unqualified and global hierarchy resolution**
- **Requirement: Single-pass AST traversal and cached namespace resolution** (session-cached hierarchy candidate groups)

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

Evidence: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`analyzeFile` ~1843–2011). Tests: parser-resource registration in `php-language-adapter.spec.ts`; PHP fixtures in `language-adapter-conformance.spec.ts`. Conformance “produces identical facts on repeated runs” compares symbols, call facts, and declarations, not the complete draft.

Gap: verify scenario “PHP analysis is static and reusable” still has no dedicated identical-draft assertion for namespace and complete draft facts (see Missing Tests).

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

Evidence: `extractNamespaceUse`, `resolveImports`, `preparePackages`, Composer scenario tests. Some verify scenarios that demand exact read/parse counts are only indirectly covered (see Missing Tests). Pre-existing / out of this follow-up per design.md.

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

This is the change’s core requirement. Current code matches the specified order, occupancy, qualified-path split, current-namespace prefix, and provenance split. The follow-up assertions now prove the namespaced relative lookup, no-`use` qualified-name facts, and Pass 2 I/O isolation.

**Resolution order** (`resolveWrittenType`, ~2812–2917):

1. Unqualified name with a matching class-like `use` (`ImportDeclarationKind.Named` + `localName`) occupies step 1 even when `importMap` has no target. Unresolved matching use returns no same-file target and no fallback.
2. Else same-file `infoByName`.
3. Else exactly one class-like candidate on the applicable surface in the caller workspace.

**Target selection** (`extractHierarchyRelationsFromState`): `importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId`.

**Class-like use occupancy:** `extractNamespaceUse` records simple, qualified, aliased, and grouped class-like uses, including clauses under `namespace_use_group`. `use function` / `use const` are skipped at declaration and clause level (`isPhpFunctionOrConstUse`).

**Leading-backslash `\Parent`:** handled before the unqualified branch. Same-file lookup only when the caller has no namespace. Otherwise unique lookup on the global surface (`''`). Does not consult `use` aliases. Nested `\A\Base` stays on the qualified-name path (`isPhpLeadingBackslashSimpleName` is false when a further `\` exists).

**Qualified-name path:** relative `Other\Base` and nested `\A\Base` use `findSymbolByQualifiedName`. If `written` starts with `\`, the leading `\` is stripped. Otherwise the first segment is rewritten through a matching import alias. If no alias matches and the caller declares a namespace, the relative name is prefixed: `class Child extends Other\Base` in `namespace App\Demo` looks up `App\Demo\Other\Base`. A namespace-less caller looks up `Other\Base`. The hit is stored in `qualifiedId`. `importedId` is reserved for a resolved matching class-like `use` of an unqualified name.

**Candidate groups** (`getOrBuildHierarchyCandidateGroups`):

- Cached once per session under `php-hierarchy-candidate-groups`.
- Includes namespaced files and the global surface (empty/missing namespace).
- Top-level class/interface/enum/trait (`SymbolKind.Type`); functions excluded.
- Test-category files excluded.
- Workspace-keyed; other workspaces do not count.
- Hydrated files: uses `analysis.symbols` or `session.findSymbolsByFile`. Hydration always stores compact analysis, including namespace-less parents.
- Does not require another file’s Pass 1 `typeInfos`. Compact `toCrossFileParserState` keeps only `reExports` / `allExport` / `packageName`, so PHP `typeInfos` are not retained for other files; fallback uses session symbols.
- Iterates `session.getAllFilePaths()` and session analysis/symbols only. No filesystem read.

**Provenance** (`hierarchyClauseMetadata`):

- Import provenance is stamped only when `importedId === targetId` and a clause range exists (`createImportedHierarchyMetadata`).
- Fallback edges set `precedence`, `reason` (`php-same-namespace` or `php-global-namespace`), optional `sourceRange`, and trait `hierarchyKind`. They do not set `importProvenance.kind = 'import'`.
- Qualified-name hits set `precedence` and optional `sourceRange` without import provenance.
- Non-compact `addRelations` projects matching `HierarchyFact`s with range and resolved logical parent. Compact sessions still record `extends:N` / `implements:N` / `trait:N` steps.

**Hydration:** `InMemoryIndexSession.hydratePersistedFile` always stores compact analysis. Qualified-name map is filled only when a namespace is present; `Parent` is not inserted as a qualified name. Incremental indexer hydrates unchanged files through this path, including persisted `namespace` when present.

**Follow-up re-evaluation vs 20261221-204048:**

- Namespaced `extends Other\Base` now asserts no edge to unprefixed `Other\Base` or decoy `App\Demo\Base`, then a second fixture indexes `App\Demo\Other\Base` and asserts the namespaced child targets that prefixed class.
- Global `extends Other\Base` and namespaced `extends \A\Base` now assert non-compact `getHierarchyFacts()` with range and absent `importProvenance`.
- Pass 2 filesystem spy around `buildRelations` for `class Child extends Parent` asserts `readFileSync` / `existsSync` / `realpathSync` were not called, the hierarchy edge is emitted, and adapter state `php-hierarchy-candidate-groups` exists.

Docs: `docs/code-graph/index.md` (“Imported hierarchy evidence”) now states the current-namespace prefix, keeps import provenance on a resolved matching class-like `use`, and restricts “not import provenance” to fallback and no-`use` qualified-name edges. Previous D3 (over-broad closing sentence) is closed. See D3 for a remaining Low wording issue on “same-workspace” applied to qualified-name edges.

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
- Hierarchy candidate groups are cached once, include the global surface, remain usable for hydrated namespace-less parents, and the new spy test covers no filesystem I/O.

Partial piece:

- After the index DFS, `extractSymbolsFromNode` still walks the file root and namespace bodies to emit symbols. The spec says `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, **symbol**, binding, call, and type extractors.

See Discrepancy D1. Pre-existing / out of this follow-up per design.md.

## Discrepancies

### D1 — Pass 1 still performs a separate symbol walk

**Severity:** Medium  
**Scope:** Pre-existing / out of this follow-up (design.md non-goal: remaining Pass 1 symbol walk after the AST index)  
**Requirement:** Single-pass AST traversal and cached namespace resolution

**Spec:** `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, **symbol**, binding, call, and type extractors.

**Code:** `analyzeFile` calls `buildAstKindIndex(root, PHP_INDEXED_KINDS)`, then `extractSymbolsFromNode(root, ...)`, which recursively walks namespace `compound_statement` bodies and class/interface/enum/trait bodies via `walkClassBody`. `extractPhpFileDescription(root, symbols)` also walks the root. `collectPhpScopeVariableWriteCounts(root, filePath)` is a second full walk, but the spec explicitly allows that walk once.

**Possibility A — implementation bug:** the remaining symbol walk violates the single-pass requirement. Symbol extraction should consume the already-built `AstKindIndex`.

**Possibility B — spec over-states current design:** the index already supplies namespace/use/require/binding/call/type buckets; the remaining symbol walk is declaration extraction with contracts and may have been intended as allowed. Verify scenario “PhpLanguageAdapter indexes AST in one pass…” asks that Pass 1 collect buckets without duplicate scope-write or require walks; it does not instrument symbol-walk count.

**Possibility C — both incomplete:** spec wording is stricter than the verify scenario, and tests never count AST walks.

**Re-evaluation vs 20261221-204048:** still present. Unchanged in current `analyzeFile`. This follow-up did not touch Pass 1 symbol extraction.

### D2 — Compact production indexing persists hierarchy steps, not `HierarchyFact` objects

**Severity:** Medium (dependency-chain)  
**Scope:** Pre-existing / out of this follow-up (design.md non-goal: compact `HierarchyFact` omission versus `language-adapter`)  
**Requirement:** PHP unqualified and global hierarchy resolution; language-adapter imported-hierarchy / capability rules

**Spec (language-adapter):** every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying the parser-derived range, resolution provenance, and resolved target. An adapter that advertises `hierarchy: true` SHALL emit shared hierarchy facts and ordered provenance steps.

**Spec (this PHP requirement):** on a non-compact session the fallback edge SHALL have matching shared hierarchy evidence with range and resolved target. Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence.

**Code:** `IndexCodeGraph` uses `InMemoryIndexSession({ compactMemory: true })`. Compact `addRelations` records steps and omits `HierarchyFact`s. `ReferenceFactsWrite` persists `steps`, not hierarchy facts. Resolver traversal uses steps. Non-compact unit tests observe `getHierarchyFacts()` for fallback and no-`use` qualified-name edges. Compact tests observe `getResolutionSteps()`.

**Possibility A — implementation/architecture bug vs language-adapter:** persisted fallback and qualified-name `EXTENDS` edges lack persisted `HierarchyFact` range/provenance.

**Possibility B — PHP spec is the intended compact contract:** steps are the persisted provenance; full facts are a non-compact session view. Language-adapter wording is broader than the compact indexer. The PHP change spec now states the compact/non-compact split explicitly.

**Possibility C — both:** PHP compact wording is satisfied; language-adapter “every persisted hierarchy relation” is not literally met by the store schema (`ReferenceFactsWrite` has no hierarchy-fact field).

**Re-evaluation vs 20261221-204048:** still present as a dependency-chain finding. The change’s PHP compact scenarios are implemented as written. This is not a regression of the new PHP compact requirement.

### D3 — Docs call no-`use` qualified-name edges “same-workspace resolution”

**Severity:** Low  
**Requirement:** PHP unqualified and global hierarchy resolution; docs consistency with imported hierarchy evidence and `workspace-integration`

**Docs (`docs/code-graph/index.md`, Imported hierarchy evidence):** after correctly stating the current-namespace prefix, that a no-`use` qualified-name hit is unique identity resolution, and that import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target, the next sentence says: “Fallback edges and no-`use` qualified-name edges are unique same-workspace resolution and are not import provenance.”

**Code / spec:** fallback lookup is same-workspace. Relative and nested leading-backslash hierarchy names stay on `session.findSymbolByQualifiedName`. `workspace-integration` says a fully qualified PHP class name resolves to that symbol in any workspace through the exact qualified-name map. The PHP requirement does not restrict the qualified-name path to the caller workspace.

**Possibility A — docs drift:** “same-workspace” was copied from the fallback rule onto qualified-name edges.

**Possibility B — docs intended a narrower reading:** “unique … resolution” is the intended claim, and “same-workspace” was meant only for fallback edges. The following sentence correctly restores import provenance for a resolved matching class-like `use`.

**Possibility C — both:** provenance wording is now accurate; the workspace scope of qualified-name edges is over-stated.

**Re-evaluation vs 20261221-204048:** previous D3 (blanket “not import provenance”) is closed. Current docs now keep import provenance on a resolved matching class-like `use`. The remaining issue is the new “same-workspace” grouping of qualified-name edges.

### D4 — Older non-GWT titles remain in touched test files

**Severity:** Low  
**Scope:** Pre-existing / out of this follow-up (design.md non-goal: rewriting older non-GWT titles except new cases added by this follow-up)  
**Requirement:** `default:_global/testing` Test naming

**Spec:** Test descriptions follow the pattern `"given <state>, when <action>, then <outcome>"` for behaviour tests.

**Code:** New hierarchy cases in `php-language-adapter.spec.ts` use given/when/then titles. Many older tests in the same file still use titles such as `extracts function definitions`, `parses use statement`, and `longest prefix wins`.

**Possibility A — test-style drift:** touched files still violate the global naming rule.

**Possibility B — global rule is aspirational for legacy tests:** the follow-up applied GWT only to new cases, as design.md allowed.

**Possibility C — both:** new cases comply; legacy titles remain.

**Re-evaluation vs 20261221-204048:** previous audit did not count this. It remains a global-spec discrepancy, marked out of this follow-up.

### Closed since previous audit (not remaining discrepancies)

- **Previous D3 (docs closing sentence over-generalized “not import provenance”):** closed. `docs/code-graph/index.md` now says import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target, that fallback and no-`use` qualified-name edges are not import provenance, and that a resolved matching class-like `use` still writes import provenance.
- **Previous missing test: namespaced `extends Other\Base` did not assert the qualified target:** closed for target selection. The test now proves the namespaced caller does not target unprefixed `Other\Base` or decoy `Base`, and that indexing `App\Demo\Other\Base` makes the namespaced child target that prefixed class.
- **Previous missing non-compact facts for no-`use` `Other\Base` / `\A\Base`:** closed for the global `Other\Base` edge and the `\A\Base` edge.
- **Previous missing Pass 2 hierarchy filesystem spy:** closed.

## Test Coverage

Focus scenarios for **PHP unqualified and global hierarchy resolution** are covered in `php-language-adapter.spec.ts` (`describe('unqualified and global hierarchy resolution')`):

| Verify scenario                                                                                                                                       | Coverage                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Unique same-namespace parent without use; not import; precedence/range; non-compact facts                                                             | Yes                                          |
| Unique implements + trait use                                                                                                                         | Yes                                          |
| Implements/trait resolve class-like candidate of another kind                                                                                         | Yes                                          |
| Unique enum candidate                                                                                                                                 | Yes                                          |
| Unique global parent, both files namespace-less                                                                                                       | Yes                                          |
| `\Parent` from namespaced caller; qualified map omits `Parent`; reason `php-global-namespace`                                                         | Yes                                          |
| `\Parent` ignores use alias of short name                                                                                                             | Yes                                          |
| Namespace-less caller, same-file `\Parent`                                                                                                            | Yes                                          |
| Namespaced same-file `Parent` does not satisfy `\Parent`                                                                                              | Yes                                          |
| Ambiguous same-surface / global names                                                                                                                 | Yes                                          |
| Zero candidates                                                                                                                                       | Yes                                          |
| Use import wins over unique same-surface declaration                                                                                                  | Yes                                          |
| Unresolved aliased use suppresses fallback                                                                                                            | Yes                                          |
| Unresolved simple `use Parent;` suppresses fallback                                                                                                   | Yes                                          |
| Unresolved grouped use suppresses fallback                                                                                                            | Yes                                          |
| Unresolved qualified `use Other\Ns\Parent;` suppresses fallback                                                                                       | Yes                                          |
| `use function` / `use const` do not occupy step 1                                                                                                     | Yes                                          |
| Same-file declaration keeps type map, one edge                                                                                                        | Yes                                          |
| Relative `Other\Base` stays on qualified path; namespaced caller looks up `App\Demo\Other\Base`; global caller emits edge with precedence/range/facts | Yes                                          |
| Nested `\A\Base` does not set import provenance; non-compact facts                                                                                    | Yes                                          |
| Resolved matching use still sets import provenance                                                                                                    | Yes                                          |
| Function homonym does not suppress class-like candidate                                                                                               | Yes                                          |
| Test-category files stay out; test caller may resolve non-test                                                                                        | Yes                                          |
| Same namespace in another workspace                                                                                                                   | Yes                                          |
| `\Parent` in another workspace                                                                                                                        | Yes                                          |
| Fallback still derives cross-file `OVERRIDES`                                                                                                         | Yes (`index-code-graph.spec.ts`)             |
| Hydrated parent with compact analysis, namespaced and global                                                                                          | Yes                                          |
| Incremental hydration of namespace-less parent, `extends Parent`                                                                                      | Yes (`index-code-graph-incremental.spec.ts`) |
| Incremental hydration of namespace-less parent, `extends \Parent`                                                                                     | Yes                                          |
| Compact session records fallback steps for same-namespace and `\Parent`                                                                               | Yes                                          |
| Hierarchy candidate groups cached once, include global surface, hydrated parent usable                                                                | Yes                                          |
| Pass 2 hierarchy candidate groups perform no filesystem I/O                                                                                           | Yes (added in this follow-up)                |

Supporting coverage:

- `in-memory-index-session.spec.ts`: hydrated namespace-less file stores compact analysis and does not fill the qualified-name map with `Parent`.
- Imported hierarchy provenance test still pairs imported `EXTENDS` with range and `kind: 'import'`.
- Nested `\A\Base` qualified resolution is also covered by the older “fully qualified parent” test.

Other requirements have substantial existing tests (Composer PSR-4, `$this`/promoted/same-namespace calls, loaders, Windows/UNC requires, member classification, symbol contracts, parser resources, namespace-group cache).

Docs check: `docs/code-graph/index.md` now matches the merged spec on occupancy, `\Parent`, current-namespace prefix, qualified-path stay, and the import-provenance split. `docs/code-graph/language-adapters.md` still points at that section and correctly says the fallback is not import provenance. D3 is the remaining docs wording issue.

## Missing Tests

1. **Prepare / nameless fallback “read exactly once and parsed exactly once”.** Tests delete `composer.json` after `prepare` and check PSR-4 results. The test titled “Prepare parses composer.json once…” asserts autoload/autoload-dev merge after deleting the manifest. It does not spy `readFileSync` / `JSON.parse` counts for named or nameless selected manifests. Verify scenarios “Prepare parses composer.json once” and “Nameless Composer fallback is also read and parsed once” remain uninstrumented. Pre-existing / out of this follow-up.

2. **Nameless Composer fallback is also read and parsed once.** No dedicated count assertion found. Own-PSR-4 fallback behaviour is otherwise tested. Pre-existing / out of this follow-up.

3. **PHP analysis is static and reusable.** Conformance asserts identical symbols, call facts, and declarations on repeated `analyzeFile` calls. No test analyzes identical `.php` content in equivalent sessions and asserts the complete draft, including namespace, imports, and bindings.

4. **Single-pass instrumentation.** No test proves Pass 1 does not run a second full-AST walk for symbols, or that require/scope-write walks happen once. Namespace-group and hierarchy-group cache tests exist; the single-pass half of that requirement does not. Pre-existing / out of this follow-up.

5. **Call-initialized bindings exclude array destructuring.** Spec: emit call-initialized binding facts only for `$var` local bindings with a single call initializer, excluding `[$a, $b] = ...` / `list(...)`. Tests cover never-reassigned `$x = helper()` and reassignment suppression. No PHP test writes destructuring assignment.

6. **Namespaced prefixed `extends Other\Base` omits provenance, range, and non-compact facts.** The follow-up now asserts the namespaced child targets `App\Demo\Other\Base`. That emitted no-`use` qualified-name edge is not asserted for absent `importProvenance`, hierarchy precedence, recorded source range, or matching `getHierarchyFacts()`. The requirement says those apply whenever a no-`use` qualified-name lookup emits a hierarchy edge. The verify scenario requires those facts only for the namespace-less caller, which is covered. Implementation currently writes qualified-name metadata without import provenance, so this is a coverage hole rather than an observed product bug.

Not counted as missing: conformance tests already cover PHP parser resources; `resolveToPath` “never returns a file that is not indexed” covers the absolute-path prohibition for that facet; unresolved qualified `use`, incremental `\Parent`, qualified-name non-import provenance, namespaced current-namespace prefix target selection, global `Other\Base` / `\A\Base` facts, and the Pass 2 hierarchy filesystem spy are now covered.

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
- Hierarchy capability requires shared facts/steps: PHP emits Pass 1 same-file facts and Pass 2 fallback/qualified-name steps; non-compact sessions also materialize those `HierarchyFact`s. Compact production persistence is steps-only (D2).
- Language-adapter says each built-in adapter’s hierarchy rules belong in its specific spec. The new PHP unqualified/global rules live in this spec. Consistent.
- Language-adapter `prepare` “each manifest of a workspace MUST be read at most once” aligns with the PHP single-read/single-parse rule. Implementation caches by `codeRoot`; tests do not count reads.
- Language-adapter: imported hierarchy evidence SHALL follow the same rule that every persisted hierarchy relation MUST have one matching shared hierarchy reference fact. Compact production indexing does not persist those facts (D2).

### Consistency with `code-graph:symbol-model`

- `FileNode.namespace` / `namespaceSeparator` exist so hydrated files contribute qualified names. Hydration stores compact analysis even when namespace is absent, which this change needs for global-surface candidates. Consistent.
- Hierarchy facts carry optional `sourceRange` and `importProvenance.kind: 'import'`. Fallback and no-`use` qualified-name facts omit import provenance. Consistent with the PHP fallback and group-10 provenance rules.
- Qualified-name map is an exact identity map. Spec forbids storing namespace-less `Parent` there; hydration and `registerAnalysis` only fill the map when a namespace exists. Consistent.
- `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` remain the persisted hierarchy vocabulary. Trait use is `USES_TYPE` with `hierarchyKind: 'trait'`. Consistent with existing PHP hierarchy modelling.

### Consistency with `code-graph:workspace-integration`

- File/symbol identities remain `{workspace}:{relative}`.
- Unqualified/global hierarchy lookup is same-workspace only. Tests cover `ws-a` vs `ws-b`. Consistent.
- Exact qualified-name map may resolve across workspaces. Relative `Other\Base` and nested `\A\Base` stay on that map. `\Parent` is specified as same-workspace global simple name, not any-workspace qualified identity. Implementation uses workspace-keyed candidate groups for `\Parent`. Consistent.
- Docs currently describe no-`use` qualified-name edges as same-workspace resolution (D3), which is narrower than this dependency.
- Test-category symbols are excluded from fallback candidates. Consistent with “test files are never package entries” spirit; hierarchy fallback is same-workspace, not package import.

### Consistency with `code-graph:graph-path-identity`

- Require/include and absolute loader candidates use `resolveGraphPath` / portable `/` form. PSR-4 prepared directories are stored portably. Unqualified hierarchy resolution uses symbol ids, not filesystem paths. No conflict.

### Consistency with `default:_global/*`

- Adapter remains infrastructure; session hydration remains application. No layer inversion observed in the audited files.
- Tests are Vitest `.spec.ts` under mirrored `test/`. Incremental/index tests use temp dirs. Older non-GWT titles remain (D4).
- Docs under `docs/code-graph/` were updated for the fallback rule, current-namespace prefix, and import-provenance split. D3 is a remaining wording issue inside those docs, not a directory-structure violation.
- No change-spec contradiction with global architecture, conventions, eslint, or docs directory contracts was found beyond D3/D4.

### Internal merged-spec consistency

- New unqualified/global requirement aligns with existing “same-namespace calls” rules (unique same-workspace surface, test exclusion, use-import precedence) while remaining hierarchy-specific.
- “Session-cached hierarchy candidate groups” aligns with hydration of namespace-less parents.
- Compact vs non-compact evidence split is explicit in the PHP spec and narrower than language-adapter (D2).
- Group-10 provenance rule (“Import provenance kind `import` SHALL be set only when a matching class-like `use` resolved to that hierarchy target”) is consistent with implementation, tests, and the imported-hierarchy requirement.
- Current-namespace prefix for relative `Other\Base` is now explicit in the merged spec, implementation, tests, and docs.

## Summary counts

| Metric               | Count |
| -------------------- | ----- |
| Requirements audited | 16    |
| Implemented          | 15    |
| Partial              | 1     |
| Missing              | 0     |
| Discrepancies        | 4     |
| Missing tests        | 6     |

Notes on counts:

- Partial = requirement 16 (single-pass symbol walk). Pre-existing / out of this follow-up.
- Discrepancies = D1, D2, D3, D4. D1, D2, and D4 are pre-existing / out of this follow-up. D3 is a remaining Low docs wording issue after the previous over-broad provenance sentence was fixed.
- Missing tests = the six items in **Missing Tests**. Items 1, 2, and 4 are pre-existing / out of this follow-up.
- The change’s focus requirement (unqualified/global hierarchy, use occupancy, function/const exclusion, non-import fallback and qualified-name metadata, namespace-less hydration, session-cached candidate groups, current-namespace prefix, group-10 provenance split) is implemented and tested for the follow-up scenarios. Remaining gaps are Pass 1 symbol-walk vs single-pass wording, compact vs language-adapter hierarchy-fact persistence, one docs “same-workspace” over-statement, older non-GWT titles, and older Composer/single-pass/determinism/destructuring holes plus the namespaced prefixed `Other\Base` metadata/facts assertion.
