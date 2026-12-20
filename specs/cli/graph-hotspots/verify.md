# Verification: Graph Hotspots

## Requirements

### Requirement: Command signature

#### Scenario: Default hotspot filters apply when no explicit overrides are provided

- **WHEN** `specd graph hotspots` is run with no explicit filter flags
- **THEN** the command queries hotspots with default kinds `class,method,function`, importer-only symbols excluded, `minScore > 0`, `minRisk >= MEDIUM`, and `limit = 20`

#### Scenario: Explicit limit changes only the limit

- **WHEN** `specd graph hotspots --limit 50` is run
- **THEN** the command uses the explicit `limit = 50`
- **AND** it preserves the implicit default kind set, importer-only exclusion, and `minRisk >= MEDIUM`

#### Scenario: Explicit min-risk changes only the risk threshold

- **WHEN** `specd graph hotspots --min-risk HIGH` is run
- **THEN** the command uses the explicit `minRisk = HIGH`
- **AND** it preserves the implicit default kind set, importer-only exclusion, and limit `20`

#### Scenario: Explicit min-score changes only the score threshold

- **WHEN** `specd graph hotspots --min-score 0` is run
- **THEN** the command uses the explicit `minScore = 0`
- **AND** it preserves the implicit default kind set and importer-only exclusion

#### Scenario: Explicit importer-only inclusion widens the query

- **WHEN** `specd graph hotspots --include-importer-only` is run
- **THEN** importer-only symbols may be returned
- **AND** the command keeps the default kind set unless `--kind` is also provided

#### Scenario: Category flags passed to hotspots

- **WHEN** `specd graph hotspots --include-tests` is run
- **THEN** the command includes test files in caller metrics and ranking candidates

#### Scenario: Category filter accepts comma-separated categories

- **WHEN** `specd graph hotspots --category source,test` is run
- **THEN** the command admits both source and test files in caller metrics and ranking candidates
- **AND** ignored files remain excluded

### Requirement: Context resolution

#### Scenario: Explicit config path bypasses discovery

- **GIVEN** the current directory would autodiscover a different `specd.yaml`
- **WHEN** `specd graph hotspots --config /tmp/other/specd.yaml` is run
- **THEN** the command uses `/tmp/other/specd.yaml` directly
- **AND** config autodiscovery is skipped

#### Scenario: Bootstrap mode via explicit path ignores config discovery

- **GIVEN** a `specd.yaml` exists under the current repository
- **WHEN** `specd graph hotspots --path /tmp/repo` is run
- **THEN** the command ignores config discovery
- **AND** it behaves as if `/tmp/repo` were a synthetic single-workspace project with workspace `default`

#### Scenario: Missing config falls back to bootstrap mode

- **GIVEN** no `specd.yaml` is found by autodiscovery
- **WHEN** `specd graph hotspots` is run inside a repository
- **THEN** the command falls back to bootstrap mode
- **AND** the resolved VCS root becomes the synthetic workspace `default` code root

### Requirement: Kind filter semantics

#### Scenario: Comma-separated kind list is preserved as multiple kinds

- **WHEN** `specd graph hotspots --kind class,method,function` is run
- **THEN** the command trims and validates the three tokens
- **AND** it passes all three kinds to the hotspot query layer

#### Scenario: Omitted --kind uses the default hotspot kind set

- **WHEN** `specd graph hotspots` is run without `--kind`
- **THEN** the command uses the default kind set `class,method,function`

#### Scenario: Explicit --kind replaces the default set

- **WHEN** `specd graph hotspots --kind interface` is run
- **THEN** the command queries only `interface` symbols
- **AND** it does not merge in `class`, `method`, or `function`
- **AND** it preserves the default risk threshold and limit unless they are also overridden

#### Scenario: Invalid kind token fails before querying

- **WHEN** `specd graph hotspots --kind class,unknownKind` is run
- **THEN** the command exits with a CLI error
- **AND** hotspot retrieval is not attempted

### Requirement: Hotspot retrieval

#### Scenario: All requested filters are delegated to the provider

