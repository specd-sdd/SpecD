# Spec compliance — graph-flows-02-go-package-and-method-calls

- Mode: change
- Timestamp: 20261215-174804
- State when audited: verifying
- Graph: `stale: false`, code-graph workspace `CONTENT_DIRTY` (source read directly)

## Aggregate

| Batch                    | Checked | Pass | Fail | Gap |
| ------------------------ | ------: | ---: | ---: | --: |
| Change specs             |      14 |   11 |    3 |   0 |
| Globals and dependencies |      16 |   11 |    5 |   0 |

Change-spec FAIL ids: `GO-FREE-DRIVE`, `GO-QUAL-TYPE`, `GO-MEMBER-PKG`.

Globals/deps FAIL ids: `GD-01`, `GD-02`, `GD-03`, `GD-04`, `GD-05`.

`GO-QUAL-TYPE` and `GD-01` are the same qualified-type simple-name walk. `GO-MEMBER-PKG` and `GD-04` are the same declared-package-name Member classification. `GO-FREE-DRIVE` is the reverse of the drive-letter candidate bucket; the globals batch marked the `goPackageFreeCallTargets` early return as PASS.

Parent review of the cited source agrees with those mechanisms: `goPackageFiles` still keys `C:/helper.go` as directory `C:`; `emitUppercaseTypeIds` still records the inner `type_identifier`; namespace exclusion uses import `localName` (alias or last path segment); the free-call loop does not drop `source === target`.

## Detailed findings

The partials below are stored verbatim.

---

# Change specs audit

Scope: deltas on `code-graph:go-language-adapter` and `code-graph:language-adapter` for `graph-flows-02-go-package-and-method-calls`. Evidence is current source (graph content is `CONTENT_DIRTY`; indexed bodies were not trusted). Focused tests were not re-run; this session already reported 120/120.

## Requirements summary

| Requirement                                                                                                                           | Verdict |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Go: non-struct named receiver sets `parentId` to the declaring type (`MyInt` / `Mm`)                                                  | PASS    |
| Go: `buildRelations` emits free `CALLS` only; method `CALLS` come from the shared owner-aware path                                    | PASS    |
| Go: unqualified free call resolves across non-test package files when exactly one symbol id remains                                   | PASS    |
| Go: zero or many distinct package-level symbol ids emit no free `CALLS` (including same-name forks)                                   | PASS    |
| Go: `_test.go` files are excluded from the peer candidate set                                                                         | PASS    |
| Go: dot-import names do not widen the free-call set unless a unique target is proven (`MAY`)                                          | PASS    |
| Go: a lexically shadowed free name is not resolved                                                                                    | PASS    |
| Go: drive-letter paths must not share a free-call candidate set with a workspace named that letter                                    | FAIL    |
| Go: value selectors are `CallForm.Member`, not unresolved-only `CallForm.Static`                                                      | PASS    |
| Go: package-namespace selectors must not also be `CallForm.Member`                                                                    | FAIL    |
| Go: `models.User` / `*models.User` must not be stripped and resolved by simple name                                                   | FAIL    |
| Go: typed param, interface param, and proven field method `CALLS` via the shared path                                                 | PASS    |
| Language-adapter: a Member call may resolve through the shared dependency-fact path, without a competing `buildRelations` method edge | PASS    |
| Language-adapter: a multi-file package free call resolves only when the candidate set is unique                                       | PASS    |

## Implementation status

`goPackageFreeCallTargets` collects package-level `Function` / `Variable` / `Class` symbols with no `parentId` from the current file plus peers from `goPackageFiles`. `buildRelations` emits `CALLS` only for `CallForm.Free`, and only when `importMap` misses and the package map holds one symbol id. Ambiguous names stay on the `'ambiguous'` sentinel.

`extractCallFactsFromData` emits `CallForm.Member` for selector calls whose operand identifier is not in the import `localName` set (alias or last path segment), and `CallForm.Free` for unshadowed unqualified calls. It does not emit `CallForm.Static`.

