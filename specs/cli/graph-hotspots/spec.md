# Graph Hotspots

## Purpose

Users and agents need a fast way to identify the most structurally coupled symbols in the code graph before changing code, writing specs, or exploring an unfamiliar area. The `specd graph hotspots` command provides that ranking, including filtering and output options that make the result usable both for day-to-day inspection and for bootstrap work against repositories that do not yet have a full `specd.yaml`.

## Requirements

### Requirement: Command signature

```text
specd graph hotspots [--workspace <name>] [--kind <kinds>] [--file <path>] [--exclude-path <pattern>] [--exclude-workspace <name>] [--limit <n>] [--min-score <n>] [--include-importer-only] [--min-risk LOW|MEDIUM|HIGH|CRITICAL] [--include-tests] [--include-ignored] [--all] [--category <categories>] [--config <path> | --path <path>] [--format text|json|toon]
```

- `--workspace <name>` — optional; filter results to a single workspace
- `--kind <kinds>` — optional; comma-separated symbol kinds filter such as `class,method,function`
- `--file <path>` — optional; filter to a single file path
- `--exclude-path <pattern>` — optional, repeatable; exclude symbols whose file path matches the glob pattern
- `--exclude-workspace <name>` — optional, repeatable; exclude results from the named workspace
- `--limit <n>` — optional; maximum number of entries returned
- `--min-score <n>` — optional; minimum hotspot score
- `--include-importer-only` — optional; include symbols with no direct callers whose score comes only from file importers
- `--min-risk <level>` — optional; minimum risk level
- `--include-tests` — optional; include test category files in caller metrics and candidate rankings
- `--include-ignored` — optional; include ignored category files
- `--all` — optional; include all file categories (`source`, `test`, `ignored`)
- `--category <categories>` — optional; restrict candidates and caller metrics strictly to the specified category or comma-separated list of categories (e.g. `source,test`, `test`, `ignored`)
- `--config <path>` — optional; explicit path to `specd.yaml`, matching the standard CLI meaning
- `--path <path>` — optional; repo-root bootstrap mode
- `--format text|json|toon` — optional; output format, defaults to `text`

`--config` and `--path` are mutually exclusive.

When no explicit option is passed, the command SHALL apply its default hotspot policy: `categories = source`, `kinds = class,method,function`, importer-only symbols excluded, `minScore > 0`, `minRisk >= MEDIUM`, and `limit = 20`.

Explicit options SHALL override only their own defaults:

- `--kind` replaces only the default kind set
- `--min-risk` replaces only the default risk threshold
- `--limit` replaces only the default result limit
- `--workspace`, `--file`, `--exclude-path`, and `--exclude-workspace` add their requested scope restrictions without disabling the other defaults
- `--min-score` changes only the score threshold
- `--include-importer-only` widens the query and may re-enable importer-only symbols
- `--include-tests`, `--include-ignored`, `--all`, and `--category` adjust only the admitted categories

### Requirement: Context resolution

The command SHALL use the shared graph CLI context model:

- If `--config <path>` is passed, that config file SHALL be used directly.
- If `--path <path>` is passed, the command SHALL enter bootstrap mode, ignore config discovery, and treat the resolved repository root as a synthetic single-workspace project.
- If neither flag is passed, the command SHALL first try config autodiscovery.
- If autodiscovery succeeds, the discovered config SHALL be used.
- If autodiscovery does not find config, the command SHALL fall back to bootstrap mode using the resolved repository root.

Bootstrap mode exists for setup and exploration, not as the intended steady-state mode for configured projects.

In bootstrap mode, the command SHALL behave as if there were a `default` workspace whose `codeRoot` is the resolved VCS root.

### Requirement: Kind filter semantics

The `--kind` option SHALL accept exactly one comma-separated list value. Each token SHALL be trimmed and validated against the allowed `SymbolKind` values.

If any token is invalid, the command SHALL fail with a CLI error and SHALL NOT execute the query.

The validated kind list SHALL be passed through to the hotspot query layer as a multi-kind filter rather than being collapsed to a single last value.

When `--kind` is omitted, the command SHALL use the default hotspot kind set: `class`, `method`, and `function`.

When `--kind` is provided explicitly, it SHALL fully replace the default kind set rather than merge with it.

The default ranking SHALL therefore exclude `variable` and `interface` unless the user explicitly includes them through `--kind`.

Providing `--kind` alone SHALL NOT disable the default risk threshold, score threshold, or limit.

### Requirement: Hotspot retrieval

The command SHALL resolve graph context via `cli:graph-cli-context`, open a provider through `withProvider`, and delegate hotspot computation to `provider.getHotspots(...)`.

Platform symbols MUST come from `@specd/sdk`.

