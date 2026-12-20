# Tasks: graph-cli-compact-output

## 1. SDK Selector & Normalization Helpers

- [x] 1.1 Create universal selector and declaration-text helper module
      `packages/sdk/src/orchestration/graph-selector.ts`: `formatUniversalSelector`, `normalizeDeclarationText`, `UniversalSelectorInput` — implement pure formatting of `<projectRelativePath>:<kind>:<qualifiedIdentifier>` (normalizing `\` to `/`) and single-line 120-char declaration-text truncation
      Approach: pure functions with zero I/O, strict TS (`exactOptionalPropertyTypes`), named exports only; `<Owner>.<member>` when `ownerName` or `qualifiedName` is present, otherwise `<name>`
      (Req: Universal selector projection)
- [x] 1.2 Export new selector and metadata types from SDK orchestration barrel
      `packages/sdk/src/orchestration/index.ts`: barrel exports — re-export `formatUniversalSelector`, `normalizeDeclarationText`, `SearchOtherMatch`, `SearchResultMeta`, and `HotspotsResultMeta`
      Approach: named re-exports with `.js` ESM extensions matching `default:_global/conventions`
      (Req: Universal selector projection)
- [x] 1.3 Add unit tests for `graph-selector.ts`
      `packages/sdk/test/orchestration/graph-selector.spec.ts`: new test file — verify root symbols, member symbols, Windows backslash normalization, and CRLF/multiline declaration truncation at 120 chars
      Approach: Vitest Given/When/Then unit tests with no FS/IO dependencies
      (Req: Universal selector projection)

## 2. SDK Orchestration Updates

- [x] 2.1 Add universal selector projection and `meta` to `runGraphSearch`
      `packages/sdk/src/orchestration/run-graph-search.ts`: `runGraphSearch`, `ProjectedSymbolGroup`, `ProjectedSymbolHit`, `RunGraphSearchResult` — attach `selector` via `formatUniversalSelector` and expose `meta: { limit, hasMore }`
      Approach: fetch `effectiveLimit + 1` (or inspect `omittedMatches`) to set accurate `hasMore`, slice to `effectiveLimit`, and derive `selector` purely from projected metadata without extra store queries
      (Req: Universal selector projection, Limit and truncation metadata)
- [x] 2.2 Implement cross-category `otherMatches` with deduplication in `runGraphSearch`
      `packages/sdk/src/orchestration/run-graph-search.ts`: `runGraphSearch` — when `input.categories` is a strict subset of the 4 categories, query non-requested categories with `limit: 5` and `includeSnippet: false`, deduplicate file matches on exact `projectRelativePath:line` of primary symbols, omit empty categories, and return under `otherMatches`
      Approach: reuse the open `CodeGraphProvider`, build a `Set<string>` of primary symbol `projectRelativePath:line` keys, cap each non-requested category independently at 5, and omit `otherMatches` when all 4 categories are requested
      (Req: Cross-category secondary matches)
- [x] 2.3 Update `runGraphSearch` unit tests
      `packages/sdk/test/orchestration/run-graph-search.spec.ts`: existing test suite — add scenarios for universal selector projection, filtered `otherMatches` (per-category cap 5, deduplication, omitted empty categories), unfiltered omission of `otherMatches`, and `meta: { limit, hasMore }`
      Approach: mock `CodeGraphProvider` ports cleanly without `as unknown as Port`
      (Req: Universal selector projection, Cross-category secondary matches, Limit and truncation metadata)
- [x] 2.4 Add universal selector projection and ambiguity metadata to `runGraphImpact`
      `packages/sdk/src/orchestration/run-graph-impact.ts`: `runGraphImpact`, `ResolvedSymbolImpactResult`, `SymbolAmbiguousImpactResult` — attach `selector` to resolved targets, affected symbols, and ambiguity `candidates[]`; add `directionApplied: false` and `direction` on `SymbolAmbiguousImpactResult`
      Approach: pure projection via `formatUniversalSelector` after resolution/traversal; preserve all existing fields so `--detailed` and non-CLI consumers remain backwards-compatible
      (Req: Universal selector projection and ambiguity metadata)
- [x] 2.5 Update `runGraphImpact` unit tests
      `packages/sdk/test/orchestration/run-graph-impact.spec.ts`: existing test suite — verify `selector` on resolved targets/affected symbols and `directionApplied: false` + `candidates[].selector` on ambiguous results without invoking traversal
      Approach: Vitest Given/When/Then unit tests with complete port mocks
      (Req: Universal selector projection and ambiguity metadata)
- [x] 2.6 Add universal selector and `meta` projection to `runGraphHotspots`
      `packages/sdk/src/orchestration/run-graph-hotspots.ts`: `runGraphHotspots`, `ProjectedHotspotEntry`, `RunGraphHotspotsResult` — attach `selector` to each entry and expose `meta: { limit, hasMore }`
      Approach: pure projection via `formatUniversalSelector` and `hasMore = totalSymbols > entries.length`
      (Req: Universal selector and limit metadata projection)
- [x] 2.7 Update `runGraphHotspots` unit tests
      `packages/sdk/test/orchestration/run-graph-hotspots.spec.ts`: existing test suite — verify `entries[].selector` and `meta: { limit, hasMore }` without extra store queries
      Approach: Vitest Given/When/Then unit tests
      (Req: Universal selector and limit metadata projection)

## 3. CLI Compact Views & Formatting

- [x] 3.1 Create compact view projection types and builders for search, impact, and hotspots
      `packages/cli/src/commands/graph/compact-views.ts`: `projectCompactSearch`, `projectCompactImpact`, `projectCompactAmbiguousImpact`, `projectCompactHotspots` — build the flat, tabular-friendly objects shared identically by `json` and `toon`
      Approach: enforce `exactOptionalPropertyTypes`, omit empty category arrays and zero-valued `omitted` counts, include `selector` + `line` without redundant `path`/`kind`/`name`, truncate `declarationText` to 1 line (120 chars) on `exactSymbols` only, and collapse `depth >= 2` impact transitives to top 5 + `transitiveByWorkspace` + `expandCommand` unless `allFiles` is true
      (Req: Compact default output and --detailed flag, Compact default output, transitive collapsing, and --detailed flag, Output format)
- [x] 3.2 Implement compact `text` renderers mirroring the compact view structures
      `packages/cli/src/commands/graph/compact-views.ts`: `formatCompactSearchText`, `formatCompactImpactText`, `formatCompactAmbiguousImpactText`, `formatCompactHotspotsText` — render `rg`-style scannable terminal output with limit/omission hints and actionable ambiguity retry commands
      Approach: consume the same `Compact*View` objects so `text`, `json`, and `toon` stay structurally synchronized
      (Req: Compact default output and --detailed flag, Actionable symbol ambiguity with exact selectors, Output format)

## 4. CLI Command Integration & Tests

- [x] 4.1 Wire `--detailed`, `--docs`, compact view, `otherMatches`, and updated `--help` into `graph search`
      `packages/cli/src/commands/graph/search.ts`: `registerGraphSearch` — add `--detailed` and `--docs` flags, route default output through `projectCompactSearch` / `formatCompactSearchText`, route `--detailed` to full SDK output, and update `--help` schema documentation
      Approach: pass `compactView` (or full `result` when `--detailed`) to `output(data, format)` in `packages/cli/src/formatter.ts` without modifying `formatter.ts`
      (Req: Compact default output and --detailed flag, Cross-category otherMatches in filtered search, Declaration text in search output)
- [x] 4.2 Update `graph search` CLI tests
      `packages/cli/test/commands/graph/search.spec.ts`: existing test suite — verify JSON === TOON compact parity, single-line truncated `declarationText` on `exactSymbols` only, `otherMatches` rendering, `--docs`, and `--detailed` full payload restoration
      Approach: assert both parsed JSON and TOON outputs represent the exact same compact object and contain no `logical|2|...` IDs in default mode
      (Req: Compact default output and --detailed flag, Cross-category otherMatches in filtered search, Declaration text in search output)
- [x] 4.3 Wire `--detailed`, `--all-files`, compact view, actionable ambiguity, and updated `--help` into `graph impact`
      `packages/cli/src/commands/graph/impact.ts`: `registerGraphImpact`, `handleSymbolImpact`, `handleFilesImpact`, `handleSpecImpact`, `handlePublicExportImpact` — add `--detailed` and `--all-files` flags, enforce `--depth` vs `--all-files` orthogonality, render compact default vs `--detailed` output, render actionable ambiguity with `directionApplied: false` and retry commands, and update `--help`
      Approach: keep `depth = 1` 100% visible, cap `depth >= 2` at 5 unless `--all-files` is set regardless of explicit `--depth`, and pass identical objects to `output(data, format)` for `json`/`toon`
      (Req: Compact default output, transitive collapsing, and --detailed flag, Actionable symbol ambiguity with exact selectors)
- [x] 4.4 Update `graph impact` CLI tests
      `packages/cli/test/commands/graph/impact.spec.ts`: existing test suite — verify compact default (no root/`impact:` duplication, top-5 transitive cap with explicit `--depth 2`), `--all-files` uncollapsing, `--detailed` full payload, and ambiguity output in `text`/`json`/`toon` (`directionApplied: false`, `selector`, `command`)
      Approach: Vitest Given/When/Then tests covering resolved, ambiguous, single-file, and multi-file paths
      (Req: Compact default output, transitive collapsing, and --detailed flag, Actionable symbol ambiguity with exact selectors)
- [x] 4.5 Wire `--detailed`, `--docs`, compact view, and updated `--help` into `graph hotspots`
      `packages/cli/src/commands/graph/hotspots.ts`: `registerGraphHotspots` — add `--detailed` and `--docs` flags, route default output through `projectCompactHotspots` / `formatCompactHotspotsText`, route `--detailed` to full SDK payload, and update `--help`
      Approach: omit multiline JSDoc comments by default, include cleaned comments on `--docs`, preserve `No hotspots found.` empty state, and keep `displayPath` absent
      (Req: Output format, CLI reference documentation)
- [x] 4.6 Update `graph hotspots` CLI tests
      `packages/cli/test/commands/graph/hotspots.spec.ts`: existing test suite — verify JSON === TOON compact parity without comments, empty-state text, `--docs`, `--detailed`, and `--help` documentation
      Approach: Vitest Given/When/Then tests
      (Req: Output format, CLI reference documentation)

## 5. Documentation & Verification

- [x] 5.1 Update graph CLI documentation and guides
      `docs/cli/graph.md`, `docs/guide/code-graph.md`, `docs/cli/cli-reference.md`: command docs — document compact default schemas, `--detailed`, `--docs`, `--all-files`, `--depth` orthogonality, `otherMatches`, universal selectors, and ambiguity retry output
      Approach: align examples and flag tables across all three docs with the implemented CLI `--help` output
      (Req: Declaration text in search output, Compact default output, transitive collapsing, and --detailed flag, CLI reference documentation)
- [x] 5.2 Run full build, typecheck, automated tests, and manual E2E verification
      workspace root: `pnpm build && pnpm typecheck && pnpm test` plus live CLI checks on `graph search`, `graph impact` (resolved + ambiguous), and `graph hotspots` in `text`, `json`, and `toon` (default and `--detailed`)
      Approach: verify zero regressions, < 2 KB compact `toon` outputs, identical `json`/`toon` field parity, and clean `--detailed` fallback
      (Req: Compact default output and --detailed flag, Compact default output, transitive collapsing, and --detailed flag, Output format)
