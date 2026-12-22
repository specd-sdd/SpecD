# Tasks: graph-flows-03b-php-unqualified-hierarchy

## 1. Session hydration

- [x] 1.1 Store compact analysis for a hydrated namespace-less file
      `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`: `hydratePersistedFile` — always store analysis after hydration so Pass 2 can read language and namespace for global PHP files
      Approach: keep the current `registerFile` and symbol registration; after symbols are stored, always `this.analyses.set(file.path, compactAnalysis)`; include `namespace` and `namespaceSeparator` only when `file.namespace` is present; keep qualified-name map fill behind `if (file.namespace)` and do not insert simple names such as `Parent`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 1.2 Assert hydrated namespace-less analysis without qualified-name fill
      `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`: new case — hydrate a PHP file with no `namespace` and class symbol `Parent`
      Approach: assert `getAnalysis(path)` is defined and has no namespace; `findSymbolsByFile` still returns `Parent`; `findSymbolByQualifiedName('Parent')` is `undefined`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A hydrated parent without compact analysis still resolves)

## 2. Hierarchy candidate cache

- [x] 2.1 Add hierarchy cache types and session key
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PHP_HIERARCHY_CANDIDATE_GROUPS_KEY`, `PhpHierarchySurface`, `PhpHierarchyCandidateGroups` — cache class-like candidates separately from same-namespace call groups
      Approach: key `'php-hierarchy-candidate-groups'`; empty string is the global surface; map is workspace → surface → simple name → `SymbolNode[]`; do not export these constructs
      (Req: Single-pass AST traversal and cached namespace resolution)

- [x] 2.2 Add leading-backslash simple-name helpers
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName` — distinguish `\Parent` from `\A\Base` and `Other\Base`
      Approach: true only when `written` starts with `\` and the remainder contains no `\`; remainder is the simple name; add JSDoc stating `\Parent` is a global-surface lookup
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 2.3 Build hierarchy candidate groups once per session
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `getOrBuildHierarchyCandidateGroups` — include namespaced files, global files, and hydrated parents
      Approach: return cached `session.getAdapterState` when present; otherwise iterate `getAllFilePaths()` once; read symbols from `getAnalysis(filePath)?.symbols ?? findSymbolsByFile(filePath)`; include only `language === 'php'`; skip `getFileCategory === 'test'`; keep `parentId === undefined` and `isPhpClassLikeKind`; surface is non-empty `analysis.namespace` or `''`; workspace from `splitWorkspaceIdentity`; skip files with no workspace; store with `setAdapterState`; do not read another file's `parserState`
      (Req: Single-pass AST traversal and cached namespace resolution)

- [x] 2.4 Look up a unique class-like candidate
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `lookupUniqueHierarchyCandidate` — emit a fallback id only when exactly one candidate remains
      Approach: read the workspace/surface/name bucket from the cache; return the sole symbol id when length is 1; return `undefined` for zero or more than one; do not filter by clause kind
      (Req: PHP unqualified and global hierarchy resolution)

## 3. Hierarchy resolution

- [x] 3.1 Extend `resolveWrittenType` with fallback fields
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType` — resolve unqualified names and `\Parent` after import and same-file lookup
      Approach: change the return type to include `fallbackId` and `fallbackReason`; keep the current qualified algorithm for names that contain `\` and are not leading-backslash simple names; for `\Parent`, do not treat a `use` alias of `Parent` as a match, allow same-file lookup only when the caller has no namespace, then look up the unique global candidate; for unqualified names, keep `importMap` then `infoByName`, and only then look up the unique surface candidate; set reason `php-same-namespace` or `php-global-namespace`; if caller workspace is missing, emit no fallback
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 3.2 Emit fallback hierarchy edges without import provenance
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractHierarchyRelationsFromState` — use `importedId ?? localTarget?.symbolId ?? fallbackId` and write non-import metadata for fallback edges
      Approach: keep `createImportedHierarchyMetadata` only when `importedId === targetId` and the clause range exists; for `fallbackId === targetId` write `{ precedence, reason, sourceRange? }` and add `hierarchyKind: 'trait'` for trait use; never set `importProvenance`; keep `addPhpOverrideRelationsFromState` limited to `localTarget`
      (Req: PHP unqualified and global hierarchy resolution, PHP hierarchy and provenance evidence)

