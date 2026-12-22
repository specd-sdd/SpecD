# Specs compliance report

- **Mode:** change
- **Change:** `graph-flows-03b-php-unqualified-hierarchy`
- **Timestamp:** 20261221-185951
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`
- **Graph at verification:** current (`state: current`, `lastIndexedAt: 2026-12-21T17:16:37.806Z`, `lastIndexedRef: e66e68fb1`)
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
- `default:_global/error-handling-conventions`
- `default:_global/logging`
- `default:_global/cross-platform`
- `default:_global/continuous-integration`

## Aggregated counts

| Batch                              | Requirements / checked | Implemented / conformant | Partial | Missing impl | Discrepancies | Missing tests |
| ---------------------------------- | ---------------------: | -----------------------: | ------: | -----------: | ------------: | ------------: |
| Change spec `php-language-adapter` |                     16 |                       13 |       3 |            0 |             6 |             7 |
| Dependency specs                   |                     80 |                       74 |       6 |            0 |             9 |            12 |
| Global specs (scoped)              |                     69 |                       47 |       9 |            0 |            11 |             0 |
| **Total**                          |                **165** |                  **134** |  **18** |        **0** |        **26** |        **19** |

No requirement was scored as a confirmed missing implementation.

## Highest-priority review items

1. Simple `use Parent;` and grouped `use Other\Ns\{Missing as Parent};` are not extracted by `extractNamespaceUse`, so they never occupy unqualified step 1. Independent probe: unique `App\Demo\Parent` still received fallback `EXTENDS` with `reason: php-same-namespace`. Qualified `use Other\Ns\Missing as Parent;` correctly suppresses fallback.
2. `docs/code-graph/index.md` still says fallback runs after a matching `use` import miss, including an unresolved matching `use`. The merged spec, `resolveWrittenType` for extracted qualified uses, and the suppression test forbid that fallthrough.
3. `use function` / `use const` are recorded as named imports and currently occupy class-hierarchy step 1.
4. Workspace-integration any-workspace PHP FQN identity and uniqueness prohibition remain in tension with same-workspace `\Parent` / unique hierarchy candidates, unless those sentences are read as import-only / namespaced-FQN-only.
5. Trait fallback still emits `USES_TYPE` with `hierarchyKind: 'trait'`. Compact production sessions omit in-memory hierarchy facts and keep resolution steps. PSR-4 `path.resolve` and a non-workspace-keyed qualified-name map remain pre-existing / out of change scope.
6. Previously flagged follow-ups that are now closed on current files: qualified unresolved matching `use` occupancy, implements/trait fallback metadata, global/`\Parent` sourceRange, enum candidate, same-file `\Parent` namespace cases, compact `\Parent` steps, incremental namespace-less hydration, and the language-adapters pointer.

## Independent confirmation

Runtime probe against `packages/code-graph/dist/index.js`:

| Child clause                        | Extracted imports         | Fallback `EXTENDS` to `App\Demo\Parent` |
| ----------------------------------- | ------------------------- | --------------------------------------- |
| `use Other\Ns\Missing as Parent;`   | yes (`localName: Parent`) | no                                      |
| `use Parent;`                       | no                        | yes (`php-same-namespace`)              |
| `use Other\Ns\{Missing as Parent};` | no                        | yes (`php-same-namespace`)              |
| `use function Other\Ns\Parent;`     | yes (`localName: Parent`) | no                                      |

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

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

---

# Partial audit: code-graph dependency specs

**Change:** `graph-flows-03b-php-unqualified-hierarchy`  
**Mode:** change audit of dependency specs (not in the change)  
**Specs audited:** `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`  
**Change spec checked for contradiction:** merged `code-graph:php-language-adapter` via `changes spec-preview`  
**CLI:** `node packages/cli/dist/index.js`  
**Audit time:** 2026-12-21

Neither spec nor code is treated as source of truth. Each discrepancy lists both interpretations.

Focus: whether the change’s PHP hierarchy fallback (unqualified names, `\Parent`, same-workspace uniqueness, hydration of namespace-less files, fallback not treated as import provenance) conforms to or contradicts these dependency specs, and whether current implementation violates workspace isolation, hierarchy relation vocabulary, parser resources, or path identity.

---

## Graph freshness

`graph stats --format toon` at audit start:

- `stale: false`
- `state: current`
- `contentFresh: true`
- `fingerprintMismatch: false`
- `generationCurrent: true`
- `knownStaleSinceLastIndex: false`
- `lastIndexedAt: 2026-12-21T17:16:37.806Z`
- `lastIndexedRef` / `currentRef`: `e66e68fb1`
- `coverageCompleteness: complete-with-warnings` (`file-too-large`, 3 files)
- All 16 workspaces reported `state: current`, `VCS_UNMODIFIED`

Re-index was not required. Graph search and impact resolved the PHP hierarchy, hydration, compact-session, and path-identity symbols used below.

---

## 1. `code-graph:language-adapter`

### Requirements Summary

40 requirements. Shared adapter port, facets, full-file analysis, parser-resource registration, import/qualified-name resolution, hierarchy extraction, hierarchy evidence, capability truthfulness, and built-in adapter specialization.

Change-relevant contracts:

- **Hierarchy extraction:** emit `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` when the target is resolvable; unresolvable targets are dropped; inheritance-adjacent constructs MAY normalize into those three types, otherwise MUST be dropped rather than adding a new relation type.
- **Hierarchy evidence consistency:** `hierarchy: true` requires shared hierarchy facts and ordered provenance steps consistent with persisted `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`. Empty output for supported resolvable hierarchy is a capability violation.
- **Parser-owned resource registration:** PHP SHALL register the parse result in `session.parserResources` immediately after parse and before traversal.
- **Import specifier resolution:** Pass 2 uses shared session lookups; PHP MUST use common file/symbol lookups; Pass 2 MUST NOT probe the filesystem.
- **Qualified-name resolution facet:** `build` / `resolveToPath` from prepared metadata.
- **Built-in adapter specialization:** a specific adapter spec MAY be stricter than this general contract and MUST NOT weaken shared safety or determinism.
- **Call resolution:** multi-file namespace free calls MAY use a unique package-level candidate; zero or many candidates yield no edge.
- **Adding a language adapter:** a _new_ language MUST NOT require indexer/session/resolver/store changes.

### Implementation Status

| Requirement                                                 | Status      | Notes                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LanguageAdapter interface                                   | implemented | `PhpLanguageAdapter` implements the required core.                                                                                                                                                                                                                                                                                                                        |
| Adapter facet model                                         | implemented | PHP exposes package and qualified-name facets.                                                                                                                                                                                                                                                                                                                            |
| Package resolution facet                                    | implemented | Composer `packageResolution` present.                                                                                                                                                                                                                                                                                                                                     |
| Relative import resolution facet                            | implemented | PHP relative/require path uses session lookups.                                                                                                                                                                                                                                                                                                                           |
| Qualified-name resolution facet                             | implemented | PHP `qualifiedNameResolution.build` / `resolveToPath`.                                                                                                                                                                                                                                                                                                                    |
| Symbol reference syntax facet                               | implemented | Present on built-in adapters.                                                                                                                                                                                                                                                                                                                                             |
| Re-export linking facet                                     | implemented | PHP publishes no public re-export bindings, matching the PHP spec.                                                                                                                                                                                                                                                                                                        |
| Package import resolution context                           | implemented | Shared helpers used by `resolveImports`.                                                                                                                                                                                                                                                                                                                                  |
| Full-file analysis contract                                 | implemented | `analyzeFile` returns one draft.                                                                                                                                                                                                                                                                                                                                          |
| Parser-owned resource registration                          | implemented | `analyzeFile` registers `sgRoot` in `session.parserResources` immediately after parse (`php-language-adapter.ts` 1759–1762). Test at `php-language-adapter.spec.ts` 4935–4950.                                                                                                                                                                                            |
| Parser-authoritative structural fact extraction             | implemented | Tree-sitter/ast-grep extraction.                                                                                                                                                                                                                                                                                                                                          |
| Unified built-in adapter migration                          | implemented | Built-in adapters share the port.                                                                                                                                                                                                                                                                                                                                         |
| Language detection                                          | implemented | Extension map via adapter registry.                                                                                                                                                                                                                                                                                                                                       |
| Import declaration extraction                               | implemented | PHP `use` / file-only imports extracted.                                                                                                                                                                                                                                                                                                                                  |
| Call resolution                                             | implemented | Deterministic call facts; unresolved dropped.                                                                                                                                                                                                                                                                                                                             |
| Qualified reference resolution                              | implemented | Shared helper path; PHP uses namespace facts separately.                                                                                                                                                                                                                                                                                                                  |
| Semantic caller containment                                 | implemented | Innermost caller rules.                                                                                                                                                                                                                                                                                                                                                   |
| Scoped binding fact extraction                              | implemented | Binding facts emitted in Pass 1.                                                                                                                                                                                                                                                                                                                                          |
| Built-in multi-language dependency coverage                 | implemented | TS/JS/Python/Go/PHP adapters registered.                                                                                                                                                                                                                                                                                                                                  |
| Detectable dependency boundary                              | implemented | No project-code execution.                                                                                                                                                                                                                                                                                                                                                |
| Hierarchy extraction                                        | partial     | `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` emitted when resolvable. Trait use is persisted as `USES_TYPE` with `hierarchyKind: 'trait'`. This change extends that mapping to unqualified/global fallback. See D4.                                                                                                                                                                 |
| Package identity extraction                                 | implemented | Composer identity.                                                                                                                                                                                                                                                                                                                                                        |
| Import specifier resolution                                 | implemented | Pass 2 uses session lookups. PSR-4 prepare still uses `path.resolve` then `canonical`/`toPortableGraphPath` (`php-language-adapter.ts` 1572, 1584). That is prepare-time path identity, recorded under D7, not a Pass 2 filesystem probe.                                                                                                                                 |
| Tree-sitter query patterns                                  | implemented | Adapter-owned queries.                                                                                                                                                                                                                                                                                                                                                    |
| Adapter registry                                            | implemented | Registry resolves adapters by extension.                                                                                                                                                                                                                                                                                                                                  |
| Resolver capability declaration                             | implemented | PHP advertises `hierarchy: true` (`capabilities()` 1680–1688).                                                                                                                                                                                                                                                                                                            |
| Built-in adapter specialization                             | implemented | PHP spec is the language-specific contract. Merged PHP fallback is stricter (same-workspace) than any-workspace FQN import lookup.                                                                                                                                                                                                                                        |
| Logical declaring-owner facts                               | implemented | PHP logical owners emitted.                                                                                                                                                                                                                                                                                                                                               |
| Member semantics and declaration parent                     | implemented | Adapter emits `parentId`.                                                                                                                                                                                                                                                                                                                                                 |
| Human reference parse and render                            | implemented | Adapter syntax facet.                                                                                                                                                                                                                                                                                                                                                     |
| Re-export public bindings                                   | implemented | PHP does not invent module re-exports.                                                                                                                                                                                                                                                                                                                                    |
| Hierarchy evidence consistency                              | partial     | Non-compact sessions record facts/steps from Pass 2 `addRelations`, including fallback `EXTENDS`. Production indexer uses `compactMemory: true` (`index-code-graph.ts` 1103), which omits in-memory `HierarchyFact` objects and still records steps. Pre-existing compact design; indexer spec requires compact mode not to retain hierarchy copies beyond steps. See D5. |
| Complete symbol source ranges                               | implemented | Ranges on extracted symbols.                                                                                                                                                                                                                                                                                                                                              |
| Declaration classification policy                           | implemented | Adapter declaration policy.                                                                                                                                                                                                                                                                                                                                               |
| Cross-language semantic conformance suite                   | implemented | `packages/code-graph/test/infrastructure/tree-sitter/language-adapter-conformance.spec.ts` exists.                                                                                                                                                                                                                                                                        |
| Adding a language adapter                                   | implemented | New language still adapter-only in the general rule. This change also edits `InMemoryIndexSession.hydratePersistedFile`; that is a follow-up to an existing language, not a new adapter. See D8.                                                                                                                                                                          |
| Bounded per-file structural analysis                        | implemented | PHP member classification is bounded. Hierarchy candidate groups are cached once per session.                                                                                                                                                                                                                                                                             |
| File description and comment cleaning                       | implemented | PHPDoc cleaning.                                                                                                                                                                                                                                                                                                                                                          |
| Symbol contract extraction                                  | implemented | PHP contracts.                                                                                                                                                                                                                                                                                                                                                            |
| Return principal, throw, and call-initialized binding facts | implemented | PHP return/throw facts.                                                                                                                                                                                                                                                                                                                                                   |

**Change conformance (hierarchy fallback, current files):**

- Unqualified `Parent`: `resolveWrittenType` uses a written matching named `use` (even if unresolved), then same-file `infoByName`, then unique same-workspace surface candidate (`php-language-adapter.ts` 2745–2784). Matches language-adapter “resolvable type → emit; otherwise drop”.
- Unresolved matching `use` returns empty fallback (`2752–2756`). Test: `php-language-adapter.spec.ts` 3161–3173.
- `\Parent`: leading-backslash simple name uses global surface, skips `use` alias, same-file only if caller is global (`2725–2742`). Not sent through `findSymbolByQualifiedName`.
- Relative `Other\Base` and nested `\A\Base` stay on the qualified path (`2787–2806`). Tests at `php-language-adapter.spec.ts` 3225–3256 and 3902–3914.
- Fallback metadata from `hierarchyClauseMetadata` does not call `createImportedHierarchyMetadata` (`2671–2686`). Import provenance remains reserved for proven imports.
- Candidate cache iterates `session.getAllFilePaths()`, skips tests, keys by workspace, includes the global surface (`2332–2376`). One build per session.
- Zero or many candidates: `lookupUniqueHierarchyCandidate` returns undefined (`2388–2399`).
- Parser resources: registration happens before AST traversal.

### Discrepancies

**D4. Trait use persisted as `USES_TYPE` vs hierarchy extraction vocabulary**

- **Origin:** pre-existing mapping; **introduced-by-this-change** extension of that mapping to unqualified and `\Parent` fallback. Change design lists “Changing trait `USES_TYPE` mapping” as a non-goal.
- **Spec (language-adapter Hierarchy extraction):** MAY normalize inheritance-adjacent constructs into `EXTENDS`, `IMPLEMENTS`, or `OVERRIDES`; constructs that cannot be normalized without distortion MUST be dropped rather than introducing a new base relation type. Hierarchy evidence consistency names `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`. Verify scenario: “the emitted relation uses one of `EXTENDS`, `IMPLEMENTS`, or `OVERRIDES`”.
- **Spec (merged PHP):** trait-use composition SHALL be extracted; fallback implements / trait use emit `IMPLEMENTS` and trait `USES_TYPE`.
- **Code:** `extractHierarchyRelationsFromState` emits `RelationType.UsesType` for traits (`2601–2629`). `addRelations` treats `USES_TYPE` + `hierarchyKind: 'trait'` as hierarchy kind `trait` (`in-memory-index-session.ts` 722–728). `HierarchyFact.kind` is an open `string`. `SYMBOL_TRAVERSAL_RELATION_TYPES` includes `USES_TYPE` as a dependency type, not as a hierarchy type (`relation-type.ts` 39–44). Cross-file `OVERRIDES` collect only `EXTENDS` and `IMPLEMENTS` (`index-code-graph.ts` 2426–2429). `ResolveSymbolReference` walks persisted resolution steps, including `trait:N` steps when those steps were recorded.
- **Interpretation A (spec drift / PHP specialization):** trait use is composition, not classical inheritance. Mapping it to existing `USES_TYPE` avoids a new relation type and keeps impact traversal, because `USES_TYPE` is already in dependency/traversal sets. PHP spec is allowed to be stricter/more specific.
- **Interpretation B (implementation / PHP-spec bug):** language-adapter required normalization into the three hierarchy types or omission. Trait `USES_TYPE` is a hierarchy-adjacent edge outside that vocabulary, and this change adds more such edges via fallback. Hierarchy evidence consistency still talks only about `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`.

**D5. Compact sessions omit shared hierarchy facts**

- **Origin:** pre-existing compact-memory design; this change’s PHP spec now states compact indexing still records the hierarchy resolution step.
- **Spec (language-adapter):** adapter advertising `hierarchy: true` SHALL emit shared hierarchy facts **and** ordered provenance steps. Empty hierarchy/provenance output for supported resolvable hierarchy is a capability violation.
- **Spec (indexer, adjacent):** compact `IndexCodeGraph` MUST NOT accumulate write-only relation or hierarchy copies beyond the resolution steps required for semantic resolution.
- **Code:** production `IndexCodeGraph` constructs `new InMemoryIndexSession({ compactMemory: true })`. `addRelations` stores `HierarchyFact` only when `compactMemory` is false (`713–752`) and still records a resolution step. Pass 1 PHP hierarchy descriptors only bind same-file unqualified names (`2006–2044`); cross-file imported and fallback parents are completed in Pass 2. `ResolveSymbolReference` traverses persisted steps, not in-memory `HierarchyFact`. Compact fallback tests now assert `getResolutionSteps()` for both same-namespace `extends Parent` (`3363–3387`) and namespaced `extends \Parent` (`3390–3410`).
- **Interpretation A:** language-adapter requires in-memory facts for the generic resolver during indexing; compact production violates that for every PHP hierarchy edge, including the new fallback edges.
- **Interpretation B:** persisted relations plus resolution steps are the durable evidence; compact omission is a memory optimization required by the indexer spec. The merged PHP spec explicitly allows compact proof via steps, which is a language-specific tightening of verification, not a silent drop of persisted `EXTENDS`.

**D8. Shared session hydration change vs “adding a language MUST NOT change the index session”**

- **Origin:** introduced-by-this-change (`hydratePersistedFile` always stores compact analysis).
- **Spec:** adding a **new** language MUST NOT require indexer/session changes.
- **Code:** hydration now always `analyses.set(...)`, including namespace-less files (`in-memory-index-session.ts` 308–323). Qualified-name fill remains behind `if (file.namespace)` (`325–334`).
- **Interpretation A:** the rule applies to adding a language, not to fixing PHP incremental hierarchy. The session change is language-agnostic and keeps the qualified-name map unchanged.
- **Interpretation B:** observable session behaviour changed for every hydrated file, including non-PHP files; a general session contract moved to serve one adapter.

**D9. Pass 1 hierarchy facts omit cross-file and `\Parent` parents**

- **Origin:** pre-existing Pass 1 same-file descriptors; this change completes fallback in Pass 2. Change design lists rewriting Pass 1 hierarchy descriptors as a non-goal.
- **Spec (Full-file analysis / hierarchy):** analysis facts should be sufficient for later relation building; hierarchy facts describe proven parent owners.
- **Code:** Pass 1 skips any parent name containing `\` and only binds same-file simple names (`2006–2044`). Pass 2 `addRelations` rebuilds facts/steps from emitted relations on non-compact sessions.
- **Interpretation A:** Pass 1 empty hierarchy for resolvable cross-file/`\Parent` syntax is incomplete evidence until Pass 2.
- **Interpretation B:** Pass 1 cannot see other files’ declarations; Pass 2 is the correct completion point. Merged PHP spec and design keep this split.

### Test Coverage

- Hierarchy extraction scenarios (class `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`, unresolvable drop) are covered by adapter tests, including the `unqualified and global hierarchy resolution` block (`php-language-adapter.spec.ts` 2765–3515).
- Fallback `EXTENDS` asserts non-import metadata, `precedence`, `sourceRange`, and non-compact `getHierarchyFacts()` (`2842–2881`).
- Implements and trait fallback now assert precedence, source range, absent import provenance, and non-compact facts of kind `implements` / `trait` (`2883–2953`).
- Compact fallback records `getResolutionSteps()` for same-namespace `extends Parent` (`3363–3387`) and for `extends \Parent` (`3390–3410`).
- Parser-resource registration is covered (`4935–4950`).
- Qualified-name facet scenarios are covered by PHP adapter tests (`qualifiedNameResolution.build` / PSR-4 `resolveToPath`).
- Import specifier “session lookups, no full symbol scan” is covered by existing PHP import tests.
- Conformance suite file exists.

### Missing Tests

- Language-adapter verify has no scenario for PHP unqualified / `\Parent` hierarchy fallback; coverage lives only in the PHP adapter tests.
- No language-adapter or indexer test asserts that compact production indexing still satisfies “emit shared hierarchy facts” for fallback edges (steps are asserted in adapter unit tests; in-memory facts are omitted by design).
- Compact memory-bounds test asserts that `addRelations` does not retain the write-only relation list (`index-memory-bounds.spec.ts` 125–129) and does not assert hierarchy-fact omission versus step retention for PHP fallback.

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
- **Code:** always stores compact analysis; fills the map only when `file.namespace` is truthy. Tests: `in-memory-index-session.spec.ts` 24–73 (namespaced hydration fills the map) and 76–97 (namespace-less hydration stores analysis and leaves `Parent` off the map).
- **Interpretation A (tension):** “still contributes its qualified names” can be read as requiring hydrated files to remain lookup-able by name after incremental restore. A global PHP class `Parent` then has no map entry, so any consumer of `findSymbolByQualifiedName('Parent')` still misses it. The new hydration path makes analysis available without making the simple name a qualified identity.
- **Interpretation B (consistent):** a namespace-less file has no qualified names under the File-node construction rule (`namespace` + separator + name). Contributing qualified names applies only when `namespace` is present. Keeping `Parent` off the map preserves the pre-existing identity of the qualified-name map and matches the merged PHP requirement.

**D4 (symbol-model face).** Hierarchy relation semantics list `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` and allow adapters to normalize inheritance-adjacent constructs into **these** relations. Trait `USES_TYPE` is a type-reference relation. Same two interpretations as D4 under language-adapter. `USES_TYPE` is already in the closed relation set, so this is not a new relation type. Traversal of trait composition depends on `USES_TYPE` being in `SYMBOL_TRAVERSAL_RELATION_TYPES` as a dependency edge, not as hierarchy. Verify scenario “Inheritance-adjacent construct that maps cleanly is normalized” expects one of the three hierarchy types.

**D9 (symbol-model face).** File analysis / hierarchy facts: Pass 1 descriptors remain same-file only. Same two interpretations as D9 under language-adapter.

### Test Coverage

- File namespace optional/paired: `file-node.spec.ts` (symbol-model verify scenario).
- Hydrated namespaced qualified-name fill, including test-file isolation: `in-memory-index-session.spec.ts` 24–73.
- Hydrated namespace-less analysis without map fill: `in-memory-index-session.spec.ts` 76–97.
- Hierarchy `EXTENDS` fact pairing: imported-hierarchy provenance test and fallback same-namespace / implements / trait tests.
- Relation type closed set / shared arrays: existing symbol-model tests.
- Incremental indexer hydration of a namespace-less parent for `class Child extends Parent`: `index-code-graph-incremental.spec.ts` 549–584.

### Missing Tests

- Symbol-model verify “File namespace is optional and paired” does not assert hydration of a namespace-less file or that the qualified-name map stays empty for `Parent`. That assertion exists only in the session test.
- No symbol-model test that trait `USES_TYPE` is or is not a hierarchy relation for traversal/overrides.
- Incremental indexer test covers namespace-less `extends Parent` and does not cover a namespaced child `extends \Parent` against a hydrated global parent. The PHP verify scenario lists both spellings.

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

| Requirement                                       | Status      | Notes                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FileNode path and workspace semantics             | implemented | Workspace-prefixed paths. Hierarchy cache uses `splitWorkspaceIdentity(filePath)?.workspace`.                                                                                                                                                                                                             |
| Drive letters are not workspace names             | implemented | `splitWorkspaceIdentity` returns null for drive-letter paths.                                                                                                                                                                                                                                             |
| SymbolNode ID includes workspace                  | implemented | Ids start with workspace-prefixed `filePath`.                                                                                                                                                                                                                                                             |
| SpecNode workspace field                          | implemented | Spec workspace stored.                                                                                                                                                                                                                                                                                    |
| File discovery from codeRoot                      | implemented | Per-workspace discovery.                                                                                                                                                                                                                                                                                  |
| Project-relative file lookup                      | implemented | `projectRelativePath` denormalized.                                                                                                                                                                                                                                                                       |
| Workspace ownership is decided by discovery rules | implemented | Candidate/owner discovery.                                                                                                                                                                                                                                                                                |
| Spec resolution via SpecRepository                | implemented | Indexer pulls from repository.                                                                                                                                                                                                                                                                            |
| Cross-workspace import resolution                 | partial     | Package/relative/FQN import paths exist. PHP hierarchy fallback is same-workspace and does not use the any-workspace qualified-name map. See D1. Qualified-name map is not workspace-keyed (`qualifiedNameSymbolMap` is `Map<string, string>`); last write wins across workspaces. Pre-existing. See D10. |
| WorkspaceIndexTarget                              | implemented | Project graph config shape.                                                                                                                                                                                                                                                                               |
| Per-workspace IndexResult breakdown               | implemented | Per-workspace counts.                                                                                                                                                                                                                                                                                     |
| .gitignore handling for codeRoot                  | implemented | VCS-root hierarchical ignore.                                                                                                                                                                                                                                                                             |
| Canonical module and package resolution identity  | partial     | Package imports do not use workspace-wide name uniqueness. PHP hierarchy fallback **does** use uniqueness of a simple name, scoped to caller workspace + namespace surface. See D2.                                                                                                                       |

**Current PHP hierarchy workspace behaviour:**

- `lookupUniqueHierarchyCandidate` reads only `byWorkspace.get(workspace)` (`2388–2398`).
- Tests: `ws-b` child does not target `ws-a` namespaced `Parent` (`php-language-adapter.spec.ts` 3308–3320); `ws-b` `extends \Parent` does not target `ws-a` global `Parent` (`3323–3331`).
- `\Parent` does not call `findSymbolByQualifiedName`. Test asserts `findSymbolByQualifiedName('Parent')` is undefined (`3045`).
- PHP `use` imports still resolve through `qualifiedNames.get(imp.specifier)` with no workspace filter (`2117–2118`). That import path is unchanged by this change.
- Qualified hierarchy names such as `\A\Base` still use `findSymbolByQualifiedName`, which is any-workspace.

### Discrepancies

**D1. Any-workspace fully qualified PHP class identity vs same-workspace `\Parent`**

- **Origin:** any-workspace FQN import rule is **pre-existing**. Same-workspace `\Parent` hierarchy rule is **introduced-by-this-change** (merged PHP spec now states it explicitly). Change design lists “Changing `code-graph:workspace-integration`” as a non-goal and states `\Parent` remains a same-workspace global simple name.
- **Spec (workspace-integration Cross-workspace import resolution):** a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol **in any workspace** through the exact qualified-name map.
- **Spec (merged PHP Namespaces):** a `use` import SHALL first resolve through the exact fully qualified name map; a qualified name is the language’s symbol identity, so an exact match in any workspace is the target. A short class name MUST NOT be matched across workspaces without the qualified name.
- **Spec (merged PHP unqualified hierarchy):** `\Parent` is a same-workspace global simple name. It MUST NOT be resolved as an any-workspace qualified-name identity, and the session qualified-name map MUST NOT store `Parent`.
- **Code:** hierarchy `\Parent` uses global-surface uniqueness inside the caller workspace. Import resolution still uses the any-workspace map for `use` specifiers. The map never stores namespace-less `Parent`, so even an import of `Parent` would miss a global class unless some other path fills it.
- **Interpretation A (contradiction):** `\Parent` is PHP’s fully qualified global class name. Workspace-integration and the PHP import rule say a PHP class FQN resolves in any workspace. Restricting `\Parent` hierarchy to the caller workspace, and keeping `Parent` off the map, contradicts any-workspace FQN identity. A unique global `Parent` in another workspace would be a valid FQN target under that reading.
- **Interpretation B (no contradiction):** workspace-integration’s example is a namespaced PHP class identity such as `App\Models\User`, which the map stores as `namespace\name`. `\Parent` / `Parent` is a global simple name, not a namespaced FQN. Hierarchy fallback is not an import. Same-workspace isolation matches “short class name MUST NOT be matched across workspaces” and the design non-goal “cross-workspace implicit hierarchy”. Import FQN lookup remains any-workspace.

**D2. Uniqueness of a name forbidden vs unique same-workspace hierarchy candidate**

- **Origin:** uniqueness prohibition is **pre-existing** in Canonical module and package resolution identity. Same-workspace uniqueness for hierarchy is **introduced-by-this-change**.
- **Spec:** resolution MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from the uniqueness of a name. Scenario “Unique name inside the target workspace is not enough” is about package imports whose entry surface does not publish the name.
- **Code:** fallback emits an edge only when exactly one class-like candidate exists on the caller workspace surface. Ambiguous names emit nothing (`3115–3148`). Other workspaces are ignored.
- **Interpretation A:** the prohibition is general: uniqueness of a name is never sufficient identity. PHP hierarchy fallback is name-uniqueness resolution and conflicts with Canonical module identity.
- **Interpretation B:** the prohibition governs cross-workspace / package import resolution, where uniqueness is not proof of publication. Same-workspace PHP hierarchy uniqueness is a language name-resolution rule, already used by same-namespace free calls in language-adapter (“Zero or many remaining candidates MUST yield no edge”). The fallback never crosses workspaces, so it does not infer a cross-workspace target from uniqueness.

**D10. Qualified-name map is not workspace-keyed**

- **Origin:** pre-existing. Change design lists the non-workspace-keyed qualified-name map as out of scope.
- **Spec:** FQN resolves in any workspace through the exact map; file/symbol identities are workspace-prefixed.
- **Code:** one `Map<string, string>` for production qualified names (`in-memory-index-session.ts` 154–155). Two workspaces declaring `App\Demo\Parent` overwrite. Hierarchy fallback is workspace-keyed and would not collide the same way. Qualified hierarchy (`Other\Base`, `\A\Base`) still uses this map.
- **Interpretation A:** any-workspace FQN lookup is intentional; collision is last-write-wins and is a separate identity bug.
- **Interpretation B:** workspace-prefixed identity requires the map key to include workspace, otherwise “any workspace” is nondeterministic when two workspaces share an FQN.

### Test Coverage

- Workspace-prefixed file/symbol identity: existing workspace/indexer tests.
- Drive-letter identity: `split-workspace-identity.spec.ts`.
- PHP hierarchy workspace isolation: adapter tests 3308–3331.
- Package import cross-workspace scenarios: existing indexer/package tests, including PHP qualified import across workspaces (`index-code-graph.package-imports.languages.spec.ts` 174).
- Test-file exclusion for hierarchy candidates: adapter test 3276–3305. Workspace-integration’s “exact qualified name declared only in a test file is not used” remains an **import** scenario.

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

| Requirement                      | Status      | Notes                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portable separator normalization | implemented | `toPortableGraphPath` in `split-workspace-identity.ts` 61–63. Test asserts `src\\..\\secret` → `src/../secret`.                                                                                                                                                                                                                                |
| Absolute and UNC detection       | implemented | `isDriveLetterPath`, `isUncPath`, `isAbsoluteGraphFilesystemPath`; `splitWorkspaceIdentity` rejects drive letters.                                                                                                                                                                                                                             |
| resolveGraphPath                 | partial     | Helper implements the portable contract and is used by PHP require/relative resolution. PSR-4 prepare still uses `path.resolve` then `canonical` (`realpathSync`) then `toPortableGraphPath` (D7). Pass 2 candidate construction uses `path.join` then `toPortableGraphPath` (`4311`). Hierarchy fallback does not construct filesystem paths. |

**Change interaction:** the PHP hierarchy fallback keys candidates by workspace-prefixed `filePath` already stored on symbols/analysis. It does not join relative hierarchy names onto the filesystem. `\Parent` is a name, not a path. No new `path.resolve` was added on the fallback path. Graph-path-identity is therefore largely orthogonal to this change, except for the pre-existing PSR-4 prepare/join path.

### Discrepancies

**D7. PHP PSR-4 `path.resolve` / `path.join` vs portable resolve**

- **Origin:** pre-existing. Change design lists Composer prepare-once I/O and PSR-4 `path.resolve` as out of scope.
- **Spec:** any filesystem `path.resolve` whose result is used as a graph key, relation target, or indexed-file lookup key MUST go through `resolveGraphPath` or an equivalent that guarantees the same portable output. Absolute directories prepared from Composer PSR-4 manifests SHALL be stored and compared in portable `/` form (merged PHP static/framework requirement).
- **Code:** prepare path uses `path.resolve(manifestDir, relDir)` then `canonical(...)` (`realpathSync`) then `toPortableGraphPath` (`php-language-adapter.ts` 1572, 1584). Pass 2 `resolveQualifiedNameCandidates` uses `path.join(dir, `${relative}.php`)` then `toPortableGraphPath` (`4311`). Hierarchy fallback itself does not resolve filesystem paths. Require/include already uses `resolveGraphPath` and has Windows/UNC tests (`php-language-adapter.spec.ts` 1873–1894).
- **Interpretation A:** prepare-time `path.resolve` plus `toPortableGraphPath` is equivalent portable output on POSIX hosts; `path.join` after a portable directory is likewise portable after separator normalization. Pass 2 does not call `path.resolve`.
- **Interpretation B:** any filesystem resolve that later becomes a graph/index key MUST use `resolveGraphPath` specifically so Windows CI matches POSIX; current prepare/`path.join` path does not, and `canonical` adds host `realpathSync` behaviour.

No new contradiction was found between merged PHP hierarchy fallback and graph-path-identity. The fallback never treats `\Parent` as a filesystem path.

### Test Coverage

- `packages/code-graph/test/domain/services/split-workspace-identity.spec.ts` covers backslash normalization, drive letters, workspace-prefixed relatives, Windows/UNC absolutes, empty target, and portable results.
- SQLite split-identity tests cover drive-letter and portable path basics.
- PHP adapter tests cover Windows drive and UNC `require_once` portable `IMPORTS`.

### Missing Tests

- No test that PHP PSR-4 prepare uses `resolveGraphPath` (or an equivalent that applies win32 rules on Windows). Pre-existing gap.
- Graph-path-identity verify does not mention PHP hierarchy; none is required if hierarchy names stay off the filesystem.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model` (forward-slash file and symbol path identities).
- Depended on by: `code-graph:php-language-adapter` (portable resolve for require/include and absolute loader candidates).
- This change does not modify `code-graph:graph-path-identity`.

