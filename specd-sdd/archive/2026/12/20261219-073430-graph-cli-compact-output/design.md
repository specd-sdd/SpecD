# Design: graph-cli-compact-output

## Overview

This design establishes a unified, compact, `rg`-style default output contract across `text`, `json`, and `toon` for `specd graph search`, `specd graph impact`, and `specd graph hotspots`, while preserving full internal SDK payloads behind an explicit `--detailed` flag.

Core architectural invariants:

- **JSON / TOON parity**: `packages/cli/src/formatter.ts` (`serializeOutput(data, format)`) remains untouched. Both `json` and `toon` serialize the exact same flat in-memory object (`data`), enabling `@toon-format/toon` to emit tabular blocks (`entries[N]{col1,col2}:`) automatically.
- **Hexagonal boundaries**: `packages/sdk` owns host-agnostic orchestration, universal selector projection, cross-category `otherMatches` collection and deduplication, and `meta` truncation metadata. `packages/cli` owns delivery flags (`--detailed`, `--docs`, `--all-files`), compact vs. detailed CLI view projection, and `text` formatting. No I/O occurs in projection helpers.
- **Cross-platform paths**: Universal selectors always use POSIX `/` separators derived from `projectRelativePath` (normalized via LF / POSIX path rules per `default:_global/cross-platform`).

## Affected areas

Blast-radius analysis (`specd graph impact --file ... --direction dependents --depth 1`) confirmed overall risk **HIGH** across 9 affected files:

| File                                                                         |       Risk | Symbols / Role                                                                                                                   | Required Changes                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------: | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/sdk/src/orchestration/run-graph-search.ts`                         |        LOW | `runGraphSearch`, `RunGraphSearchInput`, `RunGraphSearchResult`, `ProjectedSymbolGroup`, `ProjectedSymbolHit`                    | Project `selector` on symbol groups and hits; add cross-category `otherMatches` (up to 5 per non-requested category, deduplicated against primary symbol declarations) when `categories` is a strict subset; expose `meta: { limit, hasMore }`.                                                              |
| `packages/sdk/src/orchestration/run-graph-impact.ts`                         |   **HIGH** | `runGraphImpact`, `ResolvedSymbolImpactResult`, `SymbolAmbiguousImpactResult`, `ProjectedAffectedSymbol`                         | Project `selector` on resolved targets, affected symbols, and ambiguity `candidates[]`; add `directionApplied: false` and `direction` on `SymbolAmbiguousImpactResult`. Preserve all existing fields for `--detailed` and non-CLI SDK consumers.                                                             |
| `packages/sdk/src/orchestration/run-graph-hotspots.ts`                       |        LOW | `runGraphHotspots`, `RunGraphHotspotsResult`, `ProjectedHotspotEntry`                                                            | Project `selector` on every hotspot entry; expose `meta: { limit, hasMore }`.                                                                                                                                                                                                                                |
| `packages/sdk/src/orchestration/index.ts`                                    |        LOW | Public orchestration barrel                                                                                                      | Re-export new SDK types (`SearchOtherMatch`, `SearchResultMeta`, `HotspotsResultMeta`, `formatUniversalSelector`).                                                                                                                                                                                           |
| `packages/cli/src/commands/graph/search.ts`                                  |        LOW | `registerGraphSearch`                                                                                                            | Add `--detailed` and `--docs` flags; project default compact view (`exactSymbols`, `relatedSymbols`, `files`, `specs`, `documents`, `otherMatches`, `meta`, `omitted`) vs. `--detailed` passthrough; update `text` renderer and `--help` schema.                                                             |
| `packages/cli/src/commands/graph/impact.ts`                                  | **MEDIUM** | `registerGraphImpact`, `handleSymbolImpact`, `handleFilesImpact`, `handleSpecImpact`, `handlePublicExportImpact`, `formatImpact` | Add `--detailed` and `--all-files` flags; project flat compact view (all `depth=1` + top-5 `depth>=2` + workspace summary + `expandCommand`, orthogonal to `--depth`); implement actionable ambiguity output (`directionApplied: false`, `selector`, `command`); update `text` renderer and `--help` schema. |
| `packages/cli/src/commands/graph/hotspots.ts`                                |        LOW | `registerGraphHotspots`                                                                                                          | Add `--detailed` and `--docs` flags; project flat compact view (`totalSymbols`, `entries` with `score`, `risk`, `selector`, `line`, `directCallers`, `fileImporters`, `meta`, `omitted`); update `text` renderer and `--help` schema.                                                                        |
| `docs/cli/graph.md`, `docs/guide/code-graph.md`, `docs/cli/cli-reference.md` |        LOW | Reference documentation                                                                                                          | Document compact default schemas, `--detailed`, `--docs`, `--all-files`, `--depth` orthogonality, `otherMatches`, and universal selectors.                                                                                                                                                                   |

**Untouched CRITICAL hotspot**: `packages/cli/src/formatter.ts` (`parseFormat` score=227, `output` score=221) requires zero edits.

## New constructs

### 1. `packages/sdk/src/orchestration/graph-selector.ts`

Pure, stateless domain/orchestration helper (no I/O, named exports, strict TS):

```typescript
export interface UniversalSelectorInput {
  readonly projectRelativePath: string
  readonly kind: string
  readonly name: string
  readonly ownerName?: string | undefined
  readonly qualifiedName?: string | undefined
}

