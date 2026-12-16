# Specs compliance — change `graph-flows-02-go-package-and-method-calls`

- Timestamp: `20261213-073843`
- Mode: change
- Graph: reindexed before the audit
- Specs: `code-graph:go-language-adapter`, `code-graph:language-adapter`
- Dependencies: `code-graph:symbol-model`, `code-graph:workspace-integration`
- Globals checked: architecture, conventions, testing, eslint, docs

## Executive summary

Named change scenarios mostly pass. One scenario fails, and two dependency findings sit outside what the deltas require.

| Batch                              | PASS          | FAIL | Findings                                                                                 |
| ---------------------------------- | ------------- | ---- | ---------------------------------------------------------------------------------------- |
| Change specs (30 scenario rows)    | 29            | 1    | package-qualified selectors labeled `CallForm.Member`, with a reachable extra CALLS edge |
| Globals and dependencies (7 specs) | 5 specs clean | —    | 1 medium (`symbol-model`), 1 low (`workspace-integration`)                               |

The FAIL and the medium finding are different guessed-edge paths:

1. **FAIL** — every `selector_expression` call, including `auth.NewUser()`, is a Member fact. An import binding can resolve the qualifier to a same-named type in the workspace and CALLS that type's method, in addition to the qualified package CALLS.
2. **Medium** — `goNamedTypeName` strips `models.User` to `User`, then a unique workspace `User` becomes the receiver type for `u.Save()`.
3. **Low** — free-call directory keys split on the first `:`, so a drive-letter path can share a candidate set with workspace `C`.

Architecture, JSDoc, Vitest shape, and public docs: no discrepancy. `default:_global/docs` does not require a `language-adapters.md` edit for this internal resolution detail.

## Detailed findings

# Partial: change specs (`go-language-adapter`, `language-adapter`)

## Scope

- Change: `graph-flows-02-go-package-and-method-calls`
- Specs (merged preview, not canonical `specs/`): `code-graph:go-language-adapter`, `code-graph:language-adapter`
- Audited text: deltas under `specd-sdd/changes/20261102-185807-graph-flows-02-go-package-and-method-calls/deltas/` only (section replacements plus the added free-call / Member requirement)
- Cited dependencies (not fully re-audited): `code-graph:language-adapter` Call resolution and Qualified reference resolution; `code-graph:symbol-model` Owner-aware member and static call resolution and Qualified reference facts
- Implementation: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
- Shared path: `packages/code-graph/src/domain/services/scoped-binding-environment.ts` (`resolveDependencyFacts`, `resolveCallTarget`, `resolveBindingTarget`)
- Indexer wiring: `packages/code-graph/src/application/use-cases/index-code-graph.ts`
- Tests: `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`, `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts`
- Tests were read, not re-executed in this pass.

## Judgment on package-qualified selectors (re-judged)

**FAIL. Implementation bug. Not spec drift, and not an acceptable dual representation of the same CALLS edge.**

The merged Go requirement says package-qualified `ns.Name()` selectors “remain qualified reference facts; they MUST NOT be mislabeled as Member facts” (`go-language-adapter` Requirement: Package-scoped free calls and method call facts). The code labels every plain `selector_expression` call as `CallForm.Member`, including `models.NewUser()`.

### What still produces the package-function CALLS

Qualified reference facts are still emitted for an unshadowed `ident.Name` call (`GoLanguageAdapter.extractQualifiedReferences`, lines 2033–2056) and resolved in `GoLanguageAdapter.resolveImports` (lines 1743–1756) into `qualifiedTargets`. `GoLanguageAdapter.appendQualifiedRelations` (lines 1907–1922) turns `QualifiedReferenceKind.Call` into `RelationType.Calls`. `GoLanguageAdapter.buildRelations` (lines 1860–1886) emits CALLS only for `CallForm.Free`. It does not emit method edges.

`resolveCallTarget` (lines 851–861) resolves `CallForm.Member` only to symbols whose `parentId` equals the resolved receiver symbol id. Package-level functions are created without `parentId` (`addSymbol`, lines 1340–1357) and are not entered in `ownerByMemberId` (lines 1490–1496). A correct qualified CALLS edge to `NewUser` the function is therefore not re-emitted by the Member path. In the common case (no workspace symbol whose simple name is the import’s last segment), Member resolution returns undefined and the only CALLS edge is the qualified one.

