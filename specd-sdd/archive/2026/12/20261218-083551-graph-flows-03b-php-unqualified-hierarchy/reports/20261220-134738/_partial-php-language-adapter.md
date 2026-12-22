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