- [x] 3.3 Leave `buildRelations` and same-namespace call cache unchanged except JSDoc if needed
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `buildRelations`, `getOrBuildNamespaceSymbolGroups` — hierarchy still flows through `extractHierarchyRelationsFromState` and `session.addRelations`; call groups still skip the global namespace
      Approach: do not reuse `PHP_NAMESPACE_SYMBOL_GROUPS_KEY` for hierarchy; confirm compact `addRelations` still receives `precedence` on fallback edges
      (Req: Single-pass AST traversal and cached namespace resolution)

## 4. Adapter tests

- [x] 4.1 Add unique same-namespace `extends` without `use`
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `unqualified and global hierarchy resolution` — two `App\Demo` files, `class Child extends Parent`
      Approach: empty `importMap`; assert `EXTENDS` to `Parent`; metadata has no `importProvenance.kind === 'import'`; reason `php-same-namespace`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique same-namespace parent resolves without a use import)

- [x] 4.2 Add unique same-namespace `implements` and trait use
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique `Contract` and `Loggable`
      Approach: assert `IMPLEMENTS` to `Contract` and trait `USES_TYPE` to `Loggable` with `hierarchyKind: 'trait'`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Unique same-namespace implements and trait use resolve the same way)

- [x] 4.3 Add unique global parent with no namespace
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — both files declare no namespace
      Approach: assert `EXTENDS` to global `Parent` and reason `php-global-namespace`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique global parent resolves when both files have no namespace)

- [x] 4.4 Add `extends \Parent` from a namespaced caller
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — namespaced child, global parent
      Approach: assert `EXTENDS` to the global `Parent`; do not require `findSymbolByQualifiedName('Parent')` to succeed
      (Req: PHP unqualified and global hierarchy resolution, scenario: A leading-backslash global name resolves from a namespaced caller)

- [x] 4.5 Add ambiguous same-surface cases
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — two `Parent` declarations
      Approach: assert no `EXTENDS` for namespaced `Parent`, global `Parent`, and `\Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Ambiguous same-surface names emit no hierarchy edge)

- [x] 4.6 Add zero-candidate case
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — `extends Missing`
      Approach: assert no `EXTENDS`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Zero candidates emit no hierarchy edge)

- [x] 4.7 Add `use` import precedence
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — import `Other\Ns\Parent` while `App\Demo\Parent` exists
      Approach: populate `importMap` as the existing imported-hierarchy tests do; assert `EXTENDS` targets the imported parent and no fallback edge is emitted
      (Req: PHP unqualified and global hierarchy resolution, scenario: A use import wins over a unique same-surface declaration)

- [x] 4.8 Add same-file declaration precedence
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — same-file `Parent` plus another same-surface `Parent`
      Approach: assert exactly one `EXTENDS` to the same-file `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A same-file declaration keeps the existing type map and adds no second edge)

- [x] 4.9 Add relative qualified name case
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — `extends Other\Base`
      Approach: assert the clause stays on the qualified path and does not fall back to simple-name `Base`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A relative qualified name stays on the qualified path)

- [x] 4.10 Add function homonym case
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — class `Helper` and function `Helper`
      Approach: assert `EXTENDS` to class `Helper`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A function homonym does not suppress a unique class-like candidate)

