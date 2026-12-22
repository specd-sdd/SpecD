# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit  
Merged spec source: `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter`  
Graph: current (`stale: false`)  
Auditor stance: neither spec nor code is automatically right.

## Requirements Summary

The merged spec defines 16 requirements. This change’s new behaviour is concentrated in:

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

Evidence: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`analyzeFile` ~1843–2011). Tests: parser-resource registration in `php-language-adapter.spec.ts`; throw-after-register release in `language-adapter-conformance.spec.ts`.

### 2. PHP parser-authoritative structural extraction — Implemented

Declaration bodies, hierarchy clauses, calls, requires, and loader facts are taken from parser nodes / `AstKindIndex`. Framework rules run after call nodes are established. Unresolved loaders emit no guessed relation. Imported hierarchy edges carry clause range and import provenance.

Evidence: `collectPhpTypeInfo`, `extractHierarchyRelationsFromState`, lookalike tests, unresolved-loader tests, imported-hierarchy provenance test.

### 3. Declaration extraction and ranges — Implemented

Functions, classes, interfaces, traits (`SymbolKind.Type`), enums, methods, properties, class constants, and enum cases (`SymbolKind.Property`) are extracted with construct range and `selectionRange`. Missing selection nodes omit the symbol.

Evidence: `extractSymbolsFromNode`, declaration-range tests, property/enum-case tests.

### 4. PHP logical identity and declaring owners — Implemented

Members use the declaring class-like owner. Same-name methods on different owners stay distinct. Identities remain case-preserving.

Evidence: owner-qualification tests, compact same-line method test, property `parentId` tests.

### 5. Namespaces, use aliases, and Composer resolution — Implemented

Class-like `use` aliases become namespace-scoped local bindings, not public exports or hierarchy edges. `packageResolution` (`ecosystem: 'composer'`) and `qualifiedNameResolution` are present. `inspectComposerManifest` parses one content string; `readComposerManifest` caches by `codeRoot`. PSR-4 merge keeps `autoload` dirs before `autoload-dev`. Pass 2 `resolveToPath` / own-PSR-4 fallback read session maps and return indexed ids only. Unresolved imports produce diagnostics; no `import:package` step.

Evidence: `extractNamespaceUse`, `resolveImports`, `preparePackages`, Composer scenario tests. Some verify scenarios that demand exact read/parse counts are only indirectly covered (see Missing Tests).

### 6. Resolution manifests — Implemented

`resolutionManifests()` returns `['composer.json']`. Tested.

### 7. Static and framework dependency facts — Implemented

Literal require/include resolve through portable path helpers. Variable/concatenated requires are dropped. Framework loaders stay scoped. Windows drive and UNC require tests exist.

### 8. Scoped bindings, calls, types, and construction — Implemented

Facts cover aliases, `$this`/`self`/`static`/`parent`, `new`, typed members, and framework bindings. Runtime container lookups do not guess.

### 9. PHP enclosing this, promoted properties, and same-namespace calls — Implemented

`$this` binds on class/trait/enum, not interface. Unique child method required. Promoted properties require one class-like type. Same-namespace short names use a separate class-like vs function candidate set, skip tests, skip qualified spellings, and record `phpQualifiedName`. Extensive scenario tests exist.

### 10. PHP caller containment and declaration classification — Implemented

Callers are innermost function/method. Locals, parameters, and closures are not logical declarations. Classification tests exist.

### 11. PHP hierarchy and provenance evidence — Implemented

`EXTENDS` / `IMPLEMENTS` / trait `USES_TYPE` / same-file `OVERRIDES` are emitted. Trait adaptation with `{` is skipped. Namespace `use` is not treated as trait use. Cross-file overrides are derived later from hierarchy edges.

### 12. PHP unqualified and global hierarchy resolution — Implemented

This is the change’s core requirement. Implementation matches the specified order and constraints.

**Resolution order** (`resolveWrittenType`, ~2801–2899):

1. Unqualified name with a matching class-like `use` (`ImportDeclarationKind.Named` + `localName`) occupies step 1 even when `importMap` has no target. Unresolved matching use returns no same-file target and no fallback.
2. Else same-file `infoByName`.
3. Else exactly one class-like candidate on the applicable surface in the caller workspace.

**Class-like use occupancy:** `extractNamespaceUse` records simple, qualified, aliased, and grouped class-like uses, including clauses under `namespace_use_group`. `use function` / `use const` are skipped at declaration and clause level (`isPhpFunctionOrConstUse`).

