# Spec compliance — graph-flows-03-php-this-and-namespace-calls

Date: 2026-12-17
Mode: specific change audit (dedicated)
Change: `graph-flows-03-php-this-and-namespace-calls`
Spec: `code-graph:php-language-adapter` (merged preview, not raw deltas)
Scope: requirement "PHP enclosing this, promoted properties, and same-namespace calls" and its 8 scenarios, plus depth-1 dependencies `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`.

## Executive summary

The new `$this` receiver binding, promoted-property binding, and unqualified same-namespace edges match the eight scenario fixtures that the new tests actually run. Six scenarios pass. Two are only partly evidenced: the `use` import skip is confounded by an already-ambiguous namespace, and the framework-loader non-replacement clause has no test that combines the new `this` binding with the existing `IMPORTS` fact.

The requirement is still not met. Pass 2 `sameNamespaceRelations` treats every call fact as unqualified because `extractCallFactsFromData` stores only `getPhpClassTail`. A leading or embedded `\` never reaches the skip guard, so `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper`, and `\helper()` in `namespace App\Demo` resolve to the unique `App\Demo` declaration. Separately, candidates are every indexed file with the same namespace string, including other workspaces. The merged requirement and `code-graph:workspace-integration` forbid that uniqueness match. The change design describes an index-wide namespace scan and does not filter workspace, so D2 is a spec-versus-design conflict that this audit still scores against the merged requirement.

`$this` on a class, including a method with no visibility modifier, does not invent missing or inherited members. Promoted `Repo $repo` produces the `CALLS` edge the scenario asks for. Missing, primitive, and union promotions emit no binding. Loader extraction is still appended and member calls are skipped, so an `IMPORTS` loader fact is not rewritten by the same-namespace pass. Neighboring rules for scoped lexical `$this`, no guessed symbols, and Pass 2 without filesystem I/O are consistent with the code that the scenarios cover.

## Counts

| Item              | Count                |
| ----------------- | -------------------- |
| Scenarios         | 8                    |
| Pass              | 6 (S1–S6)            |
| Partial / gap     | 2 (S7, S8)           |
| Fail              | 0                    |
| Blocking findings | 2                    |
| Soft observations | 4                    |
| Adapter tests     | 147 passed, 0 failed |

## Verdict

**Non-compliant**

Blocking:

1. **D1.** Qualified and relative-qualified names collapse to the simple tail before Pass 2, so same-namespace resolution links them into the caller's namespace.
2. **D2.** A unique same-namespace declaration in another workspace is linked. The merged requirement and `workspace-integration` forbid that; the design does not filter by workspace.

## Detailed Findings

The section below is the complete partial file `_partial-php-language-adapter.md`.

---

# Partial — `code-graph:php-language-adapter`

Change: `graph-flows-03-php-this-and-namespace-calls` (state: verifying).
Merged artifacts: `changes spec-preview` for `specs` and `verify` (deltas applied).
Graph: `state: current`, `stale: false`, indexed `2026-12-17T19:13:40.157Z`.
Implementation: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`.
Tests: `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`.
Test run: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts` — 1 file, 147 tests, all passed.

Audit target is the added requirement **PHP enclosing this, promoted properties, and same-namespace calls** and its 8 scenarios. Neighboring requirements in the same spec (scoped bindings, loader facts, no-guessing, Pass 2) were spot-checked only where this requirement touches them.

## Requirements Summary

| ID  | Contract (merged spec)                                                                                                                                                                                                                                                                                                                                                          | Implementation reading                                                                                                                                                                                                                                                                                                                                                                       | Scenario result                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| R1  | Bind receiver name `this` to the syntactically enclosing class, trait, or enum for `$this->method()`, including methods with no visibility modifier. Keep `self` and `static`.                                                                                                                                                                                                  | `extractBindingFactsFromData` adds `BindingSourceKind.Receiver` name `this` on class, trait, and enum (not interface), `scopeId` and `targetSymbolId` = that type symbol. Call facts already store `CallForm.Member` with receiver `this`. Shared `resolveCallTarget` selects a child with `parentId === receiver.id` and the same simple name, and only when exactly one symbol id remains. | S1, S2 pass                                                                                                                   |
| R2  | `CALLS` only when the enclosing owner has exactly one member whose declared name **and member form** match. Do not emit the edge or invent a symbol when no such member exists.                                                                                                                                                                                                 | Uniqueness is name + `parentId` only (`selectSingleSymbol`). Member form (`MemberSemantics` / static vs instance vs property) is not consulted. Missing and inherited names produce no edge and no synthetic symbol.                                                                                                                                                                         | S1–S3 pass on the written fixtures. Member-form clause is a soft spec conflict (see D3).                                      |
| R3  | A `property_promotion_parameter` with exactly one resolvable class-like type emits `BindingSourceKind.Property` for the name without `$`. `$this->property->method()` uses that binding and emits `CALLS` only when that type has exactly one matching member.                                                                                                                  | Promotion arm emits `Property` scoped to the enclosing class/trait/enum. `$this->prop->method()` stores receiver `prop`. Resolver walks the type scope. Same-file unique type sets `targetSymbolId`.                                                                                                                                                                                         | S4 pass (edge asserted; binding kind not asserted). S5 pass for missing, primitive, and `\|` union.                           |
| R4  | Do not emit the binding **or** the edge when the promoted parameter has no type, a primitive, a union or intersection that is not one class-like type, or more than one indexed target.                                                                                                                                                                                         | Missing / primitive / `\|` `&` `?` in the chosen type node's text emit nothing. More than one same-file or workspace `findByName` hit leaves `targetSymbolId` unset or unresolved, so no edge, but the `Property` fact is still emitted whenever the type text looks class-like.                                                                                                             | S5 pass. Multi-target binding suppression does not match the spec sentence (D4, soft; design disagrees).                      |
| R5  | Unqualified `Helper::run()`, `new Helper()`, and `helper()` with no leading `\` and no `use` resolve in the file namespace when exactly one indexed declaration of that simple name exists there. Same-file names stay on `FileGlobal`. `use` and exact qualified names keep their resolution. Do not match another namespace, another workspace, or more than one declaration. | `sameNamespaceRelations` (Pass 2, from `buildRelations`) groups top-level symbols by namespace string + simple name + type/function. Emits one `CALLS` or `CONSTRUCTS` when the group size is 1. Skips `Member`, names in `ImportedType` / `FileGlobal` / `Receiver`, and same-file top-level names.                                                                                         | S6 pass for the three unqualified forms. S7 partial. Qualified names and other workspaces are not honored (D1, D2, blocking). |
| R6  | This requirement does not require `CALLS` for a member declared only on an ancestor, a receiver whose type is not indexed, or a registered framework loader. Do not invent a member or replace an existing loader fact.                                                                                                                                                         | No `EXTENDS` walk for `$this`. Loader extraction is unchanged and still appended in `buildRelations` before same-namespace relations. `CallForm.Member` is skipped there, so `loadModel` is not rewritten into a same-namespace edge.                                                                                                                                                        | S3 pass. S8 partial (coverage).                                                                                               |

## Implementation Status

Symbols (graph):

- `findEnclosingPhpTypeDeclaration` — `php-language-adapter.ts:118`, function. Walks parents to the nearest `class_declaration`, `trait_declaration`, or `enum_declaration`.
- `PhpLanguageAdapter` — class at `php-language-adapter.ts:1476`.
- `PhpLanguageAdapter.sameNamespaceRelations` — method at `php-language-adapter.ts:2153–2269`. Called from `buildRelations` at line 2132, after require relations, dynamic loader relations, and hierarchy relations.

### Enclosing `$this`

`extractBindingFactsFromData` (`php-language-adapter.ts:2755–2768`) binds `this` only when the declaration kind is not `interface_declaration`. `self` and `static` are still bound for class, trait, interface, and enum (`2742–2754`). The fact uses `BindingSourceKind.Receiver`, `targetName` = simple type name, and both `scopeId` and `targetSymbolId` = the type symbol id. No new symbol is created.

`extractCallFactsFromData` (`3177–3206`) maps `$this->method()` (`variable_name`) to `CallForm.Member`, receiver `this` (leading `$` stripped). That matches the binding name. Design says this method was left unchanged; the new fact is the receiver binding.

`resolveCallTarget` in `packages/code-graph/src/domain/services/scoped-binding-environment.ts:851–861` loads receiver facts, then children with `parentId === receiver.id` and `symbol.name === call.name`. `selectSingleSymbol` (`881–884`) returns a target only when one distinct id remains. Zero children (missing member, or a member that exists only on `BaseWidget`) yield no `CALLS`. This is the path the new `$this` tests use (`resolveCalls` → `buildScopedBindingEnvironment` + `resolveDependencyFacts`).

Methods with no visibility modifier are ordinary `method_declaration` symbols. Nothing in the new path filters on `public` / `protected` / `private`.

Trait and enum get the same `this` binding because they share the type-declaration arm. No test fixture uses a trait or an enum. Interfaces correctly do not get `this`. That exclusion is also untested.

### Promoted properties

`property_promotion_parameter` (`2815–2870`):

- Type node is `field('type')` or the first direct `named_type` / `name` / `qualified_name` child. `primitive_type` is not accepted (unlike `simple_parameter`).
- Rejects empty tails, type text matching `/[|&?]/`, names in `PHP_PRIMITIVE_PROMOTION_TYPES` (`96–111`: `string`, `int`, `float`, `bool`, `array`, `iterable`, `object`, `mixed`, `void`, `never`, `null`, `false`, `true`, `callable`), and tails that are not `/^[A-Z]/` unless the raw text starts with `\`.
- On accept, `findEnclosingPhpTypeDeclaration` scopes the fact to the enclosing class, trait, or enum. Name is the variable without `$`. `sourceKind` is `BindingSourceKind.Property`.
- `targetSymbolId` is set only when exactly one same-file top-level class, interface, enum, or `SymbolKind.Type` (trait) has that simple name. Otherwise the id is omitted and the fact is still pushed.

`$this->repo->find()` (`3183–3188`) sets `receiverName` to the property name when the object is a `member_access_expression` whose object text is `$this`. The shared resolver then looks up binding `repo` from the method scope, which parents to the type scope where the promotion fact lives.

The positive scenario's `CALLS` edge therefore depends on that binding. The test asserts the edge, not `BindingSourceKind.Property`. The negative test does assert that no `Property` fact named `repo` exists.

`Repo|Other` is rejected by the shipped test, so on the grammar path that fixture uses, the type text still contains `|`. The direct-child `.find` fallback would see only the first `named_type` if `field('type')` were absent; that fallback is not what the passing union test is exercising.

### Pass 2 same-namespace relations

`sameNamespaceRelations` (`2153–2269`):

- Returns `[]` when `analysis.namespace` is missing or empty. No filesystem reads. Candidates come from `context.session.getAllFilePaths()` / `getAnalysis`.
- Top-level symbols only (`parentId === undefined`). Functions are kind group `function`. Class, interface, enum, and `SymbolKind.Type` are kind group `type`. PHP traits are stored as `SymbolKind.Type` (`3394–3398`), so they are included. There is no `SymbolKind.Trait`.
- Group key is `namespace + '\\' + name + '\\' + kindGroup`. Namespace equality is the raw string (case-sensitive), which matches the neighboring rule that case-insensitive lookup stays unsupported.
- Skips calls with no `callerSymbolId`, all `CallForm.Member`, any simple name or receiver containing `\`, any name present on an `ImportedType`, `FileGlobal`, or `Receiver` binding, and any name of a top-level symbol in the calling file.
- Emits only when the group length is exactly 1. `Constructor` → `CONSTRUCTS` to that symbol. `Free` → `CALLS` only if the symbol is a function. `Static` → `CALLS` to the single child of that type with the same name (`findSymbolsByFile`, `parentId` + name). The child filter does not require `SymbolKind.Method`.
- Metadata is `{ reason: 'php-same-namespace', line, column }`.

`FileGlobal` is still recorded for each type name (`2730–2741`). Skipping those names leaves same-file `Helper::run()` / `new Helper()` on the existing resolver path. That retention is not covered by the new tests.

### Loader facts

`buildRelations` still appends `extractDynamicLoaderRelations` before `sameNamespaceRelations` (`2130–2132`). `$this->loadModel(...)` is still recognized in the loader walk (`4182–4192`) and as a `FrameworkManaged` binding (`2952–2976`). Same-namespace handling ignores `CallForm.Member`, so it does not replace that `IMPORTS` fact with a namespace edge. A `CALLS` edge to an enclosing `loadModel` method would come only from the shared resolver, and only if that method is actually declared on the enclosing type. The new requirement's non-goal (do not invent a member, do not replace the loader fact) holds on this reading. Nothing in the new describe block asserts it.

## Discrepancies

### Blocking

#### D1 — Qualified and relative-qualified names are resolved as same-namespace short names

**Spec.** The requirement limits same-namespace resolution to an unqualified reference written with no leading `\`. A name that already resolves through an exact qualified name must keep that resolution. The adapter must not match the short name against a different namespace.

**Design.** `design.md` says to skip when the simple name or the receiver contains `\`, and lists "Qualified name or `use`: existing path, no second edge." It also says `extractCallFactsFromData` already stores the simple name and must not be edited.

**Code.** Call facts drop the qualifier before Pass 2:

- `getPhpClassTail` (`1159–1168`) strips leading `\`, splits on `\`, and returns the last segment.
- `new \Other\Ns\Helper` / `new Other\Helper` store `CallForm.Constructor` name `Helper` (`3104–3108`).
- `helper()` / `\App\Demo\helper()` / `Other\helper()` store `CallForm.Free` name `helper` (`3124–3128`).
- `Helper::run()`, `\Other\Ns\Helper::run()`, and `Other\Helper::run()` store `CallForm.Static` receiver `Helper` (`3155–3159`), because `qualified_name` is passed through `getPhpClassTail`.

`sameNamespaceRelations` then skips only when `simpleName.includes('\\')` or `receiverName.includes('\\')` (`2224–2225`). After the tail is taken, that guard never sees a qualifier. `relative_scope` (`self` / `parent` / `static`) is not the qualified path.

So, in `namespace App\Demo`, a unique indexed `App\Demo\Helper` makes all of these emit `CALLS` or `CONSTRUCTS` to that `App\Demo` declaration:

- `\Other\Ns\Helper::run()`
- `Other\Helper::run()`
- `new \Other\Ns\Helper`
- `\helper()` (global function, not `App\Demo\helper`)

There is no second, qualified resolution that this edge preserves. PHP does not emit `qualifiedReferenceFacts` for `\` names. The same-namespace edge is the only `CALLS` / `CONSTRUCTS` edge, and it targets the caller's namespace.

**Interpretations.**

- Implementation bug: spec and the design edge case agree that a qualified name must not take this path. The `\` skip is dead because an earlier, unchanged extractor throws the qualifier away. The new tests only use bare `Helper` and `helper`, so they pass.
- Design tension: the design also forbids editing `extractCallFactsFromData` and says those facts already store the simple name. The skip it specifies cannot work unless the qualifier is kept somewhere. The observable result still contradicts the merged requirement.

No test covers a leading `\` or an embedded `\`.

#### D2 — Same-namespace lookup crosses workspaces

**Spec.** "The adapter MUST NOT match the short name against a different namespace, a different workspace, or more than one indexed declaration."

**Dependency.** `code-graph:workspace-integration`, Requirement: Canonical module and package resolution identity (`specs/code-graph/workspace-integration/spec.md:208`): resolution must not infer a cross-workspace target from a global same-name match or from the uniqueness of a name. Qualified PHP names are supposed to resolve through the exact qualified-name map (`spec.md:101–102`), which this path does not use.

**Design.** A candidate is "a symbol from another indexed file whose analysis `namespace` equals the caller namespace" (`design.md` data-model section). Workspace is not a filter. `getAllFilePaths()` is the whole session, which `workspace-integration` says already holds every workspace before Pass 2.

**Code.** `sameNamespaceRelations` (`2170–2186`, `2228–2229`) groups by namespace string only. `ws-a:src/Helper.php` and `ws-b:src/Caller.php` with the same `namespace App\Demo` and one `Helper` produce a `CALLS` / `CONSTRUCTS` edge across the workspace prefix. Ambiguity (two declarations) still suppresses the edge, including across workspaces. A unique declaration does not.

Promoted-property resolution does not have this hole: `findTargetCandidates` (`scoped-binding-environment.ts:695–696`) passes a workspace prefix into `findByName`. Same-namespace relations do not.

**Interpretations.**

- Spec + workspace-integration are the contract: the edge is a violation. The requirement lists workspace separately from namespace and from "more than one declaration."
- Design is the contract: namespace identity is index-wide, and the spec sentence should be narrowed to "do not search a different namespace, even if it lives in another workspace." The code implements that design. No test uses two workspace prefixes.

This audit treats D2 as blocking against the merged requirement, with the design reading recorded so it is not silently collapsed into "the code is wrong."

### Soft

#### D3 — "Member form" is not part of `$this` or static matching

The new requirement says the enclosing owner must have exactly one member whose declared name and member form match. `symbol-model` Requirement: Owner-aware member and static call resolution (`specs/code-graph/symbol-model/spec.md:242–248`) restricts candidates to `parentId` + simple name, and forbids a `CALLS` edge when more than one symbol id remains. It does not break ties with `MemberSemantics`.

Design (`design.md` non-goals and enclosing-`$this` steps) says not to change `resolveCallTarget`, and describes the match as `parentId` + name. The code follows `symbol-model` and the design. `phpMemberSemantics` (`1218–1224`) still records static vs instance, but neither `resolveCallTarget` nor the static branch of `sameNamespaceRelations` (`2243–2246`) reads it.

Where this matters: a property or class constant and a method can share a simple name. Both have the owner's `parentId`. `selectSingleSymbol` then emits nothing, even if exactly one of them is a method. The spec's member-form sentence would emit `CALLS` to the method. `symbol-model` forbids that guess once two ids remain. PHP also allows `$this->staticMethod()`; the declaration's dispatch is `Static` and the call is an instance member call. The current resolver still links them if the name is unique.

Scenarios S1–S4 use a single instance method of that name, so both readings pass the tests. No fixture collides a property with a method, or calls a static method through `$this`.

#### D4 — Ambiguous promoted types still emit a `Property` binding

The requirement says the adapter must not emit the binding or the edge when there is more than one indexed target. Design (`design.md` promoted-property steps and edge cases) says to emit the binding with `targetSymbolId` unset, and to let `resolveBindingTarget` emit no edge when `findByName` is not unique.

Code (`2846–2866`) matches the design: the `addFact` call is outside the `sameFileTargets.length === 1` check. Same-file uniqueness only fills `targetSymbolId`. Cross-file uniqueness is workspace-scoped (`findByName` + prefix), not session-scoped, so a second `Repo` in another workspace does not suppress the edge. The requirement's "indexed target" does not say "in this workspace." Design's trade-off says "workspace symbol index."

S5 does not include two indexed `Repo` symbols. The edge is what S4 requires; the binding-suppression sentence is untested.

#### D5 — Static same-namespace `CALLS` is not limited to methods

Design says to keep methods with `parentId === target.id` and `name === call.name`. The filter (`2243–2246`) keeps every child symbol. A class whose only `run` is a constant or property (`SymbolKind.Property` in this adapter) still gets a `CALLS` edge from `Helper::run()`. `symbol-model` describes `CALLS` as an invocation of a callable symbol. S6's fixture has a single method named `run`, so the test passes. No constant/property fixture exists.

#### D6 — Requirement text covers trait and enum `$this`; scenarios and tests do not

The binding arm includes trait and enum and excludes interface. S1's GIVEN is a class. Behavior for trait, enum, and the interface exclusion is unimplemented-or-correct only by inspection, not by a test. This is not a scenario failure.

## Test Coverage

| Scenario                                                                       | Test                                                                                                                                                                                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| S1 Instance calls on the enclosing class resolve without a visibility modifier | `resolves enclosing $this calls without a namespace` (`php-language-adapter.spec.ts:682–684`), fixture `widgetBody` (`598–607`): unqualified `_helper`, `private build`, `$this->missing` | **Pass.** Asserts `CALLS` `first`/`second` → `_helper`, `third` → `build`, no `CALLS` from `fourth`, no symbol named `missing`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| S2 The same enclosing-class calls resolve inside a declared namespace          | `resolves enclosing $this calls inside a declared namespace` (`686–691`) with `namespace App\Demo`                                                                                        | **Pass.** Same assertions. Does not assert the `this` binding's `targetName` stays the simple name `Widget`.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S3 An inherited member is not required and is not invented                     | `does not invent an inherited $this member on the enclosing class` (`693–718`)                                                                                                            | **Pass.** No `CALLS` from `fifth`. No `inherited` symbol whose `parentId` is `Widget`. `BaseWidget::inherited` may exist. Does not assert the absence of an `EXTENDS` walk in general; the fixture is enough for the scenario.                                                                                                                                                                                                                                                                                                                                      |
| S4 A promoted constructor property types the following member call             | `types $this->repo->find() from a promoted constructor property` (`720–743`)                                                                                                              | **Pass** for the scenario THEN (`CALLS` `useRepo` → `Repo::find`). **Weak:** does not assert a `BindingSourceKind.Property` fact named `repo`. The edge is produced by that fact through `resolveDependencyFacts`, so the binding is exercised indirectly.                                                                                                                                                                                                                                                                                                          |
| S5 A promoted parameter without one class-like type emits nothing              | `emits no promoted binding when the type is missing, primitive, or a union` (`745–775`)                                                                                                   | **Pass** for the scenario: `private $repo`, `private int $repo`, `private Repo\|Other $repo` each assert no `Property` fact named `repo` and no `CALLS` from `useRepo`. **Gap vs requirement prose:** intersection (`Repo&Other`) and nullable (`?Repo`) are rejected in code (`/[                                                                                                                                                                                                                                                                                  | &?]/`) and listed in `design.md`, but they are not in this loop. |
| S6 An unqualified name resolves once inside the same namespace                 | `resolves unqualified same-namespace calls without use` (`777–847`)                                                                                                                       | **Pass** for `Helper::run()` → `CALLS` `run`, `new Helper()` → `CONSTRUCTS` `Helper`, `helper()` → `CALLS` function `helper`, across two `App\Demo` files, via `buildRelations`. **Does not** assert `metadata.reason === 'php-same-namespace'`. **Does not** cover leading `\` or `Other\Helper` (D1).                                                                                                                                                                                                                                                             |
| S7 Ambiguous or foreign short names stay unresolved                            | `leaves ambiguous, foreign, and imported short names unresolved by namespace index` (`849–949`)                                                                                           | **Partial.** Two `App\Demo\Helper` classes: no `CALLS` from the third file. `namespace App\Other` : no `CALLS`. `use Other\Ns\Helper` : `CALLS` to the imported `run`, and zero relations with `reason === 'php-same-namespace'`. The `use` skip is confounded: those two `App\Demo` classes already make the group size ≠ 1, so the same-namespace edge would be absent even if `ImportedType` were not skipped. The test does not show that a _unique_ same-namespace `Helper` loses to `use`. It does show the import path still reaches `Other\Ns\Helper::run`. |
| S8 A framework loader fact is left in place                                    | No test in the new `describe`. Older `'$this->loadModel emits IMPORTS when target resolves'` (`1285–1300`)                                                                                | **Gap.** The older test calls `extractRelations` and asserts one `IMPORTS` to the model file. It does not build relations through `buildRelations`, does not run `resolveDependencyFacts` with the new `this` receiver, and does not assert that the loader fact was not replaced by an enclosing-class member `CALLS`. Code inspection (loader append + `Member` skip) says the `IMPORTS` fact is still emitted.                                                                                                                                                   |

Additional requirement clauses with no new test (behavior noted above, not scenario failures):

- Same-file `FileGlobal` still resolves, and same-namespace does not add a second edge.
- `Receiver` names (`self`, `static`, `parent`) are skipped. An older test `resolves self:: and static:: calls to methods of the enclosing class` (`2309`) still passed in the full file run; it is not a same-namespace test.
- Trait and enum `$this`; interface has no `this` binding.
- Cross-workspace unique namespace match (D2).
- Promoted type with two indexed targets (D4).
- Static call whose only same-named member is a constant or property (D5).

## Spec Dependency Chain consistency

Depth 1 dependencies declared on the change: `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`. None of those specs were edited by this change.

| Dependency                         | Relation to the new requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Conflict?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:language-adapter`      | Call resolution (`spec.md:202–211`): `CALLS` may be emitted from `buildRelations` or from the shared binding path; adapters must not invent speculative callees; resolvable Member/Static facts must not also grow a competing edge in `buildRelations`. Pass 2 (`spec.md:164`, `:312–319`): no per-file filesystem I/O; session data only. Scoped bindings (`spec.md:239–254`): adapters should emit deterministic `this` / property / parameter facts; shared lookup stays in the common pipeline. Multi-file free calls (`spec.md:211`): zero or many candidates yield no edge. | **No conflict on the mechanisms that the scenarios exercise.** `$this` stays a `CallForm.Member` fact plus a receiver binding; `sameNamespaceRelations` does not also emit a member edge. Unbound static/free/constructor names are not resolvable by the per-file environment, so the Pass 2 edge is not a second edge for the same proof. Empty and ambiguous groups emit nothing. No filesystem I/O in `sameNamespaceRelations`. **D1** is also a conflict with "do not invent a callee": a qualified name is turned into a different namespace's symbol. The language-adapter rule that package free-call sets should be non-test files is a MAY for that separate mechanism; this requirement says "indexed declaration" and the design explicitly includes test-category files. Not scored as a contradiction. |
| `code-graph:symbol-model`          | Owner-aware member resolution (`spec.md:242–248`): `parentId` + simple name; more than one id ⇒ no `CALLS`. Lexical bindings must not become guessed edges (`spec.md:229–240`). `CALLS` targets a callable invocation.                                                                                                                                                                                                                                                                                                                                                             | **D3:** the new "member form" sentence is stricter than owner-aware resolution and is not implemented. Implementing it by ignoring a second symbol id (property vs method) would contradict `symbol-model`. **D5:** a `CALLS` edge to a constant/property is weaker than "callable symbol." Inherited `$this` staying unresolved matches "do not guess."                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `code-graph:workspace-integration` | Pass 2 sees every workspace (`spec.md:103`). Qualified names resolve through the qualified-name map (`spec.md:101–102`). Canonical resolution must not infer a cross-workspace target from name uniqueness (`spec.md:208`).                                                                                                                                                                                                                                                                                                                                                        | **D2** conflicts with line 208 and with the new requirement's workspace clause. Promoted-property lookup is workspace-prefixed and does not conflict. Exact `use` / PSR-4 resolution is unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Neighboring requirements in `code-graph:php-language-adapter`