---

## Consistency with change spec

Merged preview adds **Requirement: PHP unqualified and global hierarchy resolution** and keeps dependencies on all four specs.

| PHP fallback rule                             | language-adapter                                                                           | symbol-model                                                                                                          | workspace-integration                                                                | graph-path-identity                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Unqualified unique same-workspace parent      | Conforms to “emit when resolvable; drop otherwise” and unique-candidate call rule          | Conforms if uniqueness is a language lookup, not a new identity                                                       | Tension with “MUST NOT infer from uniqueness of a name” (D2)                         | No path involvement                                                     |
| Unresolved matching `use` suppresses fallback | Conforms to drop-unresolvable / no guessed target                                          | N/A                                                                                                                   | Import occupancy is a PHP name-resolution rule, not a cross-workspace FQN            | N/A                                                                     |
| `\Parent` same-workspace global surface       | Stricter specialization allowed                                                            | Global simple name is not a namespaced qualified name                                                                 | Tension with any-workspace PHP FQN (D1)                                              | `\Parent` is not a path                                                 |
| Do not fill qualified-name map with `Parent`  | Qualified-name facet builds `namespace\name`                                               | Tension with hydration “contributes qualified names” (D3); consistent if namespace-less files have no qualified names | Map is the any-workspace FQN store; omitting `Parent` keeps `\Parent` off that store | N/A                                                                     |
| Hydrate namespace-less compact analysis       | Session lookup availability                                                                | File analysis can carry language/symbols without namespace                                                            | Workspace still comes from path prefix                                               | N/A                                                                     |
| Fallback is not import provenance             | Hierarchy evidence MAY carry import provenance when the route is an import                 | `HierarchyFact.importProvenance.kind` is `'import'` only                                                              | Import resolution remains a separate Pass 2 path                                     | N/A                                                                     |
| Trait fallback `USES_TYPE`                    | Tension with hierarchy extraction vocabulary (D4)                                          | Tension with hierarchy relation semantics (D4)                                                                        | N/A                                                                                  | N/A                                                                     |
| Compact step without facts                    | Tension with hierarchy evidence consistency (D5); indexer compact rule supports steps-only | Compact analysis model allows dropping heavy state                                                                    | N/A                                                                                  | N/A                                                                     |
| Parser resource registration                  | PHP `analyzeFile` registers before traversal                                               | N/A                                                                                                                   | N/A                                                                                  | N/A                                                                     |
| PSR-4 path identity                           | Pass 2 uses prepared session data                                                          | Path identities are forward-slash                                                                                     | Workspace-prefixed file ids                                                          | Pre-existing `path.resolve` / `path.join` gap (D7); out of change scope |

