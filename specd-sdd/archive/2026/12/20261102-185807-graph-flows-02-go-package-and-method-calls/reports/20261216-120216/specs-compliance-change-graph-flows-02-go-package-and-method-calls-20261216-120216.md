# Spec compliance — graph-flows-02-go-package-and-method-calls

- Mode: change
- Timestamp: 20261216-120216
- State when audited: verifying
- Graph: code-graph content dirty; findings are from current source

## Aggregate

| Batch                    | Checked | Pass | Fail | Gap |
| ------------------------ | ------: | ---: | ---: | --: |
| Change specs             |      12 |   12 |    0 |   0 |
| Globals and dependencies |      15 |   14 |    1 |   0 |

FAIL ids: `SYM-001` (low).

The change-owned scenarios for drive-letter peers, qualified types, qualified composites, declared package names, and recursive free calls match the current adapter. `appendQualifiedRelations` still does not drop a dependency whose source and target symbol ids are the same.

## SYM-001

`code-graph:symbol-model` says a dependency with identical source and target is not persisted. The free-call loop skips `calleeId === call.callerSymbolId`. `appendQualifiedRelations` does not. A function that calls itself through a qualified import of its own package can persist a self `CALLS`. The unqualified `func helper() { helper() }` case is dropped.

Partials, kept for traceability:

- `_partial-change-specs.md`
- `_partial-globals-deps.md`
