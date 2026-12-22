# Specs compliance report

Change: `graph-flows-03b-php-unqualified-hierarchy`
Mode: change
Timestamp: 20261221-220027
Graph: current

## Scope

- Change spec: `code-graph:php-language-adapter`
- Direct dependencies: `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`
- Project-wide globals and `core:config`

## Aggregated counts

| Batch                                        | Discrepancies | Missing tests |
| -------------------------------------------- | ------------: | ------------: |
| php-language-adapter                         |             4 |             6 |
| code-graph deps                              |             1 |             1 |
| globals and config                           |      8 unique |             0 |
| **Total (not de-duplicated across batches)** |        **13** |         **7** |

The compact hierarchy-fact finding is reported in both the PHP adapter batch (D2) and the language-adapter batch (D1). The docs “same-workspace” wording is reported in both the PHP adapter batch (D3) and the globals batch (D8). Non-GWT titles are reported in both the PHP adapter batch (D4) and the globals batch (D1).

## Change-focus result

The PHP unqualified/global hierarchy requirement is implemented: class-like `use` occupancy, function/const exclusion, current-namespace prefix for namespaced `Other\Base`, non-import fallback and no-`use` qualified-name metadata, non-compact facts for global `Other\Base` and `\A\Base`, namespace-less hydration, session-cached candidate groups, and Pass 2 hierarchy filesystem isolation match the merged change spec. Previous fifth-audit items (docs provenance sentence, relative lookup tests, non-compact facts, Pass 2 I/O spy) are closed. Remaining findings are one new Low/Medium docs wording issue that groups no-`use` qualified-name edges with same-workspace fallback, plus pre-existing contract tensions and global testing leftovers.

## Detailed Findings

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

# Partial audit: global specs and config

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Change path: `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals and `core:config` against this change's current implementation surface.  
Neither spec nor code is treated as source of truth. Each discrepancy records both interpretations.

## Scope and evidence

Assigned specs:

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/eslint`
- `default:_global/cross-platform`
- `default:_global/error-handling-conventions`
- `default:_global/logging`
- `default:_global/spec-layout`
- `default:_global/continuous-integration`
- `core:config`

