# Verification: Graph Index

## Requirements

### Requirement: Command signature

#### Scenario: Minimal invocation with defaults

- **WHEN** `specd graph index` is run
- **THEN** it accepts no positional arguments
- **AND** output format defaults to text

#### Scenario: --exclude-path is project-relative and global

- **GIVEN** `graph index --exclude-path 'app/tmp/'` and a workspace `backend` with `codeRoot` `app`
- **WHEN** the index runs
- **THEN** `app/tmp/` is excluded for `backend` and in project-global discovery
- **AND** a workspace `!app/tmp/` does not re-include it

#### Scenario: --exclude-path value with a comma is one pattern

- **WHEN** `specd graph index --exclude-path '{a,b}/**'` is run
- **THEN** the task input contains the single pattern `{a,b}/**`
- **AND** it is not split into `{a` and `b}/**`

#### Scenario: Several patterns by repeating the option

- **WHEN** `specd graph index --exclude-path 'app/tmp/' --exclude-path 'dist/'` is run
- **THEN** the task input contains the two patterns `app/tmp/` and `dist/`

#### Scenario: Several patterns listed after one option

- **WHEN** `specd graph index --exclude-path 'app/tmp/' 'dist/'` is run
- **THEN** the task input contains the two patterns

### Requirement: Output format

#### Scenario: Text output shows summary including documents

- **GIVEN** indexing discovers 459 files, indexes 387, indexes 18 documents, skips 72, removes 0, indexes 122 specs, and has 0 errors in 1234ms
- **WHEN** `specd graph index` is run
- **THEN** stdout contains `Indexed 387 file(s) in 1234ms`
- **AND** stdout contains `discovered: 459`
- **AND** stdout contains `documents:  18`
- **AND** stdout contains `skipped:    72`
- **AND** stdout contains `errors:     0`

#### Scenario: Text output with errors

- **GIVEN** indexing completes with 2 per-file errors
- **WHEN** `specd graph index` is run
- **THEN** stdout shows `errors:     2`
- **AND** each error is listed below with its file path and message
- **AND** the process exits with code 0

#### Scenario: JSON output

- **GIVEN** indexing completes successfully
- **WHEN** `specd graph index --format json` is run
- **THEN** stdout is valid JSON containing `filesDiscovered`, `filesIndexed`, `documentsIndexed`, `filesSkipped`, `filesRemoved`, `specsIndexed`, `errors`, and `duration`

### Requirement: Size-skip summary and hint

#### Scenario: Text output lists the skipped files and the snippet

- **GIVEN** a result with three files skipped for size
- **WHEN** the command prints in `text` mode
- **THEN** the output states the count and the applied limit
- **AND** lists the three files with project-relative paths and human-readable sizes
- **AND** prints a `graph.largeFilePaths` YAML snippet containing those paths
- **AND** mentions raising `graph.maxFileBytes` and that `0` disables the limit
- **AND** states the memory cost of large files

#### Scenario: The list is capped at ten

- **GIVEN** a result with twenty-five files skipped for size
- **WHEN** the command prints in `text` mode
- **THEN** the ten largest are listed
- **AND** a line states that fifteen more were skipped and the total of twenty-five is shown

#### Scenario: Special characters are escaped in the snippet

- **GIVEN** a skipped file whose path contains a character that gitignore syntax treats specially
- **WHEN** the snippet is printed
- **THEN** the character is escaped so that the pattern matches only that file

#### Scenario: Exempt files that were analysed are listed separately

- **GIVEN** a result with `sizeExemptAnalysed` entries
- **WHEN** the command prints in `text` mode
- **THEN** they appear in a separate list with their sizes

#### Scenario: Output is unchanged when nothing exceeded the limit

- **GIVEN** a result without skipped or exempt oversized files
- **WHEN** the command prints in `text` mode
- **THEN** the output equals the output before this requirement

#### Scenario: Structured modes carry data and no hint