`models.Map[int](x)` is an `index_expression`. `extractCallFactsFromData` does not unwrap it (lines 2755–2789), so that call gets a qualified fact via `callSelector` (lines 2121–2128) and no Member fact.

### Why Member resolution can still emit a wrong CALLS

The Member label is not inert.

1. `extractCallFactsFromData` (lines 2756–2779) sets `CallForm.Member`, `receiverName` = operand identifier, `name` = field, `scopeId` = the file path, for every `selector_expression` call. There is no namespace check.
2. `extractBindingFactsFromData` (lines 2511–2513) emits `BindingSourceKind.ImportedType` for every non-blank import: `name` = `localName`, `targetName` = `originalName` (last import-path segment), `targetSymbolId` undefined, location index 0.
3. `GoLanguageAdapter.resolveImports` (lines 1719–1737) fills `importMap` only when `qualifiedNames` already has the specifier. A Go package-directory import does not. `buildScopedBindingEnvironment` (lines 173–181) drops an unresolved `ImportedType` fact only when that import map already binds the same name. The adapter’s namespace binding therefore stays in the file scope.
4. `resolveReceiverFacts` (lines 737–751) looks up `call.receiverName`. `resolveBindingTarget` (lines 648–676) then `findByName(fact.targetName)` inside the importing workspace (lines 685–696). One hit becomes the receiver type. Zero or many hits fail closed.
5. `resolveCallTarget` keeps members with `symbol.name === call.name && symbol.parentId === receiver.id`. `resolveDependencyFacts` (lines 463–468) persists that as CALLS.
6. The indexer runs both producers and concatenates them (`index-code-graph.ts` lines 1849–1878). There is no cross-path dedup. The Member target is a method owned by whatever symbol `findByName` returned. It is not the package-level function, so this is an extra edge, not a duplicate of the qualified edge.

Reachable shape: the importing workspace contains exactly one symbol whose name equals the import’s last segment, and that symbol owns a method of the called name. Example: `type auth struct{}` / `func (a auth) NewUser()` in the same workspace, and another file `import "github.com/acme/auth"` / `auth.NewUser()`. Qualified resolution CALLS the imported function when the package resolves. Member resolution CALLS `(a auth) NewUser()`. An alias is worse: `import m "…/auth"` stores `name: "m"` and `targetName: "auth"`, so `m.NewUser()` still `findByName("auth")`.

`code-graph:symbol-model` Requirement: Owner-aware member and static call resolution (spec lines 242–248) requires this owner filter once a Member fact’s receiver resolves to one symbol. It does not forbid the Go adapter from emitting the fact. `code-graph:language-adapter` Requirement: Call resolution allows CALLS from either `buildRelations` or the shared path, and forbids a second speculative method edge from `buildRelations` for the same call. Go’s `buildRelations` complies (Free only). The Go sentence is stricter than both dependencies and does not contradict them. The bug is the Go adapter opening the Member channel for namespace selectors, which the symbol-model resolver will honor.

Change `design.md` (Member-form section and the `pkg.Name()` row) says these calls may also be Member facts and that shared resolution must fail closed for a namespace alias with no owned method. That is the code’s intended dual-fact shape, and it is looser than the merged spec. The fail-closed claim is not what `resolveBindingTarget` does: an `ImportedType` fact with `targetName` set is a workspace name lookup, not a namespace rejection. Design intent does not make the spec sentence optional, and it does not match the collision path.

No test asserts the call-fact form of `auth.NewUser()` / `models.NewUser()`, and no indexer fixture places a package selector next to a same-named owned method. Unit qualified-call tests call `buildRelations` only, so they never run `resolveDependencyFacts`.

## Scenario results