`goNamedTypeName` refuses spellings that still contain `.` after one leading `*` strip, so parameter, receiver, and field name-to-type bindings used for Member resolution are not created for `models.User` or `*models.User`. `collectTypeInfo` records named non-struct types, and `withOwnerParents` stamps `parentId` when the receiver type is in that file’s type map.

`resolveDependencyFacts` / `resolveCallTarget` turn a unique Member receiver plus `parentId === receiver.id` into `CALLS`. Indexer tests cover struct param, interface param, field, package selector, and qualified param `CALLS`.

## Discrepancies

### D1 — Drive-letter files join workspace `C:`

- **id:** `GO-FREE-DRIVE`
- **severity:** high
- **evidence:** `goPackageFiles` buckets a path with no `/` by the text through the first colon, and any other path by the text before the last `/`. For `C:/helper.go` the last `/` sits immediately after the drive colon, so the directory key is `C:`. That is the same key as workspace `C` root files (`C:run.go` → lookup `C:`). `splitWorkspaceIdentity` rejects `C:/…` (`isDriveLetterPath`) but is not used when the index is built. `goPackageFreeCallTargets` therefore loads `C:/helper.go` as a peer of `C:run.go`. `entrySurface` uses the same index, so the drive-root file can also become a package entry for workspace `C`. The unit test registers the caller as `C:/pkg/run.go` (identity split returns null, so peers are never queried) and the helper as `C:helper.go`. That direction does not exercise the shared `C:` bucket.
- **spec-might-be-wrong:** The design also says to key directories the same way `goPackageFiles` already does (`workspace:` + dirname). A reading that only forbids treating the current file’s drive letter as the workspace name would accept the early return in `goPackageFreeCallTargets` and the passing test. The merged requirement and design step 2 still say the drive-letter file must not join the letter-named workspace’s candidate set.
- **code-might-be-wrong:** Peer indexing still derives `C:` from `C:/file.go`, which is the forbidden first-colon split. A free call in `C:run.go` can `CALLS` a function that exists only on `C:/helper.go`.

### D2 — Qualified type identifiers are still simple-name bindings

- **id:** `GO-QUAL-TYPE`
- **severity:** medium
- **evidence:** `goNamedTypeName` returns undefined when the spelling contains `.`, and `emitNameToTypeBindings` then skips the parameter, receiver, or field name. `emitParameterListBindings` still calls `emitUppercaseTypeIds` on the same type node. That walk records every nested `type_identifier`. In tree-sitter Go, `models.User` and `*models.User` contain a `type_identifier` `User`. The fact is `{ name: "User", targetName: "User", sourceKind: Parameter }`. `resolveBindingTarget` resolves a missing target id with `findByName` in the workspace. The indexer test uses two `User` declarations and only asserts that `Run` does not `CALLS` the local `Save`. With exactly one workspace `User` (the scenario’s GIVEN), that fact resolves. Member `CALLS` for `u.Save()` still do not, because `u` itself is unbound.
- **spec-might-be-wrong:** Design narrows the rule to Member resolution: leave the receiver binding unset. The scenario’s THEN only forbids a `CALLS` edge to `User.Save`. Under that reading the implementation matches, and the `User` fact is the pre-existing type-identifier `USES_TYPE` path.
- **code-might-be-wrong:** The requirement says the spelling must not be reduced and resolved by simple name, and that it stays on the qualified-reference path. The inner identifier is still published as an unqualified `Parameter` (and the same walker runs for results and fields) and can `USES_TYPE` a same-named type that is not the qualified target.

### D3 — Declared package name is still a Member receiver