- [x] 4.11 Add test-category exclusion
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — only other `Parent` is category `test`
      Approach: register the candidate with category `test`; assert a production caller emits no edge; assert a test caller may resolve to a unique non-test `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Test-category files stay out of the candidate set)

- [x] 4.12 Add workspace isolation
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — `ws-a` parent, `ws-b` child
      Approach: assert no `EXTENDS` from the `ws-b` child to the `ws-a` class
      (Req: PHP unqualified and global hierarchy resolution, scenario: The same namespace in another workspace stays unresolved)

- [x] 4.13 Add compact-session cases
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — `new InMemoryIndexSession({ compactMemory: true })`
      Approach: repeat unique same-namespace `extends` and `\Parent`; assert edges still emit without parent `typeInfos` in the session copy
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 4.14 Add hydrated parent cases
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — parent visible only through hydration
      Approach: analyse the parent in a first session; hydrate a compact session with the persisted symbols and namespace marker; reanalyse only the child; assert the edge; cover both a namespaced parent and a global parent
      (Req: PHP unqualified and global hierarchy resolution, scenario: A hydrated parent without compact analysis still resolves)

- [x] 4.15 Assert hierarchy candidate groups are cached once
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — second `buildRelations` in one session
      Approach: after the first Pass 2, assert adapter state key `php-hierarchy-candidate-groups` exists; include a global parent and a hydrated parent; keep the existing single-pass / namespace-group test
      (Req: Single-pass AST traversal and cached namespace resolution, scenario: Hierarchy candidate groups are cached once and include the global surface)

- [x] 4.16 Keep imported hierarchy provenance unchanged
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: existing `imported hierarchy provenance` — imported `extends` still records import provenance
      Approach: leave the current assertions; fallback tests must not reuse `createImportedHierarchyMetadata`
      (Req: PHP hierarchy and provenance evidence, scenario: Inheritance and contract members retain owner paths)

## 5. Indexer overrides and docs

- [x] 5.1 Add PHP indexer test for fallback `OVERRIDES`
      `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`: new PHP case — unique same-namespace `extends Parent` with method `save` on both types
      Approach: register `PhpLanguageAdapter`; write synthetic files with `node:path`; after index assert `EXTENDS` and `OVERRIDES`; do not edit `deriveCrossFileOverrideRelations` unless this test shows the new edges never reach `hierarchyTargetsByType`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Fallback hierarchy still derives cross-file overrides)

- [x] 5.2 Re-read indexer hierarchy collection before assuming no edit
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `hierarchyTargetsByType`, `deriveCrossFileOverrideRelations` — confirm current disk still collects Pass 2 `EXTENDS` and `IMPLEMENTS`
      Approach: if uncommitted coverage-resolution edits moved that collection, restore the collection path or update the indexer test; otherwise leave the file unchanged
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 5.3 Document unqualified and global PHP hierarchy resolution
      `docs/code-graph/index.md`: imported hierarchy evidence section — describe unique same-workspace resolution for unqualified names and `\Parent`
      Approach: state that the resulting edge is not import provenance; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 5.4 Run the targeted Vitest files
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts`
      Approach: all listed tests pass; failure indicators are missing `EXTENDS` for unique same-namespace or `\Parent`, fallback metadata with `importProvenance.kind: 'import'`, or `getAnalysis` undefined after hydrating a namespace-less file
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 6. Review follow-up: hydrated compact analysis

- [x] 6.1 Confirm hydration still stores compact analysis for a namespace-less file
      `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`: `hydratePersistedFile` — keep storing compact analysis after hydration even when `file.namespace` is absent
      Approach: `this.analyses.set` stays unconditional; include `namespace` and `namespaceSeparator` only when `file.namespace` is present; keep qualified-name map fill behind `if (file.namespace)`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A hydrated parent with compact analysis still resolves)

- [x] 6.2 Confirm the session test still asserts hydrated analysis without qualified-name fill
      `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`: `Hydrated namespace-less files keep analysis without filling the qualified-name map` — keep asserting `getAnalysis(path)` is defined and has no namespace
      Approach: `findSymbolsByFile` still returns `Parent`; `findSymbolByQualifiedName('Parent')` stays `undefined`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A hydrated parent with compact analysis still resolves)

- [x] 6.3 Confirm adapter tests still resolve a hydrated parent through compact analysis
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: hydrated parent and hierarchy-cache cases — keep covering a namespaced hydrated parent and a global hydrated parent
      Approach: hydrate a compact session with persisted symbols and the stored compact analysis; reanalyse only the child; assert the edge; assert adapter state key `php-hierarchy-candidate-groups` includes the hydrated parent
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution, scenario: Hierarchy candidate groups are cached once and include the global surface)

- [x] 6.4 Re-run the targeted Vitest files after the wording revision
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts`
      Approach: all listed tests pass; failure indicators are missing `EXTENDS` for a hydrated parent, or `getAnalysis` undefined after hydrating a namespace-less file
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 7. Compliance follow-up: fallback evidence, spec clarifications, and test conventions

- [x] 7.1 Keep implemented `\Parent` and unqualified resolution unless a stronger test fails
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType` — unqualified names keep import, same-file, then unique surface candidate; `\Parent` stays a same-workspace global-surface lookup and does not consult a `use` alias of `Parent`
      Approach: change production code only if a new assertion fails; do not fill the qualified-name map with `Parent`; do not make `\Parent` cross workspaces
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 7.2 Assert fallback precedence, source range, and non-compact hierarchy facts
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: unique same-namespace `extends` case — strengthen the existing fallback assertion
      Approach: on a non-compact session assert `EXTENDS` metadata has `precedence`, recorded clause `sourceRange`, reason `php-same-namespace`, and no `importProvenance`; assert `session.getHierarchyFacts()` contains a matching fact for that target
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique same-namespace parent resolves without a use import)

