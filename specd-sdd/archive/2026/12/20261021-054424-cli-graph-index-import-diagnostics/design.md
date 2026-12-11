# Design: cli-graph-index-import-diagnostics

## Non-goals

- No changes to how `ImportDiagnosticSummary` is computed inside `@specd/code-graph`.
- No SDK/MCP presentation surfaces in this change.
- No enrichment of `worker-silent` IPC payloads with phase; the parent CLI already receives progress phases.
- No exit-code changes for unresolved imports or silence warnings.

## Affected areas

### `packages/cli/src/commands/graph/index-graph.ts`

- **`formatTextIndexResult(result: RunIndexProjectGraphResult): string`**
  - After the existing diagnostics / size-skip / overlap / size-exempt blocks, append an import-diagnostics block when `shouldRenderImportDiagnostics(result.importDiagnostics)` is true.
  - Render **in this order**:
    1. heading with phrase `unresolved import failure(s)` and `importDiagnostics.total`
    2. each `byReason` entry as `reason: count`
    3. each sample as `filePath` + specifier (+ optional `exportedName`) + `reason`
    4. `externalPackageImports` when `> 0` as informational
    5. `adaptersWithoutPackageResolution` when non-empty as informational
    6. one line stating incremental runs count only files reprocessed in that run
  - Do not alter json/toon paths: they already `output(result, fmt)` the full payload.

- **`registerGraphIndex` Commander after-help JSON/TOON schema**
  - Add `importDiagnostics` to the documented result fields block (alongside `diagnostics`, `coverage`, etc.).

- **Text-mode `onProgress` / `onEvent` wiring inside the `graph index` action**
  - Keep a mutable `let lastProgressPhase: string | undefined` closed over by both callbacks.
  - In `onProgress`, when the progress value has `percent`/`phase` (not an `event` wrapper), assign `lastProgressPhase = progress.phase` before writing the progress line.
  - In `onEvent` for `worker-silent`, call a new helper to format the warning from `(event, lastProgressPhase)` instead of always blaming `event.item`.

- **New helpers in the same file** (exported only if tests need them; otherwise module-local):
  - `isFileProcessingPhase(phase: string | undefined): boolean`
  - `formatWorkerSilentWarning(event: { item: string | null; silentForMs: number }, phase: string | undefined): string`
  - `shouldRenderImportDiagnostics(summary: ImportDiagnosticSummary): boolean`
  - `formatImportDiagnosticsText(summary: ImportDiagnosticSummary): string[]`

Impact: dependents of `index-graph.ts` are MEDIUM (`program.ts`, `index.ts`). Primary test surface: `packages/cli/test/commands/graph-index.spec.ts`. Backwards compatible for structured modes; text output gains additive sections/warnings only.

### `packages/cli/test/commands/graph-index.spec.ts`

- Update the existing `worker-silent` test to establish a file-processing progress phase before the event, preserving the current file-blame assertion.
- Add a test that sets last progress to a non-file phase (e.g. `Indexing specs`) then fires `worker-silent` with a stale item; assert phase-named warning and absence of exclude/size hints.
- Add text/json (or toon) coverage for `importDiagnostics` rendering and omission when empty.

### `docs/cli/cli-reference.md`

- Under `### graph index`, document:
  - text-mode `importDiagnostics` summary fields and incremental-run scoping; structured modes expose the object on the result
  - phase-aware `worker-silent` warnings (file blame + exclude/size hints only during file-processing phases)

## New constructs

### Phase gate

```ts
/** Progress phase prefixes that mean a source file may still be the stall cause. */
const FILE_PROCESSING_PHASE_PREFIXES = ['Analyzing files', 'Resolving imports'] as const

/**
 * Returns true when the latest progress phase indicates active source-file work.
 * Progress strings may include a detail suffix (`"${phase} — ${detail}"`).
 */
function isFileProcessingPhase(phase: string | undefined): boolean {
  if (phase === undefined || phase === '') return false
  return FILE_PROCESSING_PHASE_PREFIXES.some(
    (prefix) =>
      phase === prefix || phase.startsWith(`${prefix} — `) || phase.startsWith(`${prefix} - `),
  )
}
```

### Worker-silent warning formatter

```ts
function formatWorkerSilentWarning(
  event: { readonly item: string | null; readonly silentForMs: number },
  phase: string | undefined,
): string {
  const seconds = Math.round(event.silentForMs / 1000)
  if (isFileProcessingPhase(phase) && event.item !== null) {
    return `\nwarning: no progress for ${String(seconds)}s while processing ${event.item}. If that file is not needed, add it to graph.excludePaths or lower graph.maxFileBytes.\n`
  }
  if (phase !== undefined && phase !== '') {
    return `\nwarning: no progress for ${String(seconds)}s during ${phase}.\n`
  }
  return `\nwarning: no progress for ${String(seconds)}s.\n`
}
```

