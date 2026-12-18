# Spec compliance — graph-flows-03-php-this-and-namespace-calls

- Mode: change
- Timestamp: 20261218-092711
- Specs: `code-graph:php-language-adapter` (dependencies checked for contradiction only)
- Verdict: **Compliant with observations**
- Requirements checked: 1
- Scenarios checked: 26
- Blocking: 0
- Observations: 2

The three scenarios added in this pass pass. Behavior matches the merged requirement. The observations are untested clauses on unique promoted `targetSymbolId` and the qualified simple tail.

## Aggregate

| Spec                            | Requirements | Scenarios | Blocking | Observations | Verdict                     |
| ------------------------------- | -----------: | --------: | -------: | -----------: | --------------------------- |
| code-graph:php-language-adapter |            1 |        26 |        0 |            2 | Compliant with observations |

## Detailed Findings

# Partial: code-graph:php-language-adapter

Audit scope is the merged requirement **PHP enclosing this, promoted properties, and same-namespace calls** in change `graph-flows-03-php-this-and-namespace-calls` (spec preview + verify preview). Depth-1 dependencies and project-wide contracts were checked only for contradictions with this requirement. Graph: `code-graph` was content-dirty (`contentFresh: false`, workspace reason `CONTENT_HASH_CHANGED`); `graph index` was run before symbol search.

Neither spec nor code was treated as automatically right. Behavior below matches the merged requirement. The two observations are untested clauses, not contradictory behavior.

## Requirements Summary

The requirement has four normative groups:

1. **`$this`.** Bind receiver `this` to the syntactically enclosing class, trait, or enum (not an interface). `self` / `static` stay. Emit `CALLS` only when that owner has exactly one child of the callee's simple name and that child is a method or a function. A property, class constant, or enum case is not a target. Multiple child ids suppress the edge and must not prefer the method. Do not invent a member, including inherited members.
2. **Promoted constructor properties.** One class-like type spelling produces a property binding whose name has no `$`. `targetSymbolId` is not set during file analysis. Later uniqueness is top-level `Class` / `Interface` / `Enum` / `Type` in the caller workspace only. A function, method, property, or constant with that simple name does not count. A class-like symbol in another workspace does not count. The same-file declaration is not exempt. Two class-like symbols (class, interface, trait, or enum) keep the binding with no target and emit no `CALLS` edge. No type, a primitive, or a union, intersection, or nullable spelling emits neither binding nor edge.
3. **Same-namespace short names.** An unqualified class, constructor, or function reference with no `\` and no matching `use` resolves in the file's namespace and workspace when the matching candidate set contains exactly one indexed non-test declaration. Class-like names and function names are separate sets and must not suppress each other. Skip `CallForm.Member`, `phpQualifiedName`, names that still contain `\`, `ImportedType` / `FileGlobal` / `Receiver` bindings, same-file top-level names, other workspaces, and `test` files. Static `CALLS` only when exactly one child exists and it is `SymbolKind.Method`. A same-file declaration keeps its existing file-global edge and must not gain a second same-namespace edge. An existing `use` wins over a unique same-namespace short name.
4. **Qualified spellings and non-goals.** A written name that contains `\` keeps the simple tail on the call fact and sets `CallFact.metadata.phpQualifiedName`. This requirement does not require `CALLS` for an ancestor-only member, an unindexed receiver type, or a registered framework loader, and it must not invent a member or replace a loader fact.

## Implementation Status

Implemented and aligned with the requirement.

| Clause                                                                  | Where                                                                            | What the code does                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `$this` on class, trait, enum; not interface                            | `php-language-adapter.ts:2759-2771`                                              | Receiver binding `this` with `targetSymbolId` of the enclosing type. `interface_declaration` is skipped. `findEnclosingPhpTypeDeclaration` (`:118-128`) walks only class, trait, and enum.                                                                                                                                                                |
| `$this` / promoted member `CALLS` only for one Method or Function child | `scoped-binding-environment.ts:862-879`                                          | Owner filter is `parentId === receiver.id` and simple name. `selectSingleSymbol` drops homonyms. A sole property, constant, or enum case (`SymbolKind.Property`) returns undefined.                                                                                                                                                                       |
| Parents used by that filter                                             | `reference-fact-helpers.ts:844-910`                                              | `withEnclosingTypeParents` sets `parentId` of methods and properties to the enclosing Class, Interface, Type, or Enum.                                                                                                                                                                                                                                    |
| Promoted binding, no analyze-time target                                | `php-language-adapter.ts:2819-2860`                                              | `property_promotion_parameter` emits `BindingSourceKind.Property` only for one class-like spelling. The `addFact` call passes `targetSymbolId` as `undefined` (`:2859`). `                                                                                                                                                                                | `, `&`, and `?` are rejected; the primitive set is case-insensitive (`:96-111`, `:2831-2835`). |
| Later class-like uniqueness, caller workspace                           | `scoped-binding-environment.ts:670-707` and `in-memory-index-session.ts:509-514` | Property facts keep only top-level `Class`, `Interface`, `Enum`, or `Type`. `findByName` is prefixed with `workspace:` from the binding file, so `ws:` does not match `ws-b:`. Functions and members fail the kind or `parentId` filter. Two remaining ids return undefined, so the binding stays and no `CALLS` / `USES_TYPE` edge is emitted.           |
| Traits count as class-like                                              | `php-language-adapter.ts:3398-3404`                                              | Traits are `SymbolKind.Type`, which both the property filter and `sameNamespaceRelations` treat as class-like.                                                                                                                                                                                                                                            |
| Same-namespace candidate sets                                           | `php-language-adapter.ts:2153-2272`                                              | Separate `type` and `function` groups. Skips other workspaces, `getFileCategory === 'test'`, symbols with `parentId`, `CallForm.Member`, `phpQualifiedName`, embedded `\`, and names bound as `ImportedType`, `FileGlobal`, or `Receiver`, plus same-file top-level simple names. Static `CALLS` requires `members.length === 1` and `SymbolKind.Method`. |
| Qualified tail and flag                                                 | `php-language-adapter.ts:1159-1168`, `:3092-3176`                                | Constructor, free, and static facts store `getPhpClassTail` and set `metadata.phpQualifiedName` only when the written text contains `\`.                                                                                                                                                                                                                  |
| Loader left in place                                                    | `php-language-adapter.ts:2946-2969`, `:2130`                                     | `$this->loadModel` still records the framework binding. The member call is not a same-namespace candidate. With no `loadModel` child, `resolveCallTarget` adds no `CALLS`. Dynamic-loader `IMPORTS` is unchanged.                                                                                                                                         |

`resolveCallTarget` is the shared Member/Static path (`scoped-binding-environment.ts:855-879`). It does not prefer a method over another child id. Same-namespace static calls repeat the method-only check in the adapter (`:2245-2251`) because that path does not go through `resolveCallTarget` (the caller has no receiver binding for the other file's type).

Symbol-model owner-aware resolution is satisfied: candidates are restricted by `parentId`, the file path is not the only filter, and more than one id produces no edge. Workspace-integration still allows exact qualified-name and `use` resolution across workspaces; this requirement only refuses the short-name rule for those spellings. No architecture, testing, or conventions contradiction was found for this requirement.

## Discrepancies

### Blocking

None. Inspected behavior matches the MUSTs. The three previously missing scenarios are specified and their THEN clauses are asserted.

### Observations

1. **Unique promoted bindings do not assert `targetSymbolId` (observation, coverage).** The requirement says analysis never sets the promoted binding's target. Ambiguous cases assert `targetSymbolId` is undefined (`php-language-adapter.spec.ts:1123-1127` and `:1505-1509`). The unique-type successes (`:734-756`, `:1136-1160`, `:1324-1356`, `:1445-1482`) assert only the `CALLS` edge. The emission site always passes `undefined` (`php-language-adapter.ts:2850-2859`), so this is not a behavior contradiction. A later branch that set the target only when the type is unique would not be caught by the success tests.
   - Spec reading: the MUST applies on every promoted binding, including the unique case that emits `CALLS`.
   - Code reading: one `addFact` path covers unique and ambiguous cases, and the ambiguous tests already lock that argument.

2. **Qualified simple tail is not asserted (observation, coverage).** The requirement says the stored name remains the simple tail while `phpQualifiedName` records the qualifier. `records phpQualifiedName on qualified call facts only` (`:1272-1301`) asserts the flag on the three qualified facts and its absence on unqualified `Helper::run()`. `does not resolve qualified names through the caller namespace tail` (`:1035-1068`) asserts those four spellings, including relative `Other\Helper::run()`, do not gain a same-namespace edge. Neither test asserts `name` / `receiverName` is `Helper` or `helper`. The implementation does use `getPhpClassTail` (`php-language-adapter.ts:3100-3104`, `:3122-3125`, `:3158-3162`, `:1159-1168`). A regression that stored the raw qualified spelling and still set the flag would keep the flag test green; same-namespace would still skip because of the flag or a remaining `\`.
   - Spec reading: tail and flag are both required.
   - Code reading: both are implemented; only the flag and the "no same-namespace edge" consequence are locked by tests.

## Test Coverage

Session note: PHP adapter tests were reported as 166 passed. This pass did not re-run them. Assertions below were read from the spec file; they match the implementation paths above.

| Scenario                                                                    | Test                                                                                         | THEN asserted                                                                                                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Instance calls on the enclosing class resolve without a visibility modifier | `resolves enclosing $this calls without a namespace` (`:696`)                                | Yes. `first` and `second` call `_helper`, `third` calls `build`, `fourth` has no `CALLS`, no `missing` symbol (`:667-694`).                                              |
| The same enclosing-class calls resolve inside a declared namespace          | `resolves enclosing $this calls inside a declared namespace` (`:700`)                        | Yes. Same helper, with `namespace App\Demo`.                                                                                                                             |
| An inherited member is not required and is not invented                     | `does not invent an inherited $this member on the enclosing class` (`:707`)                  | Yes. No `CALLS` from `fifth`. No `inherited` symbol whose `parentId` is `Widget`.                                                                                        |
| A promoted constructor property types the following member call             | `types $this->repo->find() from a promoted constructor property` (`:734`)                    | Yes. `CALLS` from `useRepo` to `find`. Does not assert `targetSymbolId` (observation 1).                                                                                 |
| Two indexed promoted types emit the binding and no edge                     | `emits a promoted property binding and no edge when the type is not unique` (`:1109`)        | Yes. Property binding `repo`, `targetSymbolId` undefined, no `CALLS` from `useRepo`. Same-file `Repo` is in the workspace count.                                         |
| A unique promoted type in another file types the member call                | `types a promoted property from a unique class in another file` (`:1136`)                    | Yes. `CALLS` to `find` on `ws:src/Repo.php`.                                                                                                                             |
| A trait and an enum bind this and an interface does not                     | `binds this on a trait and an enum and not on an interface` (`:1163`)                        | Yes. Trait and enum `CALLS` from `first` to `_helper`. Interface has no receiver binding `this`.                                                                         |
| A non-method or a homonym on this emits no call                             | `does not call a property or a same-name method and property through this` (`:1214`)         | Yes. Property-only `label()` and property+method `run()` emit no `CALLS`.                                                                                                |
| A same-namespace method that shares its name emits nothing                  | `does not call a same-namespace method that shares its name with a constant` (`:1253`)       | Yes. `const run` plus `function run()` produces no `CALLS` from `buildRelations`.                                                                                        |
| A qualified reference records the qualifier flag                            | `records phpQualifiedName on qualified call facts only` (`:1272`)                            | Yes. Exactly three facts have `phpQualifiedName`, and unqualified `Helper::run()` does not. Tail text is not asserted (observation 2).                                   |
| A test-category declaration is not a same-namespace target                  | `does not resolve a same-namespace name declared only in a test file` (`:1304`)              | Yes. The only `Helper` is registered `category: 'test'`. No `CALLS`.                                                                                                     |
| A non-type symbol does not disturb a unique promoted type                   | `keeps a promoted call when a function and another workspace share the type name` (`:1324`)  | Yes. `CALLS` targets `find` on `ws:src/Repo.php` while `function Repo()` and `ws-b` class `Repo` are indexed.                                                            |
| A member with the type name does not count                                  | `keeps a promoted call when members share the type name` (`:1445`)                           | Yes. Other file has property `$Repo`, `const Repo`, and `function Repo()`. `CALLS` still targets class `Repo::find` on `ws:src/Repo.php`.                                |
| A second interface, trait, or enum suppresses the promoted edge             | `suppresses a promoted call for a second interface, trait, or enum` (`:1485`)                | Yes. Each of interface, trait, and enum is a separate session with class `Repo`. Each asserts binding `repo`, `targetSymbolId` undefined, and no `CALLS` from `useRepo`. |
| A class and a function with the same simple name stay independent           | `resolves a class and a function that share a simple name` (`:1519`)                         | Yes. `Helper::run()` `CALLS` method `run`. `Helper()` `CALLS` function `Helper`.                                                                                         |
| A class constant or enum case is not a this call                            | `does not call this when the only member is a class constant or an enum case` (`:1359`)      | Yes. Neither `go` emits `CALLS`.                                                                                                                                         |
| A same-namespace property homonym emits nothing                             | `does not emit a same-namespace call when a property shares the method name` (`:1395`)       | Yes. `public $run` plus `function run()` produces no `CALLS`.                                                                                                            |
| A namespaced same-file call keeps one file-global edge                      | `keeps one file-global edge for a namespaced same-file call` (`:1414`)                       | Yes. `resolveCalls` has exactly one `CALLS` from `go` to `run`. `buildRelations` has no `php-same-namespace` relation.                                                   |
| A promoted parameter without one class-like type emits nothing              | `emits no promoted binding when the type is missing, primitive, or a union` (`:759`)         | Yes. No type, `int`, `Repo\|Other`, `Repo&Other`, `?Repo`, and `Repo\|null` each lack a property binding `repo` and a `CALLS` edge from `useRepo`.                       |
| An unqualified name resolves once inside the same namespace                 | `resolves unqualified same-namespace calls without use` (`:794`)                             | Yes. `Helper::run()` `CALLS` `run`, `new Helper()` `CONSTRUCTS` the class, `helper()` `CALLS` the function.                                                              |
| Ambiguous or foreign short names stay unresolved                            | `leaves ambiguous, foreign, and imported short names unresolved by namespace index` (`:866`) | Yes. Two `App\Demo` classes and an `App\Other` caller produce no `CALLS`. `use Other\Ns\Helper` `CALLS` the imported `run` and adds no `php-same-namespace` edge.        |
| A unique same-namespace class loses to an existing use import               | `keeps a use import when the same short name is unique in the caller namespace` (`:968`)     | Yes. `CALLS` targets `Other\Ns` `run`, not `App\Demo` `run`, and there is no `php-same-namespace` relation.                                                              |
| A qualified name is not reduced to the caller namespace                     | `does not resolve qualified names through the caller namespace tail` (`:1035`)               | Yes. `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()` produce no `php-same-namespace` edge to the `App\Demo` symbols.         |
| The same namespace in another workspace stays unresolved                    | `does not match the same namespace in another workspace` (`:1071`)                           | Yes. `ws-a` class and `ws-b` caller produce no `CALLS`.                                                                                                                  |
| A same-namespace static call does not target a non-method                   | `does not emit CALLS when the only same-named member is a class constant` (`:1090`)          | Yes. Constant-only `Helper::run()` produces no `CALLS`.                                                                                                                  |
| A framework loader fact is left in place                                    | `keeps the loadModel import when the enclosing class has no loadModel method` (`:1570`)      | Yes. `IMPORTS` to `php-app:app/models/user.php` remains. No `CALLS` from `buildRelations` or from `index` via `resolveCalls`.                                            |

Shared `resolveCallTarget` rejection of a non-method is exercised by the `$this` property, property+method, constant, and enum-case tests, all of which call `resolveCalls` → `resolveDependencyFacts`. Constant-only and method+constant and property+method static calls are exercised through `buildRelations` → `sameNamespaceRelations`.

## Missing Tests

No scenario THEN is missing. Two requirement clauses are only partly locked:

- Unique promoted success paths do not read `binding.targetSymbolId`.
- Qualified facts are not asserted to store the simple tail (`Helper` / `helper`) rather than the raw spelling.

## Spec Dependency Chain

Checked for contradiction only. No contradiction with this requirement.

- `code-graph:symbol-model` — `CALLS` targets a callable symbol. Owner-aware Member/Static resolution requires `parentId` equality, forbids file-path as the only filter, and forbids picking among homonyms. `resolveCallTarget` (`:862-879`) matches that rule and adds the Method/Function gate the PHP requirement requires. Promoted property facts resolving to a unique type may also emit `USES_TYPE` under "Scoped binding relation output"; the PHP requirement does not forbid that edge.
- `code-graph:workspace-integration` — Pass 2 may resolve a fully qualified PHP name, and a `use`, across workspaces. This requirement refuses only the same-namespace short-name rule for `\` spellings and for other workspaces. `use` still wins (`:968`). Test files stay out of the same-namespace set, which is consistent with test files being excluded from exact qualified import lookup.
- `code-graph:language-adapter` — Loader-style `IMPORTS` stay adapter-owned. PHP namespace and `$this` rules stay in the PHP adapter. The shared resolver change is the language-neutral callable-kind gate, not PHP syntax.
- `default:_global/architecture` — Domain `scoped-binding-environment.ts` does not import the PHP adapter. Infrastructure calls the shared resolver.
- `default:_global/testing` and `default:_global/conventions` — Tests are Vitest `*.spec.ts` under `packages/code-graph/test/`, with explicit `expect` assertions and no snapshots. No portability or layering contradiction in this requirement's tests.

## Summary

- requirements checked: 1
- scenarios checked: 26
- blocking: 0
- observations: 2
- verdict: Compliant with observations

New scenarios:

- A member with the type name does not count: pass (`keeps a promoted call when members share the type name`)
- A second interface, trait, or enum suppresses the promoted edge: pass (`suppresses a promoted call for a second interface, trait, or enum`)
- A class and a function with the same simple name stay independent: pass (`resolves a class and a function that share a simple name`)
