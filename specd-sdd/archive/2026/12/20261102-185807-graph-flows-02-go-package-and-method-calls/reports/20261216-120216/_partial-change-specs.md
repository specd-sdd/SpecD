# Change specs audit

Scope: merged requirement **Package-scoped free calls and method call facts** in `code-graph:go-language-adapter`, and the **Call resolution** caller, Member, and multi-file bullets in `code-graph:language-adapter`, for `graph-flows-02-go-package-and-method-calls`. Evidence is current source. Specs were read with `changes spec-preview` (`--artifact specs`). Tests were read, not re-run.

## Requirements summary

| Requirement                                                                                                                                                      | Verdict |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Go: package-file index omits every path `splitWorkspaceIdentity` rejects, including a drive-letter path, so `C:/helper.go` is not a free-call peer of `C:run.go` | PASS    |
| Go: one distinct non-test package-level callable id emits free `CALLS`; zero, many, or the caller’s own id does not                                              | PASS    |
| Go: dot-import targets do not widen the free-call set unless a unique indexed target is proven (`MAY`)                                                           | PASS    |
| Go: a lexically shadowed unqualified name is not a `CallForm.Free` fact                                                                                          | PASS    |
| Go: value-receiver selectors are `CallForm.Member`, not `CallForm.Static`; `buildRelations` does not invent a method `CALLS` edge                                | PASS    |
| Go: an unshadowed identifier selector is not also `CallForm.Member`, including a declared package name that differs from the import-path segment                 | PASS    |
| Go: `models.User` and `*models.User` do not publish a simple `User` binding                                                                                      | PASS    |
| Go: a composite literal whose type text contains `.` is not `CallForm.Constructor`                                                                               | PASS    |
| Go: Member `CALLS` come from the shared owner-aware path when the receiver and one owned member are unique                                                       | PASS    |
| Language-adapter: free and member caller is the innermost function or method; a fact with no caller creates no relation                                          | PASS    |
| Language-adapter: Member facts may resolve on the shared path and must not get a competing `buildRelations` method edge                                          | PASS    |
| Language-adapter: multi-file free calls resolve only for a unique non-test package candidate set; zero or many yield no edge                                     | PASS    |

## Implementation status

`splitWorkspaceIdentity` returns null for `^[A-Za-z]:(?:[/\\]|$)` (`C:/helper.go`, `C:\helper.go`). `C:run.go` is a workspace identity `{ workspace: "C", relativePath: "run.go" }`. `goPackageFiles` skips a path before it computes a directory key when that split returns null (`go-language-adapter.ts` around the package-directory loop). An omitted path is not stored under `C:` or any other key. `goPackageFreeCallTargets` returns only the current file’s symbols when the caller path itself splits to null, so `C:/pkg/run.go` does not query peers either.

`goPackageFreeCallTargets` collects package-level `Function`, `Variable`, and `Class` symbols with no `parentId` from the current file and from `goPackageFiles` peers. `_test.go` paths are dropped while the index is built. Two distinct ids become the `'ambiguous'` sentinel. `buildRelations` emits `CALLS` only for `CallForm.Free`, and only when `importMap` misses and the package map holds one id that is not `call.callerSymbolId`.

`resolveImports` puts a name in `importMap` only when `qualifiedNames` already has that specifier. A Go dot import’s `localName` is `.`, not an exported function name, so dot imports do not add free-call candidates. That satisfies “must not widen”; the optional unique-target contribution is unused.

`extractCallFactsFromData` emits `CallForm.Free` only when the callee identifier is not lexically shadowed. It emits `CallForm.Member` for a selector only when the operand is not an unshadowed identifier (`qualifiedSelector`). Parameters, receivers, and other lexical bindings stay Member (`st.Save`, `s.B`, `s.repo.Find`). An unshadowed identifier such as `auth.NewUser()` after `import "example.com/go-auth"` is a qualified-reference call fact and not Member. The adapter emits no `CallForm.Static`.

`findTypeIdentifiers` returns on `qualified_type` without visiting children, so `emitUppercaseTypeIds` does not publish `User` from `models.User` or `*models.User`. `goNamedTypeName` returns undefined when the spelling contains `.` after one leading `*` strip, so name-to-type bindings for parameters, receivers, and fields are not created. Composite literals call `addFact(CallForm.Constructor, …)` only when `typeNode.text()` has no `.` and matches an uppercase identifier. Qualified composites stay on the qualified construct path (`qualifiedTypeNode`).