The command SHALL pass all requested filters through to the provider, including workspace, kind list, file path, exclusion filters, limit, score threshold, minimum risk, and category options (`categories`, `includeTests`, `includeIgnored`).

### Requirement: Concurrent indexing guard

Before hotspot retrieval, the command MUST rely on provider-owned availability checks rather than querying a host-managed pre-open lock state.

If the provider reports that the graph is busy or stale after opening, the command SHALL surface that provider error through the normal CLI infrastructure-error path.

### Requirement: Output format

The command SHALL delegate hotspot retrieval and path projection to `sdk:run-graph-hotspots` and SHALL support `--detailed` and `--docs` options.

In default compact mode (when `--detailed` is not passed), `json` and `toon` SHALL serialize the exact same flat object via `serializeOutput`, containing:

- `totalSymbols`
- `entries` as flat tabular rows with `score`, `risk`, deterministic reusable `selector` (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`), `line`, `directCallers`, and `fileImporters` — without repeating separate `path`/`kind`/`name` columns, `selectionRange`, or multiline JSDoc `comment` blocks
- `meta: { limit, hasMore }`
- `omitted` (omitting zero-valued counts, and including `expandCommand` when truncated)

In `text` mode, the command SHALL print a compact ranked table mirroring those fields, plus total symbol count and limit/omission hints. If no entries match, the command SHALL output `No hotspots found.`

When `--docs` is passed, cleaned symbol comments SHALL be included on compact output without enabling full `--detailed` internals.

When `--detailed` is passed, `text`, `json`, and `toon` SHALL return the full extended SDK hotspot entry payload (including `symbol` with `id`, `name`, `kind`, `filePath`, `projectRelativePath`, `selectionRange`, `comment`, `crossWorkspaceCallers`, and `workspace`). Hotspot entries SHALL NOT expose `displayPath`.

### Requirement: Backpressure-safe hotspot presentation

Hotspot presentation MUST rely on the provider's single hotspot computation and
MUST NOT issue one provider or store read per ranked entry. After the provider
returns `HotspotResult`, text, JSON, and toon formatting SHALL complete without
additional graph reads or per-entry availability validation.

A valid hotspot ranking over a wide graph MUST render successfully without
`StoreOverloadError` merely because the graph contains many symbols. Column
headers, totals, ranking order, risk labels, and scoped-filter semantics MUST
remain unchanged.

### Requirement: Error cases

If both `--config` and `--path` are passed, the command SHALL fail with a CLI error and exit code 1.

If the provider reports `GRAPH_BUSY` or `GRAPH_PROVIDER_STALE`, the command SHALL exit with code 3 through the standard infrastructure error path.

If the provider cannot be opened or hotspot retrieval fails due to another infrastructure error, the command SHALL exit with code 3.

### Requirement: CLI reference documentation

The CLI help text for `specd graph hotspots` and the reference documentation in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` SHALL document `graph hotspots`, including:

- command signature including `--detailed` and `--docs`
- `--kind` as a comma-separated list
- the default kind set (`class`, `method`, `function`) when `--kind` is omitted
- the fact that an explicit `--kind` value fully replaces the default kind set
- the fact that `--include-importer-only` is the explicit widening switch for importer-only symbols
- the compact default output schema (`selector`, `line`, `meta`, `omitted`) vs `--detailed` and `--docs`
- `--config` and `--path` behavior
- the fact that `--path` and no-config fallback are bootstrap-only modes, not the normal configured mode

## Constraints

- Hotspot computation remains delegated to the graph provider; the CLI does not implement scoring
- `--kind` validation SHALL use the same allowed kind set as the code graph symbol model
- Bootstrap mode SHALL not reinterpret `--config`; it is selected only by `--path` or by missing config
- Busy and stale availability semantics are enforced by the provider after open; the CLI does not fail fast through a separate pre-open lock probe

## Spec Dependencies

- [`cli:entrypoint`](../entrypoint/spec.md) — shared CLI error handling, output conventions, and explicit config flag semantics
- [`cli:graph-cli-context`](../graph-cli-context/spec.md) — shared graph context and provider lifecycle
- [`core:config`](../../core/config/spec.md) — config discovery contract and bootstrap-mode relationship to configured operation
- [`code-graph:composition`](../../code-graph/composition/spec.md) — CodeGraphProvider facade used by the command
- [`sdk:run-graph-hotspots`](../../sdk/run-graph-hotspots/spec.md) — SDK hotspots orchestration and path projection

## ADRs

- [ADR-0025: Non-Blocking Worker-Thread SQLite Graph Store](../../../docs/adr/0025-nonblocking-worker-sqlite-graph-store.md) — hotspot presentation relies on the single provider computation and never fans out per ranked entry