| Neighbor                                             | Spot-check                                                                                                                                                                                            | Conflict with the new requirement?                                                                                                                                                                                                  |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scoped bindings, calls, types, and construction      | Explicit `new` may produce construction/type/call evidence; a runtime container lookup must not. `$this` is specified later in the same spec as a lexical binding, not an independent logical target. | **No.** The new `this` fact is `BindingSourceKind.Receiver` pointing at the existing type symbol. It does not synthesize a symbol. Same-namespace edges are separate `CALLS` / `CONSTRUCTS` for names that have no lexical binding. |
| Static and framework dependency facts / no-guessing  | A literal loader emits `IMPORTS` only when a candidate resolves. Unresolved loaders emit nothing. Comments and string literals must not emit loader facts.                                            | **No code conflict.** Loader extraction is not rewritten. S8's "do not replace the loader fact" is met on inspection and untested in combination with the new binding (coverage gap, not a second behavior).                        |
| Pass 2 uses AST facts and performs no filesystem I/O | Pass 2 consumes parser-derived facts and prepared session metadata.                                                                                                                                   | **No.** `sameNamespaceRelations` reads `FileAnalysis` already stored on the session (`callFacts`, `bindingFacts`, `namespace`, symbols). It does not re-parse or scan source with regular expressions.                              |
| PHP logical identity                                 | Case-insensitive lookup remains unsupported.                                                                                                                                                          | **No.** Namespace grouping is case-sensitive on the stored namespace string.                                                                                                                                                        |

