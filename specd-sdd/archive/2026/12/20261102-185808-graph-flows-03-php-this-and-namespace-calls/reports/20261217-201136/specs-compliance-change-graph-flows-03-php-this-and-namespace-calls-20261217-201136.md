# Specs Compliance Report

- **Mode:** change
- **Change:** `graph-flows-03-php-this-and-namespace-calls`
- **Timestamp:** 20261217-201136
- **Graph:** reindexed before audit (`state: current`)
- **Scope:** `code-graph:php-language-adapter` (merged deltas) + depth-1 deps consistency (`language-adapter`, `symbol-model`, `workspace-integration`)

## Executive Summary

Implementation and tests match the merged change requirement for enclosing `$this`, promoted constructor properties, and unique same-namespace unqualified calls. **0 blocking discrepancies.** One soft observation: loader preservation is covered by separate fixtures rather than one combined assertion.

| Metric                     | Count        |
| -------------------------- | ------------ |
| Specs in primary scope     | 1            |
| Requirements (delta focus) | 1            |
| Scenarios verified         | 8/8 pass     |
| Blocking findings          | 0            |
| Soft observations          | 1            |
| Adapter unit tests         | 147/147 pass |

## Verdict

**Compliant** — safe to proceed with verification transition if the user accepts the soft observation as non-blocking.

## Detailed Findings

### \_partial-php-language-adapter.md

# Partial Audit: code-graph:php-language-adapter

**Change:** graph-flows-03-php-this-and-namespace-calls  
**Mode:** change  
**Merged via:** `changes spec-preview … --artifact specs` / `--artifact verify`  
**Implementation:** `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`  
**Tests:** `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` (147 passed)

## Requirements Summary (change delta focus)

| Requirement                                                     | Status      | Notes                                                                                                                        |
| --------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Bind receiver `this` to enclosing class/trait/enum              | Implemented | `findEnclosingPhpTypeDeclaration` + Receiver binding at ~2758                                                                |
| CALLS only when exactly one matching enclosing member           | Implemented | Shared `resolveDependencyFacts` / member match; missing → no edge, no symbol                                                 |
| Keep `self` / `static` receivers                                | Implemented | Existing paths unchanged; tests still cover                                                                                  |
| Promoted ctor param → Property binding (single class-like type) | Implemented | `property_promotion_parameter` → `BindingSourceKind.Property`; primitives/unions skipped via `PHP_PRIMITIVE_PROMOTION_TYPES` |
| `$this->prop->method()` uses promoted binding                   | Implemented | Covered by Repo/find fixture                                                                                                 |
| Same-namespace unqualified resolve when unique                  | Implemented | Pass 2 `sameNamespaceRelations` (line 2153); skips use/FileGlobal/Receiver-bound names                                       |
| No cross-namespace / ambiguous / replace use                    | Implemented | Ambiguity + foreign + use fixtures                                                                                           |
| No invent inherited member; loaders untouched                   | Implemented | Inheritance non-invention test; `$this->loadModel` IMPORTS regression                                                        |

## Implementation Status

- **Conforms** to the merged requirement text for enclosing `$this`, promoted properties, and unique same-namespace short names.
- Pass 2 same-namespace resolution is correctly deferred to `buildRelations` (not index-order `analyzeFile`), matching the design constraint that cross-file uniqueness needs the full session.
- Deterministic no-guessing preserved: `candidates.length !== 1` → skip; Receiver/`self`/`static`/`parent` names excluded from same-namespace short-name matching.

## Discrepancies

None blocking.

### Soft observation (non-blocking)

- Scenario “A framework loader fact is left in place” is covered by the existing `$this->loadModel emits IMPORTS when target resolves` test, plus the separate “missing member / no invent” behavior. There is no single test that asserts both “IMPORTS still emitted” and “no enclosing-class CALLS for `loadModel`” in one fixture. Behavior still matches the requirement; optional hardening only.

## Test Coverage

| Scenario                     | Test                                                         | Result |
| ---------------------------- | ------------------------------------------------------------ | ------ |
| `$this` calls, no namespace  | `resolves enclosing $this calls without a namespace`         | Pass   |
| `$this` calls, namespaced    | `resolves enclosing $this calls inside a declared namespace` | Pass   |
| Inherited not invented       | `does not invent an inherited $this member…`                 | Pass   |
| Promoted property types call | `types $this->repo->find()…`                                 | Pass   |
| Bad promotions emit nothing  | `emits no promoted binding when…`                            | Pass   |
| Unique same-namespace        | `resolves unqualified same-namespace calls without use`      | Pass   |
| Ambiguous / foreign / use    | `leaves ambiguous, foreign, and imported…`                   | Pass   |
| Loader left in place         | `$this->loadModel emits IMPORTS…`                            | Pass   |

Regression suite for PHP adapter: **147/147 passed**.

## Spec Dependency Consistency

Checked against direct deps (`language-adapter`, `symbol-model`, `workspace-integration`) for the new requirement only:

- Parser-authoritative facts + Pass 2 without retained AST: same-namespace edges consume `callFacts` + session analyses — consistent with language-adapter Pass 2 rules.
- No schema / `nodeKind` / BindingSourceKind additions required — uses existing Receiver and Property kinds — consistent with symbol-model.
- No-guessing / unique-target rules align with existing scoped-binding and import resolution contracts.

No contradictions found between the change delta and dependency specs.

## Summary Counts

- Requirements reviewed (delta focus): 1 requirement / 8 scenarios
- Implemented correctly: 8/8
- Blocking discrepancies: 0
- Soft observations: 1 (optional combined loader fixture)
- Missing tests: 0 (required coverage present)
