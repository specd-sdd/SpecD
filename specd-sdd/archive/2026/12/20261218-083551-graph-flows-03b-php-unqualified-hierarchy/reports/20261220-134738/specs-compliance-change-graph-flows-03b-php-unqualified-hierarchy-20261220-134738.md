# Specs compliance report

- **Mode:** change
- **Change:** `graph-flows-03b-php-unqualified-hierarchy`
- **Timestamp:** 20261220-134738
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`
- **Graph:** current, `stale: false`
- **Neither spec nor code is treated as source of truth.**

## Scope

Change spec:

- `code-graph:php-language-adapter`

Direct dependencies (depth 1):

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`

Project-wide globals (scoped to this change):

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/eslint`
- `default:_global/commits`
- `default:_global/spec-layout` (absent; delta layout checked)
- `default:_global/error-handling-conventions`
- `default:_global/logging`
- `default:_global/portability` (absent; `cross-platform` scoped)
- `default:_global/continuous-integration`

## Aggregated counts

| Batch                              | Requirements / checked | Implemented / conformant | Partial | Missing impl | Discrepancies | Missing tests |
| ---------------------------------- | ---------------------: | -----------------------: | ------: | -----------: | ------------: | ------------: |
| Change spec `php-language-adapter` |                     16 |                       16 |       0 |            0 |             7 |            10 |
| Dependency specs                   |                     80 |                       68 |      12 |            0 |            10 |            20 |
| Global specs (scoped)              |                     48 |                       45 |       3 |            0 |             3 |             0 |
| **Total**                          |                **144** |                  **129** |  **15** |        **0** |        **20** |        **30** |

No requirement was scored as a confirmed missing implementation.

## Highest-priority review items

1. Fallback hierarchy tests omit precedence, source range, shared facts, and resolver steps.
2. `implements` / trait fallback fixtures do not prove the “no clause-kind filter” rule.
3. `\Parent` is resolved as a same-workspace global simple name, while `workspace-integration` treats fully qualified PHP class names as any-workspace identity. The PHP change spec and design treat this as a same-workspace global surface.
4. Global `Parent` stays out of the qualified-name map. Symbol-model hydration wording can be read as requiring qualified-name contribution.
5. Global testing discrepancies: session test title is not given/when/then; new indexer test reuses a partial `SpecRepository` mock and a store-internal `relations` cast.
6. `docs/code-graph/language-adapters.md` does not mention the new PHP hierarchy fallback; `docs/code-graph/index.md` does.

Several dependency findings (trait `USES_TYPE`, PSR-4 `path.resolve`, non-workspace-keyed qualified-name map, compact-session omission of in-memory `HierarchyFact` objects) are pre-existing and not introduced by this change.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Partial audit: code-graph:php-language-adapter

- **Mode:** change audit
- **Change:** `graph-flows-03b-php-unqualified-hierarchy` (state: verifying)
- **Spec:** `code-graph:php-language-adapter` (merged via `changes spec-preview`)
- **Graph:** `state: current`, `stale: false`, `lastIndexedAt: 2026-12-20T12:44:36.138Z`
- **Neither spec nor code is treated as source of truth.** Discrepancies list both interpretations.

## Requirements Summary

The merged spec contains **16 requirements**:

1. Supported files and deterministic analysis
2. PHP parser-authoritative structural extraction
3. Declaration extraction and ranges
4. PHP logical identity and declaring owners
5. Namespaces, use aliases, and Composer resolution
6. Resolution manifests
7. Static and framework dependency facts
8. Scoped bindings, calls, types, and construction
9. PHP enclosing this, promoted properties, and same-namespace calls
10. PHP caller containment and declaration classification
11. PHP hierarchy and provenance evidence
12. PHP unqualified and global hierarchy resolution _(added by this change)_
13. Public surface and capability truthfulness
14. Bounded PHP member classification and compact state
15. PHP symbol contracts and file descriptions
16. Single-pass AST traversal and cached namespace resolution _(hierarchy-candidate cache clause added by this change)_

Direct spec dependencies: `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`.

Primary implementation: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`PhpLanguageAdapter` at line 1619). Hydration/session: `in-memory-index-session.ts`. Indexer: `index-code-graph.ts`. Docs: `docs/code-graph/index.md`.

## Implementation Status

### 1. Supported files and deterministic analysis — **implemented**

- `.php` → `php`; `analyzeFile` parses once, registers `sgRoot` on `session.parserResources` immediately after parse and before `sgRoot.root()` / traversal (`php-language-adapter.ts` 1756–1763).
- Draft is plain data: namespace, symbols, imports, binding/call facts, compact `parserState` (`typeInfos`, `requireRelations`, `dynamicLoaders`). No AST retained.
- Shared conformance suite covers PHP registration-before-traversal, throw-during-traversal release, and deterministic repeated analysis (`language-adapter-conformance.spec.ts`). PHP-local test registers the parse result and asserts no `napi-keepalive` adapter state.

### 2. PHP parser-authoritative structural extraction — **implemented**

- Declarations, hierarchy clauses, requires, calls, and loaders are taken from parser nodes / `AstKindIndex`.
- Lookalike tests: comments/strings/heredocs emit nothing; unresolved loaders emit no guessed relation.
- Pass 2 `buildRelations` consumes `parserState` and session facts; require relations are filtered by `session.getFileId`.
- Composer metadata is prepared into session state; Pass 2 `resolveQualifiedNameFromSession` reads prepared PSR-4 maps only.
- Imported hierarchy pairs physical `EXTENDS` with a shared fact (`imported hierarchy provenance` test). Fallback hierarchy relations are registered through `session.addRelations`, which synthesizes hierarchy facts/steps from relation metadata.

### 3. Declaration extraction and ranges — **implemented**

- Functions, classes, interfaces, traits (`SymbolKind.Type`), enums, methods, properties, class constants, enum cases (`SymbolKind.Property`).
- Construct range + `selectionRange`; missing selection node omits the symbol (`addSymbol`).
- Tests: parser-authoritative ranges; properties/constants/enum cases as Property with container `parentId`.

### 4. PHP logical identity and declaring owners — **implemented**

- Members use declaring class/interface/trait/enum as owner; `parentId` set via `withEnclosingTypeParents`.
- Same-name methods under different owners stay distinct, including compact same-line declarations.
- Tests: owner-qualified methods; property/constant logical owner and `parentId`.

### 5. Namespaces, use aliases, and Composer resolution — **implemented** (see test gaps)

- `use` aliases are namespace-scoped local bindings; `publicBindings: []`.
- Facets: `packageResolution` (`ecosystem: 'composer'`) and `qualifiedNameResolution`.
- `readComposerManifest` caches parsed manifest per `codeRoot` on the session; `preparePackages` and `prepareResolutionMetadata` reuse that cache.
- PSR-4 merge keeps `autoload` dirs then `autoload-dev` dirs.
- Exact qualified-name map first; otherwise `packageEntryFiles` / own-PSR-4 fallback to indexed workspace-relative ids.
- Pass 2 resolution uses prepared maps; `resolveToPath` never returns an unindexed file.
- Cross-workspace billing/Invoice, unindexed qualified-name file dependency, external package count, nested composer root, and `ambiguous-package` are covered in package-resolution / package-import integration tests.

### 6. Resolution manifests — **implemented**

- `resolutionManifests()` returns `['composer.json']`. Test asserts that exact list.

### 7. Static and framework dependency facts — **implemented**

- Literal `require`/`include` only; variable/concatenated dropped.
- Targets go through `resolveGraphPath`. Windows drive and UNC tests assert portable `IMPORTS`.
- Framework loaders (CakePHP, CodeIgniter, Yii, Laravel, Symfony, Zend, Drupal) require parser-proven calls and indexed targets. Aliases stay method-scoped.

### 8. Scoped bindings, calls, types, and construction — **implemented**

- Bindings for aliases, `$this`/`self`/`static`/`parent`, typed params/returns/properties, `new`, loaded-instance aliases.
- Runtime container lookups (`Drupal::service`) invent no target.
- Caller is innermost function/method.

### 9. PHP enclosing this, promoted properties, and same-namespace calls — **implemented**

- `$this` bound on class/trait/enum, not interface; unique method child required; homonyms suppress the edge; missing members are not invented.
- Promoted properties emit untargeted bindings; unique workspace class-like type required for `$this->prop->method()`.
- Same-namespace `Helper::run()`, `new Helper()`, `helper()` resolve uniquely; `use` wins; qualified names record `phpQualifiedName`; test-category files excluded; other workspaces excluded.
- Dedicated describe block covers the verify scenarios for this requirement.

### 10. PHP caller containment and declaration classification — **implemented**

- Innermost callable by parser range/columns; locals/aliases/closures are not logical callers.
- Tests: method-local assignment keeps method as caller; compact one-line classes keep distinct owners.

### 11. PHP hierarchy and provenance evidence — **implemented**

- `EXTENDS` / `IMPLEMENTS` / trait `USES_TYPE`; local `OVERRIDES` when both owners and member forms are known.
- Trait `insteadof`/alias adaptation does not pick an arbitrary member.
- `use` namespace import is distinct from trait use.
- Cross-file overrides derived later by `IndexCodeGraph.deriveCrossFileOverrideRelations` from `EXTENDS`/`IMPLEMENTS`.

### 12. PHP unqualified and global hierarchy resolution — **implemented**

Resolution in `resolveWrittenType` (2707–2796):

1. Leading-backslash simple name (`\Parent`): same-file type only if the caller is global; otherwise unique candidate on surface `''`. Does not consult `use` of the short name (matches PHP global lookup; spec resolution-order list is written for unqualified names).
2. Unqualified name: `use` import, then same-file type map, then unique class-like candidate on the caller namespace surface (or `''` if no namespace).
3. Relative/qualified names with `\` stay on `findSymbolByQualifiedName`.

Candidate groups (`getOrBuildHierarchyCandidateGroups`, 2332–2377):

- Cached on session key `php-hierarchy-candidate-groups`.
- Includes namespaced files and the global surface (`namespace` empty/undefined → `''`).
- Top-level class/interface/enum/trait (`SymbolKind.Type` for traits); functions excluded.
- Test-category files excluded; other workspaces excluded.
- Hydrated parents: uses `analysis.symbols` or `session.findSymbolsByFile`; does not require parent `parserState`.
- `hydratePersistedFile` always stores compact analysis, including namespace-less files (`in-memory-index-session.ts` 262–323). Indexer hydration passes persisted `namespace` when present (`index-code-graph.ts` 2044–2061).

Fallback metadata (`hierarchyClauseMetadata`): precedence, optional `sourceRange`, reason `php-same-namespace` or `php-global-namespace`; no `importProvenance`.

Cross-file `OVERRIDES` from fallback `EXTENDS` are produced by the indexer from hierarchy targets collected in Pass 2.

Docs: `docs/code-graph/index.md` 397–401 describe the fallback and state it is not import provenance.

### 13. Public surface and capability truthfulness — **implemented**

- `capabilities()`: `hierarchy: true`, `buildContext: false`, `publicBindings: false`, `localBindings: true`.
- Adapter unit test asserts `hierarchy: true`.
- Unsupported Composer classmap/files remain out of scope.

### 14. Bounded PHP member classification and compact state — **implemented**

- Owner member classification visits declaration lists, not method bodies.
- Nested/anonymous owners stay separate; `__construct` remains constructor; `static_modifier` proves static dispatch.
- Parser state has no `scopes` collection and does not retain routine body text (`UNIQUE_BODY_MARKER_` test). Large-class visit count is independent of body size.

### 15. PHP symbol contracts and file descriptions — **implemented**

- Header PHPDoc → `fileDescription`; `@return ?Change` supplement; `@throws` dedup of `\App\Domain\NotFoundError` vs imported `NotFoundError`.
- `?Change` / `Change|null` ReturnType facts target terminal `Change`.
- Call-initialized `$var = call()` facts with reassignment suppression.
- `throw new` marked so `THROWS` can replace `CONSTRUCTS`.

### 16. Single-pass AST traversal and cached namespace resolution — **implemented** (see test gaps)

- `analyzeFile` builds one `AstKindIndex`; require extraction uses that index; `collectPhpScopeVariableWriteCounts` runs once.
- `extractBindingFactsFromData` builds `symbolByNameAndLine` instead of repeated linear scans.
- `sameNamespaceRelations` uses session-cached namespace groups (`php-namespace-symbol-groups`).
- Hierarchy candidate groups are session-cached, include the global surface, and remain usable for hydrated namespace-less parents.
- Cache-once test: second Pass 2 reuses the same `php-hierarchy-candidate-groups` object.

## Discrepancies

### D1 — Fallback hierarchy tests omit precedence, source range, and shared facts

- **Severity:** medium (coverage / contract evidence)
- **Spec:** Fallback edges SHALL carry hierarchy precedence and, when recorded, the clause source range. `language-adapter` requires persisted hierarchy relations to have matching shared hierarchy evidence. PHP public-surface rule advertises `hierarchy: true` only while hierarchy and provenance facts are emitted.
- **Code:** `hierarchyClauseMetadata` writes `precedence` and optional `sourceRange`. `buildRelations` calls `session.addRelations` for `EXTENDS`/`IMPLEMENTS`/trait `USES_TYPE`, which records hierarchy facts (non-compact) and resolution steps (always).
- **Evidence:** First fallback test asserts target, `reason: 'php-same-namespace'`, and undefined `importProvenance`. It does not assert `precedence`, `sourceRange`, `session.getHierarchyFacts()`, or resolution steps. Implements/trait fallback test likewise checks edge presence only.
- **Interpretation A (code correct, tests thin):** Implementation satisfies the metadata/fact contract; tests under-specify it.
- **Interpretation B (spec expects stronger proof):** Without assertions, a regression that dropped range/precedence/facts could pass. Reviewer should treat this as insufficient verification, not a proven runtime bug.

### D2 — `implements` / trait fallback test does not prove “no clause-kind filter”

- **Severity:** low
- **Spec:** `implements` MUST NOT require an interface candidate; trait use MUST NOT require a trait candidate, beyond the class-like set.
- **Code:** `lookupUniqueHierarchyCandidate` filters only `isPhpClassLikeKind`; no clause-kind filter.
- **Evidence:** The scenario uses an interface `Contract` and a trait `Loggable`, which would still pass if a kind filter existed.
- **Interpretation A:** Code matches the spec; the fixture happens to use matching kinds.
- **Interpretation B:** The verify scenario’s “neither edge requires the candidate to match the clause kind” is not actually exercised.

### D3 — Prepare-once Composer reads are not counted

- **Severity:** medium (verification)
- **Spec:** `prepare` SHALL read and parse the chosen `composer.json` exactly once; named selection and PSR-4 extraction reuse that parse. Same rule for nameless fallback.
- **Code:** `readComposerManifest` caches by `codeRoot`. `inspectComposerManifest` parses once per successful find. `identity` may search/read separately, which the spec allows.
- **Evidence:** Test titled “Prepare parses composer.json once…” deletes the manifest after `prepare` and checks merged PSR-4 dirs. It does not spy read/parse counts. No test named for nameless fallback single read/parse.
- **Interpretation A:** Cache + single `JSON.parse` in `inspectComposerManifest` satisfy the requirement; the test is an indirect proxy.
- **Interpretation B:** `findPackageManifest` may read skipped nameless files while walking; without I/O counts, a double-read of the chosen file would not fail the current test.

### D4 — Production compact sessions omit in-memory `HierarchyFact` objects

- **Severity:** low / informational (pre-existing session design; affects fallback the same way as imported hierarchy)
- **Spec:** Hierarchy capability requires shared hierarchy facts and ordered provenance. Fallback edges must not be recorded as imports.
- **Code:** Indexer constructs `InMemoryIndexSession({ compactMemory: true })`. In compact mode, `registerAnalysis` and `addRelations` skip storing `HierarchyFact`s but still record resolution steps (`extends:0`, etc.). Persisted `ReferenceFactsWrite` stores steps, not hierarchy-fact rows. Resolver walks steps.
- **Evidence:** `in-memory-index-session.ts` 438–448 and 736–759; `index-code-graph.ts` 1103; `graph-store.ts` `ReferenceFactsWrite` has `steps` and no `hierarchy` field.
- **Interpretation A (code correct):** Persisted provenance is steps + physical relations; compact omission of session fact objects is intentional memory bounding. Fallback still produces steps.
- **Interpretation B (spec literal):** If “shared hierarchy reference fact” means a retained `HierarchyFact` with range/provenance, compact production indexing does not keep those objects for any Pass 2 hierarchy edge, including fallback. Unit tests that call `getHierarchyFacts()` use non-compact sessions and would not catch a production gap.

### D5 — Pass 1 hierarchy descriptors only include same-file parents

- **Severity:** low
- **Spec:** Proven inheritance SHALL emit hierarchy facts identifying child and ancestor. Imported targets SHALL emit a physical relation together with exactly one matching shared fact.
- **Code:** `buildReferenceFacts` looks up `typeSymbolIdByName` only; names containing `\` are skipped. Cross-file imported and fallback parents are absent from Pass 1 `referenceFacts.hierarchy`. Pass 2 `addRelations` synthesizes facts/steps from resolved relations.
- **Evidence:** `php-language-adapter.ts` 2005–2046; imported provenance test asserts `session.getHierarchyFacts()` after `buildRelations`.
- **Interpretation A:** Two-phase emission is valid: Pass 1 cannot know cross-file targets; Pass 2 completes the facts.
- **Interpretation B:** If a consumer inspects only the Pass 1 draft, cross-file hierarchy facts are missing until `buildRelations`. Spec wording “when hierarchy facts and relations are built” can be read as requiring both in the same completed analysis.

### D6 — Leading-backslash resolution skips `use` aliases

- **Severity:** low (likely intentional PHP semantics)
- **Spec:** Resolution order is listed as (1) matching `use` import, (2) same-file declaration, (3) unique surface candidate, after stating that both unqualified names and leading-backslash names such as `\Parent` are resolved.
- **Code:** `isPhpLeadingBackslashSimpleName` path never reads `importMap`. Comment: does not treat a `use` alias of the short name as a match.
- **Evidence:** `resolveWrittenType` 2724–2741. Verify scenario for `use` winning uses unqualified `extends Parent`, not `extends \Parent`.
- **Interpretation A (PHP/code):** `\Parent` is a global name; a `use Foo as Parent` must not redirect it. Spec order applies to unqualified spellings.
- **Interpretation B (spec order literal):** If the three-step order applies to every resolved hierarchy name including `\Parent`, skipping `use` is a spec/code mismatch. No verify scenario currently forces that reading.

### D7 — `docs/code-graph/language-adapters.md` does not mention PHP unqualified hierarchy fallback

- **Severity:** low (docs consistency)
- **Spec / global docs:** Public composition and runtime behavior should stay accurate. This change documents the fallback in `docs/code-graph/index.md`.
- **Code/docs:** `index.md` 397–401 describes unqualified and `\Parent` fallback. `language-adapters.md` covers Composer manifests and facets but not this hierarchy rule.
- **Interpretation A:** `index.md` is the identity/hierarchy contract page; adapter facet docs need not repeat it.
- **Interpretation B:** Readers of the language-adapter guide will not see the new PHP hierarchy rule unless they open `index.md`.

No contradiction found between this change spec and `workspace-integration` (same-workspace short-name hierarchy; qualified `use` still crosses workspaces), `graph-path-identity` (`resolveGraphPath` for require/include), or `symbol-model` (`EXTENDS`/`IMPLEMENTS`/`OVERRIDES` as first-class relations; namespace stored on `FileNode` for hydration). Global architecture/testing/docs constraints are not violated by the PHP adapter’s infrastructure placement or Vitest layout.

## Test Coverage

| Requirement                                           | Coverage        | Notes                                                                                                                                                         |
| ----------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supported files and deterministic analysis            | Adequate        | PHP parser-resource test + shared conformance (register-before-walk, throw release, determinism)                                                              |
| Parser-authoritative structural extraction            | Adequate        | Lookalikes, brace/string structure, unresolved loader, imported provenance, Pass 2 isolation                                                                  |
| Declaration extraction and ranges                     | Adequate        | Kinds, ranges, Property for members/cases                                                                                                                     |
| Logical identity and declaring owners                 | Adequate        | Owner qualification, property/constant parentId                                                                                                               |
| Namespaces, use aliases, Composer resolution          | Mostly adequate | Adapter + package-import + package-resolution tests; prepare-once and nameless-once not I/O-counted                                                           |
| Resolution manifests                                  | Adequate        | Exact `['composer.json']`                                                                                                                                     |
| Static and framework dependency facts                 | Adequate        | Require/include, Windows/UNC, loader families, scoped aliases                                                                                                 |
| Scoped bindings, calls, types, construction           | Adequate        | Explicit `new` vs container lookup                                                                                                                            |
| Enclosing this / promoted / same-namespace calls      | Adequate        | Full describe covering verify scenarios                                                                                                                       |
| Caller containment                                    | Adequate        | Method caller, compact owners, closures/locals excluded                                                                                                       |
| Hierarchy and provenance evidence                     | Adequate        | Local EXTENDS/IMPLEMENTS/OVERRIDES; trait adaptation gap; imported ranges                                                                                     |
| Unqualified and global hierarchy resolution           | Mostly adequate | 15 adapter tests + indexer OVERRIDES test + hydration/cache tests; see missing assertions                                                                     |
| Public surface and capability truthfulness            | Partial         | `hierarchy: true` asserted; fallback fact emission not asserted                                                                                               |
| Bounded member classification and compact state       | Adequate        | Nested owners, 400-method visit count, no routine source                                                                                                      |
| Symbol contracts and file descriptions                | Adequate        | PHPDoc, nullable returns, throws dedup, call-initialized bindings                                                                                             |
| Single-pass AST and cached namespace/hierarchy groups | Partial         | Output parity + hierarchy cache identity; no Pass 1 walk-count instrumentation; namespace-group cache not separately asserted in the new hierarchy cache test |

Change-specific tests live mainly in:

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` (`unqualified and global hierarchy resolution`)
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts` (fallback `EXTENDS` + derived `OVERRIDES`)
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts` (namespace-less hydration)

