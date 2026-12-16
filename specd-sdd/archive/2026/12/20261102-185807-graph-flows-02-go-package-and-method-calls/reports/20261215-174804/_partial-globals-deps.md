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
