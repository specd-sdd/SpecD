# Graph Index

## Purpose

Without an up-to-date code graph, all graph-based queries return stale or empty results. The `specd graph index` command indexes the current workspace into the code graph, reporting what was discovered, indexed, skipped, and removed so users and agents can verify completeness.

## Requirements

### Requirement: Command signature

```text
specd graph index [--force] [--exclude-path <pattern>...] [--config <path> | --path <path>] [--format text|json|toon]
```

- `--force` is optional and requests a full logical reindex: indexed contents are
  cleared and every selected input is reprocessed.
- If a typed recoverable storage-open failure occurs, `--force` also authorizes the
  SDK use case to recreate closed storage and retry once; it does not authorize
  deletion for ordinary open failures.
- `--exclude-path <pattern>` is optional and repeatable. Each pattern is gitignore-syntax and relative to the project root, like every path in `specd.yaml`; it is added to the global exclusion layer and cannot be negated by workspace `excludePaths`. Each value is one whole pattern and is never split on commas, because a gitignore pattern can contain commas (for example `{a,b}/**`); several patterns are given by repeating the option or listing them after it.
- `--config <path>` and `--path <path>` remain mutually exclusive.
- `--format text|json|toon` defaults to text.

### Requirement: Indexing behaviour

Index execution MUST go through the high-level `runIsolatedGraphIndex` capability
imported from `@specd/sdk`. The CLI SHALL provide:

- the graph storage root resolved from the parent's effective command context;
- the URL of its trusted, packaged graph-index task module;
- JSON-serializable task input containing an explicit forced, discovered, or
  bootstrap context descriptor plus `force` and additional exclude paths;
- a progress callback that renders text-mode progress while leaving structured
  modes presentation-neutral.

The CLI MUST NOT import, acquire, inspect, assert, release, or otherwise coordinate
the graph index lock. It MUST NOT spawn or fork a graph-index process itself. Lock
acquisition, child creation, signal forwarding, IPC validation, termination
classification, and cleanup belong to the code-graph isolated worker.

The parent SHALL preserve the mode used to resolve the command context:

- an explicit `--config` SHALL produce a forced descriptor containing the selected
  config path;
- automatic project discovery SHALL produce a discovered descriptor containing the
  absolute directory from which the parent started discovery;
- `--path` or no-config fallback SHALL produce the existing bootstrap descriptor
  containing the explicit project and VCS roots.

The packaged CLI task SHALL execute inside the isolated child. It SHALL reconstruct
a host context equivalent to the parent's descriptor: forced descriptors SHALL use
`openSpecdHost({ configPath })`, discovered descriptors SHALL replay normal discovery
with `openSpecdHost({ startDir })`, and bootstrap descriptors SHALL construct the
explicit bootstrap config without discovery. A discovered descriptor MUST NOT be
converted into forced loading of its resolved root config file. After reconstruction,
the task SHALL invoke `runIndexProjectGraph(ctx, input)` exactly once.

If discovered reconstruction no longer finds a valid project configuration, the task
MUST fail through the existing worker/system-error path. It MUST NOT fall back to
bootstrap mode or substitute another project. Because an in-memory kernel cannot
cross a process boundary, the task MUST NOT claim or attempt to reuse the same kernel
object identity.

Workspace assembly, VCS resolution, spec metadata materialization, provider
lifecycle, repair handling, and `IndexProjectGraph` orchestration SHALL remain in
`runIndexProjectGraph` inside `@specd/sdk`; the CLI task MUST NOT reproduce them.

Production execution SHALL always use the process-isolated worker. CLI-specific
`SPECD_GRAPH_INDEX_WORKER` and `SPECD_GRAPH_INDEX_NO_WORKER` execution branches are
not part of the target command behaviour. Tests SHALL use explicit worker/task seams
without changing the production path.

The parent CLI SHALL receive typed progress, result, and failure outcomes from the
high-level worker. It SHALL render the successful `RunIndexProjectGraphResult` using
the existing text, JSON, or TOON contract. Per-file indexing errors remain a
successful result; busy, fork, task, protocol, abnormal-exit, signal, provider, and
other infrastructure failures SHALL follow the command's existing system-error path.

### Requirement: Output format

In `text` mode (default), the output is a summary block:

