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
