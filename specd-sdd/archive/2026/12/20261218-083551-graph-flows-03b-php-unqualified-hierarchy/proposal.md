# Proposal: graph-flows-03b-php-unqualified-hierarchy

## Motivation

PHP `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE` edges were dropped whenever a hierarchy clause named a type with no `use` import and no same-file declaration. That includes an unqualified name such as `Parent` and a leading-backslash global name such as `\Parent`. Missing hierarchy edges also suppress the cross-file `OVERRIDES` derived from `EXTENDS` and `IMPLEMENTS`.

The fallback, class-like `use` occupancy, function/const exclusion, and the qualified-path provenance split are implemented. Full verification passed the listed scenarios. A fifth compliance audit found remaining gaps that belong to this hierarchy contract: docs close the imported-hierarchy paragraph with a blanket “not import provenance” sentence, the relative `Other\Base` scenario does not state PHP current-namespace prefixing, no-`use` qualified-name edges are not asserted to have non-compact hierarchy facts, and Pass 2 hierarchy candidate groups are not asserted to perform no filesystem I/O.

## Current behaviour

### Hierarchy resolution now

`PhpLanguageAdapter.resolveWrittenType` (`packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`, lines 2812–2917) resolves hierarchy names in this order:

- A leading-backslash simple name such as `\Parent` uses the global-namespace surface. It does not consult a `use` alias of the short name. Same-file lookup applies only when the caller has no namespace. Otherwise it looks up exactly one same-workspace, non-test, top-level class-like `Parent` on the global surface.
- An unqualified name looks for a matching named `use` in `analysis.imports` (`kind === ImportDeclarationKind.Named` and `localName === written`). If that matching `use` exists and `importMap` has a target, the imported id wins. If that matching `use` exists and the import is unresolved, resolution stops with no imported id, no same-file target, and no fallback. Only when no matching named `use` exists does it keep same-file then unique surface candidate.
- A relative or nested qualified name such as `Other\Base` or `\A\Base` stays on `session.findSymbolByQualifiedName`. A relative name inside a declared namespace is prefixed with that namespace, so `class Child extends Other\Base` in `namespace App\Demo` looks up `App\Demo\Other\Base`. The hit is stored in `qualifiedId`, not in `importedId`.

`extractNamespaceUse` (lines 3643–3663) records simple, qualified, aliased, and grouped class-like `use` forms as `ImportDeclarationKind.Named`. It omits `use function` and `use const`, so those declarations do not occupy class-hierarchy step 1.

`extractHierarchyRelationsFromState` (line 2605) emits `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE` when `importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId` is present. `hierarchyClauseMetadata` (line 2735) stamps `importProvenance.kind: 'import'` only when `importedId === targetId` and a clause range exists. A qualified-name hit writes precedence and optional source range without import provenance. Fallback metadata carries `precedence`, optional `sourceRange`, and reason `php-same-namespace` or `php-global-namespace`. It does not set `importProvenance.kind: 'import'`.

Class-like candidates are session-cached under `php-hierarchy-candidate-groups`. The cache includes the global surface and hydrated parents whose compact analysis has no namespace. Test-category files stay out of the candidate set. PHP traits are extracted as `SymbolKind.Type`, and `isPhpClassLikeKind` accepts Class, Interface, Enum, and Type.

`hydratePersistedFile` always stores compact analysis, including a namespace-less PHP file. The qualified-name map still fills only when a namespace exists, so `findSymbolByQualifiedName('Parent')` still misses a global `Parent`.

`IndexCodeGraph` still collects this run's Pass 2 `EXTENDS` and `IMPLEMENTS` and derives cross-file `OVERRIDES`. An indexer test already asserts that a fallback `EXTENDS` produces that `OVERRIDES` edge.

`docs/code-graph/index.md` now states that unqualified fallback runs only when there is no matching class-like `use`, that an unresolved matching class-like `use` emits no fallback, that `use function` / `use const` do not occupy that step, that a no-`use` qualified-name hit is not import provenance, and that hydration stores compact analysis even when the parent has no namespace. The closing sentences of that paragraph still say the resulting hierarchy edge is unique same-workspace resolution and is not import provenance. `docs/code-graph/language-adapters.md` still points at that section.

