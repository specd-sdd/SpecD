# Specs compliance report

- **Mode:** change
- **Change:** `graph-flows-03b-php-unqualified-hierarchy`
- **Timestamp:** 20261221-123832
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`
- **Graph at verification:** current after re-index; later `CONTENT_KNOWN_STALE` during audit because the working tree is uncommitted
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
- `default:_global/spec-layout` (absent)
- `default:_global/error-handling-conventions`
- `default:_global/logging`
- `default:_global/cross-platform`
- `default:_global/continuous-integration`

## Aggregated counts

| Batch                              | Requirements / checked | Implemented / conformant | Partial | Missing impl | Discrepancies | Missing tests |
| ---------------------------------- | ---------------------: | -----------------------: | ------: | -----------: | ------------: | ------------: |
| Change spec `php-language-adapter` |                     16 |                       15 |       1 |            0 |             5 |            10 |
| Dependency specs                   |                     80 |                       72 |       8 |            0 |             9 |            12 |
| Global specs (scoped)              |                     67 |                       55 |       4 |            0 |             6 |             0 |
| **Total**                          |                **163** |                  **142** |  **13** |        **0** |        **20** |        **22** |

No requirement was scored as a confirmed missing implementation.

## Highest-priority review items

1. Unqualified fallback currently keys a matching `use` only through a resolved `importMap` entry. A matching but unresolved `use` can still fall through to same-surface simple-name lookup. The merged PHP requirement orders a matching `use` import first and says fallback applies when there is no matching `use` import.
2. `docs/code-graph/index.md` groups `\Parent` with the unqualified “after a matching `use` import” order. Implementation and the change spec skip `use` aliases for leading-backslash simple names.
3. Workspace-integration any-workspace PHP FQN identity and uniqueness prohibition remain in tension with same-workspace `\Parent` / unique hierarchy candidates, unless those sentences are read as import-only / namespaced-FQN-only.
4. Trait fallback still emits `USES_TYPE` with `hierarchyKind: 'trait'`, which sits outside the shared `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` vocabulary. This mapping is pre-existing and extended by this change.
5. Remaining test-strength gaps: implements/trait fallback metadata, global/`\Parent` sourceRange, enum candidate, same-file `\Parent` namespace cases, incremental indexer hydration of a namespace-less parent.
6. Previously flagged follow-ups are closed on current files: fallback precedence/sourceRange/shared facts for the unique same-namespace parent, mismatched-kind implements/trait, `\Parent` alias skip, `\Parent` workspace isolation, hydration of namespace-less compact analysis, session given/when/then title, complete `SpecRepository` mock, indexer `getExtendedTargets`/`getOverriddenTargets`, and `docs/code-graph/language-adapters.md`.

Several dependency findings (compact-session omission of in-memory hierarchy facts, PSR-4 `path.resolve`, non-workspace-keyed qualified-name map, Pass 1 same-file hierarchy descriptors) are pre-existing and were listed as out of scope in the change design.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit (merged spec/verify via `changes spec-preview`)  
Auditor constraint: read-only; this file is the only write.

## Graph freshness

`node packages/cli/dist/index.js graph stats --format toon` reported:

- `state: stale`
- `knownStaleSinceLastIndex: true`
- `contentFresh: false`
- `reasonCodes: CONTENT_KNOWN_STALE`
- `lastIndexedAt: 2026-12-21T11:27:58.236Z`
- `lastIndexedRef: e66e68fb1`

The user instruction was to report staleness and still audit. The graph was **not** re-indexed. Symbol/file lookups below used `graph search` / `graph impact` against that stale index, then current source and tests were read as fallback.

Merged artifacts used:

- `changes spec-preview ... --artifact specs --format toon`
- `changes spec-preview ... --artifact verify --format toon`

Targeted tests: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts` → **3 files, 192 tests, all passed**.

## Requirements Summary

The merged spec contains **16** requirements:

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
16. Single-pass AST traversal and cached namespace resolution _(extended by this change with session-cached hierarchy candidate groups)_

The merged verify artifact contains **93** scenarios. Eighteen of those belong to requirement 12; requirement 16 now has two scenarios.

This change’s implementation surface is concentrated in:

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`resolveWrittenType`, `lookupUniqueHierarchyCandidate`, `getOrBuildHierarchyCandidateGroups`, `hierarchyClauseMetadata`)
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (`hydratePersistedFile`, `addRelations`)
- `packages/code-graph/src/application/use-cases/index-code-graph.ts` (hydration of retained files; cross-file `OVERRIDES` from `EXTENDS`/`IMPLEMENTS`)

## Implementation Status

| #   | Requirement                                                       | Status      | Evidence                                                                                                                                                                                                                                               |
| --- | ----------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Supported files and deterministic analysis                        | implemented | `languages()` → `['php']`; `extensions()` → `{ '.php': 'php' }`; `analyzeFile` parses once, registers `session.parserResources` immediately after `parse`, returns draft without AST nodes.                                                            |
| 2   | PHP parser-authoritative structural extraction                    | implemented | Hierarchy names and ranges come from `base_clause` / `class_interface_clause` / `use_declaration` parser nodes in `collectPhpTypeInfo`. Pass 2 consumes `parserState.typeInfos`.                                                                       |
| 3   | Declaration extraction and ranges                                 | implemented | Classes, interfaces, traits (`SymbolKind.Type`), enums, members, properties/constants/enum cases extracted with construct + selection ranges.                                                                                                          |
| 4   | PHP logical identity and declaring owners                         | implemented | Members use declaring type owner; `parentId` set on container.                                                                                                                                                                                         |
| 5   | Namespaces, use aliases, and Composer resolution                  | implemented | `packageResolution` + `qualifiedNameResolution` present; Pass 2 uses prepared session maps. Qualified-name map is filled only when a namespace exists.                                                                                                 |
| 6   | Resolution manifests                                              | implemented | `resolutionManifests()` returns `['composer.json']`.                                                                                                                                                                                                   |
| 7   | Static and framework dependency facts                             | implemented | Literal require/include and registered loaders; `resolveGraphPath` / `toPortableGraphPath` used for graph keys.                                                                                                                                        |
| 8   | Scoped bindings, calls, types, and construction                   | implemented | Binding/call facts drive `IMPORTS`/`CALLS`/`CONSTRUCTS`/`USES_TYPE`.                                                                                                                                                                                   |
| 9   | PHP enclosing this, promoted properties, and same-namespace calls | implemented | `$this` binding, promoted properties, same-namespace short names, `phpQualifiedName` metadata.                                                                                                                                                         |
| 10  | PHP caller containment and declaration classification             | implemented | Innermost callable containment; lexical bindings stay non-logical.                                                                                                                                                                                     |
| 11  | PHP hierarchy and provenance evidence                             | implemented | `EXTENDS`/`IMPLEMENTS`/trait `USES_TYPE`; imported clauses keep import provenance; trait adaptation with `{` is skipped.                                                                                                                               |
| 12  | PHP unqualified and global hierarchy resolution                   | partial     | Unique same-workspace fallback, leading-backslash global lookup, hydration, compact steps, and cross-file overrides are present. A matching but unresolved `use` import can still fall through to same-surface simple-name lookup (see Discrepancies). |
| 13  | Public surface and capability truthfulness                        | implemented | `capabilities().hierarchy === true`, `buildContext === false`; no public re-exports for `use` aliases.                                                                                                                                                 |
| 14  | Bounded PHP member classification and compact state               | implemented | Direct-member evidence collected once per owner; compact parser state omits routine source.                                                                                                                                                            |
| 15  | PHP symbol contracts and file descriptions                        | implemented | Header PHPDoc, declaration text, return/throws contracts covered by existing tests.                                                                                                                                                                    |
| 16  | Single-pass AST traversal and cached namespace resolution         | implemented | Pass 1 uses one `buildAstKindIndex`; namespace groups and hierarchy candidate groups are session-cached, including the global surface and hydrated namespace-less parents.                                                                             |

Counts: **requirements 16, implemented 15, partial 1, missing 0**.

### Requirement 12 — current behaviour

Unqualified names (`!written.includes('\\')`) resolve as:

1. `context.resolvedImports.importMap.get(written)`
2. same-file `infoByName`
3. exactly one class-like candidate on the caller workspace surface (`declared namespace` or `''`)

Leading-backslash simple names (`\Parent`) skip the import map, use same-file lookup only when the caller has no namespace, then look up the global surface of the caller workspace. Nested `\A\Base` and relative `Other\Base` stay on `findSymbolByQualifiedName`.

Fallback metadata sets `precedence`, optional `sourceRange`, and `reason` (`php-same-namespace` or `php-global-namespace`). It does not set `importProvenance.kind = 'import'`. Non-compact `InMemoryIndexSession.addRelations` copies `sourceRange` into shared hierarchy facts. Compact sessions still record `kind: extends:0` (and implements/trait equivalents) resolution steps.

`hydratePersistedFile` always stores compact analysis, including when `namespace` is absent, and does **not** insert a namespace-less simple name such as `Parent` into the qualified-name map.

`getOrBuildHierarchyCandidateGroups` includes files with empty namespace, skips `category === 'test'`, keeps top-level class/interface/enum/trait (`SymbolKind.Type` for traits), and falls back to `session.findSymbolsByFile` when analysis symbols are present via hydration.

### Follow-up claims re-checked against current files

| Claim                                                                                           | Current finding                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fallback tests assert precedence, sourceRange, shared hierarchy facts, compact resolution steps | **Mostly true.** The unique same-namespace parent test asserts `reason`, `precedence`, `sourceRange`, no import provenance, and matching shared facts. The compact-step test asserts `extends:0`. Global and leading-backslash tests assert precedence/reason, not `sourceRange`. Implements/trait fallback tests assert edge existence only. |
| Mismatched-kind implements/trait candidates                                                     | **True.** Test `given unique class Contract and class Loggable...` expects `IMPLEMENTS`/`USES_TYPE` to classes. Code applies no clause-kind filter.                                                                                                                                                                                           |
| `\Parent` ignores use alias                                                                     | **True.** Test supplies `importMap` for `Parent` and still expects the global class. `resolveWrittenType` does not consult `use` for leading-backslash simple names.                                                                                                                                                                          |
| `\Parent` workspace isolation                                                                   | **True.** Test `given a global Parent in ws-a...` expects no cross-workspace edge. Lookup is workspace-keyed.                                                                                                                                                                                                                                 |
| Hydrated compact analysis including namespace-less parents                                      | **True.** Adapter hydration test covers namespaced and namespace-less parents. Session test stores compact analysis without filling the qualified-name map.                                                                                                                                                                                   |
| Session hydration given/when/then                                                               | **True for the new test.** `given a hydrated namespace-less PHP file, when analysis is restored, then...`. Older `Hydrated files fill the qualified-name lookup` still lacks Given/When/Then.                                                                                                                                                 |
| Indexer uses `getExtendedTargets` / `getOverriddenTargets`                                      | **True in the test**, not in production indexer code. `index-code-graph.spec.ts` asserts those store queries after a full PHP index. Production override derivation walks in-memory `EXTENDS`/`IMPLEMENTS` maps.                                                                                                                              |
| Complete SpecRepository mock                                                                    | **True.** `MockSpecRepository` extends `SpecRepository` and implements the port methods; unused writes throw `not implemented`.                                                                                                                                                                                                               |
| `docs/code-graph/language-adapters.md` pointer                                                  | **True.** Checklist item 2 documents unqualified and `\Parent` fallback and points at `index.md#imported-hierarchy-evidence`. `docs/code-graph/index.md` has the matching paragraph.                                                                                                                                                          |

