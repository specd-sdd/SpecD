# Design: graph-flows-03-php-this-and-namespace-calls

## Non-goals

- No `CALLS` edge is required for `$this->inherited()` when `inherited` is declared only on an ancestor. Do not walk `EXTENDS` to satisfy that call. Do not create a symbol on the enclosing type.
- No edge for `$obj->method()` when the receiver type is not an indexed symbol, including vendor types.
- No new resolution for files that declare no namespace. Cross-file global-namespace names and `include` / `require` semantics stay as they are.
- Do not edit the CakePHP, CodeIgniter, Yii, Laravel, Symfony, or Zend loader recognizers. `$this->loadModel`, `$this->load->model`, and `$this->get` keep their current `IMPORTS` facts.
- No graph schema bump and no new `CallFact` or `BindingFact` field. Qualified references are marked on the existing `CallFact.metadata` record. The stored `name` and `receiverName` stay the simple tail so loader recognizers keep matching `Drupal` and `::class` literals.
- `resolveCallTarget` gains one shared filter: after owner and name select exactly one child, a `Member` or `Static` call emits a target only when that child is `SymbolKind.Method` or `SymbolKind.Function`. Two child ids still emit nothing. There is no PHP branch and no member-form tie-break.
- `resolveBindingTarget`, for a `BindingSourceKind.Property` fact whose `targetSymbolId` is unset, counts only top-level `Class`, `Interface`, `Enum`, and `Type` symbols from `findByName`. A function or a member with the same simple name does not count. The workspace prefix already drops other workspaces.
- Do not rewrite `nodeKind`.

## Affected areas

- `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
  - `PhpLanguageAdapter.extractBindingFactsFromData` (line 2501). Signature stays:

    ```ts
    private extractBindingFactsFromData(
      root: SgNode,
      filePath: string,
      _content: string,
      symbols: SymbolNode[],
      imports: ImportDeclaration[],
      callableIndex?: CallableContainmentIndex,
    ): BindingFact[]
    ```

    Behavioral change: inside the existing class, trait, and enum branch that already binds `self` and `static`, also bind the name `this` with `BindingSourceKind.Receiver`, `targetName` equal to the type name, `scopeId` and `targetSymbolId` equal to that type symbol id. Do not add `this` on `interface_declaration`. Add a `property_promotion_parameter` arm that emits `BindingSourceKind.Property` for one class-like promoted type, scoped to the enclosing class, trait, or enum symbol id.

  - `PhpLanguageAdapter.buildRelations` (line 2040). Signature stays:

    ```ts
    buildRelations(analysis: FileAnalysis, context: RelationBuildContext): Relation[]
    ```

    Behavioral change: after the existing relation list is built, append `CALLS` or `CONSTRUCTS` for unqualified same-namespace references that the per-file binding environment cannot see. Use a map local to this call. Do not store it on the adapter instance.

  - `PhpLanguageAdapter.extractCallFactsFromData` keeps the simple tail from `getPhpClassTail`. When the written constructor class, free-function callee, or static receiver contains `\`, set `metadata` to `{ phpQualifiedName: true }`. `$this->method()` still stores `CallForm.Member` with `receiverName` `this`. `$this->repo->find()` still stores `receiverName` `repo`. Unqualified `Helper::run()`, `new Helper()`, and `helper()` still store the simple name with `metadata` left undefined.
  - Impact: `extractCallFactsFromData` is HIGH only because `analyzeFile` sits on the index path (3 direct dependents, 12 transitive, 18 files, mostly barrels and SDK orchestration). This change does not edit that method. `extractBindingFactsFromData` and `buildRelations` are called from the same `analyzeFile` / relation phase. No public signature changes, so callers stay source-compatible. `nodeKind` is CRITICAL (52 callers) and is not edited.
  - Backwards compatibility: existing `self::`, `static::`, `use` imports, same-file `FileGlobal` bindings, PSR-4 imports, and loader `IMPORTS` stay. New edges are additive.

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`
  - Add the scenarios below. Do not rename or delete existing loader tests.

