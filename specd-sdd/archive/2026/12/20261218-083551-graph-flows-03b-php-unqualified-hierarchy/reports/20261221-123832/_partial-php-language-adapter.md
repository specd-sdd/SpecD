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