| Scenario                                                                                                       | Status | Evidence                                                                                                                                                                                                                                                                                                                         | Test                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Receiver types own methods                                                                                     | PASS   | `collectMethodReceivers` reads the receiver parameter node (lines 2331–2377); `ownerByMemberId` stamps `parentId` (lines 1490–1507)                                                                                                                                                                                              | `sets a method parentId from the receiver and omits it on a top-level function`; `receiver methods on distinct types remain distinct and owned by respective types`; `retains pointer receiver evidence and does not infer incomplete method sets` |
| Method receiver parsed from AST receiver parameter node                                                        | PASS   | `collectMethodReceivers` walks `parameter_declaration` / `field('type')` (lines 2342–2355), not a whole-function regex                                                                                                                                                                                                           | `extracts multiline method receivers via AST`                                                                                                                                                                                                      |
| Struct fields own struct as logical owner and parentId                                                         | PASS   | Fields are `SymbolKind.Property` (`extractTypeDeclaration` lines 2903–2936); `withEnclosingTypeParents` assigns the enclosing class (`reference-fact-helpers.ts` lines 880–886)                                                                                                                                                  | `extracts struct fields as SymbolKind.Property with struct parentId`                                                                                                                                                                               |
| Non-struct named receiver methods have parentId                                                                | PASS   | `collectTypeInfo` records `type MyInt int` as an owner (lines 2282–2302). `ownerByMemberId` maps `Mm` to that symbol id before `withOwnerParents` (lines 1492–1507). Package-level methods are outside the type range, so `withEnclosingTypeParents` does not clear that parent (`reference-fact-helpers.ts` lines 799–801, 910) | `sets parentId on methods of non-struct named types`                                                                                                                                                                                               |
| Proven package selector differs from interface dispatch                                                        | PASS   | Qualified `CALLS` via `appendQualifiedRelations`. Interface `st.Save()` is Member and owner-filtered to the interface method; concrete `Disk.Save` is a different `parentId` (`resolveCallTarget` lines 856–859)                                                                                                                 | `given a qualified call, construct, and type…`; `Given an interface-typed receiver…`                                                                                                                                                               |
| Go resolves imports and buildRelations emits free CALLS                                                        | PASS   | `resolveImports` returns `fileImports` for package entries (lines 1727–1736). Free `CALLS` in `buildRelations` (lines 1868–1885)                                                                                                                                                                                                 | `given a bare call to a package function, when buildRelations runs, then it emits CALLS and leaves IMPORTS to the indexer`                                                                                                                         |
| Qualified call produces CALLS                                                                                  | PASS   | Qualified fact + `appendQualifiedRelations`. This scenario does not say the edge is the only CALLS edge. See the FAIL above for the extra Member channel, which this unit test does not execute                                                                                                                                  | `given a qualified call, construct, and type, when relations are built, then each reaches the exported symbol`                                                                                                                                     |
| Qualified composite literal keeps its qualifier                                                                | PASS   | `extractQualifiedReferences` construct branch keeps `qualifier` and `name` (lines 2059–2080)                                                                                                                                                                                                                                     | same qualified call/construct/type test                                                                                                                                                                                                            |
| Qualified types produce USES_TYPE                                                                              | PASS   | Type facts resolve to `RelationType.UsesType` unless the key is in `returnTypeQualifiedKeys` (lines 1912–1918)                                                                                                                                                                                                                   | same test; field case in `given a field type in another workspace…`                                                                                                                                                                                |
| Value receiver selector is not a package selector                                                              | PASS   | Shadowed or non-namespace qualifiers do not resolve in `goNamespaceBindings` / `resolveImports` (lines 1744–1745), so no qualified relation. Value selectors are Member (lines 2756–2779)                                                                                                                                        | `given an unexported name, a shadowed qualifier, a value selector…`; `emits CallForm.Member for value-selector method calls`                                                                                                                       |
| Unresolved qualified call is dropped silently                                                                  | PASS   | Unresolved `resolvePackageExport` is skipped (lines 1755–1756); no relation, no throw                                                                                                                                                                                                                                            | `given an uppercase name the package does not export, when it is called, then the call is dropped`                                                                                                                                                 |
| Selectors resolve across workspaces                                                                            | PASS   | `resolvePackageExport` target id is stored and linked; test uses a second workspace                                                                                                                                                                                                                                              | `given a field type in another workspace, when relations are built, then USES_TYPE crosses the workspace`                                                                                                                                          |
| Package-level initializer is the source symbol                                                                 | PASS   | `qualifiedFact` uses the widened containment index (`GO_TYPE_CONTAINER_KINDS` includes `Variable`, lines 1084–1091, 2163–2169)                                                                                                                                                                                                   | `given a package-level initializer, when relations are built, then the variable is the source`                                                                                                                                                     |
| Shadowing applies to every fact kind                                                                           | PASS   | `isGoShadowedByEnclosingScope` gates call, construct, and type facts (lines 2044, 2069, 2089)                                                                                                                                                                                                                                    | `given a shadowed construct and type…`; `given a local var that shadows the import…`                                                                                                                                                               |
| Instantiated generic call produces a fact                                                                      | PASS   | `callSelector` unwraps one `index_expression` (lines 2121–2128)                                                                                                                                                                                                                                                                  | `given an instantiated generic call, when facts are extracted, then a call fact names the selector`                                                                                                                                                |
| Type positions beyond parameters resolve                                                                       | PASS   | Result keys become `RETURNS`; other type positions become `USES_TYPE` (lines 1912–1918, 2100–2102)                                                                                                                                                                                                                               | `given result, const, type-declaration, and type-argument positions…`                                                                                                                                                                              |
| Free call resolves across package files                                                                        | PASS   | `goPackageFreeCallTargets` (lines 997–1037) adds current symbols and peer analyses from `goPackageFiles`; one id emits CALLS                                                                                                                                                                                                     | `given a free call to a peer package file, when buildRelations runs, then it emits CALLS`                                                                                                                                                          |
| Ambiguous package-level free call emits nothing                                                                | PASS   | Distinct ids store `GO_FREE_CALL_AMBIGUOUS` (lines 1012–1016); `buildRelations` skips that sentinel (lines 1872–1874)                                                                                                                                                                                                            | `given an ambiguous package-level free call, when buildRelations runs, then it emits no CALLS`                                                                                                                                                     |
| Test files are excluded from free-call candidates                                                              | PASS   | `goPackageFiles` skips `_test.go` (line 969). Current-file symbols are still added, so a test file can call its own helpers; `a.go` cannot see `helper_test.go`                                                                                                                                                                  | `given a helper only in a _test.go file, when buildRelations runs, then it emits no CALLS`                                                                                                                                                         |
| Typed receiver method call emits Member fact and CALLS                                                         | PASS   | Member fact (lines 2756–2779). Name→type bindings for parameters (lines 2550–2568, 2627–2628). Shared path emits CALLS when `parentId` matches. Explicit `var st Store` uses the same `emitNameToTypeBindings` helper and is not separately tested                                                                               | `emits CallForm.Member for value-selector method calls`; `Given a typed param method call, When indexed, Then CALLS reaches the owned method`                                                                                                      |
| Interface-typed receiver CALLS the interface method                                                            | PASS   | Interface methods get `parentId` from `ownerByMemberId` (lines 1497–1501). Resolver does not walk implementors                                                                                                                                                                                                                   | `Given an interface-typed receiver, When indexed, Then CALLS reaches the interface method`                                                                                                                                                         |
| Field method call with proven declared type                                                                    | PASS   | `s.repo.Find()` sets `receiverName` to the field identifier (lines 2765–2767). `field_declaration` emits a Property name→type binding (lines 2631–2642)                                                                                                                                                                          | `Given a proven field method receiver, When indexed, Then CALLS reaches the field type method`                                                                                                                                                     |
| Value-receiver selector is not left as unresolved-only Static                                                  | PASS   | Selector calls use `CallForm.Member` only. `buildRelations` does not invent a method edge for them                                                                                                                                                                                                                               | `emits CallForm.Member for value-selector method calls`; `given a selector call on an unknown value…` (adapter `extractRelations` emits no CALLS)                                                                                                  |
| Unknown receiver fail-closed (requirement prose; covered by the unknown-dispatch and value-selector scenarios) | PASS   | No named-type binding for `interface{}` (`goNamedTypeName` rejects it, lines 1046–1053). Member lookup fails. Not rewritten as a free call, so it cannot attach to package-level `Save`                                                                                                                                          | `Given an unknown receiver selector, When indexed, Then no method CALLS is emitted`                                                                                                                                                                |
| Package-qualified selectors MUST NOT be Member facts                                                           | FAIL   | See judgment. `extractCallFactsFromData` lines 2756–2779. Wrong CALLS path: import `ImportedType` lines 2511–2513, `resolveBindingTarget` lines 660–676, `resolveCallTarget` lines 851–861                                                                                                                                       | Missing                                                                                                                                                                                                                                            |
| Call is resolved via stored imports and facts (language-adapter, retained)                                     | PASS   | Wording still allows `buildRelations` to emit CALLS from resolved imports. Go free loop prefers `importMap` then the package map (lines 1870–1874). The scenario’s `validateUser` / `./auth.ts` example is not a Go fixture                                                                                                      | No test named for `validateUser` in the Go files. Not re-run against TypeScript in this pass                                                                                                                                                       |
| Unresolvable call is silently dropped (language-adapter, retained)                                             | PASS   | No candidate → `continue` (Go lines 1874–1875). No error                                                                                                                                                                                                                                                                         | TypeScript `skips unresolvable calls` (`console.log`); Go ambiguous / test-file / unknown-receiver tests                                                                                                                                           |
| Top-level call is silently dropped (language-adapter, retained)                                                | PASS   | `callerSymbolId` comes from callable containment (lines 2733–2737). `buildRelations` and `resolveDependencyFacts` both skip a missing caller (`scoped-binding-environment.ts` lines 403–406)                                                                                                                                     | No dedicated top-level `init()` test in the two Go files                                                                                                                                                                                           |
| Member call may resolve through the shared dependency-fact path                                                | PASS   | Indexer calls `resolveDependencyFacts` then `adapter.buildRelations` (lines 1849–1863). Go does not add a second method edge in `buildRelations`                                                                                                                                                                                 | `Given a typed param method call…`                                                                                                                                                                                                                 |
| Multi-file package free call resolves only when unique                                                         | PASS   | Same helper as the Go free-call scenarios. Zero or many candidates emit nothing                                                                                                                                                                                                                                                  | `given a free call to a peer package file…`; `given an ambiguous package-level free call…`                                                                                                                                                         |