## Missing Tests

1. Fallback `EXTENDS` asserts `metadata.precedence` and clause `sourceRange`.
2. Fallback hierarchy asserts matching `session.getHierarchyFacts()` / resolution steps and absence of import provenance on the fact.
3. `implements` / trait fallback with a mismatched class-like kind (e.g. `implements` targeting a unique class, or trait-use targeting a unique class) to prove no clause-kind filter.
4. Prepare `composer.json` read/parse counted exactly once for a named manifest.
5. Nameless Composer fallback read/parse counted exactly once.
6. Own PSR-4 fallback: mapped file not indexed stays unresolved and performs no absolute-path lookup (related “never returns unindexed file” exists for `resolveToPath`, not the full own-fallback importer path).
7. Pass 1 single-DFS / “write-count and require extraction at most once” instrumentation (current test checks output parity, not walk counts).
8. Session-cached `sameNamespaceRelations` groups computed once (hierarchy cache is tested; namespace-group cache is specified in the same requirement).
9. Compact production session (`compactMemory: true`) still persists hierarchy resolution steps for a fallback `EXTENDS` after a full index.
10. PHP-local test that analysis throw after parse still releases the resource (shared conformance covers this; PHP file itself only tests happy-path register/close).

## Spec Dependency Chain / Global consistency

