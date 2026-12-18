# Spec compliance: graph-flows-03-php-this-and-namespace-calls

Audit date: 2026-12-18. Change state: verifying. Spec: `code-graph:php-language-adapter`. Requirement: PHP enclosing this, promoted properties, and same-namespace calls.

## Executive summary

Current code matches the merged requirement's 19 scenarios. The defects called out by earlier audits (qualified-name tail, cross-workspace namespace, unset promoted `targetSymbolId`, `$this` homonyms, static method-only targets, test-category exclusion, trait/enum `this`, and intersection/nullable promotions) hold in the current implementation and in the current tests.

**Verdict: Compliant with observations.**

|           |                                                                                                                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scenarios | 19 pass, 0 partial, 0 fail                                                                                                                                                                                                                                                                                             |
| Blocking  | none                                                                                                                                                                                                                                                                                                                   |
| Soft      | promoted lookup counts every symbol while the requirement says class-like; several requirement clauses are implemented and untested (class-constant and enum-case `$this`, same-namespace property homonym, namespaced same-file single edge, cross-workspace promoted `Repo`, `Function` kind on the shared resolver) |
| Tests     | 159 passed in `php-language-adapter.spec.ts`                                                                                                                                                                                                                                                                           |

Blocking: none.

Soft:

- Promoted `CALLS` uniqueness is any same-named symbol in the caller workspace; the requirement text says class-like. Design documents the any-symbol count. Scenarios use only classes and pass.
- Untested, with the code already rejecting or skipping them: `$this` on a lone class constant or enum case; a same-namespace static property homonym; a namespaced same-file call producing exactly one edge; a `Repo` in another workspace not changing the promoted count; `resolveCallTarget` also accepting `SymbolKind.Function`.

## Detailed findings

# Partial: code-graph:php-language-adapter

Requirement audited: **PHP enclosing this, promoted properties, and same-namespace calls**.

Scope is the merged requirement and its scenarios, judged against current code. Depth-1 dependencies were spot-checked only where this requirement touches them: `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`.

Graph: `code-graph` workspace reported `CONTENT_HASH_CHANGED` before search. `graph index` was run first. Symbols used: `PhpLanguageAdapter.sameNamespaceRelations` (`php-language-adapter.ts:2153`), `resolveCallTarget` (`scoped-binding-environment.ts:844`).

## Requirement summary

The merged requirement has three behaviors:

