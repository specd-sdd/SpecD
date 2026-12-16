# Change specs audit

Change: `graph-flows-02-go-package-and-method-calls`. Read-only. Scope is the merged deltas for `code-graph:go-language-adapter` and `code-graph:language-adapter`. Focused tests were not re-run (126/126 already passed this session in the two Go test files).

Merged text was read with `changes spec-preview` for both `specs` and `verify`. Only added or modified requirement text was judged. A discrepancy is a reachable violation of that merged delta. Low coverage notes are not fails. TypeScript and Python recursive free `CALLS` are outside the language-adapter sentence and are not findings.

## code-graph:go-language-adapter

### Requirements checked

Delta sections only:

1. **Go logical identity and declaring owners** (modified) — `parentId` on every proven receiver method, including a named non-struct receiver.
2. **Scoped bindings, selectors, construction, and types** (modified) — free `CALLS` in `buildRelations`; method `CALLS` left to the shared path; qualified `call` / `construct` / `type` facts.
3. **Package-scoped free calls and method call facts** (added) — package-directory free calls, drive-letter omission both ways, Member vs qualified selector, qualified types not stripped, no self `CALLS` / `CONSTRUCTS` / `USES_TYPE` / `RETURNS`, and no self `EXTENDS` or equal extends hierarchy descriptor.

### Implementation status

The Go adapter implements the delta. Evidence is in `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`.

| Mechanism                     | Lines           | Behavior                                                                                                                                                                                         |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `goPackageFiles`              | 959–983         | Skips any path where `splitWorkspaceIdentity` returns null (970) before bucketing. `_test.go` is skipped (969).                                                                                  |
| `goPackageFreeCallTargets`    | 998–1037        | Null identity returns only the current file (1026–1027). Peers come from `goPackageFiles`. Ambiguous distinct ids become `'ambiguous'`.                                                          |
| Free-call loop                | 1868–1885       | `CallForm.Free` only. Skips `calleeId === call.callerSymbolId` (1875). No method edge.                                                                                                           |
| `appendQualifiedRelations`    | 1900–1925       | Skips `fact.sourceSymbolId === target` (1912) before choosing `CALLS`, `CONSTRUCTS`, `RETURNS`, or `USES_TYPE`.                                                                                  |
| `buildReferenceFacts`         | 1627–1637       | Pushes an extends descriptor only when `parent.symbolId !== child.symbolId` (1630).                                                                                                              |
| `buildRelations` EXTENDS      | 1804–1821       | Skips `target.symbolId === info.symbolId` (1809) before `RelationType.Extends`. A different interface still emits.                                                                               |
| `extractCallFactsFromData`    | 2753–2808       | Unshadowed identifier selector is not `CallForm.Member` (2776–2791). Shadowed or non-identifier receivers are `Member`. Qualified composite literals are not `CallForm.Constructor` (2805–2808). |
| `goNamedTypeName` / type walk | 1046–1052, 2522 | A spelling containing `.` is not a binding target. Walk stops at `qualified_type`, so the last segment is not published.                                                                         |

`splitWorkspaceIdentity` returns null for drive-letter paths, so `C:/helper.go` never enters the package index and `C:run.go` never receives it as a peer. The reverse lookup returns early on a null identity, so a drive-letter file does not receive workspace `C` peers.

A different local interface embed still follows the existing path: `creates EXTENDS for embedded local interfaces` (`go-language-adapter.spec.ts:408`) and the EXTENDS loop only `continue`s on equal symbol ids.

### Discrepancies

None. The qualified self-relation guard covers `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` in one branch. Both hierarchy-descriptor and `EXTENDS` writers skip an interface embed that resolves to the same symbol id.

### Test coverage gaps

These are not behavior fails.

- Qualified self relations other than `CALLS` are not asserted. The scenario and test cover `CALLS` only: `given a function that calls itself through a qualified selector...` (`go-language-adapter.spec.ts:1062`). The skip at line 1912 is before the kind switch, so `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` take the same branch.
- Scenario “Qualified type spelling is not resolved by simple name” also requires no `USES_TYPE` from the simple name. `given a qualified parameter and composite literal...` (`go-language-adapter.spec.ts:983`) asserts no binding named `User`. The indexer test (`index-code-graph.go-method-calls.spec.ts:262`) asserts no `CALLS` to `User.Save` and does not query `USES_TYPE`. The binding omission is what blocks that edge.
- Interface self-embed is asserted for hierarchy facts and `EXTENDS` (`go-language-adapter.spec.ts:428`). A file that embeds both itself and a different interface is not one test. The different-interface test at line 408 and the equal-id `continue` at lines 1630 and 1809 are the same loops.

### Scenario results

**Go logical identity and declaring owners**