- **GIVEN** a result with skipped files
- **WHEN** the command prints in `json` or `toon` mode
- **THEN** the new result fields are present and no hint or snippet text is added

#### Scenario: The command never edits the configuration

- **GIVEN** a run that skipped files
- **WHEN** the command finishes
- **THEN** `specd.yaml` is unchanged

### Requirement: Workspace overlap warning

#### Scenario: Warning in text mode

- **GIVEN** the result reports overlap diagnostics for 3 files
- **WHEN** `graph index` renders in text mode
- **THEN** a warning section states 3 files owned by more than one workspace
- **AND** lists each path with its workspaces
- **AND** suggests `excludePaths`/`allowedPaths` and `specd graph why <path>`
- **AND** the exit status is unchanged

#### Scenario: More than ten overlaps

- **GIVEN** 14 overlap diagnostics
- **WHEN** text mode renders
- **THEN** ten are listed followed by a line stating 4 more

#### Scenario: No overlap, no section

- **GIVEN** no overlap diagnostics
- **WHEN** text mode renders
- **THEN** no overlap section appears

#### Scenario: Structured modes carry the diagnostics

- **GIVEN** overlap diagnostics
- **WHEN** `--format json` or `toon` is used
- **THEN** the diagnostics are part of the `IndexResult` and no hint text is added

### Requirement: Worker diagnostics presentation

#### Scenario: A silent worker during file processing blames the file

- **GIVEN** the parent CLI last received progress for a file-processing phase
- **AND** a `worker-silent` event naming `src/big.ts` after ten seconds
- **WHEN** the CLI renders it in `text` mode
- **THEN** a warning on standard error names the file and the duration
- **AND** suggests `graph.excludePaths` or a lower `graph.maxFileBytes`

#### Scenario: A silent worker outside file processing does not blame the last file

- **GIVEN** the parent CLI last received progress for a non-file phase such as indexing specs
- **AND** a `worker-silent` event that still carries a stale last announced file
- **WHEN** the CLI renders it in `text` mode
- **THEN** a warning on standard error names the current phase and the duration
- **AND** does not present the stale file as the stall cause
- **AND** does not suggest `graph.excludePaths` or `graph.maxFileBytes` as file remediation

#### Scenario: A silent worker during file processing with no item skips file remediation

- **GIVEN** the parent CLI last received progress for a file-processing phase
- **AND** a `worker-silent` event with `item` null
- **WHEN** the CLI renders it in `text` mode
- **THEN** the warning states the silent duration without naming a file
- **AND** does not suggest `graph.excludePaths` or `graph.maxFileBytes`

#### Scenario: Structured modes do not print warnings

- **GIVEN** a `worker-silent` event
- **WHEN** the command runs in `json` or `toon` mode
- **THEN** the standard output contains only the final result
- **AND** no `worker-silent` warning is written to standard error
- **AND** the isolated-run callbacks do not register an `onEvent` handler

#### Scenario: A native crash prints its cause and context

- **GIVEN** an isolated run that fails with cause `native-crash`
- **WHEN** the CLI prints the failure in `text` mode
- **THEN** the output shows the cause, the last announced file, and the captured standard error tail
- **AND** the exit code is the one of Requirement: Error cases

#### Scenario: Structured failure output carries the cause as data

- **GIVEN** the same failure in `json` mode
- **WHEN** the CLI prints it
- **THEN** the cause and the diagnostics are structured fields and the CLI adds no sentence

#### Scenario: Events cross the worker boundary as JSON values

- **GIVEN** the packaged task module
- **WHEN** it emits an event
- **THEN** the value is JSON-serializable and no new message format is introduced

### Requirement: Resolution diagnostics presentation

#### Scenario: Diagnostics are warnings and do not fail the run

- **GIVEN** an index result with two diagnostics and no errors
- **WHEN** `graph index` prints it in `text` mode
- **THEN** the output states that the run finished with 2 diagnostics and lists them as warnings
- **AND** the exit code is 0
- **AND** in `json` mode `diagnostics` appears next to `errors`