Scoped files (current disk, uncommitted):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`

Graph freshness:

- `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1`, `fingerprintMismatch: false`, `contentFresh: true`.
- Working tree is dirty. Graph workspace reasons still say `VCS_UNMODIFIED`. Current graph search line numbers match disk: `hydratePersistedFile` 278, `hierarchyClauseMetadata` 2735, `resolveWrittenType` 2812, `extractNamespaceUse` 3643, `registerAnalysis` 364, `findSymbolByQualifiedName` 641.
- Coverage warning: `file-too-large` count 3. Indexed languages: javascript, typescript. PHP sources are not graph-indexed; PHP behaviour was checked through the TypeScript adapter, tests, and docs.

CLI loads:

- `specs show <id> --format text` succeeded for the ten live assigned specs, including `core:config`.
- `specs show default:_global/spec-layout --format text` failed: `Spec 'default:_global/spec-layout' not found`. `specs list` shows ten `default:_global/*` specs and no `spec-layout`. The live `specs/_global/` tree has no `spec-layout/` directory. Archive deltas exist under `specd-sdd/archive/2026/09/20260923-132206-retire-spec-layout/`.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format text` loaded the merged change spec.

Graph anchors:

- `InMemoryIndexSession.hydratePersistedFile` at `in-memory-index-session.ts:278`
- `PhpLanguageAdapter.hierarchyClauseMetadata` at `php-language-adapter.ts:2735`
- `PhpLanguageAdapter.resolveWrittenType` at `php-language-adapter.ts:2812`
- `PhpLanguageAdapter.extractNamespaceUse` at `php-language-adapter.ts:3643`
- `graph impact --file code-graph:src/application/use-cases/in-memory-index-session.ts --direction dependencies` listed domain types and `in-memory-parser-resource-scope.ts`. Direct session imports are domain plus the same-folder parser scope. No `infrastructure/` import on the session file.
- `qualifiedNameSymbolMap` is a `Map<string, string>` keyed by `namespace + separator + simple name` with no workspace prefix (`in-memory-index-session.ts:154`, `:327`, `:470`).

Checks run:

- ESLint on the seven TypeScript surface files, including `make-mock-spec-repository.ts`: exit 0, no diagnostics.
- Vitest on the four scoped test files: 4 files, 216 tests passed (macOS host only). Previous globals audit at `20261221-204048` recorded 215.
- `@specd/code-graph` `tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
- `.github/workflows/ci.yml` still matrices macos/ubuntu/windows and runs `pnpm build`, `pnpm typecheck`, then `pnpm test`. This change does not edit the workflow. Windows and Ubuntu were not run in this audit.
- `git diff` of the four test files and helper: every newly added `it(...)` title uses `given <state>, when <action>, then <outcome>`.

Re-evaluation versus the previous globals audit (`20261221-204048`):

- Leftover non-GWT titles remain in all four touched test files. Counts are unchanged except `php-language-adapter.spec.ts` now has 173 titles (was 172) after one added GWT test.
- Indexer tmpdir tests, `as unknown as` casts, Windows path literals, generic `Error` in `registerAnalysis`, `makeListResult` missing return type, and mock `/tmp` still apply to files this change touched.
- `make-mock-spec-repository.ts` is now in the assigned file list. The rewrite introduced `configPath: '/tmp'`. `makeListResult` still has no return type; that omission predates this change (`HEAD` already exported it without a return annotation).
- Namespace-less hydration docs remain present and accurate.
- Latest `docs/code-graph/index.md` closing-sentence rewrite is **not** fully accurate: it now calls no-`use` qualified-name hierarchy edges "unique same-workspace resolution". Qualified-name lookup is identity lookup on a session-wide map, and the PHP adapter spec says an exact qualified-name match in any workspace is the target.

This is not a full-repo audit of every global requirement. Requirements that this change surface can violate are scored. Unrelated global requirements are marked not applicable.

---

# Partial audit: default:\_global/architecture

## Requirements Summary

- Packages with business logic keep `domain` / `application` / `infrastructure`. Inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- Session/run state stays on the indexing session. Use cases receive dependencies via constructor; no module-level singleton.
- Public barrels do not gain concrete adapter exports.

## Implementation Status

- PHP unqualified/global hierarchy fallback lives in `PhpLanguageAdapter` under `infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2812.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `application/use-cases/`. The session file imports domain types and `InMemoryParserResourceScope` from the same application folder. No `infrastructure/` import.
- The adapter imports `IndexSession` from domain, not from application. The adapter file has no `application/` import.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

## Discrepancies

None introduced by this change against architecture layering.

Note (pre-existing spec drift, not introduced here): the architecture requirement text still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout.

## Test Coverage

Layering is enforced by existing ESLint `no-restricted-imports`. Adapter tests and session tests exercise infrastructure and application separately. No new architecture-specific test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- This change spec depends on `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, and `code-graph:graph-path-identity`. Those package specs inherit this global.

## Summary counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/conventions

## Requirements Summary

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Domain/application errors extend `SpecdError`.
- Private backing fields use underscore prefix where they back getters.
- Immutability preference on domain values.

## Implementation Status

- Surface source files are kebab-case. Tests use `.spec.ts` under `test/` mirroring `src/`. Helper `make-mock-spec-repository.ts` is kebab-case under `test/helpers/`.
- No `export default`, no `: any` / `as any`, no `@ts-ignore` / `@ts-expect-error` in the two source files or the mock helper.
- New helpers and methods on the PHP adapter and `hydratePersistedFile` have explicit return types. `hydratePersistedFile` is a public method with `: void`.
- `PhpLanguageAdapter` and `InMemoryIndexSession` are named exports.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError`, which extends `SpecdError`.
- New candidate-group types use `readonly` maps and arrays.
- `makeMockSpecRepository` has an explicit return type. `makeListResult` does not.

## Discrepancies

1. **Application generic `Error` (pre-existing in a modified file).**  
   `InMemoryIndexSession.registerAnalysis` throws `new Error(...)` when the file was not registered first (`in-memory-index-session.ts:367`). JSDoc documents `@throws Error`.
   - If conventions/error-handling are right: application code must throw a `SpecdError` subclass with a machine-readable code.
   - If the code is right: this is an unexpected programmer-contract failure, which error-handling allows to remain a generic `Error`.  
     The change did not introduce this throw. It remains in a file this change edits.

2. **Exported test helper without explicit return type.**  
   `makeListResult` is exported from `make-mock-spec-repository.ts:34` with no return type annotation. The new PHP indexer test calls `makeMockSpecRepository()`. Conventions require explicit return types on exported functions. ESLint on the assigned TypeScript files, including this helper, exited 0 because `eslint.config.js` turns `@typescript-eslint/explicit-module-boundary-types` off for `packages/*/test/**/*.ts`. Tests are not exempt from the conventions return-type rule; ESLint exempts tests from that lint rule and from JSDoc.
   - If conventions are right: add a return type.
   - If lint is the enforcement source: current CI would not catch it.

## Test Coverage

Conventions are mostly lint/typecheck enforced. No dedicated conventions test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none as a global constraint; conventions also points at `default:_global/error-handling-conventions`.
- Error-type findings are shared with that dependency.

## Summary counts

- Requirements checked: 9
- Implemented: 7
- Partial: 2
- Missing: 0
- Discrepancies: 2
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/testing

## Requirements Summary

- Vitest; tests in `test/` with `.spec.ts`.
- Application/domain unit tests mock ports and do not touch the filesystem.
- Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- Infrastructure integration tests use `os.tmpdir()` plus a unique subfolder and clean up after each test.
- POSIX and Windows path rules: `node:path`; no hardcoded `/tmp` assertions; Windows path rules go through `path.win32` on non-Windows hosts.
- Behaviour tests use `given <state>, when <action>, then <outcome>`.
- No snapshot tests.
- Tests must also verify production cross-platform rules.

## Implementation Status

- All four scoped test files import Vitest and live under `test/` with `.spec.ts`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the scoped tests.
- **New tests added by this change all use given/when/then.** Current title counts with a complete given/when/then sentence (case-insensitive):

  | File                                   | Total `it` | Complete GWT | Leftover |
  | -------------------------------------- | ---------: | -----------: | -------: |
  | `php-language-adapter.spec.ts`         |        173 |           35 |      138 |
  | `in-memory-index-session.spec.ts`      |          4 |            1 |        3 |
  | `index-code-graph.spec.ts`             |          3 |            1 |        2 |
  | `index-code-graph-incremental.spec.ts` |         12 |            3 |        9 |

  Adapter complete-GWT titles are 32 change-introduced hierarchy tests, one pre-existing `given php adapter, when asked for manifests, then returns composer.json`, and three pre-existing `Given ..., When ..., Then ...` titles. Strict lowercase `given/when/then` on the adapter file is 32. Session leftover titles remain `Hydrated files fill the qualified-name lookup`, `Production importers never resolve to a test symbol`, and `A test importer resolves to a test helper, and production wins duplicates`.

- Indexer and incremental tests create temp dirs with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`. Composer/PSR-4 adapter tests that create temp dirs also clean up.
- Require/include adapter tests call `join(tmpdir(), ...)` only to build path strings; they do not create those directories.
- New PHP indexer test uses `makeMockSpecRepository()`. `MockSpecRepository` extends `SpecRepository` and implements every abstract `SpecRepository` method. Unused writes throw `notImplemented`, which throws `new Error(...)`, matching the testing spec's mock rule.
- New PHP indexer test reads `EXTENDS` through `store.getExtendedTargets` and `OVERRIDES` through `store.getOverriddenTargets`.
- New PHP hierarchy tests do not assert hardcoded POSIX `/tmp` paths.
- Scoped Vitest run passed on macOS: 216 tests.

