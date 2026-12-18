# Tasks: graph-flows-03-php-this-and-namespace-calls

## 1. Receiver binding

- [x] 1.1 Bind `this` on class, trait, and enum
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.extractBindingFactsFromData` — add a `this` receiver binding next to the existing `self` and `static` bindings
      Approach: when the node kind is `class_declaration`, `trait_declaration`, or `enum_declaration` and `typeSymbol` is defined, call `addFact('this', BindingSourceKind.Receiver, typeName, ...)` with `scopeId` and `targetSymbolId` set to `typeSymbol.id`. Do not add it for `interface_declaration`. Leave `extractCallFactsFromData` and `nodeKind` unchanged
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 2. Promoted properties

- [x] 2.1 Emit a class-scoped property binding for one promoted type
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.extractBindingFactsFromData` — handle `property_promotion_parameter`
      Approach: read the variable and type with the `simple_parameter` fallbacks. Reject missing types, primitives, and any type text containing `|`, `&`, or `?`. Walk parents to the nearest class, trait, or enum and match `symbols` by file, name, and start line. Emit `BindingSourceKind.Property` on that type symbol id, name without `$`, `targetName` from `getPhpClassTail`. Set `targetSymbolId` only when exactly one same-file class-like symbol has that simple name
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 3. Same-namespace relations

- [x] 3.1 Add `sameNamespaceRelations`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.sameNamespaceRelations` — new private method
      Approach: return `[]` when `analysis.namespace` is empty. Group top-level symbols from `context.session.getAllFilePaths()` / `getAnalysis` by namespace, simple name, and kind group (`type` or `function`). Do not use `findSymbolByQualifiedName`. Skip member calls, names containing `\`, names with `ImportedType` or `FileGlobal` bindings, and names already declared top-level in the calling file. Emit one `CALLS` or `CONSTRUCTS` only when the group length is 1 and, for static calls, exactly one child method matches. Source is `call.callerSymbolId`. Metadata reason is `php-same-namespace`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 3.2 Append the relations from `buildRelations`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.buildRelations` — call `sameNamespaceRelations` and append before return
      Approach: keep require, loader, and hierarchy relations. Do not cache the namespace map on the adapter instance
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 4. Tests

- [x] 4.1 Assert enclosing `$this` calls with and without a namespace
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: new cases — `Widget._helper`, `build`, and `missing`
      Approach: analyze the synthetic fixture with `InMemoryIndexSession`, run `resolveDependencyFacts`, and assert `CALLS` from `first` and `second` to `_helper`, from `third` to `build`, no edge from `fourth`, and no symbol named `missing`. Repeat under `namespace App\Demo`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.2 Assert inherited `$this` is not invented
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `Widget extends BaseWidget` — `fifth` calls `$this->inherited`
      Approach: `inherited` exists only on `BaseWidget`. Assert no `CALLS` from `fifth` and no `inherited` symbol whose `parentId` is `Widget`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.3 Assert a promoted `Repo $repo` call
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: `$this->repo->find()`
      Approach: index `Repo::find` and `Widget.__construct(private Repo $repo)`. Assert one `CALLS` edge to `find` after `resolveDependencyFacts`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.4 Assert promoted parameters that are not one class-like type
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: untyped, `int`, and `Repo|Other` promoted `$repo`
      Approach: assert no `BindingSourceKind.Property` fact named `repo` and no `CALLS` edge to `find`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.5 Assert a unique same-namespace call set
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: two `App\Demo` files
      Approach: one file declares `Helper::run` and `function helper`. The other has no `use` and contains `Helper::run()`, `new Helper()`, and `helper()`. Register both analyses, call `buildRelations`, and assert one `CALLS` to `run`, one `CONSTRUCTS` to `Helper`, and one `CALLS` to `helper`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.6 Assert ambiguous, foreign, and imported short names
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: duplicate `Helper`, `App\Other`, and `use`
      Approach: two `Helper` classes in `App\Demo` emit no `CALLS`. A call in `App\Other` does not target them. A file with `use Other\Ns\Helper` keeps that import target and gains no `App\Demo\Helper` edge
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.7 Keep the loader regression
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`: existing `$this->loadModel('User')` case
      Approach: leave the recognizer code unchanged and confirm the existing `IMPORTS` assertion still passes
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 4.8 Run the PHP adapter test file
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts`. Done when that command exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 5. Qualified names, workspace, and callable static targets

