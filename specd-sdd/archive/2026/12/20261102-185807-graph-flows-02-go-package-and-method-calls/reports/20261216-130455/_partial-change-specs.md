# Change specs audit

Change: `graph-flows-02-go-package-and-method-calls`. Read-only. Scope is the merged deltas for `code-graph:go-language-adapter` and `code-graph:language-adapter`. Focused tests were not re-run (125/125 already passed this session in the two Go test files).

## code-graph:go-language-adapter

### Requirements checked

Delta sections only:

1. **Go logical identity and declaring owners** (modified) — `parentId` on every proven receiver method, including a named non-struct receiver.
2. **Scoped bindings, selectors, construction, and types** (modified) — free `CALLS` in `buildRelations`; method `CALLS` left to the shared path; qualified `call` / `construct` / `type` facts.
3. **Package-scoped free calls and method call facts** (added) — package-directory free calls, drive-letter omission both ways, Member vs qualified selector, qualified types not stripped, no self `CALLS` / `CONSTRUCTS` / `USES_TYPE` / `RETURNS`.

### Implementation status

The Go adapter implements the delta. Evidence is in `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`.

| Mechanism                                 | Lines                   | Behavior                                                                                                                                                                                    |
| ----------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `goPackageFiles`                          | 959–983                 | Skips any path where `splitWorkspaceIdentity` returns null (970) before bucketing. `_test.go` is skipped (969).                                                                             |
| `goPackageFreeCallTargets`                | 998–1037                | Null identity returns only the current file (1026–1027). Peers come from `goPackageFiles`. Ambiguous distinct ids become `'ambiguous'`.                                                     |
| Free-call loop                            | 1859–1885               | `CallForm.Free` only. Skips `calleeId === call.callerSymbolId` (1874). No method edge.                                                                                                      |
| `appendQualifiedRelations`                | 1899–1924               | Skips `fact.sourceSymbolId === target` (1911) before choosing `CALLS`, `CONSTRUCTS`, `RETURNS`, or `USES_TYPE`.                                                                             |
| `extractCallFactsFromData`                | 2752–2808               | Unshadowed identifier selector is not `CallForm.Member` (2775–2782). Shadowed or non-identifier receivers are `Member`. Qualified composite literals are not `CallForm.Constructor` (2805). |
| `goNamedTypeName` / `findTypeIdentifiers` | 1046–1052, 2517–2539    | A spelling containing `.` is not a binding target. Walk stops at `qualified_type`, so the last segment is not published.                                                                    |
| Non-struct `parentId`                     | exercised by test below | `Mm` on `type MyInt int` gets `parentId` of `MyInt`.                                                                                                                                        |

`splitWorkspaceIdentity` (`packages/code-graph/src/domain/services/split-workspace-identity.ts:46–52`) returns null for drive-letter paths, so `C:/helper.go` never enters the package index and `C:run.go` never receives it as a peer. The reverse lookup returns early on a null identity, so a drive-letter file does not receive workspace `C` peers.

`prepare` builds that index once after Pass 1 registration (`index-code-graph.ts:1565` calling `goPackageFiles` at adapter line 1123), before `entrySurface` and `buildRelations`.

### Discrepancies (id, severity, evidence, spec vs code)

None in this spec. The qualified self-relation guard covers `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS` in one branch.

### Test coverage gaps

- **GO-CG-1 (low, not a behavior fail).** Requirement text drops self `CALLS`, `CONSTRUCTS`, `USES_TYPE`, and `RETURNS`. The scenario and test assert only `CALLS`: `given a function that calls itself through a qualified selector, when qualified relations are built, then it emits no self CALLS` (`go-language-adapter.spec.ts:1019`). The skip at line 1911 is before the kind switch, so the untested kinds take the same branch.
- **GO-CG-2 (low, not a behavior fail).** Scenario “Qualified type spelling is not resolved by simple name” also requires no `USES_TYPE` from the simple name. `given a qualified parameter and composite literal...` (`go-language-adapter.spec.ts:940`) asserts no binding named `User`. The indexer test (`index-code-graph.go-method-calls.spec.ts:262`) asserts no `CALLS` to `User.Save` and does not query `USES_TYPE`. The binding omission at lines 2521 and 1046–1051 is what blocks that edge.

### Scenario results

**Go logical identity and declaring owners**