## Discrepancies

1. **Leftover non-GWT titles remain in touched files. New tests comply.**  
   Leftovers remain: 138 in `php-language-adapter.spec.ts`, 3 in `in-memory-index-session.spec.ts`, 2 in `index-code-graph.spec.ts`, 9 in `index-code-graph-incremental.spec.ts`. Adapter leftovers include `reports supported languages`, `Scenario: ...` titles, and other non-GWT sentences. Incremental leftovers include `removes an indexed file when it grows past the limit` and several `Given ...` titles that omit `when`/`then`.
   - If testing spec is right: remaining titles in these files should be renamed.
   - If current titles are accepted: the spec's "follow the pattern" rule is treated as advisory for older tests.  
     Change-introduced tests comply. The files as a whole do not.

2. **Application indexer tests touch the real filesystem.**  
   `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write PHP fixtures under `os.tmpdir()` and run `IndexCodeGraph`. Testing spec: unit tests for domain and application layers must not touch the filesystem; filesystem belongs in infrastructure integration tests.
   - If testing spec is right: these are application-layer tests using real FS.
   - If the code is right: indexer tests are treated as integration tests because indexing is I/O. The spec does not grant that exception for application use cases.  
     The change added another tmpdir indexer test and two incremental PHP hydration tests in this pattern.

3. **Partial / internal casts in scoped tests.**
   - `index-code-graph.spec.ts:185` reads `(store as unknown as { relations: readonly Relation[] }).relations`. The new PHP fallback test in the same file uses `store.getExtendedTargets` / `getOverriddenTargets` instead.
   - `php-language-adapter.spec.ts:72` casts `baseAdapter as unknown as TestAdapter` to reach helper methods that are not on `LanguageAdapter`.
   - `php-language-adapter.spec.ts:4928`, `:5005`, `:5117` cast `parserState as unknown as { ... }`. Line numbers moved since the previous audit (`4829`, `:4906`, `:5018`).  
     Testing spec forbids `as unknown as Port`. The store cast is an internal-field cast, not a port mock. The adapter cast is a test-only widening of the adapter under test.
   - If testing spec is applied strictly to any `as unknown as` widening: these are violations.
   - If the rule is limited to port mocks: the store cast is still a leak of store internals; the adapter cast is a pre-existing helper pattern.

4. **Hardcoded Windows path literals in adapter tests.**  
   `php-language-adapter.spec.ts:1873-1887` feeds `C:\\Users\\...` and `\\\\server\\share\\...` strings to the adapter on any host. Testing spec: a unit test that exercises Windows drive-letter or backslash rules on a non-Windows host MUST route those inputs through `path.win32` (or an equivalent `node:path` mock). These tests pre-exist in a file this change edits. The change-introduced hierarchy tests do not add new hardcoded Windows paths. No `path.win32` usage exists in this test file.

5. **Mock helper uses hardcoded POSIX `/tmp` and type assertions.**  
   `MockSpecRepository` constructs with `configPath: '/tmp'` (`make-mock-spec-repository.ts:69`). `artifact` returns `{ content: '# Spec Content' } as SpecArtifact`. Testing spec forbids depending on hardcoded `/tmp`. The mock does not write to `/tmp`; the string is a constructor argument. This change rewrote the helper and introduced that `/tmp` constructor argument. The new indexer PHP test uses this helper.
   - If testing/cross-platform path rules apply to any `/tmp` literal in tests: this is a violation.
   - If the rule applies only to paths the test actually touches: the mock never opens that path.

## Test Coverage

Change-introduced behaviour is covered by given/when/then tests, including unresolved simple/grouped `use` suppression, `use function` / `use const` non-occupancy, workspace isolation, test-category exclusion, compact-session resolution steps, hydrated parents, and incremental namespace-less parent hydration. Scoped Vitest run passed on macOS (216 tests).

## Missing Tests

None for the change-introduced hierarchy behaviour against this global. Naming and isolation gaps remain in the same files and are scored as discrepancies, not missing tests.

## Spec Dependency Chain

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- Continuous-integration depends on this spec.

## Summary counts

- Requirements checked: 9
- Implemented: 4
- Partial: 5
- Missing: 0
- Discrepancies: 5
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/docs

## Requirements Summary

- Package-reference docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout.
- Hand-written `docs/code-graph/` documents carry `title`, `description`, and positive integer `sidebar_position`.
- Developer-internal graph mechanics stay out of `docs/guide/`.
- JSDoc on functions, methods, classes, type aliases, and interfaces in source (requirement text). Verify scenarios disagree: exported missing JSDoc is a lint error; internal helper without JSDoc must not be a lint error.
- Documentation stays aligned when public contracts change. The named alignment requirement is about template variables and listing/summary shapes; package-reference accuracy is still required by the documentation purpose.

## Implementation Status

- Both scoped docs have frontmatter with non-empty `title`, non-empty `description`, and positive integer `sidebar_position` (`index.md`: 1; `language-adapters.md`: 4).
- `docs/code-graph/index.md` keeps the SDK host callout.
- `language-adapters.md` names PHP unqualified and `\Parent` same-workspace hierarchy fallback, states that the fallback is not import provenance, and links to imported hierarchy evidence. That sentence is about the unqualified fallback and remains accurate.
- `index.md` "Imported hierarchy evidence" still states that unqualified fallback runs only when there is no matching class-like `use`, including simple, qualified, aliased, and grouped forms; an unresolved matching class-like `use` emits no fallback; `use function` / `use const` do not occupy that step; `\Parent` does not consult a `use` alias of the short name; `Other\Base` and `\A\Base` stay on the qualified-name path.
- Latest closing-sentence rewrite (`index.md:409-413`):
  - "A qualified-name hierarchy hit with no matching class-like `use` is unique identity resolution." This matches the change spec's qualified-name identity path and `resolveWrittenType` returning `qualifiedId` from `session.findSymbolByQualifiedName`.
  - "Import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target." This matches `hierarchyClauseMetadata`.
  - "Fallback edges and no-`use` qualified-name edges are unique same-workspace resolution and are not import provenance." Fallback edges are same-workspace. No-`use` qualified-name edges are not documented by the change spec as same-workspace. `findSymbolByQualifiedName` looks up a session-wide map keyed only by qualified name. The PHP adapter spec says a qualified name is the language's symbol identity, so an exact match in any workspace is the target. Adapter tests for `Other\Base` and `\A\Base` stay inside one `ws:` workspace and do not prove same-workspace restriction.
  - "A resolved matching class-like `use` still writes import provenance." This matches the imported-id branch.
- Hydration leftover remains resolved. `index.md` lines 339-340 still say: "Hydration also stores compact analysis even when the persisted file has no namespace, so language and symbols remain available for Pass 2." That matches `hydratePersistedFile` and the session/incremental tests.
- `docs/guide/` was not edited.
- JSDoc on the methods named for this audit:
  - `resolveWrittenType` (2812): description, `@param` for all five parameters, `@returns`.
  - `hierarchyClauseMetadata` (2735): description, `@param` for `input` and nested fields, `@returns`.
  - `extractNamespaceUse` (3643): description, `@param` for both parameters; `@returns` omitted because the method is `void`.
  - `hydratePersistedFile` (278): description covering namespace-less compact analysis and the qualified-name map rule; `@param` for `file`, nested file fields, and `symbols`; `@returns` omitted because the method is `void`.
- New adapter helpers (`isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `isPhpClassLikeKind`, `isPhpFunctionOrConstUse`, `collectPhpClassLikeUseClauses`, `phpNamespaceUseGroupPrefix`, `parsePhpClassLikeUseClause`, `phpClassLikeUseSpecifier`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`) have JSDoc. ESLint on source files exited 0.

## Discrepancies

1. **Docs closing sentence claims no-`use` qualified-name hierarchy is same-workspace (change-surface, after latest rewrite).**  
   `docs/code-graph/index.md:411-412` says fallback edges **and** no-`use` qualified-name edges are unique same-workspace resolution.  
   Evidence against that claim:
   - `resolveWrittenType` sends names containing `\` to `context.session.findSymbolByQualifiedName(qualified)` with no workspace filter (`php-language-adapter.ts:2895-2916`).
   - `qualifiedNameSymbolMap` keys are `App\Demo\Parent`-style names, not workspace-prefixed identities (`in-memory-index-session.ts:470`, `:651`).
   - Change spec: unqualified fallback is same-workspace; a qualified name is language identity and an exact match in any workspace is the target; `Other\Base` and `\A\Base` stay on the qualified-name path.
   - `language-adapters.md:318` correctly limits "same-workspace" to the unqualified/`\Parent` fallback.
   - If docs global is right: the closing sentence must stop calling qualified-name hits same-workspace, and should keep the earlier accurate claim that those hits are identity resolution without import provenance.
   - If the rewrite is right: qualified-name hierarchy would have to be workspace-scoped, which current session lookup and the PHP adapter spec do not do.

2. **Docs JSDoc requirement vs docs verify scenarios (global-internal).**  
   Requirement text: all functions/methods/classes/types/interfaces need JSDoc. Verify: internal helper without JSDoc must not be a lint error. ESLint global requires JSDoc on internal helpers. Surface source currently has JSDoc on the inspected helpers, so this change is not blocked by the contradiction. The globals still disagree with each other.

Hydration docs remain aligned. Frontmatter and the SDK host callout remain valid.

## Test Coverage

Docs accuracy is not a Vitest concern. Adapter tests cover unqualified fallback, `\A\Base` without import provenance, and `Other\Base` staying on the qualified path inside one workspace. No scoped test asserts that a no-`use` qualified-name hierarchy edge is same-workspace, which matches the code: that restriction is not implemented.

## Missing Tests

None required by this global. The inaccurate closing sentence is a docs discrepancy, not a missing test.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- JSDoc overlap with `default:_global/eslint`.

## Summary counts

- Requirements checked: 6
- Implemented: 4
- Partial: 2
- Missing: 0
- Discrepancies: 2 (1 change-surface docs accuracy; 1 global-internal JSDoc contradiction)
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/eslint

## Requirements Summary

- No `any`; named exports; explicit return types on public API; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces in source, including `@param`, `@returns`, `@throws`.
- Layer boundary `no-restricted-imports`.
- Test files exempt from JSDoc.

## Implementation Status

- ESLint on all seven TypeScript surface files, including the mock helper, exited 0.
- New adapter helpers and the four named methods have JSDoc as described under docs.
- `PhpHierarchySurface` and `PhpHierarchyCandidateGroups` have one-line JSDoc descriptions.
- `hydratePersistedFile` JSDoc states that compact analysis is always stored and that simple names such as `Parent` are never inserted into the qualified-name map.
- No default exports in surface source. No `any`. Filenames are kebab-case.
- Session and adapter files respect layer imports.

## Discrepancies

None that ESLint currently reports. Conventions still flags `makeListResult` missing return type; lint of test helpers does not enforce `@typescript-eslint/explicit-module-boundary-types`.

`registerAnalysis` documents `@throws Error`, which satisfies the JSDoc `@throws` presence rule while remaining a conventions/error-handling question.

## Test Coverage

ESLint itself is the enforcement. No dedicated ESLint unit test is required on this surface.

## Missing Tests

None.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Overlaps docs JSDoc requirement and architecture layer rules.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/error-handling-conventions

## Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message).
- Packages depending on `@specd/core` extend `SpecdError`; code-graph has `SpecdCodeGraphError`.
- Codes are `UPPER_SNAKE_CASE`.
- Messages are actionable.
- Error classes have JSDoc; use cases document `@throws`.
- Expected domain/application failures must not use generic `Error`. System/unexpected bugs may.

## Implementation Status

- This change adds no new error class.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError` with code `DUPLICATE_DECLARATION_MAPPING`.
- PHP hierarchy fallback emits no edge rather than throwing when candidates are missing or ambiguous.
- Mock unused methods throw generic `Error('not implemented: ...')`, which testing spec requires and error-handling classifies as test/system-style failures rather than user-facing domain errors.

