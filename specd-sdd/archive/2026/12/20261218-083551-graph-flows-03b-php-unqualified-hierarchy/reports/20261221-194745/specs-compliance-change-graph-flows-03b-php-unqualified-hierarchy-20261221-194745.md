# Specs compliance report

Change: `graph-flows-03b-php-unqualified-hierarchy`
Mode: change
Timestamp: 20261221-194745
Graph: current

## Scope

- Change spec: `code-graph:php-language-adapter`
- Direct dependencies: `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`
- Project-wide globals and `core:config`

## Aggregated counts

| Batch                                        | Discrepancies | Missing tests |
| -------------------------------------------- | ------------: | ------------: |
| php-language-adapter                         |             3 |             7 |
| code-graph deps                              |             1 |             4 |
| globals and config                           |      8 unique |             0 |
| **Total (not de-duplicated across batches)** |        **12** |        **11** |

The compact hierarchy-fact finding is reported in both the PHP adapter batch (D3) and the language-adapter batch (D1).

## Change-focus result

The PHP unqualified/global hierarchy requirement is implemented: class-like `use` occupancy, function/const exclusion, non-import fallback metadata, namespace-less hydration, and session-cached candidate groups match the merged change spec. Remaining findings are coverage gaps, pre-existing contract tensions, and global testing/docs leftovers.

## Detailed Findings

---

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

---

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

---

# Partial audit: global and config specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Change path: `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals and `core:config` against this change's implementation surface.  
Neither spec nor code is treated as source of truth. Each discrepancy records both interpretations.

## Scope and evidence

Assigned specs:

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/cross-platform`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/eslint`
- `default:_global/error-handling-conventions`
- `default:_global/logging`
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
- Working tree is dirty. Graph workspace reasons still say `VCS_UNMODIFIED`. Graph search line numbers matched current disk (`hydratePersistedFile` 278, `resolveWrittenType` 2801, `getOrBuildHierarchyCandidateGroups` 2423), so navigation used the graph first; current disk was then read because the change is uncommitted.
- Coverage warning: `file-too-large` count 3. Indexed languages: javascript, typescript. PHP sources are not graph-indexed; PHP behaviour was checked through the TypeScript adapter, tests, and docs.

CLI loads:

- `specs show <id> --format text` succeeded for all ten assigned specs.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format text` loaded the merged change spec.
- `specs show code-graph:workspace-integration --format text` confirmed that workspace-integration depends on `core:config`.

Graph anchors:

- `InMemoryIndexSession.hydratePersistedFile` at `in-memory-index-session.ts:278`
- `PhpLanguageAdapter.resolveWrittenType` at `php-language-adapter.ts:2801`
- `PhpLanguageAdapter.getOrBuildHierarchyCandidateGroups` at `php-language-adapter.ts:2423`
- `graph impact --file code-graph:src/application/use-cases/in-memory-index-session.ts --direction dependencies` listed domain types, graph-store ports, and `in-memory-parser-resource-scope.ts`. No `infrastructure/` import on the session file.

Checks run:

- ESLint on the seven TypeScript surface files: exit 0, no diagnostics.
- Vitest on the four scoped test files: 4 files, 212 tests passed (macOS host only).
- `@specd/code-graph` `tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
- `.github/workflows/ci.yml` still matrices macos/ubuntu/windows and runs `pnpm build`, `pnpm typecheck`, then `pnpm test`. This change does not edit the workflow. Windows and Ubuntu were not run in this audit.

This is not a full-repo audit of every global requirement. Requirements that this change surface can violate are scored. Unrelated global requirements are marked not applicable.

---

## default:\_global/architecture

### Requirements Summary

- Packages with business logic keep `domain` / `application` / `infrastructure`. Inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- Session/run state stays on the indexing session. Use cases receive dependencies via constructor; no module-level singleton.
- Public barrels do not gain concrete adapter exports.

### Implementation Status

