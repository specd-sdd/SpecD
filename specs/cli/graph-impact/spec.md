# Graph Impact

## Purpose

Before modifying code, developers and agents need to understand the blast radius — which other files and symbols depend on the change. The `specd graph impact` command runs impact analysis on a file, symbol, or set of changed files, reporting risk level, dependency counts, and affected files.

## Requirements

### Requirement: Command signature

```text
specd graph impact [--file <paths...> | --symbol <reference> | --spec <id> | --export <public-name> --from <file-or-surface>] [--direction dependents|dependencies|upstream|downstream|both] [--depth <n>] [--include-tests] [--include-ignored] [--all] [--category <categories>] [--config <path> | --path <path>] [--format text|json|toon]
```

Exactly one target family SHALL be supplied. `--export` and `--from` MUST appear together and are mutually exclusive with file, symbol, and spec targets. A missing half of the export selector is a usage error before provider open.

Existing direction, depth, context, and format options retain their meanings. `--symbol` selects canonical logical-symbol impact; `--export` selects one public binding on one surface.

The CLI SHALL normalize direction aliases before delegation and MUST NOT implement symbol or export resolution itself.

For an unqualified `--symbol`, Code Graph SHALL select a unique case-exact name match when one exists. If several case-exact candidates exist it SHALL return a bounded deterministic ambiguity result and perform no traversal. Only when no case-exact candidate exists SHALL it consider case-insensitive exact-name candidates. Prefix, component, and textual matches MUST NOT be accepted as impact targets. Qualified and full occurrence selectors retain their existing exact semantics.

The command SHALL support category inclusion and restriction options:

- `--include-tests`: admit `test` category files and symbols alongside `source`
- `--include-ignored`: admit `ignored` category files and symbols
- `--all`: admit all categories (`source`, `test`, `ignored`)
- `--category <categories>`: restrict admitted categories strictly to the specified category or comma-separated list of categories (e.g. `source,test`, `test`, `ignored`)

### Requirement: Provider-owned impact result filters

`specd graph impact` SHALL accept `--type <types>`, `--kind <kinds>`, repeatable `--workspace <workspace>`, repeatable `--exclude-workspace <workspace>`, `--include-tests`, `--include-ignored`, `--all`, and `--category <categories>` options for every impact target family.

`--type` and `--kind` SHALL accept comma-separated values. The supported result types SHALL be `files`, `symbols`, and `specs`; documents are not an impact-result category. `--kind` SHALL accept the shared Code Graph symbol-kind vocabulary and SHALL be a usage error when `--type` is present without `symbols`.

Repeated `--workspace` values SHALL form an inclusion set and repeated `--exclude-workspace` values SHALL form an exclusion set with the same normalization and matching semantics as `graph search`. Exclusions SHALL take precedence when a workspace occurs in both sets.

`--category` SHALL validate that each comma-separated value is one of `source`, `test`, or `ignored`. `--all` admits all categories. `--include-tests` and `--include-ignored` add the respective category to the default `source` category.

The CLI SHALL validate and normalize the options into one typed impact-filter request and pass that request through the existing provider operation for the selected target. The CLI MUST NOT remove files, symbols, specs, or symbol kinds from a returned impact result. Text, JSON, and TOON rendering SHALL consume the provider-filtered result while retaining pure display-path projection.

`--type specs` SHALL be valid for symbol and public-binding targets and SHALL render the provider's `affectedSpecs` collection. The CLI MUST NOT treat specs as available only to file or spec targets.

### Requirement: File impact analysis

Single-file and multi-file impact analyses resolve selectors via `cli:graph-cli-context`, open the provider through `withProvider`, and delegate all aggregation calculations (changed symbols, affected files/symbols, transitive counts, risk level aggregation) to the `CodeGraphProvider`.

Platform symbols MUST come from `@specd/sdk`.

### Requirement: Symbol impact analysis

When `--symbol` is provided:

1. Resolves graph context via `resolveGraphCliContext` using explicit config, autodetected config, or bootstrap mode.
2. Opens the provider through `withProvider`.
3. Resolves the selector through the provider's shared symbol resolver, which still accepts bare names, file-qualified selectors, location-backed graph symbol ids, canonical logical ids, and owner-qualified member references.
4. If no symbol matches, outputs `No symbol found matching "<selector>".` and exits with code 0.
5. If an owner-qualified selector matches stored `qualified_name`, one match analyzes that member. Several matches report every candidate and MUST NOT analyze a guessed member. Zero matches output `No symbol found matching "<selector>".` A file in the selector only filters those matches.

The CLI MUST NOT split owner and member syntax and MUST NOT query storage. Platform symbols MUST come from `@specd/sdk`. The CLI MUST NOT open or close the provider outside `withProvider`.