### Requirement: Import diagnostics presentation

#### Scenario: Text mode summarises unresolved import diagnostics

- **GIVEN** a successful index result whose `importDiagnostics` has a non-zero `total`, reasons, samples, and a positive `externalPackageImports`
- **WHEN** `graph index` renders in `text` mode
- **THEN** the heading uses `unresolved import failure(s)` with the failure total excluding external packages
- **AND** the section lists reasons, then samples, then external packages, then the incremental-run note, in that order
- **AND** the exit code remains unchanged

#### Scenario: Empty import diagnostics omit the text section

- **GIVEN** a successful result with `importDiagnostics.total` zero and no external-package or adapter notes
- **WHEN** `graph index` renders in `text` mode
- **THEN** the import-diagnostics section is omitted

#### Scenario: Informational-only import diagnostics still render

- **GIVEN** a successful result with `importDiagnostics.total` zero and a positive `externalPackageImports`
- **WHEN** `graph index` renders in `text` mode
- **THEN** the import-diagnostics section is present
- **AND** it reports the external packages as informational

#### Scenario: Structured modes expose the full importDiagnostics object

- **GIVEN** the same successful result with `importDiagnostics`
- **WHEN** the command runs in `json` or `toon` mode
- **THEN** the emitted payload includes the full `importDiagnostics` object without a CLI-invented text summary

#### Scenario: Help schema lists importDiagnostics

- **WHEN** the `graph index` Commander after-help JSON/TOON schema is inspected
- **THEN** it includes an `importDiagnostics` field

### Requirement: Forced indexing result completeness

#### Scenario: Forced structured output reports complete reconsideration

- **GIVEN** a populated healthy graph and unchanged source content
- **WHEN** `graph index --force --format toon` completes
- **THEN** output identifies a forced full logical reindex and its stable reason
- **AND** selected unchanged source inputs are not counted as hash-matched skips
- **AND** indexed, unsupported, excluded, partial, coverage, and error classifications remain visible

#### Scenario: Forced text output does not hide skipped inputs

- **GIVEN** the SDK returns a forced result containing nonzero skipped or unsupported counts
- **WHEN** the CLI renders text output
- **THEN** the full-reindex indication and the returned classification counts are visible
- **AND** exit success is not presented as evidence that every input produced a graph node

#### Scenario: CLI preserves SDK reconstruction diagnostics

- **GIVEN** SDK orchestration returns a successful result with full-rebuild metadata and per-input diagnostics
- **WHEN** the command renders text, JSON, or TOON
- **THEN** it does not recompute or discard those fields
- **AND** structured output round-trips the fields unchanged

### Requirement: Error cases

#### Scenario: Mutually exclusive context flags fail fast

- **WHEN** `specd graph index --config ./specd.yaml --path .` is run
- **THEN** stderr contains a CLI error about incompatible flags
- **AND** no graph provider is opened
- **AND** the process exits with code 1

#### Scenario: Infrastructure error exits with code 3

- **GIVEN** the provider cannot be opened (e.g. database I/O error)
- **WHEN** `specd graph index` is run
- **THEN** stderr contains a `fatal:` prefixed error message
- **AND** the process exits with code 3

#### Scenario: Lock acquisition failure exits with code 3

- **GIVEN** another process currently holds the shared graph indexing lock
- **WHEN** `specd graph index` is run
- **THEN** stderr contains a retry-later message
- **AND** the process exits with code 3

#### Scenario: Per-file errors do not cause non-zero exit

- **GIVEN** indexing encounters parse failures in some files
- **WHEN** `specd graph index` is run
- **THEN** the errors are included in the `errors` array of the output
- **AND** the process exits with code 0

### Requirement: CLI reference documentation

#### Scenario: graph section present in CLI reference

- **WHEN** `docs/cli/graph.md` is inspected
- **THEN** the graph command documentation covers `index`, `search`, `hotspots`, `stats`, `impact`, and `why` in their respective sections

#### Scenario: graph index flags documented

