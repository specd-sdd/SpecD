# Proposal: graph-flows-03-php-this-and-namespace-calls

## Motivation

PHP call edges still miss three deterministic cases that make `graph impact --direction dependents` report a false zero: `$this->method()`, a member call through a promoted constructor property, and an unqualified same-namespace call with no `use`. Owner-aware member resolution and Go call emission are already in the tree; this change is the next PHP-only slice.

## Current behaviour

`PhpLanguageAdapter.extractCallFactsFromData` records member, static, free, and constructor calls. `$this->method()` is stored with receiver name `this` after stripping `$`. `extractBindingFactsFromData` binds `self` and `static` to the enclosing class and does not bind `this`, so `resolveCallTarget` finds no receiver and emits no `CALLS` edge. `self::method()` already resolves.

`$this->repo->find()` stores receiver `repo`. Typed parameter bindings cover `simple_parameter` only. A `property_promotion_parameter` is counted as a write and is not a typed binding, so the promoted property type never becomes the receiver type.

Unqualified `Helper::run()`, `new Helper()`, and `helper()` resolve only when a same-file `FileGlobal` binding or a `use` import names the target. Declarations are logical symbols on the namespace surface, and `publicBindings` stays empty. Another file in the same namespace, with no `use`, produces no edge. Explicit `use` plus PSR-4 package identity already resolves imported names.

Framework loaders (`$this->loadModel`, `$this->load->model`, `$this->get`) stay on the existing recognizer path and are not general member resolution.

## Proposed solution

Keep resolution deterministic: emit an edge only when the target is unique. Ambiguity emits nothing.

- Bind the receiver name `this` to the enclosing class the same way `self` and `static` are bound, including methods declared without a visibility modifier.
- Record a typed binding for a promoted constructor property from `property_promotion_parameter`, so `$this->repo->find()` uses that property's type as the receiver. Do not guess when the type is missing, primitive, or ambiguous.
- Resolve unqualified class, constructor, and function names against other indexed declarations in the same PHP namespace and the same workspace when no `use` is present and exactly one declaration matches. The written name must contain no `\`. A leading `\` or a relative qualifier such as `Other\Helper` keeps its existing resolution and must not fall back to the caller's namespace through the simple tail. Do not add a second resolution path for names that already resolve through `use` or a same-file binding. Do not match a declaration in another workspace only because the namespace string and the simple name are unique.

Leave inherited members (`$this->inherited()`), vendor receivers (`$obj->m()` where the type is outside the index), global-scope `include` semantics, and the inline framework loaders unchanged.

## Specs affected

### New specs

None.

### Modified specs

- `code-graph:php-language-adapter`: require deterministic `CALLS` edges for `$this->method()`, promoted-property receivers, and unique same-namespace calls without `use`.
  - Depends on (added): none
  - Depends on (removed): none

Existing dependencies stay `code-graph:language-adapter`, `code-graph:symbol-model`, and `code-graph:workspace-integration`.

## Impact

The edit stays inside `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts` and `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`.

`extractCallFactsFromData` is called only by `PhpLanguageAdapter.analyzeFile`. Impact on that method is HIGH because `analyzeFile` sits on the index path: 3 direct dependents, 12 transitive, 18 affected files, mostly composition, public barrels, and SDK orchestration (`run-index-project-graph`, `run-graph-impact`, `run-graph-search`). The stored simple name stays the class tail so loader recognizers that match `Drupal` or `App\Services\Mailer::class` keep working. When the written constructor, free-function, or static receiver text contains `\`, the existing `CallFact.metadata` records that the reference was qualified. That is not a new fact field and not a schema bump. `nodeKind` in the same file is a CRITICAL hotspot (52 callers) and must not be rewritten.

`resolveCallTarget` in `scoped-binding-environment.ts` already resolves a member or static call from a unique receiver binding to a child whose `parentId` is that receiver. This change supplies the missing PHP bindings and the same-namespace lookup; it does not fork language-specific resolution in consumers.

## Technical context

Verified against the current adapter after the contracts, package-identity, and owner-aware commits. The three gaps are still open.

Agreed constraints:

- No numeric confidence. Ambiguity means no edge.
- Consumers do not branch on language. The adapter declares the facts; owner-aware resolution stays shared.
- Fields stay additive. This slice does not bump the graph schema.
- The graph is static reachability, not execution order.
- The private legacy project that showed the false zero must not appear in tests, fixtures, spec text, or scenario names. Verification uses a synthetic `Widget` / `BaseWidget` fixture, with and without `namespace App\Demo`.
- `$this->inherited()` is out of scope: resolution looks up members whose `parentId` is the receiver, not inherited owners.
- `$obj->m()` for a vendor type stays out of scope.
- PHP global scope and `include` stay out of scope (later facts and recognizer work).
- Do not move or rewrite the inline loader recognizers.
- A compliance audit of the first implementation showed two contract holes. `getPhpClassTail` drops `\` before Pass 2, so `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper`, and `\helper()` were resolved as short names in the caller namespace. `sameNamespaceRelations` also grouped symbols by namespace string across every workspace in the session. Both are rejected: qualified text is marked on `CallFact.metadata`, and candidates must share the caller's workspace prefix.
- `$this` member selection stays `parentId` plus simple name, and only when one symbol id remains. That matches `code-graph:symbol-model`. A separate member-form tie-break is not added.
- A promoted type with more than one indexed target in the caller workspace still emits the `Property` binding and emits no `CALLS` edge.
- A same-namespace static call emits `CALLS` only when exactly one child has that name and that child is a method. A method that shares the name with a constant or property emits nothing.
- A promoted property binding never stores `targetSymbolId` during file analysis. The workspace symbol index emits `CALLS` only when exactly one top-level class, interface, trait, or enum of that simple name exists in the caller workspace. A function or a member with the same name does not count, and a class in another workspace does not count. A second class-like symbol in the same workspace, including one in the calling file, suppresses the edge.
- `$this->method()` emits `CALLS` only when the unique child is a method or a function. A unique property, class constant, or enum case is not a call target. Two child ids that share the name emit nothing. A namespaced same-file call keeps the file-global edge and does not add a second same-namespace edge.
- Same-namespace candidates exclude files registered with category `test`, matching the non-test candidate set in `code-graph:language-adapter`. Class-like names and function names are separate sets: a class `Helper` and a function `Helper` do not suppress each other.
- A qualified reference records `metadata.phpQualifiedName` while the stored name stays the simple tail.

## Open questions

None. The audit corrections above are settled and do not change the spec direction.