```text
Indexed 387 file(s) in 1234ms
  discovered: 459
  documents:  18
  skipped:    72
  removed:    0
  specs:      122
  errors:     3
    path/to/file.ts: error message
```

The first line shows `filesIndexed` and `duration`. The indented lines show `filesDiscovered`, `documentsIndexed`, `filesSkipped`, `filesRemoved`, `specsIndexed`, and error count. When errors are present, each error is listed below with its file path and message, indented further.

When the result includes per-workspace breakdowns, text mode also lists each workspace with discovered, indexed, document, skipped, and removed counts.

In `json` or `toon` mode, the full `IndexResult` object is output as-is, including `documentsIndexed` and the per-workspace `documentsIndexed` breakdown.

### Requirement: Size-skip summary and hint

When the result reports `filesSkippedForSize` greater than zero, `text` mode SHALL append to the summary block a section that:

1. states the number of files skipped because they exceed `graph.maxFileBytes` and the limit that was applied;
2. lists the largest skipped files from `largestSkippedForSize`, at most ten, each with its project-relative path and a human-readable size, followed by a line stating how many more were skipped when the total exceeds ten (the total is always shown);
3. prints a `graph.largeFilePaths` snippet in YAML, ready to paste into `specd.yaml`, containing the listed files with project-root-relative paths, escaping any character that gitignore syntax treats specially, so that the same snippet is valid for every workspace;
4. mentions that `graph.maxFileBytes` can be raised and that `0` disables the limit;
5. states that large files cost roughly 3 KB of memory per source byte while they are analysed.

When the result reports `sizeExemptAnalysed` entries, `text` mode SHALL list them separately with their sizes, so that the user can see which exempt files were analysed.

The section MUST NOT appear when no file was skipped for size and no exempt file exceeded the limit, so the output of runs without those conditions is unchanged. In `json` and `toon` mode the data is output as part of the `IndexResult` and no hint text is added. The command MUST NOT modify `specd.yaml`.

### Requirement: Workspace overlap warning

When the result reports workspace overlaps (`workspaceOverlapCount` greater than zero, with the bounded list `workspaceOverlaps`), `text` mode SHALL print a warning section stating how many physical files are owned by more than one workspace, listing at most ten (project-relative path and owning workspaces) followed by a line with the remaining count, and hinting that the `excludePaths` or `allowedPaths` of the workspaces probably do not partition the files and that `specd graph why <path>` explains each case.

The section MUST NOT appear when there are no overlaps, and the exit status is unchanged. In `json` and `toon` mode `workspaceOverlaps` and `workspaceOverlapCount` are output as part of the `IndexResult` with no hint text.

### Requirement: Worker diagnostics presentation

In `text` mode the CLI SHALL render the typed events it receives from the SDK without altering the structured modes.

When a `worker-silent` event arrives, the CLI SHALL print a warning to standard error that states the silent duration and SHALL use the most recent progress phase known to the parent CLI to decide how to attribute the stall:

- While the current phase is still file processing (for example analysing or resolving source files), and the event carries a last announced item, the warning SHALL name that item and MAY suggest `graph.excludePaths` or a lower `graph.maxFileBytes` for that file. The most recent `file-activity` event MAY be used to enrich the progress detail.
- When the current phase is not file processing (for example discovering or indexing specs, bulk loading, or a completed phase), the warning MUST name the current phase instead of blaming the last announced file, and MUST NOT suggest `graph.excludePaths` or `graph.maxFileBytes` as if a source file were the stall cause.
- When no progress phase is known yet, the warning SHALL report the silent duration without file-specific remediation hints.

When the isolated run fails, `text` mode SHALL print the failure cause (`start-failed`, `task-contract`, `task-error`, `protocol`, `cancelled`, `native-crash`, `resource-limit`, or `exited`), the last announced file, and the captured standard error tail. The exit code behaviour of Requirement: Error cases is unchanged. In `json` and `toon` mode the cause and diagnostics are output as structured data and no sentences are generated by the CLI.

The CLI task module MUST pass the typed events across the worker boundary as JSON-serializable values and MUST NOT introduce its own message formats.

### Requirement: Resolution diagnostics presentation

In `text` mode the CLI SHALL print the entries of `diagnostics` after the result as warnings (one line per entry, with the path and the message), under a heading that states that the run finished with that number of diagnostics. They MUST NOT be printed as errors and MUST NOT change the exit code. `errors` keeps its presentation and exit-code behaviour. The structured modes expose `diagnostics` unchanged next to `errors`.