- PHP unqualified/global hierarchy fallback lives in `PhpLanguageAdapter` under `infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2801.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `application/use-cases/`. The session file imports domain types and `InMemoryParserResourceScope` from the same application folder. No `infrastructure/` import.
- The adapter imports `IndexSession` from domain, not from application.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

### Discrepancies

None introduced by this change against architecture layering.

Note (pre-existing spec drift, not introduced here): the architecture requirement text still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout.

### Test Coverage

Layering is enforced by existing ESLint `no-restricted-imports`. Adapter tests and session tests exercise infrastructure and application separately. No new architecture-specific test is required.

### Missing Tests

None.

### Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- This change spec depends on `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, and `code-graph:graph-path-identity`. Those package specs inherit this global.

### Summary counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/conventions

### Requirements Summary

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Domain/application errors extend `SpecdError`.
- Private backing fields use underscore prefix where they back getters.
- Immutability preference on domain values.

### Implementation Status

- Surface source files are kebab-case. Tests use `.spec.ts` under `test/` mirroring `src/`. Helper `make-mock-spec-repository.ts` is a test helper, not a co-located source test.
- No `export default`, no `: any` / `as any`, no `@ts-ignore` / `@ts-expect-error` in the two source files.
- New helpers and methods on the PHP adapter and `hydratePersistedFile` have explicit return types.
- `PhpLanguageAdapter` and `InMemoryIndexSession` are named exports.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError`, which extends `SpecdError`.
- New candidate-group types use `readonly` maps and arrays.

### Discrepancies

1. **Application generic `Error` (pre-existing in a modified file).**  
   `InMemoryIndexSession.registerAnalysis` throws `new Error(...)` when the file was not registered first (`in-memory-index-session.ts:367`). JSDoc documents `@throws Error`.
   - If conventions/error-handling are right: application code must throw a `SpecdError` subclass with a machine-readable code.
   - If the code is right: this is an unexpected programmer-contract failure, which error-handling allows to remain a generic `Error`.  
     The change did not introduce this throw. It remains in a file this change edits.

2. **Exported test helper without explicit return type.**  
   `makeListResult` is exported from `make-mock-spec-repository.ts:34` with no return type annotation. Conventions require explicit return types on exported functions. ESLint on this file exited 0, so current lint enforcement does not catch it. Tests are not exempt from the conventions return-type rule; ESLint exempts tests only from JSDoc.

### Test Coverage

Conventions are mostly lint/typecheck enforced. No dedicated conventions test is required.

### Missing Tests

None.

### Spec Dependency Chain

- Spec dependencies: none as a global constraint; conventions also points at `default:_global/error-handling-conventions`.
- Error-type findings are shared with that dependency.

### Summary counts

- Requirements checked: 9
- Implemented: 7
- Partial: 2
- Missing: 0
- Discrepancies: 2
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/cross-platform

### Requirements Summary

- Production code portable on macOS, Linux, and Windows.
- Filesystem paths use `node:path`. Persisted/logical identifiers use `/`.
- No hardcoded `/tmp` in production.
- Line endings, process spawn, permissions, locking as applicable.
- Tests and CI enforce these rules; production rules themselves live here.

### Implementation Status

- PHP adapter imports `node:path`. Relative import resolution converts through `toPortableGraphPath` and splits/joins logical `/` identifiers, which this spec allows for persisted/logical paths.
- CodeIgniter candidate strings use `/` as logical relative graph paths, then prefix workspace identity. Those strings are graph identities, not host filesystem paths.
- `toPhpFileStem` replaces `\\` with `/` while parsing a PHP name, not a host filesystem path.
- Hierarchy lookup uses workspace identity and simple names, not host path concatenation.
- Session hydration stores the persisted path strings it is given; it does not build host paths.
- Production surface files do not hardcode `/tmp`.
- `splitWorkspaceIdentity` is the existing helper used to read the caller workspace. New hierarchy code does not parse drive letters as workspace names.

### Discrepancies

None in production surface code. Test-side Windows literals and `/tmp` mock config are scored under testing.

### Test Coverage

Existing adapter tests cover Windows drive-letter and UNC require/include paths. New hierarchy tests use workspace-prefixed logical identities (`ws:src/Parent.php`, `ws-a:...`, `ws-b:...`). Indexer tests build host paths with `node:path` `join`. This macOS run passed. Windows CI was not executed here.

### Missing Tests

None required by this global for the new hierarchy lookup, which does not construct host filesystem paths.

### Spec Dependency Chain

- Spec dependencies: none (global constraint spec).
- Testing and continuous-integration depend on this spec for enforcement.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/testing

### Requirements Summary

- Vitest; tests in `test/` with `.spec.ts`.
- Application/domain unit tests mock ports and do not touch the filesystem.
- Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- Infrastructure integration tests use `os.tmpdir()` plus a unique subfolder and clean up after each test.
- POSIX and Windows path rules: `node:path`; no hardcoded `/tmp` assertions; Windows path rules go through `path.win32` on non-Windows hosts.
- Behaviour tests use `given <state>, when <action>, then <outcome>`.
- No snapshot tests.
- Tests must also verify production cross-platform rules.

### Implementation Status

- All four scoped test files import Vitest and live under `test/` with `.spec.ts`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the scoped tests.
- Change-introduced PHP hierarchy tests, the session hydration test, the indexer PHP fallback test, and the incremental namespace-less parent test use given/when/then titles.
- Indexer and incremental tests create temp dirs with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`. Composer/PSR-4 adapter tests that create temp dirs also clean up.
- Require/include adapter tests call `join(tmpdir(), ...)` only to build path strings; they do not create those directories.
- New PHP indexer test uses `makeMockSpecRepository()`. `MockSpecRepository` extends `SpecRepository` and implements every abstract `SpecRepository` method. Unused writes throw `notImplemented`, which throws `new Error(...)`, matching the testing spec's mock rule. The previous `as unknown as SpecRepository` cast is gone from this helper.
- New PHP indexer test reads `EXTENDS` through `store.getExtendedTargets` and `OVERRIDES` through `store.getOverriddenTargets`.
- New PHP hierarchy tests do not assert hardcoded POSIX `/tmp` paths.