**Leading-backslash `\Parent`:** handled before the unqualified branch. Same-file lookup only when the caller has no namespace. Otherwise unique lookup on the global surface (`''`). Does not consult `use` aliases. Nested `\A\Base` stays on the qualified-name path.

**Candidate groups** (`getOrBuildHierarchyCandidateGroups`):

- Cached once per session under `php-hierarchy-candidate-groups`.
- Includes namespaced files and the global surface (empty/missing namespace).
- Top-level class/interface/enum/trait (`SymbolKind.Type`); functions excluded.
- Test-category files excluded.
- Workspace-keyed; other workspaces do not count.
- Hydrated files: uses `analysis.symbols` or `session.findSymbolsByFile`. Hydration now always stores compact analysis, including namespace-less parents.
- Does not require another file’s Pass 1 `typeInfos`.

**Fallback metadata** (`hierarchyClauseMetadata`): fallback edges set `precedence`, `reason` (`php-same-namespace` or `php-global-namespace`), optional `sourceRange`, and trait `hierarchyKind`. They do not set `importProvenance.kind = 'import'`. Non-compact `addRelations` projects matching `HierarchyFact`s with range and resolved logical parent, without import provenance. Compact sessions still record `extends:N` / `implements:N` / `trait:N` steps.

**Hydration:** `InMemoryIndexSession.hydratePersistedFile` always stores compact analysis. Qualified-name map is filled only when a namespace is present; `Parent` is not inserted as a qualified name. Incremental indexer hydrates unchanged files through this path, including persisted `namespace` when present.

**Qualified names with `\`:** relative `Other\Base` and nested `\A\Base` use `findSymbolByQualifiedName` and do not fall back to simple-name matching.

Docs: `docs/code-graph/index.md` (“Imported hierarchy evidence”) and `docs/code-graph/language-adapters.md` describe the same fallback, occupancy, function/const exclusion, and non-import provenance.

### 13. Public surface and capability truthfulness — Implemented

`capabilities()` reports `hierarchy: true`, `publicBindings: false`, `buildContext: false`. Use aliases are local bindings only.

### 14. Bounded PHP member classification and compact state — Implemented

Direct members are associated from the owner declaration list. Nested/anonymous members stay with their owner. `__construct` remains a constructor; `static_modifier` proves static dispatch. Parser state has no `scopes` collection and does not retain routine body text. Large-class visit-count tests exist.

### 15. PHP symbol contracts and file descriptions — Implemented

Header PHPDoc, `@return` / `@throws` supplements, nullable/union return terminals, and throw-vs-construct replacement are implemented and tested.

### 16. Single-pass AST traversal and cached namespace resolution — Partial

Implemented pieces:

- Pass 1 builds one `AstKindIndex` over `PHP_INDEXED_KINDS`.
- `collectPhpScopeVariableWriteCounts` and require extraction each run once per file.
- Binding extraction uses indexed maps.
- `sameNamespaceRelations` caches namespace groups in `php-namespace-symbol-groups`.
- Hierarchy candidate groups are cached once, include the global surface, and remain usable for hydrated namespace-less parents.

Partial piece:

- After the index DFS, `extractSymbolsFromNode` still walks the file root and namespace bodies to emit symbols. The spec says `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, **symbol**, binding, call, and type extractors.

See Discrepancy D1.

## Discrepancies

### D1 — Pass 1 still performs a separate symbol walk

**Spec:** Requirement “Single-pass AST traversal and cached namespace resolution” requires one DFS for AST buckets and forbids separate full-AST walks across symbol extractors.

**Code:** `analyzeFile` calls `buildAstKindIndex`, then `extractSymbolsFromNode(root, ...)`, which recursively walks namespace bodies.

**Possibility A — implementation bug:** the second walk violates the single-pass requirement.

**Possibility B — spec over-states current design:** the index already supplies namespace/use/require/binding/call/type buckets; the remaining symbol walk is declaration extraction with contracts and may have been intended as allowed. Verify scenario “PhpLanguageAdapter indexes AST in one pass…” asks that Pass 1 collect buckets without duplicate scope-write or require walks; it does not instrument symbol-walk count.

**Possibility C — both incomplete:** spec wording is stricter than the verify scenario, and tests never count AST walks.

