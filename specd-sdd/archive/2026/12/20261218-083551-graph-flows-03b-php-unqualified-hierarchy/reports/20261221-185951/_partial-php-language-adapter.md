# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Mode: exhaustive merged-spec audit (`changes spec-preview` for specs and verify)  
Auditor constraint: read-only; this file is the only write.

## Graph freshness

`node packages/cli/dist/index.js graph stats --format toon` reported:

- `state: current`
- `stale: false`
- `contentFresh: true`
- `knownStaleSinceLastIndex: false`
- `lastIndexedAt: 2026-12-21T17:16:37.806Z`
- `lastIndexedRef: e66e68fb1`
- `currentRef: e66e68fb1`

Graph was current. Symbol lookup used `graph search` / `graph impact`. Implementation evidence then came from current source, tests, docs, and a read-only runtime probe of `packages/code-graph/dist/index.js`.

Merged artifacts:

- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --artifact specs --format text`
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --artifact verify --format text`

Targeted tests: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts` → **4 files, 208 tests, all passed**. Passing tests do not cover the simple-`use` / grouped-`use` occupancy gap below.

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
16. Single-pass AST traversal and cached namespace resolution _(extended with session-cached hierarchy candidate groups)_

The merged verify artifact contains **100** scenarios. Requirement 12 has 23 scenarios. Requirement 16 has 2 scenarios.

This change’s implementation surface:

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` (`resolveWrittenType`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `extractHierarchyRelationsFromState`, `extractNamespaceUse`)
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts` (`hydratePersistedFile`, `addRelations`)
- `packages/code-graph/src/application/use-cases/index-code-graph.ts` (staged Pass 2 analysis keeps `imports`; cross-file `OVERRIDES` from `EXTENDS`/`IMPLEMENTS`)

Graph impact: `resolveWrittenType` **HIGH** (direct caller `extractHierarchyRelationsFromState`). `getOrBuildHierarchyCandidateGroups` **HIGH**. `hydratePersistedFile` **MEDIUM**. Spec dependents of `code-graph:php-language-adapter`: **LOW**, none.

## Implementation Status

| #   | Requirement                                                       | Status      | Evidence                                                                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Supported files and deterministic analysis                        | implemented | `languages()` → `['php']`; `extensions()` → `{ '.php': 'php' }`; `analyzeFile` parses once, registers `session.parserResources` immediately after `parse`, then builds `buildAstKindIndex`. Draft has no AST nodes.                              |
| 2   | PHP parser-authoritative structural extraction                    | partial     | Hierarchy names/ranges come from `base_clause` / `class_interface_clause` / `use_declaration`. Namespace `use` extraction skips `name` clauses and grouped uses (see D1, D2). Imported hierarchy still pairs relation + fact.                    |
| 3   | Declaration extraction and ranges                                 | implemented | Classes, interfaces, traits (`SymbolKind.Type`), enums, members, properties/constants/enum cases extracted with construct + selection ranges.                                                                                                    |
| 4   | PHP logical identity and declaring owners                         | implemented | Members use declaring type owner; `parentId` set on container. Compact same-line owners stay distinct.                                                                                                                                           |
| 5   | Namespaces, use aliases, and Composer resolution                  | partial     | Qualified `use App\Models\User` / aliases extract and resolve. Composer facets, PSR-4, own-PSR-4 fallback, and workspace isolation are present. Simple `use Parent;` and `use Other\Ns\{...}` are not extracted.                                 |
| 6   | Resolution manifests                                              | implemented | `resolutionManifests()` returns `['composer.json']`.                                                                                                                                                                                             |
| 7   | Static and framework dependency facts                             | implemented | Literal require/include and registered loaders; portable graph paths; lookalikes in comments/strings/heredocs emit nothing.                                                                                                                      |
| 8   | Scoped bindings, calls, types, and construction                   | implemented | Binding/call facts drive `IMPORTS`/`CALLS`/`CONSTRUCTS`/`USES_TYPE`. Runtime container lookups stay unguessed.                                                                                                                                   |
| 9   | PHP enclosing this, promoted properties, and same-namespace calls | implemented | `$this` binding, promoted properties, same-namespace short names, `phpQualifiedName` metadata, test-category exclusion.                                                                                                                          |
| 10  | PHP caller containment and declaration classification             | implemented | Innermost callable containment; locals/parameters/closures stay non-logical.                                                                                                                                                                     |
| 11  | PHP hierarchy and provenance evidence                             | implemented | `EXTENDS`/`IMPLEMENTS`/trait `USES_TYPE`; imported clauses keep `importProvenance.kind: 'import'`; trait `{ insteadof }` adaptation is skipped.                                                                                                  |
| 12  | PHP unqualified and global hierarchy resolution                   | partial     | Unique same-workspace fallback, `\Parent` global lookup, hydration, compact steps, and cross-file overrides work for qualified matching `use`. Simple and grouped matching `use` never occupy step 1.                                            |
| 13  | Public surface and capability truthfulness                        | implemented | `capabilities().hierarchy === true`, `buildContext === false`; `use` aliases are local, not public.                                                                                                                                              |
| 14  | Bounded PHP member classification and compact state               | implemented | Direct-member evidence collected once per owner; nested anonymous methods stay off the outer owner; compact parser state omits routine source.                                                                                                   |
| 15  | PHP symbol contracts and file descriptions                        | implemented | Header PHPDoc, `@return`/`@throws`, nullable/union ReturnType terminals, call-initialized bindings.                                                                                                                                              |
| 16  | Single-pass AST traversal and cached namespace resolution         | implemented | Pass 1 uses one `buildAstKindIndex`; `collectPhpScopeVariableWriteCounts` and require extraction run once. Namespace groups and hierarchy candidate groups are session-cached, including the global surface and hydrated namespace-less parents. |

Counts: **requirements 16, implemented 13, partial 3, missing 0**.

### Requirement 12 — current behaviour

`resolveWrittenType` classifies the written clause:

- `\Parent` (`isPhpLeadingBackslashSimpleName`): no `use` lookup; same-file `infoByName` only when the caller has no namespace; then unique same-workspace global candidate. Reason `php-global-namespace`.
- Unqualified name: `analysis.imports` named local-name match occupies step 1 even when `importMap` has no target; then same-file; then unique surface candidate. Reason `php-same-namespace` or `php-global-namespace`.
- `Other\Base` and `\A\Base`: qualified-name path via `findSymbolByQualifiedName`; no simple-name fallback.

`extractNamespaceUse` records a clause only when a child kind is `qualified_name`. Runtime probe:

| Written use                         | AST name node    | Extracted import?      |
| ----------------------------------- | ---------------- | ---------------------- |
| `use Other\Ns\Missing as Parent;`   | `qualified_name` | yes                    |
| `use \Parent;`                      | `qualified_name` | yes                    |
| `use Parent;`                       | `name`           | **no** (`imports: []`) |
| `use Parent as P;`                  | `name`           | **no**                 |
| `use Other\Ns\{Missing as Parent};` | grouped `name`   | **no**                 |
| `use function Other\Ns\Parent;`     | `qualified_name` | yes, as `Named`        |
| `use const Other\Ns\Parent;`        | `qualified_name` | yes, as `Named`        |

Probe of hierarchy with unique `App\Demo\Parent` plus `use Parent;` and `class Child extends Parent`: `EXTENDS` targeted `App\Demo\Parent` with `reason: 'php-same-namespace'`. Same fallthrough occurred when no global `Parent` existed. Grouped `use Other\Ns\{Missing as Parent}` also fell through to `App\Demo\Parent`.

Fallback metadata from `hierarchyClauseMetadata` carries `precedence`, optional `sourceRange`, and `reason`. It does not set `importProvenance`. Non-compact `addRelations` projects `sourceRange` into hierarchy facts even without import provenance. Compact sessions still record `extends:0` / `implements:0` / `trait:0` steps from child, parent, kind, and precedence.

Hydration always stores compact analysis, including when `file.namespace` is absent. Qualified-name fill stays behind `if (file.namespace)`. `findSymbolByQualifiedName('Parent')` stays undefined for a namespace-less parent.

Candidate cache: built once per session under `php-hierarchy-candidate-groups`; skips `category === 'test'`; keeps top-level `Class`/`Interface`/`Enum`/`Type`; no clause-kind filter; workspace-keyed; empty namespace uses surface `''`.

## Discrepancies

### D1 — Simple `use Parent;` does not occupy unqualified step 1

- **Severity:** high
- **Spec vs code:** Merged requirement 12: “A matching `use` import is the written import of that local name. The adapter MUST treat that import as occupying step 1 even when the import target is unresolved. An unresolved matching `use` MUST NOT fall through to unique same-surface lookup.” Requirement 5: “The adapter SHALL extract namespace declarations and supported class-like `use X as Y` imports.” Code: `extractNamespaceUse` continues unless a child is `qualified_name` (`php-language-adapter.ts` 3541–3554). `use Parent;` is a `namespace_use_clause` whose only named child is `name`. Probe: `analyzeFile` returned `imports: []`; `extends Parent` then emitted same-namespace fallback to `App\Demo\Parent`.
- **Evidence:** `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:3531-3554`; runtime probe of `use Parent;` + unique same-namespace `Parent`; `resolveWrittenType` occupancy at 2746–2756 only sees extracted `analysis.imports`.
- **Interpretations:**
  - Implementation bug: `use Parent;` is a written class-like import of local name `Parent`. PHP binds `Parent` to the global class. Skipping extraction lets unique same-surface lookup emit the wrong `EXTENDS`.
  - Spec drift: requirement 5’s `use X as Y` wording and existing tests only exercise qualified specifiers (`use App\Models\User`). If “supported” meant only `qualified_name` clauses, the extractor matches historical behaviour, and requirement 12’s “written import of that local name” would need to say so.

### D2 — Grouped class-like uses are not extracted, so they cannot occupy step 1

- **Severity:** high
- **Spec vs code:** Same occupancy rule as D1. `extractNamespaceUse` iterates only direct children of `namespace_use_declaration` and requires `namespace_use_clause`. Grouped syntax `use Other\Ns\{Missing as Parent};` nests clauses under `namespace_use_group`. Probe: `imports: []`; unique `App\Demo\Parent` still received fallback `EXTENDS`.
- **Evidence:** `php-language-adapter.ts:3532-3534`; runtime probe of grouped unresolved `Parent`.
- **Interpretations:**
  - Implementation bug: grouped `use` is a written import of local name `Parent` and must occupy step 1.
  - Spec drift: grouped uses were never part of the adapter’s extracted import surface; requirement 12 assumed `analysis.imports` already contained every matching class-like use.

### D3 — Docs say fallback runs after an unresolved matching `use`

- **Severity:** high
- **Spec vs code/docs:** Spec: unresolved matching `use` MUST NOT fall through. `docs/code-graph/index.md` 397–399: “That fallback runs after a matching `use` import miss, including an unresolved matching `use`, and after a same-file declaration miss.” That sentence describes fallthrough. `docs/code-graph/language-adapters.md` 318 points at that section and does not correct the occupancy rule. Design “Documentation” and task 8.9 used the same “including an unresolved matching `use`” phrasing.
- **Evidence:** `docs/code-graph/index.md:397-399`; `docs/code-graph/language-adapters.md:318`; merged spec requirement 12 occupancy paragraphs.
- **Interpretations:**
  - Documentation bug / stale follow-up wording: docs describe a miss that still falls through, which the spec forbids.
  - Spec drift: if product intent were “unresolved use is a miss, then fallback”, the spec’s MUST NOT sentence would be the stale artifact. Current `resolveWrittenType` already stops for extracted qualified unresolved uses, so code agrees with the spec MUST NOT, not with the docs sentence.

### D4 — `use function` / `use const` occupy class-hierarchy step 1

- **Severity:** medium
- **Spec vs code:** Requirement 5 speaks of class-like `use`. Requirement 12: matching `use` is the written import of that local name. Design: “Function and const uses are not named class-like imports and do not occupy this step.” Code records function/const uses as `ImportDeclarationKind.Named`. Probe: `use function Other\Ns\Parent;` and `use const Other\Ns\Parent;` both suppressed fallback `EXTENDS` to unique `App\Demo\Parent`.
- **Evidence:** `extractNamespaceUse` 3531–3564; `resolveWrittenType` 2746–2756; runtime probes.
- **Interpretations:**
  - Implementation bug relative to design and class-like import wording: function/const imports do not bind class names in PHP, so they should not occupy hierarchy step 1.
  - Spec drift / literal reading of requirement 12: any written import of that local name occupies step 1, including function/const uses that happen to share the class short name.

### D5 — Qualified-path hierarchy is labeled import provenance without a `use`

- **Severity:** low
- **Spec vs code:** Requirement 2 requires imported `extends`/`implements`/trait targets to carry resolution provenance. Requirement 12 requires fallback edges not to set import provenance kind `import`. Probe: `class Child extends \A\Base` resolved on the qualified path and `hierarchyClauseMetadata` wrote `importProvenance.kind: 'import'` because `importedId === targetId`. Design table treats qualified-path hits as `importedId`.
- **Evidence:** runtime probe of `extends \A\Base`; `hierarchyClauseMetadata` 2662–2669; `resolveWrittenType` 2787–2806.
- **Interpretations:**
  - Baseline implementation choice: any proven qualified target reuses imported metadata, even with no `use`.
  - Spec ambiguity: “imported” may mean a `use` import only; then FQCN/`Other\Base` edges should not carry `importProvenance.kind: 'import'`. This predates the fallback path and is not required to change for unique same-surface fallback.

### D6 — Prepare-once Composer reads are not asserted as a single read/parse

- **Severity:** low
- **Spec vs code:** Requirement 5: `prepare` SHALL read the chosen `composer.json` exactly once per call from a single JSON parse. `findPackageManifest` reads and `inspectComposerManifest` parses once per discovered candidate; `readComposerManifest` caches by `codeRoot`. Tests delete the manifest after `prepare` and check the PSR-4 map, but they do not count reads/parses. “Nameless Composer fallback is also read and parsed once” has no dedicated PHP test.
- **Evidence:** `find-manifest-field.ts:93-107`; `php-language-adapter.ts:4016-4070`; `php-language-adapter.spec.ts:4209-4241`.
- **Interpretations:**
  - Coverage/observability gap: implementation likely satisfies single-read, tests do not prove the count.
  - Spec over-constraint: behavioural prepare/resolve tests may be the intended contract, with exact I/O counts left implicit.

## Test Coverage

Verify scenarios: **100**. Requirement 12’s 23 scenarios each have a matching test in `unqualified and global hierarchy resolution`, plus indexer `OVERRIDES`, incremental namespace-less hydration, and session hydration.

| Scenario (requirement 12)                                | Coverage | Test                                                                                                                                                                                                   |
| -------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unique same-namespace parent without `use`               | covered  | `given a unique same-namespace parent, when the child extends it without use...` asserts `EXTENDS`, no import provenance, `php-same-namespace`, precedence, `sourceRange`, non-compact hierarchy facts |
| Unique same-namespace implements and trait use           | covered  | implements/trait case asserts precedence, `sourceRange`, no import provenance, hierarchy facts                                                                                                         |
| Implements and trait use of another class-like kind      | covered  | class `Contract` / class `Loggable`                                                                                                                                                                    |
| Unique enum candidate                                    | covered  | `Child extends Status`                                                                                                                                                                                 |
| Unique global parent, both files without namespace       | covered  | global surface + metadata                                                                                                                                                                              |
| Leading-backslash global name from namespaced caller     | covered  | `extends \Parent`; `findSymbolByQualifiedName('Parent')` is undefined                                                                                                                                  |
| Leading-backslash ignores `use` alias                    | covered  | `use Other\Ns\Parent` + `extends \Parent`                                                                                                                                                              |
| Namespace-less same-file `\Parent`                       | covered  | exactly one `EXTENDS` to same-file `Parent`                                                                                                                                                            |
| Namespaced same-file `Parent` does not satisfy `\Parent` | covered  | targets global `Parent`                                                                                                                                                                                |
| Ambiguous same-surface names                             | covered  | namespaced, global, and `\Parent`                                                                                                                                                                      |
| Zero candidates                                          | covered  | `extends Missing`                                                                                                                                                                                      |
| `use` import wins                                        | covered  | imported `Other\Ns\Parent`; import provenance present                                                                                                                                                  |
| Unresolved matching `use` suppresses fallback            | partial  | covers `use Other\Ns\Missing as Parent;` only; does not cover `use Parent;` or grouped uses                                                                                                            |
| Same-file declaration keeps type map                     | covered  | exactly one edge                                                                                                                                                                                       |
| Relative qualified name stays on qualified path          | covered  | `Other\Base` does not fall back to decoy `Base`                                                                                                                                                        |
| Nested leading-backslash `\A\Base`                       | partial  | older `hierarchy targets keep their written spelling` resolves `\A\Base`; new describe does not restate “no simple-name fallback”                                                                      |
| Function homonym                                         | covered  | class `Helper` wins over function `Helper`                                                                                                                                                             |
| Test-category exclusion                                  | covered  | production caller skips test `Parent`; test caller may resolve non-test `Parent`                                                                                                                       |
| Same namespace in another workspace                      | covered  | `ws-b` child does not target `ws-a`                                                                                                                                                                    |
| `\Parent` in another workspace                           | covered  | `ws-b` `extends \Parent` does not target `ws-a` global `Parent`                                                                                                                                        |
| Fallback hierarchy derives cross-file overrides          | covered  | `index-code-graph.spec.ts` asserts `getExtendedTargets` and `getOverriddenTargets`                                                                                                                     |
| Hydrated parent with compact analysis                    | covered  | namespaced and namespace-less hydrated parents                                                                                                                                                         |
| Incremental index hydrates namespace-less parent         | covered  | child-only change; `getExtendedTargets` still hits hydrated global `Parent`                                                                                                                            |
| Compact indexing records fallback step                   | covered  | same-namespace and `\Parent` compact `getResolutionSteps()`                                                                                                                                            |

Requirement 16:

| Scenario                                                                   | Coverage                                                                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| One-pass AST + cached namespace groups                                     | covered by existing single-pass/performance test (`php-namespace-symbol-groups` reused on second `buildRelations`) |
| Hierarchy candidate groups cached once and include global/hydrated surface | covered                                                                                                            |

Other requirements: existing PHP adapter, Composer, package-import, conformance, parser-resource, and contract tests cover the remaining scenarios at the behavioural level. Gaps that remain are listed below.

Checks requested by the auditor brief:

1. Unresolved matching named `use` occupies step 1 for extracted qualified uses (`use Other\Ns\Missing as Parent`). Simple/grouped uses never enter `analysis.imports`, so they do not occupy step 1.
2. `\Parent` does not consult `use` aliases; same-file lookup only when the caller has no namespace; lookup is same-workspace global surface only. Covered by tests and `resolveWrittenType`.
3. Fallback metadata never sets `importProvenance.kind: 'import'`; carries precedence and `sourceRange` when the parser recorded the clause. Covered.
4. Traits are class-like via `SymbolKind.Type`; `lookupUniqueHierarchyCandidate` has no clause-kind filter. Covered by class-named `implements` / trait-use test.
5. Test-category files are skipped in `getOrBuildHierarchyCandidateGroups`. Covered.
6. Hydration stores compact analysis with no namespace; qualified-name map does not store simple `Parent`. Covered.
7. Docs currently say fallback runs after a matching `use` import miss, including an unresolved matching `use`. That contradicts the spec MUST NOT fall through (D3).
8. `extractNamespaceUse` records only `qualified_name` clauses. Simple `use Parent;` is **not** extracted, so it does **not** occupy step 1 (D1). Spec text says matching `use` is the written import of that local name.
9. Relative `Other\Base` and nested `\A\Base` stay on the qualified path. Covered.
10. Cross-file `OVERRIDES` from fallback `EXTENDS` are derived by the existing indexer path. Covered.

## Missing Tests

1. Simple unresolved `use Parent;` (and `use Parent as Parent`) must occupy step 1 and emit no same-surface `EXTENDS`.
2. Grouped unresolved `use Other\Ns\{Missing as Parent}` must occupy step 1.
3. Extraction tests for simple and grouped class-like `use` declarations (`analysis.imports` contains the local name).
4. `use function` / `use const` whose local name equals a hierarchy short name: assert whether they occupy step 1.
5. Nested `\A\Base` in the new hierarchy describe: unique other-surface `Base` must not be chosen by simple-name fallback.
6. `prepare` / nameless-fallback “read and parse exactly once” with a read/parse counter.
7. PHP-specific “analysis throws after parse still releases parserResources” (generic indexer throw test exists; PHP adapter test only covers the success registration path).

## Spec Dependency Chain notes

Declared dependencies of the merged spec:

- `code-graph:language-adapter` — parser-resource registration, adapter phases, capability contract. PHP `analyzeFile` registers `session.parserResources` immediately after parse.
- `code-graph:symbol-model` — logical symbols, owners, hierarchy evidence. Fallback facts reuse `addRelations` projection of `sourceRange` without requiring import provenance.
- `code-graph:workspace-integration` — workspace boundaries. `\Parent` stays a same-workspace global simple name; design explicitly does not treat it as any-workspace FQN identity.
- `code-graph:graph-path-identity` — portable require/include and loader paths. Unchanged by this hierarchy work.

The archived workspace copy `specs/code-graph/php-language-adapter/spec.md` does not yet contain requirement 12 or the hierarchy-candidate cache bullet; this audit used the merged change preview. `graph impact --spec code-graph:php-language-adapter` reports no dependent specs.

Hydration of namespace-less files lives in `InMemoryIndexSession`, which is indexer/session behaviour consumed by this adapter spec. Compact session copies of other files drop `imports` and PHP `typeInfos`; Pass 2 of the current file uses staged analysis that still includes `imports` and `parserState`, so occupancy for extracted uses still works on the indexer path.

## Summary counts

- requirements: 16
- implemented: 13
- partial: 3
- missing: 0
- discrepancies: 6
- missing tests: 7