### Discrepancies

1. **Most behaviour tests in the scoped files do not use given/when/then.**  
   `php-language-adapter.spec.ts` has 170 `it(` titles and 29 titles starting with `given`. Pre-existing titles such as `reports supported languages` remain. `in-memory-index-session.spec.ts` still has three non-conforming titles (`Hydrated files fill the qualified-name lookup`, `Production importers never resolve to a test symbol`, `A test importer resolves to a test helper, and production wins duplicates`). `index-code-graph.spec.ts` still has two pre-existing non-conforming titles. Incremental file mixes `Given`/`when`/`then` with titles such as `removes an indexed file when it grows past the limit`.
   - If testing spec is right: behaviour tests in these files should be renamed.
   - If current titles are accepted: the spec's "follow the pattern" rule is treated as advisory for older tests.  
     Change-introduced tests comply. The files as a whole do not.

2. **Application indexer tests touch the real filesystem.**  
   `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write PHP fixtures under `os.tmpdir()` and run `IndexCodeGraph`. Testing spec: unit tests for domain and application layers must not touch the filesystem; filesystem belongs in infrastructure integration tests.
   - If testing spec is right: these are application-layer tests using real FS.
   - If the code is right: indexer tests are treated as integration tests because indexing is I/O. The spec does not grant that exception for application use cases.  
     The change added another tmpdir indexer test and an incremental PHP hydration test in this pattern.

3. **Partial / internal casts in scoped tests.**
   - `index-code-graph.spec.ts:185` reads `(store as unknown as { relations: readonly Relation[] }).relations`. The new PHP fallback test in the same file uses `store.getExtendedTargets` / `getOverriddenTargets` instead.
   - `php-language-adapter.spec.ts:72` casts `baseAdapter as unknown as TestAdapter` to reach helper methods that are not on `LanguageAdapter`.  
     Testing spec forbids `as unknown as Port`. The store cast is an internal-field cast, not a port mock. The adapter cast is a test-only widening of the adapter under test.
   - If testing spec is applied strictly to any `as unknown as` widening: both are violations.
   - If the rule is limited to port mocks: the store cast is still a leak of store internals; the adapter cast is a pre-existing helper pattern.

4. **Hardcoded Windows path literals in adapter tests.**  
   `php-language-adapter.spec.ts:1873-1887` feeds `C:\\Users\\...` and `\\\\server\\share\\...` strings to the adapter on any host. Testing spec: a unit test that exercises Windows drive-letter or backslash rules on a non-Windows host MUST route those inputs through `path.win32` (or an equivalent `node:path` mock). These tests pre-exist in a file this change edits. The change-introduced hierarchy tests do not add new hardcoded Windows paths. No `path.win32` usage exists in this test file.

5. **Mock helper uses hardcoded POSIX `/tmp` and type assertions.**  
   `MockSpecRepository` constructs with `configPath: '/tmp'` (`make-mock-spec-repository.ts:69`). `artifact` returns `{ content: '# Spec Content' } as SpecArtifact`. `readMetadataSnapshot` uses `metadata: meta as never`. Testing spec forbids depending on hardcoded `/tmp`. The mock does not write to `/tmp`; the string is a constructor argument.
   - If testing/cross-platform path rules apply to any `/tmp` literal in tests: this is a violation.
   - If the rule applies only to paths the test actually touches: the mock never opens that path.

### Test Coverage

Change-introduced behaviour is covered by given/when/then tests, including unresolved simple/grouped `use` suppression, `use function` / `use const` non-occupancy, workspace isolation, test-category exclusion, compact-session resolution steps, hydrated parents, and incremental namespace-less parent hydration. Scoped Vitest run passed on macOS (212 tests).

### Missing Tests

None for the change-introduced hierarchy behaviour against this global. Naming and isolation gaps remain in the same files and are scored as discrepancies, not missing tests.

### Spec Dependency Chain

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- Continuous-integration depends on this spec.

### Summary counts

- Requirements checked: 9
- Implemented: 4
- Partial: 5
- Missing: 0
- Discrepancies: 5
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/docs

### Requirements Summary

- Package-reference docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout.
- Hand-written `docs/code-graph/` documents carry `title`, `description`, and positive integer `sidebar_position`.
- Developer-internal graph mechanics stay out of `docs/guide/`.
- JSDoc on functions, methods, classes, type aliases, and interfaces in source (requirement text). Verify scenarios disagree: exported missing JSDoc is a lint error; internal helper without JSDoc must not be a lint error.
- Documentation stays aligned when public contracts change. The named alignment requirement is about template variables and listing/summary shapes; package-reference accuracy is still required by the documentation purpose.

### Implementation Status

- Both scoped docs have frontmatter with title, description, and sidebar_position.
- `docs/code-graph/index.md` keeps the SDK host callout.
- `language-adapters.md` names PHP unqualified and `\Parent` same-workspace hierarchy fallback and links to imported hierarchy evidence.
- `index.md` "Imported hierarchy evidence" now states that unqualified fallback runs only when there is no matching class-like `use`, including simple, qualified, aliased, and grouped forms; an unresolved matching class-like `use` emits no fallback; `use function` / `use const` do not occupy that step; `\Parent` does not consult a `use` alias of the short name. That paragraph matches the current change spec, `resolveWrittenType`, and the adapter tests.
- `docs/guide/` was not edited.
- New source helpers and `hydratePersistedFile` have JSDoc with `@param` / `@returns`. ESLint on source files exited 0.

### Discrepancies

1. **Hydration of namespace-less compact analysis is not documented.**  
   Change spec requires hydration to store compact analysis even when the parent has no namespace, so language and symbols remain available. `hydratePersistedFile` now always stores analysis. `docs/code-graph/index.md` still describes hydration mainly as restoring qualified names from persisted namespace columns (lines 296-299 and 336-339).
   - If docs must describe incremental PHP hierarchy behaviour: the package reference is incomplete.
   - If docs only need the user-visible fallback rule: omission of the hydration detail is acceptable.  
     This is weaker than a contradiction because the docs do not assert the opposite.

2. **Docs JSDoc requirement vs docs verify scenarios (global-internal).**  
   Requirement text: all functions/methods/classes/types/interfaces need JSDoc. Verify: internal helper without JSDoc must not be a lint error. ESLint global requires JSDoc on internal helpers. Surface source currently has JSDoc on the inspected helpers, so this change is not blocked by the contradiction. The globals still disagree with each other.

### Test Coverage

Docs accuracy is not a Vitest concern. Adapter and indexer tests cover the behaviour the updated hierarchy paragraphs describe.

### Missing Tests

None.

### Spec Dependency Chain

- Depends on `default:_global/conventions`.
- JSDoc overlap with `default:_global/eslint`.

### Summary counts

- Requirements checked: 6
- Implemented: 4
- Partial: 1
- Missing: 0
- Discrepancies: 2
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/eslint

### Requirements Summary

- No `any`; named exports; explicit return types on public API; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces in source, including `@param`, `@returns`, `@throws`.
- Layer boundary `no-restricted-imports`.
- Test files exempt from JSDoc.

### Implementation Status

- ESLint on all seven TypeScript surface files exited 0.
- New adapter helpers (`isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `isPhpClassLikeKind`, `isPhpFunctionOrConstUse`, `collectPhpClassLikeUseClauses`, `phpNamespaceUseGroupPrefix`, `parsePhpClassLikeUseClause`, `phpClassLikeUseSpecifier`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `resolveWrittenType`, `extractNamespaceUse`) have JSDoc.
- `PhpHierarchySurface` and `PhpHierarchyCandidateGroups` have one-line JSDoc descriptions.
- `hydratePersistedFile` JSDoc states that compact analysis is always stored and that simple names such as `Parent` are never inserted into the qualified-name map.
- No default exports in surface source. No `any`. Filenames are kebab-case.
- Session and adapter files respect layer imports.