- [x] 5.1 Mark qualified call text on existing metadata
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.extractCallFactsFromData`
      Approach: keep `getPhpClassTail` as the stored `name` or `receiverName`. When the written constructor class, free-function callee, or static receiver contains `\`, set `metadata` to `{ phpQualifiedName: true }`. Do not change member-call facts. Do not rewrite `nodeKind`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 5.2 Restrict `sameNamespaceRelations` to one workspace and to methods
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `PhpLanguageAdapter.sameNamespaceRelations`
      Approach: skip a call when `metadata.phpQualifiedName` is true. Group only symbols whose `splitWorkspaceIdentity` workspace equals the caller workspace. For `CallForm.Static`, keep a child only when `kind === SymbolKind.Method`
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 5.3 Cover the audit gaps in the PHP adapter tests
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: add fixtures for a unique `use` that wins over one same-namespace `Helper`; qualified `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()`; `ws-a` versus `ws-b`; a class constant named `run`; two same-workspace `Repo` types that still emit a `Property` binding and no `CALLS`; and `$this->loadModel` through `buildRelations` with no enclosing `loadModel` method. Re-run the PHP adapter test file until it exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 6. Workspace uniqueness, callable targets, and the remaining fixtures

- [x] 6.1 Leave promoted property targets unset
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `extractBindingFactsFromData`
      Approach: keep emitting `BindingSourceKind.Property` for one class-like promoted type. Pass `undefined` as `targetSymbolId` even when the calling file has exactly one class of that name
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 6.2 Require a unique callable child
      `packages/code-graph/src/domain/services/scoped-binding-environment.ts`: `resolveCallTarget`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `sameNamespaceRelations`
      Approach: count every child with the callee name. Emit a target only when that count is 1 and the kind is `Method` or, in `resolveCallTarget`, `Function`. In `sameNamespaceRelations`, require `Method`. Skip `getFileCategory === 'test'` while grouping same-namespace declarations
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 6.3 Add the remaining PHP fixtures
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: same-file `Repo` plus a second workspace `Repo` emits a binding with no target and no `CALLS`. A unique `Repo` in another file still emits `CALLS`. Trait and enum `$this` emit `CALLS`; an interface has no `this` binding. A property callee and a property-plus-method homonym emit no `CALLS`. A method that shares `run` with a class constant emits no same-namespace `CALLS`. Qualified call facts store `phpQualifiedName`. A test-category `Helper` is not a same-namespace target. Extend the bad-promotion loop with `Repo&Other`, `?Repo`, and `Repo|null`. Re-run the PHP adapter test file until it exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 7. Class-like promoted counts and the last fixtures

- [x] 7.1 Count only top-level class-like symbols for a promoted type
      `packages/code-graph/src/domain/services/scoped-binding-environment.ts`: `resolveBindingTarget`
      Approach: when `sourceKind` is `Property` and `targetSymbolId` is unset, filter `findByName` candidates to symbols with no `parentId` whose kind is `Class`, `Interface`, `Enum`, or `Type`. A function or a member named `Repo` must not change the count
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 7.2 Cover the remaining audit clauses
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: a function named `Repo` and a `Repo` class in another workspace still leave one `CALLS` to the caller-workspace `Repo::find`. `$this->run()` against only a class constant, and `$this->A()` against only an enum case, emit no `CALLS`. `Helper` with a property and a method named `run` emits no same-namespace `CALLS`. A namespaced same-file `Helper::run()` emits exactly one `CALLS` and no `php-same-namespace` relation. Re-run the PHP adapter test file until it exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 8. Separate name sets and the last homonym fixtures

- [x] 8.1 State that class-like names and function names do not suppress each other
      `specd-sdd/changes/20261102-185808-graph-flows-03-php-this-and-namespace-calls/deltas/code-graph/php-language-adapter/spec.md.delta.yaml`
      Approach: the same-namespace paragraph already records separate candidate sets. No adapter change. `sameNamespaceRelations` keeps the `type` and `function` groups
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 8.2 Cover members, interface, trait, enum, and the class-function pair
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: a method, a property, and a class constant named `Repo` do not remove `CALLS` to the one class `Repo::find`. A second interface, trait, or enum named `Repo` keeps the `repo` binding with no target and emits no `CALLS`. One class `Helper` and one function `Helper` in `App\Demo` still emit `CALLS` for `Helper::run()` and `Helper()`. Re-run the PHP adapter test file until it exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)

## 9. Lock the unset promoted target and the qualified tail

- [x] 9.1 State that a unique promoted binding still has no target and that qualified facts store the simple tail
      `specd-sdd/changes/20261102-185808-graph-flows-03-php-this-and-namespace-calls/deltas/code-graph/php-language-adapter/verify.md.delta.yaml`
      Approach: every unique promoted success scenario requires the `repo` binding to have no target symbol. The qualified-reference scenario requires `\Other\Ns\Helper::run()` to store receiver `Helper` and name `run`, `new \Other\Ns\Helper()` to store name `Helper`, and `\helper()` to store name `helper`, each with `phpQualifiedName`. No adapter change
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
- [x] 9.2 Assert the unset target and the simple tails
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
      Approach: the four unique promoted success tests read the `repo` property binding and expect `targetSymbolId` to be undefined. The qualified-fact test expects those three stored tails. Re-run the PHP adapter test file until it exits 0
      (Req: PHP enclosing this, promoted properties, and same-namespace calls)