## Discrepancies

Neither spec nor code is treated as source of truth. Each item lists both readings.

### D1. Matching but unresolved `use` import can still take the unqualified fallback

**Spec reading.** Requirement 12 resolves an unqualified hierarchy name that “has no matching `use` import”. Order is (1) matching `use` import, (2) same-file declaration, (3) unique same-surface candidate. “A `use` import MUST keep its import target even when exactly one same-namespace or global declaration of the short name also exists.” A written `use Other\Ns\Parent` is a matching import of `Parent` even if `Other\Ns\Parent` is not indexed.

**Code reading.** `resolveWrittenType` treats a `use` as present only when `importMap` contains the local name. If the import is unresolved, `importedId` is undefined and lookup continues to same-file then unique same-surface fallback. A file that writes `use Other\Ns\Parent; class Child extends Parent` can therefore emit `EXTENDS` to a different same-namespace `Parent`.

**Why both can be argued.** PHP itself binds `Parent` to the imported name and does not fall back to the current namespace when the imported class is missing. The code’s import-map check matches “resolved import wins” tests, which only cover a successfully resolved `use`. The spec’s “matching `use` import” can also be read as “a `use` that resolved to a target”.

### D2. Trait candidates are `SymbolKind.Type`, while the spec says “trait”

**Spec reading.** “Class-like candidates SHALL be top-level symbols of kind class, interface, enum, or trait.”

**Code reading.** PHP traits are extracted as `SymbolKind.Type`. `isPhpClassLikeKind` accepts Class, Interface, Enum, and Type. Existing declaration tests already expect “trait declarations as type”.

**Why both can be argued.** The shared symbol model has no distinct Trait kind, so Type is the adapter’s trait projection. A literal reading of requirement 12 would look for a trait kind that this adapter never emits.

### D3. Shared hierarchy facts for fallback edges exist on non-compact sessions; the production indexer is compact

**Spec reading.** “On a non-compact session the fallback edge SHALL have matching shared hierarchy evidence with that range and resolved target. Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence.” `code-graph:language-adapter` also says an adapter advertising `hierarchy: true` SHALL emit shared hierarchy facts consistent with persisted hierarchy relations, and empty hierarchy output for resolvable syntax is a capability violation.

**Code reading.** Pass 1 `buildReferenceFacts` emits hierarchy facts only for same-file parents. Cross-file fallback facts are created later by `InMemoryIndexSession.addRelations` from Pass 2 relations. Compact sessions skip storing those facts and keep resolution steps. `IndexCodeGraph` always constructs `InMemoryIndexSession({ compactMemory: true })` and persists `session.getResolutionSteps()`, not `getHierarchyFacts()`.

**Why both can be argued.** The PHP requirement explicitly splits compact vs non-compact evidence, and compact indexer behaviour matches the step clause. The language-adapter capability text can still be read as requiring persisted shared hierarchy facts for every resolvable hierarchy edge, including fallback edges, on the production compact path.

### D4. Incremental indexer fixture does not exercise unqualified fallback hydration

**Spec reading.** Requirement 12 “SHALL hold on a full index and on an incremental index in which the parent file was not reanalyzed and is visible through hydrated session symbols and the compact analysis stored for that hydrated file.”

**Code reading.** `hydratePersistedFile` now always stores compact analysis. Adapter tests hydrate a namespaced parent and a namespace-less parent and then resolve a reanalyzed child. The existing incremental PHP indexer test uses `use App\Service` and does not include unqualified `extends Parent` or `\Parent`.

**Why both can be argued.** Session/adapter tests demonstrate the hydration contract the indexer calls. The indexer-level incremental fixture still does not prove that a retained PHP parent plus a changed child keep the fallback `EXTENDS`/`OVERRIDES` after a real incremental run.

### D5. Graph index is stale relative to current content

**Spec/process reading.** Workspace protocol says a stale graph should be re-indexed before graph-first research.

**Audit instruction reading.** This audit was told the graph was expected current; if stale, report it and still audit.

**Finding.** Staleness was reported above. Current files were inspected directly after graph navigation. Line numbers from the stale index matched the files read in this audit, but that is not a freshness guarantee.

## Test Coverage

Targeted vitest run passed. Change-specific coverage in `php-language-adapter.spec.ts` (`describe('unqualified and global hierarchy resolution')`) maps to the 18 new verify scenarios as follows.

| Verify scenario                                 | Test                                  | Assertion strength                                                                    |
| ----------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------- |
| Unique same-namespace parent                    | present, Given/When/Then              | Strong: edge, no import provenance, precedence, sourceRange, shared facts             |
| Unique implements and trait use                 | present                               | Edges only; no precedence/sourceRange/shared facts                                    |
| Mismatched-kind implements/trait                | present                               | Edges only                                                                            |
| Unique global parent, both files namespace-less | present                               | Precedence and no import provenance; no sourceRange                                   |
| Leading-backslash from namespaced caller        | present                               | Target, `php-global-namespace`, precedence; asserts qualified-name map omits `Parent` |
| Leading-backslash ignores use alias             | present                               | Target isolation                                                                      |
| Ambiguous same-surface names                    | present                               | Namespaced `Parent`, global `Parent`, and `\Parent`                                   |
| Zero candidates                                 | present                               | No edge                                                                               |
| Use import wins                                 | present                               | Import target + import provenance                                                     |
| Same-file declaration, no second edge           | present                               | Exactly one edge to same-file parent                                                  |
| Relative qualified name stays qualified         | present                               | Does not fall back to same-namespace `Base`; global caller resolves `Other\Base`      |
| Function homonym                                | present                               | Targets class                                                                         |
| Test-category exclusion and test caller         | present                               | Both halves of the scenario                                                           |
| Same namespace, other workspace                 | present                               | No edge                                                                               |
| Leading-backslash, other workspace              | present                               | No edge                                                                               |
| Fallback derives cross-file OVERRIDES           | present in `index-code-graph.spec.ts` | Full index; `getExtendedTargets` / `getOverriddenTargets`                             |
| Hydrated parent with compact analysis           | present                               | Namespaced and namespace-less parents                                                 |
| Compact indexing records fallback step          | present                               | `extends:0` step                                                                      |

Requirement 16 new scenario “Hierarchy candidate groups are cached once and include the global surface” has a Given/When/Then test that reuses `php-hierarchy-candidate-groups` and resolves a hydrated namespace-less parent. It does not instrument “does not scan every indexed file once per hierarchy clause”; it infers reuse from adapter-state identity.

Session coverage: `in-memory-index-session.spec.ts` has the new Given/When/Then hydration test.

Docs: `docs/_global` requires `docs/code-graph/` as package reference. The change’s PHP fallback is documented in `docs/code-graph/index.md` and `docs/code-graph/language-adapters.md`.

Port mocks: indexer tests use `makeMockSpecRepository()`, a complete `SpecRepository` subclass.

Pre-existing requirements remain covered by the large PHP adapter suite. Many older tests still use non-GWT titles (`it('extracts class declarations')`, `it('creates EXTENDS for imported types')`, parser-resource test `registers SgRoot...`). `_global/testing` requires `"given <state>, when <action>, then <outcome>"` for behaviour tests.

## Missing Tests

1. **Unresolved matching `use` vs fallback.** No test writes `use Other\Ns\Missing; class Child extends Parent` with a unique same-namespace `Parent`. This is the D1 gap.
2. **Same-file `\Parent` only when the caller has no namespace.** No test for a namespace-less file that declares `Parent` and `Child extends \Parent`. No test for a namespaced file that declares `Parent` and writes `extends \Parent` (must not bind the same-file namespaced class).
3. **Enum as a unique hierarchy candidate.** Spec includes enum in the class-like set; tests use class/interface/trait.
4. **Implements/trait fallback metadata.** Unique implements/trait tests do not assert precedence, sourceRange, absence of import provenance, or shared hierarchy facts.
5. **Global / leading-backslash sourceRange.** Those tests assert precedence/reason, not the parser range required by the general fallback metadata clause.
6. **Indexer incremental hydration of a namespace-less parent.** Adapter tests hydrate in memory; `index-code-graph-incremental.spec.ts` PHP fixture uses imported `App\Service`, not unqualified/`\Parent` fallback.
7. **PHP parse-throw still releases the parse result.** Verify scenario “A failure during traversal still releases the parse result” has no PHP-specific throwing analysis test. The existing parser-resource test covers register + close, not throw-during-traversal.
8. **Registration-before-traversal ordering.** The PHP parser-resource test checks that a resource is registered, not that registration happens before traversal.
9. **Single-pass / no per-clause scan instrumentation.** Requirement 16 still has no visit-count assertion for one DFS pass or for “does not scan every indexed file once per hierarchy clause”.
10. **Given/When/Then naming on older PHP and session tests.** Change-specific tests mostly comply; much of `php-language-adapter.spec.ts` and `Hydrated files fill the qualified-name lookup` do not.

Missing-test count used below: **10**.

## Spec Dependency Chain