### Remaining gaps after the fifth full verification

The merged spec says import provenance kind `import` SHALL be set only when a matching class-like `use` resolved to that hierarchy target. A resolved matching `use` still sets that provenance. Fallback edges and no-`use` qualified-name hits do not.

The relative-qualified verify scenario says a caller writes `class Child extends Other\Base` and that the resulting hierarchy edge carries precedence and source range. Implementation prefixes a relative qualified name with the caller namespace. A namespaced caller in `App\Demo` therefore looks up `App\Demo\Other\Base` and may emit no edge. The current adapter test asserts the namespaced child does not target a same-surface decoy `Base` and that any emitted edge has no import provenance. It does not assert the PHP relative lookup. The global child does assert target `Other\Base`, precedence, source range, and absent import provenance.

Non-compact fallback tests already call `getHierarchyFacts()`. The `Other\Base` and `\A\Base` tests assert relation metadata and do not assert matching shared hierarchy facts on a non-compact session.

Pass 2 hierarchy candidate groups walk session files and symbols. Conformance I/O spies currently use a PHP fixture with no hierarchy clause, so they never enter `getOrBuildHierarchyCandidateGroups` through `extends`, `implements`, or trait use.

The previous follow-up closed no-`use` qualified-name import provenance, unresolved qualified `use Other\Ns\Parent;` occupancy, incremental `\Parent` hydration, and the namespace-less hydration docs sentence. Remaining work is the over-broad docs sentence, PHP relative-name lookup in the `Other\Base` contract, non-compact facts for no-`use` qualified-name edges, and a Pass 2 I/O assertion around hierarchy candidate groups.

`workspace-integration` any-workspace PHP FQN identity and uniqueness prohibition remain readable as applying to `\Parent`. The PHP spec already says `\Parent` is a same-workspace global simple name. This follow-up keeps that PHP rule and does not change `workspace-integration`.

Pass 1 hierarchy descriptors still record only same-file unqualified parents. Cross-file imported and fallback parents are completed in Pass 2 through `session.addRelations`. Compact production sessions omit in-memory `HierarchyFact` objects and still record hierarchy resolution steps. Trait composition remains `USES_TYPE` with `hierarchyKind: 'trait'`. Those behaviours are pre-existing. Composer prepare-once I/O counts, PSR-4 `path.resolve` handling, the non-workspace-keyed qualified-name map, the remaining Pass 1 symbol walk after the AST index, compact `HierarchyFact` omission versus `language-adapter`, and older non-GWT titles in touched test files stay out of this change.

### Indexing, hydration, and overrides that still hold

- Pass 2 rebuilds relations only for files reanalyzed in the current run. Unchanged child files keep old missing edges until they are reanalyzed or the graph is fully reindexed.
- Compact `addRelations` does not retain hierarchy-fact objects. It still records a hierarchy resolution step when both child and parent map to logical ids, using `precedence`.
- Trait `USES_TYPE` is still not an input to `deriveCrossFileOverrideRelations`.
- Same-file `OVERRIDES` still run only when `localTarget` is present.

## Proposed solution

Keep the implemented hydration, cache, `\Parent` global-surface lookup, class-like `use` occupancy, function/const exclusion, and `importedId` / `qualifiedId` provenance split. Clarify PHP relative qualified lookup. Assert non-compact hierarchy facts for no-`use` qualified-name edges. Assert Pass 2 hierarchy candidate groups perform no filesystem I/O. Correct the docs closing sentence so it applies only to fallback and no-`use` qualified-name edges.

Spec clarifications:

1. Unqualified names keep the three-step order: matching class-like `use` import, same-file type, unique surface candidate. A matching class-like `use` of the short name MUST suppress fallback even when the import target is unresolved. That includes simple, aliased, qualified, and grouped class-like `use` forms.
2. `use function` and `use const` MUST NOT occupy class-hierarchy step 1.
3. Import provenance kind `import` SHALL be set only when a matching class-like `use` resolved to that target. A qualified-name identity hit with no matching class-like `use` MUST NOT set import provenance kind `import`.
4. A relative qualified name such as `Other\Base` stays on the qualified-name path. When the caller declares a namespace, that relative name is looked up with the current-namespace prefix. A namespaced caller MUST NOT fall back to unqualified simple-name matching for `Base`.
5. `\Parent` remains a leading-backslash global simple name. It uses the global surface, stays inside the caller's workspace, and does not consult a `use` alias of `Parent`. It is not an any-workspace qualified-name lookup.
6. A global simple name such as `Parent` is not inserted into the session qualified-name map.
7. PHP traits are class-like candidates. The adapter projects them as `SymbolKind.Type`.
8. Fallback edges and no-`use` qualified-name edges carry hierarchy precedence and, when recorded, the clause source range. They are not imports. Non-compact sessions have matching shared hierarchy evidence. Compact indexing still records the hierarchy resolution step.
9. `implements` and trait use do not add a clause-kind filter beyond the class-like set.
10. Pass 2 hierarchy candidate-group construction MUST use session data only and MUST NOT read the filesystem.

Implementation follow-up: keep the current provenance split. Strengthen the `Other\Base` test so a namespaced caller in `App\Demo` does not target `Other\Base` or a same-surface decoy `Base`, and a global caller still targets `Other\Base` with precedence, source range, and no import provenance. On a non-compact session, assert matching hierarchy facts for no-`use` `Other\Base` and `\A\Base` edges. Spy filesystem APIs around Pass 2 `buildRelations` for a PHP file that writes an unqualified or qualified hierarchy clause. Rewrite the docs closing sentence so imported edges keep import provenance. Do not change `deriveCrossFileOverrideRelations`. Do not fill the qualified-name map with global simple names. Do not make `\Parent` cross workspaces.

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:php-language-adapter`: keep unique same-workspace hierarchy resolution for unqualified and leading-backslash global names. Keep every written class-like `use` of the local name, including simple, qualified, aliased, and grouped forms and including an unresolved target, occupying unqualified step 1. Keep `use function` and `use const` out of class-hierarchy occupancy. Require import provenance only for a resolved matching class-like `use`. A no-`use` qualified-name hierarchy hit MUST NOT set import provenance kind `import`. State that a relative qualified name such as `Other\Base` stays on the qualified-name path and, when the caller declares a namespace, is looked up with the current-namespace prefix. Require non-compact matching hierarchy facts for a no-`use` qualified-name edge. Require Pass 2 hierarchy candidate groups to perform no filesystem I/O. State that PHP traits are class-like candidates projected as `SymbolKind.Type`. Keep `\Parent` as a same-workspace global-surface lookup that does not use `use` aliases or the qualified-name map.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

`specd graph impact --symbol resolveWrittenType --direction dependents` reports **HIGH**. The direct caller remains `extractHierarchyRelationsFromState`. Wider files are the code-graph barrel, `pass1-worker-child.ts`, and SDK index/search orchestration. Those wider files do not need edits.

`specd graph impact --symbol hierarchyClauseMetadata --direction dependents` reports **HIGH**. The direct caller is `extractHierarchyRelationsFromState`. This follow-up does not change when import provenance is attached unless a new test fails.

`specd graph impact --symbol extractNamespaceUse --direction dependents` reports **HIGH**. The direct caller is `analyzeFile`. This follow-up does not change extraction again unless a new occupancy test fails.

`hydratePersistedFile` remains **MEDIUM**. Direct dependents are the indexer hydration sites. Signature stays the same.

File-level `specd graph impact --file code-graph:src/infrastructure/tree-sitter/php-language-adapter.ts --direction dependents` reports **CRITICAL** because the adapter file is a composition and SDK entry. Planned edits stay inside tests and docs unless a strengthened assertion fails.

Minimum follow-up change:

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` — assert PHP relative lookup for namespaced `extends Other\Base`; assert non-compact hierarchy facts for no-`use` `Other\Base` and `\A\Base`; spy Pass 2 filesystem APIs around a hierarchy clause.
- `docs/code-graph/index.md` — restrict the closing “not import provenance” sentence to fallback and no-`use` qualified-name edges.

