# Tasks: cli-graph-index-import-diagnostics

## 1. Phase-aware worker-silent warnings

- [x] 1.1 Add file-processing phase gate helper
      `packages/cli/src/commands/graph/index-graph.ts`: `isFileProcessingPhase` — detect when silence may still be a source-file stall
      Approach: allow-list prefixes `Analyzing files` and `Resolving imports`, including `"${prefix} — "` / `"${prefix} - "` detail suffixes; undefined/empty → false
      (Req: Worker diagnostics presentation)

- [x] 1.2 Add worker-silent warning formatter
      `packages/cli/src/commands/graph/index-graph.ts`: `formatWorkerSilentWarning` — build stderr text from event + last phase
      Approach: file-processing + non-null item → current file+exclude/size wording; known non-file phase → name phase without exclude/size hints; else duration-only
      (Req: Worker diagnostics presentation)

- [x] 1.3 Track last progress phase in text-mode callbacks
      `packages/cli/src/commands/graph/index-graph.ts`: `graph index` action `onProgress`/`onEvent` — close over `lastProgressPhase` and use the formatter on `worker-silent`
      Approach: on percent/phase progress updates store `progress.phase`; on `worker-silent` write `formatWorkerSilentWarning(event, lastProgressPhase)` to stderr
      (Req: Worker diagnostics presentation)

## 2. Import diagnostics text presentation

- [x] 2.1 Add import-diagnostics visibility helper
      `packages/cli/src/commands/graph/index-graph.ts`: `shouldRenderImportDiagnostics` — decide when the text section appears
      Approach: render when `total > 0` OR `externalPackageImports > 0` OR adapters list non-empty
      (Req: Import diagnostics presentation)

- [x] 2.2 Add import-diagnostics text lines helper
      `packages/cli/src/commands/graph/index-graph.ts`: `formatImportDiagnosticsText` — compact summary lines from `ImportDiagnosticSummary`
      Approach: failure total, optional external note, byReason, samples (`filePath` / specifier / optional exportedName / reason), adapters list, incremental-run note
      (Req: Import diagnostics presentation)

- [x] 2.3 Append import diagnostics in text result formatting
      `packages/cli/src/commands/graph/index-graph.ts`: `formatTextIndexResult` — append helper lines when visible
      Approach: leave json/toon as full `output(result, fmt)`; do not change exit behaviour
      (Req: Import diagnostics presentation; Output format)

## 3. Documentation

- [x] 3.1 Document import diagnostics and phase-aware silence under graph index
      `docs/cli/cli-reference.md`: `### graph index` — add the two presentation behaviours
      Approach: describe text summary fields + structured object passthrough; file blame/exclude hints only during file-processing phases
      (Req: CLI reference documentation)

## 4. Tests

- [x] 4.1 Update worker-silent file-phase test
      `packages/cli/test/commands/graph-index.spec.ts` — establish file-processing progress before `worker-silent`
      Approach: call `onProgress` with `Analyzing files` (or detail suffix) then assert existing file+exclude/size warning
      (Req: Worker diagnostics presentation, scenario: silent worker during file processing)

- [x] 4.2 Add worker-silent non-file-phase test
      `packages/cli/test/commands/graph-index.spec.ts` — progress `Indexing specs` then stale-item `worker-silent`
      Approach: assert phase named in stderr; no file-as-cause wording; no exclude/size remediation
      (Req: Worker diagnostics presentation, scenario: silent worker outside file processing)

- [x] 4.3 Add worker-silent no-phase test
      `packages/cli/test/commands/graph-index.spec.ts` — `worker-silent` with no prior progress
      Approach: duration-only warning without exclude/size hints
      (Req: Worker diagnostics presentation)

- [x] 4.4 Add import-diagnostics text rendering test
      `packages/cli/test/commands/graph-index.spec.ts` — mock result with total/reasons/samples/external
      Approach: assert stdout summary content and exit 0
      (Req: Import diagnostics presentation, scenario: text mode summarises)

- [x] 4.5 Add empty import-diagnostics omission test
      `packages/cli/test/commands/graph-index.spec.ts` — total 0, no external/adapters
      Approach: assert no `import diagnostics:` section in text output
      (Req: Import diagnostics presentation, scenario: empty omit)

- [x] 4.6 Add structured importDiagnostics passthrough test
      `packages/cli/test/commands/graph-index.spec.ts` — `--format json` or `toon`
      Approach: assert emitted payload includes full `importDiagnostics` object
      (Req: Import diagnostics presentation, scenario: structured modes)

- [x] 4.7 Confirm CLI reference coverage for new doc bullets
      `packages/cli/test/documentation-coverage.spec.ts` and/or graph-index docs assertions — update if phrase scans require the new bullets
      Approach: ensure docs task content is covered by existing documentation tests or extend them
      (Req: CLI reference documentation, scenario: import diagnostics and phase-aware silence are documented)

## 5. Manual verification

- [x] 5.1 Smoke text and structured index output locally
      Run `node packages/cli/dist/index.js graph index --format text` and `--format toon` after build
      Approach: confirm optional import-diagnostics block / object presence; if a long silence occurs after specs progress, warning must name that phase
      (Req: Import diagnostics presentation; Worker diagnostics presentation)

## 6. Compliance follow-up (post-verify audit)

- [x] 6.1 Reorder import-diagnostics text and use failure wording
      `packages/cli/src/commands/graph/index-graph.ts`: `formatImportDiagnosticsText` — heading `unresolved import failure(s)`; order reasons → samples → external → adapters → incremental note
      Approach: match the numbered display order in Import diagnostics presentation
      (Req: Import diagnostics presentation)

- [x] 6.2 Add importDiagnostics to Commander after-help schema
      `packages/cli/src/commands/graph/index-graph.ts`: `registerGraphIndex` `.addHelpText` — list `importDiagnostics` in the JSON/TOON schema block
      Approach: add one field line next to `diagnostics`
      (Req: Import diagnostics presentation)

- [x] 6.3 Add structured-mode silence suppression test
      `packages/cli/test/commands/graph-index.spec.ts` — `--format json` run asserts `onEvent` undefined and no silence stderr
      Approach: do not register callbacks in structured modes; prove behavioural absence of warnings
      (Req: Worker diagnostics presentation, scenario: Structured modes do not print warnings)

- [x] 6.4 Add null-item file-phase silence test
      `packages/cli/test/commands/graph-index.spec.ts` — file-processing progress + `item: null`
      Approach: duration-only warning; no exclude/size remediation
      (Req: Worker diagnostics presentation)

- [x] 6.5 Add informational-only import-diagnostics test
      `packages/cli/test/commands/graph-index.spec.ts` — `total === 0` with `externalPackageImports > 0`
      Approach: section still rendered with external note
      (Req: Import diagnostics presentation)

- [x] 6.6 Update import-diagnostics text assertions for order and wording
      `packages/cli/test/commands/graph-index.spec.ts` — existing text summary test
      Approach: assert `unresolved import failure(s)` and relative order of reasons/samples/external
      (Req: Import diagnostics presentation)

- [x] 6.7 Add help-schema assertion for importDiagnostics
      `packages/cli/test/commands/graph-index.spec.ts` — inspect Commander help / after-help text
      Approach: assert `importDiagnostics` appears in the schema help block
      (Req: Import diagnostics presentation)