- [x] 7.3 Assert global and `\Parent` fallback metadata
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: unique global parent and `extends \Parent` cases — assert non-import metadata
      Approach: assert reason `php-global-namespace`, `precedence`, and absent `importProvenance`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique global parent resolves when both files have no namespace, scenario: A leading-backslash global name resolves from a namespaced caller)

- [x] 7.4 Prove implements and trait use do not filter by clause kind
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new case — unique class `Contract` and unique class `Loggable`
      Approach: `class Impl implements Contract` emits `IMPLEMENTS` to the class; `class UsesTrait { use Loggable; }` emits trait `USES_TYPE` to the class
      (Req: PHP unqualified and global hierarchy resolution, scenario: Implements and trait use resolve a unique class-like candidate of another kind)

- [x] 7.5 Prove `\Parent` ignores a `use Parent` alias
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new case — namespaced child writes `use Other\Ns\Parent` and `extends \Parent`
      Approach: global namespace-less `Parent` exists; `EXTENDS` targets the global `Parent`, not `Other\Ns\Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A leading-backslash global name ignores a use alias of the short name)

- [x] 7.6 Prove `\Parent` stays inside the caller workspace
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new case — `ws-a` global `Parent`, `ws-b` namespaced `extends \Parent`
      Approach: assert no `EXTENDS` from the `ws-b` child to the `ws-a` class
      (Req: PHP unqualified and global hierarchy resolution, scenario: A leading-backslash global name in another workspace stays unresolved)

- [x] 7.7 Assert compact sessions record a fallback hierarchy resolution step
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: compact-session case — unique same-namespace `extends Parent`
      Approach: use `new InMemoryIndexSession({ compactMemory: true })`; assert the fallback `EXTENDS` edge; assert `session.getResolutionSteps()` records the hierarchy step from child to parent; do not require `getHierarchyFacts()` on a compact session
      (Req: PHP unqualified and global hierarchy resolution, scenario: Compact indexing still records a fallback hierarchy resolution step)

- [x] 7.8 Rename the session hydration test to given/when/then
      `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`: hydrated namespace-less case — keep the current assertions
      Approach: rename to `given a hydrated namespace-less PHP file, when analysis is restored, then compact analysis is stored without filling the qualified-name map`; keep `getAnalysis` defined with no namespace; `findSymbolByQualifiedName('Parent')` stays `undefined`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A hydrated parent with compact analysis still resolves)

- [x] 7.9 Assert indexer fallback `EXTENDS` through GraphStore queries
      `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`: PHP fallback overrides case — stop reading store internals
      Approach: replace `(store as unknown as { relations }).relations` with `await store.getExtendedTargets(childClass.id)`; keep `OVERRIDES` through `getOverriddenTargets`
      (Req: PHP unqualified and global hierarchy resolution, scenario: Fallback hierarchy still derives cross-file overrides)

- [x] 7.10 Complete the shared SpecRepository mock
      `packages/code-graph/test/helpers/make-mock-spec-repository.ts`: `makeMockSpecRepository` — implement every `SpecRepository` method
      Approach: keep the methods the indexer already uses; add throwing stubs for unused methods such as `reindex`, `save`, `publish`, and `delete`; remove the `as unknown as SpecRepository` cast
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 7.11 Point the language-adapter guide at the PHP hierarchy fallback
      `docs/code-graph/language-adapters.md`: PHP / hierarchy pointer — name the unqualified and `\Parent` same-workspace rule, or link to the `docs/code-graph/index.md` hierarchy section
      Approach: keep `docs/code-graph/index.md` as the detailed contract; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 7.12 Re-run the targeted Vitest files after the compliance follow-up
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts`
      Approach: all listed tests pass; failure indicators are missing fallback `precedence` or `sourceRange`, `\Parent` binding through a `use` alias, a clause-kind filter, or `getAnalysis` undefined after hydrating a namespace-less file
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 8. Second compliance follow-up: unresolved use, remaining assertions, and docs