### Requirement: Import diagnostics presentation

When a successful index result includes `importDiagnostics`, `text` mode SHALL append a compact summary whose lines appear in this order:

1. a heading that states the unresolved-import failure total from `importDiagnostics.total` using the phrase `unresolved import failure(s)` (external package imports MUST NOT be included in that total);
2. each reason present in `importDiagnostics.byReason` with its count;
3. the bounded `importDiagnostics.samples` (at most the sample limit already present on the result), each with enough identity to locate the importing file and unresolved target;
4. `importDiagnostics.externalPackageImports` when greater than zero, as informational external dependencies rather than failures;
5. `importDiagnostics.adaptersWithoutPackageResolution` when non-empty, as informational adapter capability notes rather than unresolved imports;
6. a note that on an incremental run these counts cover only the files reprocessed in that run.

The section MUST NOT change the exit code. When `importDiagnostics.total` is zero and there are no external-package or adapter notes to report, `text` mode MAY omit the section. When `total` is zero but external-package or adapter notes exist, `text` mode SHALL still render the section with those notes.

In `json` and `toon` mode the full `importDiagnostics` object MUST be present on the emitted `IndexResult` (or equivalent successful payload) without CLI rewriting. Structured modes MUST NOT invent a separate text summary. The command's JSON/TOON help schema (Commander after-help) MUST list `importDiagnostics` among the result fields.

### Requirement: Forced indexing result completeness

A successful `graph index --force` result SHALL identify the run as a forced full logical reindex in text, JSON, and TOON output. Structured output MUST retain the stable full-rebuild flag and reason together with discovered, indexed, unsupported, excluded, skipped, coverage, and error counts.

Inputs reconsidered by a forced run MUST NOT be reported as hash-matched incremental skips. Any input that does not produce a file or document node SHALL instead appear under its actual exclusion, unsupported-language, parse-failure, partial, or per-input error classification.

The CLI SHALL render the result returned by the SDK orchestration and MUST NOT infer successful reconstruction merely from process exit code or an updated index timestamp.

### Requirement: Error cases

If the provider cannot be opened or indexing fails due to an infrastructure error (I/O, database), the command exits with code 3.

If the shared graph indexing lock cannot be acquired because another indexing run is in progress, the command exits with code 3 after printing a user-facing retry-later message.

Per-file indexing errors (parse failures, unsupported syntax) do not cause a non-zero exit — they are reported in the `errors` array of `IndexResult` and the command exits with code 0.

### Requirement: CLI reference documentation

The `specd graph` command group SHALL be fully documented in `docs/cli/graph.md`. The reference MUST cover all six subcommands: `index`, `search`, `hotspots`, `stats`, `impact`, and `why`.

For `graph index`, the documentation MUST include:

- Full command signature with all flags
- Description of `--exclude-path` flag: repeatable, gitignore-syntax, project-relative, merges into the global exclusion layer on top of config's `graph.excludePaths`
- Description of `--config` and `--path` behavior, including that they are mutually exclusive
- Description of bootstrap mode and no-config fallback as setup/bootstrap mechanisms rather than the normal configured mode
- Description of `graph.excludePaths` and `graph.respectGitignore` workspace config fields and their effect on indexing
- Description of the project-relative interpretation of every graph path and pattern at project and workspace level, of the non-overridable global exclusion layer, and a pointer to `graph why` for diagnosing a path
- Description of `graph.maxFileBytes` and `graph.largeFilePaths` (project and workspace scope, the 256 KiB default, `0` disabling the limit, how workspace values combine with the project ones) and of the size-skip summary and hint
- Description of the failure causes and diagnostics printed by `graph index`
- Description of text-mode `importDiagnostics` presentation (failure total excluding external packages, reasons, samples, external-package and adapter notes, incremental-run scoping) and that structured modes expose the full object
- Description of phase-aware `worker-silent` warnings: file blame and exclude/size hints only while file processing is the current phase
- Description of the `Resolving spec coverage` progress phase, total and unique symbol-reference counts, duration, and committed-reader incremental behavior.
- The built-in default exclusion list (applied when `graph.excludePaths` is not configured)
- Replace semantics: specifying `graph.excludePaths` replaces built-in defaults
- Example showing how to re-include a subdirectory of an otherwise-excluded dir using negation, with project-relative patterns
- Example showing how to index a specific large file by listing it in `graph.largeFilePaths`

