# Spec Compliance Report — change `cli-graph-index-import-diagnostics`

Timestamp: 20261209-100118  
Mode: change  
Primary scope: `cli:graph-index` (merged deltas)  
Report dir: `specd-sdd/changes/20261021-054424-cli-graph-index-import-diagnostics/reports/20261209-100118`

## Executive summary

| Metric                             | Count        |
| ---------------------------------- | ------------ |
| Requirements checked (delta focus) | 3            |
| Compliant                          | 3            |
| Critical / major violations        | 0            |
| Discrepancies (incl. info)         | 1 info       |
| Missing / partial tests called out | 0 actionable |

**Verdict:** Change requirements are implemented, ordered/worded to match the merged spec, help-schema complete, and prior audit gaps closed.

## Detailed Findings

### Partial: cli-graph-index

(See `_partial-cli-graph-index.md` verbatim below.)

---

# Partial: cli:graph-index

Change: `cli-graph-index-import-diagnostics`
Merged preview: `changes spec-preview cli-graph-index-import-diagnostics cli:graph-index --artifact specs|verify`
Primary implementation: `packages/cli/src/commands/graph/index-graph.ts`
Primary tests: `packages/cli/test/commands/graph-index.spec.ts` (39/39 pass)
Docs: `docs/cli/cli-reference.md` (`### graph index`)

Graph evidence (post-reindex):

- `formatWorkerSilentWarning` → `cli:src/commands/graph/index-graph.ts:54`
- `formatImportDiagnosticsText` → `cli:src/commands/graph/index-graph.ts:89`
- `isFileProcessingPhase` → `cli:src/commands/graph/index-graph.ts:36`
- `shouldRenderImportDiagnostics` → `cli:src/commands/graph/index-graph.ts:76`
- `registerGraphIndex` → wires text-only `onProgress`/`onEvent`; help schema lists `importDiagnostics`

## Requirements Summary

| Requirement                     | Op       | Focus                                                       |
| ------------------------------- | -------- | ----------------------------------------------------------- |
| Worker diagnostics presentation | modified | Phase-aware `worker-silent` attribution                     |
| Import diagnostics presentation | added    | Ordered text summary + structured passthrough + help schema |
| CLI reference documentation     | modified | Document import diagnostics + phase-aware silence           |

## Implementation Status

### Requirement: Worker diagnostics presentation — **supported**

Code:

- Allow-list prefixes `Analyzing files` / `Resolving imports` (+ detail suffixes) in `isFileProcessingPhase`.
- `formatWorkerSilentWarning`: file-processing + non-null item → file + exclude/size; file-processing + null item → duration-only; non-file phase → name phase; unknown phase → duration-only.
- Text mode tracks `lastProgressPhase` and handles `worker-silent` via `onEvent`; json/toon omit both callbacks.
- Failure diagnostics unchanged (text cause/last-file/stderr; structured fields in json/toon).

### Requirement: Import diagnostics presentation — **supported**

Code:

- Heading uses `unresolved import failure(s)`.
- Display order: reasons → samples → external → adapters → incremental note.
- Gate: render when `total > 0` OR external > 0 OR adapters non-empty.
- Structured modes pass full `importDiagnostics` via `output(result, fmt)`.
- Commander after-help schema lists `importDiagnostics`.

### Requirement: CLI reference documentation — **supported**

`docs/cli/cli-reference.md` documents phase-aware silence and import-diagnostics text/structured behaviour under `### graph index`. Other graph subcommands remain present under `## graph`.

### Global spot-check — **no new violation**

SDK-only graph import path; presentation helpers stay in CLI; tests under `packages/cli/test/commands/`; docs updated with the delta.

## Discrepancies

None remaining from the prior audit (20261209-093937). Prior items closed:

1. Structured-mode silence test — covered (`does not register silence handlers in json mode`).
2. Import text field order — code matches numbered spec list.
3. Help schema `importDiagnostics` — present in after-help + test.
4. Heading wording — `unresolved import failure(s)`.

**info (non-blocking):** Requirement prose for worker-silent does not spell out the file-processing + `item: null` residual branch; verify scenario + design do. Code matches verify (duration-only, no remediation).

## Test Coverage

| Scenario                                         | Coverage | Evidence                                  |
| ------------------------------------------------ | -------- | ----------------------------------------- |
| Silent worker during file processing blames file | covered  | `graph-index.spec.ts` file-phase test     |
| Silent worker outside file processing            | covered  | Indexing specs phase test                 |
| File processing + null item                      | covered  | null-item duration-only test              |
| Structured modes do not print warnings           | covered  | json mode `onEvent` undefined + no stderr |
| Text import diagnostics summary + order          | covered  | appends import diagnostics summary        |
| Empty omit                                       | covered  | omits when empty                          |
| Informational-only (`total === 0`, external > 0) | covered  | informational-only test                   |
| Structured `importDiagnostics`                   | covered  | json passthrough                          |
| Help schema lists `importDiagnostics`            | covered  | after-help assert                         |
| Docs: import + phase-aware silence               | covered  | CLI reference substring test              |
| Native crash / structured failure                | covered  | existing failure diagnostics tests        |

## Missing Tests

None actionable for the three delta requirements. Optional future: dedicated toon-mode silence assert (scenario allows json **or** toon; json covered).

## Spec Dependency Consistency

No conflict with entrypoint exit codes, SDK isolation, or resolution-diagnostics (`diagnostics` block remains separate).

## Summary counts

| Metric                             | Count        |
| ---------------------------------- | ------------ |
| Requirements checked (delta focus) | 3            |
| Compliant requirements             | 3            |
| Discrepancies (incl. info)         | 1 info       |
| Change-violations (critical/major) | 0            |
| Missing / partial tests            | 0 actionable |
| Global spot-check violations       | 0            |

**Verdict:** Delta requirements for `cli:graph-index` are implemented, documented, and covered by tests.