Built-in adapter specialization allows the PHP spec to be stricter than language-adapter. It does not authorize the PHP spec to contradict workspace-integration if `\Parent` is classified as an any-workspace FQN. That classification is the open D1 question. The merged PHP spec now states the classification explicitly (`\Parent` is a same-workspace global simple name) without changing workspace-integration.

**Implementation vs dependency requirements (current files):**

- Workspace isolation: hierarchy fallback is workspace-keyed; tests prove `ws-b` does not inherit `ws-a` namespaced or global parents.
- Hierarchy vocabulary: class/interface fallback uses `EXTENDS`/`IMPLEMENTS`; trait fallback still uses `USES_TYPE` (D4).
- Parser resources: PHP registers the parse result before traversal; test covers registration and close.
- Path identity: hierarchy fallback does not create filesystem keys. PSR-4 prepare remains the pre-existing path-identity gap.

Current code matches the merged PHP fallback rules (unqualified order including unresolved `use`, `\Parent` global surface, same-workspace uniqueness, namespace-less hydration without map fill, fallback metadata without import provenance). Those rules sit cleanly on language-adapter “resolvable or drop” and symbol-model namespace pairing under interpretation B. They remain in tension with workspace-integration any-workspace PHP FQN identity and uniqueness prohibition, and with the shared hierarchy vocabulary’s treatment of trait `USES_TYPE`, unless those dependency sentences are read as import-only / namespaced-FQN-only / composition-as-`USES_TYPE`.