- `packages/code-graph/src/domain/services/scoped-binding-environment.ts`
  - `resolveCallTarget`. After `selectSingleSymbol`, return `undefined` unless the symbol kind is `Method` or `Function`. Do not filter the candidate list down to methods before the uniqueness check.

No other file is modified. `comment-and-doc-helpers.ts` is covered by the PHP spec and is not part of this behavior. `docs/` has no page that lists these PHP resolution limits, and there is no CLI or schema change, so no documentation file is updated.

## New constructs

One private method on `PhpLanguageAdapter`:

```ts
/**
 * Appends CALLS or CONSTRUCTS for unqualified names that exist once in the file namespace.
 * Skips names already bound by a same-file declaration or a use import.
 * @param analysis - Analysis of the calling file.
 * @param context - Relation build context whose session contains every indexed file.
 * @returns Relations to append. Empty when the file has no namespace or every name is ambiguous.
 */
private sameNamespaceRelations(
  analysis: FileAnalysis,
  context: RelationBuildContext,
): Relation[]
```

No new type, file, or exported symbol.

## Data models & Contracts

No schema change. Reuse `BindingFact` and `Relation`.

`this` binding, one per class, trait, or enum that already receives `self`:

- `name`: `'this'`
- `sourceKind`: `BindingSourceKind.Receiver`
- `targetName`: enclosing type simple name
- `scopeId`: enclosing type symbol id
- `targetSymbolId`: same id
- `filePath` and `location`: the type declaration start, same coordinates already used for `self`

Promoted-property binding:

- `name`: parameter name without `$`
- `sourceKind`: `BindingSourceKind.Property`
- `targetName`: `getPhpClassTail` of the single type
- `scopeId`: enclosing class, trait, or enum symbol id
- `targetSymbolId`: always `undefined` at analysis time, so a same-file type cannot hide a second workspace declaration
- `location`: the `property_promotion_parameter` range

Same-namespace relation:

- `type`: `RelationType.Calls` for `CallForm.Static` and `CallForm.Free`; `RelationType.Constructs` for `CallForm.Constructor`
- `source`: `call.callerSymbolId`
- `target`: the single matching symbol id
- `metadata`: `{ reason: 'php-same-namespace', line, column }` using `call.location`

A same-namespace candidate is a symbol from an indexed file whose analysis `namespace` equals the caller namespace, whose workspace from `splitWorkspaceIdentity(filePath)` equals the caller's workspace, whose `parentId` is `undefined`, and whose `name` equals the simple name. A missing workspace identity matches only another missing identity. Class-like kinds are `Class`, `Interface`, `Trait`, and `Enum`. Functions use `SymbolKind.Function`. A static `CALLS` target is a child with `SymbolKind.Method` only.

## Approach & Execution flow

### Enclosing `$this`

1. In the existing type-declaration arm of `extractBindingFactsFromData`, keep the `self` and `static` bindings for class, trait, interface, and enum.
2. When the node kind is `class_declaration`, `trait_declaration`, or `enum_declaration`, and `typeSymbol` is defined, call `addFact` for `'this'` with the same target, scope, and symbol id as `self`.
3. Leave the `$this` call shape in `extractCallFactsFromData` as it is. `resolveCallTarget` resolves `CallForm.Member` by `parentId` and simple name. When more than one child id shares that name, emit nothing. When the single child is not a method or function, emit nothing. Do not drop the non-method before counting.
4. `first` and `second` therefore call `Widget._helper`. `third` calls `Widget.build`. `fourth` finds no child named `missing` and emits nothing. No symbol is created for `missing`.
5. `fifth` calling `$this->inherited()` finds no child of `Widget` and emits nothing even when `BaseWidget.inherited` exists.

### Promoted constructor property