Direct dependencies declared by the merged spec:

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`

### `code-graph:language-adapter`

Consistent points:

- PHP adapter implements the required core (`languages`, `extensions`, `resolutionManifests`, `analyzeFile`, `resolveImports`, `buildRelations`) and the Composer/qualified-name facets.
- Parser resource registration happens immediately after parse.
- `hierarchy: true` is advertised while hierarchy relations and (on non-compact sessions) shared facts/steps are produced.
- Unresolved imports do not guess a first candidate.

Tension: language-adapter “Hierarchy evidence consistency” requires shared hierarchy facts for resolvable hierarchy syntax. Production compact indexing persists resolution steps and physical `EXTENDS`/`IMPLEMENTS` relations; fallback shared facts are reconstructed in non-compact sessions from relation metadata. See D3.

### `code-graph:symbol-model`

Consistent points:

- `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` keep the model’s type-to-type and method-to-method meanings.
- Fallback edges are physical hierarchy relations, not import declarations.
- Trait composition is normalized to `USES_TYPE` with `hierarchyKind: 'trait'`.

Tension: requirement 12 names candidate kind “trait”; the symbol model / PHP adapter project traits as `SymbolKind.Type`. See D2.

### `code-graph:workspace-integration`

Consistent points:

- Workspace-prefixed file identities keep symbols unique across workspaces.
- Workspace-integration forbids inferring a cross-workspace target from a global same-name match. Requirement 12’s same-workspace simple-name fallback follows that rule; tests cover `ws-a`/`ws-b` isolation for both `Parent` and `\Parent`.
- Exact qualified-name identity may still match in any workspace; `\Parent` is specified and implemented as same-workspace global simple-name lookup, not as an any-workspace qualified name.

### `code-graph:graph-path-identity`

This change does not alter path identity. Require/include and PSR-4 candidate construction still go through `resolveGraphPath` / `toPortableGraphPath`. Existing Windows-drive and UNC require tests remain in the PHP suite. No new contradiction with portable `/` identities was found.

## Summary counts

| Metric                    | Count                       |
| ------------------------- | --------------------------- |
| Requirements              | 16                          |
| Implemented               | 15                          |
| Partial                   | 1                           |
| Missing                   | 0                           |
| Discrepancies             | 5                           |
| Missing tests             | 10                          |
| Verify scenarios (merged) | 93                          |
| Targeted tests run        | 192 passed / 0 failed       |
| Graph stale               | yes (`CONTENT_KNOWN_STALE`) |

---

# Partial audit: code-graph dependency specs

**Change:** `graph-flows-03b-php-unqualified-hierarchy`  
**Mode:** change audit of dependency specs (not in the change)  
**Specs audited:** `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`  
**Change spec checked for contradiction:** merged `code-graph:php-language-adapter` via `changes spec-preview`  
**CLI:** `node packages/cli/dist/index.js`  
**Graph:** `graph stats` reported `contentFresh: false`, `reasonCodes: CONTENT_KNOWN_STALE` (core workspace `CONTENT_KNOWN_STALE`; other workspaces `NOT_ASSESSED`). Re-index was not run: this audit is read-only and may write only this report. Graph search/impact still resolved the PHP hierarchy, hydration, and path-identity symbols used below.

Neither spec nor code is treated as source of truth. Each discrepancy lists both interpretations.

Focus: whether the change’s PHP hierarchy fallback (unqualified names, `\Parent`, same-workspace uniqueness, hydration of namespace-less files, fallback not treated as import provenance) conforms to or contradicts these dependency specs.

---

## 1. `code-graph:language-adapter`

### Requirements Summary

40 requirements. Shared adapter port, facets, full-file analysis, import/qualified-name resolution, hierarchy extraction, hierarchy evidence, capability truthfulness, and built-in adapter specialization.

Change-relevant contracts:

- **Hierarchy extraction:** emit `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` when the target is resolvable; unresolvable targets are dropped; inheritance-adjacent constructs MAY normalize into those three types, otherwise MUST be dropped rather than adding a new relation type.
- **Hierarchy evidence consistency:** `hierarchy: true` requires shared hierarchy facts and ordered provenance steps consistent with persisted `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`. Empty output for supported resolvable hierarchy is a capability violation.
- **Import specifier resolution:** Pass 2 uses shared session lookups; PHP MUST use common file/symbol lookups; Pass 2 MUST NOT probe the filesystem.
- **Qualified-name resolution facet:** `build` / `resolveToPath` from prepared metadata.
- **Built-in adapter specialization:** a specific adapter spec MAY be stricter than this general contract and MUST NOT weaken shared safety or determinism.
- **Call resolution:** multi-file namespace free calls MAY use a unique package-level candidate; zero or many candidates yield no edge.

### Implementation Status

| Requirement                                                 | Status      | Notes                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LanguageAdapter interface                                   | implemented | `PhpLanguageAdapter` implements the required core.                                                                                                                                                                                                                                         |
| Adapter facet model                                         | implemented | PHP exposes package and qualified-name facets.                                                                                                                                                                                                                                             |
| Package resolution facet                                    | implemented | Composer `packageResolution` present.                                                                                                                                                                                                                                                      |
| Relative import resolution facet                            | implemented | PHP relative/require path uses session lookups.                                                                                                                                                                                                                                            |
| Qualified-name resolution facet                             | implemented | PHP `qualifiedNameResolution.build` / `resolveToPath`.                                                                                                                                                                                                                                     |
| Symbol reference syntax facet                               | implemented | Present on built-in adapters.                                                                                                                                                                                                                                                              |
| Re-export linking facet                                     | implemented | PHP publishes no public re-export bindings, matching the PHP spec.                                                                                                                                                                                                                         |
| Package import resolution context                           | implemented | Shared helpers used by `resolveImports`.                                                                                                                                                                                                                                                   |
| Full-file analysis contract                                 | implemented | `analyzeFile` returns one draft.                                                                                                                                                                                                                                                           |
| Parser-owned resource registration                          | implemented | Parse result registered in session parser scope.                                                                                                                                                                                                                                           |
| Parser-authoritative structural fact extraction             | implemented | Tree-sitter/ast-grep extraction.                                                                                                                                                                                                                                                           |
| Unified built-in adapter migration                          | implemented | Built-in adapters share the port.                                                                                                                                                                                                                                                          |
| Language detection                                          | implemented | Extension map via adapter registry.                                                                                                                                                                                                                                                        |
| Import declaration extraction                               | implemented | PHP `use` / file-only imports extracted.                                                                                                                                                                                                                                                   |
| Call resolution                                             | implemented | Deterministic call facts; unresolved dropped.                                                                                                                                                                                                                                              |
| Qualified reference resolution                              | implemented | Shared helper path; PHP uses namespace facts separately.                                                                                                                                                                                                                                   |
| Semantic caller containment                                 | implemented | Innermost caller rules.                                                                                                                                                                                                                                                                    |
| Scoped binding fact extraction                              | implemented | Binding facts emitted in Pass 1.                                                                                                                                                                                                                                                           |
| Built-in multi-language dependency coverage                 | implemented | TS/JS/Python/Go/PHP adapters registered.                                                                                                                                                                                                                                                   |
| Detectable dependency boundary                              | implemented | No project-code execution.                                                                                                                                                                                                                                                                 |
| Hierarchy extraction                                        | partial     | `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` emitted when resolvable. Trait use is persisted as `USES_TYPE` with `hierarchyKind: 'trait'`. This change extends that mapping to unqualified/global fallback. See D4.                                                                                  |
| Package identity extraction                                 | implemented | Composer identity.                                                                                                                                                                                                                                                                         |
| Import specifier resolution                                 | partial     | Session lookups used. PHP PSR-4 prepare still calls `path.resolve` then `toPortableGraphPath` (`php-language-adapter.ts` ~1572, ~1584). Pre-existing; change design lists it out of scope. See D7.                                                                                         |
| Tree-sitter query patterns                                  | implemented | Adapter-owned queries.                                                                                                                                                                                                                                                                     |
| Adapter registry                                            | implemented | Registry resolves adapters by extension.                                                                                                                                                                                                                                                   |
| Resolver capability declaration                             | implemented | PHP advertises `hierarchy: true`.                                                                                                                                                                                                                                                          |
| Built-in adapter specialization                             | implemented | PHP spec is the language-specific contract. Merged PHP fallback is stricter (same-workspace) than any-workspace FQN import lookup.                                                                                                                                                         |
| Logical declaring-owner facts                               | implemented | PHP logical owners emitted.                                                                                                                                                                                                                                                                |
| Member semantics and declaration parent                     | implemented | Adapter emits `parentId`.                                                                                                                                                                                                                                                                  |
| Human reference parse and render                            | implemented | Adapter syntax facet.                                                                                                                                                                                                                                                                      |
| Re-export public bindings                                   | implemented | PHP does not invent module re-exports.                                                                                                                                                                                                                                                     |
| Hierarchy evidence consistency                              | partial     | Non-compact sessions record facts/steps from Pass 2 `addRelations`, including fallback `EXTENDS`. Production indexer uses `compactMemory: true` (`index-code-graph.ts` ~1103), which omits in-memory `HierarchyFact` objects and still records steps. Pre-existing compact design. See D5. |
| Complete symbol source ranges                               | implemented | Ranges on extracted symbols.                                                                                                                                                                                                                                                               |
| Declaration classification policy                           | implemented | Adapter declaration policy.                                                                                                                                                                                                                                                                |
| Cross-language semantic conformance suite                   | implemented | `language-adapter-conformance.spec.ts` exists.                                                                                                                                                                                                                                             |
| Adding a language adapter                                   | implemented | New language still adapter-only in the general rule. This change also edits `InMemoryIndexSession.hydratePersistedFile`; that is a follow-up to an existing language, not a new adapter. See D8.                                                                                           |
| Bounded per-file structural analysis                        | implemented | PHP member classification is bounded.                                                                                                                                                                                                                                                      |
| File description and comment cleaning                       | implemented | PHPDoc cleaning.                                                                                                                                                                                                                                                                           |
| Symbol contract extraction                                  | implemented | PHP contracts.                                                                                                                                                                                                                                                                             |
| Return principal, throw, and call-initialized binding facts | implemented | PHP return/throw facts.                                                                                                                                                                                                                                                                    |

**Change conformance (hierarchy fallback):**

- Unqualified `Parent`: `resolveWrittenType` uses import map, then same-file `infoByName`, then unique same-workspace surface candidate (`php-language-adapter.ts` 2744–2773). Matches language-adapter “resolvable type → emit; otherwise drop”.
- `\Parent`: leading-backslash simple name uses global surface, skips `use` alias, same-file only if caller is global (`2724–2741`). Not sent through `findSymbolByQualifiedName`.
- Relative `Other\Base` and nested `\A\Base` stay on the qualified path (`2776–2794`). Existing test at `php-language-adapter.spec.ts` 3768–3780 covers `\A\Base`.
- Fallback metadata from `hierarchyClauseMetadata` does not call `createImportedHierarchyMetadata` (`2671–2686`). Import provenance remains reserved for proven imports.
- Candidate cache iterates `session.getAllFilePaths()`, skips tests, keys by workspace (`2332–2376`). One build per session.
- Zero or many candidates: `lookupUniqueHierarchyCandidate` returns undefined (`2398`).

### Discrepancies

**D4. Trait use persisted as `USES_TYPE` vs hierarchy extraction vocabulary**

- **Origin:** pre-existing mapping; **introduced-by-this-change** extension of that mapping to unqualified and `\Parent` fallback.
- **Spec (language-adapter Hierarchy extraction):** MAY normalize inheritance-adjacent constructs into `EXTENDS`, `IMPLEMENTS`, or `OVERRIDES`; constructs that cannot be normalized without distortion MUST be dropped rather than introducing a new base relation type. Hierarchy evidence consistency names `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`.
- **Spec (merged PHP):** trait-use composition SHALL be extracted; fallback `implements` / trait use emit `IMPLEMENTS` and trait `USES_TYPE`.
- **Code:** `extractHierarchyRelationsFromState` emits `RelationType.UsesType` for traits (`2601–2629`). `addRelations` treats `USES_TYPE` + `hierarchyKind: 'trait'` as hierarchy kind `trait` (`in-memory-index-session.ts` 722–728). `HierarchyFact.kind` is an open `string`. `SYMBOL_TRAVERSAL_RELATION_TYPES` includes `USES_TYPE` as a dependency type, not as a hierarchy type (`relation-type.ts` 39–44). Cross-file `OVERRIDES` collect only `EXTENDS` and `IMPLEMENTS` (`index-code-graph.ts` 2426–2429).
- **Interpretation A (spec drift / PHP specialization):** trait use is composition, not classical inheritance. Mapping it to existing `USES_TYPE` avoids a new relation type and keeps impact traversal, because `USES_TYPE` is already in dependency/traversal sets. PHP spec is allowed to be stricter/more specific.
- **Interpretation B (implementation / PHP-spec bug):** language-adapter required normalization into the three hierarchy types or omission. Trait `USES_TYPE` is a hierarchy-adjacent edge outside that vocabulary, and this change adds more such edges via fallback. Hierarchy evidence consistency still talks only about `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`.

**D5. Compact sessions omit shared hierarchy facts**

- **Origin:** pre-existing compact-memory design; this change’s PHP spec now states compact indexing still records the hierarchy resolution step.
- **Spec (language-adapter):** adapter advertising `hierarchy: true` SHALL emit shared hierarchy facts **and** ordered provenance steps. Empty hierarchy/provenance output for supported resolvable hierarchy is a capability violation.
- **Code:** production `IndexCodeGraph` constructs `new InMemoryIndexSession({ compactMemory: true })`. `addRelations` stores `HierarchyFact` only when `compactMemory` is false (`713–752`) and still records a resolution step. Pass 1 PHP hierarchy descriptors only bind same-file unqualified names (`2006–2044`); cross-file imported and fallback parents are completed in Pass 2.
- **Interpretation A:** language-adapter requires in-memory facts for the generic resolver during indexing; compact production violates that for every PHP hierarchy edge, including the new fallback edges.
- **Interpretation B:** persisted relations plus resolution steps are the durable evidence; compact omission is a memory optimization. The merged PHP spec explicitly allows compact proof via steps, which is a language-specific tightening of verification, not a silent drop of persisted `EXTENDS`.

**D7. PHP PSR-4 `path.resolve` vs “Pass 2 MUST NOT probe the filesystem” / portable resolve**

- **Origin:** pre-existing. Change design lists Composer prepare-once I/O and PSR-4 `path.resolve` as out of scope.
- **Spec:** Pass 2 metadata MUST come from prepared compact state; PHP MUST use shared lookups. `graph-path-identity` requires filesystem resolves that become graph keys to go through `resolveGraphPath`.
- **Code:** prepare path uses `path.resolve(manifestDir, relDir)` then `toPortableGraphPath`. Hierarchy fallback itself does not resolve filesystem paths.
- **Interpretation A:** prepare-time `path.resolve` is I/O-adjacent path canonicalization, not a Pass 2 per-import probe; portable normalization still happens.
- **Interpretation B:** any filesystem resolve that later becomes a graph/index key MUST use `resolveGraphPath`; current prepare path does not.

**D8. Shared session hydration change vs “adding a language MUST NOT change the index session”**

- **Origin:** introduced-by-this-change (`hydratePersistedFile` always stores compact analysis).
- **Spec:** adding a **new** language MUST NOT require indexer/session changes.
- **Code:** hydration now always `analyses.set(...)`, including namespace-less files (`in-memory-index-session.ts` 308–323). Qualified-name fill remains behind `if (file.namespace)` (`325–334`).
- **Interpretation A:** the rule applies to adding a language, not to fixing PHP incremental hierarchy. The session change is language-agnostic and keeps the qualified-name map unchanged.
- **Interpretation B:** observable session behaviour changed for every hydrated file, including non-PHP files; a general session contract moved to serve one adapter.

### Test Coverage

- Hierarchy extraction scenarios (class `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`, unresolvable drop) are covered by adapter tests, including the new `unqualified and global hierarchy resolution` block.
- Fallback `EXTENDS` asserts non-import metadata, `precedence`, `sourceRange`, and non-compact `getHierarchyFacts()` (`php-language-adapter.spec.ts` 2842–2881).
- Compact fallback records `getResolutionSteps()` for same-namespace `extends Parent` (`3252–3276`).
- Qualified-name facet scenarios are covered by PHP adapter tests (`qualifiedNameResolution.build` / PSR-4 `resolveToPath`).
- Import specifier “session lookups, no full symbol scan” is covered by existing PHP import tests.
- Conformance suite file exists.

### Missing Tests

- Language-adapter verify has no scenario for PHP unqualified / `\Parent` hierarchy fallback; coverage lives only in the PHP adapter tests.
- Compact `\Parent` fallback is asserted as an edge (`3223–3249`) but that test does not assert a hierarchy resolution step. The dedicated compact-step test covers only same-namespace `extends Parent`.
- No language-adapter test asserts that compact production indexing still satisfies “emit shared hierarchy facts” for fallback edges.
- Trait fallback tests assert `USES_TYPE` + `hierarchyKind: 'trait'` (`2883–2954`) and do not assert matching non-compact hierarchy facts of kind `trait`.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model` (`SymbolNode`, `Relation`, `RelationType`, hierarchy edge semantics).
- Depended on by: `code-graph:php-language-adapter` (merged preview lists this spec).
- This change does not modify `code-graph:language-adapter`.

