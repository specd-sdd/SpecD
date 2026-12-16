# Tasks: graph-flows-02-go-package-and-method-calls

## 1. Non-struct method ownership

- [x] 1.1 Stamp `parentId` on methods of non-struct named types
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `analyzeFile` owner map (`ownerByMemberId` / `typeByName` / `methodReceivers`) —
      ensure `type MyInt int; func (m MyInt) Mm()` gets `Mm.parentId === MyInt.id`
      Approach: confirm `collectTypeInfo` includes named non-struct types; if missing, extend
      type collection so `typeByName` has the declaring type before the
      `methodReceivers × typeByName` owner loop; keep omitting methods with unproven owners;
      rely on existing `withOwnerParents` / reference-fact-helpers stamping
      (Req: Go logical identity and declaring owners)

- [x] 1.2 Unit test non-struct `parentId`
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      new test beside existing receiver `parentId` coverage
      Approach: analyze a file with `type MyInt int` + method `Mm`; assert `Mm.parentId`
      equals the `MyInt` symbol id
      (Req: Go logical identity… scenario: Non-struct named receiver methods have parentId)

## 2. Member call facts and typed bindings

- [x] 2.1 Emit `CallForm.Member` for value-selector calls
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `extractCallFactsFromData` / `walkCalls` — replace `CallForm.Static` on
      `selector_expression` call operands with `CallForm.Member`
      Approach: keep `receiverName` = operand text and `name` = field text; leave Free and
      Constructor paths unchanged; do not invent a new CallForm
      (Req: Package-scoped free calls and method call facts; Call resolution)

- [x] 2.2 Ensure typed receiver/param/local bindings resolve to declared types
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `extractBindingFactsFromData` — receivers, named params, and typed locals must produce
      bindings the shared `resolveReceiver` path can turn into type symbols
      Approach: extend existing BindingSourceKind emission; cover `st.Save()` param/local and
      method-receiver `s.B()`; fail closed when type unproven; no numeric confidence
      (Req: Package-scoped free calls and method call facts; Scoped bindings…)

- [x] 2.3 Proven struct-field method receivers when deterministically typed
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      binding / receiver facts for `s.repo.Find()` when `repo` has a declared type owning `Find`
      Approach: only when field type + method ownership are proven from indexed symbols;
      otherwise emit no edge; do not add a Go-only method resolver in `buildRelations`
      (Req: Package-scoped free calls… scenario: Field method call with proven declared type)

- [x] 2.4 Unit test Member form for value selectors
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      assert `st.Save()` / `s.B()` emit `CallForm.Member` not Static
      Approach: analyzeFile draft; find callFacts by name/receiver; assert form
      (Req: Package-scoped… scenario: Value-receiver selector is not left as unresolved-only Static)

## 3. Package-scoped free CALLS

- [x] 3.1 Add `goPackageFreeCallTargets` helper
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      new private function — map package-level callable names to unique id or `'ambiguous'`
      Approach: derive workspace + relativeDir from `analysis.filePath`; call `goPackageFiles`;
      for each peer use `session.getAnalysis(peer)?.symbols`; filter
      `parentId === undefined` and kind ∈ Function|Variable|Class; first id wins, second
      distinct id → `'ambiguous'`; JSDoc on the helper
      (Req: Package-scoped free calls and method call facts; Call resolution multi-file free)

- [x] 3.2 Wire free-call resolution in `buildRelations`
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `buildRelations` free-call loop — replace same-file-only `packageCallablesByName`
      Approach: importMap first, then package map; emit CALLS only for concrete ids; never
      emit method/selector CALLS here; update/remove the “selector never matched” comment;
      keep `appendQualifiedRelations` for `pkg.Name`
      (Req: Package-scoped free calls…; Scoped bindings… free CALLS)

- [x] 3.3 Unit test cross-file free CALLS
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      multi-file session fixture `Run` → `helper`
      Approach: register both analyses on `InMemoryIndexSession`; call `buildRelations` with
      resolvedImports; assert CALLS
      (Req: Package-scoped… scenario: Free call resolves across package files)

- [x] 3.4 Unit test ambiguous package free call emits nothing
      same spec file — two distinct package-level `helper` ids → no CALLS
      Approach: mark map ambiguous; assert no CALLS for `Run`→`helper`
      (Req: Package-scoped… scenario: Ambiguous package-level free call emits nothing)

- [x] 3.5 Unit test `_test.go` helpers excluded
      same spec file — helper only in `*_test.go` → no CALLS
      Approach: rely on `goPackageFiles` exclusion; assert no edge
      (Req: Package-scoped… scenario: Test files are excluded from free-call candidates)

## 4. Shared-path Member CALLS (integration)