- [x] 8.1 Treat a written matching named `use` as occupying unqualified step 1
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType` — stop falling through to unique same-surface lookup when a matching named `use` of the unqualified name is unresolved
      Approach: for `written` with no `\`, find `analysis.imports` where `kind === ImportDeclarationKind.Named` and `localName === written`; if that matching `use` exists and `importMap.get(written)` is defined, keep the imported target; if the matching `use` exists and `importMap` has no target, return no imported id, no same-file target, and no fallback; only when no matching named `use` exists, keep same-file then unique surface candidate; `\Parent` still does not consult `use` aliases; update JSDoc to state the unresolved-`use` stop
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 8.2 Add the unresolved matching `use` adapter test
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `unqualified and global hierarchy resolution` — unique same-namespace `Parent` plus `use Other\Ns\Missing as Parent` and `class Child extends Parent`
      Approach: assert no `EXTENDS` is emitted to `App\Demo\Parent`; do not populate `importMap` for `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: An unresolved matching use suppresses unqualified fallback)

- [x] 8.3 Assert implements and trait fallback metadata
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: unique same-namespace implements and trait case — strengthen fallback assertions
      Approach: on a non-compact session assert both edges have `precedence`, recorded clause `sourceRange`, and no `importProvenance`; assert `session.getHierarchyFacts()` contains matching facts for those targets
      (Req: PHP unqualified and global hierarchy resolution, scenario: Unique same-namespace implements and trait use resolve the same way)

- [x] 8.4 Assert recorded source range on global and `\Parent` fallback edges
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: unique global parent and `extends \Parent` cases — add `sourceRange` assertions
      Approach: keep reason `php-global-namespace`, `precedence`, and absent `importProvenance`; also assert the recorded clause `sourceRange` is present
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique global parent resolves when both files have no namespace, scenario: A leading-backslash global name resolves from a namespaced caller)

- [x] 8.5 Add a unique enum hierarchy candidate
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new case — unique enum `Status` in `App\Demo`
      Approach: `class Child extends Status` with no `use`; assert `EXTENDS` to the enum and that the edge is not an import
      (Req: PHP unqualified and global hierarchy resolution, scenario: A unique enum candidate resolves as a class-like hierarchy target)

- [x] 8.6 Cover same-file `\Parent` namespace cases
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new cases — namespace-less same-file `\Parent` and namespaced same-file `Parent` with `extends \Parent`
      Approach: namespace-less file with another global `Parent` emits exactly one `EXTENDS` to the same-file `Parent`; namespaced same-file `Parent` plus unique global `Parent` emits `EXTENDS` to the global `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A namespace-less caller resolves same-file leading-backslash Parent, scenario: A namespaced same-file Parent does not satisfy a leading-backslash Parent clause)

- [x] 8.7 Assert compact `\Parent` records a hierarchy resolution step
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: compact-session case — namespaced `extends \Parent`
      Approach: use `new InMemoryIndexSession({ compactMemory: true })`; assert the fallback `EXTENDS` edge; assert `session.getResolutionSteps()` records the hierarchy step from child to the global parent
      (Req: PHP unqualified and global hierarchy resolution, scenario: Compact indexing still records a fallback hierarchy resolution step)

- [x] 8.8 Add incremental hydration of a namespace-less parent
      `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`: new PHP case — retained namespace-less parent and changed child
      Approach: first index parent `Parent` with no namespace and child `extends Parent` or `extends \Parent`; change only the child; run incremental index; assert `store.getExtendedTargets` contains the hydrated global `Parent`; write paths with `node:path`
      (Req: PHP unqualified and global hierarchy resolution, scenario: An incremental index hydrates a namespace-less parent)

- [x] 8.9 Correct the imported-hierarchy docs sentence
      `docs/code-graph/index.md`: imported hierarchy evidence section — stop grouping `\Parent` with the unqualified `use` order
      Approach: state that unqualified fallback runs after a matching `use` miss, including an unresolved matching `use`, and that `\Parent` does not consult a `use` alias of the short name; keep `docs/code-graph/language-adapters.md` pointing at that section; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 8.10 Re-run the targeted Vitest files after the second follow-up
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts`
      Approach: all listed tests pass; failure indicators are an unresolved matching `use` still emitting same-surface `EXTENDS`, missing fallback `sourceRange`, missing compact `\Parent` step, or a missing incremental hydrated global parent edge
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 9. Third compliance follow-up: simple and grouped use occupancy