---

## 2. `code-graph:symbol-model`

### Requirements Summary

24 requirements. File/symbol/relation model, analysis drafts, lookups, hierarchy semantics, qualified reference facts, logical identity, bindings, coverage facts.

Change-relevant contracts:

- **File node:** optional `namespace` / `namespaceSeparator`; both absent when the file declares no namespace; namespace is stored so a file hydrated without re-analysis still contributes its qualified names; namespace fields do not affect equality.
- **File analysis model:** draft/analysis include namespace or equivalent qualified-name context when the language supports it.
- **Shared indexing lookups:** symbol lookup by file, simple name, and qualified name; Pass 2 uses bounded lookups.
- **Relation types:** closed set including `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`. Shared sets: `SYMBOL_DEPENDENCY_RELATION_TYPES` and `SYMBOL_TRAVERSAL_RELATION_TYPES`.
- **Hierarchy relation semantics:** `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`; adapters MAY normalize inheritance-adjacent constructs into these relations.
- **Qualified reference facts:** syntax only; resolution decided by language-adapter.
- **Logical qualified_name:** stored exact-match spelling for owned members; a symbol with no owner MUST NOT expose a qualified name. This is distinct from the session namespace-qualified map.

### Implementation Status

| Requirement                                       | Status      | Notes                                                                                                                                                                             |
| ------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File node                                         | implemented | `FileNode` has workspace path, `projectRelativePath`, optional namespace pair. Hydration stores analysis even when namespace is absent. See D3 for wording vs qualified-name map. |
| Spec node                                         | implemented | Spec identity and metadata fields.                                                                                                                                                |
| Symbol node                                       | implemented | Location id, ranges, contract fields.                                                                                                                                             |
| File analysis model                               | implemented | Draft/analysis/session state distinct from persisted entities.                                                                                                                    |
| Shared indexing lookups                           | implemented | File/symbol/qualified-name maps on `InMemoryIndexSession`. Hierarchy fallback uses a session-cached grouped lookup, not a full scan per clause.                                   |
| Compact retained analysis state                   | implemented | Compact analysis drops parser-heavy state.                                                                                                                                        |
| Document category                                 | implemented | Document identities workspace-prefixed.                                                                                                                                           |
| SymbolKind enum                                   | implemented | Closed 8-kind enum. PHP traits map to `SymbolKind.Type`; `isPhpClassLikeKind` includes Class/Interface/Enum/Type (`204–210`).                                                     |
| Relation types                                    | implemented | Closed set and shared frozen arrays match the spec.                                                                                                                               |
| Relation value object                             | implemented | Equality by source/target/type.                                                                                                                                                   |
| Hierarchy relation semantics                      | partial     | `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` used for class/interface hierarchy. Trait use remains `USES_TYPE`. See D4.                                                                     |
| Import declaration                                | implemented | Pure syntactic import records.                                                                                                                                                    |
| Scoped binding model                              | implemented | Immutable binding/call facts.                                                                                                                                                     |
| Scoped binding relation output                    | implemented | Deterministic relation emission; unresolved dropped.                                                                                                                              |
| Owner-aware member and static call resolution     | implemented | Owner `parentId` filter.                                                                                                                                                          |
| Qualified reference facts                         | implemented | Optional collection; absent equals empty.                                                                                                                                         |
| Immutability                                      | implemented | Readonly value objects.                                                                                                                                                           |
| Error types                                       | implemented | `SpecdCodeGraphError` hierarchy.                                                                                                                                                  |
| Logical symbol and canonical reference model      | implemented | Logical ids independent of line movement.                                                                                                                                         |
| Declaration, binding, and logical identity layers | implemented | Three layers kept distinct.                                                                                                                                                       |
| Member semantics and symbol spaces                | implemented | kind/dispatch/accessor/nativeKind.                                                                                                                                                |
| First-class binding model                         | implemented | Public/local binding identities.                                                                                                                                                  |
| Evidence-preserving semantic projection           | implemented | Physical relations remain authoritative.                                                                                                                                          |
| Index coverage facts                              | implemented | Per-file coverage states.                                                                                                                                                         |

**Hydration vs qualified-name map (current code):**

```308:334:packages/code-graph/src/application/use-cases/in-memory-index-session.ts
    this.analyses.set(file.path, {
      fileId,
      filePath: file.path,
      contentHash: file.contentHash,
      workspace: file.workspace,
      projectRelativePath: file.projectRelativePath,
      language: file.language,
      ...(file.namespace ? { namespace: file.namespace } : {}),
      ...(file.namespace && file.namespaceSeparator !== undefined
        ? { namespaceSeparator: file.namespaceSeparator }
        : {}),
      symbols: lightweightSymbols,
      imports: [],
      bindingFacts: [],
      callFacts: [],
    })

    if (file.namespace) {
      const targetMap =
        file.category === 'test' ? this.testQualifiedNameSymbolMap : this.qualifiedNameSymbolMap
      const separator = file.namespaceSeparator ?? '.'
      for (const symbol of lightweightSymbols) {
        const qualifiedName = `${file.namespace}${separator}${symbol.name}`
        targetMap.set(qualifiedName, symbol.id)
      }
```

`registerAnalysis` uses the same fill rule (`465–473`). `findSymbolByQualifiedName('Parent')` therefore misses a namespace-less `Parent`. Hierarchy candidate groups read hydrated analysis language/namespace/symbols (`2332–2371`), so a hydrated global parent remains a candidate.

### Discrepancies

**D3. File-node hydration wording vs not filling the qualified-name map for namespace-less files**

- **Origin:** hydration analysis storage is **introduced-by-this-change**; the map-fill rule `if (file.namespace)` is **pre-existing** and intentionally kept.
- **Spec (symbol-model File node):** `namespace` is stored so that a file hydrated from the store without re-analysis still contributes its qualified names. Both fields are absent when the file declares no namespace. Qualified name construction uses namespace + separator + symbol name.
- **Spec (merged PHP):** hydration SHALL store compact analysis even when the parent has no namespace; the session qualified-name map MUST NOT store a namespace-less simple name such as `Parent`.
- **Code:** always stores compact analysis; fills the map only when `file.namespace` is truthy. Test: `in-memory-index-session.spec.ts` 76–97.
- **Interpretation A (tension):** “still contributes its qualified names” can be read as requiring hydrated files to remain lookup-able by name after incremental restore. A global PHP class `Parent` then has no map entry, so any consumer of `findSymbolByQualifiedName('Parent')` still misses it. The new hydration path makes analysis available without making the simple name a qualified identity.
- **Interpretation B (consistent):** a namespace-less file has no qualified names under the File-node construction rule (`namespace` + separator + name). Contributing qualified names applies only when `namespace` is present. Keeping `Parent` off the map preserves the pre-existing identity of the qualified-name map and matches the merged PHP requirement.

**D4 (symbol-model face).** Hierarchy relation semantics list `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` and allow adapters to normalize inheritance-adjacent constructs into **these** relations. Trait `USES_TYPE` is a type-reference relation. Same two interpretations as D4 under language-adapter. `USES_TYPE` is already in the closed relation set, so this is not a new relation type. Traversal of trait composition depends on `USES_TYPE` being in `SYMBOL_TRAVERSAL_RELATION_TYPES` as a dependency edge, not as hierarchy.

**D9. Pass 1 hierarchy facts omit cross-file and `\Parent` parents**