5. If the selector resolves to one typed target (logical target, exact declaration, or public binding), delegates to `sdk:run-graph-impact` and outputs the result as specified by "Logical and declaration symbol-impact presentation".
6. If a bare or file-qualified selector matches several distinct semantic targets, reports every candidate as ambiguous and MUST NOT traverse any of them. Several declarations that belong to one logical target are one target, not several matches.

### Requirement: Logical and declaration symbol-impact presentation

The CLI SHALL delegate symbol selector resolution and impact orchestration to `sdk:run-graph-impact` and SHALL preserve its resolved target kind. For a logical selector, the command MUST request one canonical logical-target analysis covering every contributing declaration; it MUST NOT call impact separately for one arbitrary declaration or for each overload occurrence.

For an exact physical selector, the command SHALL identify the result as declaration impact. For an ambiguous selector, it SHALL display deterministic semantic candidates and MUST NOT traverse any candidate. This requirement supersedes legacy behaviour that inferred the operation solely from one `symbolId`.

Text output for logical impact SHALL identify the canonical logical target and summarize its declaration locations. It SHALL distinguish unique affected logical targets from declaration-only evidence and SHALL show covering specs derived from logical coverage. JSON and TOON SHALL expose the SDK result without removing its target discriminant, declarations, physical evidence, semantic affected targets, coverage evidence, explicitly named count units, or `projectRelativePath` on every nested location supplied by the SDK. The CLI MUST NOT reconstruct or omit nested path projections under `resolvedTarget` or its declaration and evidence collections.

The CLI MUST NOT compute declaration grouping, logical deduplication, coverage projection, or risk. It MAY format those provider-owned results for human output while projecting paths through the SDK contract.

### Requirement: Spec impact analysis

When `--spec` is provided:

1. Resolves graph context via `resolveGraphCliContext` using explicit config, autodetected config, or bootstrap mode
2. Opens the provider through `withProvider`
3. Loads the spec via `getSpec(specId)`. If no indexed spec node exists, the provider SHALL throw `SpecNotFoundError` with the requested spec id
4. Calls `analyzeSpecImpact(specId, direction)`
5. Outputs the resulting `ImpactResult`

The CLI SHALL let `SpecNotFoundError` propagate to the global error handler so the command fails with exit code 1 and a machine-readable `SPEC_NOT_FOUND` error code.

Spec impact MUST reflect requirement-aware graph relations, not just code-structure traversal. At minimum it includes:

- `DEPENDS_ON` between specs
- `COVERS_FILE` between specs and files
- `COVERS_SYMBOL` between specs and symbols

Platform symbols MUST come from `@specd/sdk`. The CLI MUST NOT open or close the provider outside `withProvider`.

### Requirement: Concurrent indexing guard

Before impact analysis reads from the graph, the command MUST rely on provider-owned availability checks rather than querying a host-managed pre-open lock state.

If the provider reports that the graph is busy or stale after opening, the command SHALL surface that provider error through the normal CLI infrastructure-error path.

### Requirement: Output format

The command SHALL delegate impact analysis and path projection to `sdk:run-graph-impact`.

All file paths rendered in the impact analysis output (both text and JSON) SHALL be formatted relative to the project root for consistency across multi-workspace projects.

**File impact** in `text` mode:

```text
Impact analysis for src/auth.ts (depth=5)
  Risk level:       HIGH
  Direct deps:      6
  Indirect deps:    3
  Transitive deps:  1
  Affected files:   8

Changed symbols:
  validate:10
  AuthService:20

Affected files:
  packages/core/src/login.ts: handleLogin:12 (d=1), validateSession:45 (d=1)
  packages/core/src/session.ts: createSession:8 (d=2)

Per-symbol breakdown:
  src/auth.ts:function:validate:10:0  risk=HIGH direct=4
  src/auth.ts:class:AuthService:20:0  risk=MEDIUM direct=2
```

For multiple files, text output SHALL show one aggregated summary plus a `Changed symbols:` block grouped by input file, an `Affected files:` block, and a `Per-file breakdown:` or equivalent structure that lets a human see which input files contributed to the overall result.

When affected symbols are available, each file line shows the symbols grouped after a colon with depth indicators: `path: name:line (d=N), name:line (d=N)`. All paths are rendered relative to the project root. Files reached only via IMPORTS (file-level) are listed without symbols. The depth value `d=N` indicates the distance from the analysis target (1 = direct, 2 = indirect, 3+ = transitive).

When `--direction` is omitted or set to `dependents` / `upstream`, human-facing documentation and help text SHOULD explain these counts as dependent counts. When `--direction dependencies` / `downstream` is used, documentation SHOULD explain that the same fields represent dependencies reached from the target.

When `--depth` is not the default (3), the header line includes `(depth=N)` to show the configured depth.