- [x] 9.1 Extract simple class-like `use` clauses
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractNamespaceUse` — record `use Parent;` and `use Parent as Alias;`
      Approach: for a class-like `namespace_use_clause`, accept a `qualified_name` child or the first `name` child that is not the alias after `as`; `specifier` is that imported spelling; `originalName` is the last `\`-separated segment; `localName` is the alias when present, otherwise `originalName`; push `ImportDeclarationKind.Named`; skip a clause whose imported spelling cannot be read
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 9.2 Extract grouped class-like `use` clauses
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractNamespaceUse` — record `use Other\Ns\{Missing as Parent};`
      Approach: collect `namespace_use_clause` nodes nested under a direct `namespace_use_group` child; read the group prefix from the declaration `namespace_name`; specifier is `prefix + '\\' + imported spelling` when the prefix is non-empty and the spelling does not already start with that prefix; otherwise specifier is the imported spelling
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 9.3 Omit `use function` and `use const` from class-like imports
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractNamespaceUse` — stop recording function and const uses as `ImportDeclarationKind.Named`
      Approach: skip a `namespace_use_declaration` that has a direct `function` or `const` child, and skip a clause that has a `function` or `const` child; do not push those declarations onto `imports`; update JSDoc to state that simple, qualified, aliased, and grouped class-like uses are recorded and that function/const uses are omitted
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 9.4 Keep unresolved class-like `use` occupancy and update `resolveWrittenType` JSDoc
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType` — occupancy still matches `analysis.imports` where `kind === ImportDeclarationKind.Named` and `localName === written`
      Approach: keep the current unresolved-`use` stop; after 9.1–9.3 that branch occupies step 1 for simple, aliased, qualified, and grouped class-like uses and does not occupy step 1 for function/const uses; JSDoc must state that a written matching class-like `use` occupies step 1 even when unresolved, that simple and grouped forms count, and that `use function` / `use const` do not
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 9.5 Add the unresolved simple `use` adapter test
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `unqualified and global hierarchy resolution` — unique same-namespace `Parent` plus `use Parent;` and `class Child extends Parent`
      Approach: assert no `EXTENDS` is emitted to `App\Demo\Parent`; do not populate `importMap` for `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: An unresolved simple use suppresses unqualified fallback)

- [x] 9.6 Add the unresolved grouped `use` adapter test
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique same-namespace `Parent` plus `use Other\Ns\{Missing as Parent};` and `class Child extends Parent`
      Approach: assert no `EXTENDS` is emitted to `App\Demo\Parent`; do not populate `importMap` for `Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: An unresolved grouped use suppresses unqualified fallback)

- [x] 9.7 Prove `use function` does not occupy class-hierarchy step 1
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique same-namespace class `Parent` plus `use function Other\Ns\Parent;` and `class Child extends Parent`
      Approach: no matching class-like `use` of `Parent`; assert `EXTENDS` is emitted to `App\Demo\Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A function or const use does not occupy class-hierarchy step 1)

- [x] 9.8 Prove `use const` does not occupy class-hierarchy step 1
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique same-namespace class `Parent` plus `use const Other\Ns\Parent;` and `class Child extends Parent`
      Approach: no matching class-like `use` of `Parent`; assert `EXTENDS` is emitted to `App\Demo\Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A function or const use does not occupy class-hierarchy step 1)