| Scenario                                                | Result | Evidence                                                                                                                                                    |
| ------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Receiver types own methods                              | pass   | `owner-qualifies receiver methods and emits interface evidence` (`go-language-adapter.spec.ts:249`); `sets a method parentId from the receiver...` (`:615`) |
| Method receiver parsed from AST receiver parameter node | pass   | `extracts multiline method receivers via AST` (`:699`)                                                                                                      |
| Struct fields own struct as logical owner and parentId  | pass   | `extracts struct fields as SymbolKind.Property with struct parentId` (`:668`)                                                                               |
| Non-struct named receiver methods have parentId         | pass   | `given a named non-struct type, when its method is extracted, then parentId is the type` (`:637`)                                                           |

**Scoped bindings, selectors, construction, and types**

| Scenario                                                | Result | Evidence                                                                                                                                 |
| ------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Proven package selector differs from interface dispatch | pass   | `given a selector call on an unknown value...` (`:1064`); unknown receiver indexer test (`index-code-graph.go-method-calls.spec.ts:195`) |
| Go resolves imports and buildRelations emits free CALLS | pass   | `given a bare call to a package function...` (`:727`); peer-file test (`:796`)                                                           |
| Qualified call produces CALLS                           | pass   | `given a qualified call, construct, and type...` (`:2333`)                                                                               |
| Qualified composite literal keeps its qualifier         | pass   | same test (`:2333`)                                                                                                                      |
| Qualified types produce USES_TYPE                       | pass   | same test plus `given result, const, type-declaration, and type-argument positions...` (`:2465`)                                         |
| Value receiver selector is not a package selector       | pass   | `given a value-selector method call...` (`:778`); `given an unexported name, a shadowed qualifier, a value selector...` (`:2377`)        |
| Unresolved qualified call is dropped silently           | pass   | `given an uppercase name the package does not export...` (`:2498`)                                                                       |
| Selectors resolve across workspaces                     | pass   | `given a field type in another workspace...` (`:2394`)                                                                                   |
| Package-level initializer is the source symbol          | pass   | `given a package-level initializer, when relations are built, then the variable is the source` (`:2519`)                                 |
| Shadowing applies to every fact kind                    | pass   | `given a shadowed construct and type...` (`:2441`); `given a local var that shadows the import...` (`:2453`)                             |
| Instantiated generic call produces a fact               | pass   | `given an instantiated generic call...` (`:2560`)                                                                                        |
| Type positions beyond parameters resolve                | pass   | `given result, const, type-declaration, and type-argument positions...` (`:2465`)                                                        |

**Package-scoped free calls and method call facts**

| Scenario                                                      | Result | Evidence                                                                                                                                                                                                              |
| ------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free call resolves across package files                       | pass   | `given a free call to a peer package file...` (`:796`)                                                                                                                                                                |
| Ambiguous package-level free call emits nothing               | pass   | `given an ambiguous package-level free call...` (`:829`)                                                                                                                                                              |
| Test files are excluded from free-call candidates             | pass   | `given a helper only in a _test.go file...` (`:855`); index filter at line 969                                                                                                                                        |
| Typed receiver method call emits Member fact and CALLS        | pass   | Member fact `given a value-selector method call...` (`:778`); `Given a typed param method call...` (`index-code-graph.go-method-calls.spec.ts:92`)                                                                    |
| Interface-typed receiver CALLS the interface method           | pass   | `Given an interface-typed receiver...` (`index-code-graph.go-method-calls.spec.ts:120`)                                                                                                                               |
| Field method call with proven declared type                   | pass   | `Given a proven field method receiver...` (`index-code-graph.go-method-calls.spec.ts:163`); field name taken at adapter line 2768–2770                                                                                |
| Value-receiver selector is not left as unresolved-only Static | pass   | `given a value-selector method call...` (`:778`) asserts `CallForm.Member`                                                                                                                                            |
| Package selector is not a Member fact                         | pass   | `Given a package selector beside a same-named local method...` (`index-code-graph.go-method-calls.spec.ts:224`)                                                                                                       |
| Qualified type spelling is not resolved by simple name        | pass   | binding assertion `go-language-adapter.spec.ts:940`; no `CALLS` `index-code-graph.go-method-calls.spec.ts:262`; walk stops at `qualified_type` (adapter `:2521`)                                                      |
| Qualified composite literal is not an unqualified constructor | pass   | `go-language-adapter.spec.ts:940` (`CallForm.Constructor` named `User` is absent; qualified fact remains)                                                                                                             |
| Drive-letter path is not a workspace name for free calls      | pass   | both directions: `given workspace C and a drive-letter helper...` (`:910`) and `given a drive-letter file and workspace C...` (`:880`)                                                                                |
| Declared package name is not a Member receiver                | pass   | `given a declared package name that differs from the path segment...` (`:970`). Unshadowed `auth` is a qualified fact and not `CallForm.Member` (`:2775–2782`). Import bindings are not lexical shadows (`:184–190`). |
| Recursive free call does not emit a self edge                 | pass   | `given a recursive package function...` (`:995`); skip at `:1874`                                                                                                                                                     |
| Qualified self call does not emit a self edge                 | pass   | `given a function that calls itself through a qualified selector...` (`:1019`); skip at `:1911`                                                                                                                       |