### Discrepancies

None that ESLint currently reports. Conventions still flags `makeListResult` missing return type; lint did not.

`registerAnalysis` documents `@throws Error`, which satisfies the JSDoc `@throws` presence rule while remaining a conventions/error-handling question.

### Test Coverage

ESLint itself is the enforcement. No dedicated ESLint unit test is required on this surface.

### Missing Tests

None.

### Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Overlaps docs JSDoc requirement and architecture layer rules.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/error-handling-conventions

### Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message).
- Packages depending on `@specd/core` extend `SpecdError`; code-graph has `SpecdCodeGraphError`.
- Codes are `UPPER_SNAKE_CASE`.
- Messages are actionable.
- Error classes have JSDoc; use cases document `@throws`.
- Expected domain/application failures must not use generic `Error`. System/unexpected bugs may.

### Implementation Status

- This change adds no new error class.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError` with code `DUPLICATE_DECLARATION_MAPPING`.
- PHP hierarchy fallback emits no edge rather than throwing when candidates are missing or ambiguous.
- Mock unused methods throw generic `Error('not implemented: ...')`, which testing spec requires and error-handling classifies as test/system-style failures rather than user-facing domain errors.

### Discrepancies

1. **`registerAnalysis` throws generic `Error`.** Same evidence as conventions finding 1.
   - If error-handling is right and this is an expected caller mistake: it should be a typed code-graph error.
   - If this is an unexpected internal contract break: generic `Error` is allowed.

2. **Testing vs error-handling on mock throws.** Testing requires unused mock methods to throw `new Error('not implemented')`. Error-handling says domain logic must not use generic `Error` for expected failures. The mock is test code, not domain logic. No change-spec contradiction. This is a global-internal note, not a change-surface failure.

### Test Coverage

No new error class to test. Existing session tests cover registration flow. No new error-handling test is required.

### Missing Tests

None.

### Spec Dependency Chain

- Depends on `default:_global/conventions`.

### Summary counts

- Requirements checked: 7
- Implemented: 6
- Partial: 1
- Missing: 0
- Discrepancies: 1
- Missing tests: 0
- Not applicable: 0

---

## default:\_global/logging

### Requirements Summary

- Logging interface is console-compatible; `log()` aliases `info()`; fatal/trace mapping; level semantics.
- Production code avoids direct `console` logging in favour of the project abstraction.

### Implementation Status

- No `console.log/warn/error/debug/info` in the two source files.
- This change does not add logging.

### Discrepancies

None.

### Test Coverage

No new logging behaviour to test.

### Missing Tests

None.

### Spec Dependency Chain

- Spec dependencies: none (global constraint spec).

### Summary counts

- Requirements checked: 5
- Implemented: 1 (console policy on the surface)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 4 (no new logging interface)

---

## default:\_global/continuous-integration

### Requirements Summary

- `.github/workflows/ci.yml` tracked; same job on macOS, Ubuntu, Windows.
- pnpm 10.6.5, Node 22, frozen lockfile.
- `pnpm build`, `pnpm typecheck`, `pnpm test` in that order.
- `@specd/code-graph` Vitest is included. Failures on one OS must be fixed, not skipped.

### Implementation Status

- This change does not modify `ci.yml`. The workflow still matrices three OSes and runs build, typecheck, then test.
- Scoped Vitest passed on the local macOS host. Windows and Ubuntu were not run here.
- Cross-platform test findings (hardcoded Windows strings) could surface as CI risk, but current tests passed locally.

### Discrepancies

None in the workflow. CI enforcement of the new tests on Windows remains unverified in this audit.

### Test Coverage

CI is the gate. Local scoped Vitest passed. Full `pnpm test` and the Windows/Ubuntu matrix were not run.

### Missing Tests

None in the workflow definition. Cross-OS execution of the new tests is unverified here.

### Spec Dependency Chain

- Depends on `default:_global/testing` and `default:_global/cross-platform`.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: 0

---

## core:config

### Requirements Summary

Included because `code-graph:workspace-integration` depends on `core:config`. Relevant slices for this change:

- Workspace names and reserved `root` / `default` names.
- Workspace-level and project-level `graph` configuration, including `testPaths`, `excludePaths`, `package`.
- Project-relative graph path semantics: graph paths and patterns are project-root-relative and use `/`.
- Categorization precedence: exclude, then ignore, then test, then source.
- Config file location, cascade, storage, plugins, and other unrelated keys are out of scope for this surface.

### Implementation Status

- This change does not edit `specd.yaml`, config loaders, or `core:config` itself.
- PHP hierarchy candidate grouping reads `session.getFileCategory(filePath)` and skips `'test'`. Category is assigned earlier by the indexer from config `testPaths` / `ignorePaths`. Adapter unit tests register category `'test'` directly on the session.
- Workspace isolation uses `splitWorkspaceIdentity` on graph identities such as `ws-a:src/Parent.php`. Workspace names come from configured workspaces via workspace-integration.
- Indexer PHP tests construct `IndexOptions` with a workspace `codeRoot` and `graphConfig: { includePaths: [], workspaces: new Map() }`. They do not load `specd.yaml`. Default test classification still applies inside the indexer.
- Graph identities in adapter tests use `/` separators, matching project-relative / workspace-relative identity rules.
- Composer `graph.package` is not changed by this hierarchy work.

### Discrepancies

None introduced by this change against `core:config`. The surface consumes already-resolved workspace identity and file category. It does not reinterpret config paths or invent workspace names.

### Test Coverage

- Adapter test: `given the only Parent is a test file, when a production child extends Parent, then no EXTENDS is emitted` covers category `'test'` on the session.
- Adapter tests cover workspace isolation for unqualified `Parent` and `\Parent`.
- Indexer and incremental tests index a workspace `codeRoot` with host paths from `node:path`. They do not assert `specd.yaml` `graph.testPaths` classification.

### Missing Tests

None required by `core:config` itself. Config loading and `testPaths` matching are owned by config/indexer specs, not by this PHP hierarchy surface. An indexer test that classifies a PHP parent through `graph.testPaths` would strengthen the chain from config to candidate exclusion, but the adapter already honours the category the session stores.

### Spec Dependency Chain

- `core:config` has no listed spec dependencies in the loaded spec.
- `code-graph:workspace-integration` depends on `core:config` for workspace `graph` fields.
- Change spec `code-graph:php-language-adapter` depends on `code-graph:workspace-integration`.

### Summary counts

- Requirements checked: 5 (workspaces, workspace graph config, project graph config, project-relative path semantics, categorization precedence)
- Implemented: 5
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Not applicable: remaining config requirements (privacy, cascade, storage, plugins, approvals, and similar)

---

## Batch discrepancies

Neither spec nor code is source of truth. Interpretations are listed for each item.

### D1 — Testing: given/when/then titles incomplete in scoped files (medium)

- Testing spec requires behaviour-test titles `given/when/then`.
- Change-introduced tests comply. Many pre-existing titles in the same files do not.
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

- Exported helper has no return annotation. ESLint did not fail.
- **If conventions are right:** add a return type.
- **If lint is the enforcement source:** current CI would not catch it.

### D7 — Testing: mock `configPath: '/tmp'` and artifact assertions (low)

- Helper uses `/tmp` as a constructor string and `as SpecArtifact` / `as never`.
- **If testing path rules apply to literals:** replace `/tmp` with a host temp path or a non-path token.
- **If only touched paths matter:** the mock never opens `/tmp`.

### D8 — Docs incomplete on namespace-less hydration (low)

- Change spec requires compact analysis on hydration even with no namespace.
- Docs still describe hydration mainly as restoring qualified names from namespace columns.
- **If docs must track this contract:** add the namespace-less compact-analysis rule.
- **If docs only describe the user-visible fallback:** omission is acceptable.

### D9 — Global-internal contradictions (notes, not change-introduced)

- Architecture text says `@specd/core` is the only layered package; `code-graph` is layered.
- Docs JSDoc requirement vs docs verify scenario vs ESLint JSDoc-on-internals.
- Testing mock `new Error('not implemented')` vs error-handling SpecdError mandate.

### Change spec vs globals

| Topic                                  | Result                                                                                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hexagonal layers                       | Change spec behaviour is implemented in infrastructure adapter + application session; no layer contradiction.                                                                       |
| Testing given/when/then                | Change spec does not override testing titles; new tests follow testing spec.                                                                                                        |
| Testing FS isolation                   | Change verify scenarios require indexing/incremental PHP workspaces; testing global forbids application unit tests from touching FS. Tension, not an explicit change-spec override. |
| Docs accuracy                          | Current `index.md` unresolved-`use` paragraph matches the change spec, code, and tests. Hydration of namespace-less compact analysis remains undocumented.                          |
| Cross-platform                         | Change spec portable hierarchy lookup does not contradict cross-platform rules.                                                                                                     |
| core:config                            | Change consumes workspace identity and file category; it does not contradict config path or testPaths rules.                                                                        |
| Error handling / logging / CI / ESLint | No change-spec requirement contradicts these globals.                                                                                                                               |

---

## Batch summary

| Spec                                        | Checked | Implemented | Partial | Missing |              Discrepancies | Missing tests |                                     N/A |
| ------------------------------------------- | ------: | ----------: | ------: | ------: | -------------------------: | ------------: | --------------------------------------: |
| default:\_global/architecture               |       7 |           7 |       0 |       0 |                          0 |             0 |                                       0 |
| default:\_global/conventions                |       9 |           7 |       2 |       0 |                          2 |             0 |                                       0 |
| default:\_global/cross-platform             |       6 |           6 |       0 |       0 |                          0 |             0 |                                       0 |
| default:\_global/testing                    |       9 |           4 |       5 |       0 |                          5 |             0 |                                       0 |
| default:\_global/docs                       |       6 |           4 |       1 |       0 |                          2 |             0 |                                       0 |
| default:\_global/eslint                     |       6 |           6 |       0 |       0 |                          0 |             0 |                                       0 |
| default:\_global/error-handling-conventions |       7 |           6 |       1 |       0 |                          1 |             0 |                                       0 |
| default:\_global/logging                    |       5 |           1 |       0 |       0 |                          0 |             0 |                                       4 |
| default:\_global/continuous-integration     |       6 |           6 |       0 |       0 |                          0 |             0 |                                       0 |
| core:config                                 |       5 |           5 |       0 |       0 |                          0 |             0 | remaining unrelated config requirements |
| **Total**                                   |  **66** |      **52** |   **9** |   **0** | **8 unique / 10 per-spec** |         **0** |                                  **4+** |

Discrepancy tally:

- High: 0
- Medium: 4 (D1, D2, D3, D4)
- Low: 4 (D5, D6, D7, D8)
- Global-internal notes: 1 group (D9), not counted as change-surface failures
- Unique change-surface discrepancies: 8 (D1–D8)
- Per-spec discrepancy field sum: 10, because D5 (`registerAnalysis` generic `Error`) is listed under both conventions and error-handling
- Missing tests: 0
- Change spec vs global contradictions: 1 remaining tension (D2 testing FS isolation vs change verify indexing scenarios)

Evidence commands: graph stats/search/impact; `specs show` for ten assigned specs; change spec-preview; ESLint exit 0; Vitest 212 passed on macOS.