### Import-diagnostics text helpers

```ts
function shouldRenderImportDiagnostics(summary: ImportDiagnosticSummary): boolean {
  return (
    summary.total > 0 ||
    summary.externalPackageImports > 0 ||
    summary.adaptersWithoutPackageResolution.length > 0
  )
}

function formatImportDiagnosticsText(summary: ImportDiagnosticSummary): string[] {
  const lines: string[] = [
    `  import diagnostics: ${String(summary.total)} unresolved import failure(s)`,
  ]
  const reasons = Object.entries(summary.byReason)
  if (reasons.length > 0) {
    lines.push('    by reason:')
    for (const [reason, count] of reasons) {
      if (count === undefined) continue
      lines.push(`      ${reason}: ${String(count)}`)
    }
  }
  if (summary.samples.length > 0) {
    lines.push('    samples:')
    for (const sample of summary.samples) {
      const exported = sample.exportedName === undefined ? '' : ` (${sample.exportedName})`
      lines.push(
        `      ${sample.filePath} imports ${JSON.stringify(sample.specifier)}${exported} [${sample.reason}]`,
      )
    }
  }
  if (summary.externalPackageImports > 0) {
    lines.push(
      `    external packages: ${String(summary.externalPackageImports)} (not counted as failures)`,
    )
  }
  if (summary.adaptersWithoutPackageResolution.length > 0) {
    lines.push(
      `    adapters without package resolution: ${summary.adaptersWithoutPackageResolution.join(', ')}`,
    )
  }
  lines.push('    note: incremental runs count only files reprocessed in this run')
  return lines
}
```

Types `ImportDiagnosticSummary` / sample fields come from the SDK-re-exported `IndexResult` already available on `RunIndexProjectGraphResult`; import the type from `@specd/sdk` if exported, otherwise use `result.importDiagnostics` structurally without a new CLI domain type.

## Data models & Contracts

### `ImportDiagnosticSummary` (existing, unchanged)

| Field                              | Type                                              | Meaning                                                           |
| ---------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| `total`                            | `number`                                          | Unresolved package imports excluding external (`package-unknown`) |
| `byReason`                         | `Partial<Record<ImportUnresolvedReason, number>>` | Exact counts; omit zero reasons                                   |
| `samples`                          | `readonly ImportDiagnostic[]`                     | Bounded samples (≤ 20 per reason upstream)                        |
| `externalPackageImports`           | `number`                                          | Informational external deps                                       |
| `adaptersWithoutPackageResolution` | `readonly string[]`                               | Informational adapter ids                                         |

### `ImportDiagnostic` sample fields used in text

| Field          | Required in text line |
| -------------- | --------------------- |
| `filePath`     | yes                   |
| `specifier`    | yes                   |
| `reason`       | yes                   |
| `exportedName` | when present          |

### Progress phase contract used for silence gating

Indexer emits base phases including `Analyzing files`, `Resolving imports`, `Discovering specs`, `Indexing specs`, `Bulk loading`, `Done`. Parent may see `"${phase} — ${detail}"`. Only `Analyzing files` and `Resolving imports` (with optional detail suffix) count as file processing for file-blame remediation.

## Approach & Execution flow

### A. Text result rendering

1. `runIsolatedGraphIndex` returns `RunIndexProjectGraphResult`.
2. Text mode calls `formatTextIndexResult(result)`.
3. Existing summary lines are built unchanged.
4. If `shouldRenderImportDiagnostics(result.importDiagnostics)`, append `formatImportDiagnosticsText(...)`.
5. Return joined lines; `output(..., 'text')` as today.
6. Json/toon: `output(result, fmt)` unchanged — `importDiagnostics` already travels on `IndexResult`.

### B. Phase-aware `worker-silent`

1. Enter text-mode callbacks with `lastProgressPhase = undefined`.
2. On each non-event progress update, store `progress.phase`.
3. On `worker-silent`, write `formatWorkerSilentWarning(event, lastProgressPhase)` to stderr.
4. Structured modes still omit `onProgress`/`onEvent` presentation callbacks (unchanged).

## Error handling & Edge cases