**`code-graph:language-adapter`**

- Parser-owned registration: PHP registers immediately after parse. Consistent.
- Parser-authoritative extraction and no guessed unresolved targets: consistent.
- Hierarchy capability: adapter advertises `hierarchy: true` and emits relations; Pass 2 session converts those relations into facts/steps. Consistent if steps+relations are the persisted shared evidence (D4/D5).
- Pass 2 no filesystem metadata I/O: Composer maps prepared in session; `resolveQualifiedNameFromSession` uses prepared state. Consistent.
- Conformance suite includes PHP. Consistent.

**`code-graph:symbol-model`**

- Workspace-prefixed identities, `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`, optional `FileNode.namespace` for hydration. Consistent with fallback using hydrated symbols and namespace.
- Hierarchy fallback does not invent members or cross-workspace short-name matches. Consistent.

**`code-graph:workspace-integration`**

- Qualified PHP names resolve across workspaces via exact map or PSR-4 file dependency. Short names / unqualified hierarchy stay inside the caller workspace. Consistent.
- Test-category files are not import/hierarchy candidates for production callers. Consistent.
- Nested workspaces sharing root `composer.json` project PSR-4 files onto the owning child workspace. Consistent.

**`code-graph:graph-path-identity`**

- Require/include and loader candidate paths use `resolveGraphPath`; PSR-4 absolute dirs stored portable. Windows/UNC tests present. Consistent.