1. Bind receiver `this` on the enclosing class, trait, or enum (not an interface). Emit `CALLS` only when that owner has exactly one child id of the callee name and that child is a method. Do not invent a missing member. Do not prefer a method when another child shares the name.
2. A promoted constructor parameter with exactly one class-like type spelling emits a property binding whose `targetSymbolId` stays unset at analysis time. `$this->property->method()` emits `CALLS` only when the caller's workspace has exactly one indexed class-like symbol of that simple name and that type has exactly one method child of the callee name. Same-file declarations count. Missing, primitive, union, intersection, and nullable spellings emit no binding and no edge.
3. An unqualified class, constructor, or function reference with no `\` and no matching `use` resolves inside the file's declared namespace and workspace when exactly one indexed non-test declaration of that simple name exists there. Static `CALLS` requires exactly one child and that child must be a method. Qualified text is recorded as `metadata.phpQualifiedName` and must not resolve through the simple tail. Same-namespace resolution must not cross workspaces, test-category files, or a name already bound by `use` or a same-file declaration.

## Scenario results

| #   | Scenario                                                                    | Result | Evidence                                                                                                                                       |
| --- | --------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Instance calls on the enclosing class resolve without a visibility modifier | pass   | `resolves enclosing $this calls without a namespace`                                                                                           |
| 2   | The same enclosing-class calls resolve inside a declared namespace          | pass   | `resolves enclosing $this calls inside a declared namespace`                                                                                   |
| 3   | An inherited member is not required and is not invented                     | pass   | `does not invent an inherited $this member on the enclosing class`                                                                             |
| 4   | A promoted constructor property types the following member call             | pass   | `types $this->repo->find() from a promoted constructor property`                                                                               |
| 5   | Two indexed promoted types emit the binding and no edge                     | pass   | `emits a promoted property binding and no edge when the type is not unique`                                                                    |
| 6   | A unique promoted type in another file types the member call                | pass   | `types a promoted property from a unique class in another file`                                                                                |
| 7   | A trait and an enum bind this and an interface does not                     | pass   | `binds this on a trait and an enum and not on an interface`                                                                                    |
| 8   | A non-method or a homonym on this emits no call                             | pass   | `does not call a property or a same-name method and property through this`                                                                     |
| 9   | A same-namespace method that shares its name emits nothing                  | pass   | `does not call a same-namespace method that shares its name with a constant`                                                                   |
| 10  | A qualified reference records the qualifier flag                            | pass   | `records phpQualifiedName on qualified call facts only`                                                                                        |
| 11  | A test-category declaration is not a same-namespace target                  | pass   | `does not resolve a same-namespace name declared only in a test file`                                                                          |
| 12  | A promoted parameter without one class-like type emits nothing              | pass   | `emits no promoted binding when the type is missing, primitive, or a union` (cases include `Repo\|Other`, `Repo&Other`, `?Repo`, `Repo\|null`) |
| 13  | An unqualified name resolves once inside the same namespace                 | pass   | `resolves unqualified same-namespace calls without use`                                                                                        |
| 14  | Ambiguous or foreign short names stay unresolved                            | pass   | `leaves ambiguous, foreign, and imported short names unresolved by namespace index`                                                            |
| 15  | A unique same-namespace class loses to an existing use import               | pass   | `keeps a use import when the same short name is unique in the caller namespace`                                                                |
| 16  | A qualified name is not reduced to the caller namespace                     | pass   | `does not resolve qualified names through the caller namespace tail`                                                                           |
| 17  | The same namespace in another workspace stays unresolved                    | pass   | `does not match the same namespace in another workspace`                                                                                       |
| 18  | A same-namespace static call does not target a non-method                   | pass   | `does not emit CALLS when the only same-named member is a class constant`                                                                      |
| 19  | A framework loader fact is left in place                                    | pass   | `keeps the loadModel import when the enclosing class has no loadModel method`                                                                  |

Counts: **19 pass, 0 partial, 0 fail**.

## Implementation status

### Enclosing `$this`

`extractBindingFactsFromData` still emits `self` and `static` for class, trait, interface, and enum. It emits receiver `this` with `targetSymbolId` set to the enclosing symbol only when the node is not `interface_declaration` (`php-language-adapter.ts` 2746–2772). Trait and enum declarations take that arm. Interface methods therefore have no `this` binding.

`$this->method()` is stored as `CallForm.Member` with receiver `this` (`3181–3209`). `resolveCallTarget` collects children with `parentId === receiver.id` and the callee name, then `selectSingleSymbol` keeps a target only when one distinct id remains (`scoped-binding-environment.ts` 851–868, 888–891). The kind check runs after that count. A property plus a method is two ids, so nothing is emitted and the method is not preferred. A unique property fails the method-or-function check. Class constants and enum cases are `SymbolKind.Property`, so the same check rejects them. `walkClassBody` emits `method_declaration` as `SymbolKind.Method` only (`3632–3648`), so a PHP class child is not a function.

`missing` is not synthesized. `$this->inherited()` looks only at children of `Widget`, so a base-class method is not copied onto the enclosing owner. `self::` and `static::` still resolve in `resolves self:: and static:: calls to methods of the enclosing class`.

### Promoted properties

`property_promotion_parameter` emits `BindingSourceKind.Property` only when the type text has no `|`, `&`, or `?`, the tail is not in `PHP_PRIMITIVE_PROMOTION_TYPES`, and the tail matches `/^[A-Z]/` or a leading `\` (`2819–2864`, primitive set at `96–111`). `targetSymbolId` is passed as `undefined`. Scope is the enclosing class, trait, or enum, so sibling methods can see the binding. Missing type, primitive, union, intersection, nullable, and null-union spellings produce no property binding.

`$this->repo->find()` stores receiver `repo` (`3187–3191`). Resolution is `findByName(targetName, workspacePrefix)` (`findTargetCandidates` 685–697, `extractWorkspacePrefix` 704–707, `InMemoryIndexSession.findSymbolsByName` 509–515). The prefix is `workspace:`, so another workspace's `Repo` does not enter the count. Two `Repo` symbols in the caller workspace leave the binding in place and produce no `CALLS`. One `Repo` in another file of the same workspace still produces `CALLS` to `find`. A same-file `Repo` is included in that count; it does not win by being local.

### Same namespace

`sameNamespaceRelations` (`2153–2273`) returns immediately when `analysis.namespace` is empty. Candidates must share that namespace, share `splitWorkspaceIdentity(...).workspace` (two missing identities match each other), and must not be `getFileCategory === 'test'`. `FileCategory` is `'source' | 'test' | 'ignored'`. Top-level symbols are grouped as type (`Class`, `Interface`, `Enum`, `Type`) or function. Traits are extracted as `Type`, so they stay in the type group. A group length other than 1 emits nothing.

Call facts whose raw constructor, callee, or static scope contains `\` set `metadata.phpQualifiedName` while the stored name stays the simple tail (`3113`, `3134`, `3176`). `sameNamespaceRelations` skips that flag (`2213`) and also skips a stored name that still contains `\`. `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()` therefore cannot hit `App\Demo\Helper` / `helper` through the tail. An unqualified `Helper::run()` does not get the flag.

Static `CALLS` requires exactly one child of the callee name and `SymbolKind.Method` (`2245–2251`). A constant, or a constant plus a method, both fail that test. A property child would fail it the same way because properties are separate symbol ids.

Names already present as `ImportedType`, `FileGlobal`, or `Receiver`, or as a top-level symbol in the calling file, are skipped (`2192–2230`). The file-global / same-file path in `resolveCallTarget` remains the only edge, and `buildRelations` does not add `php-same-namespace`. A `use` name stays on the import target. `Helper::run()` in `ws-b` does not target `ws-a`. `$this->loadModel('User')` still emits file `IMPORTS` and does not gain an enclosing-member `CALLS` edge; member calls are skipped by `sameNamespaceRelations`.

## Previously reported defects

| Claimed fix                                                                                                                                                                         | Current behavior                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualified names must not resolve via the simple tail                                                                                                                                | Held. Tail is stored; `phpQualifiedName` blocks same-namespace lookup. Tests cover the four qualified forms in the scenario plus the metadata flag on the three fully qualified forms.      |
| Same namespace must not cross workspaces                                                                                                                                            | Held. Workspace identity is compared before grouping.                                                                                                                                       |
| Promoted `targetSymbolId` stays unset. Same-file `Repo` plus another `Repo` in the workspace emits the binding and no `CALLS`. A unique `Repo` in another file still emits `CALLS`. | Held for the same-workspace case the scenario and design describe. `targetSymbolId` is unset on the fact. The ambiguous test asserts the field. The unique other-file test asserts `CALLS`. |
| `$this` `CALLS` only for a unique method or function child. A unique property is not a target. Two child ids emit nothing. No member-form tie-break.                                | Held. Count by id happens before the kind check.                                                                                                                                            |
| Same-namespace static `CALLS` only when exactly one child exists and it is a method. Method plus constant named `run` emits nothing.                                                | Held.                                                                                                                                                                                       |
| Test-category files are excluded from the candidate set                                                                                                                             | Held. Exact category `'test'`.                                                                                                                                                              |
| Trait and enum bind `this`; interface does not                                                                                                                                      | Held.                                                                                                                                                                                       |
| Intersection, nullable, and null-union promotions emit no binding                                                                                                                   | Held. The test title mentions union; the cases also include `Repo&Other`, `?Repo`, and `Repo\|null`.                                                                                        |

## Discrepancies

No scenario failure. No blocking implementation defect against the merged scenarios.

### Soft — promoted uniqueness says "class-like", the lookup counts every symbol

The requirement says `$this->property->method()` emits `CALLS` only when exactly one indexed **class-like** symbol of that simple name exists in the caller's workspace. `resolveBindingTarget` returns a target only when `findByName` yields exactly one symbol of any kind (`scoped-binding-environment.ts` 670–676). A function or method named `Repo` in the same workspace would suppress the edge even if only one class `Repo` exists.

`design.md` (lines 118 and 169) states that algorithm on purpose: any second symbol of the simple name suppresses the edge, including a same-file declaration. The scenarios only use classes, and those pass. This is a wording tension between the merged sentence and the design, not a failed scenario.

### Soft — untested clauses that the code already implements

- `$this` rejection of a unique **class constant** or **enum case**. The requirement lists them with properties. The scenario and test cover a property, and property plus method. Constants and enum cases are `SymbolKind.Property`, so the kind check after the unique-id count rejects them. No test calls `$this->run()` when `run` is only a constant or only an enum case.
- Same-namespace static homonym that is a **property**. Method plus class constant, and constant-only, are tested. A property child would make `members.length !== 1` and emit nothing. That property case is not tested.
- Namespaced same-file call must keep the file-global edge and must not add a second `php-same-namespace` edge. The skip is `boundNames` / `localTopLevel` (`2192–2230`). The older same-file test (`resolves Class::method() for a class declared in the same file`) has no namespace, so `sameNamespaceRelations` returns before that skip matters.
- A second `Repo` in a **different** workspace must not change the caller-workspace count. `findByName` is prefixed with `workspace:`. The ambiguous promoted test uses two classes in workspace `ws`. No test pairs a caller-workspace `Repo` with a `Repo` in another workspace.
- Shared `resolveCallTarget` accepts `SymbolKind.Function` as well as `Method`. The requirement text for `$this` says the unique child is a method. `design.md` line 107 says method or function. PHP class bodies emit only `method_declaration` as `Method`, so the extra kind is not a PHP `$this` target today.

## Test coverage

`pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts`

Result: **159 passed**, 1 file, 3.16s. The 19 tests inside `enclosing this, promoted properties, and same-namespace calls` map one-to-one onto the 19 scenarios. They were not edited.

`self` / `static` retention is covered by the existing test `resolves self:: and static:: calls to methods of the enclosing class`, which also passed in this run.

## Dependency spot-check

No contradiction that would make this requirement illegal under a depth-1 contract.

- `code-graph:language-adapter` **Call resolution** allows persisted `CALLS` from `buildRelations` against a deterministic non-test namespace candidate set, and it forbids a second speculative member edge for a call that scoped bindings already resolve. `sameNamespaceRelations` skips `CallForm.Member` and skips names already bound by `use`, file-global, or receiver facts. Zero or many candidates emit nothing.
- **Qualified reference resolution** ("MUST NOT search symbols by name") applies to `qualifiedReferenceFacts`. This feature does not use `findSymbolByQualifiedName`. Design line 156 says the qualified-name map collapses duplicates and must not be used here.
- **Scoped binding fact extraction** requires deterministic `this` / `self` receiver facts. The adapter still emits `self` and `static`, and adds `this` for class, trait, and enum.
- **Built-in adapter specialization** allows the PHP spec to be stricter than the shared port. Requiring a method child and refusing a tie-break is stricter, and it matches symbol-model.
- `code-graph:symbol-model` **Owner-aware member and static call resolution** says more than one child id after owner filtering emits no `CALLS` and the resolver must not pick a homonym. `selectSingleSymbol` dedupes by id before the kind check. That is the no-tie-break rule. Promoted calls use the same path, so a property and a method named `find` on `Repo` also emit nothing, which keeps the shared rule intact.
- `code-graph:workspace-integration` **Cross-workspace import resolution** resolves fully qualified PHP names through the qualified-name map and does not search a target workspace by simple name. Same-namespace grouping compares workspace identity and drops a different workspace. Promoted type lookup uses the caller workspace prefix. Test-category files are excluded from the same-namespace set, consistent with the import rule that test files are not resolution targets.

## Summary counts

| Item              | Count                                                     |
| ----------------- | --------------------------------------------------------- |
| Scenarios         | 19                                                        |
| Pass              | 19                                                        |
| Partial           | 0                                                         |
| Fail              | 0                                                         |
| Blocking          | 0                                                         |
| Soft              | 2 groups (wording tension; untested clauses listed above) |
| Adapter tests run | 159 passed                                                |