- **Origin:** pre-existing Pass 1 same-file descriptors; this change completes fallback in Pass 2.
- **Spec (File analysis / hierarchy):** analysis facts should be sufficient for later relation building; hierarchy facts describe proven parent owners.
- **Code:** Pass 1 skips any parent name containing `\` and only binds same-file simple names (`2006–2044`). Pass 2 `addRelations` rebuilds facts/steps from emitted relations on non-compact sessions.
- **Interpretation A:** Pass 1 empty hierarchy for resolvable cross-file/`\Parent` syntax is incomplete evidence until Pass 2.
- **Interpretation B:** Pass 1 cannot see other files’ declarations; Pass 2 is the correct completion point. Merged PHP spec and design keep this split.

### Test Coverage

- File namespace optional/paired: `file-node.spec.ts` 193–214.
- Hydrated namespace-less analysis without map fill: `in-memory-index-session.spec.ts` 76–97.
- Hierarchy `EXTENDS` fact pairing: imported-hierarchy provenance test and fallback same-namespace test.
- Relation type closed set / shared arrays: existing symbol-model tests (graph lists omitted tests on those symbols).
- Qualified-name lookup including tests: session spec around lines 70–73.

### Missing Tests

- Symbol-model verify “File namespace is optional and paired” does not assert hydration of a namespace-less file or that the qualified-name map stays empty for `Parent`. That assertion exists only in the session test.
- No symbol-model test that a hydrated namespaced PHP file still contributes `Namespace\Name` to the qualified-name map (the File-node sentence’s positive case).
- No symbol-model test that trait `USES_TYPE` is or is not a hierarchy relation for traversal/overrides.

### Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Depended on by: `code-graph:language-adapter`, `code-graph:php-language-adapter`, `code-graph:graph-path-identity`.
- This change does not modify `code-graph:symbol-model`.

---

## 3. `code-graph:workspace-integration`

### Requirements Summary

13 requirements. Workspace-prefixed identities, discovery, spec resolution, cross-workspace import resolution, gitignore, canonical package identity.

Change-relevant contracts:

- **FileNode path and workspace semantics:** `{workspaceName}:{relativeToCodeRoot}`; `path` is canonical identity.
- **SymbolNode ID includes workspace.**
- **Cross-workspace import resolution:** relative imports stay in the same workspace; package imports use published entry surfaces; **qualified names** — “a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol in any workspace through the exact qualified-name map”. Exact qualified-name lookup used by an import MUST NOT resolve to a test-file symbol. `SymbolIndex` holds all workspaces before Pass 2.
- **Canonical module and package resolution identity:** MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from uniqueness of a name.

### Implementation Status

| Requirement                                       | Status      | Notes                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FileNode path and workspace semantics             | implemented | Workspace-prefixed paths. Hierarchy cache uses `splitWorkspaceIdentity(filePath)?.workspace`.                                                                                                                                                                                                    |
| Drive letters are not workspace names             | implemented | `splitWorkspaceIdentity` returns null for drive-letter paths.                                                                                                                                                                                                                                    |
| SymbolNode ID includes workspace                  | implemented | Ids start with workspace-prefixed `filePath`.                                                                                                                                                                                                                                                    |
| SpecNode workspace field                          | implemented | Spec workspace stored.                                                                                                                                                                                                                                                                           |
| File discovery from codeRoot                      | implemented | Per-workspace discovery.                                                                                                                                                                                                                                                                         |
| Project-relative file lookup                      | implemented | `projectRelativePath` denormalized.                                                                                                                                                                                                                                                              |
| Workspace ownership is decided by discovery rules | implemented | Candidate/owner discovery.                                                                                                                                                                                                                                                                       |
| Spec resolution via SpecRepository                | implemented | Indexer pulls from repository.                                                                                                                                                                                                                                                                   |
| Cross-workspace import resolution                 | partial     | Package/relative/FQN import paths exist. PHP hierarchy fallback is same-workspace and does not use the any-workspace qualified-name map. See D1. Qualified-name map is not workspace-keyed (`qualifiedNameSymbolMap` is `Map<string, string>`); last write wins across workspaces. Pre-existing. |
| WorkspaceIndexTarget                              | implemented | Project graph config shape.                                                                                                                                                                                                                                                                      |
| Per-workspace IndexResult breakdown               | implemented | Per-workspace counts.                                                                                                                                                                                                                                                                            |
| .gitignore handling for codeRoot                  | implemented | VCS-root hierarchical ignore.                                                                                                                                                                                                                                                                    |
| Canonical module and package resolution identity  | partial     | Package imports do not use workspace-wide name uniqueness. PHP hierarchy fallback **does** use uniqueness of a simple name, scoped to caller workspace + namespace surface. See D2.                                                                                                              |

**Current PHP hierarchy workspace behaviour:**

- `lookupUniqueHierarchyCandidate` reads only `byWorkspace.get(workspace)` (`2388–2398`).
- Tests: `ws-b` child does not target `ws-a` namespaced `Parent` (`3197–3209`); `ws-b` `extends \Parent` does not target `ws-a` global `Parent` (`3212–3220`).
- `\Parent` does not call `findSymbolByQualifiedName`. Test asserts `findSymbolByQualifiedName('Parent')` is undefined (`2983`).
- PHP `use` imports still resolve through `qualifiedNames.get(imp.specifier)` with no workspace filter (`2117–2118`). That import path is unchanged by this change.

### Discrepancies

**D1. Any-workspace fully qualified PHP class identity vs same-workspace `\Parent`**

- **Origin:** any-workspace FQN import rule is **pre-existing**. Same-workspace `\Parent` hierarchy rule is **introduced-by-this-change** (merged PHP spec now states it explicitly).
- **Spec (workspace-integration Cross-workspace import resolution):** a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol **in any workspace** through the exact qualified-name map.
- **Spec (merged PHP Namespaces):** a `use` import SHALL first resolve through the exact fully qualified name map; a qualified name is the language’s symbol identity, so an exact match in any workspace is the target. A short class name MUST NOT be matched across workspaces without the qualified name.
- **Spec (merged PHP unqualified hierarchy):** `\Parent` is a same-workspace global simple name. It MUST NOT be resolved as an any-workspace qualified-name identity, and the session qualified-name map MUST NOT store `Parent`.
- **Code:** hierarchy `\Parent` uses global-surface uniqueness inside the caller workspace. Import resolution still uses the any-workspace map for `use` specifiers. The map never stores namespace-less `Parent`, so even an import of `Parent` would miss a global class unless some other path fills it.
- **Interpretation A (contradiction):** `\Parent` is PHP’s fully qualified global class name. Workspace-integration and the PHP import rule say a PHP class FQN resolves in any workspace. Restricting `\Parent` hierarchy to the caller workspace, and keeping `Parent` off the map, contradicts any-workspace FQN identity. A unique global `Parent` in another workspace would be a valid FQN target under that reading.
- **Interpretation B (no contradiction):** workspace-integration’s example is a namespaced PHP class identity such as `App\Models\User`, which the map stores as `namespace\name`. `\Parent` / `Parent` is a global simple name, not a namespaced FQN. Hierarchy fallback is not an import. Same-workspace isolation matches “short class name MUST NOT be matched across workspaces” and the design non-goal “cross-workspace implicit hierarchy”. Import FQN lookup remains any-workspace.

**D2. Uniqueness of a name forbidden vs unique same-workspace hierarchy candidate**

- **Origin:** uniqueness prohibition is **pre-existing** in Canonical module and package resolution identity. Same-workspace uniqueness for hierarchy is **introduced-by-this-change**.
- **Spec:** resolution MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from the uniqueness of a name. Scenario “Unique name inside the target workspace is not enough” is about package imports whose entry surface does not publish the name.
- **Code:** fallback emits an edge only when exactly one class-like candidate exists on the caller workspace surface. Ambiguous names emit nothing (`3019–3052`). Other workspaces are ignored.
- **Interpretation A:** the prohibition is general: uniqueness of a name is never sufficient identity. PHP hierarchy fallback is name-uniqueness resolution and conflicts with Canonical module identity.
- **Interpretation B:** the prohibition governs cross-workspace / package import resolution, where uniqueness is not proof of publication. Same-workspace PHP hierarchy uniqueness is a language name-resolution rule, already used by same-namespace free calls in language-adapter (“Zero or many remaining candidates MUST yield no edge”). The fallback never crosses workspaces, so it does not infer a cross-workspace target from uniqueness.

**D10. Qualified-name map is not workspace-keyed**

- **Origin:** pre-existing. Change design lists the non-workspace-keyed qualified-name map as out of scope.
- **Spec:** FQN resolves in any workspace through the exact map; file/symbol identities are workspace-prefixed.
- **Code:** one `Map<string, string>` for production qualified names. Two workspaces declaring `App\Demo\Parent` overwrite. Hierarchy fallback is workspace-keyed and would not collide the same way.
- **Interpretation A:** any-workspace FQN lookup is intentional; collision is last-write-wins and is a separate identity bug.
- **Interpretation B:** workspace-prefixed identity requires the map key to include workspace, otherwise “any workspace” is nondeterministic when two workspaces share an FQN.

### Test Coverage

- Workspace-prefixed file/symbol identity: existing workspace/indexer tests.
- Drive-letter identity: `split-workspace-identity.spec.ts`.
- PHP hierarchy workspace isolation: adapter tests 3197–3220.
- Package import cross-workspace scenarios: existing indexer/package tests (not re-executed in this read-only audit).
- Test-file exclusion for hierarchy candidates: adapter test 3165–3194. Workspace-integration’s “exact qualified name declared only in a test file is not used” remains an **import** scenario.

### Missing Tests

- Workspace-integration verify has no scenario that distinguishes any-workspace FQN **imports** from same-workspace PHP **hierarchy** `\Parent`.
- No workspace-integration test that two workspaces sharing `App\Demo\Parent` produce a deterministic qualified-name map winner.
- No indexer-level test that incremental hydration of a namespaced parent in workspace A cannot satisfy a workspace B unqualified child (adapter unit test covers the in-memory session only).

### Spec Dependency Chain

- Depends on: `core:config`.
- Depended on by: `code-graph:php-language-adapter` (“workspace, Composer package, and path boundaries”).
- This change does not modify `code-graph:workspace-integration`.

---

## 4. `code-graph:graph-path-identity`

### Requirements Summary

3 requirements.

- **Portable separator normalization:** `toPortableGraphPath` replaces `\` with `/` without collapsing `.` / `..`. Graph identities and relation targets derived from filesystem strings MUST be normalized.
- **Absolute and UNC detection:** drive-letter, UNC, absolute helpers. Workspace identities MUST NOT be treated as absolute filesystem paths. Drive-letter paths MUST NOT parse as `workspace:path`.
- **resolveGraphPath:** portable resolve; preserve workspace prefix; win32 rules for drive/UNC/backslash bases; empty target is importer directory. Any filesystem `path.resolve` whose result is a graph key MUST go through `resolveGraphPath` or equivalent.

Constraints: helpers are pure; no I/O.

### Implementation Status

| Requirement                      | Status      | Notes                                                                                                                                                                                                                                                             |
| -------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portable separator normalization | implemented | `toPortableGraphPath` in `split-workspace-identity.ts` 61–63. Test asserts `src\\..\\secret` → `src/../secret`.                                                                                                                                                   |
| Absolute and UNC detection       | implemented | `isDriveLetterPath`, `isUncPath`, `isAbsoluteGraphFilesystemPath`; `splitWorkspaceIdentity` rejects drive letters.                                                                                                                                                |
| resolveGraphPath                 | partial     | Helper implements the portable contract and is used by PHP require/relative resolution (`resolveGraphPath` callers at php-language-adapter 390, 421, 4314). PSR-4 prepare still uses `path.resolve` (D7). Hierarchy fallback does not construct filesystem paths. |

**Change interaction:** the PHP hierarchy fallback keys candidates by workspace-prefixed `filePath` already stored on symbols/analysis. It does not join relative hierarchy names onto the filesystem. `\Parent` is a name, not a path. No new `path.resolve` was added on the fallback path. Graph-path-identity is therefore largely orthogonal to this change, except for the pre-existing PSR-4 prepare path.

### Discrepities

**D7 (path-identity face).** Spec: any `path.resolve` result used as a graph key MUST go through `resolveGraphPath` or equivalent portable output. Code: PSR-4 directory canonicalization uses `path.resolve` then `toPortableGraphPath`. Hierarchy fallback does not use that path.

- **Interpretation A:** `toPortableGraphPath` after `path.resolve` is equivalent portable output on POSIX hosts; Windows/UNC risk remains if `path.resolve` follows host rules.
- **Interpretation B:** the spec requires `resolveGraphPath` specifically so Windows CI matches POSIX; prepare-time `path.resolve` is a remaining consumer gap.

No new contradiction was found between merged PHP hierarchy fallback and graph-path-identity. The fallback never treats `\Parent` as a filesystem path.

### Test Coverage

- `packages/code-graph/test/domain/services/split-workspace-identity.spec.ts` covers backslash normalization, drive letters, workspace-prefixed relatives, Windows/UNC absolutes, empty target, and portable results.
- SQLite split-identity tests cover drive-letter and portable path basics.
- PHP adapter tests use `toPortableGraphPath` when asserting require/include targets.

### Missing Tests

- No test that PHP PSR-4 prepare uses `resolveGraphPath` (or an equivalent that applies win32 rules on Windows). Pre-existing gap.
- Graph-path-identity verify does not mention PHP hierarchy; none is required if hierarchy names stay off the filesystem.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model` (forward-slash file and symbol path identities).
- Depended on by: `code-graph:php-language-adapter` (portable resolve for require/include and absolute loader candidates).
- This change does not modify `code-graph:graph-path-identity`.