**Global specs**

- `_global/architecture`: adapter lives in code-graph infrastructure; no domain I/O. Consistent.
- `_global/testing`: Vitest, `test/` mirror, Windows/UNC cases use portable expectations. Consistent.
- `_global/docs`: `docs/code-graph/index.md` updated for the new fallback. `language-adapters.md` silent (D7).
- `_global/conventions` / eslint: not contradicted by this spec’s requirements.

**Change-internal consistency**

- New requirement 12 and the new cache clause in requirement 16 agree: unique same-workspace surface lookup, global surface, hydration, session cache.
- Requirement 9 (same-namespace _calls_) remains call/construct only and still skips files with no namespace; requirement 12 separately covers global _hierarchy_. No contradiction.
- Requirement 11 still requires trait-adaptation gaps to stay inconclusive; requirement 12 only resolves the trait _name_, not `insteadof` member selection.

## Summary counts

| Metric                       | Count |
| ---------------------------- | ----- |
| Requirements                 | 16    |
| Implemented                  | 16    |
| Partial                      | 0     |
| Missing                      | 0     |
| Discrepancies                | 7     |
| Missing / insufficient tests | 10    |

Implementation of all 16 merged requirements is present in the PHP adapter, session hydration, and indexer override derivation. The open items are verification strength (especially fallback metadata/facts, clause-kind filter, Composer prepare-once I/O counts, and compact-session fact retention) plus one docs-page omission. No requirement was scored missing.