- **id:** `GO-MEMBER-PKG`
- **severity:** medium
- **evidence:** Namespace exclusion uses `import.localName`, set to the alias or the last import-path segment. The declared package name is chosen later in `goNamespaceBindings` (`declaredPackageName` then last segment). For `import "github.com/acme/go-auth"` with `package auth` and a call `auth.NewUser()`, `namespaceNames` holds `go-auth`, `packageSelector` is false, and the call is `CallForm.Member` with receiver `auth` in addition to the qualified-reference fact. The shipped scenario uses an import whose last segment is `auth`, so `localName` matches the qualifier and the fact is correctly omitted. The `ImportedType` binding is stored under `go-auth`, so this extra Member fact does not by itself `CALLS` a local method unless some other binding names `auth`.
- **spec-might-be-wrong:** Pass 1 does not yet know the declared package name, which the namespace rule reads from indexed entry files at resolve time. The scenario and design’s last-segment collision are implemented. Unresolved Member facts produce no edge, and qualified `CALLS` remain.
- **code-might-be-wrong:** The requirement says a selector that uses the file’s namespace name must not also be `CallForm.Member`. When the declared name differs from the path segment, `auth.NewUser()` is classified as a value call before namespace resolution.

## Test coverage

| Behavior                                                                  | Coverage                                                                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-file unique free `CALLS`                                            | Covered (`go-language-adapter.spec.ts`, peer `helper.go`)                                                                             |
| Ambiguous package-level name                                              | Covered (two `helper` funcs, zero `CALLS`)                                                                                            |
| `_test.go` peer excluded                                                  | Covered                                                                                                                               |
| Drive-letter vs workspace letter                                          | Partial. Test exists and passes by giving the drive path a subdirectory and making it the caller, which never queries the `C:` bucket |
| `CallForm.Member` vs Static for `st.Save` / `s.B`                         | Covered at fact level                                                                                                                 |
| Shared-path `CALLS` for struct param, interface method, and `s.repo.Find` | Covered in `index-code-graph.go-method-calls.spec.ts`                                                                                 |
| Package selector vs local method (last segment)                           | Covered; no `CALLS` to the local method; imported function is targeted                                                                |
| Qualified `models.User` param                                             | Partial. Asserts no `CALLS` to a second local `User.Save`. Does not assert the absence of a `User` simple-name binding or `USES_TYPE` |
| Non-struct `parentId`                                                     | Covered in the same file (`MyInt` / `Mm`)                                                                                             |
| Declared package name ≠ path segment as a call                            | Missing. Existing tests cover that case for composite literals and resolution steps, not for Member facts                             |
| Dot-import free-call candidate                                            | Missing (`MAY`; current code does not add one)                                                                                        |
| Lexically shadowed free call                                              | Missing in this change’s tests; extraction calls `isGoShadowedByEnclosingScope`                                                       |
| Language-adapter Member path and uniqueness                               | Covered indirectly by the Go indexer and adapter tests, not by a second language                                                      |

## Missing tests

- Workspace file `C:run.go` calls `helper` while `C:/helper.go` declares it: expect no `CALLS`, and expect `C:/helper.go` absent from workspace `C` root entries.
- `func Run(u models.User)` and `func Run(u *models.User)` with exactly one workspace type named `User`: expect no binding whose target is the stripped name, and no `USES_TYPE` created by that simple name.
- `import "…/go-auth"` (`package auth`) and `auth.NewUser()`: expect no `CallForm.Member` fact.
- Free call shadowed by a local binding: expect no `CALLS`.
- Optional: non-struct `func (m MyInt) Mm()` called as `m.Mm()` through the shared path (parentId is tested; the `CALLS` edge is not).

## Summary counts

- requirements checked: 14
- pass: 11
- fail: 3
- gap: 0

FAIL ids: `GO-FREE-DRIVE`, `GO-QUAL-TYPE`, `GO-MEMBER-PKG`

---

# Globals and dependencies audit

Scope: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`, `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`, `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts`, and the change deltas for `code-graph:go-language-adapter` and `code-graph:language-adapter`. Depth-1 dependencies checked: `code-graph:symbol-model`, `code-graph:workspace-integration`, and `code-graph:language-adapter` (dependency of the Go adapter spec). Project specs: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/eslint`.

`docs/code-graph/language-adapters.md` does not mention dual emitters or `graph-flows-05`.

## Requirements summary