**Symbol impact** in `text` mode:

```text
Impact analysis for function createKernel (packages/core/src/composition/kernel.ts:147) (depth=5)
  Risk level:       CRITICAL
  Direct deps:      1
  Indirect deps:    1
  Transitive deps:  38
  Affected files:   40

Affected files:
  packages/cli/src/kernel.ts: wireKernel:5 (d=1)
  ...
```

**Spec impact** in `text` mode:

```text
Impact analysis for spec core:change (depth=3)
  Risk level:       HIGH
  Direct deps:      2
  Indirect deps:    1
  Transitive deps:  0
  Affected files:   4
```

Spec impact output MUST surface files reached through `COVERS_FILE` and symbols reached through `COVERS_SYMBOL` in the same result structure used by other impact targets.

When several logical targets exactly match the requested symbol, the command lists each candidate with its project-relative declaration locations and performs no impact traversal. Overloads of one logical symbol are one target and are analyzed.

**Omission notices:**
When `omittedCounts` indicates that results were filtered out (`tests > 0` or `ignored > 0`), text mode output SHALL display an omission notice:
`ℹ Excluded from results: <count> test files, <count> ignored files. Use --include-tests, --include-ignored, or --all to view them.`
When only one category has omissions, the notice MAY mention only that category (e.g. `ℹ Excluded from results: 14 test files. Use --include-tests or --all to view them.`).

In `json` or `toon` mode, the full result object is output as-is, including `omittedCounts: { tests: number, ignored: number }`. The `AffectedSymbol` entries in JSON include the `depth` field. Target file and symbol entries SHALL expose `canonicalPath` and `projectRelativePath`. Multi-file impact results SHALL expose `targets` (canonical) and `projectRelativeTargets`. The JSON/TOON output SHALL NOT expose `displayPath` or `displayTargets`. All affected file and symbol paths SHALL be formatted relative to the project root (`projectRelativePath`).

The JSON output MUST include aggregate impact fields to support automated risk assessment:

- `riskLevel`
- `directDepsCount`
- `indirectDepsCount`
- `transitiveDepsCount`
- `affectedFilesCount`
- `omittedCounts`

### Requirement: Pure display-path projection

The CLI SHALL render file paths in impact output by projecting canonical graph
paths to project-relative paths using project and workspace
configuration alone. Path projection SHALL NOT perform graph reads, SHALL NOT
resolve files or documents through the provider, and SHALL NOT require
availability validation.

For single-file impact, all affected-file project-relative paths SHALL derive from the
resolved project configuration. For multi-file impact, the project-relative path for each
input file SHALL derive from that file's own resolved workspace configuration,
and every affected file SHALL be rendered exactly once per input file that
contributed it.

Formatting a result MUST NOT fan out one provider or store read per affected
symbol or file. A multi-file impact result containing many affected symbols MUST
format successfully without `StoreOverloadError`.

### Requirement: Availability validated once per command

The impact command SHALL perform exactly one availability/staleness validation
per command run, after the provider is opened. Per-file, per-symbol, or
per-affected-file availability checks MUST NOT be issued during aggregation or
formatting.

A valid impact analysis over a wide graph MUST NOT fail with `StoreOverloadError`
merely because its input or result contains many distinct files or symbols.

### Requirement: Error cases

Exactly one selector family (`--file`, `--symbol`, `--spec`, or `--export` with `--from`) must be provided. If none or more than one are passed, the command SHALL fail with a CLI error and exit code 1.

If both `--config` and `--path` are passed, the command SHALL fail with a CLI error and exit code 1.

If a `--file` input without a workspace prefix does not resolve by config-relative path or project-relative path, the command SHALL fail with a user-facing resolution error.

If a `--file` input without a workspace prefix resolves to more than one canonical graph file, the command SHALL fail with a user-facing ambiguity error.

If `--spec` references no indexed spec node, the command SHALL fail with a not-found error for that spec id.

If the provider reports `GRAPH_BUSY` or `GRAPH_PROVIDER_STALE`, the command SHALL exit with code 3 through the standard infrastructure error path.

If the provider cannot be opened, the command exits with code 3.

### Requirement: Public export impact analysis

An export query SHALL render the selected public binding, canonical logical target, and ordered binding chain. It SHALL report exact-binding consumers separately from the complete canonical-symbol impact through all routes.

After conservative reference resolution selects one target, the command SHALL obtain that target's binding through the provider's exact public-binding lookup. It MUST NOT recover the selected binding by filtering a capped or ranked symbol-search page.

Ambiguous exports SHALL display deterministic candidates and MUST NOT merge or select them. Text, JSON, and TOON SHALL preserve both impact views and structured provenance.

### Requirement: File-impact covering-spec presentation