- Missing `importDiagnostics` cannot happen on a typed successful `IndexResult`; if a test double omits it, TypeScript prevents compilation. Runtime defensive check is unnecessary.
- `byReason` may be empty while `total === 0`; section still renders when external/adapter notes exist.
- `event.item === null` during file-processing phase: warn with duration only (no file / no exclude hint), matching the “no phase / no item” conservative path inside the file-processing branch.
- Unknown future phase strings default to non-file (phase-named warning without exclude hints) — safer than false file blame.
- Silence warnings never change exit codes.
- Import diagnostics never change exit codes.

## Key decisions

- **CLI tracks last progress phase locally** rather than extending `worker-silent` IPC.
  - Rejected: add `phase` to `GraphIndexWorkerEvent` — wider blast radius across code-graph/SDK for a presentation concern the parent already knows.
- **Allow-list file-processing prefixes** (`Analyzing files`, `Resolving imports`) instead of denylisting specs.
  - Rejected: denylist — new non-file phases would regress to false file blame.
- **Keep helpers in `index-graph.ts`** next to the only call sites.
  - Rejected: new shared module — premature for two presentation helpers.

## Trade-offs

- [New indexer phase names for file work] → Mitigation: allow-list is explicit in one helper; extend prefixes if new file phases appear.
- [Progress detail suffix formats] → Mitigation: match both `—` (current) and `-` defensively.
- [Text verbosity when many samples] → Mitigation: upstream already bounds samples; CLI prints what the result provides.

## Spec impact

- Modified: `cli:graph-index` only (Worker diagnostics, new Import diagnostics, CLI reference docs).
- Dependents of `cli:graph-index` (entrypoint consumers) remain valid; presentation additions are additive.
- No requirement changes needed in `sdk:run-index-project-graph` or `code-graph:isolated-index-worker` for the chosen approach.

## Dependency map

```mermaid
graph LR
  indexGraph["cli index-graph.ts"] --> formatText["formatTextIndexResult"]
  indexGraph --> silentFmt["formatWorkerSilentWarning"]
  formatText --> importFmt["formatImportDiagnosticsText"]
  silentFmt --> phaseGate["isFileProcessingPhase"]
  indexGraph --> sdkWorker["runIsolatedGraphIndex"]
  spec["cli:graph-index"] -. governs .-> indexGraph
  docs["docs/cli/cli-reference.md"] -. documents .-> indexGraph
```

```
┌──────────────────────┐
│ graph index action   │
│ lastProgressPhase    │──onProgress──▶ store phase
│                      │──onEvent────▶ formatWorkerSilentWarning
│                      │──success────▶ formatTextIndexResult
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ RunIndexProjectGraph │
│ Result.importDiagn…  │
└──────────────────────┘
```

## Migration / Rollback

Purely additive CLI presentation. Roll back by reverting the CLI/docs/test commits; no storage or schema migration.

## Testing

### Automated

File: `packages/cli/test/commands/graph-index.spec.ts`

1. **Worker-silent file phase** — progress `Analyzing files` (or with detail), then `worker-silent` with `item: 'slow.ts'`; stderr contains file + exclude/size hint.
2. **Worker-silent specs phase** — progress `Indexing specs`, then `worker-silent` with stale `item`; stderr contains `Indexing specs`, does not claim the file as the cause, no exclude/size hint.
3. **Worker-silent no phase** — no prior progress; duration-only warning.
4. **Worker-silent file phase, null item** — file-processing progress + `item: null`; duration-only, no exclude/size hint.
5. **Worker-silent structured suppression** — `--format json` (and/or toon): `onEvent` undefined; no stderr silence warning.
6. **Import diagnostics text** — mock with `total > 0`, reasons, samples, external > 0; heading uses `unresolved import failure(s)`; order reasons → samples → external → incremental note; exit 0.
7. **Import diagnostics omit** — `total === 0`, external 0, empty adapters; no `import diagnostics:` section.
8. **Import diagnostics informational-only** — `total === 0` with `externalPackageImports > 0`; section still renders.
9. **Import diagnostics structured** — `--format json` (or toon) includes `importDiagnostics` object unchanged.
10. **Help schema** — Commander after-help text includes `importDiagnostics`.
11. **Docs coverage** — CLI reference assertions for phase-aware silence + import diagnostics.

### Manual

```bash
node packages/cli/dist/index.js graph index --format text
# Expect optional import-diagnostics block when unresolved imports exist.

node packages/cli/dist/index.js graph index --format toon
# Expect importDiagnostics on the result object.
```

During a long index, if silence occurs after progress shows `Indexing specs`, the warning must name that phase, not the previous file.

## Open questions

- none