---

## Summary counts

| Metric        | Count                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| Requirements  | 80 (language-adapter 40 + symbol-model 24 + workspace-integration 13 + graph-path-identity 3) |
| Implemented   | 74                                                                                            |
| Partial       | 6                                                                                             |
| Missing       | 0                                                                                             |
| Discrepancies | 9                                                                                             |
| Missing tests | 12                                                                                            |

**Partial requirements (6):** language-adapter Hierarchy extraction; language-adapter Hierarchy evidence consistency; symbol-model Hierarchy relation semantics; workspace-integration Cross-workspace import resolution; workspace-integration Canonical module and package resolution identity; graph-path-identity resolveGraphPath. Symbol-model File node is **implemented**; D3 is a wording tension, not a File-node implementation miss under the namespace-plus-name construction rule. Language-adapter Import specifier resolution is **implemented** for Pass 2 lookups; PSR-4 `path.resolve` is counted under graph-path-identity.

**Discrepancy tally (unique):** 9

1. D1 any-workspace FQN vs same-workspace `\Parent` (introduced PHP rule vs pre-existing workspace rule)
2. D2 uniqueness prohibition vs same-workspace hierarchy uniqueness (introduced fallback vs pre-existing canonical identity)
3. D3 hydration wording vs namespace-less map fill (introduced hydration store; pre-existing map rule)
4. D4 trait `USES_TYPE` vs hierarchy relation types (pre-existing; extended by this change)
5. D5 compact sessions omit hierarchy facts (pre-existing; PHP spec now documents compact steps)
6. D7 PSR-4 `path.resolve` / `path.join` (pre-existing; out of change scope)
7. D8 session hydration edit vs new-language session rule (introduced)
8. D9 Pass 1 hierarchy facts omit cross-file/`\Parent` (pre-existing split; change completes Pass 2)
9. D10 qualified-name map not workspace-keyed (pre-existing; out of change scope)