---

## Merged PHP spec vs these dependencies

Merged preview adds **Requirement: PHP unqualified and global hierarchy resolution** and keeps dependencies on all four specs.

| PHP fallback rule                            | language-adapter                                                                  | symbol-model                                                                                                          | workspace-integration                                                                | graph-path-identity     |
| -------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------- |
| Unqualified unique same-workspace parent     | Conforms to “emit when resolvable; drop otherwise” and unique-candidate call rule | Conforms if uniqueness is a language lookup, not a new identity                                                       | Tension with “MUST NOT infer from uniqueness of a name” (D2)                         | No path involvement     |
| `\Parent` same-workspace global surface      | Stricter specialization allowed                                                   | Global simple name is not a namespaced qualified name                                                                 | Tension with any-workspace PHP FQN (D1)                                              | `\Parent` is not a path |
| Do not fill qualified-name map with `Parent` | Qualified-name facet builds `namespace\name`                                      | Tension with hydration “contributes qualified names” (D3); consistent if namespace-less files have no qualified names | Map is the any-workspace FQN store; omitting `Parent` keeps `\Parent` off that store | N/A                     |
| Hydrate namespace-less compact analysis      | Session lookup availability                                                       | File analysis can carry language/symbols without namespace                                                            | Workspace still comes from path prefix                                               | N/A                     |
| Fallback is not import provenance            | Hierarchy evidence MAY carry import provenance when the route is an import        | `HierarchyFact.importProvenance.kind` is `'import'` only                                                              | Import resolution remains a separate Pass 2 path                                     | N/A                     |
| Trait fallback `USES_TYPE`                   | Tension with hierarchy extraction vocabulary (D4)                                 | Tension with hierarchy relation semantics (D4)                                                                        | N/A                                                                                  | N/A                     |
| Compact step without facts                   | Tension with hierarchy evidence consistency (D5)                                  | Compact analysis model allows dropping heavy state                                                                    | N/A                                                                                  | N/A                     |

Built-in adapter specialization allows the PHP spec to be stricter than language-adapter. It does not authorize the PHP spec to contradict workspace-integration if `\Parent` is classified as an any-workspace FQN. That classification is the open D1 question.

---

## Summary counts

| Metric        | Count                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| Requirements  | 80 (language-adapter 40 + symbol-model 24 + workspace-integration 13 + graph-path-identity 3) |
| Implemented   | 72                                                                                            |
| Partial       | 8                                                                                             |
| Missing       | 0                                                                                             |
| Discrepancies | 9                                                                                             |
| Missing tests | 12                                                                                            |

**Partial requirements (8):** language-adapter Hierarchy extraction; language-adapter Hierarchy evidence consistency; language-adapter Import specifier resolution; symbol-model Hierarchy relation semantics; workspace-integration Cross-workspace import resolution; workspace-integration Canonical module and package resolution identity; graph-path-identity resolveGraphPath. Symbol-model File node is **implemented**; D3 is a wording tension, not a File-node implementation miss under the namespace-plus-name construction rule.

**Discrepancy tally (unique):** 9

1. D1 any-workspace FQN vs same-workspace `\Parent` (introduced PHP rule vs pre-existing workspace rule)
2. D2 uniqueness prohibition vs same-workspace hierarchy uniqueness (introduced fallback vs pre-existing canonical identity)
3. D3 hydration wording vs namespace-less map fill (introduced hydration store; pre-existing map rule)
4. D4 trait `USES_TYPE` vs hierarchy relation types (pre-existing; extended by this change)
5. D5 compact sessions omit hierarchy facts (pre-existing)
6. D7 PSR-4 `path.resolve` (pre-existing; out of change scope)
7. D8 session hydration edit vs new-language session rule (introduced)
8. D9 Pass 1 hierarchy facts omit cross-file/`\Parent` (pre-existing split; change completes Pass 2)
9. D10 qualified-name map not workspace-keyed (pre-existing; out of change scope)

**Missing tests (12):**

1. language-adapter verify lacks PHP unqualified/`\Parent` hierarchy scenarios
2. compact `\Parent` resolution step not asserted
3. compact production hierarchy facts vs language-adapter evidence requirement
4. trait fallback non-compact hierarchy facts of kind `trait`
5. symbol-model verify lacks namespace-less hydration / map-fill assertion
6. symbol-model lacks hydrated namespaced qualified-name contribution assertion
7. symbol-model lacks trait `USES_TYPE` traversal/override classification test
8. workspace-integration lacks FQN-import vs hierarchy-`\Parent` distinction
9. workspace-integration lacks dual-workspace FQN map collision test
10. indexer-level cross-workspace hydrated hierarchy isolation
11. PHP PSR-4 prepare `resolveGraphPath` / Windows portable resolve
12. implements/trait fallback tests do not assert absence of `importProvenance` (extends cases do)

**Introduced-by-this-change vs pre-existing**

- Introduced or newly explicit: D1 (PHP now states `\Parent` is not any-workspace FQN), D2 (hierarchy uniqueness fallback), D3 (always store hydrated analysis; map still unfilled), D4 extension to fallback trait edges, D8 (session hydration edit).
- Pre-existing: D5 compact facts, D7 PSR-4 `path.resolve`, D9 Pass 1 same-file descriptors, D10 non-workspace-keyed map, D4 original trait `USES_TYPE` mapping.

**Bottom line for the change vs dependencies:** current code matches the merged PHP fallback rules (unqualified order, `\Parent` global surface, same-workspace uniqueness, namespace-less hydration without map fill, fallback metadata without import provenance). Those rules sit cleanly on language-adapter “resolvable or drop” and symbol-model namespace pairing under interpretation B. They remain in tension with workspace-integration any-workspace PHP FQN identity and uniqueness prohibition, and with the shared hierarchy vocabulary’s treatment of trait `USES_TYPE`, unless those dependency sentences are read as import-only / namespaced-FQN-only / composition-as-`USES_TYPE`.

---

# Partial audit: global specs (scoped to change)

**Change:** `graph-flows-03b-php-unqualified-hierarchy`  
**Mode:** change audit, project-wide global specs scoped to this change  
**Date:** 2026-12-21  
**Auditor stance:** neither spec nor code is source of truth. Each discrepancy records both interpretations.

## Scope and method

Graph bootstrap: `node packages/cli/dist/index.js graph stats --format toon` reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1` at audit start. Later `graph search` / `graph impact` calls reported `CONTENT_KNOWN_STALE` because the working tree for this change is uncommitted. Navigation still used graph search/impact; file reads confirmed current disk contents.

CLI loads:

- `specs show` succeeded for `default:_global/architecture`, `conventions`, `testing`, `docs`, `eslint`, `commits`, `error-handling-conventions`, `logging`, `cross-platform`, `continuous-integration`.
- `specs show default:_global/spec-layout` returned `SPEC_NOT_FOUND`. That spec is absent and is not audited.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format toon` loaded the change spec/verify preview.
- Change state: `verifying`. Affected spec: `code-graph:php-language-adapter`.

Scoped files (current disk):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`
- change deltas under `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy/`

Graph anchors used:

- `PhpLanguageAdapter` at `php-language-adapter.ts:1619`
- `resolveWrittenType` at line 2707; dependents risk **HIGH**; direct caller `extractHierarchyRelationsFromState`
- `hydratePersistedFile` at `in-memory-index-session.ts:278`; dependents risk **MEDIUM**
- helpers: `isPhpLeadingBackslashSimpleName` (186), `phpLeadingBackslashSimpleName` (195), `getOrBuildHierarchyCandidateGroups` (2332), `lookupUniqueHierarchyCandidate` (2388), `hierarchyClauseMetadata` (2652)
- `SpecRepository` abstract class at `packages/core/src/application/ports/spec-repository.ts:103`
- `GraphStore.getExtendedTargets` at `packages/code-graph/src/domain/ports/graph-store.ts:768`

ESLint on the six TypeScript scoped files exited 0 with no diagnostics.

Re-check of previously flagged items (current files, not copied from an earlier report):

| Previous flag                                                                        | Current evidence                                                                                                                                                                                                                                        | Recheck                                                                                                                                            |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session test title not given/when/then                                               | `in-memory-index-session.spec.ts:76` is `given a hydrated namespace-less PHP file, when analysis is restored, then compact analysis is stored without filling the qualified-name map`                                                                   | **Resolved** for the change-introduced session test                                                                                                |
| Indexer test using partial `SpecRepository` mock and store-internal `relations` cast | PHP fallback test at `index-code-graph.spec.ts:212-276` uses `makeMockSpecRepository()` and `store.getExtendedTargets` / `getOverriddenTargets`. Shared helper `MockSpecRepository` extends `SpecRepository` and implements every abstract port method. | **Resolved** for the change-introduced PHP indexer test. A pre-existing test in the same file still casts `relations` (see testing discrepancies). |
| `docs/code-graph/language-adapters.md` missing the PHP hierarchy fallback            | Line 318 now names unqualified and `\Parent` same-workspace resolution and links to imported hierarchy evidence                                                                                                                                         | **Resolved**                                                                                                                                       |

---

## `default:_global/architecture`

### Requirements Summary (scoped)

Applicable to this change:

1. Layered structure for packages with business logic — `@specd/code-graph` has `domain/`, `application/`, `infrastructure/`, `composition/`. Inner layers must not import outer layers.
2. Application layer uses ports only — `InMemoryIndexSession` is application code and must not import infrastructure adapters.
3. Manual dependency injection — indexer construction in tests wires `IndexCodeGraph` with store, registry, and sources.
4. Curated public package entry points — public `"."` must not export concrete adapters; this change did not edit barrels.

Not applicable in scoped files: domain purity, rich entities, value-object encapsulation, port abstract-class shape, domain services, composition/kernel wiring, YAML validation, adapter-package business-logic ban, circular workspace deps, CLI guide adapter.

Change-spec consistency: the PHP adapter remains an infrastructure `LanguageAdapter`. Session hydration stays in application `InMemoryIndexSession`. No global architecture contradiction in the delta.

### Implementation Status

- `php-language-adapter.ts` imports domain value objects, domain services, and sibling infrastructure helpers. No `application/` or `composition/` imports.
- `in-memory-index-session.ts` imports domain types/ports and `./in-memory-parser-resource-scope.js`. No `infrastructure/` or `composition/` imports.
- `hydratePersistedFile` stores compact analysis on the session; Pass 2 PHP resolution reads session analysis/symbols, not another file’s parser state.
- `packages/code-graph/src/index.ts` (internal barrel) still exports `PhpLanguageAdapter` and `InMemoryIndexSession`. `public.ts` does not export those concrete classes.
- Indexer tests construct `IndexCodeGraph` with explicit constructor arguments.

### Discrepancies

None in scoped production files.

### Test Coverage

Layering is enforced by TypeScript/ESLint import rules rather than a dedicated architecture unit test. Application session tests instantiate `InMemoryIndexSession` directly. Indexer tests wire the use case with `InMemoryGraphStore` and adapter instances.

### Missing Tests

None required by this global spec for the scoped change. Architecture verify scenarios are compiler/lint fitness functions.

**Counts:** checked 4, conformant 4, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/conventions`