## Discrepancies

1. **`registerAnalysis` throws generic `Error`.** Same evidence as conventions finding 1.
   - If error-handling is right and this is an expected caller mistake: it should be a typed code-graph error.
   - If this is an unexpected internal contract break: generic `Error` is allowed.

2. **Testing vs error-handling on mock throws.** Testing requires unused mock methods to throw `new Error('not implemented')`. Error-handling says domain logic must not use generic `Error` for expected failures. The mock is test code, not domain logic. No change-spec contradiction. This is a global-internal note, not a change-surface failure.

## Test Coverage

No new error class to test. Existing session tests cover registration flow. No new error-handling test is required.

## Missing Tests

None.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.

## Summary counts

- Requirements checked: 7
- Implemented: 6
- Partial: 1
- Missing: 0
- Discrepancies: 1
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/cross-platform

## Requirements Summary

- Production code portable on macOS, Linux, and Windows.
- Filesystem paths use `node:path`. Persisted/logical identifiers use `/`.
- No hardcoded `/tmp` in production.
- Line endings, process spawn, permissions, locking as applicable.
- Tests and CI enforce these rules; production rules themselves live here.

## Implementation Status

- PHP adapter imports `node:path`. Relative import resolution converts through `toPortableGraphPath` and splits/joins logical `/` identifiers, which this spec allows for persisted/logical paths.
- CodeIgniter candidate strings use `/` as logical relative graph paths, then prefix workspace identity. Those strings are graph identities, not host filesystem paths.
- Hierarchy lookup uses workspace identity and simple names, not host path concatenation. Leading-backslash PHP names are language syntax, not host paths.
- Session hydration stores the persisted path strings it is given; it does not build host paths.
- Production surface files do not hardcode `/tmp`.
- `splitWorkspaceIdentity` is the existing helper used to read the caller workspace. New hierarchy code does not parse drive letters as workspace names.
- `extractNamespaceUse` splits PHP `use` specifiers on `\`, which is PHP language syntax.

## Discrepancies

None in production surface code. Test-side Windows literals and `/tmp` mock config are scored under testing.

## Test Coverage

Existing adapter tests cover Windows drive-letter and UNC require/include paths. New hierarchy tests use workspace-prefixed logical identities (`ws:src/Parent.php`, `ws-a:...`, `ws-b:...`). Indexer tests build host paths with `node:path` `join`. This macOS run passed. Windows CI was not executed here.

## Missing Tests

None required by this global for the new hierarchy lookup, which does not construct host filesystem paths.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- Testing and continuous-integration depend on this spec for enforcement.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: default:\_global/logging

## Requirements Summary

- Logging interface is console-compatible; `log()` aliases `info()`; fatal/trace mapping; level semantics.
- Production code avoids direct `console` logging in favour of the project abstraction.

## Implementation Status

- No `console.log/warn/error/debug/info` in the two source files.
- This change does not add logging.

## Discrepancies

None.

## Test Coverage

No new logging behaviour to test.

## Missing Tests

None.

## Spec Dependency Chain

- Spec dependencies: none (global constraint spec).

## Summary counts

- Requirements checked: 5
- Implemented: 1 (console policy on the surface)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 4 (no new logging interface)

---

# Partial audit: default:\_global/spec-layout

## Requirements Summary

- Assigned as `default:_global/spec-layout`.
- `node packages/cli/dist/index.js specs show default:_global/spec-layout --format text` returned `Spec 'default:_global/spec-layout' not found`.
- Current `specs list` for workspace `default` contains architecture, commits, continuous-integration, conventions, cross-platform, docs, error-handling-conventions, eslint, logging, and testing. `spec-layout` is absent.
- Archive history includes `20260923-132206-retire-spec-layout`.

## Implementation Status

Not applicable. There is no live spec text to score against this change surface. This change does not add or edit spec files under `specs/`.

## Discrepancies

None against a live spec. The assigned ID is stale relative to the current catalog.

## Test Coverage

Not applicable.

## Missing Tests

None.

## Spec Dependency Chain

- Live spec dependencies: none, because the spec is not in the catalog.
- Historical retirement change: `20260923-132206-retire-spec-layout`.

## Summary counts

- Requirements checked: 0
- Implemented: 0
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: all (spec retired / not found)

---

# Partial audit: default:\_global/continuous-integration

## Requirements Summary

- `.github/workflows/ci.yml` tracked; same job on macOS, Ubuntu, Windows.
- pnpm 10.6.5, Node 22, frozen lockfile.
- `pnpm build`, `pnpm typecheck`, and `pnpm test` in that order.
- `@specd/code-graph` Vitest is included. Failures on one OS must be fixed, not skipped.

## Implementation Status

- This change does not modify `ci.yml`. The workflow still matrices three OSes and runs build, typecheck, then test.
- Scoped Vitest passed on the local macOS host. Windows and Ubuntu were not run here.
- Cross-platform test findings (hardcoded Windows strings) could surface as CI risk, but current tests passed locally.

## Discrepancies

None in the workflow. CI enforcement of the new tests on Windows remains unverified in this audit.

## Test Coverage

CI is the gate. Local scoped Vitest passed. Full `pnpm test` and the Windows/Ubuntu matrix were not run.

## Missing Tests

None in the workflow definition. Cross-OS execution of the new tests is unverified here.

## Spec Dependency Chain

- Depends on `default:_global/testing` and `default:_global/cross-platform`.

## Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

# Partial audit: core:config

## Requirements Summary

Included because `code-graph:workspace-integration` depends on `core:config`. `specs show core:config` exists and loaded. Relevant slices for this change:

- Workspace names and reserved `root` / `default` names.
- Workspace-level and project-level `graph` configuration, including `testPaths`, `excludePaths`, `package`.
- Project-relative graph path semantics: graph paths and patterns are project-root-relative and use `/`.
- Categorization precedence: exclude, then ignore, then test, then source.
- Config file location, cascade, storage, plugins, and other unrelated keys are out of scope for this surface.

## Implementation Status

- This change does not edit `specd.yaml`, config loaders, or `core:config` itself.
- PHP hierarchy candidate grouping reads `session.getFileCategory(filePath)` and skips `'test'`. Category is assigned earlier by the indexer from config `testPaths` / `ignorePaths`. Adapter unit tests register category `'test'` directly on the session.
- Workspace isolation uses `splitWorkspaceIdentity` on graph identities such as `ws-a:src/Parent.php`. Workspace names come from configured workspaces via workspace-integration.
- Indexer PHP tests construct `IndexOptions` with a workspace `codeRoot` and `graphConfig: { includePaths: [], workspaces: new Map() }`. They do not load `specd.yaml`. Default test classification still applies inside the indexer.
- Graph identities in adapter tests use `/` separators, matching project-relative / workspace-relative identity rules.
- Composer `graph.package` is not changed by this hierarchy work.

## Discrepancies

None introduced by this change against `core:config`. The surface consumes already-resolved workspace identity and file category. It does not reinterpret config paths or invent workspace names.

## Test Coverage

- Adapter test: `given the only Parent is a test file, when a production child extends Parent, then no EXTENDS is emitted` covers category `'test'` on the session.
- Adapter tests cover workspace isolation for unqualified `Parent` and `\Parent`.
- Indexer and incremental tests index a workspace `codeRoot` with host paths from `node:path`. They do not assert `specd.yaml` `graph.testPaths` classification.

## Missing Tests

None required by `core:config` itself. Config loading and `testPaths` matching are owned by config/indexer specs, not by this PHP hierarchy surface. An indexer test that classifies a PHP parent through `graph.testPaths` would strengthen the chain from config to candidate exclusion, but the adapter already honours the category the session stores.

## Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, and `core:spec-id-format`.
- `code-graph:workspace-integration` depends on `core:config` for workspace `graph` fields.
- Change spec `code-graph:php-language-adapter` depends on `code-graph:workspace-integration`.

## Summary counts

- Requirements checked: 5 (workspaces, workspace graph config, project graph config, project-relative path semantics, categorization precedence)
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: remaining config requirements (privacy, cascade, storage, plugins, approvals, and similar)

---

## Batch discrepancies

Neither spec nor code is source of truth. Interpretations are listed for each item. Identical leftover findings are listed once.

### D1 — Testing: leftover given/when/then titles in scoped files (medium)

- Testing spec requires behaviour-test titles `given/when/then`.
- Newly added tests in the four touched test files comply.
- Leftovers remain: 138 in `php-language-adapter.spec.ts`, 3 in `in-memory-index-session.spec.ts`, 2 in `index-code-graph.spec.ts`, 9 in `index-code-graph-incremental.spec.ts`.
- **If testing spec is right:** remaining titles should be renamed.
- **If older titles are accepted:** the spec is applied only to new tests.

### D2 — Testing: application indexer tests use real tmpdir filesystem (medium)

- Testing spec: application unit tests must not touch the filesystem.
- `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write fixtures under `os.tmpdir()`.
- Change spec verify scenarios require full and incremental indexing of PHP workspaces, which currently implies filesystem fixtures.
- **If testing spec is right:** these indexer tests violate application-layer isolation.
- **If change spec / current tests are right:** indexer tests are integration tests despite living next to the application use case.
- **Change spec vs global:** change verify scenarios require indexing behaviour that the current tests implement with real files; testing global does not classify `IndexCodeGraph` tests as integration tests.