Dot-import widening is optional (`MAY` only when a unique target is proven). `goPackageFreeCallTargets` does not add dot-import symbols, which satisfies `MUST NOT` widen the set.

### Summary: pass 30, fail 0

## code-graph:language-adapter

### Requirements checked

Delta is the modified **Call resolution** requirement and its verify section. Sentences that this change adds or tightens:

- `CALLS` may be written by `buildRelations` or by the shared dependency-fact path. No speculative callee in either path.
- Free and member facts need an enclosing callable caller. Qualified-reference `sourceSymbolId` may be a package-level variable or constant when the adapter defines that containment.
- Value-receiver selectors that are language-accurate `CallForm.Member` must not stay on a Static form that never reaches Member resolution. Adapters that already emit resolvable Member/Static facts must not also invent a competing method edge in `buildRelations`.
- Multi-file package free calls may resolve in `buildRelations` against indexed non-test package files. Zero or many candidates yield no edge.
- A persisted relation whose source and target ids are the same must not be emitted, including a qualified `CALLS`, `CONSTRUCTS`, or `USES_TYPE`.

### Implementation status

Go satisfies the new sentences. See the Go section.

The shared dependency path drops equal ids for every language before a dependency is persisted:

```782:782:packages/code-graph/src/domain/services/scoped-binding-environment.ts
  if (dependency.sourceSymbolId === dependency.targetSymbolId) return
```

`IndexCodeGraph` copies `adapter.buildRelations` results into the chunk with no source/target equality filter (`packages/code-graph/src/application/use-cases/index-code-graph.ts:1858–1867`). `deduplicateRelations` (`:166–176`) keeps a row whose source equals its target.

Qualified reference facts are written only by the Go adapter (`qualifiedReferenceFacts` assignment at `go-language-adapter.ts:1511`, relations at `:1907–1923`). TypeScript, Python, and PHP adapters do not emit `qualifiedReferenceFacts` and do not write qualified `CALLS` / `CONSTRUCTS` / `USES_TYPE`. PHP `buildRelations` does not write `RelationType.Calls` at all. Those adapters are not a reachable writer for a **qualified** self relation.

They are a reachable writer for an **unqualified** self `CALLS`, which the same sentence also forbids (“a persisted relation whose source symbol id and target symbol id are the same MUST NOT be emitted, including…”).

### Discrepancies (id, severity, evidence, spec vs code)

**LA-1 — spec-ambiguity — medium.** Self-id relations are rejected in Go and in the shared dependency writer, and are still emitted by the TypeScript and Python `buildRelations` free-call writers.

Evidence:

- Requirement sentence, merged Call resolution: any persisted relation with equal source and target ids must not be emitted, including qualified `CALLS`, `CONSTRUCTS`, or `USES_TYPE`.
- Scenario that was added with that sentence is narrower: “Identical source and target are not persisted” is **GIVEN a resolved qualified call**.
- Design non-goal (`design.md` lines 3–7): unifying the two `CALLS` emitters is `graph-flows-05`; Python/TS recall heuristics are `graph-flows-03` / `04`.
- Go qualified writer drops the row (`go-language-adapter.ts:1911`). Go free-call writer drops the row (`:1874`). Shared `addDependency` drops the row (`scoped-binding-environment.ts:782`).
- Reachable TypeScript writer: `buildRelations` pushes `CALLS` whenever `calleeId` is set (`typescript-language-adapter.ts:3064–3077`). `resolveVisibleFreeCallee` (`:3104–3128`) puts `undefined` in `enclosingRoutines` and returns a module-level function whose `parentId` is `undefined`. A module-level `function helper() { helper() }` therefore resolves to its own id. The same walk includes an enclosing function id, so a nested function that calls itself is also selected. No equality check before `createRelation`.
- Reachable Python writer: `buildRelations` (`python-language-adapter.ts:2549–2574`) and `resolveProvenLocalCallee` (`:2670–2684`) use the same `enclosingRoutines` set that contains `undefined`. A module-level recursive function is persisted as `CALLS` with equal ids. No equality check.
- Persistence: `index-code-graph.ts:1867` then `:1908`. `deduplicateRelations` does not remove equal ids.
- Not claimed: PHP has no `RelationType.Calls` write in `buildRelations`. No adapter other than Go writes qualified `CONSTRUCTS` or qualified `USES_TYPE`. Python’s field `USES_TYPE` writer (`python-language-adapter.ts:2579–2598`) was not shown to assign the same symbol id to a field and its type. Those paths are not reported as reachable self-relation writers.

