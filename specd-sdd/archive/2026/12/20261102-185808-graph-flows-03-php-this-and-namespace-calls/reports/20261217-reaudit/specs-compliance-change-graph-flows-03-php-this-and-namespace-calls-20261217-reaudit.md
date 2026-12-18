# Spec compliance: graph-flows-03-php-this-and-namespace-calls

Date: 2026-12-17
Mode: change reaudit, one requirement
Change path: `specd-sdd/changes/20261102-185808-graph-flows-03-php-this-and-namespace-calls`
State: `verifying`

## Executive summary

Verdict: **Non-compliant**

The current merged requirement "PHP enclosing this, promoted properties, and same-namespace calls" matches the current adapter for `$this` child selection, qualified-name suppression, same-namespace uniqueness, workspace splitting, `use` precedence, static method filtering, and loader preservation. One promoted-property rule does not.

When a promoted type name is unique in the caller file and another symbol with that simple name exists in the same workspace, the adapter sets `targetSymbolId` and still emits `CALLS`. The merged requirement says more than one workspace target must keep the binding, leave the target unset, and emit no edge. The checked-in test only places both types in other files, so the suite stays green.

`design.md` still tells the implementation to set `targetSymbolId` for a unique same-file type. That mechanism disagrees with the merged requirement. The design's own outcome sentence still says two workspace `Repo` symbols emit no `CALLS`.

## Scenario counts

13 scenarios under the requirement.

| Result  | Count |
| ------- | ----: |
| Pass    |    12 |
| Partial |     1 |
| Fail    |     0 |

Partial: "Two indexed promoted types emit the binding and no edge". The other-file fixture passes. A same-file type plus another workspace type fails the THEN.

## Blocking

1. B1. A unique same-file promoted type plus a second same-workspace symbol sets `targetSymbolId` and emits `CALLS` to `find`. The requirement forbids both the target and the edge.

## Soft

1. S1. Intersection, nullable, and null-union promotions are untested; the type-node text guard covers them.
2. S2. Trait and enum `$this` bindings are implemented and untested.
3. S3. Two child ids of one `$this` name are dropped with no member-form tie-break; untested.
4. S4. A cross-file unique promoted type resolves through `findByName`; untested.
5. S5. A same-namespace method that shares its name with a class constant still receives `CALLS`. The constant-only scenario passes. Design step 8 matches the code.
6. S6. `phpQualifiedName` is set for constructor, free, and static forms and is what `sameNamespaceRelations` skips. The test checks the edge, not the flag field.
7. S7. `language-adapter` limits multi-file free-call candidates to non-test files. This requirement counts every indexed file in the workspace, including tests.
8. S8. `symbol-model` describes `CALLS` as targeting a callable. A unique `$this` property child is still a `CALLS` target. Same-namespace static calls do require a method.

Depth-1: no other contradiction with `code-graph:language-adapter`, `code-graph:symbol-model`, or `code-graph:workspace-integration`.

## Tests

`pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts`

153 passed. The 13 scenario tests are included. They do not cover B1.

## Detailed findings

The partial below is the complete worker file `reports/20261217-reaudit/_partial-php-language-adapter.md`.

---

# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03-php-this-and-namespace-calls`
State observed: `verifying` (tasks 15/15, artifacts complete)
Spec: merged `code-graph:php-language-adapter`
Requirement: PHP enclosing this, promoted properties, and same-namespace calls
Code: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
Shared resolver used by the `$this` and promoted paths: `packages/code-graph/src/domain/services/scoped-binding-environment.ts`
Tests: `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
Graph: code-graph workspace was stale (`CONTENT_HASH_CHANGED`); reindexed before symbol search. `sameNamespaceRelations` (2153), `extractCallFactsFromData` (3042), `findEnclosingPhpTypeDeclaration` (118), `getPhpClassTail` (1159), `splitWorkspaceIdentity` (domain).

This audit does not reuse a previous verdict. It compares the current merged requirement and its 13 scenarios with the current adapter, the shared resolver those facts feed, and the current tests.

## Requirement summary

The merged requirement has four observable contracts:

1. `$this` on a member call binds the receiver name `this` to the enclosing class, trait, or enum (including a method with no visibility modifier). `self` and `static` stay. `CALLS` is emitted only when that owner has exactly one child id with the callee's simple name. More than one child id must not be broken by a member-form tie-break. A missing member emits no edge and creates no symbol.
2. A `property_promotion_parameter` with exactly one class-like type spelling emits a `Property` binding for the name without `$`. `$this->property->method()` uses that binding and emits `CALLS` only when the type has exactly one child of the callee's simple name in the caller's workspace. No type, a primitive, or a union, intersection, or nullable spelling emits neither binding nor edge. More than one indexed target of that simple name in the caller's workspace still emits the binding, does not set its target, and emits no `CALLS` edge.
3. An unqualified class, constructor, or function reference with no `\` and no matching `use` resolves in the file namespace and the file workspace when exactly one indexed declaration of that simple name exists there. That includes `Helper::run()`, `new Helper()`, and `helper()`. The static form emits `CALLS` only when the single matching child is a method. A same-file declaration keeps its existing file-global path and must not gain a second edge. A name that already resolves through `use` keeps the import target even when a unique same-namespace short name exists. Written text that contains `\` (leading `\`, relative `Other\Helper`, global `\helper()`) must not use the same-namespace short-name rule. A short name must not match another namespace, another workspace, or more than one indexed declaration.
4. An ancestor-only member, a receiver whose type is not an indexed symbol, and a registered framework loader are not required to gain a `CALLS` edge. The adapter must not invent a member symbol or replace an existing loader fact.

## Implementation status

### `$this` receiver and unique child

`extractBindingFactsFromData` binds `self` and `static` on class, trait, interface, and enum. It binds `this` with `BindingSourceKind.Receiver`, `targetName` equal to the type name, and both `scopeId` and `targetSymbolId` equal to that type symbol, and it skips `interface_declaration` (`php-language-adapter.ts` 2750–2776). The binding is on the type symbol, so a method scope whose `parentId` is that type can see it.

`extractCallFactsFromData` stores `$this->method()` as `CallForm.Member` with `receiverName` `this` (3207–3208). `$this->repo->find()` stores `receiverName` `repo` (3201–3205).

`resolveCallTarget` collects children with `parentId === receiver.id` and `symbol.name === call.name`, then `selectSingleSymbol` returns a target only when exactly one distinct id remains (`scoped-binding-environment.ts` 851–861, 881–884). There is no member-kind comparison and no largest-range tie-break on this path. Zero or several ids yield no `CALLS`.

`findEnclosingPhpTypeDeclaration` walks to the nearest `class_declaration`, `trait_declaration`, or `enum_declaration` (118–131). It is used for promoted parameters, not for the `$this` binding itself. The `$this` binding is attached while the type node is visited, so each named class, trait, or enum gets its own receiver scope.

No path in this requirement creates a symbol for a callee that was not declared. `fourth` / `missing` and `fifth` / `inherited` stay unresolved because `Widget` has no child of that name.

### Promoted properties

`property_promotion_parameter` reads the variable and the `type` field (`php-language-adapter.ts` 2823–2831). The grammar's `type` choice is `optional_type`, `named_type`, `primitive_type`, `union_type`, `intersection_type`, or `disjunctive_normal_form_type`. `optional_type` includes the `?` token, `union_type` includes `|`, and `intersection_type` includes `&` (`@ast-grep/lang-php` grammar). The adapter rejects when the type node is missing, when the type text matches `/[|&?]/`, or when the tail is in `PHP_PRIMITIVE_PROMOTION_TYPES` (96–111, 2833–2839). A single class-like spelling (`/^[A-Z]/` or a leading `\`) emits `BindingSourceKind.Property` on the enclosing type symbol id (2864–2874).

`targetSymbolId` is set only when that same file has exactly one top-level class-like symbol of the tail name (2854–2873). It is not computed from the workspace index. `resolveBindingTarget` returns that id immediately when it is a symbol of the file being resolved (`scoped-binding-environment.ts` 654–657) and does not count other workspace symbols. When `targetSymbolId` is unset, `findTargetCandidates` uses `findByName` with the caller workspace prefix (685–696) and accepts a target only when that list has length 1 (670–676).

### Same-namespace calls and `phpQualifiedName`

`getPhpClassTail` still returns only the last segment (1159–1168). `extractCallFactsFromData` stores that tail and sets `metadata.phpQualifiedName` when the written constructor class, free callee, or static receiver contains `\` (3127, 3148, 3190). Member calls do not set the flag.

`buildRelations` appends `sameNamespaceRelations` after loader and hierarchy relations (2130–2132). The helper returns nothing without a namespace (2157–2158). It groups top-level symbols by namespace, simple name, and kind group (`function` versus class / interface / enum / `SymbolKind.Type`), and it drops a file whose `splitWorkspaceIdentity` workspace differs from the caller's (2169–2174). A missing workspace identity matches only another missing identity, because `undefined !== undefined` is false.

For each call it skips a missing caller, `CallForm.Member`, `metadata.phpQualifiedName === true`, a simple name or receiver that still contains `\`, an `ImportedType` / `FileGlobal` / `Receiver` binding of that simple name, and any same-file top-level symbol of that name (2209–2229). Zero or several group members emit nothing. `Constructor` emits `CONSTRUCTS`. `Free` emits `CALLS` only for `SymbolKind.Function`. `Static` emits `CALLS` only when exactly one child has `parentId === target.id`, the callee name, and `SymbolKind.Method` (2237–2256).

`use` wins because the import name is an `ImportedType` fact, so the same-namespace helper skips it. `buildScopedBindingEnvironment` replaces an unresolved adapter import fact with the resolved import map fact of the same scope and name (173–183). The shared static path then resolves the imported type and its child.

`loadModel` stays a member call plus a framework-managed loader fact (2960–2982). The same-namespace helper skips member calls. `buildRelations` still pushes loader `IMPORTS` before that helper. An undeclared `loadModel` has no child, so the shared resolver emits no enclosing-member `CALLS`.

## Scenario matrix

| Scenario                                                                    | Result  | Test                                                                                      | Evidence                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instance calls on the enclosing class resolve without a visibility modifier | pass    | `resolves enclosing $this calls without a namespace` (spec.ts 694)                        | `_helper` (no visibility) and `private build` each get one `CALLS`; `fourth` has none; no `missing` symbol                                                                                                                   |
| The same enclosing-class calls resolve inside a declared namespace          | pass    | `resolves enclosing $this calls inside a declared namespace` (698)                        | Same assertions under `namespace App\Demo`                                                                                                                                                                                   |
| An inherited member is not required and is not invented                     | pass    | `does not invent an inherited $this member on the enclosing class` (705)                  | No `CALLS` from `fifth`; no `inherited` child of `Widget`                                                                                                                                                                    |
| A promoted constructor property types the following member call             | pass    | `types $this->repo->find() from a promoted constructor property` (732)                    | Same-file `Repo::find` receives `CALLS` from `useRepo`                                                                                                                                                                       |
| Two indexed promoted types emit the binding and no edge                     | partial | `emits a promoted property binding and no edge when the type is not unique` (1104)        | Both `Repo` classes are in other files. That fixture keeps the `repo` binding and emits no `CALLS`. A same-file `Repo` plus another workspace `Repo` sets `targetSymbolId` and still emits `CALLS`. See blocking finding B1  |
| A promoted parameter without one class-like type emits nothing              | pass    | `emits no promoted binding when the type is missing, primitive, or a union` (757)         | `private $repo`, `private int $repo`, and `private Repo\|Other $repo` emit no `Property` binding and no `CALLS` from `useRepo`                                                                                               |
| An unqualified name resolves once inside the same namespace                 | pass    | `resolves unqualified same-namespace calls without use` (789)                             | `Helper::run()` → `CALLS`, `new Helper()` → `CONSTRUCTS`, `helper()` → `CALLS`, each to the single other-file declaration                                                                                                    |
| Ambiguous or foreign short names stay unresolved                            | pass    | `leaves ambiguous, foreign, and imported short names unresolved by namespace index` (861) | Two `App\Demo\Helper` classes: no `CALLS`. `App\Other`: no `CALLS`. `use Other\Ns\Helper` keeps `CALLS` to the imported `run` and adds no `php-same-namespace` edge                                                          |
| A unique same-namespace class loses to an existing use import               | pass    | `keeps a use import when the same short name is unique in the caller namespace` (963)     | `CALLS` targets `Other\Ns\Helper::run`, not `App\Demo\Helper::run`, and no `php-same-namespace` relation is emitted                                                                                                          |
| A qualified name is not reduced to the caller namespace                     | pass    | `does not resolve qualified names through the caller namespace tail` (1030)               | `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()` produce no `php-same-namespace` edge to the `App\Demo` declarations. The flag is the operative guard: the stored names are tails |
| The same namespace in another workspace stays unresolved                    | pass    | `does not match the same namespace in another workspace` (1066)                           | `ws-a` `App\Demo\Helper` and `ws-b` `Helper::run()` produce no `CALLS`                                                                                                                                                       |
| A same-namespace static call does not target a non-method                   | pass    | `does not emit CALLS when the only same-named member is a class constant` (1085)          | `const run` produces no `CALLS`                                                                                                                                                                                              |
| A framework loader fact is left in place                                    | pass    | `keeps the loadModel import when the enclosing class has no loadModel method` (1131)      | `IMPORTS` to `php-app:app/models/user.php` remains; `buildRelations` and `resolveDependencyFacts` emit no `CALLS`                                                                                                            |

Scenario counts: 12 pass, 1 partial, 0 fail.

`pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts` — 153 passed, including the 13 tests above. The passing suite does not exercise B1.

## Discrepancies

### B1 — blocking — same-file promoted type ignores a second workspace target

The merged requirement says: when more than one indexed target with that simple name exists in the caller's workspace, the adapter still emits the property binding and must not set its target or emit the `CALLS` edge.

Scenario "Two indexed promoted types emit the binding and no edge" has the same outcome for any two indexed classes named `Repo` in the same workspace. It does not require both classes to live outside the caller file.

Current behavior:

- The binding arm counts only symbols in the file being analyzed (`php-language-adapter.ts` 2854–2873). One same-file `Repo` sets `targetSymbolId`.
- `resolveBindingTarget` returns that local symbol as soon as `targetSymbolId` is present (`scoped-binding-environment.ts` 654–657). It never reaches the workspace `findByName` count.
- `resolveCallTarget` then selects `find` under that `Repo` and emits `CALLS`.

So `class Repo` in `Widget.php` plus `class Repo` in `RepoB.php`, with `__construct(private Repo $repo)` and `$this->repo->find()`, keeps the binding, sets the target to the same-file `Repo`, and emits `CALLS`. That violates both the requirement sentence and the scenario's THEN.

The test at spec.ts 1104 places both `Repo` classes in other files. `targetSymbolId` stays unset, `findByName` sees two symbols, and no edge is emitted. That narrower fixture passes and is why the suite stays green.

`design.md` does not agree with the merged spec on this point. Step 7 says a same-file `Repo` sets `targetSymbolId`, and the edge-case bullet says a duplicate simple name drops the edge only when the type "is not a unique same-file type". The trade-off says setting `targetSymbolId` makes the same-file type "stay unique". That mitigation is not what `resolveBindingTarget` does: the early return treats the same-file id as decided and does not check the workspace. The design's outcome sentence ("two `Repo` symbols in the same workspace still emit no `CALLS`") matches the spec; its mechanism does not, once a duplicate sits beside a unique same-file type.

This is a contract violation in observable resolution, not only a missing assertion. The design mechanism is stale relative to the merged requirement, or the requirement sentence was not updated to the same-file exception. Either way the current merged contract is not what the code does for this input.

### Soft findings

S1 — coverage. Intersection (`Repo&Other`), nullable (`?Repo`), and null-union (`Repo|null`) are not in the promotion test. The requirement forbids a binding for each. The type field node includes `?`, `|`, or `&`, and `/[|&?]/` rejects that text. The union fixture already proves the `|` arm. Code inspection satisfies the untested spellings.

S2 — coverage. `$this` is bound for `trait_declaration` and `enum_declaration` and omitted for `interface_declaration` (2763–2776). Tests use only `class Widget`. The requirement's trait and enum cases are implemented and untested.

S3 — coverage. Two child ids that share a simple name produce no `$this` `CALLS`, because `selectSingleSymbol` keeps a target only at size 1. No test declares a method and a property of the same name. Code inspection satisfies the "no member-form tie-break" sentence.

S4 — coverage. A promoted `Repo` that is unique in the workspace but absent from the caller file leaves `targetSymbolId` unset and resolves through `findByName`. The positive promotion test uses a same-file `Repo`. The cross-file unique path is implemented and untested.

S5 — wording. Same-namespace static resolution keeps only `SymbolKind.Method` children and then requires length 1 (2246–2254). A class constant alone emits nothing, and that scenario passes. A method and a class constant that share `run` still emit `CALLS` to the method. Design step 8 specifies that filter. The requirement sentence "the single matching child is a method" can be read as "exactly one child of any kind, and that child is a method". The constant-only scenario does not decide the stricter reading.

S6 — coverage. `metadata.phpQualifiedName` is set for constructor, free, and static forms when the raw text contains `\`, and `sameNamespaceRelations` skips that flag (2212). The qualified-name test proves the four written forms do not emit a `php-same-namespace` edge. It does not assert the flag field itself. The tail-only `includes('\\')` checks at 2227–2228 cannot see `\` after `getPhpClassTail`, so the flag is the guard the test actually exercises.

S7 — depth-1 tension with `code-graph:language-adapter`, Requirement: Call resolution, "Multi-file package free calls". That clause describes the candidate set as indexed non-test package files. `sameNamespaceRelations` counts every indexed file in the same workspace and namespace, with no file-category filter. Design says test-category files are included. The PHP requirement says "indexed declaration" and does not exclude tests. The code follows the PHP requirement and the design. It does not follow the non-test limit in the dependency spec.

S8 — depth-1 tension with `code-graph:symbol-model`, Requirement: Scoped binding relation output. `CALLS` is described as an invocation of a callable symbol. The `$this` path does not require `SymbolKind.Method`, so one property child of that name becomes a `CALLS` target. The same PHP requirement does require a method for same-namespace static calls. No fixture covers a unique non-method `$this` callee.

## Depth-1 consistency

Checked only where this requirement touches the three direct dependencies.

- `code-graph:symbol-model`, Requirement: Owner-aware member and static call resolution. Candidates are `parentId === receiver.id` plus the callee simple name. More than one id emits nothing. The resolver does not score or pick a member form. File path is the lookup scope, not the only membership test. This matches the `$this` rule. S8 is the remaining callable-target wording tension.
- `code-graph:language-adapter`, Requirement: Call resolution. Member facts stay `CallForm.Member`. Same-namespace static and free edges are added in `buildRelations` only when the shared receiver or same-file path does not already bind the name, so they are not a second edge for a resolvable member call. Loader `IMPORTS` remain adapter-emitted, which that spec allows for loader-style dependencies. S7 is the non-test candidate-set tension.
- `code-graph:workspace-integration`, Requirement: Canonical module and package resolution identity. Resolution must not infer a cross-workspace target from name uniqueness. `sameNamespaceRelations` requires `splitWorkspaceIdentity(...).workspace` equality before a declaration enters the group. Promoted-type `findByName` is prefixed by the caller workspace. No cross-workspace contradiction.

No other depth-1 contradiction was found for this requirement.

## Test coverage

The 13 scenario tests are meaningful: they assert relation type, source, target, absence of a symbol, absence of a `php-same-namespace` reason, or preservation of `IMPORTS`. They are not smoke calls.

Gaps that do not by themselves fail a scenario whose tested fixture matches the code: S1, S2, S3, S4, S6. B1 is a failed arrangement of a scenario the suite marks green.

Whole-file result: 153 passed. That result does not close B1.

## Summary counts

- Scenarios: 13
- Pass: 12
- Partial: 1
- Fail: 0
- Blocking findings: 1 (B1)
- Soft findings: 8 (S1–S8)
- Requirement verdict: non-compliant, because B1 violates the merged workspace-uniqueness rule for promoted properties