**Missing tests (12):**

1. language-adapter verify lacks PHP unqualified/`\Parent` hierarchy scenarios
2. compact production hierarchy facts vs language-adapter evidence requirement
3. compact memory-bounds test does not assert hierarchy-fact omission versus step retention
4. symbol-model verify lacks namespace-less hydration / map-fill assertion
5. symbol-model lacks trait `USES_TYPE` traversal/override classification test
6. incremental indexer covers namespace-less `extends Parent` but not namespaced `extends \Parent`
7. workspace-integration lacks FQN-import vs hierarchy-`\Parent` distinction
8. workspace-integration lacks dual-workspace FQN map collision test
9. indexer-level cross-workspace hydrated hierarchy isolation
10. PHP PSR-4 prepare `resolveGraphPath` / Windows portable resolve
11. no test that two workspaces sharing a namespaced FQN produce a deterministic qualified-name winner at the session layer
12. no indexer test that compact production `IndexCodeGraph` persists fallback hierarchy steps for `\Parent`

**Closed since the 20261221-123832 dependency partial (current tests now cover):**

- Compact `\Parent` hierarchy resolution step (`php-language-adapter.spec.ts` 3390–3410)
- Trait/implements fallback non-compact facts, precedence, source range, and absent import provenance (`2883–2953`)
- Unresolved matching `use` suppresses fallback (`3161–3173`)
- Incremental indexer hydration of a namespace-less parent for `extends Parent` (`index-code-graph-incremental.spec.ts` 549–584)
- Indexer-level fallback `EXTENDS` derives cross-file `OVERRIDES` (`index-code-graph.spec.ts` 212–276)

**Introduced-by-this-change vs pre-existing**

- Introduced or newly explicit: D1 (PHP now states `\Parent` is not any-workspace FQN), D2 (hierarchy uniqueness fallback), D3 (always store hydrated analysis; map still unfilled), D4 extension to fallback trait edges, D8 (session hydration edit).
- Pre-existing: D5 compact facts, D7 PSR-4 `path.resolve`, D9 Pass 1 same-file descriptors, D10 non-workspace-keyed map, D4 original trait `USES_TYPE` mapping.

