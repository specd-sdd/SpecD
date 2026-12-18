# Spec compliance: graph-flows-03-php-this-and-namespace-calls

Date: 2026-12-18
Mode: change (requirement-scoped)
Change: `graph-flows-03-php-this-and-namespace-calls` (verifying)
Requirement: PHP enclosing this, promoted properties, and same-namespace calls
Spec: `code-graph:php-language-adapter` (merged preview)

## Executive summary

Current merged text matches current code for every scenario under this requirement. `$this` emits `CALLS` only for a single method or function child. Promoted property bindings stay untargeted during file analysis and resolve only to one top-level class, interface, enum, or trait (`SymbolKind.Type`) in the caller workspace. Same-namespace static calls require a single method child, skip test-category files, record `phpQualifiedName` for qualified names, and do not add a second edge for a same-file file-global call. Depth-1 spot checks of `code-graph:language-adapter`, `code-graph:symbol-model`, and `code-graph:workspace-integration` found no contradiction with this requirement.

`pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: 163 passed, 0 failed. 23 of those tests cover the 23 scenarios.

## Scenario results

23 pass, 0 partial, 0 fail.

| #   | Scenario                                                                    | Result |
| --- | --------------------------------------------------------------------------- | ------ |
| 1   | Instance calls on the enclosing class resolve without a visibility modifier | pass   |
| 2   | The same enclosing-class calls resolve inside a declared namespace          | pass   |
| 3   | An inherited member is not required and is not invented                     | pass   |
| 4   | A promoted constructor property types the following member call             | pass   |
| 5   | Two indexed promoted types emit the binding and no edge                     | pass   |
| 6   | A unique promoted type in another file types the member call                | pass   |
| 7   | A trait and an enum bind this and an interface does not                     | pass   |
| 8   | A non-method or a homonym on this emits no call                             | pass   |
| 9   | A same-namespace method that shares its name emits nothing                  | pass   |
| 10  | A qualified reference records the qualifier flag                            | pass   |
| 11  | A test-category declaration is not a same-namespace target                  | pass   |
| 12  | A non-type symbol does not disturb a unique promoted type                   | pass   |
| 13  | A class constant or enum case is not a this call                            | pass   |
| 14  | A same-namespace property homonym emits nothing                             | pass   |
| 15  | A namespaced same-file call keeps one file-global edge                      | pass   |
| 16  | A promoted parameter without one class-like type emits nothing              | pass   |
| 17  | An unqualified name resolves once inside the same namespace                 | pass   |
| 18  | Ambiguous or foreign short names stay unresolved                            | pass   |
| 19  | A unique same-namespace class loses to an existing use import               | pass   |
| 20  | A qualified name is not reduced to the caller namespace                     | pass   |
| 21  | The same namespace in another workspace stays unresolved                    | pass   |
| 22  | A same-namespace static call does not target a non-method                   | pass   |
| 23  | A framework loader fact is left in place                                    | pass   |

## Blocking vs soft

### Blocking

None.

### Soft

1. A method, property, or constant named `Repo` is excluded by the promoted class-like filter, and only a function homonym (plus a class in another workspace) is tested.
2. A second interface, trait, or enum counts toward promoted ambiguity, and only a second class is tested. PHP traits are `SymbolKind.Type`.
3. Same-namespace lookup is split into type and function groups, so a class and a function (or a top-level constant) with the same simple name do not suppress each other. The phrase "exactly one indexed non-test declaration of that simple name" can be read more broadly. No scenario collides those kinds.

## Verdict

**Compliant with observations**

## Detailed findings

# Partial: code-graph:php-language-adapter

Change: `graph-flows-03-php-this-and-namespace-calls` (verifying)
Spec: `code-graph:php-language-adapter`
Requirement: PHP enclosing this, promoted properties, and same-namespace calls
Source: merged `changes spec-preview` specs and verify artifacts
Graph: code-graph workspace was `CONTENT_KNOWN_STALE`; reindexed before symbol search. After index, workspace state is `current`.

## Requirements Summary

The merged requirement has three observable rules plus a non-invention clause:

1. **`$this`.** Bind receiver `this` to the enclosing class, trait, or enum (a method with no visibility modifier included). Do not bind `this` on an interface. Keep existing `self` and `static` receiver bindings. Emit `CALLS` only when that owner has exactly one child id of the callee name and that child is a method or a function. A property, class constant, or enum case is not a target. Two child ids emit nothing (no method tie-break). Do not invent a missing member.
2. **Promoted properties.** A `property_promotion_parameter` with exactly one class-like type spelling emits a property binding for the name without `$`, with no target symbol set during file analysis. `$this->property->method()` emits `CALLS` only when the caller's workspace has exactly one top-level class, interface, trait, or enum of that simple name and that type has exactly one method or function child of the callee name. A function, method, property, or constant of the same simple name does not count. A class-like symbol in another workspace does not count. A second class-like symbol in the same workspace, including one in the calling file, keeps the binding and emits no `CALLS`. No type, a primitive, or a union, intersection, or nullable spelling (`Repo|Other`, `Repo&Other`, `?Repo`, `Repo|null`) emits neither binding nor edge.
3. **Same-namespace calls.** An unqualified class, constructor, or function reference with no `\` and no matching `use` resolves in the file's namespace and workspace when exactly one indexed non-test declaration of that simple name exists on that namespace surface. Test-category files are excluded. `Helper::run()`, `new Helper()`, and `helper()` are in scope. The static form emits `CALLS` only when exactly one child exists and it is a method. A method that shares its name with a property or class constant gets no edge. A same-file declaration keeps its existing file-global edge and this rule adds no second edge. A resolved `use` keeps the import target. A written name that contains `\` records `metadata.phpQualifiedName` while the stored name stays the simple tail, and is not resolved by that tail. Do not match another namespace, another workspace, a test file, or more than one declaration.
4. **Non-invention.** No required `CALLS` for a member declared only on an ancestor, an unindexed receiver type, or a registered framework loader. Do not invent the member or replace the loader fact.

## Implementation Status

Conforms to the merged requirement on the current code paths below.

| Rule                                 | Where                                                                                                                     | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$this` / `self` / `static` bindings | `php-language-adapter.ts` `extractBindingFactsFromData` (~2759–2772)                                                      | Class, trait, and enum get a `Receiver` binding named `this` with `targetSymbolId` set to that type. Interface declarations skip `this`. `self` and `static` are still added for every class-like declaration, including interfaces.                                                                                                                                                                                                                                                                                                                                               |
| `$this` CALLS                        | `scoped-binding-environment.ts` `resolveCallTarget` (~862–879) and `selectSingleSymbol` (~899–902)                        | Member and static calls collect children with `parentId === receiver.id` and the callee name. `selectSingleSymbol` returns a symbol only when one distinct id remains. The selected child must be `SymbolKind.Method` or `SymbolKind.Function`. A lone property, class constant, or enum case (all `SymbolKind.Property`) is dropped. Two ids return undefined.                                                                                                                                                                                                                    |
| Promoted binding                     | `php-language-adapter.ts` (~2819–2864)                                                                                    | `property_promotion_parameter` emits `BindingSourceKind.Property` when the type text is one class-like spelling: no `\|`, `&`, or `?`, not in `PHP_PRIMITIVE_PROMOTION_TYPES`, and either Pascal-cased or a leading `\`. `targetSymbolId` is passed as `undefined`. `targetName` holds the simple tail.                                                                                                                                                                                                                                                                            |
| Promoted uniqueness                  | `resolveBindingTarget` (~671–680), `findTargetCandidates` (~696–707), `InMemoryIndexSession.findSymbolsByName` (~509–514) | Property facts resolve only to symbols with `parentId === undefined` and kind `Class`, `Interface`, `Enum`, or `Type`. PHP traits are extracted as `SymbolKind.Type` (`trait_declaration`, ~3398–3402). Functions, methods, properties, and constants fail that kind filter. `findByName` is prefixed with `workspace:`, so another workspace's symbol does not match. Two remaining ids leave the binding unresolved, so no `CALLS`. The binding fact itself still has no `targetSymbolId`.                                                                                       |
| Same-namespace edges                 | `sameNamespaceRelations` (~2153–2273), called from `buildRelations` (~2132)                                               | Groups top-level symbols in the caller namespace and workspace, skipping `getFileCategory === 'test'`. Type group is class / interface / enum / trait (`Type`). Function group is `SymbolKind.Function`. Static `CALLS` requires exactly one child and `SymbolKind.Method`. Constructors emit `CONSTRUCTS` to the type. Free calls emit `CALLS` to the function. Names already in a same-file top-level declaration, a `FileGlobal` / `ImportedType` / `Receiver` binding, or `metadata.phpQualifiedName` are skipped. Emitted edges use `metadata.reason = 'php-same-namespace'`. |
| Qualified tail                       | `extractCallFactsFromData` (~3077, 3113, 3134, 3176) and `getPhpClassTail` (~1159–1168)                                   | Constructor, free, and static facts set `metadata.phpQualifiedName` when the written receiver or callee contains `\`. The stored name is the last segment. `sameNamespaceRelations` skips those facts.                                                                                                                                                                                                                                                                                                                                                                             |
| Same-file static                     | File-global binding (~2735–2745) plus the skip in `sameNamespaceRelations` (~2192–2230)                                   | The class name is a `FileGlobal` binding with `targetSymbolId`. The same-namespace pass does not add a second edge. `resolveCallTarget` emits the single file-global `CALLS`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Loader left in place                 | `buildRelations` dynamic loaders (~2116–2130) and member resolution                                                       | `$this->loadModel(...)` still produces the loader `IMPORTS` from parser-proven loader facts. With no `loadModel` child, `resolveCallTarget` emits no `CALLS`.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Indexer merge                        | `index-code-graph.ts` (~1863–1881)                                                                                        | Adapter `buildRelations` and `resolveDependencyFacts` are both persisted. Member `$this` and promoted calls are `CallForm.Member`, which `sameNamespaceRelations` skips, so the shared path is the only `CALLS` writer. Cross-file same-namespace static calls have no receiver binding, so only `buildRelations` writes that edge.                                                                                                                                                                                                                                                |

`SymbolKind` has no trait member (`code-graph:symbol-model`). Mapping PHP traits to `Type` is how this adapter already classifies traits, and both the promoted filter and the same-namespace type group include `Type`. In a PHP-only workspace that is the trait.

## Scenario Results

All 23 scenarios under the requirement: **pass**.

| #   | Scenario                                                                    | Result | Evidence                                                                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Instance calls on the enclosing class resolve without a visibility modifier | pass   | `resolves enclosing $this calls without a namespace`. Unqualified `_helper` and `private build` get `CALLS`; `missing` does not and is not invented.                                                                                                       |
| 2   | The same enclosing-class calls resolve inside a declared namespace          | pass   | `resolves enclosing $this calls inside a declared namespace`. Same assertions under `namespace App\Demo`.                                                                                                                                                  |
| 3   | An inherited member is not required and is not invented                     | pass   | `does not invent an inherited $this member on the enclosing class`. No `CALLS` from `fifth`; no `inherited` child of `Widget`.                                                                                                                             |
| 4   | A promoted constructor property types the following member call             | pass   | `types $this->repo->find() from a promoted constructor property`. `CALLS` from `useRepo` to `Repo::find`.                                                                                                                                                  |
| 5   | Two indexed promoted types emit the binding and no edge                     | pass   | `emits a promoted property binding and no edge when the type is not unique`. Property binding `repo` exists, `targetSymbolId` is undefined, no `CALLS` from `useRepo`. One `Repo` is in the calling file.                                                  |
| 6   | A unique promoted type in another file types the member call                | pass   | `types a promoted property from a unique class in another file`. `CALLS` targets the other file's `find`.                                                                                                                                                  |
| 7   | A trait and an enum bind this and an interface does not                     | pass   | `binds this on a trait and an enum and not on an interface`. Trait and enum emit `CALLS` to `_helper`. Interface has no `Receiver` named `this`.                                                                                                           |
| 8   | A non-method or a homonym on this emits no call                             | pass   | `does not call a property or a same-name method and property through this`. Lone `$label` and property+method `run` emit no `CALLS`.                                                                                                                       |
| 9   | A same-namespace method that shares its name emits nothing                  | pass   | `does not call a same-namespace method that shares its name with a constant`. `const run` plus `function run` emits no `CALLS`.                                                                                                                            |
| 10  | A qualified reference records the qualifier flag                            | pass   | `records phpQualifiedName on qualified call facts only`. Three qualified facts have the flag; unqualified `Helper::run()` does not.                                                                                                                        |
| 11  | A test-category declaration is not a same-namespace target                  | pass   | `does not resolve a same-namespace name declared only in a test file`. Category `test` yields no `CALLS`.                                                                                                                                                  |
| 12  | A non-type symbol does not disturb a unique promoted type                   | pass   | `keeps a promoted call when a function and another workspace share the type name`. `CALLS` targets the caller-workspace `Repo::find`.                                                                                                                      |
| 13  | A class constant or enum case is not a this call                            | pass   | `does not call this when the only member is a class constant or an enum case`.                                                                                                                                                                             |
| 14  | A same-namespace property homonym emits nothing                             | pass   | `does not emit a same-namespace call when a property shares the method name`.                                                                                                                                                                              |
| 15  | A namespaced same-file call keeps one file-global edge                      | pass   | `keeps one file-global edge for a namespaced same-file call`. `resolveDependencyFacts` emits one `CALLS`; `buildRelations` adds no `php-same-namespace` edge.                                                                                              |
| 16  | A promoted parameter without one class-like type emits nothing              | pass   | `emits no promoted binding when the type is missing, primitive, or a union`. Covers untyped, `int`, `Repo\|Other`, `Repo&Other`, `?Repo`, and `Repo\|null`. No property binding and no `CALLS`.                                                            |
| 17  | An unqualified name resolves once inside the same namespace                 | pass   | `resolves unqualified same-namespace calls without use`. `Helper::run()` is `CALLS`, `new Helper()` is `CONSTRUCTS`, `helper()` is `CALLS`.                                                                                                                |
| 18  | Ambiguous or foreign short names stay unresolved                            | pass   | `leaves ambiguous, foreign, and imported short names unresolved by namespace index`. Two `App\Demo` classes and an `App\Other` caller emit no same-namespace `CALLS`. The `use` case emits `CALLS` to the imported `run` and no `php-same-namespace` edge. |
| 19  | A unique same-namespace class loses to an existing use import               | pass   | `keeps a use import when the same short name is unique in the caller namespace`. `CALLS` targets `Other\Ns\Helper::run` and not `App\Demo\Helper::run`.                                                                                                    |
| 20  | A qualified name is not reduced to the caller namespace                     | pass   | `does not resolve qualified names through the caller namespace tail`. `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()` produce no `php-same-namespace` edge to the `App\Demo` symbols.                          |
| 21  | The same namespace in another workspace stays unresolved                    | pass   | `does not match the same namespace in another workspace`.                                                                                                                                                                                                  |
| 22  | A same-namespace static call does not target a non-method                   | pass   | `does not emit CALLS when the only same-named member is a class constant`.                                                                                                                                                                                 |
| 23  | A framework loader fact is left in place                                    | pass   | `keeps the loadModel import when the enclosing class has no loadModel method`. Loader `IMPORTS` remains; no `CALLS` from `index`.                                                                                                                          |

`self` and `static` receiver bindings still resolve: `resolves self:: and static:: calls to methods of the enclosing class` goes through `extractRelations`, which merges `buildRelations` and `resolveCallTarget`. That test passed.

## Discrepancies

### Blocking

None. Each scenario's WHEN/THEN is implemented, and the 23 direct tests passed.

### Soft

1. **Untested promoted homonyms beyond a function.** The requirement says a function, method, property, or constant with the same simple name does not count as the promoted type. The direct test adds a function named `Repo` and a class `Repo` in another workspace. A method, property, or constant named `Repo` is excluded by the same filter (`parentId === undefined` and kind in `Class | Interface | Enum | Type`) and has no direct test.
2. **Untested non-class second type.** Ambiguity is tested with two classes, one of them in the calling file. The requirement also counts a second interface, trait, or enum. The filter includes `Interface`, `Enum`, and `Type` (PHP trait). Those three are not the second symbol in a test.
3. **Wording tension on "one declaration".** Same-namespace candidates are split into a type group and a function group. A class and a function with the same simple name do not suppress each other. A top-level constant (`SymbolKind.Variable`) is in neither group, so it does not suppress a class or function of that name. The sentence "exactly one indexed non-test declaration of that simple name" can be read as kind-agnostic. The scenarios use `Helper` and `helper` as different names and do not collide a constant with either. PHP namespace surfaces are separate for types, functions, and constants, and the following sentences specify the static form and the free-function form separately.

`metadata.phpQualifiedName` is set only when the written text contains `\`, and `getPhpClassTail` stores the last segment. The flag test asserts the flag count and that the unqualified fact is unflagged. It does not assert the stored tail string. The qualified-name scenario would fail if that tail were resolved as a same-namespace edge, and that test passed.

## Test Coverage

Command: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts`