Spec vs code, both readings:

1. **Spec too broad.** The verify scenario only requires dropping a resolved qualified call. The only qualified writer is Go, and it drops that row (`:1911`), covered by `go-language-adapter.spec.ts:1019`. Design leaves Python and TypeScript call heuristics to later changes. Under this reading the sentence should not bind those free-call writers, and LA-1 is a spec defect rather than a Go defect.
2. **Missing shared guard.** The sentence is in `code-graph:language-adapter`, not in the Go spec, and it says every persisted relation with equal ids is forbidden, with qualified kinds included rather than being the only kinds. `IndexCodeGraph` persists adapter relations without that check. A shared filter next to `deduplicateRelations`, or the same `calleeId === caller` skip TypeScript and Python lack, would be required for the sentence to hold. Under this reading the implementation of those two adapters violates the merged requirement.

This audit does not pick a winner. The Go change matches the scenario and the design. The merged language-adapter sentence does not match TypeScript and Python.

### Test coverage gaps

- **LA-CG-1 (low).** No TypeScript or Python test asserts that a recursive free call does not persist `CALLS` with equal ids. That gap is the missing assertion for LA-1, not a second defect.
- Qualified self `CONSTRUCTS` / `USES_TYPE` have no cross-language test because those adapters do not emit qualified reference facts. Go coverage for the non-`CALLS` kinds is GO-CG-1.

### Scenario results

| Scenario                                                        | Result | Evidence                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Call is resolved via stored imports and facts                   | pass   | TypeScript free-call import map (`typescript-language-adapter.ts:3065–3077`). Retained behavior; not a Go delta.                                                                                                                                                                     |
| Unresolvable call is silently dropped                           | pass   | No `calleeId` means no push (`typescript-language-adapter.ts:3068`). Go builtins excluded (`go-language-adapter.ts:2825–2875`).                                                                                                                                                      |
| Top-level call is silently dropped                              | pass   | Free/member facts require `callerSymbolId` (TypeScript `:3064`; Go `:1868`).                                                                                                                                                                                                         |
| Identical source and target are not persisted                   | fail   | Qualified Go path passes (`go-language-adapter.spec.ts:1019`, adapter `:1911`). The requirement sentence also forbids any equal-id relation. TypeScript `:3064–3077` with `:3120–3128`, and Python `:2549–2574` with `:2676–2684`, still persist a recursive free `CALLS`. See LA-1. |
| Qualified reference may name a package-level declaration        | pass   | `given a package-level initializer, when relations are built, then the variable is the source` (`go-language-adapter.spec.ts:2519`)                                                                                                                                                  |
| Member call may resolve through the shared dependency-fact path | pass   | `Given a typed param method call...` (`index-code-graph.go-method-calls.spec.ts:92`). Go `buildRelations` does not emit Member `CALLS` (`:1868` filters `CallForm.Free`).                                                                                                            |
| Multi-file package free call resolves only when unique          | pass   | unique `go-language-adapter.spec.ts:796`; ambiguous `:829`; test files `:855`                                                                                                                                                                                                        |

### Summary: pass 6, fail 1

## Totals

- pass 36, fail 1
- Scenarios checked: 37 (30 Go + 7 language-adapter). The single fail is language-adapter “Identical source and target are not persisted” under the broad requirement sentence.
- Findings: **LA-1** (spec-ambiguity, medium). Coverage notes GO-CG-1, GO-CG-2, LA-CG-1 are not additional fails.
- Go package-scoped free calls, Member method calls, drive-letter omission both ways, declared package name, qualified type spellings, and Go self-edge suppression match the delta.