---

# Partial audit: global specs

Change: `graph-flows-03b-php-unqualified-hierarchy`  
Change path: `specd-sdd/changes/20261218-083551-graph-flows-03b-php-unqualified-hierarchy`  
Mode: change audit of project-wide globals against this change's implementation surface.  
Neither spec nor code is treated as source of truth. Each discrepancy records both interpretations.

## Graph freshness

- `node packages/cli/dist/index.js graph stats --format toon` at audit start and again after searches reported `stale: false`, `state: current`, `lastIndexedRef: e66e68fb1`, `fingerprintMismatch: false`, `contentFresh: true`.
- `project status --graph` earlier in the same session also reported graph `stale: false`, while one status snapshot listed `fingerprintMismatch: true`. Later `graph stats` reported `fingerprintMismatch: false`.
- Working tree is dirty: the nine implementation-surface files are modified and uncommitted. Graph workspace reasons still say `VCS_UNMODIFIED`. Graph search line numbers for `hydratePersistedFile` (278) and `lookupUniqueHierarchyCandidate` (2388) matched current disk, so navigation used graph first; current disk contents were then read because the change is uncommitted.
- Coverage warning: `file-too-large` count 3. Languages indexed: javascript, typescript. PHP sources are not graph-indexed; PHP behaviour was checked through the TypeScript adapter, tests, and docs.

CLI loads:

- `specs show` succeeded for all ten requested globals.
- `changes spec-preview graph-flows-03b-php-unqualified-hierarchy code-graph:php-language-adapter --format text` loaded the merged change spec and verify scenarios.

Scoped files (current disk):

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
- `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`
- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts`
- `docs/code-graph/index.md`
- `docs/code-graph/language-adapters.md`

Graph anchors:

- `PhpLanguageAdapter` at `php-language-adapter.ts:1619`
- `getOrBuildHierarchyCandidateGroups` at 2332; `lookupUniqueHierarchyCandidate` at 2388; `resolveWrittenType` at 2708
- `InMemoryIndexSession.hydratePersistedFile` at `in-memory-index-session.ts:278`
- `SpecRepository` abstract class at `packages/core/src/application/ports/spec-repository.ts:103`

Checks run:

- ESLint on the seven TypeScript surface files: exit 0, no diagnostics.
- Vitest on the four scoped test files: 4 files, 208 tests passed (macOS host only).
- `@specd/code-graph` `tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.

This is not a full-repo audit of every global requirement. Requirements that this change surface can violate are scored. Unrelated global requirements are marked not applicable.

---

## Per-spec findings

### default:\_global/architecture

#### Requirements summary (scoped)

- Packages with business logic keep `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain stays free of I/O.
- Application talks to the outside world through ports and does not import infrastructure adapters.
- Infrastructure does not import composition.
- No new circular package dependencies.
- Session/run state stays on the indexing session; no module-level singleton for the new hierarchy cache.
- Public barrels do not gain concrete adapter exports.

#### Implementation status

- PHP unqualified/global hierarchy fallback lives in `PhpLanguageAdapter` under `infrastructure/tree-sitter/`. Graph search places `resolveWrittenType` at line 2708.
- Hydration change lives in `InMemoryIndexSession.hydratePersistedFile` under `application/use-cases/`. The session file imports domain types and `InMemoryParserResourceScope` from the same application folder. No `infrastructure/` import.
- The adapter imports `IndexSession` from domain, not from application.
- Hierarchy candidate groups are cached with `session.getAdapterState` / `session.setAdapterState`, not a module singleton.
- No `package.json` dependency change. Public `"."` / `"./internal"` exports are unchanged.
- Domain sources were not edited.

#### Discrepancies

None introduced by this change against architecture layering.

Note (pre-existing spec drift, not introduced here): the architecture requirement text still says `@specd/core` is currently the only layered business package. `@specd/code-graph` already uses the same layers. This change stays inside that existing layout.

#### Test coverage

Layering is enforced by existing ESLint `no-restricted-imports`. Adapter tests and session tests exercise infrastructure and application separately. No new architecture-specific test is required.

#### Counts

- Requirements checked: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

### default:\_global/conventions

#### Requirements summary (scoped)

- Strict TypeScript; no unexplained `@ts-ignore` / `@ts-expect-error`.
- ESM only.
- Named exports only.
- Source files `kebab-case.ts`; tests `.spec.ts` under mirrored `test/`.
- No `any`.
- Explicit return types on exported functions and class methods.
- Domain/application errors extend `SpecdError`.
- Private backing fields use underscore prefix where they back getters.
- Immutability preference on domain values.

#### Implementation status

- Surface source files are kebab-case. Tests use `.spec.ts` under `test/` mirroring `src/`. Helper `make-mock-spec-repository.ts` is a test helper, not a co-located source test.
- No `export default`, no `: any` / `as any`, no `@ts-ignore` / `@ts-expect-error` in the two source files.
- New helpers and methods on the PHP adapter and `hydratePersistedFile` have explicit return types.
- `PhpLanguageAdapter` and `InMemoryIndexSession` are named exports.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError`, which extends `SpecdError`.
- New candidate-group types use `readonly` maps and arrays.

#### Discrepancies

1. **Application generic `Error` (pre-existing in a modified file).**  
   `InMemoryIndexSession.registerAnalysis` throws `new Error(...)` when the file was not registered first (`in-memory-index-session.ts:367`). JSDoc documents `@throws Error`.
   - If conventions/error-handling are right: application code must throw a `SpecdError` subclass with a machine-readable code.
   - If the code is right: this is an unexpected programmer-contract failure, which error-handling allows to remain a generic `Error`.  
     The change did not introduce this throw. It remains in a file this change edits.

2. **Exported test helper without explicit return type.**  
   `makeListResult` is exported from `make-mock-spec-repository.ts:34` with no return type annotation. Conventions require explicit return types on exported functions. ESLint on this file exited 0, so current lint enforcement does not catch it. Tests are not exempt from the conventions return-type rule; ESLint exempts tests only from JSDoc.

#### Test coverage

Conventions are mostly lint/typecheck enforced. No dedicated conventions test is required.

#### Counts

- Requirements checked: 9
- Implemented: 7
- Partial: 2
- Missing: 0
- Discrepancies: 2
- Missing tests: 0

---

### default:\_global/testing

#### Requirements summary (scoped)

- Vitest; tests in `test/` with `.spec.ts`.
- Application/domain unit tests mock ports and do not touch the filesystem.
- Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- Infrastructure integration tests use `os.tmpdir()` plus a unique subfolder and clean up after each test.
- POSIX and Windows path rules: `node:path`; no hardcoded `/tmp` assertions; Windows path rules go through `path.win32` on non-Windows hosts.
- Behaviour tests use `given <state>, when <action>, then <outcome>`.
- No snapshot tests.

#### Implementation status

- All four scoped test files import Vitest and live under `test/` with `.spec.ts`.
- No `toMatchSnapshot` / `toMatchInlineSnapshot` in the scoped tests.
- Change-introduced PHP hierarchy tests, the session hydration test, the indexer PHP fallback test, and the incremental namespace-less parent test use given/when/then titles.
- Indexer and incremental tests create temp dirs with `mkdtempSync(join(tmpdir(), ...))` and remove them in `afterEach`. Composer/PSR-4 adapter tests that create temp dirs also clean up.
- Require/include adapter tests call `join(tmpdir(), ...)` only to build path strings; they do not create those directories.
- New PHP indexer test uses `makeMockSpecRepository()`. `MockSpecRepository` extends `SpecRepository` and implements every abstract `SpecRepository` method. Unused writes throw `notImplemented`, which throws `new Error(...)`, matching the testing spec's mock rule.
- New PHP hierarchy tests remap nothing through hardcoded POSIX `/tmp` assertions.

#### Discrepancies

1. **Most behaviour tests in the scoped files do not use given/when/then.**  
   `php-language-adapter.spec.ts` has 166 `it(` titles and 25 titles starting with `given`. Pre-existing titles such as `reports supported languages` remain. `in-memory-index-session.spec.ts` still has three non-conforming titles (`Hydrated files fill the qualified-name lookup`, `Production importers never resolve to a test symbol`, `A test importer resolves to a test helper, and production wins duplicates`). `index-code-graph.spec.ts` still has two pre-existing non-conforming titles. Incremental file mixes `Given`/`when`/`then` with titles such as `removes an indexed file when it grows past the limit`.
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
   `php-language-adapter.spec.ts:1873-1887` feeds `C:\\Users\\...` and `\\\\server\\share\\...` strings to the adapter on any host. Testing spec: a unit test that exercises Windows drive-letter or backslash rules on a non-Windows host MUST route those inputs through `path.win32` (or an equivalent `node:path` mock). These tests pre-exist in a file this change edits. The change-introduced hierarchy tests do not add new hardcoded Windows paths.