For each other subcommand (`search`, `hotspots`, `stats`, `impact`, `why`), the documentation MUST include: command signature, flag descriptions, at least one usage example, and the graph CLI context model (`--config`, `--path`, bootstrap-only fallback semantics) when the command supports those flags.

### Requirement: Visible incompatibility repair

`graph index` SHALL be the supported user repair path for backend schema or graph-derivation incompatibility. It SHALL delegate repair through `runIndexProjectGraph` and MUST NOT delete backend files itself.

Text output SHALL state when a destructive full rebuild occurred and why. JSON and TOON SHALL expose the same stable rebuild flag and reason. Per-file coverage/error counts SHALL remain visible after repair.

### Requirement: Coverage resolution telemetry presentation

Text mode SHALL render the indexer's `Resolving spec coverage` progress before bulk loading, including completed eligible unique requests and their total. The result summary SHALL display `specCoverageResolution` duration, total symbol references and unique eligible resolution requests. JSON and TOON SHALL expose the same additive metric fields through `IndexResult.phaseMetrics` and remain progress-free. Existing phase metrics, counts, diagnostics and exit behavior SHALL remain intact. A worker-silent warning during the coverage phase SHALL attribute the wait to that phase without naming a previously processed file or recommending file exclusions.

## Constraints

- Index execution orchestration lives in `@specd/sdk`; the CLI does not assemble
  workspace targets, VCS refs, spec metadata collaborators, or
  `IndexProjectGraph` inputs inline.
- Lock ownership, process supervision, the worker entrypoint, IPC, signals, and
  cleanup live in `@specd/code-graph` behind the high-level worker API.
- CLI MUST import graph platform capabilities through `@specd/sdk` and MUST NOT
  declare or import `@specd/code-graph` directly.
- CLI MUST NOT expose task-module selection as a command option; its task module is
  trusted, packaged, and version-affine with the installed CLI.
- Production indexing always crosses the code-graph child-process boundary; test
  seams do not create a user-visible no-worker mode.
- `--force` and additional exclude paths are forwarded through serializable task
  input to `runIndexProjectGraph`.
- A non-forced command, and a forced command with any non-recoverable open error,
  preserves the typed open error and MUST NOT delete graph storage.
- Worker and provider failures are rendered through the existing CLI typed error
  and exit contract; the graph runtime does not render CLI output or call host
  `process.exit()`.
- Successful output preserves all existing index result, per-workspace, phase,
  rebuild, coverage, and per-file error fields.

## Examples

```
$ specd graph index
Indexed 387 file(s) in 1234ms
  discovered: 459
  documents:  18
  skipped:    72
  removed:    0
  specs:      122
  errors:     0
  workspaces:
    core:    300 discovered, 250 indexed, 12 documents, 50 skipped, 0 removed
    cli:     159 discovered, 137 indexed, 6 documents, 22 skipped, 0 removed

$ specd graph index --force
Indexed 459 file(s) in 2100ms
  discovered: 459
  documents:  18
  skipped:    0
  removed:    312
  specs:      122
  errors:     0

$ specd graph index --format json
{"filesDiscovered":459,"filesIndexed":387,"documentsIndexed":18,...,"workspaces":[{"name":"core",...},{"name":"cli",...}]}
```

## Spec Dependencies

- [`cli:entrypoint`](../entrypoint/spec.md) — config discovery, exit codes, output
  conventions, and the delivery-host SDK boundary
- [`core:config`](../../core/config/spec.md) — configured operation, explicit config
  path handling, and bootstrap-mode relationship
- [`core:list-workspaces`](../../core/list-workspaces/spec.md) — centralized project
  orchestration through SDK
- [`sdk:run-index-project-graph`](../../sdk/run-index-project-graph/spec.md) — index
  execution orchestration performed by the injected CLI task
- [`sdk:host-context`](../../sdk/host-context/spec.md) — equivalent SDK host context
  reconstruction inside the child
- `code-graph:isolated-index-worker` — lock-aware process isolation and injected task
  execution consumed through SDK
- `core:config-loader` — forced and start-directory discovery semantics replayed by
  the packaged child task