- **WHEN** the `### graph index` subsection is read
- **THEN** `--exclude-path`, `--force`, `--config`, `--path`, and `--format` are documented with descriptions
- **AND** project-global `graph.includePaths`, global `graph.excludePaths`, and workspace `graph.respectGitignore` / `graph.allowedPaths` behavior are explained
- **AND** the bootstrap-only nature of `--path` and no-config fallback is stated

#### Scenario: Size limit configuration is documented

- **GIVEN** the CLI reference
- **WHEN** the `graph index` documentation is read
- **THEN** it documents `graph.maxFileBytes` and `graph.largeFilePaths`, the 256 KiB default, `0` disabling the limit, and the project and workspace scope
- **AND** it includes an example that indexes a specific large file through `graph.largeFilePaths`
- **AND** it describes the size-skip summary and the failure causes

#### Scenario: Import diagnostics and phase-aware silence are documented

- **WHEN** the `graph index` documentation is read
- **THEN** text-mode `importDiagnostics` presentation and structured-object exposure are described
- **AND** phase-aware `worker-silent` warnings are described so file blame applies only during file processing

#### Scenario: Coverage phase and counts are documented

- **GIVEN** graph command documentation
- **WHEN** a reader checks graph index telemetry
- **THEN** the new coverage progress phase, metric counts and duration, and committed-reader incremental behavior are explained

### Requirement: Indexing behaviour

#### Scenario: Command delegates exactly once to the SDK isolated worker

- **WHEN** `specd graph index` executes after resolving its command context
- **THEN** it calls `runIsolatedGraphIndex` imported from `@specd/sdk` exactly once
- **AND** the call contains the resolved storage root, the packaged graph-index task
  module URL, a serializable forced, discovered, or bootstrap context descriptor,
  the index input, and an optional progress callback

#### Scenario: CLI does not own lock or subprocess mechanics

- **WHEN** the graph-index command implementation and CLI package dependencies are
  inspected
- **THEN** the command does not import or call raw lock acquisition, assertion,
  lock-path, fork, IPC, signal-forwarding, or child-cleanup helpers
- **AND** the CLI has no direct dependency or import on `@specd/code-graph`

#### Scenario: Explicit config remains forced in the child

- **GIVEN** `specd graph index --config /repo/specd.yaml` is invoked
- **AND** `/repo/specd.local.yaml` exists but is not in the explicit config's
  `extends` chain
- **WHEN** the parent constructs and the child reconstructs the task descriptor
- **THEN** the descriptor identifies forced mode with `/repo/specd.yaml`
- **AND** the child calls `openSpecdHost({ configPath: '/repo/specd.yaml' })`
- **AND** the sibling local file is not attached by discovery

#### Scenario: Automatic discovery replays local cascade in the child

- **GIVEN** the command is invoked without `--config`
- **AND** discovery from `/repo/packages/app` activates `/repo/specd.yaml` and an
  extending `/repo/specd.local.yaml` with different graph exclusions
- **WHEN** the parent constructs and the child reconstructs the task descriptor
- **THEN** the descriptor identifies discovered mode with the absolute start
  directory `/repo/packages/app`
- **AND** the child calls `openSpecdHost({ startDir: '/repo/packages/app' })`
- **AND** the child observes the same local cascade values as the parent

#### Scenario: Discovery replay does not silently substitute bootstrap

- **GIVEN** automatic discovery succeeds in the parent
- **AND** the project config is no longer discoverable when the child reconstructs
  the context
- **WHEN** the packaged task opens the discovered descriptor
- **THEN** task execution fails through the worker/system-error path
- **AND** the child does not create a bootstrap context or select another project

#### Scenario: Packaged task invokes SDK indexing once

- **GIVEN** the isolated child loads the trusted packaged CLI task module
- **WHEN** the task reconstructs a valid forced, discovered, or bootstrap context
- **THEN** it calls `runIndexProjectGraph(ctx, input)` exactly once
- **AND** it returns the resulting `IndexResult` without CLI presentation fields