### D2 — Qualified-name hierarchy edges are labelled as import provenance

**Spec (this requirement):** a fallback edge MUST NOT set import provenance kind `import`. Relative names such as `Other\Base` MUST stay on the existing qualified-name path.

**Spec (parser-authoritative / imported hierarchy):** an **imported** `extends` / `implements` / trait target SHALL emit matching provenance.

**Code:** `resolveWrittenType` stores a qualified-name-map hit in `importedId`. `hierarchyClauseMetadata` then calls `createImportedHierarchyMetadata` whenever `importedId === targetId` and a clause range exists. That stamps `importProvenance.kind = 'import'` even when the file has no matching `use` import, for example `class Child extends Other\Base` or `extends \A\Base`.

**Possibility A — implementation bug:** only a resolved class-like `use` should receive import provenance. Qualified-name identity is a different resolution route.

**Possibility B — spec gap:** the change spec forbids import provenance on the unqualified/global fallback, and does not say whether the pre-existing qualified-name path may keep import-shaped metadata. The field name `importedId` suggests the older design treated any non-same-file hit as import-like.

**Possibility C — both:** fallback metadata is correct; qualified-path metadata is leftover from imported-hierarchy handling and is unspecified for no-`use` qualified clauses.

The dedicated `Other\Base` test asserts the decoy same-surface `Base` is not chosen. It does not assert absence of `importProvenance`.

### D3 — Compact production indexing persists hierarchy steps, not `HierarchyFact` objects

**Spec (language-adapter):** every persisted hierarchy relation MUST have one matching shared hierarchy reference fact carrying parser range, resolution provenance, and resolved target.

**Spec (this PHP requirement):** on a non-compact session the fallback edge SHALL have matching shared hierarchy evidence with range and resolved target. Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence.

**Code:** `IndexCodeGraph` uses `InMemoryIndexSession({ compactMemory: true })`. Compact `addRelations` records steps and omits `HierarchyFact`s. `ReferenceFactsWrite` persists steps, not hierarchy facts. Resolver traversal uses steps. Non-compact unit tests observe `getHierarchyFacts()` for fallback edges.

**Possibility A — implementation/architecture bug vs language-adapter:** persisted fallback `EXTENDS` edges lack persisted `HierarchyFact` range/provenance.

**Possibility B — PHP spec is the intended compact contract:** steps are the persisted provenance; full facts are a non-compact session view. Language-adapter wording is broader than the compact indexer.

**Possibility C — both:** PHP compact wording is satisfied; language-adapter “every persisted hierarchy relation” is not literally met by the store schema.

This is a dependency-chain finding. The change’s PHP compact scenarios are implemented as written.

### D4 — Docs vs spec (no material contradiction found)

`docs/code-graph/index.md` and `docs/code-graph/language-adapters.md` describe unqualified/global fallback, class-like `use` occupancy, function/const exclusion, `\Parent` global lookup, and non-import provenance. They omit some verify-only details (hydration, compact steps, candidate-group caching). That is documentation thinness, not a contradiction.

## Test Coverage

Focus scenarios for **PHP unqualified and global hierarchy resolution** are largely covered in `php-language-adapter.spec.ts` (`describe('unqualified and global hierarchy resolution')`):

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
| `use function` / `use const` do not occupy step 1                                             | Yes                                          |
| Same-file declaration keeps type map, one edge                                                | Yes                                          |
| Relative `Other\Base` stays on qualified path                                                 | Yes (does not assert import provenance)      |
| Function homonym does not suppress class-like candidate                                       | Yes                                          |
| Test-category files stay out; test caller may resolve non-test                                | Yes                                          |
| Same namespace in another workspace                                                           | Yes                                          |
| `\Parent` in another workspace                                                                | Yes                                          |
| Fallback still derives cross-file `OVERRIDES`                                                 | Yes (`index-code-graph.spec.ts`)             |
| Hydrated parent with compact analysis, namespaced and global                                  | Yes                                          |
| Incremental hydration of namespace-less parent, `extends Parent`                              | Yes (`index-code-graph-incremental.spec.ts`) |
| Compact session records fallback steps for same-namespace and `\Parent`                       | Yes                                          |
| Hierarchy candidate groups cached once, include global surface, hydrated parent usable        | Yes                                          |

Supporting coverage:

- `in-memory-index-session.spec.ts`: hydrated namespace-less file stores compact analysis and does not fill the qualified-name map with `Parent`.
- Imported hierarchy provenance test still pairs imported `EXTENDS` with range and `kind: 'import'`.
- Nested `\A\Base` qualified resolution is covered by the older “fully qualified parent” test.

Other requirements have substantial existing tests (Composer PSR-4, `$this`/promoted/same-namespace calls, loaders, Windows/UNC requires, member classification, symbol contracts, parser resources, namespace-group cache).

## Missing Tests

1. **Unresolved qualified class-like `use Other\Ns\Parent;` occupies step 1.** Spec lists this form with simple, aliased, and grouped uses. Tests cover aliased, simple, and grouped unresolved uses, and a _resolved_ qualified use that wins over same-surface `Parent`. No test writes unresolved `use Other\Ns\Parent;` plus `class Child extends Parent` and asserts no fallback.

2. **Incremental index hydrates a namespace-less parent for `extends \Parent`.** Verify scenario: changed child writes `class Child extends Parent` **or** `class Child extends \Parent`. Incremental test only changes a namespace-less `Child extends Parent`. Adapter-level hydration covers `\Parent`, but the incremental indexer path for `\Parent` is untested.

3. **Prepare / nameless fallback “read exactly once and parsed exactly once”.** Tests delete `composer.json` after `prepare` and check PSR-4 results. They do not spy `readFileSync` / `JSON.parse` counts for named or nameless selected manifests.

4. **Nameless Composer fallback is also read and parsed once.** No dedicated scenario test found.

5. **PHP analysis is static and reusable.** No test analyzes identical `.php` content in equivalent sessions and asserts deterministic drafts.

6. **Single-pass instrumentation.** No test proves Pass 1 does not run a second full-AST walk for symbols, or that require/scope-write walks happen once. Namespace-group and hierarchy-group cache tests exist; the single-pass half of that requirement does not.

7. **Qualified-name hierarchy metadata is not import provenance when there is no `use`.** If D2 is judged a bug, there is no regression test. If D2 is accepted as current qualified-path behaviour, the spec should say so.

Not counted as missing: conformance tests already cover throw-after-register parser release for PHP; `resolveToPath` “never returns a file that is not indexed” covers the absolute-path prohibition for that facet.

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
- Hierarchy capability requires shared facts/steps: PHP emits Pass 1 same-file facts and Pass 2 fallback steps; non-compact sessions also materialize fallback `HierarchyFact`s. Compact production persistence is steps-only (D3).
- Language-adapter says each built-in adapter’s hierarchy rules belong in its specific spec. The new PHP unqualified/global rules live in this spec. Consistent.

### Consistency with `code-graph:symbol-model`

- `FileNode.namespace` / `namespaceSeparator` exist so hydrated files contribute qualified names. Hydration stores compact analysis even when namespace is absent, which this change needs for global-surface candidates. Consistent.
- Hierarchy facts carry optional `sourceRange` and `importProvenance.kind: 'import'`. Fallback facts omit import provenance. Consistent with the PHP fallback rule.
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
- Docs under `docs/code-graph/` were updated for the fallback rule.
- No change-spec contradiction with global architecture, conventions, testing, or docs contracts was found.

### Internal merged-spec consistency

- New unqualified/global requirement aligns with existing “same-namespace calls” rules (unique same-workspace surface, test exclusion, use-import precedence) while remaining hierarchy-specific.
- “Session-cached hierarchy candidate groups” aligns with hydration of namespace-less parents.
- Compact vs non-compact evidence split is explicit in the PHP spec and narrower than language-adapter (D3).

## Summary counts

| Metric               | Count |
| -------------------- | ----- |
| Requirements audited | 16    |
| Implemented          | 15    |
| Partial              | 1     |
| Missing              | 0     |
| Discrepancies        | 3     |
| Missing tests        | 7     |

Notes on counts:

- Partial = requirement 16 (single-pass symbol walk).
- Discrepancies = D1, D2, D3. D4 is documentation thinness, not counted.
- Missing tests = the seven items in **Missing Tests**.
- The change’s focus requirement (unqualified/global hierarchy, use occupancy, function/const exclusion, non-import fallback metadata, namespace-less hydration, session-cached candidate groups) is implemented and mostly tested. Remaining gaps are one untested unresolved qualified `use`, incremental `\Parent` hydration, and older Composer/single-pass/determinism scenario holes.