| Scenario                                                | Result | Evidence                                                                                                                                                    |
| ------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Receiver types own methods                              | pass   | `owner-qualifies receiver methods and emits interface evidence` (`go-language-adapter.spec.ts:249`); `sets a method parentId from the receiver...` (`:658`) |
| Method receiver parsed from AST receiver parameter node | pass   | `extracts multiline method receivers via AST` (`:742`)                                                                                                      |
| Struct fields own struct as logical owner and parentId  | pass   | `extracts struct fields as SymbolKind.Property with struct parentId` (`:711`)                                                                               |
| Non-struct named receiver methods have parentId         | pass   | `given a named non-struct type, when its method is extracted, then parentId is the type` (`:680`)                                                           |

**Scoped bindings, selectors, construction, and types**

| Scenario                                                | Result | Evidence                                                                                                                                 |
| ------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Proven package selector differs from interface dispatch | pass   | `given a selector call on an unknown value...` (`:1107`); unknown receiver indexer test (`index-code-graph.go-method-calls.spec.ts:195`) |
| Go resolves imports and buildRelations emits free CALLS | pass   | `given a bare call to a package function...` (`:770`); peer-file test (`:839`)                                                           |
| Qualified call produces CALLS                           | pass   | `given a qualified call, construct, and type...` (`go-language-adapter.spec.ts:2376`)                                                    |
| Qualified composite literal keeps its qualifier         | pass   | same test (`:2376`)                                                                                                                      |
| Qualified types produce USES_TYPE                       | pass   | same test plus `given result, const, type-declaration, and type-argument positions...` (`:2508`)                                         |
| Value receiver selector is not a package selector       | pass   | `given a value-selector method call...` (`:821`); `given an unexported name, a shadowed qualifier, a value selector...` (`:2420`)        |
| Unresolved qualified call is dropped silently           | pass   | `given an unexported name, a shadowed qualifier, a value selector, and an unknown package...` (`:2420`)                                  |
| Selectors resolve across workspaces                     | pass   | `given a field type in another workspace...` (`:2437`)                                                                                   |
| Package-level initializer is the source symbol          | pass   | `given a package-level initializer, when relations are built, then the variable is the source` (`:2562`)                                 |
| Shadowing applies to every fact kind                    | pass   | `given a shadowed construct and type...` (`:2484`); qualifier shadowing cases (`:2780`)                                                  |
| Instantiated generic call produces a fact               | pass   | `given an instantiated generic call...` (`:2603`)                                                                                        |
| Type positions beyond parameters resolve                | pass   | `given result, const, type-declaration, and type-argument positions...` (`:2508`)                                                        |

**Package-scoped free calls and method call facts**

| Scenario                                                      | Result | Evidence                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free call resolves across package files                       | pass   | `given a free call to a peer package file...` (`:839`)                                                                                                                                                                                                                                                                                          |
| Ambiguous package-level free call emits nothing               | pass   | `given an ambiguous package-level free call...` (`:872`)                                                                                                                                                                                                                                                                                        |
| Test files are excluded from free-call candidates             | pass   | `given a helper only in a _test.go file...` (`:898`); index filter at line 969                                                                                                                                                                                                                                                                  |
| Typed receiver method call emits Member fact and CALLS        | pass   | Member fact `given a value-selector method call...` (`:821`); `Given a typed param method call...` (`index-code-graph.go-method-calls.spec.ts:92`)                                                                                                                                                                                              |
| Interface-typed receiver CALLS the interface method           | pass   | `Given an interface-typed receiver...` (`index-code-graph.go-method-calls.spec.ts:120`)                                                                                                                                                                                                                                                         |
| Field method call with proven declared type                   | pass   | `Given a proven field method receiver...` (`index-code-graph.go-method-calls.spec.ts:163`); field name taken at adapter lines 2769–2771                                                                                                                                                                                                         |
| Value-receiver selector is not left as unresolved-only Static | pass   | `given a value-selector method call...` (`:821`) asserts `CallForm.Member`                                                                                                                                                                                                                                                                      |
| Package selector is not a Member fact                         | pass   | `Given a package selector beside a same-named local method...` (`index-code-graph.go-method-calls.spec.ts:224`)                                                                                                                                                                                                                                 |
| Qualified type spelling is not resolved by simple name        | pass   | binding assertion `go-language-adapter.spec.ts:983`; no `CALLS` `index-code-graph.go-method-calls.spec.ts:262`; walk stops at `qualified_type` (adapter `:2522`)                                                                                                                                                                                |
| Qualified composite literal is not an unqualified constructor | pass   | `go-language-adapter.spec.ts:983` (`CallForm.Constructor` named `User` is absent; qualified fact remains)                                                                                                                                                                                                                                       |
| Drive-letter path is not a workspace name for free calls      | pass   | both directions: `given workspace C and a drive-letter helper...` (`:953`) and `given a drive-letter file and workspace C...` (`:923`)                                                                                                                                                                                                          |
| Declared package name is not a Member receiver                | pass   | `given a declared package name that differs from the path segment...` (`:1013`). Unshadowed identifier is a qualified fact and not `CallForm.Member` (`:2776–2791`).                                                                                                                                                                            |
| Recursive free call does not emit a self edge                 | pass   | `given a recursive package function...` (`:1038`); skip at `:1875`                                                                                                                                                                                                                                                                              |
| Qualified self call does not emit a self edge                 | pass   | `given a function that calls itself through a qualified selector...` (`:1062`); skip at `:1912`                                                                                                                                                                                                                                                 |
| Interface self-embed does not emit EXTENDS                    | pass   | `given an interface that embeds its own name...` (`:428`). Hierarchy `extends` facts with equal child and parent are absent. `EXTENDS` with equal source and target is absent. Raw embed name stays on `interfaceEmbeds`. Descriptor push requires `parent.symbolId !== child.symbolId` (`:1630`). Relation push skips the same pair (`:1809`). |