### Requirements Summary (scoped)

Applicable:

1. TypeScript strict mode
2. ESM only
3. Named exports only
4. File naming (`kebab-case.ts`, `.spec.ts` under `test/`)
5. No `any`
6. Explicit return types on public functions/methods
7. Immutability preference on new types (`readonly` maps/fields)

Not applicable: new error types, underscore backing fields, lazy collection loading.

### Implementation Status

- `packages/code-graph/tsconfig.json` extends `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `NodeNext`).
- `packages/code-graph/package.json` has `"type": "module"`.
- Scoped source files use named exports (`PhpLanguageAdapter`, `InMemoryIndexSession`, `makeMockSpecRepository`, `makeListResult`). No `export default`.
- Filenames are kebab-case; tests live under `test/` with `.spec.ts`.
- No `: any` / `as any` in scoped production files. Grep hits for `any` are English prose in comments/JSDoc.
- Public methods inspected (`hydratePersistedFile`, adapter public getters, mock overrides) have explicit return types. New private helpers also annotate returns.
- New hierarchy cache types use `ReadonlyMap` / `readonly` fields.
- No `@ts-ignore` / `@ts-expect-error` in scoped production files.
- Helper `readMetadataSnapshot` uses `meta as never`. That is a type assertion, not `any`.

### Discrepancies

None that violate the written conventions in scoped production code.

Note, both interpretations, not counted as a conventions discrepancy:

- **Spec interpretation:** `any` is forbidden; wrap third-party looseness.
- **Code interpretation:** `as never` in the test helper bypasses metadata typing without using `any`. ESLint `no-explicit-any` is also off for `packages/*/test/**/*.ts`.

### Test Coverage

Conventions are enforced by `tsc` and ESLint. Scoped ESLint run passed.

### Missing Tests

None. Convention verify scenarios are compiler/lint checks.

**Counts:** checked 7, conformant 7, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/testing`

### Requirements Summary (scoped)

Applicable:

1. Vitest runner; tests under `test/` mirroring `src/`
2. Unit tests for application/domain with mocked ports; no real FS in unit tests
3. Port mocks implement the port fully; no `as unknown as Port`
4. Infrastructure/indexer integration tests use temp dirs and clean up
5. POSIX and Windows compatible tests; `node:path` / `os.tmpdir()`
6. Fixtures valid on Windows
7. Tests verify the cross-platform contract where production path/platform branches exist
8. Test naming: `.spec.ts`; behaviour titles `given …, when …, then …`; setup/teardown `setup<Thing>` / `cleanup<Thing>`
9. No snapshot tests

### Implementation Status

- Scoped tests import from `vitest` and live at the mirrored `test/` paths.
- Adapter and session tests are in-memory. Indexer tests use `mkdtempSync(join(tmpdir(), …))`, `path.join` for fixture files, and `afterEach` cleanup.
- Change-introduced titles in all three spec files follow given/when/then, including the previously flagged session hydration test and the PHP indexer test.
- `makeMockSpecRepository` now constructs `MockSpecRepository extends SpecRepository`. Abstract methods present: `get`, `list`, `count`, `reindex`, `artifact`, `save`, `publish`, `delete`, `readPersistedState`, `writePersistedState`, `artifactMeta`, `persistedStateMeta`, `generatedMetadataMeta`, `readMetadataSnapshot`, `writeMetadataSnapshot`, `specFingerprint`, `search`, `resolveFromPath`. Unused methods throw `notImplemented`. The previous `as unknown as SpecRepository` cast is gone from this helper and from the PHP indexer test.
- PHP indexer assertions use `GraphStore.getExtendedTargets` and `getOverriddenTargets`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in scoped tests.
- Adapter tests use graph identity paths such as `ws:src/Parent.php` (logical `/` identifiers), not host filesystem paths.

### Discrepancies

**D-T1. Pre-existing behaviour titles in touched test files are not given/when/then.**

Evidence:

- `in-memory-index-session.spec.ts`: `Hydrated files fill the qualified-name lookup`; `Production importers never resolve to a test symbol`; `A test importer resolves to a test helper, and production wins duplicates`
- `index-code-graph.spec.ts`: `exhaustively links all supermethod overload signatures…`; `persists property symbols with container parentId…`
- `php-language-adapter.spec.ts`: many older titles such as `does not guess trait precedence when adaptation syntax is present`

Interpretations:

- **Spec:** `_global/testing` requires behaviour tests to follow `given <state>, when <action>, then <outcome>`. Touched files remain non-conformant for those older titles.
- **Code/change:** the follow-up only required renaming the new session hydration test. New tests added by this change already use given/when/then. Older titles predate this change.

**D-T2. Pre-existing indexer test still reads store-internal `relations`.**

Evidence: `index-code-graph.spec.ts:185-186`:

```ts
const fileDefinesRelations = (
  store as unknown as { relations: readonly Relation[] }
).relations.filter(...)
```

This is in `persists property symbols…`, not in the PHP fallback test.

Interpretations:

- **Spec:** tests should observe ports, not store internals. The file is in this change’s touch set, and a previous audit treated store-internal reads as a testing-convention problem.
- **Code/change:** the PHP fallback case was rewritten to `getExtendedTargets`. The remaining cast is a pre-existing property-index assertion. `GraphStore` exposes typed queries, but this older test still reaches a private `InMemoryGraphStore.relations` field through a structural cast. The cast is not `as unknown as GraphStore`.

**D-T3. Mock `SpecRepository` uses `configPath: '/tmp'`.**

Evidence: `make-mock-spec-repository.ts:69`.

Interpretations:

- **Spec:** tests must not hardcode POSIX absolute paths such as `/tmp` when the host may differ; fixtures should use `os.tmpdir()`.
- **Code:** this string is a dummy repository config path. The indexer tests that touch disk use `os.tmpdir()`. The mock does not create `/tmp` files. Whether `Repository.configPath()` is later treated as a real filesystem path is outside the scoped production edits.

**D-T4. Adapter test helper casts (`as unknown as TestAdapter`, parser-state casts).**

Evidence: `php-language-adapter.spec.ts:72` and later parser-state casts. These casts predate or sit outside the new hierarchy describe, except insofar as the file was edited.

Interpretations:

- **Spec:** the written rule names port mocks (`as unknown as Port`), not every test cast.
- **Code:** these casts narrow adapter/parser-state shapes for assertions. They are not `SpecRepository` / `GraphStore` partial port mocks.

### Test Coverage

Change behaviour is covered by:

- session hydration test for namespace-less compact analysis and qualified-name omission
- PHP adapter describe `unqualified and global hierarchy resolution` (same-namespace, implements/trait, mismatched kinds, global, `\Parent`, use-alias ignore, ambiguity, missing, import precedence, same-file, qualified path, function homonym, test category, workspace isolation including `\Parent`, compact session, compact resolution step, hydrated parents, cache reuse)
- indexer test for fallback `EXTENDS` plus derived `OVERRIDES`

Global testing rules themselves are not separately unit-tested.

### Missing Tests

- No missing tests for the previously flagged session title, PHP indexer port query, or complete `SpecRepository` mock.
- Optional follow-up, not a global-spec hole: rename remaining pre-existing titles in touched files if the project treats `_global/testing` naming as file-wide rather than change-delta-wide.
- Optional follow-up: replace the remaining `relations` cast in the property-index test with a `GraphStore` query.

**Counts:** checked 9, conformant 7, partial 2, missing 0, discrepancies 4, missing tests 0.

Partial requirements: test naming (D-T1); POSIX/Windows fixtures note (D-T3) kept as partial only if `/tmp` is read as a fixture path. Counted partial: naming, and port-mock/integration observation for D-T2. POSIX fixtures remain conformant for disk tests.

Revised testing status used in totals: conformant 6, partial 3 (`Port mocks` because the touched indexer file still has a store-internal cast; `Test naming`; `POSIX/Windows` because of helper `/tmp`). If `/tmp` is accepted as a dummy config string, POSIX/Windows stays conformant and partial drops to 2.

This report treats D-T3 as a discrepancy with dual interpretation and keeps **POSIX/Windows** as **partial** because the helper still hardcodes `/tmp`.

---

## `default:_global/docs`

### Requirements Summary (scoped)

Applicable:

1. Directory structure — package reference lives under `docs/code-graph/`
2. Core/code-graph documentation — `docs/code-graph/index.md` must call out SDK hosts
3. SDK collection source documents — hand-written `docs/code-graph/` pages need `title`, `description`, `sidebar_position`
4. JSDoc on all symbols in source
5. Documentation stays aligned when documented behaviour changes (PHP hierarchy is now documented on the two scoped pages)

Not applicable: guide frontmatter, skills guide, ADR authoring, CLI/MCP command docs, SDK tombstone, composition-surface docs, template-variable lists.

Change-spec consistency: deltas require PHP hierarchy behaviour; they do not contradict global docs rules. Tasks 5.3 and 7.11 required the two code-graph docs updates.

### Implementation Status