1. When the walk sees `property_promotion_parameter`, read the variable name and the type node with the same field fallbacks already used for `simple_parameter`.
2. Reject the parameter when the type node is missing, the type text contains `|`, `&`, or `?`, or the tail is one of `string`, `int`, `float`, `bool`, `array`, `iterable`, `object`, `mixed`, `void`, `never`, `null`, `false`, `true`, `callable`, `iterable`.
3. Accept only a `named_type`, `name`, or `qualified_name` whose tail matches `/^[A-Z]/` or a leading `\`.
4. Walk parents to the nearest `class_declaration`, `trait_declaration`, or `enum_declaration`. Match `symbols` by file path, simple name, and start line, the same way the `self` arm finds `typeSymbol`. If that symbol is missing, emit no binding.
5. Emit the `Property` binding on that type symbol id so every method of the type can see it. Do not scope it to the constructor.
6. `$this->repo->find()` already has `receiverName` `repo`. The resolver binds `repo` to `Repo` and then selects the single child named `find`. Zero or several `find` children emit no edge.
7. Do not set `targetSymbolId`. `resolveBindingTarget` uses `findByName` with the caller's workspace prefix and keeps only top-level class, interface, trait, and enum symbols. It returns a target only when that filtered list has length 1. A function named `Repo`, or a `Repo` class in another workspace, does not suppress the edge. A `Repo` declared beside `Widget` plus another class `Repo` in the same workspace still emits the `Property` binding and emits no `CALLS` edge. A `Repo` that exists only in another file of the same workspace, and is the only class-like symbol, still types `$this->repo->find()`.

### Same namespace without `use`

1. Per-file facts stay unchanged. A same-file `Helper` still resolves through its `FileGlobal` binding inside `resolveDependencyFacts`. A `use` name still resolves through `ImportedType`.
2. `sameNamespaceRelations` runs only when `analysis.namespace` is a non-empty string.
3. Build, once per call, a list of indexed analyses by `context.session.getAllFilePaths()` and `getAnalysis`. Keep a symbol only when `splitWorkspaceIdentity` reports the same workspace as the calling file and `context.session.getFileCategory(filePath)` is not `test`. Group those top-level symbols by `namespace + '\\' + name + '\\' + kindGroup`, where `kindGroup` is `type` for class, interface, trait, and enum, and `function` for functions. The two groups do not suppress each other: one class `Helper` and one function `Helper` still resolve `Helper::run()` and `Helper()`.
4. For each `analysis.callFacts` entry:
   - Skip when `callerSymbolId` is undefined.
   - Skip when `form` is `Member`.
   - Skip when `call.metadata?.['phpQualifiedName'] === true`.
   - For `Static`, the receiver text is `call.receiverName` and the member is `call.name`.
   - For `Constructor` and `Free`, the simple name is `call.name`.
   - Skip when the simple name contains `\` or the receiver contains `\`.
   - Skip when `analysis.bindingFacts` has `ImportedType`, `FileGlobal`, or `Receiver` for that simple name.
   - Skip when `analysis.symbols` has a top-level symbol of the same name.
5. Look up the group for this file's namespace and that simple name. If the group length is not 1, emit nothing.
6. For `Constructor`, target that symbol and emit `CONSTRUCTS`.
7. For `Free`, emit `CALLS` only when the single symbol's kind is `Function`.
8. For `Static`, the single symbol must be class-like. Load `context.session.findSymbolsByFile(target.filePath)` and keep every child with `parentId === target.id` and `name === call.name`. Emit `CALLS` only when that list has length 1 and the child kind is `SymbolKind.Method`.
9. Append these relations in `buildRelations` before the return. Do not remove loader or hierarchy relations.

`Helper::run()`, `new Helper()`, and `helper()` in a second `App\Demo` file therefore each get one edge. Two `Helper` classes in `App\Demo` produce no edge. `App\Other` does not see `App\Demo\Helper`. A file that already has `use Other\Helper` keeps that import because step 4 skips the name.

## Error handling & Edge cases

No new error class. Failure is absence of an edge.

- No enclosing type symbol: no `this` binding and no promoted binding.
- Member not declared on the enclosing type: no edge and no synthetic symbol.
- Promoted union, intersection, nullable, primitive, or missing type: no binding.
- Promoted type whose simple name matches more than one indexed symbol in the workspace, including one declaration in the calling file: the binding stays, `targetSymbolId` stays unset, and the resolver emits nothing. A unique promoted type also leaves `targetSymbolId` unset on the binding; the `CALLS` edge comes from `resolveBindingTarget`, not from the analyze-time fact.
- No namespace declaration: `sameNamespaceRelations` returns `[]`.
- Two same-namespace declarations: no edge.
- Written text containing `\`, or `use`: existing path, no same-namespace edge. The `\` guard reads `metadata.phpQualifiedName` because `getPhpClassTail` has already stored the simple tail. `\Other\Ns\Helper::run()` stores receiver `Helper` and name `run`, `new \Other\Ns\Helper()` stores name `Helper`, and `\helper()` stores name `helper`.
- Same namespace string in a different workspace: no edge.
- `call.callerSymbolId` undefined: no same-namespace relation, because a `CALLS` source must be the enclosing callable.
- Test-category files are excluded from the same-namespace candidate set. Do not read the filesystem.
- The qualified-name map on the session overwrites collisions. Do not use `findSymbolByQualifiedName` for this feature. Count symbols from `getAnalysis`.

## Key decisions

- **Bind `this` like `self`.** `extractCallFactsFromData` already emits receiver `this`. The missing fact is the receiver binding. Rejected alternative: special-case `$this` inside `resolveCallTarget`, which would put PHP in the shared resolver.
- **Scope promoted properties to the type, not the constructor.** A constructor-scoped binding is invisible to sibling methods. Rejected alternative: reuse the `simple_parameter` arm unchanged.
- **Emit cross-file namespace edges from `buildRelations`.** All files are registered before Pass 2, so the count is deterministic. Rejected alternative: set `targetSymbolId` during `analyzeFile`, which depends on index order. Rejected alternative: teach `resolveCallTarget` to read PHP metadata.
- **Count declarations instead of the qualified-name map.** That map keeps one id per qualified string and would hide a duplicate `Helper`.
- **Mark qualification in metadata.** Keeping the tail preserves loader matches. Rejected alternative: store `Other\Ns\Helper` in `receiverName`, which would change every qualified static and `::class` fact the recognizers already consume.
- **Filter the namespace group by workspace.** `workspace-integration` forbids inferring a cross-workspace target from name uniqueness. Rejected alternative: treat the session namespace string as global.

## Trade-offs

- Promoted types resolve only when one top-level class-like symbol of that simple name exists in the caller workspace. A second class, interface, trait, or enum suppresses the edge, even when one declaration is in the calling file. A non-type symbol does not. Mitigation: the binding is still emitted so a later unique index can resolve it without a second fact shape.
- Same-namespace edges are produced in Pass 2, not inside `resolveDependencyFacts`. Impact still sees them because both relation lists are persisted. Mitigation: skip names the resolver already binds so the same call does not get two edges.
- Inherited `$this` calls stay unresolved. Mitigation: recorded as a non-goal; hierarchy facts are unchanged.
- `getAllFilePaths` is scanned once per calling file inside `sameNamespaceRelations`. Mitigation: group into a local `Map` for that call only.

## Spec impact

`graph impact --spec code-graph:php-language-adapter --direction dependents` reports risk LOW, 0 direct, indirect, and transitive dependent specs. No other spec changes requirements. `code-graph:language-adapter`, `code-graph:symbol-model`, and `code-graph:workspace-integration` stay dependencies and are not edited.

This design stays inside the infrastructure adapter. It does not import infrastructure from domain, does not add I/O, and does not change a public barrel signature.

## Dependency map

```mermaid
graph LR
  analyzeFile -. calls .-> extractBindingFactsFromData
  analyzeFile -. calls .-> extractCallFactsFromData
  IndexCodeGraph_execute -. calls .-> resolveDependencyFacts
  IndexCodeGraph_execute -. calls .-> buildRelations
  buildRelations -. calls .-> sameNamespaceRelations
  resolveDependencyFacts -. reads .-> BindingFact
  phpSpec -. depends on .-> languageAdapter
  phpSpec -. depends on .-> symbolModel