- **WHEN** `specd graph hotspots --workspace core --kind class,method --file "src/*" --exclude-path "test/*" --exclude-workspace cli --limit 15 --min-score 3 --min-risk HIGH` is run
- **THEN** the provider receives the workspace, kind list, file, exclusion filters, limit, score threshold, and risk threshold exactly as requested
- **AND** the command opens the provider via `withProvider`

#### Scenario: Hotspots use SDK graph context

- **WHEN** `specd graph hotspots` is executed
- **THEN** platform symbols are sourced from `@specd/sdk`

### Requirement: Concurrent indexing guard

#### Scenario: Hotspots surface provider busy after open

- **GIVEN** the provider reports `GRAPH_BUSY` during hotspot retrieval
- **WHEN** `specd graph hotspots` is run
- **THEN** the command exits with code 3
- **AND** it uses the infrastructure error path rather than a separate pre-open lock probe

### Requirement: Output format

#### Scenario: Compact default JSON and TOON share identical flat rows without JSDoc comments

- **GIVEN** a graph with 100 ranked symbols whose entries have multiline JSDoc comments
- **WHEN** `specd graph hotspots --limit 5 --format json` and `--format toon` are run without `--detailed` or `--docs`
- **THEN** both outputs serialize the exact same object with `totalSymbols`, `entries` rows containing `score`, `risk`, `selector`, `line`, `directCallers`, and `fileImporters`, `meta: { limit: 5, hasMore: true }`, and `omitted`
- **AND** multiline `comment`, `selectionRange`, and `displayPath` are omitted

#### Scenario: Text output shows compact ranked table and empty-state message

- **WHEN** `specd graph hotspots --limit 5 --format text` is run
- **THEN** the output renders a compact ranked table with `score`, `risk`, `selector`, `line`, and total/omitted hints
- **AND** when no entries match, the output is `No hotspots found.`

#### Scenario: Docs and detailed flags expand hotspot metadata

- **WHEN** `specd graph hotspots --limit 5 --docs --format toon` is run
- **THEN** cleaned comments are included on compact entries
- **WHEN** `specd graph hotspots --limit 5 --detailed --format json` is run
- **THEN** full SDK hotspot entries including nested `symbol` metadata and `selectionRange` are returned without `displayPath`

### Requirement: Backpressure-safe hotspot presentation

#### Scenario: Ranking formats without per-entry reads

- **GIVEN** a hotspot ranking with many ranked entries
- **WHEN** the command renders text, JSON, and toon output
- **THEN** formatting completes using only the returned `HotspotResult`
- **AND** no provider read or availability validation is issued per ranked entry

#### Scenario: Wide graph ranking completes

- **GIVEN** a wide graph containing many symbols
- **AND** the SQLite store is configured with `maxPendingOperations: 32`
- **WHEN** the command retrieves and presents hotspots
- **THEN** presentation completes without `StoreOverloadError`
- **AND** column headers, totals, ranking order, risk labels, and scoped filters remain unchanged

### Requirement: Error cases

#### Scenario: Mutually exclusive context flags fail fast

- **WHEN** `specd graph hotspots --config ./specd.yaml --path .` is run
- **THEN** the command exits with a CLI error before any graph provider is opened

#### Scenario: Infrastructure error exits with code 3

- **GIVEN** the provider cannot be opened or hotspot retrieval fails due to another infrastructure error
- **OR** the provider reports `GRAPH_BUSY`
- **OR** the provider reports `GRAPH_PROVIDER_STALE`
- **WHEN** `specd graph hotspots` is run
- **THEN** stderr contains a `fatal:` prefixed error message
- **AND** the process exits with code 3

### Requirement: CLI reference documentation

#### Scenario: Command help documents compact output, --detailed, --docs, and kind semantics

- **WHEN** `specd graph hotspots --help` is inspected
- **THEN** the help text documents `--detailed`, `--docs`, the compact default schema (`selector`, `line`, `meta`, `omitted`), default and explicit `--kind` semantics, and `--include-importer-only`

#### Scenario: CLI reference documents graph hotspots compact output and bootstrap semantics

- **WHEN** `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` are inspected
- **THEN** they document the command signature including `--detailed` and `--docs`, the compact default schema vs `--detailed`, default and explicit `--kind` semantics, and `--config`/`--path` bootstrap behavior