- Both scoped docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` frontmatter: title, description, `sidebar_position: 1`. Hosts callout points to SDK / `@specd/sdk`.
- `docs/code-graph/language-adapters.md` frontmatter: title, description, `sidebar_position: 4`.
- `index.md` “Imported hierarchy evidence” now states PHP unqualified and `\Parent` unique same-workspace resolution, and that the edge is not import provenance.
- `language-adapters.md:318` now names the same PHP fallback and links to the index section. Previous missing-fallback flag is closed.
- New/edited production symbols inspected (`hydratePersistedFile`, hierarchy helpers, `resolveWrittenType`, `hierarchyClauseMetadata`, cache types) have JSDoc with descriptions and `@param`/`@returns` where required. ESLint JSDoc rules passed on scoped source.

### Discrepancies

**D-D1. `docs/code-graph/index.md` describes the PHP fallback as running only after a matching `use` import, including for `\Parent`.**

Evidence (`docs/code-graph/index.md:397-401`):

> PHP also resolves an unqualified hierarchy name, and a leading-backslash global name such as `\Parent`, to exactly one class-like declaration… That fallback runs only after a matching `use` import and a same-file declaration miss.

Implementation (`resolveWrittenType`): unqualified names consult `importMap` first; `\Parent` does **not** consult a `use` alias of the short name. Same-file lookup for `\Parent` applies only when the caller has no namespace.

Change spec preview: a leading-backslash simple name MUST NOT consult a `use` alias of the short name.

Interpretations:

- **Spec/docs:** the global docs spec does not restate PHP resolution order. A short package-reference paragraph may omit alias-skipping and still satisfy “docs exist under `docs/code-graph/`”.
- **Code/change spec:** the published paragraph currently groups `\Parent` with the unqualified “after `use`” order. Readers can infer that `use Other\Ns\Parent` would redirect `extends \Parent`. Implementation and the change spec reject that inference. `language-adapters.md` is shorter and also omits the alias-skip rule, but it points at the index section.

**D-D2. Docs JSDoc verify scenario vs docs/eslint requirement text.**

Not a scoped code defect. Recorded because the two global texts differ:

- **Docs spec / ESLint spec:** all functions, methods, classes, type aliases, and interfaces need JSDoc, including internal helpers.
- **Docs verify scenario:** “Internal helper without JSDoc — the linter must not report an error.”

Scoped production helpers do have JSDoc, so this internal spec tension does not create a code finding here.

### Test Coverage

No automated test asserts the PHP sentences in the two docs pages. Frontmatter and JSDoc are tooling-enforced.

### Missing Tests

- No docs test is required by `_global/docs` for this adapter paragraph.
- A documentation review check for the `\Parent` / `use` distinction is missing if D-D1 is accepted as a docs defect.

**Counts:** checked 5, conformant 4, partial 1, missing 0, discrepancies 2, missing tests 0.

Partial requirement: documentation alignment of the updated PHP hierarchy paragraph (D-D1). D-D2 is a spec-internal tension, not an implementation miss.

---

## `default:_global/eslint`

### Requirements Summary (scoped)

1. No `any`
2. Named exports only
3. Explicit return types on public API
4. Kebab-case filenames
5. JSDoc on functions, methods, classes, type aliases, interfaces in source
6. Layer boundary `no-restricted-imports`

Test files are JSDoc-exempt. Lint errors must be resolvable before commit.

### Implementation Status

`pnpm exec eslint` on the six scoped TypeScript files exited 0.

- No explicit `any` in production sources
- Named exports only
- Public/session/adapter methods inspected have return types
- Filenames kebab-case
- New helpers and edited methods have JSDoc descriptions, `@param`, and `@returns` (void/`hydratePersistedFile` omits `@returns`, which the JSDoc rule allows)
- Application file does not import infrastructure; infrastructure file does not import composition

### Discrepancies

None on current scoped files.

### Test Coverage

ESLint is the fitness function. The scoped run is the evidence for this audit.

### Missing Tests

None.

**Counts:** checked 6, conformant 6, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/commits`

### Requirements Summary (scoped)

Conventional Commits, allowed types, package scope, imperative description, granularity, breaking-change markers, commitlint enforcement, optional body format.

### Implementation Status

`git status` shows the scoped implementation and docs files as uncommitted modifications. The change directory is untracked. No commit for this change exists on `HEAD` (`e66e68fb1 chore(root): archive graph-cli-compact-output change materials`).

Commitlint/husky enforcement is a repository concern and was not re-tested here.

### Discrepancies

None observable: there is no change commit to accept or reject.

Interpretations:

- **Spec:** every commit must match the convention.
- **Working tree:** the work is not committed, so commit-message requirements are not yet applicable.

### Test Coverage

Not applicable until a commit exists. Hook enforcement is outside this read-only change audit.

### Missing Tests

None for this change’s uncommitted state.

**Counts:** checked 8, conformant 0, partial 0, missing 0, discrepancies 0, missing tests 0. All 8 treated as not-yet-applicable; they are included in “checked” and excluded from conformant/partial/missing.

For the overall conformant tally below, not-yet-applicable commit requirements are **not** counted as conformant.

---

## `default:_global/spec-layout`

### Requirements Summary (scoped)

`node packages/cli/dist/index.js specs show default:_global/spec-layout --format toon` returned:

```
error: Spec 'default:_global/spec-layout' not found
code: SPEC_NOT_FOUND
```

`specs/_global/` contains architecture, commits, continuous-integration, conventions, cross-platform, docs, error-handling-conventions, eslint, logging, testing. No `spec-layout` spec directory.

### Implementation Status

Not audited. Spec does not exist.

### Discrepancies

None. Absence is recorded because the audit request asked to include it if it exists.

### Test Coverage

None.

### Missing Tests

None.

**Counts:** checked 0, conformant 0, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/error-handling-conventions`

### Requirements Summary (scoped)

Specd error contract, core/package mandates, `UPPER_SNAKE_CASE` codes, actionable messages, optional metadata, JSDoc on error classes, use-case `@throws`.

Scoped production edits add resolution fallbacks that return `undefined` / omit edges. They do not introduce new error classes.

### Implementation Status

- No new error class in scoped files.
- `hydratePersistedFile` returns `void` and does not throw a new expected-failure error.
- `lookupUniqueHierarchyCandidate` returns `undefined` for zero or many candidates.
- Pre-existing `DuplicateDeclarationMappingError` import in the session file is unchanged by this audit’s hierarchy hydration edit.
- Test helper `notImplemented` throws generic `Error('not implemented: …')`. That is test-only, not a user-facing package error.

### Discrepancies

None in scoped production error handling.

### Test Coverage

No new error paths to cover.

### Missing Tests

None.

**Counts:** checked 7, conformant 7, partial 0, missing 0, discrepancies 0, missing tests 0.

The seven requirements are satisfied vacuously for this change: no new user-facing errors were added, and inspected session/adapter paths do not throw generic errors for the new fallback misses.

---

## `default:_global/logging`

### Requirements Summary (scoped)

Console-compatible logger, `log()` alias, fatal/trace mapping, level semantics, avoid direct `console` in production code.

### Implementation Status

No `console.log/info/debug/warn/error` in the two scoped production files. The change does not add or alter a logger implementation.

### Discrepancies

None.

### Test Coverage

Not applicable.

### Missing Tests

None.

**Counts:** checked 5, conformant 5, partial 0, missing 0, discrepancies 0, missing tests 0.

Four interface requirements are not exercised by this change; the console-usage policy is the live check and it holds. All five counted conformant because the change neither violates nor needs to reimplement the logger contract.

---

## `default:_global/cross-platform`

### Requirements Summary (scoped)

Production portability on macOS, Linux, and Windows: `node:path` for filesystem paths; logical identifiers normalized to `/`; no case-sensitivity assumptions; Windows-valid names; LF-normalized text identity; portable process spawn; no POSIX permission reliance; atomic replace where needed; `os.tmpdir`/`homedir`; isolated `process.platform` checks.

### Implementation Status

- New PHP hierarchy code compares PHP names and namespace strings. `\\` is PHP syntax, not a host filesystem separator.
- Graph file identities in adapter/session tests use portable `workspace:relative/path` keys with `/`.
- Indexer fixture paths use `join('src', 'Parent.php')` and `os.tmpdir()`.
- No new process spawn, chmod, symlink, or `process.platform` branch in scoped production edits.
- Pre-existing `resolveRelativeImportPath` splits portable graph paths on `/` after `toPortableGraphPath`. That helper is outside the new hierarchy logic; this change did not rewrite it.

### Discrepancies

None in scoped production hierarchy/hydration code.

See D-T3 for the test helper `configPath: '/tmp'`. That is recorded under testing, not as a production cross-platform defect.

### Test Coverage

Indexer tests create host temp directories and join fixture paths. Adapter tests do not claim host filesystem behaviour. `_global/testing` requires Windows-branch tests when production code has a platform-specific branch; this change adds none.

### Missing Tests

None required by the production cross-platform rules for this change.

**Counts:** checked 10, conformant 10, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## `default:_global/continuous-integration`

### Requirements Summary (scoped)

Tracked `ci.yml`; three OS matrix; matrix enforces cross-platform contract; runs on PRs and `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `typecheck`, `test`; code-graph Vitest included.

### Implementation Status

This change does not modify `.github/workflows/ci.yml` or root `package.json` test filters.

Current workflow:

- `on: pull_request` and `push` to `main`
- matrix `macos-latest`, `ubuntu-latest`, `windows-latest`
- pnpm `10.6.5`, Node 22, `pnpm install --frozen-lockfile`
- `pnpm build`, `pnpm typecheck`, `pnpm test`
- root `test` script includes `@specd/code-graph`

Scoped tests will run in CI once committed. This audit did not execute the three-OS workflow.

### Discrepancies

None introduced by this change.

### Test Coverage

CI is the gate. Local targeted Vitest was not re-run by this read-only global audit.

### Missing Tests

None at the workflow level.

**Counts:** checked 6, conformant 6, partial 0, missing 0, discrepancies 0, missing tests 0.

---

## Change deltas vs global specs

The previewed `code-graph:php-language-adapter` delta adds PHP hierarchy resolution and cache requirements. Those rules sit in infrastructure/application code-graph layers, keep named TypeScript modules, and add given/when/then verify scenarios. No delta requirement instructs a default export, `any`, application→infrastructure import, snapshot test, partial port mock, or undocumented public CLI/SDK contract change.

Verify delta scenarios use GIVEN/WHEN/THEN, which matches `_global/testing` naming for the new behaviour tests.

---

## Overall Summary

Requirement accounting uses **applicable** global requirements for this change. Commit requirements were inspected and classified not-yet-applicable because the work is uncommitted. `spec-layout` does not exist.

| Spec                       | Checked | Conformant | Partial | Missing | Discrepancies | Missing tests |
| -------------------------- | ------: | ---------: | ------: | ------: | ------------: | ------------: |
| architecture               |       4 |          4 |       0 |       0 |             0 |             0 |
| conventions                |       7 |          7 |       0 |       0 |             0 |             0 |
| testing                    |       9 |          6 |       3 |       0 |             4 |             0 |
| docs                       |       5 |          4 |       1 |       0 |             2 |             0 |
| eslint                     |       6 |          6 |       0 |       0 |             0 |             0 |
| commits                    |       8 |          0 |       0 |       0 |             0 |             0 |
| spec-layout                |       0 |          0 |       0 |       0 |             0 |             0 |
| error-handling-conventions |       7 |          7 |       0 |       0 |             0 |             0 |
| logging                    |       5 |          5 |       0 |       0 |             0 |             0 |
| cross-platform             |      10 |         10 |       0 |       0 |             0 |             0 |
| continuous-integration     |       6 |          6 |       0 |       0 |             0 |             0 |
| **Total**                  |  **67** |     **55** |   **4** |   **0** |         **6** |         **0** |

Commit requirements (8) are checked and not-yet-applicable, so they are in **checked** and not in **conformant**.

**Previous flags, current status**

- Session test given/when/then: **fixed**
- PHP indexer complete `SpecRepository` mock and `getExtendedTargets`: **fixed**
- `language-adapters.md` PHP hierarchy fallback: **fixed**

**Open findings (scoped)**

1. Pre-existing non-GWT titles remain in touched test files.
2. Pre-existing `index-code-graph.spec.ts` property test still casts store-internal `relations`.
3. Mock helper still passes `configPath: '/tmp'`.
4. Adapter tests still use non-port `as unknown as` casts.
5. `docs/code-graph/index.md` applies the “after `use` import” fallback sentence to `\Parent`, while implementation and the change spec skip `use` aliases for leading-backslash simple names.
6. Docs JSDoc verify text disagrees with the docs/eslint JSDoc requirement; scoped source still has JSDoc.

No global requirement is unimplemented in the scoped production hierarchy/hydration code. Remaining issues are test-convention leftovers in touched files and one docs-accuracy gap on `\Parent` versus `use`.