Dot-import free calls: the requirement says they MAY join the candidate set only when a unique indexed target is proven, and otherwise MUST NOT widen it. `goPackageFreeCallTargets` never reads dot-import targets, and `resolveImports` does not put dot imports in `importMap` under the called name (`localName` is `"."`). That satisfies MUST NOT widen. The optional MAY is not implemented. No scenario requires the positive case.

Shadowed free calls: `extractCallFactsFromData` drops a free call when `isGoShadowedByEnclosingScope` is true (lines 2783–2787). Test: `emits no CALLS when a parameter or local binds the called name`.

## Dependency conformance

- `language-adapter` Call resolution: dual emitters are explicitly allowed, and “only one path writes CALLS” is out of scope. Go keeps method CALLS on the shared path and free CALLS in `buildRelations`. No contradiction with the new Go requirements except the Go-only “do not label package selectors as Member” sentence, which is narrower than the language-adapter rule and does not conflict with it.
- `language-adapter` Qualified reference resolution: package `ident.Name` calls still resolve only through namespace bindings + `resolvePackageExport`, and unresolved facts are dropped. Value selectors do not become qualified relations. Consistent.
- `symbol-model` qualified reference facts: syntax evidence only; relations come from language-adapter resolution. Go follows that for the qualified channel.
- `symbol-model` owner-aware Member resolution: once a package selector is a Member fact, a unique `findByName` receiver with an owned method MUST be allowed to emit CALLS. That is why the mislabel is not a harmless second copy of the qualified edge.