Single- and multi-file impact SHALL render the covering specs returned by Code Graph without independently querying or deriving coverage in the CLI.

Text output SHALL group specs with depth-0 evidence under direct target coverage and specs whose minimum depth is greater than zero under blast-radius coverage. A spec with both kinds of evidence SHALL be shown once in the direct group with its complete evidence available in structured formats.

JSON and TOON SHALL expose the ordered `coveringSpecs` entries and every `{ kind, target, depth }` evidence item. File coverage MUST still be rendered when symbol coverage is empty. Existing graph-health warnings SHALL continue to communicate when the indexed projection may be incomplete.

### Requirement: Compact default output, transitive collapsing, and --detailed flag

`specd graph impact` SHALL support `--detailed` and `--all-files` options alongside existing flags.

By default (when `--detailed` is not passed), `text`, `json`, and `toon` outputs SHALL render a unified flat compact view, where `json` and `toon` serialize the exact same object via `serializeOutput`:

- The default view SHALL eliminate root-vs-`impact:` field duplication, opaque `logical|2|...` IDs, zero-valued counter clutter, and repeated physical edge lines.
- Resolved symbol targets SHALL be identified by deterministic reusable `selector` (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`) and `line`.
- All `depth = 1` direct callers/dependencies SHALL be shown without truncation.
- `depth >= 2` transitive entries SHALL be capped at 5 entries by default plus a collapsed per-workspace summary and an `expandCommand` hint.
- `--depth <n>` (default `3`) and `--all-files` SHALL be orthogonal: `--depth` controls traversal depth for computing `risk`, `transitiveDeps`, workspace breakdown, and `affectedSpecs`, while `--all-files` explicitly uncollapses the `depth >= 2` list beyond the top-5 cap. Passing an explicit `--depth <n>` (`n >= 2`) SHALL retain the top-5 cap unless `--all-files` is also passed.
- Passing `--detailed` SHALL return the full extended SDK impact payload (including internal logical IDs, `declarations`, `semanticCounts`, `Physical dependency evidence`, and full `coveringSpecs` evidence trees) across `text`, `json`, and `toon`.
- CLI `--help`, `docs/cli/graph.md`, and `docs/guide/code-graph.md` SHALL document `--detailed`, `--all-files`, `--depth` orthogonality, and the compact default schema.

### Requirement: Actionable symbol ambiguity with exact selectors

When `specd graph impact --symbol <reference>` cannot resolve a single symbol and returns an ambiguous result:

- Structured `json` and `toon` output SHALL emit `status: "ambiguous"`, `symbol`, `directionApplied: false`, and `candidates` containing each candidate's exact reusable `selector` (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`), `line`, and copy-pasteable retry `command` preserving the requested `--direction`.
- `text` output SHALL explicitly state that traversal was not performed and `--direction` was not applied, and SHALL list each candidate with its exact retry command using the reusable selector.

## Constraints

- The CLI does not compute impact traversal, risk levels, or aggregate multi-file impacts — it delegates to the provider opened via `@specd/sdk` lifecycle helpers
- `process.exit(0)` is called explicitly after closing the provider
- Output path formatting and console text/JSON formatting are managed by the CLI

## Examples

```
$ specd graph impact --file src/auth.ts
Impact analysis for src/auth.ts
  Risk level:       HIGH
  ...

$ specd graph impact --symbol createKernel
Impact analysis for function createKernel (packages/core/src/composition/kernel.ts:147)
  Risk level:       CRITICAL
  Direct deps:      1
  ...

$ specd graph impact --spec core:change
Impact analysis for spec core:change
  Risk level:       HIGH
  ...

$ specd graph impact --file src/auth.ts src/user.ts
Impact analysis for 2 files
  Risk level:       MEDIUM
  ...

$ specd graph impact --symbol handleError --direction both
Impact analysis for function handleError (packages/cli/src/handle-error.ts:66)
  ...

$ specd graph impact --file /repo/packages/core/src/auth.ts --format json
{"target":"core:src/auth.ts","riskLevel":"HIGH",...}
```

## Spec Dependencies

- `cli:entrypoint` — command and output conventions
- `cli:graph-cli-context` — graph bootstrap and provider lifecycle
- `core:config` — project graph configuration
- `code-graph:traversal` — canonical and public-binding impact
- `code-graph:workspace-integration` — selector identity
- `code-graph:resolve-symbol-reference` — target resolution and ambiguity
- `sdk:run-graph-impact` — SDK impact analysis orchestration and path projection

## ADRs

- [ADR-0025: Non-Blocking Worker-Thread SQLite Graph Store](../../../docs/adr/0025-nonblocking-worker-sqlite-graph-store.md) — impact presentation derives display paths from configuration alone and validates availability once per run
