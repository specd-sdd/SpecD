# Spec Compliance Report — change `cli-graph-index-import-diagnostics`

Timestamp: 20261209-093937  
Mode: change  
Primary scope: `cli:graph-index` (merged deltas)  
Report dir: `specd-sdd/changes/20261021-054424-cli-graph-index-import-diagnostics/reports/20261209-093937`

## Executive summary

| Metric                             | Count                  |
| ---------------------------------- | ---------------------- |
| Requirements checked (delta focus) | 3                      |
| Compliant                          | 3                      |
| Critical / major violations        | 0                      |
| Discrepancies (incl. info)         | 4                      |
| Missing / partial tests called out | 4 (1 minor actionable) |

**Verdict:** Change requirements are implemented. Remaining notes are coverage gaps and minor wording/order/help-schema consistency — not behavioural contract breaks.

## Detailed Findings

### Partial: cli-graph-index

(See `_partial-cli-graph-index.md` verbatim below.)

---

# Partial: cli:graph-index

Change: `cli-graph-index-import-diagnostics`  
Merged preview: `changes spec-preview cli-graph-index-import-diagnostics cli:graph-index`  
Primary implementation: `packages/cli/src/commands/graph/index-graph.ts`  
Primary tests: `packages/cli/test/commands/graph-index.spec.ts`  
Docs: `docs/cli/cli-reference.md` (`### graph index`)  
Design/tasks: change `design.md` / `tasks.md` (completed checklist aligned with code)

Graph evidence (after index unlocked):

- `formatWorkerSilentWarning` → `cli:src/commands/graph/index-graph.ts:54` (calls `isFileProcessingPhase`)
- `formatImportDiagnosticsText` → `cli:src/commands/graph/index-graph.ts:86` (called from `formatTextIndexResult`)
- `isFileProcessingPhase` → `cli:src/commands/graph/index-graph.ts:36`
- `formatTextIndexResult` → `cli:src/commands/graph/index-graph.ts:381`
- `registerGraphIndex` → `cli:src/commands/graph/index-graph.ts:165` (wires text-only `onProgress`/`onEvent`, then `formatTextIndexResult` / structured `output(result, fmt)`)

## Requirements Summary

Delta-first targets (from `deltas/cli/graph-index/*.delta.yaml`):

| Requirement                     | Op       | Focus                                                                         |
| ------------------------------- | -------- | ----------------------------------------------------------------------------- |
| Worker diagnostics presentation | modified | Phase-aware `worker-silent` attribution                                       |
| Import diagnostics presentation | added    | Text summary + structured passthrough of `importDiagnostics`                  |
| CLI reference documentation     | modified | Document import diagnostics + phase-aware silence; keep full `graph` coverage |

Unchanged requirements in the merged `cli:graph-index` preview were treated as context only (not re-audited exhaustively). Global constraints were spot-checked against the CLI presentation edits.

## Implementation Status

### Requirement: Worker diagnostics presentation — **supported**

Spec (merged): text mode uses latest progress phase to attribute stalls; file blame + exclude/size hints only while file processing; non-file phases name the phase; unknown phase reports duration only; structured modes stay sentence-free; failure diagnostics unchanged.

Code:

- `FILE_PROCESSING_PHASE_PREFIXES = ['Analyzing files', 'Resolving imports']` with detail-suffix matching (`—` / `-`) in `isFileProcessingPhase` (`index-graph.ts:25-44`). Matches design allow-list and docs examples.
- `formatWorkerSilentWarning` (`:54-66`) implements the three branches.
- Text-mode closure tracks `lastProgressPhase` from percent/phase progress and feeds `onEvent` for `worker-silent` (`:274-300`). Structured formats omit both callbacks.
- Failure path still prints cause / last file / stderr tail in text and structured metadata in json/toon (`:312-337`).
- Task module still announces `file-activity` and forwards other events as JSON-serializable progress (`graph-index-task.ts`; covered by task unit test for JSON serializability).

Interpretation note: spec MAY use `file-activity` to enrich detail; design non-goal is “No enrichment of worker-silent IPC payloads with phase” and parent uses progress phase + event.item. Code matches design; MAY is unused — not a violation.

### Requirement: Import diagnostics presentation — **supported**

Spec: text compact summary (total excluding externals, reasons, samples, external notes, adapter notes, incremental scoping); no exit-code change; MAY omit when total=0 and no notes; json/toon emit full object without CLI prose.

Code:

- `shouldRenderImportDiagnostics` (`:73-78`) gates on `total > 0 || externalPackageImports > 0 || adaptersWithoutPackageResolution.length > 0`.
- `formatImportDiagnosticsText` (`:86-120`) renders those fields; always includes incremental note when section renders.
- `formatTextIndexResult` appends the section (`:489-491`).
- Structured path: `output(result, fmt)` with no rewrite (`:309-310`).

Content obligations match. Numbered list order in the spec places external packages after samples; design + code print external packages before `byReason`/`samples`. Treated as content checklist vs display order (see Discrepancies).

### Requirement: CLI reference documentation — **supported**

`docs/cli/cli-reference.md` under `## graph` / `### graph index` documents:

- Phase-aware silence (Analyzing files / Resolving imports vs Indexing specs / Bulk loading) — ~1277-1283
- `importDiagnostics` text summary + structured object exposure — ~1284-1288
- Failure causes list — ~1289-1291
- Flags, bootstrap, exclude/size config, replace semantics, examples — surrounding section
- Other subcommands including `why` — present

Docs test asserts key substrings (`graph-index.spec.ts:642-651`).

### Global spot-check (architecture / conventions / testing / docs) — **no new violation found**

