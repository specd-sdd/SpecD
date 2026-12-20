# Proposal: graph-cli-compact-output

## Motivation

AI agents invoke `specd graph search`, `specd graph impact`, and `specd graph hotspots` with `--format toon`, while human developers use `--format text`. Today, both formats are excessively verbose and repetitive: `--format toon` serializes the entire raw internal SDK payload (burning 6x–9x more tokens than `--format text`), `--format text` repeats opaque internal IDs and redundant blocks, ambiguous symbol lookups in `graph impact` lack copy-pasteable selectors, and category-filtered searches silently hide matches when a parser misses a symbol. Making the default output across `text`, `json`, and `toon` compact and `rg`-like — while keeping full internal metadata opt-in via `--detailed` — will cut token consumption by ~75–90% and make graph CLI commands reliable primary replacements for raw text search.

## Current behaviour

Measured directly on this repository:

| Command                                                                   |    `--format text` |           `--format toon` | Bloat factor |
| ------------------------------------------------------------------------- | -----------------: | ------------------------: | -----------: |
| `graph search "runGraphImpact" --symbols --limit 3`                       | 1,287 B (18 lines) |  **11,559 B (163 lines)** |     **9.0x** |
| `graph search "graph-impact" --files --limit 3`                           |                  — |   **5,614 B (212 lines)** |            — |
| `graph impact --symbol "runGraphImpact" --direction dependents --depth 1` | 3,081 B (52 lines) |  **18,658 B (427 lines)** |     **6.1x** |
| `graph hotspots --limit 5`                                                |                  — | **~8,000+ B (136 lines)** |            — |

Key issues today:

1. **Raw internal SDK dumps in `json`/`toon`**: `packages/cli/src/formatter.ts` (`serializeOutput`) passes the same data object to `JSON.stringify` and `encodeToon`, and the CLI currently forwards the full SDK orchestration result directly:
   - Opaque internal logical IDs (`logical|2|3:sdk|41:sdk:src/orchestration/run-graph-impact.ts|14:runGraphImpact|5:value|0:|0:|0:|0:|0:`) are repeated dozens of times across `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`, `coveringSpecs.evidence`, and `impact.target`. Agents cannot pass these IDs back into `--symbol`.
   - Structural duplication: `graph impact` duplicates top-level fields (`riskLevel`, `directDepsCount`, `affectedFiles`, `coveringSpecs`, `omittedCounts`) inside a nested `impact:` object; `graph search` duplicates `publicBindings` and `matchedPublicBindings`, `filePath` and `projectRelativePath`, `location` and `selectionRange`; empty category arrays (`files[0]`, `specs[0]`, `documents[0]`) and 15-decimal raw BM25 `score` floats are always emitted.
   - `graph search --files` emits 8-line nested objects per match (`range: { startLine, startColumn, endLine, endColumn }`, `matchedText`, `matchKind`, `sourceToken`), mostly `expanded-token` noise.
   - `graph hotspots` dumps full multiline JSDoc `comment` blocks and `selectionRange` for every hotspot entry.
2. **Repetitive `--format text` output**:
   - `graph impact` prints the opaque `logical|2|...` ID in the header, zero-valued counters (`Indirect deps: 0`, `Transitive deps: 0`), redundant `Semantic counts` / `Semantic affected targets` / `Covering specs` blocks, and identical repeated `Physical dependency evidence` lines.
   - `graph search --symbols` repeats `matched export:`, `match: exact-public-binding (public-binding-exact)`, and `declaration:` across multiple lines per symbol.
   - `graph search --files` repeats `expanded-token L7:17-L7:22 "Graph" source=graph` on every line.
3. **Non-actionable ambiguity in `graph impact`**: When `--symbol` matches multiple candidates, the CLI does not consistently present each candidate's exact reusable selector nor explicitly state that `--direction` was not applied (previously tracked in the now-discarded `graph-impact-ambiguity-selectors` change).
4. **Blind spots in category-filtered `graph search`**: Passing `--symbols` (or `--files`, `--specs`, `--documents`) queries only that category. If a language adapter fails to index a symbol (e.g., parser limitation or dynamic construct), `--symbols` returns 0 or partial matches without surfacing that the query appears in `files`, `specs`, or `documents`.

