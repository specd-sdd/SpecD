# Specs compliance report — graph-flows-01-owner-aware-call-resolution

- **Timestamp:** 20261212-004442
- **Mode:** change
- **Change:** graph-flows-01-owner-aware-call-resolution
- **Graph:** current (CALLS=25073)

## Executive summary

Change deltas for owner-aware Member/Static call resolution are implemented and tested. No blocking discrepancies. One soft note: return-typed logical-owner scenario relies on pre-existing `getMembersByOwnerLogicalId` path rather than a new dedicated fixture.

| Metric            | Count |
| ----------------- | ----: |
| Specs in scope    |     2 |
| Blocking findings |     0 |
| Soft notes        |     1 |

## Detailed Findings

### \_partial-code-graph.md

# Partial audit: code-graph change specs

Change: `graph-flows-01-owner-aware-call-resolution`
Mode: change
Specs audited: `code-graph:symbol-model`, `code-graph:resolve-symbol-reference`

## Scope

- Implementation: `packages/code-graph/src/domain/services/scoped-binding-environment.ts` (`resolveCallTarget`)
- Tests: `packages/code-graph/test/domain/services/scoped-binding-environment.spec.ts` (owner-aware describe)
- Docs: `docs/adr/0020-deterministic-code-graph-dependency-relations.md`
- Graph: current; CALLS=25073 after force reindex

## Requirements Summary

### code-graph:symbol-model (delta)

| Requirement                                        | Status                          |
| -------------------------------------------------- | ------------------------------- |
| Owner-aware member and static call resolution      | Implemented                     |
| Scoped binding relation output (`CALLS` cross-ref) | Implemented (prose + behaviour) |

### code-graph:resolve-symbol-reference (delta)

| Requirement bullet                                                   | Status                  |
| -------------------------------------------------------------------- | ----------------------- |
| Owner-based member resolution (generalized beyond return-typed only) | Implemented             |
| throw factory() THROWS via return principal                          | Pre-existing; unchanged |

## Implementation Status

`resolveCallTarget` Member/Static branch filters with:

```ts
symbol.name === call.name && symbol.parentId === receiver.id
```

after `findByFile(receiver.filePath)`. `selectSingleSymbol` retained (no overload-primary on this path). Free/Constructor paths unchanged.

Return-typed receivers with `returnPrincipalContext` still resolve via `getMembersByOwnerLogicalId` in `resolveCallWithTypedBindings` (owner-based, not file-based).

## Discrepancies

None blocking.

**Note (test depth, not drift):** New verify scenario “Return-typed receiver resolves member by owner not by file” is satisfied by the logical-owner path in `resolveCallWithTypedBindings`, but the new unit tests exercise the physical `parentId` path. Behaviour matches the spec; a dedicated return-context fixture would strengthen coverage without changing the contract.

## Test Coverage

| Scenario                                               | Covered by                                             |
| ------------------------------------------------------ | ------------------------------------------------------ |
| Same-file homonymous methods resolve by receiver owner | unit ✓                                                 |
| Interface and implementation methods in one file       | unit ✓                                                 |
| File co-location alone does not select                 | unit ✓                                                 |
| Ambiguous owner-filtered candidates emit no CALLS      | unit ✓                                                 |
| Unresolved receiver emits no speculative CALLS         | unit ✓                                                 |
| Proven receiver without unique owner-filtered target   | unit (ambiguous owned) ✓                               |
| Return-typed receiver by owner not file                | behavioural via logical path; no new dedicated fixture |
| Pre-existing return-principal scenarios                | resolve-symbol-reference.spec.ts + suite ✓             |

Vitest: `scoped-binding-environment.spec.ts` 22 passed; with `resolve-symbol-reference.spec.ts` 79 passed.

## Spec Dependency Chain

- `symbol-model` ← `resolve-symbol-reference` (existing)
- Owner-aware rule uses existing `SymbolNode.parentId` (symbol-contracts); no contradiction with globals (`default:_global/*`)
- Determinism aligns with ADR-0020 update

## Summary counts

- Requirements checked (change deltas): 3
- Implemented conformant: 3
- Blocking discrepancies: 0
- Soft notes: 1 (optional deeper return-typed fixture)