## Missing tests

- No test that a package selector (`models.NewUser()`, `auth.NewUser()`) is absent from `CallForm.Member` call facts, or that a same-workspace type named like the import’s last segment does not receive CALLS from that selector. Qualified-call unit tests never run `resolveDependencyFacts`.
- No separate test for an explicitly typed local (`var st Store; st.Save()`). The parameter form is tested; both use `emitNameToTypeBindings`.
- No test for the optional dot-import free-call MAY.
- Language-adapter retained examples `validateUser` and top-level `init()` have no matching test name in the Go files audited here. `console.log` is covered in `typescript-language-adapter.spec.ts` (`skips unresolvable calls`).

## Summary counts

- Scenario and requirement rows in the table: 30
- PASS: 29
- FAIL: 1 (package-qualified selectors labeled `CallForm.Member`, with a reachable wrong CALLS edge)
- AMBIGUOUS: 0

---

# Partial: globals and dependencies

Change: `graph-flows-02-go-package-and-method-calls`

Question: do this change's implementation and its spec deltas contradict the listed dependency and global specs?

Scope is this change only. Unchanged contracts were used as context, not re-audited.

## Specs loaded

| Spec                               | Role       |
| ---------------------------------- | ---------- |
| `code-graph:symbol-model`          | dependency |
| `code-graph:workspace-integration` | dependency |
| `default:_global/architecture`     | global     |
| `default:_global/conventions`      | global     |
| `default:_global/testing`          | global     |
| `default:_global/eslint`           | global     |
| `default:_global/docs`             | global     |