`index-code-graph.ts` still needs no edit unless a test shows fallback edges never reach `hierarchyTargetsByType`. Adapter production code stays unchanged unless a strengthened test fails.

Hotspots at HIGH and above remain core and CLI ports, plus PHP `nodeKind`. They are outside this edit.

## Technical context

Agreed scope from exploration, still in force:

- Same workspace only. A declaration in another workspace must not match on namespace string plus simple name.
- Both the declared namespace and the global namespace.
- Emit only when exactly one candidate matches.
- Standard PHP name resolution only. No framework-specific hierarchy recognizer.
- Specs, scenarios, and fixtures stay synthetic. No private project names.
- Cross-workspace implicit hierarchy stays deferred.

Decisions that still hold:

- Do not label a fallback edge as an import.
- Do not filter candidates by clause kind.
- Exclude `test` files from the candidate pool, and still allow a test file to be the caller.
- Do not match a same simple name in another workspace.
- Leading-backslash global names are in scope. `extends \Parent` resolves to the unique same-workspace global `Parent`. Relative qualified names such as `Other\Base` stay on the current qualified path.
- A class-like `use` import still wins over a unique same-namespace or global declaration for an unqualified name.
- A same-file declaration still wins over the cross-file fallback.
- Do not fill the qualified-name map with global simple names.
- `\Parent` does not consult a `use` alias of the short name.

Follow-up decisions from the second, third, and fourth compliance audits, still in force:

- A matching `use` is the written class-like import of that local name. An unresolved import still occupies step 1 and MUST NOT fall through to unique same-surface lookup.
- Occupancy includes simple `use Parent;` and grouped `use Other\Ns\{Missing as Parent};`.
- `use function` and `use const` MUST NOT occupy class-hierarchy step 1.
- PHP traits remain class-like hierarchy candidates through `SymbolKind.Type`.
- `\Parent` stays a same-workspace global simple name, not an any-workspace FQN. `workspace-integration` is not modified.
- Keep Pass 1 same-file hierarchy descriptors. Pass 2 remains the place where cross-file hierarchy evidence is completed.
- Compact sessions prove fallback through physical relations and resolution steps. Non-compact sessions also prove `getHierarchyFacts()`.
- Import provenance kind `import` belongs only to a resolved matching class-like `use`. A no-`use` qualified-name hierarchy hit is not an import.
- Unresolved qualified `use Other\Ns\Parent;` MUST occupy step 1 and MUST be tested.
- Incremental hydration MUST cover `extends \Parent` as well as `extends Parent`.
- Docs MUST state that hydration stores compact analysis even when the parent has no namespace.
- Pre-existing Composer prepare-once I/O counts, PSR-4 `path.resolve` handling, the non-workspace-keyed qualified-name map, trait `USES_TYPE` mapping, the remaining Pass 1 symbol walk, compact `HierarchyFact` omission versus `language-adapter`, and older non-GWT titles in touched test files stay out of this change.

Follow-up decisions from the fifth compliance audit:

- Docs MUST keep import provenance on a resolved matching class-like `use`. The closing hierarchy sentence MUST NOT deny import provenance on every PHP hierarchy edge.
- Relative `Other\Base` MUST stay on the qualified-name path, including PHP current-namespace prefixing. A namespaced caller MUST NOT fall back to unqualified `Base`.
- A no-`use` qualified-name edge that is emitted MUST have matching shared hierarchy evidence on a non-compact session.
- Pass 2 hierarchy candidate-group construction MUST be asserted to perform no filesystem I/O.

## Open questions

None. The remaining audit items that belong to this change are the docs closing sentence, PHP relative `Other\Base` lookup, non-compact facts for no-`use` qualified-name edges, and Pass 2 hierarchy I/O.