---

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

---

# Partial audit: global specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals against this change's implementation, tests, docs, and spec deltas.  
Neither spec nor code is treated as source of truth.

## Scope and method

- Change state: `verifying`. Affected spec: `code-graph:php-language-adapter`.
- Implementation under audit is the working tree (uncommitted):
  - `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
  - `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
  - `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
  - `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
  - `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
  - `docs/code-graph/index.md`
  - `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy/`
- Graph: `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`. Graph search located `hydratePersistedFile`, `resolveWrittenType`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, and `PhpHierarchyCandidateGroups`. Working-tree files were then read because the implementation is uncommitted.
- Globals fetched with `specs show`. `default:_global/spec-layout` is not present (`Spec not found`). `default:_global/portability` is not present. Live equivalents: ADR-0011 (spec-layout neutralized) and `default:_global/cross-platform`.
- Targeted Vitest: 3 files, 188 tests passed. ESLint on the five changed `.ts` files: exit 0.
- This is not a full-repo audit of every global requirement. Only requirements that this change can violate are scored.

---

## default:\_global/architecture

### Requirements Summary (scoped to this change)

- Packages with business logic keep `domain` / `application` / `infrastructure` layers; inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- No module-level singletons for use-case wiring; session state stays on the indexing session.
- Public barrels do not gain concrete adapter exports.

### Implementation Status

- PHP hierarchy fallback lives in `PhpLanguageAdapter` under `packages/code-graph/src/infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2707 and the new cache helpers on the same adapter.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `packages/code-graph/src/application/use-cases/`. The session file imports domain types and another application helper (`in-memory-parser-resource-scope.js`). Grep of `packages/code-graph/src/application` found no `infrastructure/` imports.
- The adapter imports `IndexSession` from domain, not from application.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