Implementation read through the graph, then the new helpers and their call sites:

- `goPackageFreeCallTargets` — `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:997`, called from `GoLanguageAdapter.buildRelations` (`:1862`)
- `goNamedTypeName` — same file `:1046`, called from `emitNameToTypeBindings` (`:2555`)
- `GO_FREE_CALL_AMBIGUOUS` — same file `:986`, consumed in the free-call map and in `buildRelations` (`:1874`)

Deltas read: `deltas/code-graph/go-language-adapter/spec.md.delta.yaml`, `deltas/code-graph/language-adapter/spec.md.delta.yaml`.

## Checklist the audit was asked to settle

| Check                                                                            | Result                    |
| -------------------------------------------------------------------------------- | ------------------------- |
| Hexagonal layer: adapter stays in infrastructure                                 | Pass                      |
| JSDoc on `goPackageFreeCallTargets`, `goNamedTypeName`, `GO_FREE_CALL_AMBIGUOUS` | Pass                      |
| Tests are Vitest `.spec.ts`, Given/When/Then-shaped, no snapshots                | Pass                      |
| `docs/code-graph/language-adapters.md` left unchanged                            | Not a docs-spec violation |

## What agrees

### `default:_global/architecture`

`GoLanguageAdapter` remains in `packages/code-graph/src/infrastructure/tree-sitter/`. The new helpers are module-private functions in that file. Imports stay on `node:path`, `@ast-grep/napi`, and `domain/` value objects and services (`split-workspace-identity`, `parse-member-reference`). The file does not import `application/` or `composition/`. Call-resolution policy stays in the language adapter, which is the infrastructure edge of the `LanguageAdapter` port. The deltas describe adapter behavior, not a new domain or composition type.

`withOwnerParents` still sets method `parentId` to the declaring type's symbol id (`reference-fact-helpers.ts:795`), including named non-struct receivers via `collectTypeInfo` (`go-language-adapter.ts:2282`). That is owner identity, not a file path.

### `default:_global/conventions` and `default:_global/eslint`

`goPackageFreeCallTargets` and `goNamedTypeName` are `FunctionDeclaration`s with a description, `@param` for every parameter, and `@returns`. Neither throws, so `@throws` is not required (`eslint` spec: a `@throws` tag for each error type that can be thrown). Both have explicit return types. `GO_FREE_CALL_AMBIGUOUS` is a string constant, not a function, method, class, type alias, or interface. The JSDoc rule does not apply to it. It still has a one-line description. No `any`, no default export, source file remains `kebab-case.ts`.

The nested `addCallable` arrow inside `goPackageFreeCallTargets` has no JSDoc. `eslint.config.js` `jsdoc/require-jsdoc` contexts are `FunctionDeclaration`, `ClassDeclaration`, `MethodDefinition`, `TSTypeAliasDeclaration`, and `TSInterfaceDeclaration`, which matches the symbol kinds named in the eslint and docs specs. Arrow expressions are outside that set.

### `default:_global/testing`

New and touched tests:

- `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` mirrors `src/infrastructure/tree-sitter/go-language-adapter.ts`.
- `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts` sits under `test/application/use-cases/` next to `IndexCodeGraph`.

Both import `vitest`. New scenario titles are `given …, when …, then …` (adapter) or `Given …, When …, Then …` (indexer). No `toMatchSnapshot` or `toMatchInlineSnapshot`. The indexer test builds paths with `node:path` `join`, uses `os.tmpdir()` plus a unique prefix, and removes the temp directory in `afterEach`.

### `code-graph:symbol-model` (the parts this change keeps)