Result: **163 passed, 0 failed** (1 file, 2.63s).

The describe block `enclosing this, promoted properties, and same-namespace calls` contains 23 tests, one per scenario. Promoted and `$this` edges are asserted through `resolveDependencyFacts`. Same-namespace edges are asserted through `buildRelations` (`metadata.reason === 'php-same-namespace'`). Import-wins cases assert the merged set. The same-file case asserts one dependency `CALLS` and zero same-namespace edges.

## Spec Dependency Chain (depth 1, this requirement only)

| Spec                                                                    | Touch point                                                                                                                                                               | Result                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `code-graph:language-adapter` Call resolution                           | `CALLS` may come from `buildRelations` or the shared dependency path. Resolvable member/static facts must not also gain a competing speculative edge in `buildRelations`. | Aligned. `$this` and promoted calls are `CallForm.Member` and are skipped by `sameNamespaceRelations`. Cross-file same-namespace static calls have no receiver binding, so the shared path returns undefined and only `buildRelations` writes the edge. Same-file names are skipped before a second edge is added. |
| `code-graph:language-adapter` Scoped binding fact extraction            | Shared lookup and candidate filtering belong to the common pipeline. Adapters emit facts.                                                                                 | Aligned. The adapter emits the `this` receiver and the untargeted property binding. The class-like filter lives in `resolveBindingTarget`, not in a language-name branch.                                                                                                                                          |
| `code-graph:symbol-model` SymbolKind                                    | Closed enum; traits map onto one of the eight kinds. Container state is `Property`.                                                                                       | Aligned. Traits are `Type`. Class constants and enum cases stay `Property`, so the method/function check rejects them.                                                                                                                                                                                             |
| `code-graph:symbol-model` Owner-aware member and static call resolution | Children must have `parentId === receiver.id`. Zero or many ids emit no `CALLS`. No tie-break. File path must not be the sole membership filter.                          | Aligned. Both `resolveCallTarget` and `sameNamespaceRelations` require `parentId` as well as the receiver file. PHP members are extracted in the owner's file. The extra method/function check matches the requirement that the target be callable.                                                                |
| `code-graph:symbol-model` Scoped binding relation output                | `CALLS` goes to a callable symbol. Unresolved facts emit no speculative edge.                                                                                             | Aligned. Ambiguous promoted types keep the binding and emit no `CALLS`.                                                                                                                                                                                                                                            |
| `code-graph:workspace-integration` SymbolNode ID includes workspace     | Symbol file paths are workspace-prefixed.                                                                                                                                 | Aligned. Promoted lookup uses the `workspace:` prefix. `ws:` does not prefix-match `ws-b:`.                                                                                                                                                                                                                        |
| `code-graph:workspace-integration` Cross-workspace import resolution    | Test files are not package-import targets.                                                                                                                                | No conflict. This requirement adds a separate same-namespace exclusion for files registered with category `test`, via `session.getFileCategory`. Promoted uniqueness does not exclude test files; the merged requirement does not ask it to.                                                                       |

## Summary

| Item                   | Count      |
| ---------------------- | ---------- |
| Requirements audited   | 1          |
| Scenarios pass         | 23         |
| Scenarios partial      | 0          |
| Scenarios fail         | 0          |
| Blocking               | 0          |
| Soft                   | 3          |
| Depth-1 contradictions | 0          |
| Tests in file          | 163 passed |
| Requirement tests      | 23 passed  |

Verdict for this requirement: **Compliant with observations**.