- [x] 9.9 Correct the imported-hierarchy docs sentence
      `docs/code-graph/index.md`: imported hierarchy evidence section — stop saying fallback runs after an unresolved matching `use`
      Approach: state that unqualified fallback runs only when there is no matching class-like `use`, including simple, qualified, aliased, and grouped forms; an unresolved matching class-like `use` emits no fallback; `use function` / `use const` do not occupy that step; `\Parent` does not consult a `use` alias of the short name; keep `docs/code-graph/language-adapters.md` pointing at that section; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 9.10 Re-run the targeted Vitest files after the third follow-up
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts`
      Approach: all listed tests pass; failure indicators are simple or grouped unresolved `use` still emitting same-surface `EXTENDS`, or `use function` / `use const` suppressing a unique same-surface class candidate
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 10. Fourth compliance follow-up: qualified-path provenance, occupancy, and hydration docs

- [x] 10.1 Return qualified-name hits as `qualifiedId`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType` — stop storing a `findSymbolByQualifiedName` hit in `importedId`
      Approach: extend the private return type with `qualifiedId: string | undefined`; `\Parent` and unqualified branches return `qualifiedId: undefined`; the qualified-name branch keeps the current alias rewrite, sets `importedId: undefined`, stores the session hit in `qualifiedId`, and keeps same-file `localTarget` from that hit; update JSDoc to state that `importedId` is reserved for a resolved matching class-like `use` of an unqualified name
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 10.2 Select the hierarchy target through `qualifiedId`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractHierarchyRelationsFromState` — include the qualified-name hit in target selection
      Approach: destructure `qualifiedId` from `resolveWrittenType`; set `targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId`; pass `qualifiedId` into `hierarchyClauseMetadata`; keep `addPhpOverrideRelationsFromState` limited to a present `localTarget`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 10.3 Stamp import provenance only for a resolved class-like `use`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `hierarchyClauseMetadata` — stop treating a qualified-name hit as an import
      Approach: add `qualifiedId` to the input; call `createImportedHierarchyMetadata` only when `importedId === targetId` and the clause range exists; when `qualifiedId === targetId`, write `{ precedence, sourceRange?, hierarchyKind? }` with no `importProvenance` and no fallback `reason`; keep fallback metadata unchanged; update JSDoc
      (Req: PHP unqualified and global hierarchy resolution, PHP hierarchy and provenance evidence)

- [x] 10.4 Keep class-like `use` extraction unless a new occupancy test fails
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractNamespaceUse` — leave simple, qualified, aliased, and grouped class-like extraction and function/const omission in place
      Approach: change extraction only if task 10.6 fails; do not record `use function` or `use const` as `ImportDeclarationKind.Named`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 10.5 Assert no-`use` `extends Other\Base` is not import provenance
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `unqualified and global hierarchy resolution` — strengthen the existing `extends Other\Base` case
      Approach: assert the namespaced and global children target `Other\Base`, not the decoy same-surface `Base`; assert `precedence` and recorded `sourceRange`; assert metadata does not set `importProvenance.kind === 'import'`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A relative qualified name stays on the qualified path)

- [x] 10.6 Add the unresolved qualified `use Other\Ns\Parent;` adapter test
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique same-namespace `Parent` plus `use Other\Ns\Parent;` and `class Child extends Parent`
      Approach: do not index `Other\Ns\Parent`; do not populate `importMap` for `Parent`; assert no `EXTENDS` is emitted to `App\Demo\Parent`
      (Req: PHP unqualified and global hierarchy resolution, scenario: An unresolved qualified use suppresses unqualified fallback)

- [x] 10.7 Add the no-`use` `extends \A\Base` provenance test
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — unique `A\Base` and `class Child extends \A\Base` with no `use`
      Approach: assert `EXTENDS` targets `A\Base`; assert `precedence` and recorded `sourceRange`; assert metadata does not set `importProvenance.kind === 'import'`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A nested leading-backslash qualified name does not set import provenance)

- [x] 10.8 Keep resolved matching `use` import provenance
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: existing `use Other\Ns\Parent` wins case and imported-hierarchy provenance test — keep asserting `importProvenance.kind === 'import'`
      Approach: leave those assertions; do not reuse `createImportedHierarchyMetadata` for fallback or no-`use` qualified-name edges
      (Req: PHP unqualified and global hierarchy resolution, scenario: A resolved matching use still sets import provenance, PHP hierarchy and provenance evidence)

- [x] 10.9 Cover incremental hydration of `extends \Parent`
      `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`: `Scenario: An incremental index hydrates a namespace-less parent` — add a namespaced child that writes `class Child extends \Parent`
      Approach: first index a namespace-less parent `Parent` and a namespaced child `extends \Parent`; change only the child; run incremental index; assert `store.getExtendedTargets` contains the hydrated global `Parent`; write paths with `node:path`; keep the existing `extends Parent` incremental case
      (Req: PHP unqualified and global hierarchy resolution, scenario: An incremental index hydrates a namespace-less parent)