- Free `CALLS` are emitted only for `CallForm.Free`, and only when the package map holds one symbol id. `GO_FREE_CALL_AMBIGUOUS` and a missing name produce no edge (`buildRelations` `:1868`).
- Candidates are package-level (`parentId === undefined`) functions, variables, or classes. Methods are not free-call targets.
- `_test.go` files are excluded in `goPackageFiles`.
- Method `CALLS` are not invented in `buildRelations`. The comment at `:1860` leaves them to `resolveDependencyFacts`, which keeps a member only when the receiver resolves and exactly one symbol has that name and `parentId === receiver.id` (`scoped-binding-environment.ts:851`). Zero or many candidates yield no edge.
- The deltas say the same thing: unique package-level callee, or no edge; member edges only from the shared owner-aware path; no guessed target.

That matches symbol-model: owner-aware member `CALLS` use name plus physical `parentId`, and zero or ambiguous results are not guessed.

### `code-graph:workspace-integration` (ordinary identities)

For a normal graph identity `ws:pkg/file.go`, `goPackageFreeCallTargets` and `goPackageFiles` both key the directory as `ws:pkg`. Root files key as `ws:`. Paths go through `toPortableGraphPath` (forward slashes). Package grouping uses the directory, not a package name stuffed into logical identity. symbol-model's "logical identity carries no package name" is intact.

### `default:_global/docs`

No public-doc update is required for this change.

`default:_global/docs` requires a same-change doc edit only when:

- a `specd` command's output, caching, or documented response contract changes (`docs/cli/`);
- `@specd/core` public composition factories change;
- a public template token is removed or renamed, cascade semantics change, or a listing/summary use case's inputs, outputs, or dependency-resolution contract changes;
- the decision is a new ADR (multi-package, future-constraining, or a non-obvious choice between real alternatives).

Package-scoped Go free `CALLS` and member `CALLS` are internal adapter resolution. They do not change a CLI contract, a core composition factory, a template token, or a listing/summary use case. The spec says implementation detail that follows from prior decisions does not need its own ADR. `docs/code-graph/language-adapters.md` "Go selectors" still describes qualified `pkg.Name` facts and says an unresolved selector is dropped. It does not claim that unqualified free calls stay in one file, or that value-selector calls never become `CALLS`. Leaving that page unchanged does not leave a documented contract false, and the docs spec does not require it to mention this detail.

## Findings

### F1 — Qualified Go types are reduced to a simple name, then resolved workspace-wide

- **Type:** implementation contradicts `code-graph:symbol-model` (conservative resolution; no guess). The deltas do not require the strip. They say to bind a receiver, parameter, or field to its declared type when that type is present.
- **Severity:** medium
- **Where:** `goNamedTypeName` (`go-language-adapter.ts:1046-1053`) → `emitNameToTypeBindings` (`:2550-2558`) → `resolveBindingTarget` / `findTargetCandidates` (`scoped-binding-environment.ts:660-696`) → member `CALLS` in `resolveCallTarget` (`:851-861`).

`goNamedTypeName` strips one leading `*` and then keeps only the text after the last `.`:

```1046:1053:packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts
function goNamedTypeName(typeNode: SgNode): string | undefined {
  let raw = typeNode.text().trim()
  if (raw.startsWith('*')) raw = raw.slice(1).trim()
  if (nodeKind(typeNode) === 'pointer_type') {
    raw = typeNode.text().replace(/^\*/, '').trim()
  }
  const base = raw.includes('.') ? (raw.split('.').pop() ?? raw) : raw
  return /^[A-Z][A-Za-z0-9_]*$/.test(base) ? base : undefined
}
```

`emitNameToTypeBindings` stores that base name as `targetName` on the parameter, receiver, field, or var binding. `findTargetCandidates` then calls `symbolLookup.findByName(fact.targetName, workspacePrefix)` whenever `targetFilePath` is unset. One symbol with that simple name in the workspace becomes the receiver type. `resolveCallTarget` then emits `CALLS` to the unique method whose `parentId` is that symbol.

So `func Run(u models.User) { u.Save() }` binds `u` to `User`. If the workspace has exactly one declaration named `User`, `Run` gets a `CALLS` edge to that `User.Save`, including when `models.User` is a different type or an external type. Two or zero `User` symbols produce no edge. The unique case is a guess. symbol-model says owner-aware member resolution does not guess, score, or pick, and that unresolved evidence stays non-persisted.