### Discrepancies

None against architecture for this change.

Note: the architecture spec still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout. That wording is pre-existing spec drift, not introduced here.

### Test Coverage

Layering is enforced by existing ESLint `no-restricted-imports` and by the adapter/session tests exercising infrastructure and application separately. No new architecture-specific test is required for this change.

### Missing Tests

None required by the architecture spec for this change.

### Summary counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/conventions

### Requirements Summary (scoped to this change)

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Expected domain/application failures extend `SpecdError`.
- Prefer `readonly` on new data shapes.

### Implementation Status

- Touched source files remain `php-language-adapter.ts` and `in-memory-index-session.ts`.
- New constructs (`PhpHierarchySurface`, `PhpHierarchyCandidateGroups`, helpers, private methods) are not default-exported. The new types are file-private.
- New methods declare return types, including `resolveWrittenType`'s expanded result and `lookupUniqueHierarchyCandidate(): string | undefined`.
- `hydratePersistedFile` remains a public method returning `void`.
- New cache maps are `ReadonlyMap`.
- Grep of the two source files found no `: any` / `as any`. ESLint on those files passed.
- No new thrown expected errors. Unresolved hierarchy remains a missing edge.
- No `@ts-ignore` in the change diff.

### Discrepancies

None against conventions for this change.

### Test Coverage

Conventions are enforced by the compiler and ESLint. The change's tests live at:

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`

### Missing Tests

None required by the conventions spec for this change.

### Summary counts

- Requirements checked: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/testing

### Requirements Summary (scoped to this change)

- Vitest only; tests under `test/` with `.spec.ts`.
- Application behaviour has unit tests without real FS/network.
- Port mocks implement the port fully; no `as unknown as Port`.
- Infrastructure/indexer tests that touch disk use `os.tmpdir()`, unique folders, and cleanup.
- Tests are POSIX- and Windows-compatible; filesystem paths use `node:path`.
- Behaviour test names follow `given <state>, when <action>, then <outcome>`.
- No snapshot tests.

### Implementation Status

- New tests use Vitest and live in the mirrored `test/` files listed above.
- Adapter hierarchy tests are in-memory (`InMemoryIndexSession`, including `{ compactMemory: true }`) and do not touch disk.
- Session hydration test is an application unit test with in-memory symbols and no filesystem.
- Indexer PHP case creates `mkdtempSync(join(tmpdir(), 'specd-index-php-hierarchy-'))`, writes fixtures with `join('src', 'Parent.php')`, and removes the temp dir in `afterEach`.
- New adapter and indexer test titles use given/when/then.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the new tests.
- Targeted Vitest run passed: 188 tests.

### Discrepancies

1. **Test naming (session hydration case)**
   - Spec: behaviour tests follow `"given <state>, when <action>, then <outcome>"`.
   - Code: new test is named `'Hydrated namespace-less files keep analysis without filling the qualified-name map'` (`in-memory-index-session.spec.ts` line 76).
   - Evidence for spec-as-written: the new adapter/indexer tests in this same change already use given/when/then.
   - Evidence for code/local convention: the surrounding session file already uses non-GWT titles such as `'Hydrated files fill the qualified-name lookup'`.
   - Neither side is assumed correct. Reviewer should decide whether the global naming rule or the file's existing titles win.

2. **Port mock completeness in the new indexer test**
   - Spec: port mocks implement the port fully; no partial mocks with `as unknown as Port`. Unused methods throw.
   - Code: the new PHP indexer case calls `makeMockSpecRepository()`, whose helper returns a partial object `as unknown as SpecRepository` (`packages/code-graph/test/helpers/make-mock-spec-repository.ts`).
   - Evidence for spec-as-written: the helper implements only a subset of `SpecRepository` methods.
   - Evidence for code: the same helper is already used by the existing `IndexCodeGraph` tests in this file; the new case reused the local fixture rather than introducing a new mock style.
   - The change did not create the helper, but the new test depends on it.

3. **Indexer assertion bypasses `GraphStore` query methods**
   - Spec: assertions should stay explicit; unit/application tests should use ports rather than internals.
   - Code: the new test reads `(store as unknown as { relations: readonly Relation[] }).relations` to assert `EXTENDS`. `GraphStore` already exposes hierarchy queries such as outgoing/incoming `EXTENDS`.
   - Evidence for treating this as a violation: the cast is the same `as unknown as` pattern the testing spec rejects for ports.
   - Evidence against: this is a test helper field, not a port mock, and the previous test in the same file already uses that cast for `DEFINES`. The `OVERRIDES` assertion uses the port method `getOverriddenTargets`.

### Test Coverage

Global testing rules that apply here are covered as follows:

- Vitest / file layout: present.
- Application hydration unit test: present.
- Indexer temp-dir integration: present, with cleanup.
- Portable path construction in the new indexer fixtures: present (`join`, `tmpdir`).
- No snapshots: present.
- Given/When/Then: present on new adapter and indexer tests; absent on the new session test.

### Missing Tests

- No missing global-testing test for runner, layout, snapshots, or temp-dir cleanup.
- The session hydration case has a behavioural test; only the title form is at issue.
- No dedicated test asserts that `makeMockSpecRepository` implements every `SpecRepository` method. That gap is in the shared helper, reused by this change.

### Summary counts

- Requirements checked: 9
- Implemented: 6
- Partial: 3
- Missing: 0
- Discrepancies: 3
- Missing tests: 0 (naming/mock issues are discrepancies, not absent tests)

---

## default:\_global/docs

### Requirements Summary (scoped to this change)

- Documentation lives under `docs/`; code-graph package reference belongs in `docs/code-graph/`.
- Internal adapter behaviour stays out of `docs/guide/` unless it is user-facing guide material.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout and valid SDK-collection frontmatter.
- JSDoc on functions, methods, classes, type aliases, and interfaces: description, `@param`, `@returns` when non-void.
- Behaviour/docs that this change makes user-visible in the package reference are updated in the same change.

### Implementation Status

- `docs/code-graph/index.md` was updated in the imported-hierarchy section:

  > PHP also resolves an unqualified hierarchy name, and a leading-backslash global name such as `\Parent`, to exactly one class-like declaration on the applicable namespace surface of the same workspace. That fallback runs only after a matching `use` import and a same-file declaration miss. The resulting `EXTENDS`, `IMPLEMENTS`, or trait `USES_TYPE` edge is unique same-workspace resolution. It is not import provenance.

- Frontmatter still has `title`, `description`, and `sidebar_position: 1`.
- Hosts callout remains at the top of the file.
- `docs/guide/` was not changed. Design records that this is package-reference behaviour.
- New/changed symbols carry JSDoc: `isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `PhpHierarchySurface`, `PhpHierarchyCandidateGroups`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `resolveWrittenType`, `hydratePersistedFile`.
- ESLint (JSDoc rules) passed on the changed source files.
- Docs verify scenario "Internal helper without JSDoc → linter must not report an error" conflicts with the docs spec body and the ESLint spec, both of which require JSDoc on internal helpers. This change satisfies the stricter rule.