Dot-import widening is optional (`MAY` only when a unique target is proven). `goPackageFreeCallTargets` does not add dot-import symbols, which satisfies `MUST NOT` widen the set.

### Summary: pass 31, fail 0

## code-graph:language-adapter

### Requirements checked

Delta is the modified **Call resolution** requirement and its verify section. Sentences that this change adds or tightens:

- `CALLS` may be written by `buildRelations` or by the shared dependency-fact path. No speculative callee in either path.
- Free and member facts need an enclosing callable caller. Qualified-reference `sourceSymbolId` may be a package-level variable or constant when the adapter defines that containment.
- Value-receiver selectors that are language-accurate `CallForm.Member` must not stay on a Static form that never participates in Member resolution. Adapters that already emit resolvable Member/Static facts must not also invent a competing method edge in `buildRelations`.
- Multi-file package free calls may resolve in `buildRelations` against indexed non-test package files. Zero or many candidates yield no edge.
- A qualified reference relation whose source symbol id equals the resolved target MUST NOT be emitted. That covers qualified `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS`. The sentence does not change unqualified free-call writers in other language adapters.

### Implementation status

Go is the only adapter that writes `qualifiedReferenceFacts` and resolves them through `qualifiedTargets` (`go-language-adapter.ts:1511`, `:1742–1768`, `:1908–1924`). `appendQualifiedRelations` drops the row when `fact.sourceSymbolId === target` before the kind switch, so all four qualified kinds are covered by one guard.

The shared dependency writer also drops equal ids (`scoped-binding-environment.ts:782`) before a dependency is persisted. Go `buildRelations` emits free `CALLS` only (`:1868`) and does not invent a Member edge.

Unqualified free-call writers in other language adapters are outside this sentence. They were not audited as failures.

### Discrepancies

None.

### Test coverage gaps

These are not behavior fails.

- The added scenario “Identical source and target are not persisted” is a resolved qualified call. The Go test asserts no self `CALLS` (`go-language-adapter.spec.ts:1062`). Qualified self `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` are the same skip at adapter line 1912 and have no separate assertion.
- No cross-language test is required for unqualified recursive free calls. The verify scenario says another language's free-call writer need not drop a recursive call.

### Scenario results

| Scenario                                                        | Result | Evidence                                                                                                                                                                                                                           |
| --------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Call is resolved via stored imports and facts                   | pass   | Retained `buildRelations` import-map path. Go free calls use the package candidate set (`go-language-adapter.ts:1868–1885`) and the import map (`:1870`).                                                                          |
| Unresolvable call is silently dropped                           | pass   | No `calleeId` means no push (`go-language-adapter.ts:1875`). Go builtins are excluded (`:2826–2876`).                                                                                                                              |
| Top-level call is silently dropped                              | pass   | Free facts require `callerSymbolId` (`go-language-adapter.ts:1869`).                                                                                                                                                               |
| Identical source and target are not persisted                   | pass   | Qualified Go path: skip at `:1912` before `CALLS` / `CONSTRUCTS` / `RETURNS` / `USES_TYPE`. Test `go-language-adapter.spec.ts:1062`. The scenario's second clause leaves other languages' unqualified free-call writers unchanged. |
| Qualified reference may name a package-level declaration        | pass   | `given a package-level initializer...` (`go-language-adapter.spec.ts:2562`). A free call with no caller is skipped at adapter `:1869`.                                                                                             |
| Member call may resolve through the shared dependency-fact path | pass   | `Given a typed param method call...` (`index-code-graph.go-method-calls.spec.ts:92`). Go `buildRelations` does not emit Member `CALLS` (`:1869` filters `CallForm.Free`).                                                          |
| Multi-file package free call resolves only when unique          | pass   | unique `go-language-adapter.spec.ts:839`; ambiguous `:872`; test files `:898`                                                                                                                                                      |

### Summary: pass 7, fail 0

## Totals

- pass 38, fail 0
- Scenarios checked: 38 (31 Go + 7 language-adapter)
- Findings: none
- Coverage notes above are not fails