| Spec                                                                                   | Check                                                                                                                                                                                                                                                            | Verdict |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| code-graph:symbol-model / go delta "Package-scoped free calls and method call facts"   | A package-qualified type spelling (`models.User`, `*models.User`) is not reduced to its last segment and resolved by simple name. Name-to-type bindings use `goNamedTypeName`, which returns undefined when the spelling contains `.` after one leading pointer. | FAIL    |
| code-graph:symbol-model "Qualified reference facts"                                    | Qualified `qualifier.name` facts stay syntactic. `buildRelations` emits `CALLS` for `CallForm.Free` only from call facts, and emits qualified `CALLS` / `CONSTRUCTS` / `USES_TYPE` / `RETURNS` only when `qualifiedTargets` proves a target.                     | PASS    |
| code-graph:symbol-model "Owner-aware member and static call resolution"                | Proven receiver methods, including named non-struct receivers, get physical `parentId` from the declaring type symbol. Value selectors are `CallForm.Member`. `buildRelations` does not emit a method `CALLS` edge for those facts.                              | PASS    |
| code-graph:symbol-model "Scoped binding model"                                         | New binding and call facts are plain immutable objects. Paths passed through are the workspace-prefixed file path.                                                                                                                                               | PASS    |
| code-graph:symbol-model "Scoped binding relation output"                               | A free-call `CALLS` edge whose source and target symbol ids are the same is not emitted.                                                                                                                                                                         | FAIL    |
| code-graph:workspace-integration "Drive letters are not workspace names"               | `goPackageFreeCallTargets` derives the package directory with `splitWorkspaceIdentity`. A null identity (drive-letter path) returns current-file callables only and does not share a candidate set with a workspace named after that drive letter.               | PASS    |
| code-graph:language-adapter "Call resolution" (dependency of the Go delta)             | The Go delta does not contradict the dependency rule that a call whose caller is not an enclosing function, method, or arrow function is dropped.                                                                                                                | FAIL    |
| code-graph:go-language-adapter delta "Package-scoped free calls and method call facts" | An unshadowed import-namespace selector is a qualified reference only and is not also `CallForm.Member`.                                                                                                                                                         | FAIL    |
| default:\_global/architecture                                                          | The Go adapter stays in `infrastructure/`, imports domain helpers (`splitWorkspaceIdentity`), and does not import `composition/`.                                                                                                                                | PASS    |
| default:\_global/conventions                                                           | New functions have explicit return types, use no `any`, and the touched files stay kebab-case named exports.                                                                                                                                                     | PASS    |
| default:\_global/cross-platform                                                        | The new free-call directory split runs on a forward-slash graph identity after `toPortableGraphPath`, and drive-letter identities go through `splitWorkspaceIdentity` rather than `indexOf(':')`.                                                                | PASS    |
| default:\_global/testing                                                               | New behaviour tests use the description pattern `given <state>, when <action>, then <outcome>`.                                                                                                                                                                  | FAIL    |
| default:\_global/testing                                                               | Temp directories use `os.tmpdir()` and `node:path`. The drive-letter case uses graph-identity strings (`C:/pkg/run.go`, `C:helper.go`) and asserts no shared `CALLS` edge. No snapshot assertions.                                                               | PASS    |
| default:\_global/docs "JSDoc on all symbols"                                           | `goPackageFreeCallTargets` and `goNamedTypeName` have a description, `@param`, and `@returns`. Changed methods keep JSDoc, including the new `imports` parameter on `extractCallFactsFromData`.                                                                  | PASS    |
| default:\_global/docs                                                                  | `docs/code-graph/language-adapters.md` does not gain a change-lifecycle note about dual emitters or `graph-flows-05`.                                                                                                                                            | PASS    |
| default:\_global/eslint                                                                | Touched source has no new explicit `any`. Exported class methods keep explicit return types. Test files are JSDoc-exempt; new test helpers that are documented still include `@param` / `@returns`.                                                              | PASS    |

## Discrepancies

### GD-01