- [x] 10.10 Document qualified-path provenance and namespace-less hydration
      `docs/code-graph/index.md`: imported hierarchy evidence section and schema / hydration section — state that a no-`use` qualified-name hit is not import provenance, and that hydration stores compact analysis even when the parent has no namespace
      Approach: keep the current occupancy sentences; add that `Other\Base` and `\A\Base` stay on the qualified-name path and are not import provenance; add the compact-analysis hydration sentence next to the `files.namespace` hydration text; keep `docs/code-graph/language-adapters.md` pointing at the hierarchy section; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 10.11 Re-run the targeted Vitest files after the fourth follow-up
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts`
      Approach: all listed tests pass; failure indicators are a no-`use` `Other\Base` or `\A\Base` edge with `importProvenance.kind: 'import'`, unresolved `use Other\Ns\Parent;` still emitting same-surface `EXTENDS`, a resolved matching `use` losing import provenance, or an incremental `\Parent` child losing the hydrated global parent edge
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

## 11. Fifth compliance follow-up: relative lookup, non-compact facts, Pass 2 I/O, and docs

- [x] 11.1 Keep implemented hierarchy resolution unless a strengthened test fails
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `resolveWrittenType`, `hierarchyClauseMetadata`, `getOrBuildHierarchyCandidateGroups` — leave the current `importedId` / `qualifiedId` split, current-namespace prefix for relative names, and session-only candidate groups in place
      Approach: change production code only if task 11.2, 11.3, 11.4, or 11.5 fails; if JSDoc is updated, state that a namespaced relative name such as `Other\Base` is looked up with the current-namespace prefix and that hierarchy candidate groups do not read the filesystem
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)

- [x] 11.2 Assert namespaced `extends Other\Base` uses the current-namespace prefix
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `unqualified and global hierarchy resolution` — strengthen the existing `extends Other\Base` case
      Approach: index `Other\Base` and decoy `App\Demo\Base`; namespaced child in `App\Demo` writes `class Child extends Other\Base` with no `use`; assert no `EXTENDS` to `Other\Base` and no `EXTENDS` to the decoy; add a second fixture that also indexes `namespace App\Demo\Other; class Base {}` and assert the namespaced child then targets `App\Demo\Other\Base`, not `Other\Base`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A relative qualified name stays on the qualified path)

- [x] 11.3 Assert non-compact hierarchy facts for the global `Other\Base` edge
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — namespace-less `class GlobalChild extends Other\Base`
      Approach: on a non-compact session assert the edge targets `Other\Base`, has `precedence` and recorded `sourceRange`, and has no `importProvenance`; assert `session.getHierarchyFacts()` contains a matching fact for that target with the same range and no `importProvenance`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A relative qualified name stays on the qualified path)

- [x] 11.4 Assert non-compact hierarchy facts for `extends \A\Base`
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: same describe — strengthen the existing no-`use` `extends \A\Base` case
      Approach: keep target `A\Base`, `precedence`, recorded `sourceRange`, and absent `importProvenance`; on a non-compact session assert `session.getHierarchyFacts()` contains a matching fact for that target with the same range and no `importProvenance`
      (Req: PHP unqualified and global hierarchy resolution, scenario: A nested leading-backslash qualified name does not set import provenance)

- [x] 11.5 Spy Pass 2 filesystem APIs around a hierarchy clause
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new case in `unqualified and global hierarchy resolution` — `buildRelations` for `class Child extends Parent` or `class Child extends Other\Base`
      Approach: register and analyse the files in memory first; spy `fs.readFileSync`, `fs.existsSync`, and `fs.realpathSync`; call `buildRelations`; assert those spies were not called; assert the hierarchy edge is emitted and adapter state key `php-hierarchy-candidate-groups` exists; restore the spies in `finally`; keep the existing Composer Pass 2 I/O tests
      (Req: PHP unqualified and global hierarchy resolution, scenario: Pass 2 hierarchy candidate groups perform no filesystem I/O, Single-pass AST traversal and cached namespace resolution, scenario: Hierarchy candidate groups are cached once and include the global surface)

- [x] 11.6 Restrict the docs closing sentence to fallback and no-`use` qualified-name edges
      `docs/code-graph/index.md`: imported hierarchy evidence section — stop saying every resulting hierarchy edge is not import provenance
      Approach: keep occupancy sentences; state that a namespaced relative name such as `Other\Base` is looked up with the current-namespace prefix; state that import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target; replace the closing blanket sentence so fallback and no-`use` qualified-name edges are not import provenance and a resolved matching class-like `use` still writes import provenance; keep `docs/code-graph/language-adapters.md` pointing at that section; do not change `docs/guide/`
      (Req: PHP unqualified and global hierarchy resolution)

- [x] 11.7 Re-run the targeted Vitest files after the fifth follow-up
      `packages/code-graph`: run `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts`
      Approach: all listed tests pass; failure indicators are a namespaced `extends Other\Base` targeting `Other\Base` or a decoy `Base`, a namespaced child failing to target indexed `App\Demo\Other\Base`, missing non-compact hierarchy facts for emitted no-`use` `Other\Base` or `\A\Base` edges, a Pass 2 hierarchy `buildRelations` call that reads the filesystem, or a resolved matching `use` losing import provenance
      (Req: PHP unqualified and global hierarchy resolution, Single-pass AST traversal and cached namespace resolution)