/**
 * Formats a deterministic, edit-resilient universal symbol selector:
 * `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
 * Normalizes path separators to POSIX `/`.
 */
export function formatUniversalSelector(input: UniversalSelectorInput): string {
  const normalizedPath = input.projectRelativePath.replace(/\\/g, '/')
  const qualified =
    input.qualifiedName !== undefined && input.qualifiedName.length > 0
      ? input.qualifiedName
      : input.ownerName !== undefined && input.ownerName.length > 0
        ? `${input.ownerName}.${input.name}`
        : input.name
  return `${normalizedPath}:${input.kind}:${qualified}`
}

/**
 * Normalizes declaration text to a single line (collapsing CRLF/LF and runs of
 * whitespace) and truncates to `maxLength` (default 120) with `...` suffix.
 */
export function normalizeDeclarationText(raw: string, maxLength = 120): string {
  const collapsed = raw.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (collapsed.length <= maxLength) {
    return collapsed
  }
  return `${collapsed.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
}
```

### 2. `packages/cli/src/commands/graph/compact-views.ts`

Pure CLI delivery view-projection helpers (strict TS, `exactOptionalPropertyTypes` compliant, no I/O):

```typescript
export interface CompactMeta {
  readonly limit: number
  readonly hasMore: boolean
}

export interface CompactOmitted {
  readonly tests?: number
  readonly ignored?: number
  readonly entries?: number
  readonly transitiveFiles?: number
  readonly relatedSymbols?: number
  readonly expandCommand?: string
}

export interface CompactExactSymbolRow {
  readonly workspace: string
  readonly selector: string
  readonly line: number
  readonly declarationText?: string
  readonly comment?: string
  readonly snippet?: string
}

export interface CompactRelatedSymbolRow {
  readonly workspace: string
  readonly selector: string
  readonly line: number
  readonly comment?: string
  readonly snippet?: string
}

export interface CompactFileMatchRow {
  readonly line: number
  readonly col: number
  readonly text: string
  readonly snippet?: string
}

export interface CompactFileEntry {
  readonly workspace: string
  readonly path: string
  readonly totalMatches: number
  readonly matches: readonly CompactFileMatchRow[]
}

export interface CompactSpecRow {
  readonly workspace: string
  readonly specId: string
  readonly path: string
  readonly line: number
  readonly snippet?: string
  readonly content?: string
}

export interface CompactDocumentRow {
  readonly workspace: string
  readonly path: string
  readonly line: number
  readonly snippet?: string
}

export interface CompactOtherMatchRow {
  readonly type: 'symbol' | 'file' | 'spec' | 'document'
  readonly path: string
  readonly line: number
  readonly label: string
}

export interface CompactGraphSearchView {
  readonly query: string
  readonly exactSymbols?: readonly CompactExactSymbolRow[]
  readonly relatedSymbols?: readonly CompactRelatedSymbolRow[]
  readonly files?: readonly CompactFileEntry[]
  readonly specs?: readonly CompactSpecRow[]
  readonly documents?: readonly CompactDocumentRow[]
  readonly otherMatches?: readonly CompactOtherMatchRow[]
  readonly meta: CompactMeta
  readonly omitted?: CompactOmitted
}

export interface CompactImpactCallerRow {
  readonly path: string
  readonly line: number
  readonly caller: string
}

export interface CompactTransitiveRow {
  readonly depth: number
  readonly path: string
  readonly line: number
  readonly caller: string
}

export interface CompactImpactSpecRow {
  readonly specId: string
  readonly relation: 'direct' | 'blast-radius'
}

export interface CompactResolvedImpactView {
  readonly status: 'resolved'
  readonly target: {
    readonly selector: string
    readonly line?: number
  }
  readonly metrics: {
    readonly risk: string
    readonly direction: string
    readonly depth: number
    readonly directDeps: number
    readonly transitiveDeps: number
    readonly affectedFiles: number
  }
  readonly directCallers: readonly CompactImpactCallerRow[]
  readonly transitiveFiles?: readonly CompactTransitiveRow[]
  readonly transitiveByWorkspace?: Readonly<Record<string, number>>
  readonly specs?: readonly CompactImpactSpecRow[]
  readonly omitted?: CompactOmitted
}

export interface CompactAmbiguousCandidateRow {
  readonly selector: string
  readonly line: number
  readonly command: string
}

export interface CompactAmbiguousImpactView {
  readonly status: 'ambiguous'
  readonly symbol: string
  readonly directionApplied: false
  readonly candidates: readonly CompactAmbiguousCandidateRow[]
}

export interface CompactHotspotRow {
  readonly score: number
  readonly risk: string
  readonly selector: string
  readonly line: number
  readonly directCallers: number
  readonly fileImporters: number
  readonly comment?: string
}

export interface CompactGraphHotspotsView {
  readonly totalSymbols: number
  readonly entries: readonly CompactHotspotRow[]
  readonly meta: CompactMeta
  readonly omitted?: CompactOmitted
}
```

## Data models & Contracts

### SDK Additions (Backwards-Compatible Additive Fields)

1. **`RunGraphSearchResult`** (`packages/sdk/src/orchestration/run-graph-search.ts`):
   - `ProjectedSymbolGroup`: adds `readonly selector: string`.
   - `ProjectedSymbolHit.symbol`: adds `readonly selector: string`.
   - `RunGraphSearchResult`: adds:
     - `readonly otherMatches?: readonly SearchOtherMatch[]` (populated only when `input.categories` is a strict subset of `['symbols', 'files', 'specs', 'documents']` and at least one secondary match survives deduplication).
     - `readonly meta: { readonly limit: number; readonly hasMore: boolean }`.
   - `SearchOtherMatch`:
     ```typescript
     export interface SearchOtherMatch {
       readonly type: 'symbol' | 'file' | 'spec' | 'document'
       readonly path: string
       readonly line: number
       readonly label: string
     }
     ```
2. **`RunGraphImpactResult`** (`packages/sdk/src/orchestration/run-graph-impact.ts`):
   - `ResolvedSymbolImpactResult`: adds `readonly selector: string` on target and `readonly selector?: string` on affected symbol entries.
   - `SymbolAmbiguousImpactResult`: adds `readonly directionApplied: false`, `readonly direction: string`, and `readonly selector: string` on every `candidates[]` entry.
3. **`RunGraphHotspotsResult`** (`packages/sdk/src/orchestration/run-graph-hotspots.ts`):
   - `ProjectedHotspotEntry`: adds `readonly selector: string`.
   - `RunGraphHotspotsResult`: adds `readonly meta: { readonly limit: number; readonly hasMore: boolean }`.

### CLI Flag Contracts

| Command                | New Flags                   | Semantics                                                                                                                                                                                                                                                      |
| ---------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `specd graph search`   | `--detailed`, `--docs`      | Default: compact view. `--docs`: adds cleaned comments to compact symbol rows. `--detailed`: returns full SDK `RunGraphSearchResult` in `json`/`toon` and full verbose layout in `text`.                                                                       |
| `specd graph impact`   | `--detailed`, `--all-files` | Default: compact flat view with all `depth=1` and top-5 `depth>=2` + workspace summary. `--all-files`: uncollapses all `depth>=2` entries (orthogonal to `--depth <n>`). `--detailed`: returns full SDK `RunGraphImpactResult` and verbose evidence in `text`. |
| `specd graph hotspots` | `--detailed`, `--docs`      | Default: compact tabular view without JSDoc comments. `--docs`: adds cleaned comments. `--detailed`: returns full SDK `RunGraphHotspotsResult`.                                                                                                                |

## Approach & Execution flow

### 1. `runGraphSearch` (`packages/sdk/src/orchestration/run-graph-search.ts`)

1. Determine `requestedCategories = input.categories?.length ? input.categories : ALL_CATEGORIES` (`['symbols', 'files', 'specs', 'documents']`), and `effectiveLimit = input.limit ?? 20`.
2. Execute primary `provider.search({ ...searchInput, categories: requestedCategories, limit: effectiveLimit + 1 })` (fetching `limit + 1` or checking `omittedMatches` to compute accurate `hasMore` without extra queries, then slicing each category to `effectiveLimit`).
3. Project `symbols`, `files`, `specs`, `documents`, attaching `selector = formatUniversalSelector(...)` to each symbol group and symbol hit (resolving `ownerName` from `logicalTarget.qualifiedName` or `parentId` symbol name if present, without extra store queries).
4. Compute `meta = { limit: effectiveLimit, hasMore }`.
5. **Cross-category `otherMatches`** (only when `requestedCategories.length < ALL_CATEGORIES.length`):
   - Compute `remainingCategories = ALL_CATEGORIES.filter(c => !requestedCategories.includes(c))`.
   - Call `provider.search({ ...searchInput, categories: remainingCategories, limit: 5, includeSnippet: false })` on the same open provider.
   - Build a deduplication set `shownSymbolLocations = Set<string>` of `${projectRelativePath}:${line}` from all primary symbol declarations and hits.
   - Collect up to **5** matches per non-requested category in deterministic order (`symbol`, `file`, `spec`, `document`):
     - For `files`: flatten top file matches, skipping any match whose `${projectRelativePath}:${range.startLine}` is in `shownSymbolLocations`, taking up to 5 total `file` entries.
     - For `symbols`: up to 5 entries with `label = selector`.
     - For `specs`: up to 5 entries with `label = specId`.
     - For `documents`: up to 5 entries with `label = projectRelativePath`.
   - Omit categories with 0 matches. If `otherMatches.length > 0`, attach `otherMatches` to `RunGraphSearchResult`.

### 2. CLI `graph search` (`packages/cli/src/commands/graph/search.ts`)

1. Parse `--detailed` and `--docs` options alongside existing options.
2. Invoke `runGraphSearch(ctx, input)`.
3. If `--detailed` is true:
   - `json`/`toon`: call `output(result, format)` directly (preserves full SDK payload).
   - `text`: render existing detailed text layout.
4. Otherwise (default compact mode):
   - Project `CompactGraphSearchView`:
     - Partition `result.symbols` into `exactSymbols` (`matchTier` in `['exact-logical-identity', 'exact-public-binding', 'exact-declaration-case', 'exact-declaration-ci']`) and `relatedSymbols` (all other tiers).
     - On `exactSymbols`: include `workspace`, `selector`, `line`, plus `declarationText = normalizeDeclarationText(hit.declarationText, 120)` if defined, `comment` only if `--docs`, `snippet` only if `--snippet`.
     - On `relatedSymbols`: include `workspace`, `selector`, `line`, `comment` only if `--docs`, `snippet` only if `--snippet` (never `declarationText` in compact default).
     - On `files`: emit flat `matches: [{ line, col, text, ...(snippet) }]`.
     - Omit any category array that is empty.
     - Include `otherMatches` if present and non-empty.
     - Include `meta: result.meta`.
     - Include `omitted` only when at least one omitted count (`tests > 0`, `ignored > 0`) or `hasMore` (`expandCommand`) is present.
   - `json`/`toon`: call `output(compactView, format)`.
   - `text`: render `rg`-style compact text mirroring `compactView`.

### 3. `runGraphImpact` & CLI `graph impact`

1. In `runGraphImpact`:
   - Project `selector` onto resolved symbol targets, affected symbols, and every `SymbolAmbiguousImpactResult.candidates[]` entry using `formatUniversalSelector`.
   - On `SymbolAmbiguousImpactResult`, attach `directionApplied: false` and `direction: normalizedDirection`.
2. In CLI `graph impact`:
   - Parse `--detailed` and `--all-files` options.
   - **Ambiguous symbol branch**:
     - Build retry command per candidate: `specd graph impact --symbol "${candidate.selector}" --direction ${direction}`.
     - Compact `json`/`toon`: emit `CompactAmbiguousImpactView` (`status: "ambiguous"`, `symbol`, `directionApplied: false`, `candidates: [{ selector, line, command }]`).
     - `text`: print explicit warning (`Ambiguous symbol "<name>": <N> candidates match. Traversal NOT performed (--direction was not applied).`) followed by numbered retry commands.
   - **Resolved impact branch**:
     - If `--detailed`: preserve full SDK output in `json`/`toon` and full verbose sections in `text`.
     - Otherwise (compact default):
       - Partition affected symbols/files into `directCallers` (`depth === 1`, 100% shown) and transitive (`depth >= 2`).
       - If `--all-files` is false and transitive entries > 5: slice `transitiveFiles` to top 5 (ordered by lowest depth, then path/line), compute `transitiveByWorkspace` counts for omitted entries, and set `omitted.transitiveFiles` + `omitted.expandCommand` (replaying current selector, `--depth`, `--direction`, and adding `--all-files`).
       - If `--all-files` is true: include all transitive entries without collapsing.
       - Flatten `specs` to `[{ specId, relation: minDepth === 0 ? 'direct' : 'blast-radius' }]`.
       - `json`/`toon`: call `output(compactView, format)`.
       - `text`: render compact `Impact:` header, 1-line `Summary:`, `Direct callers`, collapsed `Transitive blast radius` (only if `transitiveDeps > 0`), `Affected specs`, and concise omission footer.

### 4. `runGraphHotspots` & CLI `graph hotspots`

1. In `runGraphHotspots`:
   - Project `selector = formatUniversalSelector(...)` on each entry.
   - Compute `meta = { limit: effectiveLimit, hasMore: totalSymbols > entries.length }`.
2. In CLI `graph hotspots`:
   - Parse `--detailed` and `--docs` options.
   - If `--detailed`: emit full SDK payload in `json`/`toon` and detailed table in `text`.
   - Otherwise (compact default):
     - Project `CompactGraphHotspotsView` (`totalSymbols`, `entries` with `score`, `risk`, `selector`, `line`, `directCallers`, `fileImporters`, plus `comment` only if `--docs`, `meta`, `omitted` omitting zero counts and adding `expandCommand` when `hasMore`).
     - `json`/`toon`: call `output(compactView, format)`.
     - `text`: render compact ranked table (or `No hotspots found.` when empty).

## Error handling & Edge cases

- **Zero primary hits with non-empty `otherMatches`**: Primary category is omitted (or shown as 0 in `text`), while `otherMatches` still renders up to 5 hits per non-requested category so agents do not falsely conclude a symbol/term is absent.
- **All 4 categories requested (no `--symbols`/`--files`/`--specs`/`--documents`)**: `otherMatches` is not queried and not emitted.
- **Exact deduplication boundary**: File matches in `otherMatches` matching `${projectRelativePath}:${line}` of any primary symbol declaration or hit are skipped; if a file has other matches on different lines, those remain eligible (up to the 5-item cap for `file`).
- **`--depth 1` in `graph impact`**: `transitiveDeps === 0`; `transitiveFiles`, `transitiveByWorkspace`, and `omitted.transitiveFiles` are omitted.
- **Explicit `--depth 2+` without `--all-files`**: Traversal runs to the requested depth for `risk`, `transitiveDeps`, workspace breakdown, and `specs`, while `transitiveFiles` remains capped at 5 unless `--all-files` is also passed.
- **Multiline / CRLF `declarationText`**: Normalized via `normalizeDeclarationText` (LF/CRLF -> space, collapsed whitespace, truncated at 120 chars with `...`).
- **Windows paths**: `formatUniversalSelector` replaces `\` with `/` so selectors are identical on macOS, Linux, and Windows (`default:_global/cross-platform`).
- **Existing error codes preserved**: Mutually exclusive `--config`/`--path` (exit 1), missing/multiple impact target families (exit 1), `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` (exit 3) remain unchanged.

## Key decisions

- **JSON === TOON single-object invariant**: Rejected separate TOON-only schemas; keeping one compact object guarantees parity and lets `@toon-format/toon` emit compact tables automatically.
- **Flag name `--detailed`**: Rejected `--full` (implies results are missing) and `--verbose` (collides with global logging).
- **Compact symbol rows (`selector` + `line`)**: Rejected duplicating `path`, `kind`, `name`, and `selector` on the same row; `selector` encodes `<path>:<kind>:<qualifiedIdentifier>`, cutting ~40% of row tokens while remaining directly usable in `graph impact --symbol`.
- **`declarationText` on `exactSymbols` only by default**: Balances zero-extra-read ergonomics for exact hits against token economy on related hits.
- **Per-category cap of 5 for `otherMatches`**: Rejected a shared global pool of 5 so high-volume `files` hits never starve `specs` or `documents`.
- **Orthogonal `--depth` and `--all-files`**: Prevents explicit `--depth 2`/`--depth 3` calls from dumping hundreds of transitive files while preserving accurate depth-N risk and workspace summaries.

## Trade-offs

- **One extra provider search call when category-filtered (`otherMatches`)** → Mitigated by reusing the already-open `CodeGraphProvider`, passing `includeSnippet: false` and `limit: 5`, and skipping entirely when all 4 categories are requested.
- **Breaking default CLI JSON schema for existing tests/scripts expecting raw SDK fields** → Mitigated by updating CLI tests in the same change and preserving the full raw SDK payload under `--detailed` (while SDK functions themselves remain backwards-compatible additive extensions).

## Spec impact

- Modified specs: `sdk:run-graph-search`, `sdk:run-graph-impact`, `sdk:run-graph-hotspots`, `cli:graph-search`, `cli:graph-impact`, `cli:graph-hotspots`.
- Dependent specs (`cli:entrypoint`, `cli:graph-cli-context`, `sdk:composition`): unaffected; no upstream contract broken.
- Active overlaps (`graph-flows-05/07/12/15`, all in `designing` without `proposal.md`): additive fields introduced by `graph-flows-*` (`affectedProcesses`, `via dispatch`, `trust`) will naturally plug into the compact view and `--detailed` view once merged.

## Dependency map

```mermaid
graph LR
  CliSearch["cli:graph-search"] -. calls .-> SdkSearch["sdk:run-graph-search"]
  CliImpact["cli:graph-impact"] -. calls .-> SdkImpact["sdk:run-graph-impact"]
  CliHotspots["cli:graph-hotspots"] -. calls .-> SdkHotspots["sdk:run-graph-hotspots"]
  SdkSearch -. uses .-> SelectorHelper["graph-selector.ts"]
  SdkImpact -. uses .-> SelectorHelper
  SdkHotspots -. uses .-> SelectorHelper
  CliSearch -. uses .-> CompactViews["compact-views.ts"]
  CliImpact -. uses .-> CompactViews
  CliHotspots -. uses .-> CompactViews
  CompactViews -. passes data to .-> Formatter["cli:formatter.ts (untouched)"]
```

```
┌─────────────────────────┐      ┌──────────────────────────┐
│ CLI Commands            │      │ SDK Orchestration        │
│ search.ts               │─────▶│ run-graph-search.ts      │
│ impact.ts [MEDIUM]      │─────▶│ run-graph-impact.ts[HIGH]│
│ hotspots.ts             │─────▶│ run-graph-hotspots.ts    │
└───────────┬─────────────┘      └────────────┬─────────────┘
            │                                 │
            ▼                                 ▼
┌─────────────────────────┐      ┌──────────────────────────┐
│ compact-views.ts (new)  │      │ graph-selector.ts (new)  │
└───────────┬─────────────┘      └──────────────────────────┘
            │
            ▼
┌─────────────────────────┐
│ formatter.ts [CRITICAL] │  (untouched — JSON === TOON)
└─────────────────────────┘
```

## Documentation updates

The implementation MUST update documentation to keep CLI help and user/agent guides aligned:

- CLI `--help` output schema blocks in `packages/cli/src/commands/graph/search.ts`, `impact.ts`, and `hotspots.ts`.
- `docs/cli/graph.md` — document compact default output, `--detailed`, `--docs`, `--all-files`, `--depth` orthogonality, `otherMatches`, and universal selectors.
- `docs/guide/code-graph.md` — update agent workflow examples to reflect compact `toon` output, universal selectors, and ambiguity retry guidance.
- `docs/cli/cli-reference.md` — update `graph hotspots` (and `search`/`impact` references) with `--detailed`, `--docs`, and `--all-files`.

## Testing

### Automated tests (Vitest, mirrored `test/` per `default:_global/testing`)

1. **`packages/sdk/test/orchestration/graph-selector.spec.ts`** (new):
   - Formats root symbols (`<path>:<kind>:<name>`) and member symbols (`<path>:<kind>:<Owner>.<member>`), normalizes Windows `\` to `/`, and truncates multiline/CRLF `declarationText` at 120 chars.
2. **`packages/sdk/test/orchestration/run-graph-search.spec.ts`** (updated):
   - Projects `selector` on symbol groups and hits without extra store queries.
   - Filtered `categories: ['symbols']` populates `otherMatches` with up to 5 items per non-requested category, deduplicates file matches on returned symbol declaration lines, and omits empty categories.
   - Unfiltered search omits `otherMatches`.
   - Exposes `meta: { limit, hasMore }`.
3. **`packages/sdk/test/orchestration/run-graph-impact.spec.ts`** (updated):
   - Projects `selector` on resolved targets, affected symbols, and every ambiguity candidate.
   - Ambiguous symbol result exposes `status: 'ambiguous'`, `directionApplied: false`, `direction`, and never invokes traversal.
4. **`packages/sdk/test/orchestration/run-graph-hotspots.spec.ts`** (updated):
   - Projects `selector` on each hotspot entry and exposes `meta: { limit, hasMore }`.
5. **`packages/cli/test/commands/graph/search.spec.ts`** (updated):
   - Verifies JSON === TOON parity in compact default mode (`exactSymbols` with truncated 1-line `declarationText`, `relatedSymbols` without `declarationText`, flat `files` matches, `otherMatches`, `meta`, `omitted`, no `logical|2|...` or empty category arrays).
   - Verifies `--docs` adds cleaned comments without full internals, and `--detailed` restores full SDK payload in `text`, `json`, and `toon`.
6. **`packages/cli/test/commands/graph/impact.spec.ts`** (updated):
   - Verifies compact default view removes root/`impact:` duplication, shows all `depth=1` callers, caps `depth>=2` at 5 + workspace summary + `expandCommand` even with explicit `--depth 2`.
   - Verifies `--all-files` uncollapses all `depth>=2` entries.
   - Verifies `--detailed` restores full SDK payload and evidence blocks.
   - Verifies ambiguous symbol output in `text`, `json`, and `toon` (`directionApplied: false`, exact selectors, retry commands).
7. **`packages/cli/test/commands/graph/hotspots.spec.ts`** (updated):
   - Verifies compact default JSON === TOON parity without multiline JSDoc comments, `No hotspots found.` empty state, `--docs` comment inclusion, `--detailed` full payload, and `--help` documentation.

### Manual / E2E verification

```bash
pnpm build && pnpm typecheck && pnpm test
node packages/cli/dist/index.js graph search "runGraphImpact" --symbols --limit 3 --format toon
node packages/cli/dist/index.js graph search "runGraphImpact" --symbols --limit 3 --detailed --format toon
node packages/cli/dist/index.js graph impact --symbol "runGraphImpact" --direction dependents --depth 3 --format toon
node packages/cli/dist/index.js graph impact --symbol "openSpecdHost" --direction dependents --format text
node packages/cli/dist/index.js graph hotspots --limit 5 --format toon
```

Expected: compact `toon` outputs are < 2 KB, tabular, free of `logical|2|...` IDs, match `json` field-for-field, and `--detailed` restores the complete SDK payloads.

## Open questions

None.