#### Scenario: Bootstrap context remains explicit

- **GIVEN** graph index was resolved through `--path` or the no-config bootstrap
  fallback
- **WHEN** the parent serializes and the child reconstructs the bootstrap descriptor
- **THEN** the descriptor retains the explicit bootstrap root and graph configuration
- **AND** the child does not discover or substitute a configured project implicitly

#### Scenario: Index options cross the process boundary unchanged

- **GIVEN** `--force` and one or more `--exclude-path` values were supplied
- **WHEN** the command constructs the worker task input
- **THEN** force and exclusion values reach `runIndexProjectGraph` unchanged

#### Scenario: Text progress is rendered by the parent

- **WHEN** `specd graph index` runs in text mode and the worker emits progress
- **THEN** the SDK worker forwards ordered progress events to the CLI callback
- **AND** the parent prints the progress percentage and phase to stdout

#### Scenario: Structured output remains progress-free

- **WHEN** `specd graph index` runs with a structured output format
- **THEN** the CLI omits the progress callback
- **AND** worker protocol traffic does not appear in stdout or the final result

#### Scenario: Built structured child output contains only one final result

- **GIVEN** a publish-shaped CLI run whose isolated child emits progress and a
  successful result
- **WHEN** `graph index` is invoked with `--format json` or `--format toon`
- **THEN** stdout contains exactly one parseable final structured result
- **AND** stdout contains no progress line, IPC envelope, or child diagnostic

#### Scenario: Forced built index returns normally

- **GIVEN** a healthy graph requiring a forced logical reindex through the packaged child task
- **WHEN** the CLI command completes after receiving the worker result
- **THEN** it exits with code 0 rather than an abnormal-worker error
- **AND** the child and graph lock have been cleaned up

#### Scenario: Force recovers only typed storage-open failures

- **GIVEN** a typed recoverable storage-open error
- **WHEN** the command is invoked with `--force`
- **THEN** it completes after one SDK-owned recreation and retry
- **AND** a non-forced command reports the original error without deleting storage

#### Scenario: Worker failures preserve CLI error semantics

- **GIVEN** lock acquisition, task loading, protocol validation, child termination,
  or task execution fails
- **WHEN** the SDK worker rejects with a typed failure
- **THEN** the command maps it to the existing fatal graph-index error path
- **AND** stderr is presentation-safe and the process exits with code 3

#### Scenario: Production indexing is always process-isolated

- **WHEN** production graph-index sources and tests are inspected
- **THEN** no `SPECD_GRAPH_INDEX_WORKER`, `SPECD_GRAPH_INDEX_NO_WORKER`, or equivalent
  public environment branch selects parent-process indexing
- **AND** tests use an explicit injected process adapter or worker test seam instead
  of disabling isolation in production code

### Requirement: Visible incompatibility repair

#### Scenario: CLI reports provider-owned repair

- **GIVEN** an incompatible schema or derivation fingerprint
- **WHEN** `graph index` runs in text and structured modes
- **THEN** SDK/provider repair performs the rebuild
- **AND** output includes stable full-rebuild flag, reason, and coverage/error counts

### Requirement: Coverage resolution telemetry presentation

#### Scenario: Text progress and metric counts describe coverage

- **GIVEN** an isolated index emits coverage progress and a result with distinct total and unique counts
- **WHEN** the text command displays progress and summary
- **THEN** coverage is shown before bulk loading and duration and both reference counts appear

#### Scenario: Coverage silence has correct attribution

- **GIVEN** a prior file activity event followed by coverage phase progress and a worker silence event
- **WHEN** the CLI renders the warning
- **THEN** the warning identifies coverage resolution and elapsed silence without file-specific blame or exclusion hints

#### Scenario: Structured results preserve coverage metrics without progress

- **GIVEN** equivalent index results in JSON and TOON modes
- **WHEN** they are serialized
- **THEN** the new phase metric retains count, duration and total/unique references and stdout contains only structured data