Method `CALLS` are not written in the free-call loop. Indexer tests show the shared path linking a typed param, an interface param, and `s.repo.Find`, and not linking an unknown receiver, a package selector, or `u.Save()` when `u` is `models.User`.

Free and member `callerSymbolId` comes from `createCallableContainmentIndex` with `GO_CALLABLE_KINDS` (`Function`, `Method`). Missing callers are skipped in `buildRelations`. Qualified-reference `sourceSymbolId` uses the wider `GO_TYPE_CONTAINER_KINDS` index, so a package-level variable can own a qualified fact. Function literals are lexical scopes, not callable symbols.

## Discrepancies

None. The three previous failures (`GO-FREE-DRIVE`, `GO-QUAL-TYPE`, `GO-MEMBER-PKG`) match the merged text in current source.

- **Drive letter.** `goPackageFiles` no longer keys `C:/helper.go` as directory `C:`. The reverse fixture (`C:/helper.go` helper, `C:run.go` caller) expects zero `CALLS`.
- **Qualified type.** The nested `type_identifier` walk stops at `qualified_type`. `goNamedTypeName` still rejects a spelling that contains `.`.
- **Declared package name.** Member exclusion is “unshadowed identifier”, not “import `localName` equals the last path segment”, so `auth` versus `go-auth` is not `CallForm.Member`.
- **Qualified composite.** Constructor emission requires type text without `.`.
- **Recursive free call.** `calleeId === call.callerSymbolId` continues without a `CALLS` edge.

## Test coverage

| Behavior                                                                                                 | Coverage                                                                                                                               |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Drive-letter caller `C:/pkg/run.go` versus workspace helper `C:helper.go`                                | Covered. `given a drive-letter file and workspace C, when free-call candidates are built, then they do not share a CALLS edge`         |
| Reverse: workspace caller `C:run.go` versus drive-letter helper `C:/helper.go`                           | Covered. `given workspace C and a drive-letter helper, when free-call candidates are built, then they do not share a CALLS edge`       |
| Qualified `models.User` parameter does not publish simple `User` or binding name `u`                     | Covered. `given a qualified parameter and composite literal, when facts are extracted, then the simple name is not published`          |
| `*models.User`                                                                                           | Same `qualified_type` return and `goNamedTypeName` `.` check. No separate fixture                                                      |
| Qualified composite `models.User{}` is not `CallForm.Constructor` and remains a qualified construct fact | Covered in that same test                                                                                                              |
| Declared package name `auth` versus path `go-auth` is not `CallForm.Member`                              | Covered. `given a declared package name that differs from the path segment, when the selector is called, then it is not a Member fact` |
| Recursive `helper()` emits no self `CALLS`                                                               | Covered. `given a recursive package function, when buildRelations runs, then it emits no self CALLS`                                   |
| Titles for those cases                                                                                   | `given` / `when` / `then`                                                                                                              |
| Unique, ambiguous, and `_test.go` free calls                                                             | Covered in `go-language-adapter.spec.ts`                                                                                               |
| Shadowed free name (`ViaParam`, `ViaLocal`, `ViaVar`)                                                    | Covered (`emits no CALLS when a parameter or local binds the called name`). Title is not given/when/then                               |
| Value selector Member facts and shared-path method `CALLS`                                               | Covered (`go-language-adapter.spec.ts` and `index-code-graph.go-method-calls.spec.ts`; indexer titles use `Given` / `When` / `Then`)   |
| Dot-import free-call candidate                                                                           | Missing. Allowed: code does not add one                                                                                                |
| Language-adapter caller / Member / multi-file bullets                                                    | Covered by the Go adapter and indexer tests above                                                                                      |

## Missing tests

- A parameter or field typed `*models.User` with one workspace type named `User`: expect no binding whose name or target is `User`.
- A dot import of a unique package-level function: optional, because the requirement only allows that candidate.

## Summary counts

- requirements checked: 12
- pass: 12
- fail: 0
- gap: 0

FAIL ids: none