- Imports graph capabilities via `@specd/sdk` only; no `@specd/code-graph` dependency in CLI package for this surface.
- Presentation helpers are documented exports with JSDoc; logic stays in CLI presentation layer.
- Tests live next to command under `packages/cli/test/commands/`.
- Public behaviour documented in `docs/cli/cli-reference.md` as required by the delta.

## Discrepancies

### 1. Missing dedicated test for structured-mode silence suppression — **minor** (coverage-gap)

- **Spec/verify:** Scenario “Structured modes do not print warnings” (kept under Worker diagnostics presentation).
- **Code interpretation:** Compliant — `onProgress`/`onEvent` are only registered when `fmt === 'text'`, so `worker-silent` cannot write stderr in json/toon.
- **Test interpretation:** No assertion runs json/toon and confirms absence of `onEvent` wiring or silence warnings. Pre-existing scenario retained by this change’s verify delta; tasks did not add an explicit structured-silence test.
- **Neither side “wrong”:** Implementation satisfies the contract; evidence of the scenario is structural rather than behavioural.

### 2. Spec numbered-list order vs design/code field order for import text — **info** (spec-ambiguity)

- **Spec interpretation:** Numbered steps 1–6 could be read as required display order (total → reasons → samples → external → adapters → incremental note).
- **Design/code interpretation:** Design snippet and `formatImportDiagnosticsText` print external packages immediately after the heading, before reasons/samples. All six content obligations are present.
- **Recommendation:** Treat as non-normative ordering unless product wants strict order; optionally align spec wording to “include” rather than implied sequence, or reorder code to match the numbered list.

### 3. Commander `--help` JSON schema omits `importDiagnostics` — **info** (baseline-debt / local consistency)

- **Spec:** CLI reference obligation targets `docs/cli/cli-reference.md` (satisfied).
- **Code:** `registerGraphIndex` `addHelpText` schema block (`index-graph.ts:180-207`) still omits `importDiagnostics` (and already omitted several other result fields). Same file was edited for presentation.
- **Interpretation:** Not a change-violation of the documented requirement; optional follow-up to keep in-command help schema honest.

### 4. Text heading “unresolved package import(s)” vs spec “unresolved-import failure total” — **info**

- Spec asks to state the failure total from `importDiagnostics.total` (externals excluded).
- Design/code label: `import diagnostics: N unresolved package import(s)`.
- Semantically consistent if `total` is package-import failures; wording is slightly narrower than the spec phrase. Docs use “unresolved failure total (excluding external `package-unknown` imports)”, which matches the data contract better than the CLI label.

No **critical** or **major** change-violations found for the three delta requirements.

## Test Coverage

| Changed scenario                                          | Coverage                             | Evidence                                                                |
| --------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| Silent worker during file processing blames file          | covered                              | `graph-index.spec.ts:511-528`                                           |
| Silent worker outside file processing does not blame file | covered                              | `:530-549`                                                              |
| Structured modes do not print warnings                    | partial / missing behavioural assert | Structural only; no json/toon silence test                              |
| Native crash prints cause/context                         | covered                              | `:653-673` (text failure diagnostics)                                   |
| Structured failure output carries cause                   | covered                              | `:675-719`                                                              |
| Events cross worker boundary as JSON                      | covered                              | `graph-index-task.spec.ts` JSON serializability                         |
| (Requirement-only) no progress phase known                | covered (beyond verify)              | `:551-567`                                                              |
| Text mode summarises import diagnostics                   | covered                              | `:569-605` (exit 0 asserted)                                            |
| Empty import diagnostics omit section                     | covered                              | `:607-613`                                                              |
| Structured modes expose full `importDiagnostics`          | covered (json)                       | `:615-640`; toon not separately asserted (scenario is json **or** toon) |
| Import diagnostics + phase-aware silence documented       | covered                              | `:642-651` + docs body                                                  |

## Missing Tests

1. **minor** — Explicit json/toon run asserting `onEvent` is undefined / no `worker-silent` stderr (verify: Structured modes do not print warnings).
2. **info** — File-processing phase with `item: null` (should not blame a file or suggest exclude/size); requirement branch exists, no dedicated test.
3. **info** — Section render when `total === 0` but only `externalPackageImports > 0` or only adapters notes (gate logic untested at edges).
4. **info** — Direct unit asserts on exported helpers (`isFileProcessingPhase`, `formatWorkerSilentWarning`, `formatImportDiagnosticsText`); currently only exercised via command registration tests (acceptable given design).

## Spec Dependency Consistency

Declared dependencies (`cli:entrypoint`, `core:config`, SDK index/host, isolated worker, config-loader) are not contradicted by these presentation edits:

- Exit codes for success with diagnostics / import summary remain 0; worker failures remain fatal path (code 3).
- No CLI ownership of lock/subprocess; still `runIsolatedGraphIndex` from SDK.
- No invention of structured summaries; json/toon pass through `importDiagnostics`.
- Docs dependency on `cli-reference.md` updated consistently with the delta’s new bullets.

No cross-spec conflict found between phase-aware silence / import text presentation and resolution-diagnostics (separate `diagnostics` warning block still printed independently at `:435-440`).

## Summary counts

| Metric                             | Count                          |
| ---------------------------------- | ------------------------------ |
| Requirements checked (delta focus) | 3                              |
| Compliant requirements             | 3                              |
| Discrepancies (incl. info)         | 4                              |
| Change-violations (critical/major) | 0                              |
| Missing / partial tests called out | 4 (1 minor actionable; 3 info) |
| Global spot-check violations       | 0                              |

**Verdict:** Implementation and docs for `cli:graph-index` satisfy the three change deltas. Remaining issues are coverage gaps and minor wording/order/help-schema consistency notes, not behavioural contract breaks.
