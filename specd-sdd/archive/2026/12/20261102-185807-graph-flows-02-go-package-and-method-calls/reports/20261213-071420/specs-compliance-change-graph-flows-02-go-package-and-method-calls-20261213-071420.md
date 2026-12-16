# Specs compliance — change `graph-flows-02-go-package-and-method-calls`

- Timestamp: `20261213-071420`
- Mode: change
- Specs: `code-graph:go-language-adapter`, `code-graph:language-adapter`
- Focused tests: 117 passed

## Executive summary

Change-introduced scenarios all pass against implementation and tests. One prose ambiguity remains: package-qualified selectors also emit `CallForm.Member` callFacts while still using qualified-reference CALLS (A1). No incorrect CALLS observed.

| Metric               | Count |
| -------------------- | ----- |
| Named scenarios PASS | 11    |
| Named scenarios FAIL | 0     |
| Ambiguities          | 1     |
| Missing tests        | 0     |

## Detailed findings

See `_partial-change-specs.md` (included below).

---

# Partial: change specs (`go-language-adapter`, `language-adapter`)

## Scope

- Change: `graph-flows-02-go-package-and-method-calls`
- Specs: `code-graph:go-language-adapter`, `code-graph:language-adapter`
- Implementation: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
- Tests: `go-language-adapter.spec.ts`, `index-code-graph.go-method-calls.spec.ts` (117 focused tests passed)

## Requirements covered by this change (delta-first)

| Requirement / scenario                          | Status | Evidence                                                                                       |
| ----------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------- |
| Non-struct named receiver `parentId`            | PASS   | `collectTypeInfo` named-type branch; test `sets parentId on methods of non-struct named types` |
| Free CALLS across package files                 | PASS   | `goPackageFreeCallTargets` + `buildRelations` Free loop; unit test cross-file                  |
| Ambiguous free CALLS emit nothing               | PASS   | `GO_FREE_CALL_AMBIGUOUS`; unit test                                                            |
| `_test.go` excluded from free candidates        | PASS   | `goPackageFiles` filter; unit test                                                             |
| Value selector → `CallForm.Member`              | PASS   | `extractCallFactsFromData`; unit test `st.Save` / `s.B`                                        |
| Typed param/local Member CALLS                  | PASS   | bindings name→type; integration `index-code-graph.go-method-calls`                             |
| Interface-typed receiver → interface method     | PASS   | integration test asserts iface method, not impl                                                |
| Proven field method CALLS                       | PASS   | Property name→type + chained receiver field; integration                                       |
| Unknown receiver fail-closed                    | PASS   | integration unknown receiver                                                                   |
| Shared path Member CALLS (language-adapter)     | PASS   | indexer `resolveDependencyFacts`; Go adapter Free-only in `buildRelations`                     |
| Multi-file unique free CALLS (language-adapter) | PASS   | same helper/tests as Go free-call scenarios                                                    |

## Discrepancies / ambiguities

### A1 — Package-qualified selectors also get `CallForm.Member` callFacts

- **Spec text** (`Package-scoped free calls…`): package-qualified `ns.Name()` “remain qualified reference facts; they MUST NOT be mislabeled as Member facts.”
- **Code**: every `selector_expression` call operand emits `CallForm.Member` (including `models.NewUser()`), while qualified reference facts are still emitted and still produce CALLS via `appendQualifiedRelations`.
- **Behavior**: Member shared-path typically fail-closes for import aliases (no type owner with that method); CALLS still come from the qualified path. No wrong CALLS observed in tests.
- **Interpretation options**:
  1. Spec drift — “Member facts” meant “Member CALLS edges / sole representation”; callFact form may be Member if qualified facts remain authoritative.
  2. Implementation gap — callFacts for package selectors should stay non-Member (e.g. omit from Member form or keep a distinct form) while value selectors use Member.
- **Severity**: Ambiguity (no named scenario fails; prose vs code tension). Recommend clarifying in a follow-up design if strict wording matters.

## Test coverage gaps

- None for the change-introduced named scenarios.
- Public `language-adapters.md` intentionally not updated (task 5.1 skip); dual-emitter note lives in change-05 exploration — out of public-doc scope by user decision.

## Dependency / global conformance

- Hexagonal placement OK (infra tree-sitter adapter).
- Fail-closed / deterministic CALLS align with language-adapter Call resolution.
- Dual CALLS emitters (adapter Free + shared Member) deferred to graph-flows-05 by design — documented in change exploration, not public guide.

## Summary counts

- Requirements/scenarios audited (change-delta): 11
- PASS: 11 named scenarios
- FAIL: 0
- Ambiguities: 1 (A1)
- Missing tests: 0