## Proposed solution

Introduce a **unified compact default output model** shared across `text`, `json`, and `toon` for `graph search`, `graph impact`, and `graph hotspots`, with an opt-in **`--detailed`** flag for full internal metadata:

1. **JSON / TOON parity invariant**: `json` and `toon` always serialize the exact same data object via `serializeOutput` (no divergence between JSON and TOON schemas). By default, that object contains only the actionable, flat, tabular-friendly fields matching `--format text`. Passing `--detailed` restores the extended SDK metadata in `text`, `json`, and `toon`.
2. **Universal reusable selector (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`)**: Replace opaque `logical|2|...` strings in default outputs with deterministic, edit-resilient selectors accepted directly by `resolve-graph-selector` (e.g., `packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact`, `packages/core/src/service.ts:method:Reader.read`).
3. **Asymmetric relevance quotas & limit visibility**:
   - `graph search`: Guarantee Tier 1 exact matches (up to a safety cap of ~30) and cap Tier 2 related/discovery results via `--limit`. Always emit limit/truncation metadata (`limit`, `shown`/`hasMore` or `omitted` counts + `expandCommand`) so agents know when to broaden or paginate.
   - `graph impact`: Show all `depth = 1` direct dependents/dependencies (direct breakage zone) and collapse `depth >= 2` transitive blast radius to top 5 entries + workspace summary, expandable via `--all-files`.
   - `graph hotspots`: Flat tabular rows (`score`, `risk`, `selector`, `line`, `directCallers`, `fileImporters`) without repeating `path`/`kind`/`name` or dumping multiline JSDoc comments by default (comments opt-in via `--docs` or `--detailed`), preserving `totalSymbols` and `omitted` / `limit` metadata.
4. **Always-on cross-category `otherMatches` (up to 5 per non-requested category) for filtered `graph search`**:
   - Whenever `graph search` is filtered to a subset of categories (e.g., `--symbols`, `--files`, `--specs`, `--documents`), also include a compact `otherMatches` section surfacing up to **5 matches per non-requested category** (`files`, `specs`, `documents`, `symbols`) — omitting categories with 0 matches. Capping per category (rather than a single shared pool of 5) prevents high-volume categories like `files` from starving `specs` or `documents`.
   - Deduplicate `otherMatches` against symbols/locations already shown in the primary results so the same symbol declaration is never repeated.
5. **Actionable `graph impact` ambiguity (absorbing `graph-impact-ambiguity-selectors`)**:
   - When `--symbol` is ambiguous, return `status: "ambiguous"`, `directionApplied: false`, and each candidate with its exact reusable selector and copy-pasteable retry command, explicitly stating in `text` that `--direction` was not applied.
6. **Progressive disclosure flags**:
   - `--detailed`: Opt-in extended metadata across `text`, `json`, and `toon` (internal logical IDs, full `publicBindings`, `selectionRange`, `semanticCounts`, `coveringSpecs.evidence`, `Physical dependency evidence`, raw `score`, `matchTier`, `matchReasons`, `comment`).
   - `--limit <n>` / `--all-files`: Expand discovery/transitive/hotspot caps.
   - `--snippet` (existing on `search`, extend/align as needed) and `--docs` (opt-in comments/docstrings on compact views).

### Before & After Examples

#### 1. `specd graph search "runGraphImpact" --symbols --limit 3`

**Before (`--format text`, 18 lines):**

```text
Symbols (3 shown, limit 3):
  [sdk] value runGraphImpact
    async function runGraphImpact( ctx: SdkHostContext, input: RunGraphImpactInput, ): Promise<RunGraphImpactResult>
    matched export: packages/sdk/src/index.ts::runGraphImpact
    matched export: packages/sdk/src/orchestration/index.ts::runGraphImpact
    matched export: packages/sdk/src/orchestration/run-graph-impact.ts::runGraphImpact
    match: exact-public-binding (public-binding-exact)
    declaration: packages/sdk/src/orchestration/run-graph-impact.ts:596:7
  [sdk] type RunGraphImpactInput
    interface RunGraphImpactInput
    match: logical-component (logical-component)
    declaration: packages/sdk/src/orchestration/run-graph-impact.ts:40:7
  [sdk] type RunGraphImpactResult
    type RunGraphImpactResult = | SingleFileImpactResult | ...
    match: logical-component (logical-component)
    declaration: packages/sdk/src/orchestration/run-graph-impact.ts:382:7

ℹ Excluded from results: 1 test file. Use --include-tests, --include-ignored, or --all to view them.
```

**After (`--format text`):**

```text
Symbols — Exact (1):
  packages/sdk/src/orchestration/run-graph-impact.ts:596  [sdk] function runGraphImpact
    async function runGraphImpact(ctx: SdkHostContext, input: RunGraphImpactInput): Promise<RunGraphImpactResult>
    exports: packages/sdk/src/index.ts, packages/sdk/src/orchestration/index.ts

Symbols — Related (2 of 2, limit 3):
  packages/sdk/src/orchestration/run-graph-impact.ts:40   [sdk] interface RunGraphImpactInput
  packages/sdk/src/orchestration/run-graph-impact.ts:382  [sdk] type RunGraphImpactResult

Other matches (up to 5 per other category):
  [file] packages/cli/src/commands/graph/impact.ts:530  runGraphImpact
  [spec] sdk:run-graph-impact (packages/sdk/specs/run-graph-impact/spec.md:1)
  [doc]  docs/cli/graph.md:2

ℹ Excluded: 1 test file (--include-tests / --all)
```

**Before (`--format toon`, 163 lines / 11.6 KB):** Nested `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`, `hits[].symbol.selectionRange`, repeated `logical|2|...` IDs, empty `files[0]`/`specs[0]`/`documents[0]`, and raw 15-decimal `score`.

**After (`--format toon`, ~15 lines / ~0.8 KB — identical structure in `--format json`):**

```yaml
query: runGraphImpact
exactSymbols[1]{workspace,selector,line,declarationText}:
  sdk,packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact,596,"async function runGraphImpact(ctx: SdkHostContext, input: RunGraphImpactInput): Promise<RunGraphImpactResult>"
relatedSymbols[2]{workspace,selector,line}:
  sdk,packages/sdk/src/orchestration/run-graph-impact.ts:interface:RunGraphImpactInput,40
  sdk,packages/sdk/src/orchestration/run-graph-impact.ts:type:RunGraphImpactResult,382
otherMatches[3]{type,path,line,label}:
  file,packages/cli/src/commands/graph/impact.ts,530,runGraphImpact
  spec,packages/sdk/specs/run-graph-impact/spec.md,1,sdk:run-graph-impact
  doc,docs/cli/graph.md,2,docs/cli/graph.md
meta:
  limit: 3
  hasMore: false
omitted:
  tests: 1
```

#### 2. `specd graph search "graph-impact" --files --limit 1`

**Before (`--format text`, 14 lines):**

```text
Files (1 shown, limit 1):
  [sdk] packages/sdk/src/orchestration/index.ts
    full-query L70:14-L70:26 "graph-impact" source=graph-impact
    expanded-token L7:17-L7:22 "Graph" source=graph
    ... (9 more expanded-token lines)
    31 more matches in this file
```

**After (`--format text`):**

```text
Files (1 shown, limit 1 — more available):
  packages/sdk/src/orchestration/index.ts [sdk] (41 matches, showing 10)
    70:14  graph-impact
    7:17   Graph
    ... (+31 more)
```

**After (`--format toon` / `--format json`):**

```yaml
query: graph-impact
files[1]:
  - workspace: sdk
    path: packages/sdk/src/orchestration/index.ts
    totalMatches: 41
    matches[2]{line,col,text}: 70,14,graph-impact
      7,17,Graph
otherMatches[2]{type,path,line,label}:
  spec,packages/cli/specs/graph-impact/spec.md,1,cli:graph-impact
  symbol,packages/sdk/src/orchestration/run-graph-impact.ts,596,runGraphImpact
meta:
  limit: 1
  hasMore: true
omitted:
  tests: 161
```

#### 3. `specd graph impact --symbol "runGraphImpact" --direction dependents --depth 1`

**Before (`--format text`, 52 lines / `--format toon`, 427 lines, 18.7 KB):** Repeated `logical|2|...` IDs, duplicated root vs. `impact:` blocks, zero-valued counters, 4 identical `CALLS ... -> ...` lines, and duplicated symbol/spec trees.

**After (`--format text`, ~12 lines):**

```text
Impact: packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact (L596)  direction=dependents  depth=1  risk=MEDIUM
Summary: 4 direct dependents · 2 files · 3 specs

Direct callers (depth=1, all 4 shown):
  packages/cli/src/commands/graph/impact.ts:520   handlePublicExportImpact
  packages/cli/src/commands/graph/impact.ts:642   handleFilesImpact
  packages/cli/src/commands/graph/impact.ts:801   handleSymbolImpact
  packages/cli/src/commands/graph/impact.ts:1005  handleSpecImpact
  packages/sdk/src/orchestration/index.ts         (re-export)

Affected specs:
  Direct: sdk:run-graph-impact
  Blast radius: cli:graph-impact, sdk:run-graph-why

ℹ Excluded: 1 test file (--include-tests / --all). Pass --detailed for full evidence and internal IDs.
```

**After (`--format toon` / `--format json`, ~16 lines):**

```yaml
status: resolved
target:
  selector: packages/sdk/src/orchestration/run-graph-impact.ts:function:runGraphImpact
  line: 596
metrics:
  risk: MEDIUM
  direction: dependents
  depth: 1
  directDeps: 4
  transitiveDeps: 0
  affectedFiles: 2
directCallers[5]{path,line,caller}:
  packages/cli/src/commands/graph/impact.ts,520,handlePublicExportImpact
  packages/cli/src/commands/graph/impact.ts,642,handleFilesImpact
  packages/cli/src/commands/graph/impact.ts,801,handleSymbolImpact
  packages/cli/src/commands/graph/impact.ts,1005,handleSpecImpact
  packages/sdk/src/orchestration/index.ts,0,re-export
specs[3]{specId,relation}: sdk:run-graph-impact,direct
  cli:graph-impact,blast-radius
  sdk:run-graph-why,blast-radius
omitted:
  tests: 1
```

#### 4. `specd graph impact --symbol "openSpecdHost" --direction dependents` (Ambiguity Case)

**After (`--format text`):**

```text
⚠ Ambiguous symbol "openSpecdHost": 3 candidates match. Traversal NOT performed (--direction was not applied).

Run again with one exact selector:
  1. specd graph impact --symbol "packages/sdk/src/composition/host-context.ts:function:openSpecdHost" --direction dependents
  2. specd graph impact --symbol "dev/scripts/spec-completeness-poc.ts:variable:openSpecdHost" --direction dependents
  3. specd graph impact --symbol "packages/sdk/test/composition/host-context.spec.ts:variable:openSpecdHost" --direction dependents
```

**After (`--format toon` / `--format json`):**

```yaml
status: ambiguous
symbol: openSpecdHost
directionApplied: false
candidates[3]{selector,line,command}:
  packages/sdk/src/composition/host-context.ts:function:openSpecdHost,100,"specd graph impact --symbol \"packages/sdk/src/composition/host-context.ts:function:openSpecdHost\" --direction dependents"
  dev/scripts/spec-completeness-poc.ts:variable:openSpecdHost,3845,"specd graph impact --symbol \"dev/scripts/spec-completeness-poc.ts:variable:openSpecdHost\" --direction dependents"
  packages/sdk/test/composition/host-context.spec.ts:variable:openSpecdHost,12,"specd graph impact --symbol \"packages/sdk/test/composition/host-context.spec.ts:variable:openSpecdHost\" --direction dependents"
```

#### 5. `specd graph hotspots --limit 5`

**After (`--format toon` / `--format json`):**

```yaml
totalSymbols: 35964
entries[5]{score,risk,selector,line,directCallers,fileImporters}:
  297,CRITICAL,packages/core/src/application/ports/change-repository.ts:class:ChangeRepository,65,108,74
  272,CRITICAL,packages/core/src/application/ports/spec-repository.ts:class:SpecRepository,103,98,69
meta:
  limit: 5
  hasMore: true
omitted:
  entries: 35959
  tests: 495
  expandCommand: specd graph hotspots --limit 50
```

## Specs affected

### New specs

None.

### Modified specs

- `cli:graph-search`: Redesign default `text`/`json`/`toon` output to a compact `rg`-style format with universal selectors, asymmetric exact/related quotas, limit/truncation metadata, cross-category `otherMatches` (up to 5 per non-requested category, deduplicated) when category filters are active, and `--detailed` for full payloads.
  - Depends on (added): none
  - Depends on (removed): none
- `cli:graph-impact`: Redesign default `text`/`json`/`toon` output to remove root/`impact:` duplication and opaque logical IDs, show all `depth=1` callers plus collapsed transitive blast radius (`--all-files` to expand), add `--detailed` for full evidence/semantic counts, and enforce actionable ambiguity output with exact selectors and `directionApplied: false` (absorbing `graph-impact-ambiguity-selectors`).
  - Depends on (added): none
  - Depends on (removed): none
- `cli:graph-hotspots`: Redesign default `text`/`json`/`toon` output to a flat tabular view with universal selectors and `meta`/`omitted` limit tracking, excluding multiline JSDoc comments unless `--docs` or `--detailed` is passed.
  - Depends on (added): none
  - Depends on (removed): none
- `sdk:run-graph-search`: Support cross-category `otherMatches` collection (up to 5 per non-requested category, deduplicated against primary symbol locations), universal selector projection, and `total`/`hasMore` truncation metadata so CLI/MCP hosts do not duplicate projection logic.
  - Depends on (added): none
  - Depends on (removed): none
- `sdk:run-graph-impact`: Project universal reusable selectors on resolved targets and ambiguity candidates (`directionApplied: false` semantics), while preserving full impact detail for `--detailed` consumers.
  - Depends on (added): none
  - Depends on (removed): none
- `sdk:run-graph-hotspots`: Project universal reusable selectors and expose `totalSymbols`/omitted counts alongside hotspot entries.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

Blast-radius analysis on the 6 primary files (`sdk:src/orchestration/run-graph-{search,impact,hotspots}.ts` and `cli:src/commands/graph/{search,impact,hotspots}.ts`, depth=1):

- **Overall risk**: `HIGH` (driven by `packages/sdk/src/orchestration/run-graph-impact.ts` [HIGH, 8 direct dependents] and `packages/cli/src/commands/graph/impact.ts` [MEDIUM, 5 direct dependents]; the other 4 files are `LOW`).
- **Affected files (9 total)**:
  - `packages/cli/src/commands/graph/search.ts` — compact/detailed CLI projection, `--detailed` / `--docs` flags, `text` renderer.
  - `packages/cli/src/commands/graph/impact.ts` — compact/detailed CLI projection, `--detailed` / `--all-files` flags, ambiguity formatting, `text` renderer.
  - `packages/cli/src/commands/graph/hotspots.ts` — compact/detailed CLI projection, `--detailed` / `--docs` flags, `text` renderer.
  - `packages/sdk/src/orchestration/run-graph-search.ts` — selector projection, `otherMatches` cross-category query & deduplication, limit/truncation metadata.
  - `packages/sdk/src/orchestration/run-graph-impact.ts` — selector projection for resolved targets and ambiguity candidates.
  - `packages/sdk/src/orchestration/run-graph-hotspots.ts` — selector projection and total/omitted metadata.
  - `packages/sdk/src/orchestration/index.ts`, `packages/cli/src/program.ts`, `packages/cli/src/graph-index-task.ts` — downstream barrels/registration (minimal or type-only impact).
- **Hotspot untouched**: `packages/cli/src/formatter.ts` (`parseFormat` score=227, `output` score=221, `CRITICAL`) does **not** need modification — `serializeOutput` already guarantees `json` and `toon` serialize the same object.
- **Tests**: Existing CLI and SDK tests asserting on default `json`/`toon`/`text` schemas for `graph search`, `graph impact`, and `graph hotspots` will need updating to cover both the new compact default and `--detailed` output.
- **Active change overlaps** (all currently in `designing` without `proposal.md`): `graph-flows-05-edge-resolution-provenance`, `graph-flows-07-impact-dispatch-hop`, `graph-flows-12-impact-affected-processes`, `graph-flows-15-call-site-search-surface`.

## Technical context

- **Prior exploration**: Grounded in `EXPLORATION_GRAPH_CLI_OUTPUT_OPTIMIZATION.md` (2026-10-23) with updates for current repo state (`declarationText` is already indexed and returned by `code-graph`).
- **Hexagonal layering**: `packages/sdk` remains host-agnostic orchestration (returning structured results + universal selectors + `otherMatches` / truncation metadata), while `packages/cli` owns delivery formatting (`text` rendering and compact vs. `--detailed` CLI view selection passed into `serializeOutput`).
- **Flag naming**: `--detailed` chosen over `--full` (which misleadingly implies omitted results) and `--verbose` (reserved for global CLI logging).
- **Cross-category `otherMatches` choice**: Always-on (capped at **5 per non-requested category**, deduplicated against primary shown symbols, omitting empty categories) was chosen over a single shared pool of 5 (which would let high-volume `files` starve `specs`/`documents`), over 0-hit-only fallback, and over counts-only summaries so partial parser/indexing misses are immediately visible without an extra tool call.
- **Deprecated change**: `graph-impact-ambiguity-selectors` was discarded on 2026-12-19 and its requirements are absorbed into `cli:graph-impact` and `sdk:run-graph-impact` here.
- **Current deduplication behavior**: Live testing confirmed `provider.search` already omits exact symbol declaration lines from `files` results when searching all categories, whereas `runGraphSearch` (`packages/sdk/src/orchestration/run-graph-search.ts:228-330`) performs no cross-category deduplication when combining filtered primary results with secondary `otherMatches`.

- **Compact row columns (`selector` + `line`)**: Default compact symbol rows across `search`, `impact`, and `hotspots` emit `selector` (`<projectRelativePath>:<kind>:<qualifiedIdentifier>`) + `line` without separate redundant `path`/`kind`/`name` columns (~40% fewer tokens per row; full split fields remain available under `--detailed`).
- **`declarationText` policy**: Included by default only on `exactSymbols` in `graph search` (normalized and truncated to a single line, max ~120 chars), omitted on `relatedSymbols` by default, and available in full via `--detailed`.
- **Transitive blast-radius cap (`--depth` vs `--all-files` orthogonality)**: Default `graph impact` output shows all `depth = 1` entries and caps `depth >= 2` transitive entries at **5** + collapsed per-workspace counts. `--depth <n>` (default `3`) controls traversal depth for computing `risk`, `transitiveDeps`, workspace breakdown, and `affectedSpecs`, while `--all-files` explicitly uncollapses the `depth >= 2` list. Passing an explicit `--depth <n>` (`n >= 2`) keeps the top-5 cap unless `--all-files` is also passed.
- **Documentation & help alignment**: CLI `--help` schema descriptions, `docs/cli/graph.md`, `docs/guide/code-graph.md`, and any built-in guide/skill references to `graph search`, `graph impact`, and `graph hotspots` outputs and flags (`--detailed`, `--all-files`, `--docs`, `otherMatches`, universal selectors) must be updated to clearly document this behavior.

## Open questions

None — all open questions resolved prior to spec authoring.
