# Proposal: cli-graph-index-import-diagnostics

## Motivation

`IndexResult.importDiagnostics` already summarises unresolved package imports after indexing, but `specd graph index` never shows it, so operators cannot see why package resolution failed. Separately, `worker-silent` warnings blame the last announced file even when the indexer has moved on to a non-file phase (for example specs), which sends users after the wrong remediation.

## Current behaviour

- The indexer returns `importDiagnostics` (`total`, `byReason`, `samples`, `externalPackageImports`, `adaptersWithoutPackageResolution`), but CLI text/json/toon output omits it.
- Incremental runs only recount reprocessed files; that scoping is easy to misread if diagnostics appear without an explicit note.
- On `worker-silent`, text mode warns about the last announced file and suggests `graph.excludePaths` / lower `graph.maxFileBytes`, as required by the current `cli:graph-index` contract — even when silence happens during specs or another non-file phase.

## Proposed solution

1. **Import diagnostics in CLI output** — After a successful index, render `importDiagnostics` in text as a compact summary (totals, reasons, bounded samples, external-package and adapter notes) and expose the full object in json/toon. State clearly that incremental runs count only files reprocessed in that run. Keep `package-unknown` out of the failure total, matching the result model.
2. **Phase-aware silence warnings** — When rendering `worker-silent`, attribute a slow file and suggest exclude/size remedies only while the current indexing phase is file processing. Outside that phase, warn about silence against the active phase (or without a file blame), not the stale last file.

Minimal surface: CLI presentation around the existing `RunIndexProjectGraphResult` / progress events. Prefer using the last progress `phase` already delivered to the CLI; deepen into worker-event payload changes only if design proves phase is unavailable at warning time.

## Specs affected

### New specs

- none

### Modified specs

- `cli:graph-index`: add output requirements for `importDiagnostics` (text summary + structured full object, incremental-run scoping note, `package-unknown` not counted as failure); revise the `worker-silent` requirement so file blame and `excludePaths` / `maxFileBytes` hints apply only during file-processing phases.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- Primary touch: `packages/cli/src/commands/graph/index-graph.ts` (result rendering) and related progress/`worker-silent` handling in the graph-index CLI path (`packages/cli/src/graph-index-task.ts` and its callers).
- Blast radius for `cli:src/graph-index-task.ts` is MEDIUM (dependents include `index-graph.ts`, `program.ts`, `index.ts`); tests already concentrated in `cli:test/commands/graph-index.spec.ts` and `cli:test/graph-index-task.spec.ts`.
- Domain type `IndexResult.importDiagnostics` / `ImportDiagnosticSummary` in `@specd/code-graph` stays as-is unless design discovers a missing field for phase-aware silence.
- Docs that describe `graph index` text output may need a short update under the existing CLI reference obligation in `cli:graph-index`.

## Technical context

- Follow-up to cross-workspace package import work: diagnostics already exist on the result; this change makes them visible.
- Agreed 2026-12-09: include phase-aware `worker-silent` messaging in this same change; review artifacts one at a time starting with proposal.
- Default scope remains `cli:graph-index` only. CLI already receives progress with a `phase` string alongside typed events; first design path is to gate file-blame warnings on that phase. Expand to code-graph/SDK event enrichment only if that proves insufficient.
- `package-unknown` stays informational (external packages), not part of the unresolved-failure count.

## Open questions

- none