Unqualified `User` and `*User` are unaffected. Builtins and `interface{}` fail the uppercase check and stay unbound. Package-qualified call selectors (`models.NewUser()`) are a separate path: they are also labeled `CallForm.Member`, but the shared resolver fail-closes unless the qualifier name itself resolves to a type. That mislabel is a change-spec tension already noted elsewhere. It does not by itself create this false edge. The false edge comes from the type-binding strip.

The new indexer tests cover unqualified param, interface, field, and unknown receivers. They do not cover a qualified type that shares a simple name with one workspace type.

**Either side could move.** The implementation can refuse a type spelling that still contains `.` (leave the binding unset, and keep the qualified reference fact). Or symbol-model could explicitly allow simple-name binding after a qualifier is dropped. As written today, the model forbids the guess and the code performs it.

### F2 — Free-call package grouping parses a drive letter as a workspace name

- **Type:** implementation contradicts `code-graph:workspace-integration` (drive-letter paths must not be parsed as a workspace name). Same-file package surfaces already avoid this. The new free-call parser does not.
- **Severity:** low
- **Where:** `goPackageFreeCallTargets` (`go-language-adapter.ts:1024-1031`) feeding `goPackageFiles` (`:981`).

`goPackageSurface` uses `splitWorkspaceIdentity`, which returns null for `^[A-Za-z]:/` so `C:/repo/src/a.go` stays a drive path (`go-language-adapter.ts:1105`, tests at `go-language-adapter.spec.ts:230` and `:240`). The new free-call helper does not:

```1024:1031:packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts
  const portable = toPortableGraphPath(analysisFilePath)
  const colon = portable.indexOf(':')
  if (colon === -1) return map
  const workspace = portable.slice(0, colon)
  const after = portable.slice(colon + 1)
  const slash = after.lastIndexOf('/')
  const relativeDir = slash === -1 ? '' : after.slice(0, slash)
  for (const peer of goPackageFiles(session, workspace, relativeDir)) {
```

workspace-integration says a drive-letter path must not be parsed by taking the character before the first `:`, and a workspace filter `C` must not match a drive-letter path. `C:/a.go` is split into workspace `C` and an empty relative directory. `goPackageFiles` keys that directory as `C:`. A real workspace named `C` with a root file `C:main.go` uses the same key (`separator === -1` branch at `:971-973`). Those files become one free-call candidate set, so a unique name can emit a `CALLS` edge across the drive path and workspace `C`.

Ordinary identities `workspace:relative` are keyed correctly and are what the indexer persists. The collision shows up when a raw drive path is analyzed in the same session as workspace `C`, which is the case the drive-letter rule and the existing surface tests exist for. Deeper drive paths (`C:/repo/a.go` → key `C:/repo`) do not share a bucket with `C:repo/...`.

**Fix on the implementation side:** derive the directory with `splitWorkspaceIdentity` / `goPackageSurface`, and do not treat a drive-letter path as workspace `C`. The deltas do not ask for drive-letter parsing.

## Not findings

- Dual emission (free `CALLS` in `buildRelations`, member `CALLS` in `resolveDependencyFacts`) matches the language-adapter delta and symbol-model's rule that both fact paths may persist `CALLS` when the target is proven. Ambiguous and missing free names emit nothing.
- Labeling every selector call as `CallForm.Member`, including `pkg.Name()`, is a change-spec wording tension. Against symbol-model it fail-closes unless the qualifier resolves to a typed owner, so it is not a second guessed-edge finding here.
- Cross-file methods whose receiver type is declared in another file do not get `parentId` (`collectTypeInfo` only sees the current file). The shared path then emits no member edge. That is fail-closed, which symbol-model requires when the owner is not proven.
- `docs/code-graph/language-adapters.md` staying unchanged is consistent with `default:_global/docs`. No doc task follows from that spec.

## Counts

|                                                         |                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Specs audited                                           | 7                                                                            |
| Findings                                                | 2                                                                            |
| Medium                                                  | 1 (F1, `code-graph:symbol-model`)                                            |
| Low                                                     | 1 (F2, `code-graph:workspace-integration`)                                   |
| Pass (architecture, conventions, eslint, testing, docs) | 5 specs, no discrepancy                                                      |
| Deltas contradicting these specs                        | 0. Both findings are implementation behavior beyond what the deltas require. |