- Severity: high
- Evidence: `goNamedTypeName` (`go-language-adapter.ts` around 1045–1051) refuses a spelling that contains `.`. The same binding walk still records the trailing `type_identifier` as a simple name. `emitUppercaseTypeIds` (around 2529–2535) is called for parameters (2566), results (2589), and fields (2633). `type_spec` / `type_alias` (2661–2664) stores `typeId.text()` as `targetName`. `extractCallFactsFromData` still does `rawName.split('.').pop()` for `CallForm.Constructor` (around 2807–2810). `resolveBindingTarget` / `findTargetCandidates` in `scoped-binding-environment.ts` resolves a fact that has only `targetName` with `symbolLookup.findByName` inside the workspace prefix, and emits `USES_TYPE` or `RETURNS` when exactly one symbol matches. A file whose only `User` is `models.User` can therefore bind that simple name across the workspace. The integration test "Given a package-qualified parameter type" only checks that `CALLS` does not hit a second local `Save` when two `User` types exist, so the unique-name reduction is untested. `goNamedTypeName` itself matches the delta.
- spec-might-be-wrong: no
- code-might-be-wrong: yes

### GD-02

- Severity: medium
- Evidence: The free-call loop in `buildRelations` (around 1867–1884) emits `CALLS` whenever `CallForm.Free` has a caller and a unique callee. It does not drop `source === target`. `addDependency` in the shared resolver drops self-edges, but indexer persistence of `buildRelations` output (`index-code-graph.ts`) does not. `code-graph:symbol-model` requires identical source and target symbol ids to be dropped before persistence. A recursive package-level call such as `func helper() { helper() }` persists a self `CALLS` edge.
- spec-might-be-wrong: no
- code-might-be-wrong: yes

### GD-03

- Severity: medium
- Evidence: The `code-graph:language-adapter` delta replaces "Requirement: Call resolution" and still says the caller is the innermost enclosing function, method, or arrow function, and that calls at module top level are silently dropped. The `code-graph:go-language-adapter` delta says a qualified reference inside `var x = models.New()` has variable `x` as `sourceSymbolId`, and `appendQualifiedRelations` (around 1906–1921) emits `CALLS` for every resolved call fact with a source symbol, including that variable. `code-graph:symbol-model` allows a symbol source and does not require the caller to be a function, so this is a conflict between the Go delta and its `code-graph:language-adapter` dependency, not with the symbol model. The implementation follows the Go delta.
- spec-might-be-wrong: yes
- code-might-be-wrong: yes

### GD-04

- Severity: medium
- Evidence: `extractCallFactsFromData` builds `namespaceNames` from `ImportDeclaration.localName` (around 2722–2726). Import extraction sets that local name to the alias or the last path segment (around 2457). `goNamespaceBindings` (around 1954–1959) uses the declared package clause when the import is not an explicit alias. For `import "example.com/app/models"` whose package clause is `auth`, selectors are `auth.Name()`. That operand is not in `namespaceNames`, so the call is emitted as `CallForm.Member` and also as a qualified call fact. The Go delta says an unshadowed import-namespace selector stays on the qualified-reference path and must not also be `CallForm.Member`. The usual case where the package clause equals the last segment is handled, and the `auth.NewUser()` integration test uses that matching name.
- spec-might-be-wrong: no
- code-might-be-wrong: yes

### GD-05

- Severity: low
- Evidence: `default:_global/testing` requires behaviour-test descriptions of the form `given <state>, when <action>, then <outcome>`. New cases that follow it include the peer-file, ambiguous, `_test.go`, and drive-letter `buildRelations` tests, and the `index-code-graph.go-method-calls.spec.ts` cases. These new cases do not: `sets parentId on methods of non-struct named types` and `emits CallForm.Member for value-selector method calls` in `go-language-adapter.spec.ts`.
- spec-might-be-wrong: no
- code-might-be-wrong: yes

## Summary counts

- PASS: 11
- FAIL: 5
- GAP: 0
- Discrepancies: 5 (GD-01 high, GD-02 medium, GD-03 medium, GD-04 medium, GD-05 low)
- FAIL ids: GD-01, GD-02, GD-03, GD-04, GD-05