5. **Mock helper uses hardcoded POSIX `/tmp` and type assertions.**  
   `MockSpecRepository` constructs with `configPath: '/tmp'` (`make-mock-spec-repository.ts:69`). `artifact` returns `{ content: '# Spec Content' } as SpecArtifact`. `readMetadataSnapshot` uses `metadata: meta as never`. Testing spec forbids depending on hardcoded `/tmp`. The mock does not write to `/tmp`; the string is a constructor argument.
   - If testing/cross-platform path rules apply to any `/tmp` literal in tests: this is a violation.
   - If the rule applies only to paths the test actually touches: the mock never opens that path.

#### Test coverage

Change-introduced behaviour is covered by given/when/then tests, including unresolved-`use` suppression (`php-language-adapter.spec.ts:3161`). Scoped Vitest run passed on macOS.

#### Counts

- Requirements checked: 9
- Implemented: 4
- Partial: 5
- Missing: 0
- Discrepancies: 5
- Missing tests: 0 for the change-introduced hierarchy behaviour; naming and isolation gaps remain in the same files

---

### default:\_global/docs

#### Requirements summary (scoped)

- Package-reference docs live under `docs/code-graph/`.
- `docs/code-graph/index.md` keeps the hosts-start-at-SDK callout.
- Hand-written `docs/code-graph/` documents carry `title`, `description`, and positive integer `sidebar_position`.
- JSDoc on functions, methods, classes, type aliases, and interfaces in source (requirement text). Verify scenarios disagree: exported missing JSDoc is a lint error; internal helper without JSDoc must not be a lint error.
- Documentation stays aligned when public contracts change. The named alignment requirement is about template variables and listing/summary shapes; package-reference accuracy is still required by the code-graph/core documentation purpose.

#### Implementation status

- Both scoped docs have frontmatter with title, description, and sidebar_position.
- `docs/code-graph/index.md` keeps the SDK host callout.
- `language-adapters.md` now names PHP unqualified and `\Parent` same-workspace hierarchy fallback and links to imported hierarchy evidence.
- `index.md` adds an "Imported hierarchy evidence" paragraph for the PHP fallback.
- New source helpers and `hydratePersistedFile` have JSDoc with `@param` / `@returns`. ESLint on source files exited 0.

#### Discrepancies

1. **`docs/code-graph/index.md` contradicts the change spec, tests, and code on unresolved matching `use`.**  
   Lines 397-399: "That fallback runs after a matching `use` import miss, including an unresolved matching `use`, and after a same-file declaration miss."  
   Change spec: a matching `use` occupies step 1 even when unresolved; an unresolved matching `use` MUST NOT fall through to unique same-surface lookup; the adapter MUST emit no hierarchy edge.  
   Code: `resolveWrittenType` returns no fallback when `matchingUse !== undefined` and `importedId` is missing (`php-language-adapter.ts:2752-2756`).  
   Test: `given an unresolved matching use of Parent, when the child extends Parent, then same-namespace fallback is suppressed`.
   - If the change spec, test, and code are right: the new docs sentence is wrong and must say unresolved matching `use` suppresses fallback.
   - If the docs sentence is right: the change spec, test, and implementation are wrong.  
     `language-adapters.md` does not repeat the unresolved-`use` claim, but it points readers to the inaccurate `index.md` section. This sentence was added by this change (`git diff`).

2. **Hydration of namespace-less compact analysis is not documented.**  
   Change spec requires hydration to store compact analysis even when the parent has no namespace, so language and symbols remain available. `hydratePersistedFile` now always stores analysis. `docs/code-graph/index.md` still describes hydration mainly as restoring qualified names from persisted namespace columns (lines 336-339).
   - If docs must describe incremental PHP hierarchy behaviour: the package reference is incomplete.
   - If docs only need the user-visible fallback rule: omission of the hydration detail is acceptable.  
     This is weaker than finding 1 because the docs do not assert the opposite.

3. **Docs JSDoc requirement vs docs verify scenarios (global-internal).**  
   Requirement text: all functions/methods/classes/types/interfaces need JSDoc. Verify: internal helper without JSDoc must not be a lint error. ESLint global requires JSDoc on internal helpers. Surface source currently has JSDoc on the inspected helpers, so this change is not blocked by the contradiction. The globals still disagree with each other.

#### Counts

- Requirements checked: 6
- Implemented: 4
- Partial: 1
- Missing: 0
- Discrepancies: 3
- Missing tests: 0 (docs accuracy is not a Vitest concern)

---

### default:\_global/eslint

#### Requirements summary (scoped)

- No `any`; named exports; explicit return types on public API; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces in source, including `@param`, `@returns`, `@throws`.
- Layer boundary `no-restricted-imports`.
- Test files exempt from JSDoc.

#### Implementation status