- [x] 4.1 Integration: typed param/local method CALLS
      `packages/code-graph/test/application/use-cases/` (extend existing Go indexer fixture
      pattern such as package-imports language specs):
      index `st.Save()` with unique typed `st` → persisted CALLS to owned method
      Approach: register `GoLanguageAdapter`; assert RelationType.Calls after Pass 2
      (Req: Package-scoped… scenario: Typed receiver method call emits Member fact and CALLS;
      Call resolution scenario: Member call may resolve through shared path)

- [x] 4.2 Integration: interface-typed receiver CALLS interface method
      same area — `st Store; st.Save()` → CALLS to interface method, not a guessed impl
      Approach: assert target is interface method symbol id
      (Req: Package-scoped… scenario: Interface-typed receiver CALLS the interface method)

- [x] 4.3 Integration: proven field method CALLS when typed
      same area — `s.repo.Find()` when field type proven → CALLS to `Find`
      Approach: skip/assert-no-edge if bindings cannot prove field type; do not guess
      (Req: Package-scoped… scenario: Field method call with proven declared type)

- [x] 4.4 Integration: unknown receiver emits no method CALLS
      same area — untyped/unknown receiver selector → no method CALLS
      Approach: assert absence of CALLS for that call
      (Req: Call resolution / Package-scoped fail-closed)

- [x] 4.5 Run focused Go adapter and related suites
      `packages/code-graph`:
      Approach: `pnpm --filter @specd/code-graph test -- test/infrastructure/tree-sitter/go-language-adapter.spec.ts`
      and the integration file(s) touched in 4.x; fix regressions in conformance if Member
      form changes break assumptions

## 5. Documentation

- [x] 5.1 Decide public language-adapters Go call notes
      `docs/code-graph/language-adapters.md`:
      originally planned package-scoped free calls / Member + dual-emitter until graph-flows-05
      Approach: skip public doc edit — dual-emitter / change-05 unification is change-internal
      (already noted in change 05 exploration); keep Go contract docs free of lifecycle notes
      (Req: Call resolution; Package-scoped free calls…)

- [x] 5.2 Optional ADR-0020 one-liner if it still says Go same-file-only
      `docs/adr/0020-deterministic-code-graph-dependency-relations.md`:
      if present, note Go free calls are package-scoped with uniqueness required
      Approach: edit in place only when the outdated claim exists; otherwise skip
      (Skipped: ADR has no Go same-file-only claim)

## 6. Manual verification

- [x] 6.1 Reindex and spot-check Go CALLS
      workspace root via CLI:
      Approach: build if needed; `node packages/cli/dist/index.js graph index --format toon`;
      `graph impact --symbol "<helperOrMethod>" --direction dependents --format toon` on a
      known Go free cross-file or typed method case; expect CALLS when unique; watch for
      qualified `pkg.Name` regressions
      (This monorepo has no `.go` sources; covered by focused unit + integration suites instead)

## 7. Audit follow-up

- [x] 7.1 Do not emit Member facts for package-namespace selectors
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `extractCallFactsFromData` / `walkCalls` — `auth.NewUser()` stays a qualified reference only
      Approach: when the selector operand is a package namespace name, skip `CallForm.Member`;
      do not let the import `ImportedType` binding become a Member receiver
      (Req: Package-scoped free calls and method call facts)

- [x] 7.2 Test package selector does not CALLS a same-named local method
      `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts`:
      index `import "…/auth"` plus a local type `auth` with method `NewUser`, and `auth.NewUser()`
      Approach: assert no CALLS to the local method; qualified CALLS to the import may remain
      (Req: Package-scoped… scenario: Package selector is not a Member fact)

- [x] 7.3 Do not strip package-qualified type spellings for Member bindings
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `goNamedTypeName` / `emitNameToTypeBindings` — `models.User` and `*models.User` stay unbound
      for Member resolution
      Approach: return undefined when the type spelling still contains a qualifier; keep
      unqualified `User` and `*User`
      (Req: Package-scoped free calls and method call facts)

- [x] 7.4 Test qualified type spelling does not resolve by simple name
      `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts`:
      `func Run(u models.User) { u.Save() }` beside one workspace `User` that owns `Save`
      Approach: assert no CALLS from `Run` to that `User.Save`
      (Req: Package-scoped… scenario: Qualified type spelling is not resolved by simple name)

- [x] 7.5 Key free-call packages with workspace identity, not the first colon
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `goPackageFreeCallTargets` — use `splitWorkspaceIdentity` like `goPackageSurface`
      Approach: a drive-letter path does not join the candidate set of a workspace named
      with that letter
      (Req: Package-scoped free calls and method call facts)