```

```
┌──────────────────────────┐
│ PhpLanguageAdapter       │
│ analyzeFile              │
│  extractBindingFacts     │
│  extractCallFacts        │
│ buildRelations           │
│  sameNamespaceRelations  │
└────────────┬─────────────┘
             │ facts and relations
             ▼
┌──────────────────────────┐
│ resolveDependencyFacts   │
│ unchanged                │
│ risk of analyzeFile path │
│ HIGH, signatures stable  │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ CALLS / CONSTRUCTS       │
│ graph impact dependents  │
└──────────────────────────┘
```

## Migration / Rollback

No storage migration. The next `graph index` writes the new edges into the existing relation tables. Rollback is reverting the adapter and reindexing. Old indexes simply lack the new edges until then.

## Testing

Automated tests in `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` use `InMemoryIndexSession`, `analyzeFile` for each fixture, then `resolveDependencyFacts` for `$this` and promoted properties, and `buildRelations` for cross-file namespace cases. Fixtures are synthetic. No private project name appears.

- No namespace: `Widget` with `function _helper`, `private function build`, callers `first`, `second`, `third`, and `fourth` calling `$this->missing`. Assert `CALLS` from `first` and `second` to `_helper`, from `third` to `build`, no edge from `fourth`, and no symbol whose name is `missing`.
- Same source under `namespace App\Demo`. Same assertions.
- `Widget extends BaseWidget`, `inherited` only on `BaseWidget`, `fifth` calls `$this->inherited`. Assert no `CALLS` from `fifth` and no `inherited` symbol whose `parentId` is `Widget`.
- `Repo::find` indexed, `Widget.__construct(private Repo $repo)`, method calls `$this->repo->find()`. Assert one `CALLS` to `find`.
- Promoted `$repo` with no type, with `int`, and with `Repo|Other`. Assert no `Property` binding named `repo` and no `CALLS` to `find`.
- Two indexed `namespace App\Demo` files. One declares `class Helper { function run() {} }` and `function helper()`. The other, with no `use`, contains `Helper::run()`, `new Helper()`, and `helper()`. Assert one `CALLS` to `run`, one `CONSTRUCTS` to `Helper`, and one `CALLS` to `helper`.
- Two `Helper` classes in `App\Demo`. Assert no `CALLS` for `Helper::run()`. A call in `namespace App\Other` also has no edge to either class. A file with `use Other\Ns\Helper` keeps the imported target and does not gain an `App\Demo\Helper` edge.
- Existing `$this->loadModel('User')` test still emits `IMPORTS` when the loader target resolves, and `buildRelations` does not add a same-namespace or enclosing-member `CALLS` edge when `loadModel` is not declared on the class.
- A file in `App\Demo` with exactly one indexed `App\Demo\Helper` and `use Other\Ns\Helper` calls `Helper::run()`. Assert `CALLS` to the imported method and no relation whose `metadata.reason` is `php-same-namespace`.
- The same unique `App\Demo\Helper` and `helper` do not receive edges from `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, or `\helper()`.
- `ws-a` indexes `App\Demo\Helper`. `ws-b` calls `Helper::run()` in `App\Demo`. Assert no `CALLS` across the workspace prefix.
- `Helper` whose only `run` is a class constant. Assert `Helper::run()` emits no `CALLS`.
- Two `Repo` classes in one workspace. `private Repo $repo` still emits a `Property` binding named `repo` and emits no `CALLS` to `find`.

Run:

```bash
pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts
```

Failure is a missing edge for `first` / `second` / `third`, an edge for `missing` or `inherited`, a second edge for a `use` import, or a changed loader assertion.

## Open questions

None.