- ESLint on all seven TypeScript surface files exited 0.
- New adapter helpers (`isPhpLeadingBackslashSimpleName`, `phpLeadingBackslashSimpleName`, `isPhpClassLikeKind`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hierarchyClauseMetadata`, `resolveWrittenType`) have JSDoc.
- `PhpHierarchySurface` and `PhpHierarchyCandidateGroups` have one-line JSDoc descriptions.
- No default exports in surface source. No `any`. Filenames are kebab-case.
- Session and adapter files respect layer imports.

#### Discrepancies

None that ESLint currently reports. Conventions still flags `makeListResult` missing return type; lint did not.

`registerAnalysis` documents `@throws Error`, which satisfies the JSDoc `@throws` presence rule while remaining a conventions/error-handling question.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

### default:\_global/commits

#### Requirements summary (scoped)

- Conventional Commits with allowed types, package scope, imperative description, granularity, breaking-change markers, commitlint enforcement, optional setext body.

#### Implementation status

- This change is uncommitted. `git log -8` shows existing conventional messages (`chore(root): ...`, `feat(cli): ...`, `perf(code-graph): ...`).
- No new commit from this change exists to score for type, scope, mood, or body format.
- Commitlint/husky enforcement was not re-executed.

#### Discrepancies

None observable. Commit conventions cannot be fully scored until the change is committed.

#### Counts

- Requirements checked: 8
- Implemented: 0 (not applicable until commit)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Not applicable: 8

---

### default:\_global/error-handling-conventions

#### Requirements summary (scoped)

- User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message).
- Packages depending on `@specd/core` extend `SpecdError`; code-graph has `SpecdCodeGraphError`.
- Codes are `UPPER_SNAKE_CASE`.
- Messages are actionable.
- Error classes have JSDoc; use cases document `@throws`.
- Expected domain/application failures must not use generic `Error`. System/unexpected bugs may.

#### Implementation status

- This change adds no new error class.
- `DuplicateDeclarationMappingError` extends `SpecdCodeGraphError` with code `DUPLICATE_DECLARATION_MAPPING`.
- PHP hierarchy fallback emits no edge rather than throwing when candidates are missing or ambiguous.
- Mock unused methods throw generic `Error('not implemented: ...')`, which testing spec requires and error-handling classifies as test/system-style failures rather than user-facing domain errors.

#### Discrepancies

1. **`registerAnalysis` throws generic `Error`.** Same evidence as conventions finding 1.
   - If error-handling is right and this is an expected caller mistake: it should be a typed code-graph error.
   - If this is an unexpected internal contract break: generic `Error` is allowed.

2. **Testing vs error-handling on mock throws.** Testing requires unused mock methods to throw `new Error('not implemented')`. Error-handling says domain logic must not use generic `Error` for expected failures. The mock is test code, not domain logic. No change-spec contradiction.

#### Counts

- Requirements checked: 7
- Implemented: 6
- Partial: 1
- Missing: 0
- Discrepancies: 1
- Missing tests: 0

---

### default:\_global/logging

#### Requirements summary (scoped)

- Logging interface is console-compatible; `log()` aliases `info()`; fatal/trace mapping; level semantics.
- Production code avoids direct `console` logging in favour of the project abstraction.

#### Implementation status

- No `console.log/warn/error/debug/info` in the two source files.
- This change does not add logging.

#### Discrepancies

None.

#### Counts

- Requirements checked: 5
- Implemented: 1 (console policy on the surface)
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Not applicable: 4 (no new logging interface)

---

### default:\_global/cross-platform

#### Requirements summary (scoped)

- Production code portable on macOS, Linux, and Windows.
- Filesystem paths use `node:path`; persisted/logical identifiers use `/`.
- No hardcoded `/tmp` in production.
- Line endings, process spawn, permissions, locking as applicable.

#### Implementation status

- PHP adapter imports `node:path`. Relative import resolution converts through `toPortableGraphPath` and splits/joins logical `/` identifiers, which cross-platform allows for persisted/logical paths.
- CodeIgniter candidate strings use `/` as logical relative graph paths, then prefix workspace identity.
- `toPhpFileStem` replaces `\\` with `/` while parsing a PHP name, not a host filesystem path.
- Hierarchy lookup uses workspace identity and simple names, not host path concatenation.
- Session hydration stores the persisted path strings it is given; it does not build host paths.
- Production surface files do not hardcode `/tmp`.

#### Discrepancies

None in production surface code. Test-side Windows literals and `/tmp` mock config are scored under testing.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0 on this macOS run; Windows CI was not executed in this audit

---

### default:\_global/continuous-integration

#### Requirements summary (scoped)

- `.github/workflows/ci.yml` tracked; same job on macOS, Ubuntu, Windows.
- pnpm 10.6.5, Node 22, frozen lockfile.
- `pnpm build`, `pnpm typecheck`, `pnpm test` in that order.
- `@specd/code-graph` Vitest is included. Failures on one OS must be fixed, not skipped.

#### Implementation status

- This change does not modify `ci.yml`. The workflow still matrices three OSes and runs build, typecheck, then test.
- Scoped Vitest passed on the local macOS host. Windows and Ubuntu were not run here.
- Cross-platform test findings (hardcoded Windows strings) could surface as CI risk, but current tests passed locally.

#### Discrepancies

None in the workflow. CI enforcement of the new tests on Windows remains unverified in this audit.

#### Counts

- Requirements checked: 6
- Implemented: 6
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0

---

## Discrepancies

Neither spec nor code is source of truth. Interpretations are listed for each item.

### D1 — Change spec vs docs: unresolved matching `use` (high)

- **Globals:** `default:_global/docs` requires package-reference docs to stay accurate.
- **Change spec:** unresolved matching `use` occupies step 1 and MUST NOT fall through; no hierarchy edge.
- **Docs:** `docs/code-graph/index.md:397-399` says fallback runs after a matching `use` import miss, **including an unresolved matching `use`**.
- **Code:** `resolveWrittenType` returns empty fallback when a matching named `use` exists and the import is unresolved.
- **Test:** unresolved matching `use` suppresses same-namespace fallback.
- **If change spec/code/test are right:** docs are wrong.
- **If docs are right:** change spec, test, and implementation are wrong.
- **Change spec vs global:** the change spec does not contradict docs conventions; the change's docs contradict the change spec.

### D2 — Testing: given/when/then titles incomplete in scoped files (medium)

- Testing spec requires behaviour-test titles `given/when/then`.
- Change-introduced tests comply. Many pre-existing titles in the same files do not.
- **If testing spec is right:** remaining titles should be renamed.
- **If older titles are accepted:** the spec is applied only to new tests.

### D3 — Testing: application indexer tests use real tmpdir filesystem (medium)

- Testing spec: application unit tests must not touch the filesystem.
- `index-code-graph.spec.ts` and `index-code-graph-incremental.spec.ts` write fixtures under `os.tmpdir()`.
- Change spec verify scenarios require full and incremental indexing of PHP workspaces, which currently implies filesystem fixtures.
- **If testing spec is right:** these indexer tests violate application-layer isolation.
- **If change spec / current tests are right:** indexer tests are integration tests despite living next to the application use case.
- **Change spec vs global:** change verify scenarios require indexing behaviour that the current tests implement with real files; testing global does not classify `IndexCodeGraph` tests as integration tests.

### D4 — Testing: `as unknown as` casts in scoped tests (medium)

- `index-code-graph.spec.ts:185` store-internal `relations` cast (pre-existing; new PHP test avoids it).
- `php-language-adapter.spec.ts:72` adapter widened with `as unknown as TestAdapter`.
- **If testing spec is right:** replace with typed store APIs / public adapter surface.
- **If current tests are right:** the casts are test-only access to helpers and internals.

### D5 — Testing/cross-platform: Windows path literals without `path.win32` (medium)

- Adapter tests pass hardcoded `C:\` and UNC strings on any host.
- **If testing spec is right:** route through `path.win32`.
- **If tests are right:** the adapter's portable-path logic is the subject, and literal Windows strings are the fixture.

### D6 — Conventions/error-handling: generic `Error` in `registerAnalysis` (low, pre-existing)

- Application session throws `new Error` for unregistered file analysis.
- **If globals are right:** use a typed `SpecdCodeGraphError`.
- **If code is right:** this is an unexpected contract break allowed as generic `Error`.

### D7 — Conventions: `makeListResult` missing explicit return type (low)

- Exported helper has no return annotation. ESLint did not fail.
- **If conventions are right:** add a return type.
- **If lint is the enforcement source:** current CI would not catch it.

### D8 — Testing: mock `configPath: '/tmp'` and artifact assertions (low)

- Helper uses `/tmp` as a constructor string and `as SpecArtifact` / `as never`.
- **If testing path rules apply to literals:** replace `/tmp` with a host temp path or a non-path token.
- **If only touched paths matter:** the mock never opens `/tmp`.

### D9 — Docs incomplete on namespace-less hydration (low)

- Change spec requires compact analysis on hydration even with no namespace.
- Docs still describe hydration mainly as restoring qualified names from namespace columns.
- **If docs must track this contract:** add the namespace-less compact-analysis rule.
- **If docs only describe the user-visible fallback:** omission is acceptable.

### D10 — Global-internal contradictions (notes, not change-introduced)

- Architecture text says `@specd/core` is the only layered package; `code-graph` is layered.
- Docs JSDoc requirement vs docs verify scenario vs ESLint JSDoc-on-internals.
- Testing mock `new Error('not implemented')` vs error-handling SpecdError mandate.

### Change spec vs globals

| Topic                                            | Result                                                                                                                                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hexagonal layers                                 | Change spec behaviour is implemented in infrastructure adapter + application session; no layer contradiction.                                                                       |
| Testing given/when/then                          | Change spec does not override testing titles; new tests follow testing spec.                                                                                                        |
| Testing FS isolation                             | Change verify scenarios require indexing/incremental PHP workspaces; testing global forbids application unit tests from touching FS. Tension, not an explicit change-spec override. |
| Docs accuracy                                    | Change spec and new `index.md` paragraph contradict each other on unresolved matching `use`.                                                                                        |
| Cross-platform                                   | Change spec portable hierarchy lookup does not contradict cross-platform rules.                                                                                                     |
| Error handling / logging / commits / CI / ESLint | No change-spec requirement contradicts these globals.                                                                                                                               |

---

## Summary counts

| Spec                       | Checked | Implemented | Partial | Missing | Discrepancies |    N/A |
| -------------------------- | ------: | ----------: | ------: | ------: | ------------: | -----: |
| architecture               |       7 |           7 |       0 |       0 |             0 |      0 |
| conventions                |       9 |           7 |       2 |       0 |             2 |      0 |
| testing                    |       9 |           4 |       5 |       0 |             5 |      0 |
| docs                       |       6 |           4 |       1 |       0 |             3 |      0 |
| eslint                     |       6 |           6 |       0 |       0 |             0 |      0 |
| commits                    |       8 |           0 |       0 |       0 |             0 |      8 |
| error-handling-conventions |       7 |           6 |       1 |       0 |             1 |      0 |
| logging                    |       5 |           1 |       0 |       0 |             0 |      4 |
| cross-platform             |       6 |           6 |       0 |       0 |             0 |      0 |
| continuous-integration     |       6 |           6 |       0 |       0 |             0 |      0 |
| **Total**                  |  **69** |      **47** |   **9** |   **0** |        **11** | **12** |

Discrepancy tally:

- High: 1 (D1 docs vs change spec/code/test)
- Medium: 4 (D2, D3, D4, D5)
- Low: 4 (D6, D7, D8, D9)
- Global-internal notes: 1 group (D10), not counted as change-surface failures
- Change spec vs global contradictions: 2 (D1 docs accuracy; D3 testing FS isolation vs change verify indexing scenarios)

Evidence commands: graph stats/search/impact; `specs show` for ten globals; change spec-preview; ESLint exit 0; Vitest 208 passed on macOS.