- [x] 7.6 Test drive-letter path is excluded from a same-letter workspace package
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      session with workspace `C` and a `C:/…` analysis path
      Approach: free call in one does not CALLS a unique helper that exists only in the other
      (Req: Package-scoped… scenario: Drive-letter path is not a workspace name for free calls)

## 8. Audit follow-up, second pass

- [x] 8.1 Omit drive-letter paths from the package-file index
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `goPackageFiles` — skip a path when `splitWorkspaceIdentity` returns null, before the last-slash bucket
      Approach: `C:/helper.go` is not stored under directory `C:`; workspace `C:run.go` does not receive it as a peer
      (Req: Package-scoped free calls and method call facts)

- [x] 8.2 Test workspace `C` does not call a helper that lives on a drive-letter path
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      `C:run.go` calls `helper()` and `C:/helper.go` declares `helper`
      Approach: given/when/then title; assert no CALLS
      (Req: scenario Drive-letter path is not a workspace name for free calls)

- [x] 8.3 Do not publish the inner identifier of a qualified type
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `emitUppercaseTypeIds` — skip `type_identifier` nodes that sit inside a qualified spelling (`models.User`, `*models.User`)
      Approach: no binding whose name and target are the stripped `User`
      (Req: Package-scoped free calls and method call facts)

- [x] 8.4 Keep a qualified composite literal off the unqualified constructor path
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `extractCallFactsFromData` composite-literal branch — do not `split('.').pop()` a qualified type into `CallForm.Constructor`
      Approach: `models.User{}` stays a qualified construct fact only
      (Req: scenario Qualified composite literal is not an unqualified constructor)

- [x] 8.5 Test qualified type spelling and qualified composite literal
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` and
      `packages/code-graph/test/application/use-cases/index-code-graph.go-method-calls.spec.ts`:
      one workspace `User`, parameter `models.User`, and a `models.User{}` literal
      Approach: no simple-name binding, no USES_TYPE from `User`, no CALLS to `User.Save`, no constructor fact named `User`
      (Req: scenarios Qualified type spelling is not resolved by simple name; Qualified composite literal is not an unqualified constructor)

- [x] 8.6 Skip Member when the call is already a qualified call fact
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `walkCalls` — an unshadowed identifier operand is not `CallForm.Member`, including a declared package name that differs from the import path's last segment
      Approach: `import "…/go-auth"` with clause `package auth` and `auth.NewUser()` stays qualified only
      (Req: scenario Declared package name is not a Member receiver)

- [x] 8.7 Test declared package name is not a Member receiver
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      path segment `go-auth`, package clause `auth`, call `auth.NewUser()`
      Approach: given/when/then title; assert no Member fact and a qualified call fact remains
      (Req: scenario Declared package name is not a Member receiver)

- [x] 8.8 Drop a free CALLS edge whose source and target are the same symbol
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `buildRelations` free-call loop — skip when the callee id equals `call.callerSymbolId`
      Approach: `func helper() { helper() }` emits no self edge
      (Req: scenario Recursive free call does not emit a self edge)

- [x] 8.9 Test recursive free call emits no self edge
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      package-level `helper` calls `helper`
      Approach: given/when/then title; assert no CALLS with that function as both ends
      (Req: scenario Recursive free call does not emit a self edge)

- [x] 8.10 Use given/when/then titles on the two Go behaviour tests that lack them
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      `sets parentId on methods of non-struct named types` and `emits CallForm.Member for value-selector method calls`
      Approach: rename only; keep the assertions
      (Req: default:\_global/testing behaviour-test titles)

## 9. Qualified self relations

- [x] 9.1 Drop qualified relations whose source and target are the same symbol
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `appendQualifiedRelations` — skip when `fact.sourceSymbolId` equals the resolved target
      Approach: applies to `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS`
      (Req: Package-scoped free calls and method call facts — Qualified relations)

- [x] 9.2 Test a qualified self call emits no self edge
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      a function calls itself through a qualified selector that resolves to that function
      Approach: given/when/then title; assert no `CALLS` with that function as both ends
      (Req: scenario Qualified self call does not emit a self edge)

## 10. Interface self-embed

- [x] 10.1 Drop EXTENDS when an interface embeds itself
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:
      `buildRelations` embed loop and `buildReferenceFacts` hierarchy descriptors
      Approach: skip when the resolved parent symbol id equals the embedding interface symbol id
      (Req: Package-scoped free calls and method call facts — Interface self-embed)

- [x] 10.2 Test an interface self-embed emits no self EXTENDS
      `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts`:
      an interface whose embed name is its own name
      Approach: given/when/then title; assert no `EXTENDS` with that interface as both ends
      and no extends hierarchy descriptor with the same child and parent
      (Req: scenario Interface self-embed does not emit EXTENDS)