## Summary counts

| Item                             | Count                                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scenarios in the new requirement | 8                                                                                                                                                                                                                                    |
| Scenarios pass                   | 6 (S1, S2, S3, S4, S5, S6)                                                                                                                                                                                                           |
| Scenarios partial / gap          | 2 (S7 use-import isolation; S8 no combined loader assertion)                                                                                                                                                                         |
| Scenarios fail                   | 0                                                                                                                                                                                                                                    |
| Blocking findings                | 2 (D1 qualified-name collapse; D2 cross-workspace same-namespace match)                                                                                                                                                              |
| Soft observations                | 4 (D3 member form vs `symbol-model`; D4 binding still emitted for ambiguous promotion targets; D5 static `CALLS` not limited to methods; D6 trait/enum/`use`/loader/FileGlobal coverage notes, with S7 and S8 already counted above) |
| Adapter test file                | 147 passed, 0 failed                                                                                                                                                                                                                 |
| Verdict for this spec            | **Non-compliant**                                                                                                                                                                                                                    |

S4 is counted as pass because its THEN is only the `CALLS` edge. The missing `Property` assertion is noted under S4 and is not a seventh gap. S6 is counted as pass because its THEN (the three unqualified references) holds; D1 is a requirement-level failure outside that scenario's GIVEN.