### D3 — Testing: `as unknown as` casts in scoped tests (medium)

- `index-code-graph.spec.ts:185` store-internal `relations` cast (pre-existing; new PHP test avoids it).
- `php-language-adapter.spec.ts:72` adapter widened with `as unknown as TestAdapter`.
- Parser-state casts at `php-language-adapter.spec.ts:4928`, `:5005`, `:5117`.
- **If testing spec is right:** replace with typed store APIs / public adapter surface.
- **If current tests are right:** the casts are test-only access to helpers and internals.

### D4 — Testing/cross-platform: Windows path literals without `path.win32` (medium)

- Adapter tests pass hardcoded `C:\` and UNC strings on any host.
- **If testing spec is right:** route through `path.win32`.
- **If tests are right:** the adapter's portable-path logic is the subject, and literal Windows strings are the fixture.

### D5 — Conventions/error-handling: generic `Error` in `registerAnalysis` (low, pre-existing)

- Application session throws `new Error` for unregistered file analysis.
- **If globals are right:** use a typed `SpecdCodeGraphError`.
- **If code is right:** this is an unexpected contract break allowed as generic `Error`.

### D6 — Conventions: `makeListResult` missing explicit return type (low)

- Exported helper used by the new PHP indexer test has no return annotation.
- ESLint does not flag it because test files disable `explicit-module-boundary-types`.
- **If conventions are right:** add a return type.
- **If lint is the enforcement source:** current CI would not catch it.

### D7 — Testing: mock `configPath: '/tmp'` and artifact assertions (low)

- Helper rewritten by this change uses `/tmp` as a constructor string and `as SpecArtifact`.
- The new PHP indexer test uses this helper.
- **If testing path rules apply to literals:** replace `/tmp` with a host temp path or a non-path token.
- **If only touched paths matter:** the mock never opens `/tmp`.

### D8 — Docs: closing sentence calls no-`use` qualified-name hierarchy same-workspace (medium, new)

- Latest `docs/code-graph/index.md` rewrite says fallback edges and no-`use` qualified-name edges are unique same-workspace resolution.
- Fallback is same-workspace. Qualified-name lookup is session-wide identity lookup. PHP adapter spec: exact qualified-name match in any workspace is the target.
- `language-adapters.md` still correctly limits same-workspace wording to the unqualified fallback.
- **If docs global is right:** rewrite the closing sentence so qualified-name hits stay identity resolution without import provenance, without calling them same-workspace.
- **If the rewrite is right:** session qualified-name lookup and the PHP adapter spec would need to become workspace-scoped.

### D9 — Global-internal contradictions (notes, not change-introduced)

- Architecture text says `@specd/core` is the only layered package; `code-graph` is layered.
- Docs JSDoc requirement vs docs verify scenario vs ESLint JSDoc-on-internals.
- Testing mock `new Error('not implemented')` vs error-handling SpecdError mandate.
- Assigned `default:_global/spec-layout` is not in the live catalog.

### Resolved or still resolved since earlier globals audits

- **Docs hydration leftover:** `docs/code-graph/index.md` still documents that hydration stores compact analysis even when the persisted file has no namespace.

### Change spec vs globals

| Topic                                  | Result                                                                                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hexagonal layers                       | Change spec behaviour is implemented in infrastructure adapter + application session; no layer contradiction.                                                                                              |
| Testing given/when/then                | Change spec does not override testing titles; new tests follow testing spec. Leftover titles remain in the same files.                                                                                     |
| Testing FS isolation                   | Change verify scenarios require indexing/incremental PHP workspaces; testing global forbids application unit tests from touching FS. Tension, not an explicit change-spec override.                        |
| Docs accuracy                          | Frontmatter, host callout, unresolved-`use` paragraph, and namespace-less hydration sentence match. Latest closing sentence incorrectly groups no-`use` qualified-name edges with same-workspace fallback. |
| JSDoc                                  | `resolveWrittenType`, `hierarchyClauseMetadata`, `extractNamespaceUse`, and `hydratePersistedFile` have the required JSDoc.                                                                                |
| Cross-platform                         | Change spec portable hierarchy lookup does not contradict cross-platform rules.                                                                                                                            |
| core:config                            | Change consumes workspace identity and file category; it does not contradict config path or testPaths rules.                                                                                               |
| Error handling / logging / CI / ESLint | No change-spec requirement contradicts these globals.                                                                                                                                                      |
| spec-layout                            | Assigned spec is not live; no change-surface contradiction can be scored.                                                                                                                                  |

---

## Summary counts

| Spec                                        | Checked | Implemented | Partial | Missing |                             Discrepancies | Missing tests |                                     N/A |
| ------------------------------------------- | ------: | ----------: | ------: | ------: | ----------------------------------------: | ------------: | --------------------------------------: |
| default:\_global/architecture               |       7 |           7 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/conventions                |       9 |           7 |       2 |       0 |                                         2 |             0 |                                       0 |
| default:\_global/testing                    |       9 |           4 |       5 |       0 |                                         5 |             0 |                                       0 |
| default:\_global/docs                       |       6 |           4 |       2 |       0 |                                         2 |             0 |                                       0 |
| default:\_global/eslint                     |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/error-handling-conventions |       7 |           6 |       1 |       0 |                                         1 |             0 |                                       0 |
| default:\_global/cross-platform             |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| default:\_global/logging                    |       5 |           1 |       0 |       0 |                                         0 |             0 |                                       4 |
| default:\_global/spec-layout                |       0 |           0 |       0 |       0 |                                         0 |             0 |                    all (spec not found) |
| default:\_global/continuous-integration     |       6 |           6 |       0 |       0 |                                         0 |             0 |                                       0 |
| core:config                                 |       5 |           5 |       0 |       0 |                                         0 |             0 | remaining unrelated config requirements |
| **Total**                                   |  **66** |      **52** |  **10** |   **0** | **8 unique change-surface / 10 per-spec** |         **0** |                                  **4+** |

Discrepancy tally:

- High: 0
- Medium: 5 (D1, D2, D3, D4, D8)
- Low: 3 (D5, D6, D7)
- Global-internal notes: 1 group (D9), plus the docs JSDoc contradiction counted under docs
- Unique change-surface discrepancies: 8 (D1–D8)
- Per-spec discrepancy field sum: 10, because D5 (`registerAnalysis` generic `Error`) is listed under both conventions and error-handling, and docs counts both the closing-sentence inaccuracy and the global-internal JSDoc contradiction
- Missing tests: 0
- Change spec vs global contradictions: 1 remaining tension (D2 testing FS isolation vs change verify indexing scenarios)
- Previous docs hydration leftover: still resolved
- New tests GWT: compliant. Leftover non-GWT titles: still present
- Previous leftovers re-checked: all still apply to files this change touched
- New since `20261221-204048`: D8 docs closing-sentence same-workspace claim

Evidence commands: graph stats/search/impact; `specs show` for assigned specs; change spec-preview; ESLint exit 0 on seven TypeScript files; Vitest 216 passed on macOS.