### Discrepancies

None that this change introduces.

Residual observation, not scored as a change defect: `docs/_global` JSDoc verify text disagrees with the JSDoc requirement body. The implementation followed the requirement body and ESLint.

### Test Coverage

JSDoc is lint-enforced. Docs content is review-checked, not unit-tested. Frontmatter and the SDK callout remain in `docs/code-graph/index.md`.

### Missing Tests

None required by the docs spec for this change.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/eslint

### Requirements Summary (scoped to this change)

- No `any`.
- Named exports only.
- Explicit return types on public API.
- Kebab-case source filenames.
- JSDoc on functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` except `void`.
- Layer-boundary `no-restricted-imports`.
- Tests exempt from JSDoc.

### Implementation Status

- `pnpm exec eslint` on the two source files and three test files exited 0 with no output.
- New private methods and helpers have JSDoc with `@param` / `@returns`.
- `hydratePersistedFile` JSDoc was extended for the always-store-analysis rule; return is `void`.
- Filenames unchanged and already kebab-case.
- No default exports added.

### Discrepancies

None. Lint on the change surface is clean.

### Test Coverage

ESLint itself is the enforcement mechanism. Test files are JSDoc-exempt per this spec.

### Missing Tests

None.

### Summary counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/commits

### Requirements Summary (scoped to this change)

Relevant only if the change already produced commits. Conventional Commits, package scope, imperative subject, granularity, commitlint.

### Implementation Status

Not applicable yet. `git status` shows the implementation files as uncommitted modifications. Latest commit is `e66e68fb1 chore(root): archive graph-cli-compact-output change materials`. No commit for this change exists to score.

### Discrepancies

None. Commit conventions cannot be evaluated until a commit is made.

### Test Coverage

N/A.

### Missing Tests

N/A.

### Summary counts

- Requirements checked: 0 (not relevant until commit)
- Implemented: 0
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/spec-layout

### Requirements Summary (scoped to this change)

Requested global. `node packages/cli/dist/index.js specs show default:_global/spec-layout` returned not found. `specs list --workspace default` has 10 globals and does not include spec-layout. ADR-0011 records that spec-layout was neutralized after schema-std took over markdown/delta structure.

Checked instead: change artifact layout and delta YAML shape against `specd guide deltas` and the change schema.

### Implementation Status

- Change directory contains `proposal.md`, `design.md`, `tasks.md`, `manifest.json`, and deltas:
  - `deltas/code-graph/php-language-adapter/spec.md.delta.yaml`
  - `deltas/code-graph/php-language-adapter/verify.md.delta.yaml`
- Spec delta: one `added` requirement with `position.after` the hierarchy provenance requirement, and one `modified` requirement with a section selector.
- Verify delta: matching `added` scenarios and a `modified` cached-resolution requirement.
- Operations use `op`, `description`, `content`, and the required `selector` / `position` fields.
- Change status reports specs and verify artifacts complete, no drift.
- Canonical `specs/code-graph/php-language-adapter/spec.md` was not edited as an ad hoc write; the change owns the deltas. `spec-lock.json` is modified in the working tree and is listed as ignored in implementation tracking.

### Discrepancies

None in delta layout. The requested spec id does not exist as an active global.

### Test Coverage

N/A. Schema/status validation covers artifact completeness.

### Missing Tests

N/A.

### Summary counts

- Requirements checked: 1 (layout of this change's deltas)
- Implemented: 1
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Spec absent: yes

---

## default:\_global/error-handling-conventions

### Requirements Summary (scoped to this change)

- User-facing / expected domain and application failures follow the Specd Error Contract and extend `SpecdError`.
- Expected validation does not use generic `Error`.
- New error classes need JSDoc with code and metadata.
- Unexpected system errors may remain generic `Error`.

### Implementation Status

- Design and code: this change emits no new thrown errors. Zero or ambiguous hierarchy candidates produce no edge.
- Missing caller workspace identity likewise emits no fallback edge.
- No new error classes.
- Pre-existing `registerAnalysis` still throws generic `Error` if the file was not registered. That path was not changed.

### Discrepancies

None introduced by this change.

### Test Coverage

Zero-candidate and ambiguous-candidate tests assert that no `EXTENDS` edge is emitted, matching the "missing edge, not thrown error" contract.

### Missing Tests

None required by the error-handling spec for this change.

### Summary counts

- Requirements checked: 3
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/logging

### Requirements Summary (scoped to this change)

- Production logging uses the project logging abstraction.
- Direct `console.log/warn/error` in production code should be avoided.

### Implementation Status

- Grep of the two changed production files found no `console.` calls.
- The change adds no logging.

### Discrepancies

None.

### Test Coverage

N/A. No logging behaviour was added.

### Missing Tests

None.

### Summary counts

- Requirements checked: 1
- Implemented: 1
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## default:\_global/portability

### Requirements Summary (scoped to this change)

Requested "if present". `default:_global/portability` is not in `specs/_global/` and is not in the default workspace spec list. Production portability lives in `default:_global/cross-platform`. Test portability lives in `default:_global/testing`.

### Implementation Status

Spec absent. Cross-platform checks that this change can affect:

- Adapter lookup uses `splitWorkspaceIdentity` on logical file ids, not host path separators.
- PHP namespace separator `\` is language syntax, not a filesystem path.
- Indexer fixtures use `os.tmpdir()` and `node:path` `join`.
- Logical fixture ids such as `ws:src/Parent.php` keep `/`.
- No new `process.platform` branches, shell spawns, or hardcoded `/tmp` in production code.

### Discrepancies

None against the live cross-platform rules for this change surface.

### Test Coverage

Indexer test is the only new disk-touching test; it uses portable temp paths. Adapter tests use logical ids, not host absolute paths.

### Missing Tests

None required for this change. No new platform-specific production branch was added.

### Summary counts

- Requirements checked: 4 (cross-platform rules scoped to this change; portability spec absent)
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0
- Spec absent: yes (`portability`); audited `cross-platform` instead

---

## default:\_global/continuous-integration

### Requirements Summary (scoped to this change)

Relevant only if the change touches CI or adds tests that must run on the three-OS matrix. The workflow must keep macos/ubuntu/windows, Node 22, pnpm 10.6.5, and `pnpm test` including `@specd/code-graph`. Failures must be fixed in code, not by skipping runners.

### Implementation Status

- No `.github/workflows/ci.yml` change.
- New tests were added to existing `@specd/code-graph` Vitest files, so they remain inside the CI package list.
- Local targeted Vitest passed on this macOS host. Windows/Linux were not executed in this audit.

### Discrepancies

None in workflow files. Cross-OS execution of the new tests is unverified here; the fixtures look portable.

### Test Coverage

CI coverage is the existing three-OS job. This audit did not run that job.

### Missing Tests

None. CI does not require extra tests beyond the package suite.

### Summary counts

- Requirements checked: 3
- Implemented: 3
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## Change spec deltas vs globals

The merged `code-graph:php-language-adapter` deltas do not contradict the globals above:

- Adapter work stays in infrastructure; hydration stays in application.
- Tests stay in Vitest `.spec.ts` files.
- Docs update is package reference, not a new CLI contract.
- Unresolved names stay missing edges, not new error types.
- Verify scenarios use GIVEN/WHEN/THEN.

---

## Combined totals

| Global                                      | Checked | Implemented | Partial | Missing | Discrepancies | Missing tests |
| ------------------------------------------- | ------: | ----------: | ------: | ------: | ------------: | ------------: |
| architecture                                |       7 |           7 |       0 |       0 |             0 |             0 |
| conventions                                 |       8 |           8 |       0 |       0 |             0 |             0 |
| testing                                     |       9 |           6 |       3 |       0 |             3 |             0 |
| docs                                        |       6 |           6 |       0 |       0 |             0 |             0 |
| eslint                                      |       6 |           6 |       0 |       0 |             0 |             0 |
| commits                                     |       0 |           0 |       0 |       0 |             0 |             0 |
| spec-layout (absent; delta layout checked)  |       1 |           1 |       0 |       0 |             0 |             0 |
| error-handling-conventions                  |       3 |           3 |       0 |       0 |             0 |             0 |
| logging                                     |       1 |           1 |       0 |       0 |             0 |             0 |
| portability (absent; cross-platform scoped) |       4 |           4 |       0 |       0 |             0 |             0 |
| continuous-integration                      |       3 |           3 |       0 |       0 |             0 |             0 |
| **Total**                                   |  **48** |      **45** |   **3** |   **0** |         **3** |         **0** |

All three discrepancies are in `default:_global/testing`:

1. New session test title is not given/when/then.
2. New indexer test reuses partial `SpecRepository` mock `as unknown as SpecRepository`.
3. New indexer test reads store internals through `as unknown as { relations }`.

No production layering, JSDoc, kebab-case, `any`, docs, error-handling, or logging violations were found on this change surface. Targeted tests passed (188). ESLint on the changed TypeScript files passed.
