# Specs compliance report — change `graph-search-file-source-perf`

- **Mode:** change audit (`--change graph-search-file-source-perf`)
- **Timestamp:** 20261224-101513
- **Change path:** `specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **CLI:** `node packages/cli/dist/index.js`
- **Graph:** `state: current`, `stale: false`, `contentFresh: true`, `lastIndexedAt: 2026-12-24T08:56:47.177Z`
- **configPath:** `.specd/config`
- **Stance:** neither spec nor code is automatically right. Each finding keeps both interpretations.

## Resolved scope

### Change specs

- `cli:graph-search`
- `sdk:run-graph-search`
- `code-graph:graph-store`
- `core:config`
- `code-graph:composition`
- `code-graph:document-model`
- `cli:graph-cli-context`
- `cli:entrypoint`

### Depth-1 dependencies

- `cli:host-context`
- `sdk:host-context`
- `sdk:with-open-graph-provider`
- `sdk:composition`
- `code-graph:resolve-symbol-reference`
- `code-graph:symbol-model`
- `code-graph:staleness-detection`
- `code-graph:indexer`
- `code-graph:traversal`
- `code-graph:get-graph-health`
- `code-graph:index-project-graph`
- `code-graph:get-spec-coverage`
- `code-graph:get-change-spec-coverage`
- `code-graph:isolated-index-worker`
- `core:vcs-adapter-port`
- `core:spec-id-format`

### Project-wide globals

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/cross-platform`
- `default:_global/testing`
- `default:_global/docs`
- `default:_global/error-handling-conventions`
- `default:_global/eslint`
- `default:_global/logging`
- `default:_global/continuous-integration`

## Coordinator verification of highest-priority findings

Independent live/code/docs checks after the subagent batches:

1. **CONFIRMED — compact default `--snippet` text does not emit `snippet @ L` / `>>>` / `<<<`.**
   - Live `graph search "hook" --snippet --symbols` and `graph search "expandForShell" --files --snippet` print compact previews without those markers.
   - `formatCompactSearchText` inlines raw snippet lines. Detailed `--snippet` still uses `renderSnippetBlock` / `normalizeSnippet`.
   - Merged `cli:graph-search` text-mode snippet scenarios and `docs/guide/code-graph.md` still require the labeled snippet block.

2. **CONFIRMED — configured graph commands do not pass the resolved kernel into `withProvider`.**
   - `search.ts`, `hotspots.ts`, `impact.ts`, `stats.ts`, and `why.ts` call `withProvider(config, format, fn)` with no `{ kernel }`.
   - `withProvider` then calls `createGraphHostContext(config, options?.kernel)`. With `kernel` omitted, that helper calls `createSdkContext`, which creates a new kernel.
   - The CLI partial report claimed commands pass `{ kernel }`. Independent source inspection contradicts that claim.
   - Merged verify scenario `Configured provider reuses resolved kernel` requires the same resolved kernel and no second configured kernel.

3. **CONFIRMED — SpecdError / `SPECD_DEBUG` stack scenarios do not match current CLI error handling.**
   - Live `-vv changes status does-not-exist-xyz` printed `error: Change 'does-not-exist-xyz' not found` with no stack. This project's `logging.level` is already `debug`.
   - Live `SPECD_DEBUG=1 guide-sdk no-such-topic-xyz` printed no stack.
   - `handleError` prints stacks only for generic `Error` when logger debug is enabled. SpecdError uses `cliError`. CLI source does not read `SPECD_DEBUG`.

4. **CONFIRMED — previous `--file` / barrel / docs gaps from 20261223-235704 are closed or reduced.**
   - Live `graph search "GetConfig" --specs --file "packages/core/src/index*"` otherMatches symbol path is `packages/core/src/index.ts`.
   - Live barrel `--symbols --file "packages/core/src/index*"` keeps `GetConfig`.
   - Live `--files --file "packages/sdk/**"` returns SDK files under `packages/sdk/`.
   - Live backslash `--file 'packages\code-graph\src\composition\*'` returns composition symbols.
   - `docs/cli/cli-reference.md` now consistently documents compact JSON/TOON MAY omit `omitted`.
   - Isolated-index docs now pass `storageRoot` as `.specd/config` / `configPath`, not `{configPath}/graph`.
   - SDK barrel exports `normalizeFileSelectorPath`.

5. **CONFIRMED — merged `core:config` `{configPath}/graph` matches runtime; archived spec still says `{specdPath}/graph`.**
   - Live graph DB is `.specd/config/graph`.
   - `specs/core/config/spec.md` still names `{specdPath}/graph` until archive.

6. **CONFIRMED — baseline `core:config` gaps remain.**
   - `specd config validate` is not registered; `docs/guide/configuration.md` still documents it.
   - Privacy load with `mode: mask` and omitted `excludeActors` does not materialize the default list on the resolved config.
   - After `specd init`, `project context` with omitted `contextIncludeSpecs` returned `specs[0]`.
   - Schema-only `specd.yaml` fails with `workspaces: Required`.
   - `llmOptimizedContext: true` currently prefers optimized context; it does not invoke an in-process metadata LLM.

7. **CONFIRMED — init seeds tmp gitignore under `.specd`, while runtime tmp is `{configPath}/tmp`.**
   - `config-writer.ts` calls `ensureTmpGitignore(storageBase)` with `storageBase = <project>/.specd`.
   - FS repositories call `ensureTmpGitignore(configPath)`.

8. **CONFIRMED — lone CR vs `_global/cross-platform` remains a cross-spec tension.**
   - Implementation, tests, and docs follow merged `cli:graph-search`: lone CR is not a line break.
   - User previously deferred this item.

9. **DOWNGRADED — CLI “exactly one Code Graph search” vs SDK `otherMatches`.**
   - CLI `graph search` delegates one `runGraphSearch` request.
   - SDK `runGraphSearch` issues a second `provider.search` for non-requested categories, which the SDK spec itself requires.
   - This is not a CLI merge/rerank violation.

10. **DOWNGRADED — SDK `hasMore` also true when `omittedMatches > 0`.**
    - Spec defines `hasMore` as a requested category hitting the configured limit.
    - Extra true from omitted in-file matches is broader, but the verify scenario only requires `hasMore` true when the limit is hit.

## Aggregate counts from partial reports

| Batch        | Specs / sections | Requirements |              Discrepancies | Missing tests |
| ------------ | ---------------: | -----------: | -------------------------: | ------------: |
| CLI          |                3 |           32 |                         21 |            31 |
| SDK assigned |                4 |           23 |                         19 |   see partial |
| code-graph   |                3 |           49 |                         10 |            13 |
| core:config  |                1 |           30 | 18 (4 delta + 14 baseline) |     11 listed |
| globals      |                9 |           83 |                         23 |            16 |

These counts include interpretation/info items. Coordinator corrections above override the CLI partial on kernel reuse and the CLI “exactly one search” finding.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

# Partial file: `_partial-cli.md`

# Spec compliance partial — CLI batch

Change: `graph-search-file-source-perf`  
Mode: change  
Batch: CLI (`cli:graph-search`, `cli:graph-cli-context`, `cli:entrypoint`)  
Auditor: read-only  
CLI: `node packages/cli/dist/index.js`  
Graph: current / not stale (per assignment)

Neither spec nor code is treated as automatically correct. Each discrepancy lists both interpretations.

---

# Spec: cli:graph-search

## Requirements Summary

1. **Command signature** — `specd graph search <query>` with category flags, `--snippet`, `--kind`, `--file`, workspace/exclude/limit/category flags, `--spec-content`, `--config`/`--path`, `--format`. Default searches all four categories. `--files` is source-content; `--file` is a path filter. Exact selectors accept canonical, config/project-relative, and absolute forms. Wildcards are case-insensitive and match canonical path or `projectRelativePath`. Category flags MAY combine. One unified search request. Limit is per category and applied by Code Graph. CLI MUST NOT pre-limit, merge, rerank, or deduplicate.
2. **Search behaviour** — shared graph CLI context; platform types from `@specd/sdk`; delegate exactly once to unified Code Graph search. Code Graph owns expansion, ranking, suppression, paging, and limits. No live file reads. No host-managed pre-open lock probe. Ranking/suppression/file-cap rules as specified.
3. **Source line endings** — LF and CRLF equivalent for ranges and snippets; lone CR stays in-line; snippets join with `\n`; no live file reads. Scoped exception vs `_global/cross-platform` for this command’s source-content locations.
4. **Output format** — delegate querying/path projection to `sdk:run-graph-search`. Compact default vs `--detailed`. Compact `omitted` / MAY omit empty `omitted`. Compact file matches `line`/`col`/`text` plus `snippet` only with `--snippet`. Compact symbols `workspace`/`selector`/`line`. Empty compact text: `No results found for "<query>".` Detailed grouping, headers, declaration/export text, file counts, `omittedCounts`, snippet rules, `--spec-content`.
5. **Error cases** — provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3.
6. **Command signature (filters)** — `--kind`, `--file`, `--workspace`, `--exclude-path`, `--exclude-workspace`, category flags. `--file` constrains symbol lanes, source files, documents, and `otherMatches`. Path match uses canonical path or `projectRelativePath`.
7. **Reference-aware symbol results** — logical target, declarations, bindings, grouping, deterministic order, `--kind` unchanged.
8. **Semantic-first candidate lanes** — semantic vs full-text lanes, qualified-name extraction owned by provider, exact-identity ranking, filters remain authoritative.
9. **Declaration text in search output** — compact `declarationText` on `exactSymbols` only, truncated to 120; detailed full text; docs and `--help` must document compact schema, `otherMatches`, `--detailed`, `--docs`, universal selectors, `omitted` vs `omittedCounts`, and `--file`.
10. **Compact default output and `--detailed` flag** — `--detailed` and `--docs`; compact JSON/TOON identical flat object; omit empty categories; `meta`; `omitted` MAY omit when empty; `--docs` comments; `--detailed` full SDK payload.
11. **Cross-category otherMatches in filtered search** — up to 5 per non-requested category; `type`/`path`/`line`/`label`; text/json/toon.

Constraints: CLI has no search-plan/ranking logic; `--file` vs `--files`; provider-owned busy/stale; no `process.exit(0)` after successful search.

## Implementation Status

| Requirement                                  | Status            | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                            | Implemented       | `packages/cli/src/commands/graph/search.ts` registers all listed flags. Default categories `['symbols','files','specs','documents']`. `--config`/`--path` mutually exclusive. Limit parsed and forwarded. CLI help lists the flags.                                                                                                                                                                                                                                   |
| Search behaviour                             | Partial           | CLI calls `runGraphSearch` once with the opened provider. Ranking/suppression live in Code Graph. No lock probe in graph search sources. **Partial** because `sdk:run-graph-search` issues a second `provider.search` for `otherMatches` when categories are a strict subset, while this spec/verify say the CLI delegates exactly once to unified Code Graph search and does not combine category responses. CLI itself does not call `searchSymbols`/`searchSpecs`. |
| Source line endings                          | Partial           | Code Graph tests cover LF/CRLF identity and lone-CR ranges (`search-code-graph.spec.ts`). CLI `normalizeSnippet` splits with `/\r?\n/`, so a lone CR stays inside the line (matches this spec). Compact snippet rendering does not run `normalizeSnippet`. No CLI test covers line endings.                                                                                                                                                                           |
| Output format                                | Partial           | Compact vs detailed implemented. Compact omitted MAY omit implemented (live JSON and unit test). Compact text exclusion notice matches `ℹ Excluded: …`. Detailed text uses `snippet @ L` / `>>>` / `<<<`. **Partial**: compact default `--snippet` text does not use those markers; compact spec/document text omit snippets even with `--snippet`; compact snippets skip `normalizeSnippet`.                                                                         |
| Error cases                                  | Implemented       | `handleError` maps `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` to exit 3. Tests cover open failure, busy, and stale.                                                                                                                                                                                                                                                                                                                                                        |
| Command signature (filters)                  | Implemented       | Flags forwarded. Live `--specs --file packages/core/src/index*` `otherMatches` symbol path is `packages/core/src/index.ts`. SDK `selectOtherMatchSymbolLocation` prefers a matching barrel/public-binding surface.                                                                                                                                                                                                                                                    |
| Reference-aware symbol results               | Implemented       | Detailed JSON exposes logical target, declarations, bindings. Detailed text prints `matched export:`. Compact uses universal selectors.                                                                                                                                                                                                                                                                                                                               |
| Semantic-first candidate lanes               | Implemented (CLI) | CLI does not parse member syntax; kinds/filters forwarded. Ranking owned by Code Graph. CLI tests cover kind validation, not the ranking matrix.                                                                                                                                                                                                                                                                                                                      |
| Declaration text in search output            | Implemented       | Compact exact rows truncate via `normalizeDeclarationText(..., 120)`; related rows omit `declarationText`. Help and the three required docs describe compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file`.                                                                                                                                                                                                      |
| Compact default output and `--detailed` flag | Implemented       | `projectCompactSearch` / `formatCompactSearchText`; `--docs`; `--detailed` emits SDK payload. Empty `omitted` key omitted when counts are zero and no `expandCommand`.                                                                                                                                                                                                                                                                                                |
| Cross-category otherMatches                  | Implemented       | Filtered searches render SDK `otherMatches`. Barrel `--file` path now matches the selector.                                                                                                                                                                                                                                                                                                                                                                           |

## Discrepancies

### D1. Compact default `--snippet` text vs `snippet @ L` / `>>>` markers

- **Spec interpretation:** Examples show `$ specd graph search "hook execution" --snippet` (no `--detailed`) with `snippet @ L105-L112:` and `>>>` / `<<<`. Verify: “Text-mode snippet block uses line range header and custom markers” — WHEN any symbol, spec, or document preview is rendered in text mode with `--snippet`. Output format: with `--snippet`, every category MAY include sanitized match-centered preview blocks. Verify also requires tab expansion, indent normalization, and ANSI stripping in text-mode snippets.
- **Code interpretation:** Compact is the default. `formatCompactSearchText` dumps `row.snippet` with extra indent and no header/markers. Live `graph search "kernel" --symbols --snippet --limit 1` printed a raw indented snippet and no `snippet @ L` / `>>>`. Detailed `--snippet` still uses `renderSnippetBlock` + `normalizeSnippet`. Compact JSON keeps provider snippet text (leading spaces preserved). Compact spec `--snippet` text printed only `[cli] cli:graph-search (graph-search:1)` with no snippet body.
- **If spec is right:** compact default text is an implementation bug; examples and the verify scenario apply to the default command, not only `--detailed`.
- **If code is right:** compact is an `rg`-style dump; marker/normalization rules were written for the older detailed text renderer. Spec examples and the verify scenario drifted when compact became default.
- **Docs:** `docs/cli/cli-reference.md` still describes text output as `declaration:` / `match @ L` blocks, which is detailed text, not compact default.

### D2. Compact spec/document text omits snippets even with `--snippet`

- **Spec interpretation:** `--snippet` includes snippet previews; verify “Text output renders snippets when requested”; “any symbol, spec, or document preview”.
- **Code interpretation:** `formatCompactSearchText` prints spec/document identity and line only. Snippet fields exist on compact JSON rows. MAY in the output-format requirement can be read as optional per category.
- **If spec is right:** compact text should show spec/document previews when `--snippet` is set.
- **If code is right:** compact text is location-first; JSON/TOON carry the snippet; MAY permits omitting text previews.

### D3. Compact snippets skip sanitization / indent normalization

- **Spec interpretation:** sanitized previews; text-mode tabs → spaces (width 2); common indent removed; ANSI/control sequences not emitted literally.
- **Code interpretation:** only detailed `renderSnippetBlock` calls `normalizeSnippet`. Compact text/JSON emit provider snippet strings. `normalizeSnippet` tests cover sanitization in isolation.
- **If spec is right:** compact `--snippet` must sanitize.
- **If code is right:** sanitization is a detailed-text concern; compact JSON is a machine payload.

### D4. Verify “Search both categories by default” vs four-category default

- **Spec interpretation (requirements):** default searches symbols, files, specs, and documents.
- **Verify interpretation:** WHEN `specd graph search "hook execution"` THEN both symbol and spec results are returned. Custom-limit scenario still says “at most 3 symbols and 3 specs”.
- **Code interpretation:** default request includes four categories (unit test + live default search).
- **If requirements are right:** verify scenarios are stale.
- **If verify is right:** implementation over-searches. Live behaviour matches the requirements, not the stale verify wording.

### D5. Verify detailed JSON shape omits `files`

- **Verify:** detailed JSON is `{"symbols":[...],"specs":[...],"documents":[...]}`.
- **Requirements:** detailed structured output includes `files`.
- **Code:** detailed JSON includes `symbols`, `files`, `specs`, `documents`.
- **If requirements/code are right:** verify is stale.
- **If verify is right:** files should not appear. Live/code match the requirements.

### D6. “CLI delegates exactly once” vs SDK secondary `provider.search` for `otherMatches`

- **cli:graph-search interpretation:** Search behaviour: “delegates exactly once to the unified Code Graph search operation”; “MUST NOT call lower-level … search methods independently to reconstruct the result.” Verify: “exactly one Code Graph search call” and “does not pre-limit or combine category responses.”
- **sdk:run-graph-search interpretation:** filtered categories SHALL query remaining categories (cap 5) into `otherMatches`.
- **Code interpretation:** CLI calls `runGraphSearch` once. `runGraphSearch` calls `provider.search` again for remaining categories. CLI unit tests for `--symbols` mock two `provider.search` results.
- **If cli:graph-search is right:** the second provider search violates “exactly once” / “does not combine category responses.”
- **If sdk:run-graph-search and code are right:** “once” means one CLI orchestration call; `otherMatches` is a specified second query owned by the SDK. The two specs need alignment.

### D7. `--file` otherMatches barrel path vs declaration line

- **Spec interpretation:** every `otherMatches` symbol path matches `--file`. Entry presents `type`, `path`, `line`, `label`. A grouped symbol remains when a public-binding surface matches.
- **Code / live interpretation:** live `graph search "Change" --specs --file "packages/core/src/index*" --format json` returned `otherMatches[0] = { type: symbol, path: "packages/core/src/index.ts", line: 277, label: "packages/core/src/index.ts:class:Change" }`. Path matches the barrel selector. Line `277` is the `Change` declaration line in `packages/core/src/change.ts`, not a line in `index.ts`. `selectOtherMatchSymbolLocation` returns the matching surface path with `defaultLine` from the first declaration/hit.
- **Previously reported barrel-path bug:** independently re-checked; **path matching currently holds**. Residual tension: `path` and `line` can refer to different files.
- **If spec is right about path:** current path is compliant; line/path pairing may still confuse agents.
- **If a stricter reading requires line to belong to `path`:** implementation is still wrong even though the path matches.

### D8. Compact `omitted` MAY omit — re-verified as implemented

- **Spec:** when every omitted count is zero and there is no `expandCommand`, compact JSON/TOON MAY omit `omitted`.
- **Code / live:** unique-token compact JSON with `--include-tests --include-ignored` had no `omitted` key. Unit test asserts the same. When counts are non-zero, `omitted` is present.
- **Not a current discrepancy.** Recorded because it was a known re-check item.

### D9. Lone CR kept in-line vs `_global/cross-platform`

- **cli:graph-search interpretation:** a lone CR MUST NOT start a new line; it stays inside the current line for ranges and snippet splitting. Hash/marker normalization remain owned by `_global/cross-platform`. User deferred implementation of any cross-platform change; the tension is still reported.
- **\_global/cross-platform interpretation:** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **\_global/testing interpretation:** logical text identity for hashes/markers treats CRLF and lone CR as equivalent to LF.
- **Code interpretation:** Code Graph search tests keep lone CR on line 1 with `startColumn: 2` and keep CR inside snippet lines. CLI `normalizeSnippet` uses `split(/\r?\n/)`, so lone CR does not split. That matches `cli:graph-search` and conflicts with a literal reading of `_global/cross-platform` for this search path.
- **If graph-search is right:** cross-platform needs a scoped exception (the graph-search spec already claims one for source-content locations).
- **If cross-platform is right:** lone CR should be treated as a line break, and graph-search/code-graph tests encode the wrong model.

### D10. Spec examples still show pre-compact text layout

- **Spec examples:** `[core] method execute` and `src/use-cases/run-step-hooks.ts:108:7`.
- **Code:** compact text uses `[cli] packages/cli/src/commands/spec/resolve-path.ts:variable:kernel (L30)`.
- **If spec examples are right:** compact text drifted.
- **If compact requirement is right:** examples were not updated.

### D11. `docs/cli/cli-reference.md` text-output section describes detailed layout as default text

- **Spec:** docs SHALL document the compact default schema.
- **Docs:** compact schema is documented, then “Text output still shows a compact identity block” followed by `declaration: path:line:column`, `match @ L<start>-L<end>`, and `<n> more matches in this file` — detailed text, not compact default (`selector (L…)`, `... (+N more)`).
- **If spec is right:** cli-reference mixes default and `--detailed` text.
- **If docs are right:** they describe `--detailed` text after documenting compact JSON; the heading does not say `--detailed`.

### D12. Compact file remainder wording

- **Detailed spec:** text SHALL render `N more matches in this file`.
- **Compact code:** `... (+N more)`.
- **If detailed wording applies to all text:** compact is wrong.
- **If compact is a separate view:** compact remainder wording is unspecified.

## Test Coverage

Primary CLI tests: `packages/cli/test/commands/graph-search.spec.ts` (mocks `resolveGraphCliContext` and `withProvider`; exercises `runGraphSearch` against a mock provider). Also `parse-graph-kinds.spec.ts`, `normalize-snippet.spec.ts`.

Covered in `graph-search.spec.ts` (non-exhaustive of every ranking scenario, which is Code Graph-owned):

- `--config` / `--path` forwarded to context resolution
- default four-category unified `provider.search`; no lower-level search methods
- `--files` distinct from `--file`; filters in one request
- compact symbol/file rendering with `--snippet` (asserts snippet body, not markers)
- detailed matched-export text
- compact no-results string
- detailed omission prefix; compact `omitted` vs detailed `omittedCounts`
- compact `omitted` absent when counts are zero
- document `projectRelativePath`, no `configRelativePath`
- `--spec-content` independent of snippet; text `--spec-content` rejected
- invalid `--kind` / `--category` before provider open
- help schema includes `declarationText`, `--detailed`, `--docs`, `--file` wording
- `declarationText` truncation; `--docs`; `otherMatches`
- barrel `--file` `otherMatches` path `packages/core/src/index.ts`
- provider open failure / `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` exit 3
- successful search does not `process.exit(0)`
- project-relative wildcard file search forwarded

Code Graph (`search-code-graph.spec.ts`) covers LF/CRLF, lone CR, snippet LF joins — not CLI.

## Missing Tests

- Compact default `--snippet` text: `snippet @ L` / `>>>` / `<<<` (currently would fail if asserted against spec examples).
- Compact `--snippet` sanitization (ANSI, tabs, indent) for text and JSON.
- Compact spec/document `--snippet` text previews.
- Detailed text snippet markers in `graph-search.spec.ts` (no `snippet @` or `>>>` assertions).
- CLI-level LF/CRLF/lone-CR search or snippet behaviour.
- Exact `--file` selector in canonical, config-relative, and absolute forms at CLI.
- `--file` constraining `otherMatches` documents.
- Public-binding surface keep with `--file` at CLI (barrel path is covered for `otherMatches` only).
- `--docs` compact text comments.
- JSON and TOON compact payload identity.
- Detailed JSON `projectRelativePath` on declarations/hits/targets (partially covered in contract tests).
- Ranking scenarios listed in verify (identity vs body, CamelCase, prefix/suffix) — CLI relies on Code Graph; no CLI integration assertions.
- Bootstrap no-config search inside a repository (context tests cover bootstrap resolution, not search).
- Configured kernel reuse through `withProvider` (search tests mock `withProvider`).
- Compact vs detailed empty-result strings (`No results found for "<query>".` vs `No results found.`).
- `otherMatches` `line` belonging to the reported `path` for barrel hits.

## Spec Dependency Chain / global consistency

- **cli:entrypoint** — `--format`, exit codes, help schema: graph search help documents compact schema. GRAPH_BUSY exit 3 matches graph-search, while entrypoint’s generic table maps domain errors to 1; graph-search specializes busy/stale as 3.
- **cli:graph-cli-context** — search uses `resolveGraphCliContext` + `withProvider({ kernel })`. Missing-config bootstrap is specified here and conflicts with entrypoint “no config → exit 1”.
- **sdk:run-graph-search** — CLI delegates here. SDK `otherMatches` second search vs CLI “exactly once” (D6). SDK default limit 20 vs CLI default 10; CLI always passes `limit`.
- **code-graph:composition / graph-store / document-model / resolve-symbol-reference** — CLI consumes projected search results; ranking and reference semantics are not reimplemented in the CLI. Consistent with adapter-package architecture.
- **core:config** — `--config`/`--path` and bootstrap synthetic workspace align with graph CLI context.
- **\_global/architecture** — CLI remains a delivery adapter; search logic is not in the CLI. Consistent.
- **\_global/conventions / eslint** — kebab-case graph modules; named exports. Test file `graph-search.spec.ts` does not mirror `search.ts` (testing/conventions naming). Pre-existing CLI test layout.
- **\_global/testing** — Vitest; graph-search tests mock host/provider. Ranking scenarios in verify are not CLI-tested.
- **\_global/docs** — required docs exist and cover compact schema; cli-reference text section is mixed (D11).
- **\_global/cross-platform** — lone CR tension (D9).
- **\_global/error-handling-conventions** — search validation uses typed CLI errors / `cliError`.
- **\_global/logging** — search path does not print stacks for typed errors.

## Summary counts: cli:graph-search

- Requirements: **11** total / **7** implemented / **4** partial / **0** missing  
  Partial: Search behaviour, Source line endings, Output format, (docs/text presentation under Output format and Declaration text — declaration-text docs requirement itself is implemented).
- Discrepancies: **12** (D8 recorded as re-verified implemented, not counted as an open defect; D7 residual line/path pairing counted). Open discrepancy count used below: **11** open + 1 residual pairing note. For batch totals, count **11** open graph-search discrepancies (D1–D7 residual, D9–D12) and treat D8 as closed.
- Missing tests: **16** listed.

Recount for the batch: open graph-search discrepancies = D1, D2, D3, D4, D5, D6, D7 (residual pairing), D9, D10, D11, D12 = **11**. D8 is not an open discrepancy.

---

# Spec: cli:graph-cli-context

## Requirements Summary

1. **resolveGraphCliContext uses SDK imports** — configured mode via `resolveCliContext` / `openSpecdHost`; platform types from `@specd/sdk`. Configured mode uses project root without requiring VCS; VCS root absent when detection is unavailable. Bootstrap (`--path` or no-config) requires a VCS root and a synthetic single-workspace project at that root.
2. **withProvider delegates to withOpenGraphProvider** — open/close through SDK helper; build `SdkHostContext` from config (and kernel when available). Format-aware fatal errors before open. MUST NOT install graph-store signal handlers or `process.exit(0)`. SDK helper owns cleanup.
3. **Graph command platform imports** — `search`, `hotspots`, `impact`, `stats` use `withProvider` and shared context. `graph index` delegates to `runIndexProjectGraph` in the worker and does not use `withProvider`. Host symbols from `@specd/sdk` via this module or `cli:host-context`.
4. **Lock helpers via SDK barrel** — no host-managed pre-open lock probes; availability errors from the opened provider.

Verify also requires: configured provider reuses the resolved kernel and does not create a second configured kernel or workspace projection.

## Implementation Status

| Requirement                                     | Status      | Evidence                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveGraphCliContext uses SDK imports         | Implemented | `resolve-graph-cli-context.ts` imports from `@specd/sdk`; configured path calls `resolveCliContext`; `vcsRoot: null`; bootstrap uses `createVcsAdapter` + `createBootstrapGraphConfig`. Tests cover configured outside VCS and bootstrap VCS requirement.                                           |
| withProvider delegates to withOpenGraphProvider | Implemented | `with-provider.ts` calls `withOpenGraphProvider`; reuses `options.kernel` via `createGraphHostContext`; `handleError` on failure; no SIGINT/SIGTERM handlers; no `process.exit(0)`. Test asserts delegation and zero extra signal listeners.                                                        |
| Graph command platform imports                  | Implemented | search/hotspots/impact/stats/why use shared context + `withProvider` and pass `{ kernel }`. Index parent resolves context then `runIsolatedGraphIndex`; worker `graph-index-task.ts` calls `runIndexProjectGraph`. `why` is extra relative to the spec’s command list but follows the same pattern. |
| Lock helpers via SDK barrel                     | Implemented | Graph command sources have no pre-open lock probe. Busy/stale surface from provider through `handleError`. SDK composition spec forbids exporting lock helpers to hosts.                                                                                                                            |

Kernel reuse (verify scenario): **Implemented in code, missing dedicated test.** `search.ts` / `hotspots.ts` / `impact.ts` / `stats.ts` / `why.ts` pass `{ kernel }` into `withProvider`. `createGraphHostContext` reuses a non-null kernel. Search still builds a second `SdkHostContext` object for `runGraphSearch`, but that object reuses the same kernel (`{ kernel, createGraphProvider }`), so it does not construct a second configured kernel.

## Discrepancies

### D13. Kernel reuse implemented; no test that the same kernel is passed through

- **Spec/verify interpretation:** WHEN configured context resolves a kernel AND a read-only graph command calls `withProvider`, THEN the provider lifecycle receives that same kernel AND does not create a second configured kernel or workspace projection.
- **Code interpretation:** `withProvider` uses `options.kernel`; `createGraphHostContext` returns `{ kernel, createGraphProvider }` when kernel is non-null. Commands pass `{ kernel }`.
- **Tests:** `graph-cli-context.spec.ts` does not assert kernel identity. `graph-search.spec.ts` mocks `withProvider`, so it cannot observe reuse.
- **If spec is right:** behaviour is implemented; coverage is incomplete (missing test, not a behaviour discrepancy).
- **If a second host-context object is read as a second projection:** search/hotspots/why call `createGraphHostContext` again inside the callback. That rebuilds a host object, not a second kernel, when the kernel is reused.

### D14. `sdk:with-open-graph-provider` still assigns signal handling / forced exit to the CLI host

- **cli:graph-cli-context interpretation:** `withProvider` MUST NOT install graph-store-specific signal handlers or force `process.exit(0)`.
- **sdk:with-open-graph-provider interpretation:** “Unlike CLI-specific `withProvider`, the SDK helper MUST NOT call `process.exit()`. Signal handling and forced exit semantics remain the responsibility of the host adapter (CLI change 12).”
- **Code interpretation:** CLI `withProvider` does neither signals nor `process.exit(0)`. Matches the CLI spec. SDK spec text is stale relative to the CLI spec.
- **If CLI spec/code are right:** SDK spec should drop the host-adapter signal/exit sentence.
- **If SDK spec is right:** CLI should still own those semantics. Current CLI code follows the CLI spec.

### D15. Configured mode always sets `vcsRoot: null`

- **Spec interpretation:** “Its VCS root value SHALL be absent when repository detection is unavailable.”
- **Code interpretation:** configured `--config` and discovered-config branches always set `vcsRoot: null`, even inside a repository. Tests assert `vcsRoot: null` for configured resolution outside VCS.
- **If spec means “absent only when unavailable”:** configured mode inside a repo should populate VCS root when detection works.
- **If spec means configured commands must not require VCS:** always-null is acceptable; provider health represents unavailable VCS data. Code matches the “without requiring a VCS repository” sentence.

### D16. `graph why` uses the shared lifecycle but is omitted from the spec command list

- **Spec interpretation:** “Graph command handlers (`search`, `hotspots`, `impact`, `stats`) MUST obtain shared provider lifecycle through `withProvider`.”
- **Code interpretation:** `why.ts` also uses `resolveGraphCliContext` + `withProvider({ kernel })`.
- **If spec is exhaustive:** `why` is unspecified here (owned by `cli:graph-why`).
- **If spec is a minimum list:** `why` is extra compliant behaviour.

## Test Coverage

`packages/cli/test/commands/graph-cli-context.spec.ts`:

- `withProvider` delegates to `withOpenGraphProvider`; no extra SIGINT/SIGTERM listeners
- host-context construction failure → structured JSON; provider not opened
- bootstrap context with resolved VCS root
- no-config bootstrap outside VCS rejected
- explicit config outside VCS without bootstrap validation
- discovered config outside VCS without bootstrap validation

`graph-search.spec.ts`: busy/stale after open; no `process.exit(0)` on search success.  
`graph-index-task` tests cover worker `runIndexProjectGraph` (index command spec is out of this batch except the context requirement).

## Missing Tests

- Configured provider reuses the resolved kernel (verify scenario).
- Read-only commands pass `{ kernel }` into `withProvider`.
- Search/hotspots/impact/stats each resolve via `resolveGraphCliContext` (search tests mock it; other command tests exist in their own files but this spec’s shared-context scenario is not asserted as a set).
- Successful read-only command returns after SDK close (search has a `process.exit(0)` assertion; close itself is mocked).
- No pre-open lock probe (behavioural absence is untested).
- Bootstrap `--path` synthetic `default` workspace `codeRoot` at VCS root (bootstrap test checks `projectRoot`/`vcsRoot`, not workspace `codeRoot`).
- Configured mode inside a repository still has absent VCS root (if that is the intended contract).

## Spec Dependency Chain / global consistency

- **cli:host-context** — configured `resolveCliContext` → `openSpecdHost`; CLI kernel options preserved. Graph configured mode uses that path. Consistent.
- **cli:entrypoint** — graph bootstrap on missing config conflicts with entrypoint “no specd.yaml → exit 1” (see entrypoint D20).
- **core:config** — bootstrap synthetic config vs configured project root. Consistent with graph context.
- **sdk:with-open-graph-provider** — CLI delegates open/close. Stale host signal/exit sentence (D14).
- **sdk:composition** — hosts import SDK only; lock helpers not exported. CLI `package.json` has `@specd/sdk` and no `@specd/core` / `@specd/code-graph`. Consistent.
- **\_global/architecture** — CLI adapter delegates lifecycle to SDK. Consistent.
- **\_global/error-handling-conventions** — `withProvider` uses `handleError`. Consistent.

## Summary counts: cli:graph-cli-context

- Requirements: **4** total / **4** implemented / **0** partial / **0** missing
- Discrepancies: **4** (D13 coverage/interpretation, D14 SDK spec drift, D15 vcsRoot, D16 why omitted)
- Missing tests: **7**

---

# Spec: cli:entrypoint

This change’s spec-preview is a **no-op delta** (original spec). All 17 requirements are in scope for consistency with the graph-search change.

## Requirements Summary

1. **Configuration discovery** — walk up from CWD to git root; first `specd.yaml`; else exit 1.
2. **Config flag override** — global and local `--config`; `preAction` propagation; last value wins; missing file exit 1.
3. **Output conventions** — stdout success; stderr errors/warnings; no mixing.
4. **Exit codes** — 0 success, 1 user/domain, 2 hook, 3 system.
5. **Error message format** — exit 1 `error:`; exit 3 `fatal:`; stack only when `Logger.isLevelEnabled('debug')`.
6. **Output format flag** — `--format text|json|toon`; errors always plain text on stderr.
7. **Structured error output** — Specd Error Contract; `SpecdCliError`; no generic `Error` for validation; structured JSON/TOON without stacks.
8. **JSON/TOON output schema in help** — `JSON/TOON output schema:` TypeScript-style block.
9. **Host package SDK dependency boundary** — `@specd/cli` and `@specd/mcp` declare `@specd/sdk` as the only direct specd platform dependency among core/code-graph/sdk.
10. **Banner version labels** — cli, sdk, core, graph versions.
11. **Excess arguments rejected** — leaf commands exit 1.
12. **Banner in help** — root `--help` only.
13. **Auto-show dashboard** — bare `specd` / `specd --config` shows dashboard when config exists; else help.
14. **Top-level init alias** — `specd init` ≡ `specd project init`.
15. **Terminal-aware table rendering** — `renderTable` / `fitColumnsToTerminal`.
16. **Decoupled program instantiation** — `createProgram()`.
17. **Guide SDK Command Registration** — top-level `guide-sdk`; discovery; `--config`; stdout/stderr; exit codes; `error: [<CODE>]`; stacks gated on `SPECD_DEBUG`; `--format`; help schemas; excess args; `@specd/guide/sdk`; lazy catalog load.

## Implementation Status

| Requirement                          | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Partial     | Non-graph commands fail closed without config. Graph commands, including `graph search`, fall back to bootstrap inside a VCS repo (`resolveGraphCliContext`). Spec says “any `specd` command”.                                                                                                                                                              |
| Config flag override                 | Implemented | Root `--config`; `preAction` in tests; last-value-wins tests.                                                                                                                                                                                                                                                                                               |
| Output conventions                   | Implemented | Commands write results to stdout; `cliError`/`handleError` write stderr. Graph stale warnings go to stderr via `warnGraphStale`.                                                                                                                                                                                                                            |
| Exit codes                           | Partial     | Standard 0/1/2/3 used. Graph search maps busy/stale to 3 per `cli:graph-search`, which is a specialized system/availability code.                                                                                                                                                                                                                           |
| Error message format                 | Partial     | Prefixes implemented. Stacks: generic `Error` only, gated by `Logger.isLevelEnabled('debug')`. SpecdError path never prints a stack. Debug is enabled by `-v`, not by `SPECD_DEBUG`.                                                                                                                                                                        |
| Output format flag                   | Implemented | `parseFormat`; graph search supports text/json/toon.                                                                                                                                                                                                                                                                                                        |
| Structured error output              | Implemented | `SpecdCliError`; `handleError` structured stdout for json/toon. Some graph validation still uses `cliError` with `CLI_ERROR`.                                                                                                                                                                                                                               |
| JSON/TOON output schema in help      | Implemented | `graph search --help` includes the compact schema block.                                                                                                                                                                                                                                                                                                    |
| Host package SDK dependency boundary | Implemented | `packages/cli/package.json` and `packages/mcp/package.json`: `@specd/sdk` present; `@specd/core` and `@specd/code-graph` absent. CLI also depends on `@specd/guide` and plugins, which the requirement leaves unaffected.                                                                                                                                   |
| Banner version labels                | Implemented | Live `specd --help` shows `cli  v0.2.0`, `sdk   v0.1.0`, `core  v0.2.0`, `graph v0.3.0`.                                                                                                                                                                                                                                                                    |
| Excess arguments rejected            | Implemented | Graph search `.allowExcessArguments(false)`.                                                                                                                                                                                                                                                                                                                |
| Banner in help                       | Implemented | Root help has banner; tests assert subcommand help does not.                                                                                                                                                                                                                                                                                                |
| Auto-show dashboard                  | Implemented | `program.action` in `program.ts`; entrypoint tests cover `--config` dashboard.                                                                                                                                                                                                                                                                              |
| Top-level init alias                 | Implemented | Registered in program; covered by init tests (out of this batch’s deep read; help lists `init`).                                                                                                                                                                                                                                                            |
| Terminal-aware table rendering       | Implemented | `table.ts` + `table.spec.ts` cover cascade and unconstrained widths.                                                                                                                                                                                                                                                                                        |
| Decoupled program instantiation      | Implemented | `createProgram()` in `program.ts`; `index.ts` parses separately; documentation-coverage uses the factory.                                                                                                                                                                                                                                                   |
| Guide SDK Command Registration       | Partial     | Command is registered, lazy-loads `@specd/guide/sdk`, appears in root help. Domain errors use `error: [<CODE>]`. **Partial:** verify requires a stack when `SPECD_DEBUG` is set; `handleGuideSdkError` always calls `cliError` with no stack. Live `SPECD_DEBUG=1 specd guide-sdk no-such-topic-xyz` printed `error: [UNKNOWN_GUIDE_TOPIC] …` and no stack. |

## Discrepancies

### D17. SpecdError stacks never printed when debug logging is enabled

- **Spec/verify interpretation:** Error message format: system errors include a stack only when debug logging is enabled. Structured-error verify: “GIVEN a `SpecdError` occurs AND the logger level is set to `debug` WHEN the error is reported THEN the stack trace is included in the stderr output.”
- **Code interpretation:** `handleError` routes SpecdError-like errors through `cliError`, which writes `error:`/`fatal:` and never a stack. Stacks are appended only for generic `Error` when `Logger.isLevelEnabled('debug')`. `handle-error.spec.ts` asserts stacks for generic `Error` at debug, not for `SpecdError`.
- **If spec/verify is right:** SpecdError debug stacks are missing.
- **If code is right:** typed errors stay single-line; stacks are for unexpected system errors only. Verify scenario is stale. `_global/error-handling-conventions` says unexpected generic errors display a stack; it does not require stacks on typed errors.

### D18. `SPECD_DEBUG` vs `Logger.isLevelEnabled('debug')`

- **Entrypoint requirement interpretation:** stacks gated on `Logger.isLevelEnabled('debug')`. CLI maps `-v` to debug (`buildCliKernelOptions`: verbosity 1 → `debug`).
- **Guide SDK verify interpretation:** “Stack traces are gated on `SPECD_DEBUG`”: unset → no stack; set → stack MUST be printed.
- **Guide SDK requirement body:** “gating stack traces on `SPECD_DEBUG`.”
- **Code interpretation:** no production CLI source reads `SPECD_DEBUG` (graph search of CLI `src` only tokenized `specd`). Live `SPECD_DEBUG=1 graph search "kernel" --kind unknownKind` printed `error: invalid --kind value …` with no stack. Live `SPECD_DEBUG=1 guide-sdk` unknown topic printed no stack.
- **If logger-level requirement is right:** `SPECD_DEBUG` verify/requirement text is wrong; `-v` is the debug switch.
- **If SPECD_DEBUG verify is right:** guide-sdk (and possibly the whole CLI) should honour `SPECD_DEBUG`.
- **If both spec sentences are meant to be equivalent:** the implementation honours neither for typed/guide errors, and honours logger debug only for generic `Error`.

### D19. Guide-sdk domain errors never print stacks

- **Spec interpretation:** WHEN `SPECD_DEBUG` is set AND guide-sdk fails with a guide domain error THEN a stack MUST be printed.
- **Code interpretation:** `handleGuideSdkError` uses `cliError(...)` for topic/section/CLI errors. No stack path.
- **Tests:** `guide-sdk.spec.ts` has no SPECD_DEBUG stack scenario (file matches for “stack” are API field names).
- **If spec is right:** implementation bug.
- **If code is right:** domain errors stay single-line; verify is wrong. Aligns with D17 code interpretation.

### D20. Missing `specd.yaml` exit 1 vs graph bootstrap fallback

- **Entrypoint interpretation:** IF no `specd.yaml` is found before the git/filesystem root, THEN “the command” / verify “any `specd` command” exits 1 with `error:` on stderr.
- **cli:graph-search / graph-cli-context interpretation:** missing config inside a repository enters bootstrap mode against the VCS root as workspace `default`.
- **Code interpretation:** `resolveGraphCliContext` discovers config, else `createBootstrapContext(process.cwd())`. Graph search can succeed with no `specd.yaml` inside a repo.
- **If entrypoint is right:** graph bootstrap is a violation.
- **If graph specs are right:** entrypoint discovery is not universal; graph commands are an exception that entrypoint does not document.

### D21. Graph search help documents compact schema only

- **Entrypoint interpretation:** every `--format json|toon` command MUST document its JSON output schema in help.
- **cli:graph-search interpretation:** help SHALL document the compact default schema.
- **Code interpretation:** `graph search --help` documents the compact object and says “Pass `--detailed` for the full SDK payload” without a detailed schema block.
- **If entrypoint is right:** `--detailed` JSON/TOON shape is undocumented in help.
- **If graph-search is right:** compact schema is the required help contract; detailed is “full SDK payload.”

### D22. Typed CLI errors sometimes omit `[CODE]` prefix

- **Entrypoint error format:** exit 1 printed as `error:` plus a human-readable line. Guide-sdk specifically requires `error: [<CODE>] <message>`.
- **Code:** graph search invalid `--kind` prints `error: invalid --kind value 'unknownkind'...` without a code. Guide-sdk unknown topic prints `error: [UNKNOWN_GUIDE_TOPIC] ...`.
- **If a global `[CODE]` convention is intended:** graph errors are inconsistent.
- **If only guide-sdk requires the bracket form:** current split is compliant.

## Test Coverage

- `packages/cli/test/entrypoint.spec.ts` — `--config` propagation, last-value-wins, banner, version labels, dashboard with `--config`.
- `packages/cli/test/handle-error.spec.ts` — domain exit 1, schema fatal exit 3, generic Error stacks at debug, no stack by default.
- `packages/cli/test/helpers/table.spec.ts` — terminal width cascade and unconstrained widths.
- `packages/cli/test/documentation-coverage.spec.ts` — `createProgram` / help coverage.
- `packages/cli/test/commands/guide-sdk/guide-sdk.spec.ts` — command surface, formats, errors; no SPECD_DEBUG stack test.
- Graph search tests cover `--format`, help schema, exit 3 for graph availability.

## Missing Tests

- SpecdError + logger debug → stack (verify scenario; currently would fail).
- `SPECD_DEBUG` set/unset for guide-sdk stacks (verify scenario; currently would fail if stack is required).
- `-v` enabling debug stacks for generic errors through a real CLI process (unit test stubs `Logger.setImplementation`).
- Any `specd` command without config exits 1 — contradicted by graph bootstrap; no test documents the exception.
- Bare `specd` without config shows help (dashboard tests cover `--config` path more than the no-config help path in the excerpt reviewed).
- MCP `package.json` SDK-only is a packaging check; no CLI unit test required, but entrypoint verify names it.
- Guide-sdk lazy catalog load (requirement: non-guide-sdk invocation must not load SDK catalog) — not re-proven in this batch beyond `program.ts` lazy import.
- Excess-argument rejection for every leaf command (entrypoint constraint); graph search sets the flag.

## Spec Dependency Chain / global consistency

- **core:config** — discovery and `--config` load. Graph bootstrap uses `createBootstrapGraphConfig` when discovery fails.
- **\_global/error-handling-conventions** — typed errors, codes, metadata. CLI `handleError` extracts metadata. Generic errors remain system errors. Stack policy in the global spec is for unexpected errors; entrypoint verify extends stacks to SpecdError at debug (D17).
- **\_global/logging** — debug level semantics; CLI uses logger abstraction except some `console.warn` for config warnings in `resolveCliContext` / `loadConfig`.
- **\_global/architecture** — CLI depends on SDK; guide adapter may depend on `@specd/guide`. Consistent with package.json.
- **\_global/docs** — CLI help schemas and docs/cli pages. Graph search help present.
- **\_global/conventions / eslint** — `createProgram` named export; kebab-case sources.
- **cli:graph-search / cli:graph-cli-context** — consume entrypoint format/exit/help rules, with graph-specific bootstrap and exit-3 availability.

## Summary counts: cli:entrypoint

- Requirements: **17** total / **13** implemented / **4** partial / **0** missing  
  Partial: Configuration discovery, Exit codes (graph specialization), Error message format, Guide SDK Command Registration.
- Discrepancies: **6** (D17–D22)
- Missing tests: **8**

---

# Batch summary

| Spec                  | Requirements | Implemented | Partial | Missing | Discrepancies | Missing tests |
| --------------------- | ------------ | ----------- | ------- | ------- | ------------- | ------------- |
| cli:graph-search      | 11           | 7           | 4       | 0       | 11            | 16            |
| cli:graph-cli-context | 4            | 4           | 0       | 0       | 4             | 7             |
| cli:entrypoint        | 17           | 13          | 4       | 0       | 6             | 8             |
| **Total**             | **32**       | **24**      | **8**   | **0**   | **21**        | **31**        |

## Known-area re-verification (independent)

| Area                                              | Result                                                                                                                                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compact `--snippet` text vs `snippet @ L` / `>>>` | **Open discrepancy.** Compact default dumps snippets without markers. Detailed text still uses markers. Live compact symbol `--snippet` confirmed.                                                                       |
| `--file` otherMatches barrel path                 | **Path currently matches.** Live `--specs --file packages/core/src/index*` → `packages/core/src/index.ts`. Residual: `line: 277` is the declaration line, not a barrel line.                                             |
| Compact `omitted` MAY omit                        | **Implemented.** Live compact JSON omitted the key when counts were zero and there was no expand hint. Unit test present.                                                                                                |
| Kernel reuse in `withProvider`                    | **Implemented in code.** Commands pass `{ kernel }`; `createGraphHostContext` reuses it. **No dedicated test.** Search tests mock `withProvider`.                                                                        |
| SpecdError stacks                                 | **Open discrepancy.** Verify requires SpecdError + debug → stack. Code never stacks SpecdError.                                                                                                                          |
| `SPECD_DEBUG`                                     | **Open discrepancy / spec tension.** Guide-sdk verify gates stacks on `SPECD_DEBUG`. Entrypoint requirement uses logger debug. Code uses logger debug only for generic `Error`. Live `SPECD_DEBUG=1` did not add stacks. |
| Lone CR vs `_global/cross-platform`               | **Tension remains.** Graph-search/code-graph keep lone CR in-line. Cross-platform says CRLF, lone CR, and LF are equivalent. User deferred implementation; reported here.                                                |

## Most important findings

1. Compact default `graph search --snippet` text does not follow the spec’s `snippet @ L` / `>>>` / `<<<` examples or the text-mode snippet verify scenario; compact spec/document text omits snippets entirely.
2. Entrypoint SpecdError debug-stack verify and guide-sdk `SPECD_DEBUG` stack verify do not match `handleError` / `handleGuideSdkError`.
3. Entrypoint “missing config → exit 1 for any command” conflicts with graph bootstrap fallback.
4. CLI “exactly one Code Graph search” conflicts with SDK `otherMatches` secondary `provider.search`.
5. Barrel `--file` otherMatches **path** is currently correct; line/path pairing remains awkward.
6. Lone CR search model conflicts with `_global/cross-platform` (deferred, still a spec tension).

Docs checked: `docs/cli/graph.md` (compact schema, `--file`, `omitted` MAY omit, line endings), `docs/cli/cli-reference.md` (same, plus mixed detailed text wording), `docs/guide/code-graph.md` (compact/`otherMatches`/`--docs`/`--detailed`/`omitted`/`omittedCounts`/`--file`), live `graph search --help` (compact schema, `--file`, `--docs`, `--detailed`).

---

# Partial file: `_partial-sdk.md`

# Partial audit: SDK specs (change `graph-search-file-source-perf`)

- Mode: change
- Auditor scope: `sdk:run-graph-search` (change spec-preview), depth-1 `sdk:host-context`, `sdk:with-open-graph-provider`, `sdk:composition`
- Dependency context: `core:config`, `code-graph:composition`, `code-graph:document-model`
- Globals: architecture, conventions, cross-platform, testing, docs, error-handling-conventions
- Graph: treated as current; no reindex
- CLI: `node packages/cli/dist/index.js`
- Change spec fetch: `changes spec-preview graph-search-file-source-perf sdk:run-graph-search --format text` → **no-op delta** on both `spec.md` and `verify.md` (originals shown)
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both interpretations.
- Independent re-verify targets: `--file` / `filePattern` `otherMatches` path filtering; barrel-surface `projectRelativePath`; `normalizeFileSelectorPath` SDK barrel export; `storageRoot` docs.

---

# Spec: sdk:run-graph-search

## Requirements Summary

1. **runGraphSearch orchestration** — `runGraphSearch(ctx, input)` accepts the full Code Graph search option set (`query`, `categories`, `kinds`, `file`/`filePattern`, `exactFile`, `workspace`, `excludePaths`, `excludeWorkspaces`, `fileCategories`, `includeTests`, `includeIgnored`, `limit` default 20, `snippet`/`includeSnippet`, `specContent`, optional caller-owned `provider`). Opens a transient provider via `withOpenGraphProvider` when `provider` is omitted; otherwise searches the supplied open provider. Forwards options to `provider.search(...)`. Projects canonical locations to `projectRelativePath` using `ctx.kernel.project.getConfig.execute()`. Returns category-grouped `symbols`, `files`, `specs`, `documents`, and `omittedCounts`.
2. **Elimination of legacy path properties** — result must not expose `configRelativePath` or `displayPath`; repository-relative filesystem paths go through `projectRelativePath`.
3. **Pure path projection** — projection uses project/workspace configuration only; no graph store reads or availability validation.
4. **No presenter formatting** — structured data only; no ANSI, tables, or CLI omission notices.
5. **Explicit symbol summary with declarationText** — flat TOON-friendly hit summary including `declarationText?` and cleaned `comment`; must not leak `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`.
6. **Universal selector projection** — deterministic `selector` in `<projectRelativePath>:<kind>:<qualifiedIdentifier>` on every symbol group and hit; pure, no extra store queries.
7. **Cross-category secondary matches** — when `categories` is a strict subset of the four categories, query the others with cap 5 and return non-empty `otherMatches`. Each entry has `type`, `projectRelativePath` (or `path`), primary `line`, and `label`. Deduplicate file matches that fall on an already-returned primary symbol’s exact `projectRelativePath` and declaration line. Omit empty categories. Do not populate `otherMatches` when all four categories are requested or `categories` is omitted.
8. **Limit and truncation metadata** — `meta.limit` is the effective per-category limit; `meta.hasMore` is true when at least one requested category hit that limit.

Verify scenarios cover transient vs caller-owned provider, path projection, option forwarding, alias mapping, legacy-path absence, pure projection, structured data, declarationText, selectors, filtered `otherMatches` (including declaration-line dedup), unfiltered `otherMatches` omission, and `meta`.

## Implementation Status

**partial** — core orchestration, projection, selectors, secondary search, and metadata are implemented in `packages/sdk/src/orchestration/run-graph-search.ts`. Several spec clauses are only partly matched, and SDK docs/tests lag the `--file` / barrel-surface behaviour.

Evidence:

- Entry: `runGraphSearch` at `packages/sdk/src/orchestration/run-graph-search.ts:335`. Graph search locates it as `packages/sdk/src/orchestration/run-graph-search.ts:function:runGraphSearch`. Direct caller: `packages/cli/src/commands/graph/search.ts`.
- Config: `const config = ctx.kernel.project.getConfig.execute()` (line 339), matching `sdk:host-context`.
- Categories: omitted or empty array → all four (`lines 344–347`). Spec says “defaulting to all when omitted”; empty-array handling is extra.
- Aliases: `filePattern ?? file`, `includeSnippet ?? snippet ?? false` (lines 349–350).
- Forwarding: `provider.search(searchInput)` includes query, categories, limit, includeSnippet, and optional kinds/filePattern/exactFile/workspace/excludePaths/excludeWorkspaces/fileCategories/includeTests/includeIgnored (lines 353–371). `specContent` is **not** forwarded; `SearchCodeGraphInput` has no `specContent` field (`packages/code-graph/src/application/use-cases/search-code-graph.ts:65–80`). SDK gates `content` after the fact (lines 521–523).
- Transient provider: omitted `input.provider` → `withOpenGraphProvider(ctx, executeWithProvider)` (lines 728–732). Caller-owned provider is searched directly and not closed by this function (lines 728–729). Tests assert open/close counts.
- Symbol projection: hits get `projectRelativePath` from stored value or `toProjectRelativePath`; declarations likewise; logical-target and public-binding surfaces are projected with `toProjectRelativePath(config, surface)` (lines 434–485). Types `ProjectedLogicalTarget` and `ProjectedPublicBinding` both declare `projectRelativePath` (lines 78–98) and are exported from `packages/sdk/src/index.ts`.
- File/document projection: copies canonical `path` and stored `projectRelativePath`; does not copy `configRelativePath` (lines 496–535). `ProjectedSourceFileResult` / `ProjectedDocumentResult` have no `configRelativePath` or `displayPath`.
- Spec entries retain `specId`, `path`, `title`, `description` plus score/range/snippet and optional `content`.
- Legacy names: no `configRelativePath` or `displayPath` assigned on search results. `toGraphDisplayPath` remains a barrel alias of `toProjectRelativePath` (`project-relative-path.ts:81`) but is not placed on search result objects.
- Pure projection: `runGraphSearch` calls `provider.search` only (primary + optional secondary). Path helpers are `toProjectRelativePath` / stored `projectRelativePath`. No `getFile` / `getDocument` during projection.
- No presenter formatting: returns arrays, `omittedCounts`, `meta`, optional `otherMatches`.
- Symbol hit summary is an explicit object (lines 386–404), not a spread of `SymbolNode`. Contract fields listed in the spec are omitted. `declarationText` and `comment` are copied when present. Comment is not additionally cleaned in SDK (`normalizeDeclarationText` exists on the barrel but is unused here).
- Selectors: `formatUniversalSelector` on group and hit (lines 377–430, `graph-selector.ts`). Group selector uses first declaration / logical-target / first hit path, **not** a matching public-binding barrel surface.
- `otherMatches`: remaining categories searched with `limit: 5`, `includeSnippet: false`, and the same `searchInput` including `filePattern` (lines 548–554). Cap 5. File matches on shown symbol `projectRelativePath:line` are skipped (lines 556–623). Empty collected list leaves `otherMatches` undefined (lines 712–714). All-four / omitted categories skip secondary search (`remainingCategories.length > 0`).
- **Independent re-verify: `--file` otherMatches path filtering**
  - Secondary request keeps `filePattern` (spread of `searchInput`). Test: `keeps filePattern on the secondary otherMatches search request`.
  - SDK **re-filters** file rows against canonical `path` or `projectRelativePath` (lines 610–617, 648–655).
  - SDK **re-filters** document rows the same way (lines 693–700). Test: barrel `--file` omits non-matching documents.
  - SDK **re-selects** symbol `otherMatches` location so a barrel `--file` keep can surface the matching public-binding path (lines 259–326, 576). Test: barrel `--file` symbol path is `packages/core/src/index.ts`.
  - Spec `otherMatches` rows are **not** re-filtered by `filePattern` (lines 675–686). Code Graph composition applies `filePattern` to symbols, source files, and documents, not specs.
  - There is **no** SDK test that a non-matching **file** row returned by a stubbed secondary search is dropped.
- **Independent re-verify: barrel surface `projectRelativePath`**
  - Primary results: `logicalTarget.projectRelativePath` and `publicBindings[].projectRelativePath` are projected from canonical `surface`. Test `projects canonical paths to projectRelativePath...` expects `publicBindings[0].projectRelativePath === 'packages/core/src/index.ts'` while the declaration path is `packages/core/src/auth.ts`.
  - `otherMatches` symbol entries use `path` (not a field named `projectRelativePath`). For a barrel `--file` keep, that `path` is the matching barrel surface.
  - Primary **group/hit selectors** still use declaration/hit `projectRelativePath`, so a barrel-only keep can return selector `packages/core/src/change.ts:class:Change` while `publicBindings[0].projectRelativePath` is the barrel. Spec requires `projectRelativePath` on the logical-target / public-binding surface; it does not require the selector path to switch to the barrel.
- `meta`: `limit` is `input.limit ?? 20`. `hasMore` is true if any **returned** category array length `>= effectiveLimit` **or** any file has `omittedMatches > 0` (lines 537–542). Spec text: “at least one **requested** category hit the configured limit”.

## Discrepancies

### D1. `specContent` is applied in the SDK, not forwarded to `provider.search`

- **Spec interpretation:** requirement 1 lists `specContent` among search parameters covering 100% of code-graph search options, and requirement 3 says forward **all** search options to `provider.search(...)`.
- **Code interpretation:** `SearchCodeGraphInput` has no `specContent`. Unified search always calls `store.searchSpecs`. SQLite `searchSpecs` selects ranking/snippet columns and hydrates `SpecNode` (including stored content as part of the node). SDK then includes `content` only when `input.specContent` is true.
- **Possible spec drift:** `specContent` is an SDK presentation/lazy-load flag, not a Code Graph search option. Global conventions also say collection/search returns metadata and content is fetched on demand — SDK gating matches that better than always emitting content.
- **Possible implementation bug:** if “forward all search options” is read literally, `specContent` is dropped at the provider boundary. Hosts that expected Code Graph to omit spec bodies unless requested would still pay for content load inside the store.

### D2. `otherMatches` entries expose `path`, not `projectRelativePath`

- **Spec interpretation (cross-category):** each entry SHALL carry `projectRelativePath` **(or `path`)**. Implementation `SearchOtherMatch.path` satisfies the parenthetical.
- **Spec interpretation (legacy-path elimination):** “All filesystem paths relative to the repository root SHALL be exposed strictly through `projectRelativePath`.” File/document `otherMatches.path` values are repository-relative (`item.file.projectRelativePath` / `item.document.projectRelativePath`). Spec matches use `item.spec.path`, which is typically specs-root relative (`specs/core/auth/spec.md` in fixtures), not a `projectRelativePath` field.
- **Code interpretation:** one `path` field is reused for all four secondary types; CLI compact views consume `path`.
- **Possible spec drift:** the otherMatches clause explicitly allows `path`.
- **Possible implementation bug:** elimination clause is stricter than the otherMatches clause; hosts cannot read `otherMatches[].projectRelativePath`.

### D3. `hasMore` uses returned array lengths and file `omittedMatches`, not “requested category hit the limit”

- **Spec interpretation:** `hasMore` means at least one **requested** category hit the configured limit and may have more matches.
- **Code interpretation:** lengths are of the **projected returned** arrays (unrequested categories are empty). Extra true when `files.some(f => f.omittedMatches > 0)` even if fewer than `limit` files were returned. Secondary `otherMatches` truncation does not set `hasMore`.
- **Possible spec drift:** omitted in-file matches are a real truncation signal the spec did not name.
- **Possible implementation bug:** a requested files category that returned 3 files with `limit: 20` but `omittedMatches > 0` reports `hasMore: true`, which the verify scenario (`limit: 3` and more than 3 entries) does not describe. Conversely, Code Graph may cap internally while returning exactly `limit` rows — length check still works.

### D4. Empty `categories: []` is treated as “all categories”

- **Spec interpretation:** categories default to all **when omitted**.
- **Code interpretation:** `input.categories !== undefined && input.categories.length > 0` else all four.
- **Possible spec drift:** empty list is a reasonable “no filter” alias.
- **Possible implementation bug:** an explicit empty list should search nothing / error, and must not populate primary results for all categories.

### D5. Primary selectors stay on the declaration path when the match is a barrel surface

- **Spec interpretation:** every logical-target / public-binding surface includes `projectRelativePath`; selectors are `<projectRelativePath>:<kind>:<qualifiedIdentifier>` derived from projected symbol metadata.
- **Code interpretation:** surfaces get barrel `projectRelativePath`; group/hit selectors use first declaration or hit path. `otherMatches` barrel `--file` handling **does** switch the secondary symbol `path` to the matching binding surface.
- **Possible spec drift:** selector identity follows the declaration file, which is stable for edit/navigation; barrel path is an export surface, not the declaration.
- **Possible implementation bug:** a host filtering `--file packages/core/src/index.ts` can receive a primary selector pointing at `change.ts`, which does not match the selector the user used to keep the hit.

### D6. SDK `otherMatches` filePattern filter is a second pass; spec-category secondary rows skip it

- **Spec interpretation (`sdk:run-graph-search`):** secondary matches come from non-requested categories; the spec does not restate `filePattern` filtering, but input includes `file`/`filePattern`, and options are forwarded.
- **Spec interpretation (`code-graph:composition` / `document-model`):** `filePattern` applies to symbols, source files, and documents (canonical path or `projectRelativePath`).
- **Code interpretation:** SDK re-filters files, documents, and symbol locations if the provider returns extras. Specs are appended without a path check. Tests stub the provider, so they prove SDK filtering for symbols/documents, not that a misbehaving provider’s file rows are dropped.
- **Possible spec drift:** relying on Code Graph is enough if the provider honours `filePattern`; SDK re-filter is defence in depth.
- **Possible implementation bug:** without the SDK file-row test, a regression that removes the file re-filter would only show up if Code Graph also leaked paths.

### D7. File/document projection trusts stored `projectRelativePath` with no config fallback

- **Spec interpretation:** project **all** canonical graph locations to `projectRelativePath` using project configuration.
- **Code interpretation:** files/documents copy `item.file.projectRelativePath` / `item.document.projectRelativePath`. Symbols fall back to `toProjectRelativePath` when the stored value is missing/empty. `FileNode` / `DocumentNode` require `projectRelativePath`; `createFileNode` defaults it to `path` if omitted.
- **Possible spec drift:** denormalized store field is the intended source (ADR-0028/0031); configuration projection is the fallback for canonical identities.
- **Possible implementation bug:** a stale/empty stored file path would be returned as-is, unlike symbol hits.

### D8. Comment cleaning is specified but SDK copies `comment` through

- **Spec interpretation:** hit summary includes “cleaned `comment`”.
- **Code interpretation:** `...(h.symbol.comment !== undefined ? { comment: h.symbol.comment } : {})`. Cleaning, if any, is assumed to have happened in Code Graph / indexing.
- **Possible spec drift:** “cleaned” describes the stored comment contract.
- **Possible implementation bug:** SDK should run the same cleaner used elsewhere (`normalizeDeclarationText` is a different field).

### D9. `docs/sdk/index.md` search example does not match `RunGraphSearchResult`

- **Spec interpretation (`_global/docs`):** SDK docs must document orchestration helpers; listing/summary shape changes must update in-repo docs in the same change.
- **Docs:** `searchResult.hits[0].projectRelativePath === 'packages/core/src/bootstrap.ts'` (`docs/sdk/index.md:248`). Actual shape is `searchResult.symbols[n].hits[n].symbol.projectRelativePath`. Docs mention `runGraphSearch` and `projectRelativePath` but not `otherMatches`, `meta`, selectors, or `--file` secondary filtering.
- **Possible spec drift:** the table row is a short pointer; CLI docs own `--file`.
- **Possible docs bug:** the example would mislead an SDK host.

### D10. Change deltas declare SDK spec/verify no-ops while CLI owns line-ending/snippet contract

- **Delta:** `spec.md.delta.yaml` / `verify.md.delta.yaml` are `op: no-op`; source line-ending ranges and snippets are specified on `cli:graph-search`. SDK test `forwards file match range, text, kind, token, and snippet unchanged` still asserts SDK pass-through of `range`/`snippet`.
- **Possible spec drift:** SDK remains a transparent projector; CLI owns observable range arithmetic.
- **Possible gap:** if Code Graph range semantics changed in this performance change, SDK verify scenarios were not updated even though SDK tests now lock pass-through.

## Test Coverage

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`. Mocks implement the full `CodeGraphProvider` via `satisfies` (testing: typed port mocks). Config fixture is a complete `SpecdConfig`.

| Requirement / scenario                                                                         | Coverage                                                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Transient provider open/close                                                                  | `opens and closes transient provider when provider is not passed`                           |
| Caller-owned provider not closed                                                               | `does not close caller-owned open provider`                                                 |
| `projectRelativePath` on declarations, hits, logical target, public bindings, files, documents | `projects canonical paths to projectRelativePath across symbols, files, and documents`      |
| Option forwarding including `exactFile`                                                        | `forwards all search options and aliases to provider.search`                                |
| `file`/`snippet` aliases                                                                       | `maps aliases file/filePattern and snippet/includeSnippet identically`                      |
| Snippet retention                                                                              | `retains snippet in results when includeSnippet: true`                                      |
| File match pass-through                                                                        | `forwards file match range, text, kind, token, and snippet unchanged`                       |
| `configRelativePath` absent on files/documents                                                 | asserted in projection and match pass-through tests                                         |
| declarationText without leaked contract fields                                                 | `exposes flat declarationText without leaking other contract fields`                        |
| Selectors + meta.hasMore                                                                       | `projects universal selectors and meta on search results`; member `qualifiedName` selectors |
| otherMatches cap, declaration-line dedup, empty documents omitted                              | `populates deduplicated cross-category otherMatches...`                                     |
| otherMatches omitted when all four categories requested                                        | `projects member symbol qualifiedName selectors and omits otherMatches...`                  |
| filePattern kept on secondary search                                                           | `keeps filePattern on the secondary otherMatches search request`                            |
| Barrel `--file` symbol otherMatches path                                                       | `given a barrel --file keep, when otherMatches symbols are projected...`                    |
| Barrel `--file` document otherMatches path                                                     | `given a barrel --file keep, when otherMatches documents are projected...`                  |
| Barrel surface `projectRelativePath` on primary public binding                                 | projection test expects `packages/core/src/index.ts`                                        |

Related unit tests: `packages/sdk/test/orchestration/graph-selector.spec.ts` (selector format, Windows separators); `packages/sdk/test/orchestration/project-relative-path.spec.ts` (canonical → project-relative, `root:`, backslash normalize). Barrel runtime export of `runGraphSearch`: `packages/sdk/test/barrel.spec.ts`.

## Missing Tests

- `displayPath` absence on search results (hotspots/impact tests assert this; search tests do not).
- Pure projection does not call store/provider reads beyond `search` (could spy that `getFile` is unused).
- No ANSI / presenter strings in the result (implicit if tests only inspect data).
- Default `limit` 20 when omitted.
- `specContent: true` includes `content`; omitted/false leaves `content` absent.
- `otherMatches` **file** rows dropped when stubbed secondary files fall outside `filePattern`.
- Primary selector path when the only `--file` match is a barrel surface.
- Empty `categories: []` behaviour.
- `hasMore` true solely because `omittedMatches > 0`.
- `hasMore` false when every requested category is under the limit.
- Categories omitted vs explicit all-four both skip `otherMatches` (only explicit all-four is tested).
- Fallback `toProjectRelativePath` when a symbol/declaration lacks stored `projectRelativePath`.
- Spec `otherMatches` `path` vs repository-relative identity.
- Most test titles do not follow `_global/testing` `given/when/then` (exceptions: the two barrel `--file` tests).

## Spec Dependency Chain / global consistency

- **sdk:host-context:** search reads config via kernel; provider factory unused when caller supplies `provider`. Consistent.
- **sdk:with-open-graph-provider:** transient path uses the helper; caller-owned path skips it. Consistent with “caller-owned open provider”.
- **sdk:composition:** `runGraphSearch` and projected result types are on the root barrel. Composition spec’s orchestration export list still names only `buildProjectStatusSnapshot` and `runIndexProjectGraph` (see composition discrepancies).
- **core:config:** projection uses `projectRoot` and workspace `codeRoot`. Fixture `configPath: '/repo/.specd/config'` matches merged configPath = config directory. Search itself does not open storage.
- **code-graph:composition:** SDK forwards unified `search` options and does not merge lower-level searches. `filePattern` barrel matching for symbols is implemented in Code Graph (`search-code-graph.ts` binding/surface checks); SDK `otherMatches` repeats path matching for secondary rows.
- **code-graph:document-model:** documents expose `path` + `projectRelativePath`; SDK preserves both and omits `configRelativePath`. Document `filePattern` is honoured in Code Graph and again in SDK `otherMatches`.
- **architecture:** SDK orchestration imports composition helpers and `@specd/code-graph` types; no infrastructure adapters. Delivery host CLI calls SDK.
- **conventions:** named exports, explicit return type on `runGraphSearch`. Layer `index.ts` barrels exist under the >50-module exception question (SDK has fewer modules; pre-existing).
- **cross-platform:** selector and filePattern matching normalize `\` to `/` (logical identifiers). `toProjectRelativePath` uses `node:path`. `matchesSearchFilePattern` builds a regex from the pattern; `*` → `.*` is intentional globbing, not filesystem `join`.
- **testing:** search tests use a full provider mock. Fixture absolute paths are POSIX-like (`/repo`) but are config strings, not `os.tmpdir()` filesystem asserts.
- **docs:** SDK guide example shape is stale (D9). Isolated-worker `storageRoot` is a docs issue under composition, not this orchestration function.
- **error-handling:** `runGraphSearch` does not define SDK error types; provider/search errors propagate. No `process.exit`.

## Summary counts

- Requirements: 8
- Implemented (full or substantial): 6
- Partial: 2 (`runGraphSearch orchestration` — specContent forwarding / file-document projection source; `Cross-category secondary matches` — path field name, spec-category filePattern, selector vs barrel)
- Discrepancies: 10
- Missing-test themes: 13
- Verify scenarios fully evidenced by SDK tests: 10 / 16 (gaps: displayPath, pure projection, presenter strings, specContent, default limit, omitted-categories otherMatches)

---

# Spec: sdk:host-context

## Requirements Summary

1. **SdkHostContext shape** — readonly `{ kernel, createGraphProvider }`. No duplicate `SpecdConfig`. Config reads via `kernel.project.getConfig.execute()`. Factory is synchronous and returns a fresh provider each call.
2. **createSdkContext** — await `createKernel(config, options?.kernel)`; `createGraphProvider` closes over the same `config` and optional `options?.graph`. `SdkContextOptions` is SDK-owned.
3. **openSpecdHost** — reject mixed `configPath`+`startDir`; load via `createDefaultConfigLoader` (forced / discovery `startDir` / `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }`; warnings stay on `config.warnings`. Optional `allowBootstrapFallback` (default false) may synthesize graph config from VCS root; must not fall back for explicit `configPath`; must keep the normal error when no VCS root exists.
4. **Config mutation boundary** — bootstrap does not write config; writers stay on `createConfigWriter()`.

## Implementation Status

**implemented** for the SDK host-context module, with one error-contract caveat.

Evidence (`packages/sdk/src/composition/host-context.ts`):

- `SdkHostContext` is `{ kernel, createGraphProvider }` (lines 20–25). No `config` field.
- `createSdkContext` awaits `createKernel` and closes `createGraphProvider` over the same `config` and `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs before loader creation (lines 101–103), maps forced/discovery modes (106–112), loads config + `resolvePath` (115–116), returns warnings on `config` (131–135).
- Fallback only when `configPath` is absent, `allowBootstrapFallback === true`, and error is `ConfigNotFoundError`; then `createVcsAdapter(startDir)` + `createBootstrapGraphConfig` (117–128). Explicit `configPath` rethrows.
- No write APIs on the context.
- `runGraphSearch` uses `ctx.kernel.project.getConfig.execute()` as required.
- Provider storage for a host created this way: `createCodeGraphProvider(config)` uses `config.configPath` (`create-code-graph-provider.ts:49`), matching merged `core:config` `{configPath}/graph` after SQLite joins `graph/`.

## Discrepancies

### D1. Mixed bootstrap inputs throw generic `Error`

- **Spec interpretation:** `openSpecdHost` SHALL reject mixed `configPath` and `startDir`. Spec does not require `SpecdError`.
- **Code interpretation:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **Global interpretation (`error-handling-conventions` / conventions):** expected validation failures in packages that depend on core SHOULD extend `SpecdError`; generic `Error` is reserved for system errors / unexpected bugs.
- **Possible spec drift:** programmer-facing bootstrap misuse stays untyped.
- **Possible implementation bug:** CLI `handleError` treats non-`SpecdError` as a system error if a host forwards mixed inputs.

### D2. `createSdkContext` return / `openSpecdHost` discovery test uses POSIX `/tmp/...` strings

- **Testing/cross-platform interpretation:** tests that touch filesystem paths must not hardcode `/tmp`. These tests mock the loader and never touch disk; the strings are stand-in config paths.
- **Possible spec drift:** mocked path strings are not filesystem fixtures.
- **Possible test bug:** `/tmp/project` still encodes a POSIX layout if a future change starts resolving those paths with host `path` APIs.

## Test Coverage

`packages/sdk/test/composition/host-context.spec.ts`:

- Same config to kernel and provider factory; graph options forwarded; new provider each call.
- Discovery from cwd; warnings preserved; no top-level warnings; options forwarded through `openSpecdHost`.
- Forced `configPath`; explicit `startDir`; mixed inputs rejected before loader.
- Fallback enabled synthesizes config and still forwards graph options.

Not explicitly asserted: context has no top-level `config`; `createSdkContext` must be awaited (tests do await); no write methods on the type; explicit `configPath` + `allowBootstrapFallback: true` never falls back; missing VCS root preserves the normal error.

## Missing Tests

- Scenario: context exposes kernel and provider factory only / no top-level `config`.
- Scenario: explicit configuration never falls back.
- Scenario: fallback with no VCS root preserves the discovery error.
- Host context has no `initProject` / `addPlugin` / `removePlugin`.
- Test names are not `given/when/then`.

## Spec Dependency Chain / global consistency

- Depends on `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`. Factory uses `createCodeGraphProvider(config, options?.graph)` as composition requires.
- Merged `core:config` `configPath` is the config directory; host-created providers store the graph under that root. Consistent with this change’s storage-path correction.
- `runGraphSearch` dependency on kernel config is satisfied.
- Architecture: composition layer wiring, manual DI, no IoC.
- Docs: `docs/sdk/index.md` documents `openSpecdHost` / `createSdkContext`, mixed-input rule, and warnings-on-config.

## Summary counts

- Requirements: 4
- Implemented: 4 (D1 is contract strictness, not missing behaviour)
- Discrepancies: 2
- Missing-test themes: 5
- Verify scenarios with a direct test: 10 / 13

---

# Spec: sdk:with-open-graph-provider

## Requirements Summary

1. **Signature** — create provider, optional `beforeOpen`, parameterless `open()`, run `fn`, close, `afterClose`. Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then callback; `true` retries `open()` exactly once; `false` preserves the original error.
2. **Error propagation** — `fn` throw still closes without masking; initial open failure closes before recovery; recovery/retry failure is terminal; `afterClose` still runs; never implicit retry, never swallow, never `process.exit()`.
3. **No process exit**.
4. **Optional hooks** — `beforeOpen` after create / before open; `afterClose` after close attempt on success, `fn` throw, or open failure after `beforeOpen`.

## Implementation Status

**implemented**.

Evidence (`packages/sdk/src/composition/with-open-graph-provider.ts`):

- Creates provider via `ctx.createGraphProvider()`, `beforeOpen`, `open()`, `fn`, close, `afterClose`.
- Recovery path closes before callback, retries open once, does not re-enter recovery.
- `fn` errors call `close(true)` so close failures do not mask the callback error.
- No `process.exit`.
- `runGraphSearch` uses the helper with no recovery callback (normal read path). Indexing recovery lives in `runIndexProjectGraph`, outside this spec’s search orchestration.

## Discrepancies

None material for this change. Search does not pass `recoverOpenFailure`; that is allowed (optional). Spec does not require search to repair stores.

## Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers open/close ordering, afterClose success/failure, close-fail masking, beforeOpen, open-fail cleanup with/without beforeOpen, recover+retry once, declined recovery, recovery throw, retry-open fail, and no `process.exit`.

`runGraphSearch` tests cover the helper indirectly: transient search opens and closes once.

## Missing Tests

- Spec scenario titles vs `given/when/then` naming.
- No dedicated test that `runGraphSearch` without `provider` goes through this helper rather than calling `createGraphProvider` itself (open/close counts are the proxy).

## Spec Dependency Chain / global consistency

- Depends on `sdk:host-context` and `code-graph:composition` (`open()` parameterless). Implementation matches.
- Search change did not alter helper lifecycle.
- Architecture: SDK helper, no CLI `process.exit`.
- Error handling: helper rethrows original errors; close failures wrapped only when not suppressing.

## Summary counts

- Requirements: 4
- Implemented: 4
- Discrepancies: 0
- Missing-test themes: 2
- Verify scenarios covered: 9 / 9 (behaviourally)

---

# Spec: sdk:composition

## Requirements Summary

1. **Package identity** — `packages/sdk`, runtime deps only `@specd/core` and `@specd/code-graph`.
2. **Layer structure** — `composition/`, `orchestration/`, `presentation/`, `shared/`, narrow `domain/`; no infrastructure; `shared/` has no public subpath; `exports["."]` publishes dist from `src/index.ts`.
3. **Public barrel** — explicit exports; no `export * from '@specd/core'`; composition, selected orchestration, presentation, curated core/code-graph re-exports, version constants. Must not restore removed metadata mutation APIs.
4. **Host-adapter re-exports** — isolated worker contracts, health/index/hotspot/impact types, `normalizeFileSelectorPath` and `createBootstrapGraphConfig`, fingerprint helpers. No raw lock/IPC. Hosts import from `@specd/sdk`.
5. **Import policy** — CLI/MCP depend on SDK only.
6. **SDK_VERSION** matches package.json.
7. **Implementation review orchestration** exported.

## Implementation Status

**partial** relative to the written export list vs the actual barrel; **implemented** for the change-critical `normalizeFileSelectorPath` re-export and search orchestration export.

Evidence:

- `packages/sdk/package.json`: deps `@specd/code-graph`, `@specd/core`; exports `.`, `./ports`, `./extensions` → dist.
- Source tree matches allowed layers; `domain/` only has `InvalidProviderLifecycleError`.
- `src/index.ts` exports `runGraphSearch` and projected search types including `ProjectedLogicalTarget` / `ProjectedPublicBinding` (with `projectRelativePath`).
- **Independent re-verify: `normalizeFileSelectorPath` barrel export**
  - Required by `sdk:composition` host-adapter list.
  - Present in `packages/sdk/src/index.ts:91`.
  - Present in built `packages/sdk/dist/index.d.ts` (export list includes `normalizeFileSelectorPath`).
  - Defined in code-graph `resolve-graph-selector.ts:457`.
  - **Not** asserted in `packages/sdk/test/barrel.spec.ts` (no `normalizeFileSelectorPath` in SDK tests at all).
  - CLI does not import the symbol (grep found no CLI usage); composition still requires the re-export for hosts.
- `src/index.ts` uses `export * from './core-reexports.js'` (curated list), not `export * from '@specd/core'`.
- CLI `packages/cli/package.json` runtime platform dep is `@specd/sdk` (plus guide/plugins). MCP depends on `@specd/sdk`. Plugin-manager depends on `@specd/core` only.

## Discrepancies

### D1. Composition spec orchestration export list omits `runGraphSearch` (and other graph orchestrations)

- **Spec interpretation:** public barrel SHALL export SDK orchestration `buildProjectStatusSnapshot`, `runIndexProjectGraph`, and their types. Later host-adapter list does not name `runGraphSearch`.
- **Code interpretation:** barrel exports `runGraphSearch`, `runGraphHotspots`, `runGraphWhy`, `runGraphImpact`, path helpers, and result types. `barrel.spec.ts` asserts `runGraphSearch`.
- **Possible spec drift:** composition spec was not updated as graph orchestrations were added; sibling specs (`sdk:run-graph-search`) own those APIs.
- **Possible implementation bug:** none for availability; the written composition contract is incomplete, so a future barrel trim could drop search while still matching the composition spec text.

### D2. `normalizeFileSelectorPath` is exported but untested at the SDK barrel

- **Spec interpretation:** `src/index.ts` SHALL re-export `normalizeFileSelectorPath`. Verify scenarios for host adapters check worker/health symbols, not this helper by name.
- **Code interpretation:** source and dist export it.
- **Possible spec drift:** verify.md lags the requirement sentence.
- **Possible implementation bug:** a silent barrel regression would not fail current SDK tests.

### D3. Barrel surface types with `projectRelativePath` are exported; barrel tests do not type-check them

- **Spec interpretation (`sdk:run-graph-search` + composition):** hosts consume projected search types from `@specd/sdk`.
- **Code interpretation:** `ProjectedLogicalTarget` / `ProjectedPublicBinding` with `projectRelativePath` are in `src/index.ts` and `dist/index.d.ts`.
- **Possible spec drift:** composition verify does not require a publish-shaped import of search projection types (unlike worker contracts).
- **Possible gap:** host TypeScript consumers are covered by dist presence, not by an SDK compile fixture.

### D4. Docs re-export list omits `normalizeFileSelectorPath`

- **Docs interpretation (`_global/docs`):** SDK docs are the host entry; public surface should stay aligned.
- **Docs:** `docs/sdk/index.md` re-export paragraph lists orchestration and worker symbols, not `normalizeFileSelectorPath`.
- **Possible spec drift:** docs summarize, they do not inventory every re-export.
- **Possible docs bug:** hosts following composition’s “import from SDK” rule cannot find the helper in the SDK guide.

### D5. `storageRoot` example in SDK docs is relative; worker requires an absolute path

- **Independent re-verify: storageRoot docs**
  - `docs/sdk/index.md:290`: `storageRoot: '.specd/config'`.
  - Isolated worker: `normalizeAbsolutePath(input.storageRoot, 'storageRoot')` (`supervisor.ts:115`) — relative values fail the contract.
  - Code Graph factory: storage root is `config.configPath` (`create-code-graph-provider.ts:49`).
  - Merged `core:config`: `configPath` is the config **directory** (e.g. `<specdPath>/config`); graph DB lives at `{configPath}/graph` (`sqlite-graph-database.ts:432`).
  - CLI index: `storageRoot: context.config.configPath` (`index-graph.ts:277`) — absolute resolved config directory.
  - `docs/code-graph/services.md:68` correctly shows `'/absolute/path/to/.specd/config'`.
- **Spec interpretation:** SDK docs must document host orchestration; isolated worker is listed as an SDK re-export. `core:config` says graph persistence is `{configPath}/graph`, while the worker input named `storageRoot` is the store’s storage path, which the factory sets to `configPath` (directory), not `{configPath}/graph`.
- **Possible spec drift:** `storageRoot` means the config/storage directory; SQLite appends `graph/`. Docs shorthand `.specd/config` names the right directory but not an absolute path.
- **Possible docs bug:** copying the SDK example into a host call fails absolute-path validation. Naming `storageRoot: '.specd/config'` can also be misread as the sqlite directory `{configPath}/graph`.

## Test Coverage

- `package-boundary.spec.ts`: SDK depends only on core and code-graph.
- `barrel.spec.ts`: version, bootstrap/orchestration including `runGraphSearch`, core re-exports, host-adapter subset, isolated worker, no lock internals, dist compile of worker consumer, no `export * from '@specd/core'`, ports/extensions, no infrastructure class.
- Gaps: `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, fingerprint helpers, search projection types, CLI/MCP import-policy scenarios live partly in other packages.

## Missing Tests

- `typeof sdk.normalizeFileSelectorPath === 'function'` (and preferably dist declaration).
- Publish-shaped import of `ProjectedLogicalTarget.projectRelativePath` / `RunGraphSearchResult`.
- Composition verify scenarios for CLI/plugin dependency policy are specified on composition but implemented as package.json inspection outside this SDK test file (CLI package.json was inspected in this audit).

## Spec Dependency Chain / global consistency

- Depends on architecture, core/code-graph composition, CLI host-context, SDK presentation/review, isolated worker.
- Change spec `sdk:run-graph-search` assumes hosts call SDK search; composition barrel does export it even though composition’s own list is stale (D1).
- `code-graph:composition` exports `normalizeFileSelectorPath`; SDK re-export matches host-adapter requirement.
- Architecture: curated SDK barrel, hosts must not dual-depend. CLI/MCP comply.
- Docs: SDK is the integrator entry; storageRoot example disagrees with worker absolute-path rule and with code-graph package docs (D5).

## Summary counts

- Requirements: 7
- Implemented: 6
- Partial: 1 (public barrel / host-adapter documentation and tests vs actual surface)
- Discrepancies: 5
- Missing-test themes: 3
- Independent re-verify: barrel **does** export `normalizeFileSelectorPath`; tests/docs do not lock it. `storageRoot` docs example is relative `.specd/config`.

---

# Spec: core:config (dependency context)

## Requirements Summary (change-relevant)

Merged preview (`changes spec-preview ... core:config`) includes **Requirement: Config path and derived directories**: optional `specdPath` (default `.specd`); resolved `specdPath` and `configPath` (config directory, e.g. `<specdPath>/config`); derived `{configPath}/graph`, `{configPath}/tmp`, `{configPath}/tmp/change-locks`. Loader verifies those directories exist.

Workspaces expose `codeRoot`, used by SDK path projection. `root` is reserved and cannot be declared as a workspace name.

## Implementation Status

**consistent with SDK search/host usage** for this batch’s questions.

- SDK projection uses `config.projectRoot` and `workspace.codeRoot` (`project-relative-path.ts`).
- Graph provider storage path is `config.configPath`; SQLite uses `join(storagePath, 'graph')`.
- Bootstrap graph config sets `configPath` to `<projectRoot>/.specd/config`.
- Search fixture config uses `configPath: '/repo/.specd/config'`.

## Discrepancies

### D1. Isolated-worker `storageRoot` vs `{configPath}/graph`

- **Config spec:** graph persistence root is `{configPath}/graph`.
- **Composition/code:** `createCodeGraphProvider(SpecdConfig)` passes `config.configPath` as `storagePath`; SQLite then creates `graph/` under it. CLI passes `config.configPath` as worker `storageRoot`.
- **Possible spec drift:** “storage root” in worker APIs means the config directory that owns graph persistence, not the sqlite folder.
- **Possible docs/implementation confusion:** SDK docs `storageRoot: '.specd/config'` matches the factory storage path, not `{configPath}/graph`.

No SDK search bug found that writes or reads `{specdPath}/graph`.

## Test Coverage

SDK search tests do not load real config. Host-context tests mock config. Config-path behaviour is owned by core tests (out of this batch’s implementation scope).

## Missing Tests

- SDK-level test that `toProjectRelativePath` / search projection uses workspace `codeRoot` from a `GetConfig` result shaped like resolved `core:config` (search tests do this with a fixture).

## Spec Dependency Chain / global consistency

- `sdk:run-graph-search` lists `core:config` as a dependency for workspace code roots. Implementation matches.
- Change delta moved graph persistence from `{specdPath}/graph` to `{configPath}/graph`. SDK host + provider factory follow `configPath`.

## Summary counts

- Context requirements examined: 2 (configPath/derived dirs; workspace codeRoot)
- SDK consistency: yes, with storageRoot naming caveat
- Discrepancies: 1 (naming/docs, not search projection)

---

# Spec: code-graph:composition (dependency context)

## Requirements Summary (change-relevant)

- `createCodeGraphProvider(SpecdConfig)` derives storage from `config.configPath`.
- Unified `provider.search` accepts categories and shared filters including `filePattern` for symbols, source files, and documents; wildcard matches canonical path or `projectRelativePath`.
- Curated barrel exports `normalizeFileSelectorPath` and unified search types.
- Hosts must not merge lower-level searches.

## Implementation Status

**SDK consumes this surface as specified** for search orchestration.

- `runGraphSearch` calls only `provider.search`.
- `filePattern` is forwarded on primary and secondary searches.
- Code Graph symbol filtering considers declaration/hit paths **and** public-binding surfaces, including surface `projectRelativePath` loaded from the store (`search-code-graph.ts:370–415`, `560–584`). That store read is inside Code Graph search, not SDK projection.
- File search re-checks candidate `path` and `projectRelativePath` against `filePattern` (lines 484–488).
- Document search filters the same way (lines 227–233).
- SDK barrel re-exports `normalizeFileSelectorPath` from `@specd/code-graph`.

## Discrepancies

### D1. SDK secondary `otherMatches` re-applies `filePattern` after provider.search

- **Composition interpretation:** unified search owns filePattern filtering; adapters must not reimplement search merging.
- **SDK interpretation:** re-filtering secondary rows is a projection guard, not a second search merge.
- **Possible spec drift:** defence in depth is allowed.
- **Possible composition bug:** if Code Graph leaked non-matching files, SDK currently hides that for files/documents/symbols.

### D2. SDK path projection must stay store-free while Code Graph filePattern matching may read surfaces

- **sdk:run-graph-search:** projection SHALL NOT perform graph store reads.
- **code-graph:composition:** wildcard filePattern may need `projectRelativePath` for surfaces; implementation loads files by path during search.
- These are compatible if store reads stay inside `provider.search` and SDK projection uses returned fields + config. Current `runGraphSearch` does that.

## Test Coverage

SDK tests stub `provider.search`, so they do not prove Code Graph filePattern behaviour. That belongs to code-graph tests (other batch). SDK tests prove forwarding and some post-filters.

## Missing Tests

- Integration-style SDK test with a real provider is out of unit-test scope; a contract test that secondary search receives `filePattern` exists.

## Spec Dependency Chain / global consistency

- Search change performance work is largely in Code Graph; SDK spec delta is no-op because SDK forwards results.
- Document-model filePattern rules align with composition’s unified search clause.

## Summary counts

- Context requirements examined: 4
- SDK consistency: yes
- Discrepancies: 2 (boundary notes, not SDK orchestration failure)

---

# Spec: code-graph:document-model (dependency context)

## Requirements Summary (change-relevant)

`DocumentNode` includes `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`. Documents are a search category. Unified search with `filePattern` returns only documents whose canonical `path` or `projectRelativePath` matches; wildcards are case-insensitive.

## Implementation Status

**SDK projection matches the document identity fields.**

- `ProjectedDocumentResult`: `workspace`, canonical `path`, `projectRelativePath`, score, range, optional snippet. No `configRelativePath`.
- `otherMatches` documents use `projectRelativePath` as `path` and as `label`.
- SDK re-filters secondary documents by `filePattern` against canonical and project-relative paths.

## Discrepancies

### D1. Document `otherMatches.label` is the path, not matched text

- **run-graph-search spec:** label is “such as symbol selector/name, matched text, or specId”.
- **Code:** document secondary label is `item.document.projectRelativePath`.
- **Possible spec drift:** path is a concise label.
- **Possible implementation bug:** hosts cannot show the document match snippet/text in `otherMatches`.

No contradiction with DocumentNode required properties.

## Test Coverage

SDK projection test checks document `projectRelativePath`. Barrel `--file` otherMatches test checks document path filtering.

## Missing Tests

- Document `otherMatches` label/content.
- `root:` document projection through `runGraphSearch` (path helper tests cover `root:` separately).

## Spec Dependency Chain / global consistency

- Document-model depends on `core:config` for graph path configuration; SDK uses stored `projectRelativePath` produced under that configuration.
- Search category + filePattern align with composition.

## Summary counts

- Context requirements examined: 2
- SDK consistency: yes
- Discrepancies: 1 (otherMatches label)
- Missing-test themes: 2

---

# Spec: default:\_global/architecture

## Requirements Summary

Hexagonal layers for business-logic packages; SDK is the host facade; curated public barrels; CLI/MCP depend on SDK; no circular workspace deps; delivery adapters contain no business logic.

## Implementation Status

SDK search orchestration sits in `packages/sdk/src/orchestration/`, imports composition helpers and public code-graph/core types, and is invoked by CLI. SDK package deps are core + code-graph. No infrastructure directory.

## Discrepancies

None introduced by this change’s SDK search path. Pre-existing: SDK is not a domain/application/infrastructure package; architecture currently names core as the business-logic package and SDK as host facade — consistent.

## Test Coverage

Package-boundary and barrel tests.

## Missing Tests

None specific to architecture beyond composition barrel gaps already listed.

## Spec Dependency Chain / global consistency

Change spec keeps presenter formatting out of SDK — matches adapter-vs-orchestration split.

## Summary counts

- Consistency: yes
- Discrepancies: 0

---

# Spec: default:\_global/conventions

## Requirements Summary

Strict TS, ESM, named exports, kebab-case files, no `any`, explicit return types on public functions, SpecdError for user-facing errors, immutability, lazy content loading.

## Implementation Status

- `runGraphSearch` is a named export with explicit `Promise<RunGraphSearchResult>`.
- Search input/result types use `readonly`.
- `specContent` gating matches lazy content loading.
- Files are kebab-case; tests live under `test/`.

## Discrepancies

### D1. Layer-level `index.ts` barrels

- **Conventions:** no `index.ts` except package root, except layer barrels in packages with more than 50 internal modules.
- **Code:** `packages/sdk/src` has ~25 files and layer barrels (`composition/index.ts`, `orchestration/index.ts`, `presentation/index.ts`, `domain/errors/index.ts`).
- Pre-existing; not introduced by this search change.

### D2. `openSpecdHost` generic `Error` — see host-context D1 and error-handling.

## Test Coverage

Not applicable beyond lint/typecheck (not re-run in this read-only audit).

## Missing Tests

None beyond convention enforcement in CI.

## Spec Dependency Chain / global consistency

Search result types are interfaces with readonly fields. Comment/content handling: content is opt-in.

## Summary counts

- Discrepancies: 2 (1 pre-existing barrel rule, 1 error type)

---

# Spec: default:\_global/cross-platform

## Requirements Summary

Portable paths via `node:path`; logical identifiers stored/compared with forward slashes; no hardcoded separators when building filesystem paths; Windows-valid behaviour.

## Implementation Status

- `toProjectRelativePath` uses `join` / `relative` and normalizes to `/`.
- `splitWorkspaceIdentity` ignores Windows drive letters.
- Selectors and SDK `filePattern` matching replace `\` with `/` before compare (logical identifiers).
- Isolated worker normalizes `storageRoot` with an absolute-path helper.

## Discrepancies

### D1. SDK docs `storageRoot: '.specd/config'` is a relative logical path

- Worker requires absolute `storageRoot`. Relative example is not portable as a copy-paste host snippet (cwd-dependent). See composition D5.

### D2. `matchesSearchFilePattern` uses `replaceAll('\\', '/')` rather than `node:path`

- **Cross-platform interpretation:** filesystem path building must use `node:path`; logical identifiers must be `/`-normalized.
- **Code interpretation:** these strings are graph/search identifiers, not OS paths being opened.
- **Possible spec drift:** identifier normalization is the right rule.
- **Possible bug:** unusual UNC/drive patterns may not match host `path` semantics; `splitWorkspaceIdentity` already special-cases drive letters for canonical identities.

## Test Coverage

`graph-selector.spec.ts` normalizes backslashes. `project-relative-path.spec.ts` has a backslash case using `C:/repo` host-style strings, not `path.win32`.

## Missing Tests

- Search `filePattern` matching with Windows separators on `otherMatches` paths.
- `path.win32` exercise for projection while on POSIX (testing spec).

## Spec Dependency Chain / global consistency

Change verify no-op says line-ending ranges are CLI-owned; SDK still forwards `range` objects unchanged.

## Summary counts

- Discrepancies: 2
- Missing-test themes: 2

---

# Spec: default:\_global/testing

## Requirements Summary

Vitest; tests under `test/` mirroring `src/`; typed full port mocks; POSIX+Windows; `given/when/then` names; no snapshots.

## Implementation Status

- `run-graph-search.spec.ts` mirrors `src/orchestration/run-graph-search.ts`.
- Provider mock implements every `CodeGraphProvider` method (`satisfies`).
- Kernel mock throws on unused members; `getConfig` is real `GetConfig`.
- No snapshots.

## Discrepancies

### D1. Test naming

Most search/host tests use prose titles, not `given/when/then`. Two newer barrel `--file` tests follow the pattern.

### D2. Other SDK orchestration tests still use `as unknown as CodeGraphProvider`

Search tests comply; impact/hotspots/why/index tests in the same package do not. Out of the change spec’s direct file, but same package testing rule.

### D3. Hardcoded POSIX fixture roots

`/repo`, `/tmp/project` appear as config strings in mocked tests.

## Test Coverage

See per-spec sections. Search suite is the strongest in this batch.

## Missing Tests

See `sdk:run-graph-search` missing tests; barrel `normalizeFileSelectorPath`; host-context fallback-never-on-configPath.

## Spec Dependency Chain / global consistency

Cross-platform testing rules apply to selector/path tests; Windows separator coverage exists for selectors, not for search `otherMatches`.

## Summary counts

- Discrepancies: 3
- Search mock quality: compliant

---

# Spec: default:\_global/docs

## Requirements Summary

`docs/sdk/` is the host integrator entry; document bootstrap and orchestration; examples import `@specd/sdk`; JSDoc on symbols; docs stay aligned when public listing/summary shapes change.

## Implementation Status

- `docs/sdk/index.md` documents SDK-only host imports, bootstrap, `withOpenGraphProvider`, orchestration table including `runGraphSearch`, CLI mapping `graph search` → `runGraphSearch`.
- `runGraphSearch` and projected types have JSDoc; some interface fields have one-liners; `runGraphSearch` JSDoc has `@param`/`@returns` and no `@throws`.
- Frontmatter present on `docs/sdk/index.md`.

## Discrepancies

### D1. Search example uses non-existent `searchResult.hits`

See run-graph-search D9.

### D2. `storageRoot` example is relative and disagrees with code-graph docs

See composition D5. `_global/docs` requires SDK docs to stay aligned with the public surface; isolated worker is documented on the SDK page.

### D3. Re-export inventory omits `normalizeFileSelectorPath`

See composition D4.

### D4. JSDoc `@throws` missing on `runGraphSearch`

Conventions/docs ask for `@throws` per error type. Search mostly propagates provider errors; none are declared.

## Test Coverage

No docs tests in SDK package.

## Missing Tests

Docs alignment is review-only.

## Spec Dependency Chain / global consistency

Change improved search path identity; SDK guide still shows the old mental model (`hits[0].projectRelativePath`) and does not describe `otherMatches` / `--file` secondary filtering that the implementation now performs.

## Summary counts

- Discrepancies: 4

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary

User-facing errors extend Error, carry `specd: true` and `code`, actionable messages. Packages depending on core extend `SpecdError`. Generic Error allowed for system/unexpected failures. Domain logic must not use generic Error for expected validation failures.

## Implementation Status

- SDK domain error `InvalidProviderLifecycleError` extends `SpecdError` with code `INVALID_PROVIDER_LIFECYCLE` (indexing, not search).
- `withOpenGraphProvider` propagates provider errors; no `process.exit`.
- `runGraphSearch` does not wrap search failures.
- `openSpecdHost` mixed-input rejection is generic `Error`.

## Discrepancies

### D1. Mixed bootstrap validation uses generic `Error`

See host-context D1.

Search path itself does not add new error types.

## Test Coverage

Host-context test expects the generic message. withOpenGraphProvider tests preserve callback errors.

## Missing Tests

None for search-specific errors.

## Spec Dependency Chain / global consistency

CLI graph search maps failures through CLI handlers; SDK search returning structured results avoids presenter errors.

## Summary counts

- Discrepancies: 1

---

# Independent re-verify (requested)

## `--file` otherMatches path filtering

| Check                                                                                     | Result                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Secondary `provider.search` receives `filePattern`                                        | Yes (`run-graph-search.ts:549–554`; test present) |
| File secondary rows re-checked against canonical + `projectRelativePath`                  | Yes (lines 610–617, 648–655)                      |
| Document secondary rows re-checked                                                        | Yes (lines 693–700; test present)                 |
| Symbol secondary location prefers a path matching the selector, including barrel surfaces | Yes (lines 259–326; test present)                 |
| Spec secondary rows re-checked                                                            | No                                                |
| Test that non-matching **file** otherMatches are dropped                                  | **Missing**                                       |

Interpretation: implementation currently filters files/documents/symbols in `otherMatches` when `file`/`filePattern` is set. Spec text for otherMatches does not spell out this filter; composition/document-model do require `filePattern` on those categories at the provider. Both “SDK extra filter” and “provider already filtered” can be true; the missing file-row test is the residual risk.

## Barrel surface `projectRelativePath`

| Check                                           | Result                                          |
| ----------------------------------------------- | ----------------------------------------------- |
| `ProjectedLogicalTarget.projectRelativePath`    | Present; projected from `logicalTarget.surface` |
| `ProjectedPublicBinding.projectRelativePath`    | Present; projected from `binding.surface`       |
| Exported on SDK barrel / dist d.ts              | Yes                                             |
| Unit test primary public binding barrel path    | Yes (`packages/core/src/index.ts`)              |
| `otherMatches` barrel `--file` uses barrel path | Yes                                             |
| Primary selector uses barrel path               | **No** — declaration/hit path                   |

## `normalizeFileSelectorPath` SDK barrel export (`sdk:composition`)

| Check                          | Result        |
| ------------------------------ | ------------- |
| Spec requires re-export        | Yes           |
| `packages/sdk/src/index.ts`    | Yes (line 91) |
| `packages/sdk/dist/index.d.ts` | Yes           |
| `barrel.spec.ts` assertion     | **No**        |
| `docs/sdk/index.md` mention    | **No**        |

## `storageRoot` docs

| Source                        | Value                                           |
| ----------------------------- | ----------------------------------------------- |
| `docs/sdk/index.md`           | `storageRoot: '.specd/config'` (relative)       |
| `docs/code-graph/services.md` | `'/absolute/path/to/.specd/config'`             |
| Worker                        | absolute path required                          |
| Factory / CLI                 | `config.configPath` (absolute config directory) |
| `core:config`                 | graph files at `{configPath}/graph`             |

Interpretation: SDK docs name the same directory the factory uses (`configPath` ≈ `.specd/config`) but omit the absolute-path requirement and can be confused with `{configPath}/graph`.

---

# Batch summary

| Spec                                  | Status      | Discrepancies | Notes                                                                                                             |
| ------------------------------------- | ----------- | ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `sdk:run-graph-search`                | partial     | 10            | Orchestration works; specContent forwarding, otherMatches `path`, hasMore, barrel selectors, docs example         |
| `sdk:host-context`                    | implemented | 2             | Generic Error on mixed bootstrap; some verify scenarios untested                                                  |
| `sdk:with-open-graph-provider`        | implemented | 0             | Search uses helper correctly                                                                                      |
| `sdk:composition`                     | partial     | 5             | `normalizeFileSelectorPath` exported but untested/undocumented; orchestration export list stale; storageRoot docs |
| `core:config` (context)               | consistent  | 1             | storageRoot vs `{configPath}/graph` naming                                                                        |
| `code-graph:composition` (context)    | consistent  | 2             | SDK re-filter vs provider-owned filePattern                                                                       |
| `code-graph:document-model` (context) | consistent  | 1             | otherMatches document label                                                                                       |
| `_global/architecture`                | consistent  | 0             |                                                                                                                   |
| `_global/conventions`                 | mostly      | 2             | pre-existing layer barrels; generic Error                                                                         |
| `_global/cross-platform`              | mostly      | 2             | storageRoot docs; identifier slash normalize                                                                      |
| `_global/testing`                     | mostly      | 3             | naming; other SDK mocks; POSIX fixture strings                                                                    |
| `_global/docs`                        | partial     | 4             | search example, storageRoot, missing re-export, JSDoc throws                                                      |
| `_global/error-handling-conventions`  | mostly      | 1             | openSpecdHost generic Error                                                                                       |

**Change-spec delta:** SDK `spec.md` / `verify.md` are no-ops. Implementation still carries `--file` otherMatches filtering and barrel `projectRelativePath` behaviour that the unchanged SDK spec only partly describes.

**Highest-signal follow-ups for the parent report:**

1. Add SDK test that secondary **file** otherMatches outside `filePattern` are dropped.
2. Assert `normalizeFileSelectorPath` on the SDK barrel.
3. Fix `docs/sdk/index.md` search result shape and `storageRoot` absolute-path example.
4. Decide spec vs code on `otherMatches.path` vs `projectRelativePath`, `specContent` forwarding, and whether primary selectors should use barrel surfaces.
5. Align `sdk:composition` export list with the actual graph orchestration barrel.

**Counts (assigned SDK specs only: run-graph-search, host-context, with-open-graph-provider, composition):**

- Specs: 4
- Requirements: 23
- Discrepancies: 19
- Implemented specs: 2
- Partial specs: 2

**Counts (including dependency context + globals in this file):**

- Specs/sections: 13
- Discrepancies: 33

---

# Partial file: `_partial-code-graph.md`

# Partial audit: code-graph change specs

- Change: `graph-search-file-source-perf`
- Mode: change
- Specs: `code-graph:graph-store`, `code-graph:composition`, `code-graph:document-model`
- Graph: current (`stale: false`, `lastIndexedAt: 2026-12-24T08:56:47.177Z`)
- Spec source: `changes spec-preview` for the three change specs; `specs show` for depth-1 deps and globals
- Independent re-checks requested by the coordinator:
  1. `filePattern` matching canonical path or `projectRelativePath`
  2. 512 candidate page fill after filter
  3. `storageRoot` = `configPath` and SQLite opens `{storagePath}/graph`
  4. LF/CRLF identical ranges
  5. lone CR not a line break vs `_global/cross-platform` (user deferred lone CR)

Neither spec nor code is treated as automatically correct. Both interpretations are recorded for each discrepancy.

---

# Spec: code-graph:graph-store

## Requirements Summary

The previewed spec defines the abstract `GraphStore` port and the observable persistence/search contract used by indexing, traversal, and CLI queries. Change-touched requirements:

- **Search with primary-identity prioritization**: `searchSymbols` and `searchDocuments` honour `filePattern` against the canonical path and `projectRelativePath`. Filters apply before the result limit. `filePattern` is a case-insensitive glob with `*` wildcards.
- **Source-content search candidates**: candidate input carries a bounded page size (store fetch bound, not the caller category limit). SQLite clamps page size to 512. When `filePattern` is present, a candidate remains only when the pattern matches the file canonical path or `projectRelativePath`. The candidate query does not carry snippet preference. Snippets are built by the application use case from persisted `FileNode.content`.
- **Minimum graph semantics**: file nodes carry canonical workspace-prefixed paths and `projectRelativePath`.

Unchanged requirements still in scope for a whole-spec audit: port shape, lifecycle, recreation/clear, generation tracking, atomic upsert/remove, query methods, filtered impact, batched reads, summaries, statistics, spec upsert, bulk operations, reference/coverage persistence, member semantics, incompatible store handling, freshness persistence, bulk indexing, contract fields, incoming dependencies, contract-aware search, semantic reader, scoped coverage replacement.

## Implementation Status

| Requirement                                                              | Status                                                                    | Evidence                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                                          | Implemented                                                               | `GraphStore` is an abstract class in `packages/code-graph/src/domain/ports/graph-store.ts` with `storagePath` constructor. SQLite adapter lives under `infrastructure/sqlite/`.                                                                                                                                                         |
| Minimum graph semantics                                                  | Implemented                                                               | File/document/symbol/spec persistence and `projectRelativePath` round-trip in the shared store contract.                                                                                                                                                                                                                                |
| Connection lifecycle / recreation / clear / generation                   | Implemented (unchanged by this change)                                    | SQLite `open()` prepares `{storagePath}/graph`; `recreate()`/`clear()` covered by store tests.                                                                                                                                                                                                                                          |
| Atomic upsert, addRelations, removeFile, spec upsert                     | Implemented (unchanged)                                                   | Contract suite in `packages/code-graph/test/domain/ports/graph-store.contract.ts`.                                                                                                                                                                                                                                                      |
| Query methods / filtered impact / batched reads / summaries / statistics | Implemented (unchanged)                                                   | Same contract suite and SQLite store tests.                                                                                                                                                                                                                                                                                             |
| Search with primary-identity prioritization                              | Implemented for the change delta                                          | SQLite `searchSymbols` keeps a row when the anchored glob matches `row.file_path` or `row.project_relative_path`, then slices. SQLite `searchDocuments` does the same for `row.path` or `row.project_relative_path` before `slice(0, limit)`. In-memory double uses the same dual-path keep rule.                                       |
| Source-content search candidates                                         | Implemented                                                               | `SourceContentCandidateQuery` has `limit`, optional `cursor`, `filePattern`, and no snippet field. SQLite clamps with `Math.min(query.limit, 512)`. When `filePattern` is set, SQLite scans FTS chunks, keeps rows matching `path` or `project_relative_path`, then pages the filtered set so a 512-row page can fill after the filter. |
| Remaining persistence/search requirements                                | Implemented (unchanged; no regression found on the search path inspected) | Worker protocol forwards `SearchOptions` / candidate query unchanged.                                                                                                                                                                                                                                                                   |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- SQLite `compileSearchFilePattern` / `matchesSearchFilePattern` (`sqlite-graph-database.ts` ~174–187): escape `.`, `*` → `.*`, anchor `^$`, case-insensitive, backslash → `/`.
- `searchSymbols` (~1996–2003): keep when `file_path` or `project_relative_path` matches; filter before `slice`.
- `searchDocuments` (~2265–2276): keep when `path` or `project_relative_path` matches; filter before `slice`.
- `searchSourceCandidates` (~2420–2444): when `filePattern` is set, keep when `path` or `project_relative_path` matches, then `matchedRows.slice(offset, offset + fetchLimit)`.
- In-memory `searchSymbols`, `searchDocuments`, `searchSourceContentCandidates` apply the same dual-path glob before the result limit.

Independent re-check: **512 candidate page fill after filter**

- Unfiltered path: `pageLimit = Math.min(query.limit, 512)`, fetch `pageLimit + 1`, return `nextCursor` when more rows remain.
- Filtered path: scan unfiltered FTS/short-query chunks of 512 until `matchedRows.length >= offset + fetchLimit` or the corpus is exhausted, then slice the **matched** rows. A project-relative wildcard can therefore fill 512 matching candidates even when earlier FTS rows fail the path filter.
- Application `SearchCodeGraph.searchFiles` always requests `limit: 512` and exhausts `nextCursor`.

Independent re-check: **storageRoot = configPath and SQLite opens `{storagePath}/graph`**

- Store constructor comment: `storagePath` is the “Root path owning `graph/` and `tmp/` directories.”
- `SQLiteGraphDatabase.open`: `graphDir = join(storagePath, 'graph')`, `dbPath = join(this.graphDir, 'code-graph.sqlite')`.
- Live tree: `.specd/config/graph/code-graph.sqlite` exists; `.specd/graph` does not.

## Discrepancies

### D-GS-1 — `filePattern` filter is TypeScript post-query, not SQL `LIMIT`

- **Spec interpretation**: “All filters … are applied before the result limit.” The port JSDoc on `searchSymbols` / `searchDocuments` also says filters are applied “before LIMIT in the query — no post-query filtering needed.” Filtered-impact separately forbids loading an unrestricted candidate set and removing rows in TypeScript.
- **Code interpretation**: SQLite symbol and document search load the FTS/identity candidate set, filter in TypeScript (including dual-path `filePattern`), then slice to `limit`. Source-content search with `filePattern` scans FTS chunks in TypeScript and pages the filtered list. Observable results honour the filter before the returned limit.
- **If the spec is right**: a stricter reading of “in the query” / “no post-query filtering” would require SQL predicates. Impact-query language does not apply to search, but the port JSDoc overclaims.
- **If the code is right**: the requirement is about observable filter-before-limit semantics, which the implementation satisfies. Ranking SQL is unchanged, as design required.
- **Severity**: low for observable contract; informational for JSDoc drift.

### D-GS-2 — Source-content `filePattern` scan can walk the unfiltered FTS corpus

- **Spec interpretation**: “It MUST NOT scan and return every stored file to the application layer for ordinary searches.” Candidate output is a bounded page.
- **Code interpretation**: the application still receives at most 512 filtered candidates. Internally, a selective `filePattern` may scan many unfiltered FTS rows to fill that page.
- **If the spec is right**: a pathological selector could make one page request scan the whole FTS hit list.
- **If the code is right**: the prohibition is about returning every file across the adapter boundary; filling a filtered page is required so `packages/sdk/**` still returns SDK files.
- **Severity**: low. Design explicitly required filter-before-page-fill.

### D-GS-3 — Search line ranges treat lone CR as a non-break (tension with `_global/cross-platform`)

- **Spec interpretation (graph-store)**: search results return 1-based line ranges from source content. The store spec does not define the line-break alphabet.
- **Spec interpretation (`_global/cross-platform`)**: “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Code interpretation**: SQLite symbol snippets split with `content.split(/\r?\n/)`. Document `calculateLineRange` uses `split(/\r?\n/)`. Lone CR stays inside the line. LF and CRLF produce the same line numbers.
- **User decision**: keep archived lone-CR non-break; do not amend `_global/cross-platform` in this change.
- **Severity**: medium as a documented global tension; not an implementation bug against this change’s scoped decision.

### D-GS-4 — `excludePaths` still match canonical path only

- **Spec interpretation**: `excludePaths` are “glob patterns to exclude by file path.” After this change, `filePattern` matches canonical path or `projectRelativePath`.
- **Code interpretation**: SQLite source-content exclusion still uses `lower(f.path) NOT GLOB lower(?)`. Symbol/document `matchesExclude` also keys off canonical path. A project-relative exclude glob may not drop the same files a project-relative `filePattern` would select.
- **If the spec is right**: “file path” after this change could mean either identity form, matching the new `filePattern` rule.
- **If the code is right**: exclude globs historically targeted canonical graph paths; this change did not rewrite exclusion.
- **Severity**: low / baseline, unless reviewers treat dual-path matching as now applying to every path filter.

## Test Coverage

| Scenario / behaviour                                                      | Coverage                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document search honours `filePattern` before limit                        | Covered: contract `honours document filePattern before the result limit`; SQLite `honours document filePattern before the result limit`. Pattern used is `docs/cli/*` against `projectRelativePath`.                                                          |
| Symbol search honours `filePattern` on `projectRelativePath` before limit | Covered: contract + SQLite `packages/sdk/**`.                                                                                                                                                                                                                 |
| Source-content candidates honour `filePattern` on `projectRelativePath`   | Covered: contract + SQLite.                                                                                                                                                                                                                                   |
| 512 page fill after project-relative filter                               | Covered: contract `fills the source-content page after filtering projectRelativePath matches` (limit 2); SQLite `fills a 512-row source-content page after a project-relative filePattern filter` (520 CLI + 513 SDK files, limit 512, `nextCursor` defined). |
| SQLite clamp above 512                                                    | Covered: SQLite `clamps a source-content candidate page size above 512` with 513 files and `limit: 513`.                                                                                                                                                      |
| Candidate query has no snippet field                                      | Covered at use-case spy, not as a store-port assertion.                                                                                                                                                                                                       |
| Shared store contract runs against built-in backends                      | Covered by `graph-store.contract.ts`.                                                                                                                                                                                                                         |

## Missing Tests

- Canonical-path `filePattern` for `searchDocuments` / `searchSymbols` / `searchSourceContentCandidates` (for example `sdk:src/**` or `root:docs/cli/*`). Current store tests use project-relative wildcards.
- Exact canonical `filePattern` on store symbol/document search (use-case tests cover exact canonical selectors after provider rewrite).
- Lone-CR document/symbol snippet line ranges (global tension; user deferred).
- `excludePaths` against `projectRelativePath`.

## Spec Dependency Chain / global consistency

- Depends on `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`.
- Architecture: abstract port in `domain/ports/`, adapter in `infrastructure/`. Consistent.
- Document-model: document search `filePattern` against canonical `path` or `projectRelativePath` matches the store contract.
- Staleness-detection: lock path example `.specd/config/graph/index.lock` matches `join(storagePath, 'graph', 'index.lock')` when `storagePath` is `configPath`.
- `_global/cross-platform` line-ending rule vs lone-CR non-break: see D-GS-3. Hash/marker LF normalization is a different contract from search line numbers.
- `_global/testing`: store tests use temp dirs and explicit assertions; no snapshots observed on the inspected search tests.
- `_global/conventions`: inspected matchers use named helpers and JSDoc.
- Archived `core:config` still names `{specdPath}/graph`. This change’s `core:config` preview names `{configPath}/graph`. Graph-store itself does not name the derived directory; SQLite layout `{storagePath}/graph` is compatible with composition passing `configPath` as `storagePath`.

## Summary counts

- Requirements reviewed: 32
- Implemented: 32
- Partial: 0
- Missing: 0
- Discrepancies: 4 (1 medium tension deferred by user, 3 low)
- Missing-test items: 4

---

# Spec: code-graph:composition

## Requirements Summary

Composition exposes `CodeGraphProvider`, `createCodeGraphProvider`, package barrels, lifecycle, host use cases, and the unified search surface. Change-touched requirements:

- **Factory function**: primary overload derives the graph storage root from `config.configPath`.
- **Code Graph-orchestrated search surface**: one multi-category search; shared filters include `filePattern` for symbols, source files, and documents. Exact file filters normalize from canonical workspace-relative, config/project-relative, or absolute form to one graph file or one document when unique. Wildcard filters remain patterns. A wildcard `filePattern` matches a symbol, source file, or document when the pattern matches that resource’s canonical graph path or `projectRelativePath`.

Unchanged requirements: facade operations, Pass 1 wiring, filtered impact, package exports, public/internal entry points, lifecycle, `@specd/core` dependency, host use cases, symbol-reference surface, resolution-aware impact, adapter-backed normalization.

## Implementation Status

| Requirement                                                                                                                     | Status                                                                                                | Evidence                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                                                                                                        | Implemented                                                                                           | `CodeGraphProviderImpl` delegates search to `SearchCodeGraph`.                                                                                                                                                                                                                              |
| Pass 1 / filtered impact / exports / entry points / lifecycle / core dependency / host use cases / resolver / impact / adapters | Implemented (unchanged by this change; no regression found on the search/composition files inspected) | Existing provider tests.                                                                                                                                                                                                                                                                    |
| Factory function                                                                                                                | Implemented                                                                                           | `createCodeGraphProvider`: `storagePath = isSpecdConfig(options) ? options.configPath : options.storagePath`. SQLite then opens `{storagePath}/graph`.                                                                                                                                      |
| Code Graph-orchestrated search surface                                                                                          | Implemented                                                                                           | `CodeGraphProviderImpl.search` leaves wildcards as patterns (`hasWildcard`). Unique exact selectors rewrite to one file (`exactFile: true`) or one document (canonical path, `exactFile` unset). `SearchCodeGraph` applies dual-path `filePattern` to symbols, source files, and documents. |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- Provider: wildcard `filePattern` is not expanded through `resolveFileSelector`.
- Use case `executeSymbols`: keep a group when a declaration `location.filePath` or `location.projectRelativePath`, a hit `symbol.filePath` or `symbol.projectRelativePath`, or a public-binding `surface` / surface `projectRelativePath` matches.
- `exactQualifiedTargets`: same dual-path keep, including surface `projectRelativePath`.
- `searchFiles`: after each candidate page, skip a file whose `path` and `projectRelativePath` both fail the matcher.
- Documents: store filter plus use-case safety net on `document.path` or `document.projectRelativePath`, before category limit.

Independent re-check: **512 page fill**

- `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`. `searchFiles` pages until the store is exhausted. Later-page ranking test still present.

Independent re-check: **storageRoot = configPath; SQLite opens `{storagePath}/graph`**

- Factory JSDoc and implementation derive storage from `config.configPath`.
- CLI isolated index passes `storageRoot: context.config.configPath`.
- Lock helper: `join(resolve(storagePath), 'graph', 'index.lock')`; `getGraphIndexLockPath(config)` uses `config.configPath`.
- `docs/code-graph/services.md` example: `storageRoot: '/absolute/path/to/.specd/config'`.
- Isolated-index-worker spec: storage root derives the shared index lock. Consistent with `configPath` as the root that owns `graph/`.

Independent re-check: **LF/CRLF identical ranges**

- Owned by `SearchCodeGraph` / `createLineIndex`, reached through provider unified search. Tests compare LF and CRLF copies for ranges, ranking, counts, and snippets.

## Discrepancies

### D-CO-1 — Lone CR line model vs `_global/cross-platform`

- Same tension as D-GS-3. Composition search returns file ranges produced by `LineIndex`, which treats only `\n` and `\r\n` as breaks.
- Change design: keep archived file-search behaviour; do not amend the global spec.
- **Severity**: medium documented tension; user deferred.

### D-CO-2 — Archived `core:config` still names `{specdPath}/graph`

- **Spec interpretation (archived `core:config`)**: graph persistence root is `{specdPath}/graph`.
- **Spec interpretation (this change’s `core:config` preview and composition factory requirement)**: storage root is `config.configPath`; derived persistence is `{configPath}/graph`.
- **Code interpretation**: factory uses `config.configPath`; SQLite opens `{configPath}/graph`; live DB is `.specd/config/graph/code-graph.sqlite`.
- **If archived core:config is right**: composition and SQLite would be opening the wrong directory. Live layout contradicts that reading.
- **If composition/implementation/change preview are right**: archived `core:config` is stale until this change archives.
- **Severity**: low during the change (preview already aligned); must archive with `core:config`.

### D-CO-3 — Provider `hasWildcard` treats `?` and `[` as patterns; matchers only expand `*`

- **Spec interpretation**: wildcard filters “remain patterns”; `filePattern` “supports `*` wildcards”.
- **Code interpretation**: `hasWildcard` is true for `*`, `?`, or `[`. `matchesSearchFilePattern` only replaces `*`. A selector containing `?` stays a pattern and is matched as a literal `?`.
- **If the spec is right**: only `*` is a documented wildcard; `?`/`[` handling is extra and inconsistent.
- **If the code is right**: `?`/`[` prevent exact-selector rewrite, which may be intentional for glob-like input.
- **Severity**: low; not introduced as a documented `*` dialect change.

### D-CO-4 — Composition search requirement vs barrel `searchDocuments`

- **Spec interpretation**: unified search applies `filePattern` to documents. Lower-level `searchDocuments` may remain for compatibility.
- **Code interpretation**: `CodeGraphProviderImpl.searchDocuments` forwards `SearchOptions` to the store. After the store honours `filePattern`, the lower-level method inherits the filter. Unified `search` adds a second keep check.
- No observable contradiction found.

## Test Coverage

| Scenario                                                    | Coverage                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| One provider call owns unified search                       | Covered: `exposes one unified Code Graph-owned search operation`.                                                             |
| Exact config-relative file selector keeps every occurrence  | Covered: `normalizes an exact config-relative search file and keeps every occurrence`.                                        |
| Unique exact document selector rewrites without `exactFile` | Covered: `normalizes a unique exact document selector without setting exactFile` using project-relative `docs/cli/search.md`. |
| Factory from `SpecdConfig` opens and queries                | Covered: `can be instantiated from SpecdConfig`. Does not assert on-disk `{configPath}/graph`.                                |
| Project-relative wildcard on symbols and source files       | Covered at use-case tests, not at `provider.search`.                                                                          |
| Document `filePattern`                                      | Covered at use-case `filePattern: 'docs/cli/*'`. Provider document test uses an exact selector, not a wildcard.               |
| Isolated index `storageRoot`                                | CLI passes `config.configPath`; docs show `.specd/config`.                                                                    |

## Missing Tests

- `provider.search` with project-relative wildcard `filePattern` for symbols and source files (composition verify scenario “Unified search applies a project-relative wildcard filePattern”).
- `provider.search` with wildcard document `filePattern`.
- Exact selector forms at unified search: canonical and absolute, for both files and documents. Config-relative file and project-relative document are covered.
- Factory test asserting SQLite file location `{config.configPath}/graph`.
- Wildcard selector remains a pattern and keeps the per-file cap (use-case wildcard file search exists; provider-level assertion not found).

## Spec Dependency Chain / global consistency

- Depth-1 deps: symbol-model, graph-store, indexer, traversal, architecture, get-graph-health, index-project-graph, get-spec-coverage, get-change-spec-coverage, resolve-symbol-reference, isolated-index-worker.
- Graph-store dual-path `filePattern` is required for the composition wildcard rule. Store and use case now agree.
- Document-model search category matches composition document `filePattern`.
- Resolve-symbol-reference: `resolveFileSelector` accepts project-relative and absolute forms and returns files and documents. Composition exact-selector rewrite uses that resolver. Consistent.
- Isolated-index-worker: `storageRoot` derives the lock. Implementation uses `configPath`, lock file under `{storageRoot}/graph/index.lock`. Consistent with SQLite layout.
- Indexer / traversal / health / coverage host use cases: not modified by the search delta; no contradiction found.
- Architecture: composition is the wiring layer; `SearchCodeGraph` depends on `GraphStore`. Consistent.
- `_global/docs`: `docs/code-graph/services.md` storage-root example is `.specd/config`, matching implementation.
- `_global/cross-platform`: D-CO-1.

## Summary counts

- Requirements reviewed: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 3 (1 medium deferred tension, 1 low archive-order/stale archived config, 1 low wildcard dialect)
- Missing-test items: 5

---

# Spec: code-graph:document-model

## Requirements Summary

- **DocumentNode properties**: `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
- **Reserved root namespace**: project-global `graph.includePaths` files not owned by a workspace use `root:<project-relative-path>` and `workspace: root`.
- **Textual classification fallback**: no language adapter + textual content → `DocumentNode`; binary skipped; filesystem `specsPath` excluded from document discovery; workspace-owned files are not duplicated as `root:` documents.
- **Search category**: documents are a first-class search category. Unified search `filePattern` keeps documents whose canonical `path` or `projectRelativePath` matches. Wildcards are case-insensitive. Exact selectors accept canonical workspace-relative, config/project-relative, and absolute forms.

## Implementation Status

| Requirement                     | Status      | Evidence                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | Implemented | `DocumentNode` / `createDocumentNode` expose the five fields and normalize `\` to `/`.                                                                                                                                                                                                                                          |
| Reserved root namespace         | Implemented | Indexer assigns project-global identities; size-limit tests observe `root:docs/huge.md`.                                                                                                                                                                                                                                        |
| Textual classification fallback | Implemented | No adapter + `decodeTextualContent` → document; binary → skip / `non-text-content`. Specs-path exclusion and no `root:` duplicate covered in `workspace-indexing.spec.ts`. Textual no-adapter files are stored as documents and also recorded as coverage `unsupported` / `no-language-adapter`; they still produce no symbols. |
| Search category                 | Implemented | `searchDocuments` is a store/provider method. Unified search admits `documents`. `filePattern` filters on `path` or `projectRelativePath` in SQLite, in-memory store, and `SearchCodeGraph.execute`. Exact unique document selectors rewrite to the canonical document path.                                                    |

Independent re-check: **filePattern matching canonical or projectRelativePath**

- Document-model change text requires both path forms. Store and use case implement that keep rule.
- Use-case test uses `filePattern: 'docs/cli/*'`, which matches `projectRelativePath` `docs/cli/search.md` and would not match canonical `root:docs/cli/search.md` unless the matcher also tried `projectRelativePath` (it does).

Independent re-check: **LF/CRLF and lone CR**

- Document search line ranges use `calculateLineRange` → `split(/\r?\n/)`. LF and CRLF agree; lone CR is not a line break. Document-model does not state a line-break rule. Cross-platform does.

## Discrepancies

### D-DM-1 — Document line ranges vs `_global/cross-platform` lone CR

- Same deferred tension as D-GS-3 / D-CO-1. Document snippets/ranges follow `\r?\n`, not lone CR.
- **Severity**: medium documented tension; user deferred.

### D-DM-2 — Coverage status `unsupported` / `no-language-adapter` for textual documents

- **Spec interpretation**: a textual file with no adapter becomes a `DocumentNode` and does not produce symbols.
- **Code interpretation**: the indexer writes the `DocumentNode` and records coverage `unsupported` with reason `no-language-adapter`.
- **If the spec is right**: coverage wording is outside document-model; document identity still holds.
- **If the code is right**: coverage describes adapter support, not document identity.
- **Severity**: informational. Not a search-delta failure.

### D-DM-3 — Exact document selector forms

- **Spec interpretation**: exact selector accepts canonical, config/project-relative, and absolute forms.
- **Code interpretation**: `resolveFileSelector` tries direct canonical lookup, then project-relative file and document lookup after `toProjectRelativePath` (absolute paths under `projectRoot` become project-relative). Provider rewrites a unique document hit to the canonical path.
- Implementation supports the three forms. Tests currently lock the project-relative document form.

## Test Coverage

| Scenario                                            | Coverage                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| DocumentNode required properties                    | Covered: `document-node.spec.ts`.                                                      |
| Text file with no adapter becomes DocumentNode      | Covered: `workspace-indexing.spec.ts` markdown document.                               |
| Binary skipped                                      | Covered: coverage `non-text-content`; discover-files binary filter; size-limit `.png`. |
| Filesystem-backed spec file not indexed as document | Covered: `excludes filesystem-backed spec roots from document discovery`.              |
| Workspace-owned file not duplicated as `root:`      | Covered: `does not duplicate workspace-owned files under root identities`.             |
| Documents searchable separately                     | Covered: store `searchDocuments` tests; use-case documents category + `filePattern`.   |
| Document search honours `filePattern`               | Covered: use-case, SQLite, and contract tests with project-relative wildcards.         |
| Exact document selector                             | Covered at provider for project-relative form.                                         |

## Missing Tests

- Verify scenario “Global file identity uses `root:` prefix” with `package.json` → `root:package.json` and `workspace: root`. No `root:package.json` assertion found.
- Document `filePattern` using a canonical selector such as `root:docs/cli/*`.
- Exact document selector in canonical and absolute forms at unified search.
- Provider/use-case document search without `filePattern` returning only documents (partially covered by store tests and unified search empty-documents assertion).

## Spec Dependency Chain / global consistency

- Depends on `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`.
- Graph-store document `filePattern` dual-path rule matches this spec’s search-category requirement.
- `core:config` reserved `root` workspace name matches the document-model constraint.
- Indexer spec owns discovery; document-model classification matches indexer behaviour for textual/binary/spec exclusion.
- `_global/cross-platform` path normalization: `createDocumentNode` stores `/` separators. Consistent with logical identifiers using forward slashes.
- `_global/cross-platform` line endings: D-DM-1.

## Summary counts

- Requirements reviewed: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 3 (1 medium deferred tension, 1 informational coverage-status note, 1 test-only exact-form gap recorded under missing tests rather than a code failure)
- Missing-test items: 4

---

# Batch summary

## Independent re-verification results

| Check                                                             | Result                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `filePattern` matches canonical path **or** `projectRelativePath` | **Pass** in SQLite `searchSymbols`, `searchDocuments`, `searchSourceCandidates`; in-memory double; `SearchCodeGraph` symbol/file/document keep rules; public-binding surfaces also try surface `projectRelativePath`.                                                                                                                                                                            |
| 512 candidate page fill after filter                              | **Pass**. SQLite filtered scan fills from matched rows before OFFSET/LIMIT. SQLite test builds 520 non-matching + 513 matching files and asserts a 512-row SDK page plus `nextCursor`. Contract test asserts fill at smaller limit.                                                                                                                                                              |
| `storageRoot` = `configPath`; SQLite opens `{storagePath}/graph`  | **Pass**. Factory uses `config.configPath`. SQLite `join(storagePath, 'graph')`. Isolated index CLI passes `config.configPath`. Lock file `{storageRoot}/graph/index.lock`. Docs example `.specd/config`. Live DB `.specd/config/graph/code-graph.sqlite`.                                                                                                                                       |
| LF/CRLF identical ranges                                          | **Pass** for file search. `createLineIndex` starts a new line only after `\n`. Tests assert identical ranges/snippets and `ab\r\nX` → line 2 column 0.                                                                                                                                                                                                                                           |
| Lone CR not a line break vs `_global/cross-platform`              | **Tension remains**. Implementation and this change’s intended file-search model keep lone CR inside the line (`ab\rneedle` → line 1, column 2). `_global/cross-platform` says CRLF, lone CR, and LF are equivalent when parsing text from disk. User deferred lone CR; design says do not amend the global spec. Report as unresolved global tension, not as a change-delta implementation bug. |

## Cross-cutting findings

1. Dual-path `filePattern` is implemented end-to-end for symbols, source files, and documents.
2. SQLite source-content filtering is a TypeScript scan that fills the page after the path filter; observable 512-page contract holds.
3. Storage layout is `{configPath}/graph`. Composition, SQLite, isolated index, lock helper, and `docs/code-graph/services.md` agree. Archived `core:config` still says `{specdPath}/graph` until this change archives.
4. Search/snippet line numbering is LF/CRLF-equivalent and lone-CR-preserving across file, symbol, and document paths.
5. `excludePaths` remain canonical-path filters; they were not widened to `projectRelativePath`.

## Aggregate counts

| Spec                        | Requirements | Implemented | Discrepancies | Missing-test items |
| --------------------------- | ------------ | ----------- | ------------- | ------------------ |
| `code-graph:graph-store`    | 32           | 32          | 4             | 4                  |
| `code-graph:composition`    | 13           | 13          | 3             | 5                  |
| `code-graph:document-model` | 4            | 4           | 3             | 4                  |
| **Batch**                   | **49**       | **49**      | **10**        | **13**             |

No change-delta requirement in these three specs was found unimplemented. Remaining issues are global line-ending tension (deferred), archive-time `core:config` wording, JSDoc/SQL-vs-TypeScript filter placement, exclusion-path identity, wildcard dialect, and test gaps around canonical/absolute selectors and provider-level project-relative wildcards.

---

# Partial file: `_partial-core-config.md`

# Spec: core:config

Change: `graph-search-file-source-perf`  
Mode: change (merged spec-preview)  
Scope: exhaustive audit of merged `core:config`, with change-delta vs baseline separated.  
Neither spec nor code is treated as automatically correct.

Merged source: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf core:config --format text`  
Archived baseline `specs/core/config/spec.md` still names `{specdPath}/graph` and `{specdPath}/tmp`. The change delta rewrites those derived directories to `{configPath}/graph` and `{configPath}/tmp`. Change locks stay `{configPath}/tmp/change-locks`.

## Requirements Summary

Merged `core:config` has 30 requirements, 3 constraints, examples, and a verify catalogue.

| #   | Requirement                                               | Kind             |
| --- | --------------------------------------------------------- | ---------------- |
| 1   | Config file location and format                           | baseline         |
| 2   | Privacy settings                                          | baseline         |
| 3   | Environment variable overrides                            | baseline         |
| 4   | Forced actor provider                                     | baseline         |
| 5   | Local config override                                     | baseline         |
| 6   | Cascade identity and removal model                        | baseline         |
| 7   | Schema reference                                          | baseline         |
| 8   | Invalidation policy configuration                         | baseline         |
| 9   | Workspaces                                                | baseline         |
| 10  | Workspace names and context patterns use the shared rules | baseline         |
| 11  | Workspace-level graph configuration                       | baseline         |
| 12  | Project-relative graph path semantics                     | baseline         |
| 13  | Storage configuration                                     | baseline         |
| 14  | Named storage adapters                                    | baseline         |
| 15  | Config path and derived directories                       | **CHANGE DELTA** |
| 16  | Template variables                                        | baseline         |
| 17  | Schema plugins                                            | baseline         |
| 18  | Schema overrides                                          | baseline         |
| 19  | Context spec selection                                    | baseline         |
| 20  | Context mode                                              | baseline         |
| 21  | Project context instructions                              | baseline         |
| 22  | Approvals                                                 | baseline         |
| 23  | Logging configuration                                     | baseline         |
| 24  | LLM optimization                                          | baseline         |
| 25  | Plugin declarations                                       | baseline         |
| 26  | Config writer port                                        | baseline         |
| 27  | Startup validation                                        | baseline         |
| 28  | Legacy configuration warnings                             | baseline         |
| 29  | Project-level graph configuration                         | baseline         |
| 30  | Graph file size limit                                     | baseline         |

**Change delta (requirement 15).** `specd.yaml` may declare `specdPath` (default `.specd`). Resolved `SpecdConfig` exposes absolute `specdPath` and `configPath` (`<specdPath>/config` by default). Derived directories:

- `{configPath}/graph` — graph persistence root for code-graph backends
- `{configPath}/tmp` — temporary scratch for graph/indexing artifacts
- `{configPath}/tmp/change-locks` — change lock files

Loader must throw `StorageDirectoryNotFoundError` when resolved `SpecdConfig` directories (including `specdPath`, storage staging paths, and workspace paths) are missing.

Verify scenarios modified by the change:

- `specdPath` omitted → `configPath` is `.specd/config`; derived dirs `{configPath}/graph` and `{configPath}/tmp`
- explicit `specdPath: custom-specd` → `configPath` is `custom-specd/config`; same derived dirs

Unchanged verify scenario: change locks under `{configPath}/tmp/change-locks/`.

Design intent (`design.md`): no runtime move; `createCodeGraphProvider` already uses `config.configPath`; SQLite opens `{configPath}/graph`. Rejected alternative: move the database to `{specdPath}/graph`.

## Implementation Status

### CHANGE DELTA — Config path and derived directories

| Contract                                              | Status                         | Evidence                                                                                                                                                                                                             |
| ----------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `specdPath` default `.specd`                          | Implemented                    | `packages/core/src/infrastructure/fs/config-loader.ts` `_buildConfig`: `path.resolve(configDir, data.specdPath ?? '.specd')`                                                                                         |
| `configPath` default `<specdPath>/config`             | Implemented                    | same function: `data.configPath ?? path.join(specdPath, 'config')`                                                                                                                                                   |
| Loader derives `configPath` from resolved `specdPath` | Implemented                    | loader resolves both absolute paths onto `SpecdConfig`; it does **not** attach `graphDir`/`tmpDir` fields                                                                                                            |
| Graph persistence `{configPath}/graph`                | Implemented                    | `createCodeGraphProvider` sets `storagePath = options.configPath`; `SQLiteGraphDatabase.open` does `join(storagePath, 'graph')`                                                                                      |
| Graph scratch `{configPath}/tmp`                      | Implemented                    | `SQLiteGraphDatabase.open` does `join(storagePath, 'tmp')` and sets `SQLITE_TMPDIR`                                                                                                                                  |
| Change locks `{configPath}/tmp/change-locks`          | Implemented                    | `FsChangeRepository` `path.join(context.configPath, 'tmp', 'change-locks')`                                                                                                                                          |
| Live project layout                                   | Matches delta                  | `.specd/config/graph` and `.specd/config/tmp` exist; `.specd/graph` and `.specd/tmp` do not                                                                                                                          |
| Isolated index storage root                           | Implemented                    | CLI `graph index` passes `storageRoot: context.config.configPath`                                                                                                                                                    |
| Index lock                                            | Implemented                    | `getGraphIndexLockPath(config)` → `{configPath}/graph/index.lock`                                                                                                                                                    |
| Directory existence check                             | Partial                        | loader checks `specdPath`, storage paths, workspace specs/schemas/codeRoot; skips when `skipDirCheck`, `NODE_ENV=test`, or `VITEST` is set; does not check `configPath`, `{configPath}/graph`, or `{configPath}/tmp` |
| Docs `{configPath}/graph` and `{configPath}/tmp`      | Implemented                    | `docs/guide/configuration.md` lines 171–172                                                                                                                                                                          |
| Isolated-index `storageRoot` examples                 | Re-verified, currently aligned | `docs/code-graph/services.md` uses `/absolute/path/to/.specd/config`; `docs/sdk/index.md` uses `.specd/config`                                                                                                       |

**Re-verify: config-loader derives graph dir from configPath.**  
Loader derives `configPath` from `specdPath`. Graph consumers derive `{configPath}/graph` and `{configPath}/tmp`. Tests in `packages/core/test/infrastructure/fs/config-loader.spec.ts` assert `path.join(config.configPath, 'graph'|'tmp')` for default and explicit `specdPath`. The loader itself never concatenates `graph` or `tmp`.

Interpretation A (spec): derived directories are defined from `configPath`; consumers must use that root. Implementation matches.  
Interpretation B (spec): loader should expose or materialize those directories. Implementation leaves derivation to code-graph and change-repository. Spec text says the directories “are defined”, not that `SpecdConfig` must carry extra fields.

### Remaining requirements (baseline of the merged spec)

| Requirement                     | Status                        | Notes                                                                                                                                                                                                                                                   |
| ------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Config location/format        | Mostly implemented            | Discovery via `findCandidateDirectory` + VCS `rootPath` from `createDefaultConfigLoader`. Forced `--config` uses forced cascade. Candidate order implemented in `discoverCandidateFiles`. Tests cover CWD-only and git walk; no hg/svn discovery tests. |
| 2 Privacy settings              | Partial                       | Modes and hash-requires-salt implemented. `excludeActors` default applied in `PrivacyActorResolver`, not written onto loaded config.                                                                                                                    |
| 3 Env overrides                 | Implemented plus extras       | Spec lists three mappings. Code also applies `SPECD_LOG_LEVEL`, `SPECD_CONTEXT_MODE`, `SPECD_LLM_OPTIMIZED`, `SPECD_SCHEMA`. `.env` / `.env.local` loaded.                                                                                              |
| 4 Forced actor provider         | Implemented                   | `actorProvider` copied onto `SpecdConfig`.                                                                                                                                                                                                              |
| 5 Local config override         | Implemented                   | Cascade merge, `extends`, local gitignore on init.                                                                                                                                                                                                      |
| 6 Cascade identity/removal      | Implemented                   | context `id`, plugin `name`, workspace/storage keys.                                                                                                                                                                                                    |
| 7 Schema reference              | Implemented outside loader    | Loader stores `schemaRef`. Resolution is kernel/schema-registry. Spec says `config validate` skips schema resolution; that command is absent.                                                                                                           |
| 8 Invalidation policy           | Implemented                   | Zod enum + loader copy.                                                                                                                                                                                                                                 |
| 9 Workspaces                    | Implemented                   | default required, reserved `root` rejected, non-default `codeRoot` required, `isExternal` inferred.                                                                                                                                                     |
| 10 Shared name/pattern rules    | Implemented                   | `isValidWorkspaceName`, `parseSpecPattern` via `validateContextPattern`.                                                                                                                                                                                |
| 11 Workspace graph config       | Implemented at load           | Patterns stored; indexing semantics live in code-graph.                                                                                                                                                                                                 |
| 12 Project-relative graph paths | Load stores patterns          | Matching/evaluation is code-graph, not the config loader.                                                                                                                                                                                               |
| 13 Storage configuration        | Implemented                   | Omitted storage defaults under `specdPath`. Guide still says missing storage is a startup error.                                                                                                                                                        |
| 14 Named storage adapters       | Implemented at composition    | Unknown adapter fails in `resolveStorageFactory`. Spec wording says “workspace storage”; YAML storage is project-level.                                                                                                                                 |
| 16 Template variables           | Implemented                   | `TemplateExpander` preserves unknown tokens and optional `onUnknown`.                                                                                                                                                                                   |
| 17 Schema plugins               | Implemented at schema resolve | Loader accepts `schemaPlugins`.                                                                                                                                                                                                                         |
| 18 Schema overrides             | Implemented                   | Structural Zod validation at load.                                                                                                                                                                                                                      |
| 19 Context spec selection       | Partial                       | Patterns load and compile. Spec defaults `['default:*']` / workspace `['*']` are not applied.                                                                                                                                                           |
| 20 Context mode                 | Implemented                   | default `summary` at compile; `lazy` rejected; workspace `contextMode` rejected by strict schema.                                                                                                                                                       |
| 21 Project context instructions | Implemented                   | file paths resolved relative to config dir.                                                                                                                                                                                                             |
| 22 Approvals                    | Implemented                   | both default `false`.                                                                                                                                                                                                                                   |
| 23 Logging                      | Implemented                   | default `info`.                                                                                                                                                                                                                                         |
| 24 LLM optimization             | Partial / drifted             | boolean load + non-boolean reject. Runtime uses the flag for context optimization. Spec’s “first use case” is metadata generation via LLM; `GenerateSpecMetadata` is deterministic extraction.                                                          |
| 25 Plugin declarations          | Partial                       | Zod validates entries when present. Spec says `plugins` MUST be included; schema marks `plugins` optional. Init writes no `plugins` section.                                                                                                            |
| 26 Config writer port           | Implemented                   | `initProject`, `addPlugin`, `removePlugin`, `listPlugins`. Port is an interface.                                                                                                                                                                        |
| 27 Startup validation           | Mostly implemented            | cascade/`remove`/`extends`/legacy fields. Duplicate-workspace warning not found.                                                                                                                                                                        |
| 28 Legacy warnings              | Implemented                   | `config.warnings` preserved.                                                                                                                                                                                                                            |
| 29 Project-level graph config   | Implemented                   | defaults for `testPaths`/`ignorePaths`.                                                                                                                                                                                                                 |
| 30 Graph file size limit        | Implemented                   | omitted stays absent; 0 accepted; invalid rejected.                                                                                                                                                                                                     |

**Re-verify: excludeActors defaults.**  
Spec: default `["specd", "system@getspecd.dev"]`. Verify: when privacy is present and `excludeActors` omitted, **config is loaded** and `excludeActors` contains those values.  
Code: loader copies `data.privacy` as parsed; omitted `excludeActors` stays undefined. `PrivacyActorResolver._isExcluded` uses `this._config.excludeActors ?? ['specd', 'system@getspecd.dev']`. Runtime obfuscation can still match the spec; the loaded `SpecdConfig` does not.

**Re-verify: contextIncludeSpecs defaults.**  
Spec: project default `['default:*']`; workspace default `['*']`.  
Code: loader test `'omits contextIncludeSpecs from SpecdConfig when not declared'` expects `undefined`. `SpecdConfig` comment: “When omitted, no project-level include patterns are applied.” `resolveConfiguredContextSpecs` uses `config.contextIncludeSpecs ?? []` and `workspaceConfig.contextIncludeSpecs ?? []`. `buildCompileContextConfig` skips workspaces with both include and exclude undefined. Compile tests that need includes pass explicit patterns.

**Re-verify: config validate command.**  
Spec requires `specd config validate` to error on unknown workspace qualifiers and warn on unmatched patterns. Schema-reference text lists `config validate` as schema-independent. CLI: `specd config` only registers `show`. `docs/cli/config.md` documents only `show`. `docs/guide/configuration.md` still tells users to run `specd config validate`.

**Re-verify: llmOptimizedContext.**  
Loader accepts boolean, rejects non-boolean, leaves omitted field undefined. Consumers use `?? false` or `=== true`. Spec default false is effectively honored. Spec also says true makes the metadata agent invoke an LLM; current metadata generation does not.

**Re-verify: specd init.**  
`specd init` is a top-level alias of `project init`. `FsConfigWriter.initProject` writes `schema` + default workspace, creates `.specd/{changes,drafts,discarded,archive,metadata}`, gitignores `specd.local.yaml` and `specd.local.*.yaml`. Verify scenario expects storage paths `specd/changes` and `specd/archive`; implementation uses `.specd/...`. Init omits an explicit `storage` block and relies on loader defaults. Init calls `ensureTmpGitignore(storageBase)` with `storageBase = <project>/.specd`, which creates `.specd/tmp/.gitignore`, while runtime tmp is `{configPath}/tmp` (`.specd/config/tmp`).

**Re-verify: docs/examples of storageRoot.**  
Current isolated-index examples pass `.specd/config` / `/absolute/path/to/.specd/config`. That matches `storageRoot`/`storagePath` = `configPath`. Persistence files remain under `{storageRoot}/graph`. Earlier audit snapshots that cited `.specd/config/graph` as `storageRoot` do not match the files on disk now.

## Discrepancies (separate CHANGE-DELTA vs BASELINE)

### CHANGE-DELTA

#### CD-1. Derived graph/tmp roots: merged spec matches implementation; archived spec does not

- **Merged spec:** `{configPath}/graph` and `{configPath}/tmp`.
- **Archived spec / archived verify:** `{specdPath}/graph` and `{specdPath}/tmp`.
- **Code:** `createCodeGraphProvider` → `config.configPath`; SQLite joins `graph` and `tmp`; live DB is `.specd/config/graph`.
- **If merged spec is right:** implementation and change tests comply. Archive must land the delta or the published spec stays wrong.
- **If archived spec is right:** implementation has been writing the graph one directory deeper (`config/` under `specdPath`) than the published spec. Design explicitly rejected moving the DB to `{specdPath}/graph`.
- **If both are incomplete:** spec names persistence directories; isolated-index API names the parent `storageRoot`. Docs now show the parent. Spec does not mention `storageRoot`.

No open implementation bug against the **merged** delta for the live graph location.

#### CD-2. Init still seeds tmp gitignore under `specdPath`, not `{configPath}/tmp`

- **Merged spec:** tmp scratch is `{configPath}/tmp`.
- **Code:** `initProject` calls `ensureTmpGitignore(<project>/.specd)`, creating `.specd/tmp/.gitignore`. Runtime change locks and graph scratch use `.specd/config/tmp`.
- **If spec is right:** init prepares the old tmp root and never creates `{configPath}/tmp`.
- **If code is right:** init only needs workflow storage dirs; runtime creates config tmp on first lock/index. Spec does not require init to create graph/tmp.
- Severity: medium for layout consistency; not a search-behavior bug.

#### CD-3. Loader does not existence-check `{configPath}/graph` or `{configPath}/tmp`

- **Spec:** loader MUST verify physical existence of resolved absolute directory paths in `SpecdConfig` (including `specdPath`, storage, workspace paths). Graph/tmp are derived, not `SpecdConfig` fields.
- **Code:** checks `specdPath` and storage/workspace paths; does not check `configPath` or derived graph/tmp. SQLite `mkdirSync`s graph/tmp on open.
- **If spec is right and “all resolved directories” includes derived dirs:** missing graph/tmp should fail load.
- **If spec is right as written:** derived dirs are outside the listed `SpecdConfig` paths; lazy mkdir is allowed.
- Severity: low / ambiguity.

#### CD-4. Config-loader tests assert derived paths by joining `configPath`, not by reading a loader-produced graph dir

- Tests match the merged verify scenarios’ path math.
- They do not open a graph store or assert on-disk `{configPath}/graph`.
- Coverage gap, not a contradiction. See Missing Tests.

### BASELINE

#### B-1. `specd config validate` is specified and documented in the guide, but the CLI has no such command

- **Spec:** unknown workspace qualifiers fail `specd config validate`; unmatched patterns warn; `config validate` skips schema resolution.
- **Code:** `packages/cli/src/program.ts` registers only `registerConfigShow`. `specd config --help` lists `show` only.
- **Docs:** `docs/guide/configuration.md` instructs `specd config validate`. `docs/cli/config.md` documents only `show`. Global docs: guide parameters MUST match implementation.
- **If spec is right:** missing command; validate-only error/warning scenarios cannot run.
- **If code is right:** spec and guide still describe a command that was never shipped or was removed.
- Severity: high (baseline).

#### B-2. Context include defaults are not applied

- **Spec:** omitted project `contextIncludeSpecs` behaves as `['default:*']`; omitted workspace includes behave as `['*']`.
- **Code:** omitted values stay undefined / `[]`. Comment on `SpecdConfig.contextIncludeSpecs` says omitted means no project-level includes. Loader test locks that behavior.
- **If spec is right:** projects that omit the field silently drop the default include set.
- **If code is right:** spec and this repo’s own `specd.yaml` (`contextIncludeSpecs: default:*`) describe an explicit opt-in, not a default.
- Severity: high (baseline). This repo currently sets the pattern explicitly, so local behavior can look correct.

#### B-3. `excludeActors` default is not materialized at load

- **Spec verify:** after load, omitted `excludeActors` contains the two defaults.
- **Code:** default applied later in `PrivacyActorResolver`.
- **If spec/verify is right:** `config show` / loaded config omit the default list.
- **If code is right:** verify over-specifies load-time materialization; runtime still excludes those actors.
- Severity: medium (baseline).

#### B-4. `plugins` MUST vs optional

- **Spec:** “`specd.yaml` MUST include a `plugins` section”.
- **Code:** `plugins: PluginsZodSchema.optional()`. Init writes no plugins. This repo’s config does include plugins.
- **If spec is right:** configs without `plugins` should fail load.
- **If code is right:** spec MUST is stale; plugins are optional until install.
- Severity: medium (baseline). Spec also shows `plugins.agents?`, which already weakens MUST.

#### B-5. Init storage paths: verify says `specd/changes`; implementation uses `.specd/changes`

- **Verify:** init creates storage paths `specd/changes` and `specd/archive`.
- **Code:** creates `.specd/changes` etc. Loader defaults omitted storage to `<specdPath>/changes`.
- **If verify is right:** init writes the wrong directories.
- **If code is right:** verify/examples still use the pre-`.specd` layout (`specd/changes` also appears in spec examples).
- Severity: medium (baseline spec drift).

#### B-6. Undocumented YAML `configPath` override

- **Merged spec requirement 15:** only `specdPath` is declared; `configPath` is derived as `<specdPath>/config`.
- **Code / guide:** Zod accepts optional YAML `configPath`; loader resolves it relative to the config file. Guide documents `configPath: .specd/config`.
- **If spec is right:** extra YAML key should be rejected by the strict schema, or the spec should document the override.
- **If code/guide is right:** spec omitted a real field. Change delta did not add it.
- Severity: medium (baseline). Affects derived graph root when overridden.

#### B-7. Extra environment overrides

- **Spec:** three mappings (`SPECD_ACTOR_PROVIDER`, `SPECD_PRIVACY_SALT`, `SPECD_PRIVACY_MODE`).
- **Code:** also `SPECD_LOG_LEVEL`, `SPECD_CONTEXT_MODE`, `SPECD_LLM_OPTIMIZED`, `SPECD_SCHEMA`. Guide mentions `SPECD_SCHEMA`.
- **If spec is right:** extra overrides are unspecified behavior.
- **If code is right:** spec env list is incomplete.
- Severity: low (baseline).

#### B-8. Directory-existence check disabled under Vitest / `NODE_ENV=test`

- **Spec:** missing directories MUST throw `StorageDirectoryNotFoundError`.
- **Code:** `checkDir` returns immediately when `skipDirCheck`, `NODE_ENV === 'test'`, or `VITEST !== undefined`.
- **If spec is right:** production behavior may still throw; tests never observe the loader throw, and any test process with `VITEST` set skips the check even without `skipDirCheck`.
- **If code is right:** tests need the skip because fixtures often omit directories; spec should document the test escape.
- Severity: medium (baseline). No `config-loader.spec.ts` assertion for this error.

#### B-9. metadataPath auto-derivation walks `.git` only

- **Spec / vcs-adapter-port:** VCS root includes git, hg, svn.
- **Code:** `resolveMetadataPathForWorkspace` walks parents looking only for `.git`.
- **If spec is right:** hg/svn projects get fallback metadata paths.
- **If code is right:** metadata layout is git-specific despite VCS-neutral discovery.
- Severity: medium (baseline). Discovery itself uses `createVcsAdapter`.

#### B-10. Duplicate workspace names: verify requires `specd config validate` warning

- YAML last-wins is inherent. No warning implementation found. Command in B-1 is missing, so the scenario cannot pass as written.
- Severity: low/medium (baseline).

#### B-11. LLM optimization “first use case” vs current metadata pipeline

- **Spec:** `llmOptimizedContext: true` makes the metadata agent invoke an LLM for richer descriptions/scenarios/`dependsOn`.
- **Code:** flag gates optimized context rendering and persisted spec optimizations. `GenerateSpecMetadata` extracts structurally.
- **If spec is right:** metadata generation ignores the flag.
- **If code is right:** spec describes an older or planned metadata-agent behavior.
- Severity: medium (baseline).

#### B-12. Guide says omitted `storage` is a startup error; spec and loader default it

- **Spec:** storage section completely optional; loader fills fs defaults under `specdPath`.
- **Guide:** “`storage` section is missing, or `changes` or `archive` sub-key is absent” is a startup error.
- **Code:** omitted storage succeeds (see omitted-storage tests / init without storage block).
- Global docs: guide parameters MUST match implementation.
- Severity: medium (baseline docs).

#### B-13. Named storage adapters wording vs project-level `storage`

- Spec requirement title/body: “Workspace storage configuration SHALL support named storage adapter selection”.
- Implementation: named adapters apply to workspace specs/schemas bindings and project storage bindings; unknown names fail at composition.
- Ambiguity, not a proven runtime bug.

#### B-14. Loader does not check `configPath` directory existence

- Spec lists `specdPath`, storage, workspace paths. `configPath` is a resolved `SpecdConfig` path. Init does not mkdir `.specd/config`. Graph open creates `graph`/`tmp` later.
- If spec’s “all resolved absolute directory paths” includes `configPath`, load should fail when `.specd/config` is absent. Live projects usually already have it.

## Test Coverage

Primary suites: `packages/core/test/infrastructure/fs/config-loader.spec.ts`, `config-writer.spec.ts`, `change-repository.spec.ts`, `compile-context.spec.ts`, `privacy-actor-resolver.spec.ts`, `template-expander.spec.ts`, `packages/cli/test/commands/project-init.spec.ts`, `config-show.spec.ts`.

| Area                                                           | Coverage                | Notes                                                              |
| -------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| CHANGE: default specdPath/configPath + derived graph/tmp joins | Covered                 | `Requirement: configPath` tests assert `.specd/config/{graph,tmp}` |
| CHANGE: explicit specdPath derived dirs                        | Covered                 | `custom-specd/config/{graph,tmp}`                                  |
| CHANGE: explicit YAML `configPath`                             | Covered                 | resolves relative to specd.yaml                                    |
| Change locks path                                              | Covered                 | `change-repository.spec.ts`                                        |
| Graph store `{storagePath}/graph`                              | Indirect                | code-graph tests; not a core:config loader test                    |
| Discovery / CWD-only                                           | Partial                 | git-oriented; no hg/svn                                            |
| Privacy hash salt                                              | Covered                 |                                                                    |
| excludeActors defaults at load                                 | Missing                 | resolver tests only custom exclude lists                           |
| Env privacy override                                           | Covered                 |                                                                    |
| Cascade / local / removal                                      | Covered                 | large loader suite                                                 |
| Workspaces / reserved root / graph package                     | Covered                 |                                                                    |
| Graph path semantics                                           | Mostly code-graph       | loader stores patterns                                             |
| Storage defaults / named adapters                              | Partial                 | named adapter load tests exist                                     |
| Context include **defaults when omitted**                      | Contradicted by tests   | loader asserts omitted → `undefined`                               |
| Context pattern compile behavior                               | Partial                 | tests pass explicit patterns                                       |
| `config validate` command                                      | Missing                 | command absent                                                     |
| llmOptimizedContext true / non-boolean                         | Covered                 | omitted default-false not asserted on load                         |
| plugins parse/reject                                           | Covered                 | optional absence allowed                                           |
| init gitignore + `.specd` dirs                                 | Covered                 | does not assert `{configPath}/tmp`                                 |
| Missing-dir `StorageDirectoryNotFoundError`                    | Missing in loader tests | check skipped under Vitest                                         |
| Template unknown tokens                                        | Covered                 |                                                                    |
| maxFileBytes                                                   | Covered                 |                                                                    |
| Logging / approvals / invalidationPolicy                       | Covered                 |                                                                    |

Testing global: loader tests use `path.join` for derived dirs (good). Config-loader tests run under Vitest, which disables the existence check (gap vs spec MUST).

## Missing Tests

### CHANGE-DELTA

1. No test that `createCodeGraphProvider(specdConfig)` opens `{config.configPath}/graph` (composition is asserted in code-graph/docs, not in core:config tests).
2. No test that init creates or gitignores `{configPath}/tmp` rather than `{specdPath}/tmp`.
3. No loader test that missing `{configPath}/graph` is accepted or rejected (spec ambiguity CD-3).
4. Verify scenarios for derived dirs are covered by path-join assertions only.

### BASELINE

1. `excludeActors` defaults `["specd", "system@getspecd.dev"]` after load, and runtime exclusion of those actors when the field is omitted.
2. Omitted project `contextIncludeSpecs` behaves as `['default:*']` (current tests assert the opposite).
3. Omitted workspace `contextIncludeSpecs` behaves as `['*']` when that workspace is active.
4. `specd config validate` unknown-qualifier error and unmatched-pattern warning.
5. Loader throws `StorageDirectoryNotFoundError` for missing specd/storage/workspace dirs outside the Vitest skip.
6. `llmOptimizedContext` omitted → effective false at metadata/context entry points.
7. Duplicate workspace name warning.
8. Discovery bounded by hg/svn roots.
9. `plugins` section required vs optional.
10. Init storage paths vs verify `specd/changes`.
11. `llmOptimizedContext: true` causes metadata-agent LLM use (if spec remains as written).

## Spec Dependency Chain / global consistency

Depth-1 dependencies of `core:config`:

- `core:vcs-adapter-port` — discovery uses `createVcsAdapter` / `rootDir()`. Compatible with the change delta. Baseline gap: metadataPath walk is git-only (B-9). No contradiction with `{configPath}/graph`.
- `core:spec-id-format` — workspace names and `parseSpecPattern` used at load. Compatible. Change delta does not alter ID rules.
- `default:_global/architecture` — YAML validated at infrastructure boundary; `ConfigLoader` is an abstract class; `ConfigWriter` is an interface (allowed: no shared constructor invariants). Graph store lives in `@specd/code-graph`; hosts derive storage from `SpecdConfig.configPath`. Compatible with the delta.

Globals:

- **conventions:** kebab-case modules, named exports, `SpecdError` subclasses (`ConfigValidationError`, `StorageDirectoryNotFoundError`). No change-delta conflict.
- **cross-platform:** derived paths use `path.resolve` / `path.join`. Spec ID / workspace rules reject Windows device names. Change delta paths are host-joined. No contradiction.
- **testing:** Vitest, `test/` layout. Loader tests skip directory checks under Vitest, which weakens the spec MUST. Path assertions use `path.join`.
- **docs:** guide correctly documents `{configPath}/graph` and `{configPath}/tmp`. Isolated-index `storageRoot` examples currently show `configPath`. Guide still documents missing `specd config validate` and treats omitted `storage` as fatal, which disagrees with spec+loader. `docs/cli/config.md` does not mention `validate`. Global docs rule: guide parameters MUST match implementation.

Change-delta vs dependencies: no depth-1 spec requires `{specdPath}/graph`. Aligning persistence to `configPath` matches code-graph composition and does not break VCS, spec-id, or architecture contracts.

## Summary counts

| Metric                                                                    |                                                                        Count |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------: |
| Requirements audited                                                      |                                                                           30 |
| Constraints audited                                                       |                                                                            3 |
| Change-delta requirements                                                 |                                                                            1 |
| Change-delta verify scenarios modified                                    |                                                                            2 |
| CHANGE-DELTA open implementation bugs vs **merged** spec (graph location) |                                                                            0 |
| CHANGE-DELTA discrepancies / ambiguities                                  | 4 (CD-1 archive drift; CD-2 init tmp; CD-3 existence check; CD-4 test depth) |
| BASELINE discrepancies                                                    |                                                              14 (B-1 … B-14) |
| Requirements fully implemented                                            |                                                                           18 |
| Requirements partial / drifted                                            |                                                                           12 |
| Requirements missing                                                      |   0 entire requirements; 1 specified CLI command missing (`config validate`) |
| Test areas covered (approx.)                                              |                                                                           22 |
| Test areas partial                                                        |                                                                            8 |
| Test areas missing                                                        |                                                                    11 listed |
| Depth-1 contradictions with the change                                    |                                                                            0 |

**CHANGE-DELTA verdict:** merged `core:config` `{configPath}/graph` and `{configPath}/tmp` match loader-derived `configPath`, code-graph storage, live `.specd/config/{graph,tmp}`, change-lock layout, and current isolated-index `storageRoot` docs. Remaining delta issues are init tmp gitignore location, existence-check scope, and archive-vs-merged spec until the change is archived.

**BASELINE verdict:** several long-standing `core:config` gaps remain, especially missing `specd config validate`, unapplied context-include defaults, and `excludeActors` defaults not materialized at load.

## Depth-1 dependency notes

No depth-1 dependency contradicts the change. `core:vcs-adapter-port` still bounds discovery; the graph root move from `{specdPath}` to `{configPath}` does not change VCS APIs. `core:spec-id-format` is unused by the path delta. Architecture still wants hosts to consume resolved config rather than hardcoding `.specd/graph`.

---

# Partial file: `_partial-globals.md`

# Partial audit: project-wide globals

- Change: `graph-search-file-source-perf`
- Mode: change audit (globals batch)
- Spec fetch: `node packages/cli/dist/index.js specs show <specId> --format text`
- Change specs: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`
- Neither archived specs nor code is treated as source of truth. Discrepancies list both interpretations.
- Scope: implementation and docs touched by this change, plus consistency of change-spec previews against these globals.
- Graph: current (`stale: false`); no reindex.
- Read-only. No source or spec files modified.

Touched surfaces verified:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`
- `packages/code-graph/src/composition/code-graph-provider.ts`
- `packages/code-graph/src/application/services/resolve-graph-selector.ts`
- `packages/cli/src/commands/graph/search.ts`
- `packages/cli/src/commands/graph/with-provider.ts`
- `packages/cli/src/index.ts`
- `packages/cli/src/handle-error.ts`
- `packages/sdk/src/orchestration/run-graph-search.ts`
- `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`, `docs/guide/configuration.md`, `docs/code-graph/services.md`, `docs/sdk/index.md`
- related tests under `packages/code-graph/test`, `packages/cli/test`, `packages/sdk/test`, `packages/core/test`

Change-spec preview status:

| Spec                        | Preview status |
| --------------------------- | -------------- |
| `cli:graph-search`          | merged         |
| `sdk:run-graph-search`      | no-op          |
| `code-graph:graph-store`    | merged         |
| `core:config`               | merged         |
| `code-graph:composition`    | merged         |
| `code-graph:document-model` | merged         |
| `cli:graph-cli-context`     | merged         |
| `cli:entrypoint`            | no-op          |

---

# Spec: default:\_global/architecture

## Requirements Summary (relevant subset + full consistency check)

Hexagonal layers (`domain` / `application` / `infrastructure` / `composition`), application uses ports only, composition is the only layer that may import infrastructure, adapter packages contain no business logic, manual DI, curated public barrels, CLI/MCP hosts import `@specd/sdk` rather than mixing `@specd/core` and `@specd/code-graph`.

Relevant to this change: search orchestration lives in `@specd/code-graph` application + composition; CLI is a delivery adapter; SDK orchestrates host search. Full consistency check: no change-spec requirement asks CLI to import infrastructure or reconstruct category searches.

## Implementation Status relative to this change

| Requirement                                | Status                               | Evidence                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Layered structure                          | Implemented                          | `SearchCodeGraph` is in `application/use-cases`; SQLite matcher is in `infrastructure/sqlite`; `CodeGraphProviderImpl.search` is in `composition`.                                                                             |
| Domain purity                              | N/A for new search files             | Touched search use case does not add domain I/O.                                                                                                                                                                               |
| Application uses ports only                | Implemented                          | `search-code-graph.ts` imports `GraphStore` from `domain/ports/graph-store.js`. No `infrastructure/` import.                                                                                                                   |
| Composition wires adapters                 | Implemented                          | `code-graph-provider.ts` constructs `SearchCodeGraph` and may import infrastructure lock helpers.                                                                                                                              |
| Adapter packages contain no business logic | Implemented with presentation caveat | `packages/cli/src/commands/graph/search.ts` delegates to `runGraphSearch` from `@specd/sdk`. Ranking, file-pattern matching, and limits stay in Code Graph. Compact projection lives in CLI `compact-views.ts` (presentation). |
| Manual DI                                  | Implemented                          | Use case constructed with store; CLI/SDK open provider through SDK helpers.                                                                                                                                                    |
| No circular package deps                   | Implemented                          | `@specd/cli` depends on `@specd/sdk`; CLI `package.json` has no `@specd/core` or `@specd/code-graph`.                                                                                                                          |
| Curated public entry points                | Implemented                          | CLI source imports search types from `@specd/sdk`. Grep of `packages/cli/src` found no `@specd/core` or `@specd/code-graph` imports.                                                                                           |
| YAML validation at infrastructure boundary | N/A                                  | This change does not add YAML readers.                                                                                                                                                                                         |
| CLI guide delivery adapter                 | N/A                                  | This change does not touch guide delivery.                                                                                                                                                                                     |

`SearchCodeGraph` constructor receives the store port:

```175:180:packages/code-graph/src/application/use-cases/search-code-graph.ts
export class SearchCodeGraph {
  /**
   * Creates a unified graph-search use case.
   * @param store - Open graph store.
   */
  constructor(private readonly store: GraphStore) {}
```

CLI search delegates:

```302:319:packages/cli/src/commands/graph/search.ts
            const result = await runGraphSearch(hostContext, {
              query,
              categories,
              limit,
              snippet: opts.snippet === true,
              specContent: opts.specContent === true,
              ...(kinds !== undefined ? { kinds } : {}),
              ...(opts.file ? { file: opts.file } : {}),
```

Exact `--file` normalization is in composition, as `code-graph:composition` requires:

```1001:1021:packages/code-graph/src/composition/code-graph-provider.ts
  async search(input: SearchCodeGraphInput): Promise<SearchCodeGraphResult> {
    await this.assertAvailable()
    if (input.filePattern === undefined || hasWildcard(input.filePattern)) {
      return this.referenceSearch.execute(input)
    }
    const resolved = await this.resolveFileSelector(input.filePattern)
    ...
        filePattern: match.canonicalPath,
        exactFile: true,
```

## Discrepancies

None that clearly violate hexagonal import rules in the touched files.

Possible interpretation notes (not counted as architecture violations):

- Application `resolve-graph-selector.ts` imports `node:path`. Architecture forbids application importing infrastructure adapters, not Node path utilities. Cross-platform path rules are audited under `_global/cross-platform`.
- CLI `search.ts` still contains a large `--detailed` text renderer. That is delivery formatting, not search ranking.
- Architecture text says application ports live in `application/ports/`. Code Graph `SearchCodeGraph` uses `GraphStore` from `domain/ports/`. That is a pre-existing package pattern, not introduced by this change.

## Test Coverage

- Application search tests use an in-memory store double (`packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`).
- Composition tests cover unified `provider.search` and exact file/document selector normalization (`packages/code-graph/test/composition/code-graph-provider.spec.ts`).
- CLI tests mock `withProvider` and assert one `runGraphSearch`/`provider.search` call.

## Missing Tests

- No architecture-specific missing test beyond the layering already implied by existing unit/composition tests.

## Spec Dependency Chain

- Architecture has no spec dependencies.
- `code-graph:graph-store`, `core:config`, and `code-graph:composition` depend on this global.
- `code-graph:composition` merged search surface matches composition-layer ownership of unified search.
- `cli:graph-search` and `sdk:run-graph-search` keep CLI/SDK as adapters over Code Graph search.
- `cli:graph-cli-context` keeps provider lifecycle in `withProvider` → `withOpenGraphProvider`.
- No change-spec requirement asks CLI to import infrastructure or reconstruct category searches.

## Summary counts

- Requirements reviewed: 14
- Implemented / conformant for this change: 9
- N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/conventions

## Requirements Summary (relevant subset + full consistency check)

Strict TypeScript, ESM, named exports, kebab-case files, no `any`, explicit public return types, `SpecdError` for expected failures, underscore backing fields, lazy collection loading, immutability preference.

Full consistency check: change specs do not override kebab-case, ESM, or `SpecdError` rules. `cli:graph-search` validation failures are expected to exit through CLI error handling.

## Implementation Status relative to this change

| Requirement           | Status                                              | Evidence                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESM / kebab-case      | Implemented                                         | Touched sources are `.ts` kebab-case; packages are `"type": "module"`.                                                                                                                             |
| Named exports         | Implemented                                         | No `export default` in touched production files.                                                                                                                                                   |
| No `any`              | Implemented in production; nearby assertion remains | Grep of touched production files found no `: any` / `as any`. `sqlite-graph-database.ts:1993` uses `row.kind as never` when applying kind filters. That is not `any`, but it bypasses kind typing. |
| Explicit return types | Implemented on inspected exports                    | `SearchCodeGraph.execute`, `runGraphSearch`, `withProvider`, `parseFormat`, `formatFromArgv` have return types.                                                                                    |
| Error types           | Implemented                                         | CLI validation uses `cliError` / `InvalidFormatError` / `CliValidationError`. Search use case does not throw generic `Error` for empty query; it returns empty categories.                         |
| Lazy loading          | Conformant for search as a content query            | Search returns match rows/snippets by design; this is not a repository `list()`. Conventions constraint still says collection `search()` returns metadata only. See C2.                            |
| File naming of tests  | Implemented                                         | Tests live under `test/` with `.spec.ts`.                                                                                                                                                          |
| Immutability          | Implemented on inspected result types               | Search result arrays and option objects use `readonly`.                                                                                                                                            |

## Discrepancies

### C1. `as never` on SQLite kind filter (low)

- **Code:** `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1993` — `options.kinds.includes(row.kind as never)`.
- **If conventions are right:** `row.kind` should be narrowed to `SymbolKind` without a blanket assertion.
- **If code is right:** SQLite row typing is wider than `SymbolKind`, and `as never` is a local escape that still avoids `any`.
- Pre-existing relative to file-pattern work; flagged because this file is in the touched set.

### C2. Collection `search()` returns content-bearing matches (info / interpretation)

- **Conventions constraint:** “Collection methods (`list`, `search`) return metadata/reference types only — no content pre-loading.”
- **Change specs / implementation:** source-content search verifies matches against persisted `FileNode.content` and may return snippets. `cli:graph-search` requires precise occurrences from indexed content.
- **If conventions are right:** search should return identifiers and load content through an explicit get.
- **If change specs are right:** source-content search is a content query by contract; the lazy-loading rule is aimed at repository listing, not ranked content search.

### C3. Test `as any` in `handle-error.spec.ts` (low)

- **Test:** `packages/cli/test/handle-error.spec.ts:300-301` — `(customError as any).specd = true`.
- **If conventions apply to tests:** replace with a typed Specd-like object.
- **If tests may use `as any` for discriminator fixtures:** the production `isSpecdErrorLike` path is still covered. Testing global separately forbids `as unknown as Port`, not every test assertion.

## Test Coverage

Convention rules are mainly compile/lint properties. Related tests exist and use Vitest `.spec.ts` files. SDK search tests use `satisfies CodeGraphProvider`.

## Missing Tests

- None required specifically for conventions beyond lint/typecheck.

## Spec Dependency Chain

- Conventions depends on `default:_global/error-handling-conventions`.
- Change specs do not override kebab-case, ESM, or `SpecdError` rules.
- `cli:entrypoint` no-op preview still requires typed CLI errors, consistent with conventions + error-handling globals.

## Summary counts

- Requirements reviewed: 10
- Implemented / conformant: 8
- Discrepancies: 3 (1 low production assertion, 1 info lazy-loading interpretation, 1 low test `as any`)
- Missing tests: 0

---

# Spec: default:\_global/cross-platform

## Requirements Summary (relevant subset + full consistency check)

Portable production behaviour on macOS, Linux, and Windows. Filesystem paths use `node:path`. Persisted/logical identifiers normalize to `/`. Text parsing treats CRLF, lone CR, and LF as equivalent. No hardcoded separators when building host paths. Two paths that differ only in case MUST NOT be treated as distinct files by logic that must run on Windows and macOS.

Audit focus: `--file` / `filePattern` matching, `\` vs `/`, CRLF/LF/lone CR, `node:path`, case sensitivity of exact selectors.

Full consistency check: `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. Design states: do not amend `_global/cross-platform`. User deferred fixing the global/change-spec tension; this audit still reports it.

## Implementation Status relative to this change

| Concern                                     | Status                                                        | Evidence                                                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical path matching normalizes `\` to `/` | Implemented                                                   | Application, SQLite, in-memory test double, and SDK otherMatches all `replaceAll('\\','/')` before compare.                                                                         |
| Host filesystem paths use `node:path`       | Implemented                                                   | `resolve-graph-selector.ts` uses `isAbsolute` + `relative`. SQLite store uses `join(storagePath, 'graph')`. Isolated lock uses `join(resolve(storagePath), 'graph', 'index.lock')`. |
| Exact selector path forms                   | Implemented                                                   | Composition resolves non-wildcard selectors through `resolveFileSelector`, which accepts canonical, project-relative, and absolute forms.                                           |
| Wildcard selectors stay patterns            | Implemented                                                   | `hasWildcard` treats `*`, `?`, `[` as patterns; matching is case-insensitive anchored glob after separator normalization.                                                           |
| CRLF vs LF for source-file ranges           | Implemented                                                   | `createLineIndex` treats `\n` as the line break and subtracts a preceding `\r` from the column.                                                                                     |
| Lone CR                                     | Implemented against the change spec; tension with this global | See D1.                                                                                                                                                                             |
| Case sensitivity of wildcards               | Implemented                                                   | Pattern compiled with `'i'`.                                                                                                                                                        |
| Case sensitivity of exact selectors         | Tension with this global                                      | `findFilesByProjectRelativePath` uses SQL `project_relative_path = ?`. See D2.                                                                                                      |

Path matching in the use case:

```135:142:packages/code-graph/src/application/use-cases/search-code-graph.ts
function matchesSearchFilePattern(filePath: string, filePattern: string): boolean {
  const normalizedPath = filePath.replaceAll('\\', '/')
  const normalizedPattern = filePattern.replaceAll('\\', '/')
  const pattern = new RegExp(
    '^' + normalizedPattern.replaceAll('.', '\\.').replaceAll('*', '.*') + '$',
    'i',
  )
  return pattern.test(normalizedPath)
```

SQLite equivalent:

```174:186:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
function compileSearchFilePattern(filePattern: string): RegExp {
  const normalized = filePattern.replaceAll('\\', '/')
  return new RegExp('^' + normalized.replaceAll('.', '\\.').replaceAll('*', '.*') + '$', 'i')
}

function matchesSearchFilePattern(filePath: string, pattern: RegExp): boolean {
  return pattern.test(filePath.replaceAll('\\', '/'))
}
```

Absolute selector conversion:

```469:476:packages/code-graph/src/application/services/resolve-graph-selector.ts
function toProjectRelativePath(input: string, projectRoot?: string): string | null {
  if (isAbsolute(input)) {
    if (projectRoot === undefined) {
      return null
    }
    return normalizeRelativePath(relative(projectRoot, input))
  }
  return normalizeRelativePath(input)
}
```

Line-ending model in search:

```647:649:packages/code-graph/src/application/use-cases/search-code-graph.ts
 * Line breaks are `\n` and `\r\n`. A lone `\r` is not a line break.
 */
interface LineIndex {
```

Storage path uses `node:path`:

```428:434:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  async open(storagePath: string, runtime?: SqliteRuntimeDescriptor): Promise<void> {
    this.storagePath = storagePath
    this.runtime = runtime
    this.graphDir = join(storagePath, 'graph')
    this.tmpDir = join(storagePath, 'tmp')
```

Exact lookup is case-sensitive equality:

```584:586:packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts
  findFilesByProjectRelativePath(projectRelativePath: string): FileNode[] {
    const rows = this.statement(
      'SELECT path, project_relative_path, language, content_hash, workspace, category, description, content, namespace, namespace_separator FROM files WHERE project_relative_path = ?',
```

## Discrepancies

### D1. Lone CR: global “equivalent line endings” vs change-spec scoped rule (medium) — deferred, still reported

- **Global (`_global/cross-platform`, Line endings and encoding):** “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- **Change spec (`cli:graph-search` Requirement: Source line endings):** “A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line.” Verify scenario: `ab\rneedle` stays on line 1 with `startColumn` 2. The same requirement says hash/marker normalization remain owned by the global.
- **Design:** keep archived lone-CR file-search behaviour; do not amend `_global/cross-platform`. User deferred a graph-wide lone-CR change.
- **Code:** `createLineIndex` starts a new line only on `\n`. A lone CR stays in the line. Column math subtracts one if the previous code unit is `\r`. Tests in `search-code-graph.spec.ts` assert the change-spec behaviour. Docs in `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` now state that a lone CR stays inside the line.
- **If the global is right:** source-content search should treat lone CR as a line break, matching LF. Current ranges would be wrong for classic Mac / lone-CR files. Docs that document the non-break would also be wrong relative to the global.
- **If the change spec is right:** this is an intentional scoped exception for source-content locations; the global still owns hashes and markers. The change spec itself records that split of ownership. Tree-sitter and archived file search also do not treat CR as a line break.
- Reviewer decision needed: keep the scoped exception, or amend the change spec / global so they agree. User deferred the global fix; the contradiction remains.

### D2. Exact `--file` lookup is case-sensitive (medium)

- **Global Case sensitivity:** “Two paths that differ only in case MUST NOT be treated as distinct files by logic that must run on Windows and macOS.”
- **Wildcard path:** `matchesSearchFilePattern` / `compileSearchFilePattern` compare case-insensitively (`'i'`).
- **Exact path:** composition rewrites a unique selector through `resolveFileSelector`, which calls `findFilesByProjectRelativePath`. SQLite uses `WHERE project_relative_path = ?` with no case fold.
- **If the global is right:** exact `--file packages/Core/src/Index.ts` on Windows/macOS should still resolve the stored `packages/core/src/index.ts` identity.
- **If current lookup is right:** graph identities are stored with on-disk casing, and exact selectors are identity lookups rather than filesystem opens. Wildcard matching already ignores case; exact rewrite does not.
- No related test feeds a case-different exact selector.

### D3. Windows drive-letter absolute `--file` still lacks a host-path test (medium, coverage adjacent)

- Production code normalizes backslashes for logical matching and uses host `isAbsolute` for absolute selectors.
- On Windows, `C:\repo\packages\core\src\index.ts` is absolute; on POSIX hosts the same string is not absolute under host `path.isAbsolute`.
- `resolve-graph-selector.spec.ts` covers POSIX absolute `/project/packages/core/src/index.ts` only. Grep of that file found no `C:\`, `win32`, or backslash cases.
- Backslash wildcard matching is now covered in the use case (`packages\\core\\src\\index*`) and CLI forwarding. That closes the earlier wildcard-backslash gap. Drive-letter absolute selectors remain untested for search.
- **If the global/testing contract is right:** Windows drive-letter `--file` forms need a `path.win32` or Windows-host test.
- **If current tests are enough:** CI Windows job will execute the same tests, but those tests never feed drive-letter selectors, so a Windows-only absolute-selector bug can still ship.

### D4. `replaceAll('\\','/')` vs `node:path` (low / likely conformant)

- Global: code that builds, splits, or compares **filesystem** paths must use `node:path`; logical identifiers must be stored/compared with `/`.
- Search matchers compare graph logical paths and user selectors, not host filesystem walks. Normalizing `\` to `/` is the logical-identifier rule.
- **If someone reads the matcher as filesystem comparison:** it should use `node:path`.
- **If matchers are logical-path comparison:** current normalization is the required technique.

## Test Coverage

- LF/CRLF identity of source-file ranges, snippets, and lone-CR column: covered in `search-code-graph.spec.ts` (given/when/then names).
- Forward-slash wildcards and project-relative `filePattern`: covered in use-case, SQLite, contract, and CLI tests.
- Backslash wildcard `filePattern`: covered in use-case symbol search; CLI test only asserts the raw selector is forwarded.
- POSIX absolute selector: covered in `resolve-graph-selector.spec.ts`.

## Missing Tests

- Windows drive-letter absolute `--file` via `path.win32` on POSIX hosts.
- Exact `--file` with mixed separators after composition normalization.
- Case-different exact `--file` selector against stored casing.
- SQLite / GraphStore contract cases for backslash `filePattern` (use-case covers it; store tests use `/` only).
- Lone-CR behaviour is tested against the change spec, not against the global “equivalent line endings” rule.

## Spec Dependency Chain

- Cross-platform has no spec dependencies. Testing and CI depend on it.
- `cli:graph-search` Source line endings intentionally scopes lone CR and points hash/marker rules back to this global. That is consistent internally, and inconsistent with a literal reading of the global parse rule (D1).
- `code-graph:graph-store` / `document-model` / `composition` require `filePattern` to match canonical path or `projectRelativePath`. They do not mention backslash normalization; implementation adds it, which supports this global.
- `core:config` merged preview names `{configPath}/graph`. Implementation joins with `node:path`. Consistent with this global’s path-building rule.

## Summary counts

- Requirements reviewed: 10
- Conformant for touched search/path code: 6
- Discrepancies: 4 (1 medium deferred spec-vs-global lone CR, 1 medium case-sensitive exact lookup, 1 medium Windows absolute coverage, 1 low interpretation)
- Missing tests: 5

---

# Spec: default:\_global/testing

## Requirements Summary (relevant subset + full consistency check)

Vitest only; tests in `test/` mirroring `src/`; unit tests mock ports; infrastructure tests use temp dirs; POSIX and Windows compatible; `node:path` in path tests; Given/When/Then names for behaviour tests; no snapshots; tests must also verify `_global/cross-platform` production rules, including CRLF/CR/LF identity for logical text.

Full consistency check: change verify scenarios for source line endings are implemented as Vitest tests. Those tests encode the change-spec lone-CR non-break, which conflicts with this testing global’s CRLF/CR identity rule (see T5 / cross-platform D1).

## Implementation Status relative to this change

| Requirement                            | Status                              | Evidence                                                                                                                                                                                                      |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest                                 | Implemented                         | Related tests import from `vitest`. Package test scripts run `vitest run`.                                                                                                                                    |
| `test/` + `.spec.ts`                   | Implemented                         | e.g. `packages/cli/test/commands/graph-search.spec.ts`.                                                                                                                                                       |
| No snapshots                           | Implemented                         | Repo grep of `packages/**/*.{ts,tsx}` found no `toMatchSnapshot` / `toMatchInlineSnapshot`.                                                                                                                   |
| CRLF/LF identity tests                 | Implemented against the change spec | Five given/when/then tests in `search-code-graph.spec.ts` (LF/CRLF ranges, lone CR, snippets, no-snippet ranges, mixed oracle).                                                                               |
| Path tests use portable selectors      | Partial                             | Forward-slash, backslash wildcards, and POSIX absolute selectors are tested. Drive-letter selectors are not.                                                                                                  |
| Given/When/Then names                  | Partial                             | New line-ending, filePattern, and some CLI tests use the pattern. Most older CLI/SDK/composition/SQLite tests do not.                                                                                         |
| Full port mocks                        | Partial                             | SDK `createMockGraphProvider` uses `satisfies CodeGraphProvider`. CLI search tests pass `mockProvider as never`. Graph CLI context tests use `{} as CodeGraphProvider` and `as never` on a VCS stub.          |
| Cross-platform production verification | Partial                             | CRLF production rule is tested against the change spec. Windows drive-letter branch is not exercised with `path.win32`. Lone CR is tested as a non-break, which is the opposite of this spec’s identity rule. |
| Integration temp dirs                  | Implemented for provider tests      | Composition search tests use `mkdtempSync(join(tmpdir(), ...))`.                                                                                                                                              |

Given/When/Then sample counts in related files:

| File                          | Notes                                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `search-code-graph.spec.ts`   | New line-ending and filePattern tests use GWT; many older ranking tests do not.                                            |
| `graph-search.spec.ts`        | A few new tests use GWT (`given a backslash --file selector...`, `given zero omitted counts...`); most names remain prose. |
| `run-graph-search.spec.ts`    | Two new barrel `--file` tests use GWT; most names remain prose.                                                            |
| `code-graph-provider.spec.ts` | Prose names.                                                                                                               |
| `sqlite-graph-store.spec.ts`  | Prose names.                                                                                                               |

## Discrepancies

### T1. Behaviour tests often omit Given/When/Then names (low)

- Spec: “Test descriptions follow the pattern `"given <state>, when <action>, then <outcome>"` for behaviour tests.”
- Many touched-area tests use prose names such as `delegates exactly once to unified Code Graph search...`.
- **If the spec is right:** rename behaviour tests.
- **If existing names are accepted as descriptive enough:** this is baseline naming debt. New CRLF and some `--file` tests already follow the required pattern.

### T2. Partial provider mocks via `as never` / empty object (medium)

- Spec: “No partial mocks with `as unknown as Port`. If a port has 5 methods, the mock implements all 5”.
- `packages/cli/test/commands/graph-search.spec.ts:131` — `fn(mockProvider as never)` with a handful of methods.
- `packages/cli/test/commands/graph-cli-context.spec.ts:10` — `fn({} as CodeGraphProvider)`.
- **If the spec is right:** CLI tests should use a full `CodeGraphProvider` double like the SDK helper.
- **If CLI tests are adapter tests:** they only need `search` because `withProvider` is mocked; the assertion rule still names ports, and `CodeGraphProvider` is the surface under stub.

### T3. Windows drive-letter path branch not tested (medium)

- Spec: production path rules “MUST have tests that exercise the platform-specific branch, using `path.win32` or a stubbed `process.platform` when the host cannot run it natively.”
- Backslash wildcards are now tested. No related search/selector test feeds `C:\...`.
- See cross-platform D3.

### T4. Hardcoded POSIX fixture roots in SDK and CLI search tests (low)

- `run-graph-search.spec.ts` builds config with `projectRoot: '/repo'`.
- `graph-search.spec.ts` mock config uses `/project/...`.
- `graph-cli-context.spec.ts` bootstrap fixture uses `/repository`.
- Spec forbids hardcoded POSIX absolute temp paths such as `/tmp` when asserting host paths. These fixtures are logical projection inputs, not `os.tmpdir()` results.
- **If fixtures never hit host FS APIs:** acceptable.
- **If projection uses host `relative`/`join`:** `/repo` can still work on Windows as a POSIX-looking absolute path under some Node path interpretations, but it is not a host-native fixture.

### T5. Lone CR tests assert non-equivalence with LF (medium) — same deferred conflict as cross-platform D1

- **Testing global:** “When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF.” Also: tests MUST verify `_global/cross-platform`.
- **Change tests:** `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2` asserts lone CR is not a line break, so lone-CR text is not equivalent to LF text `ab\nneedle`.
- **If the testing/cross-platform globals are right:** these tests lock in a portability violation.
- **If the change spec is right:** source-content locations are a scoped exception; hash/marker identity remains with the globals. The tests correctly lock the scoped rule.
- User deferred fixing the global; still reported.

### T6. `cli:graph-search` verify scenarios use hardcoded POSIX paths (low)

- Verify: `--config /tmp/other/specd.yaml` and `--path /tmp/repo`.
- Testing global forbids hardcoded POSIX absolute temp paths in tests.
- **If scenarios are illustrative CLI input:** acceptable as spec examples.
- **If tests copy those strings as host paths:** they would violate this testing global. Current CLI tests mock context resolution rather than opening `/tmp`.

## Test Coverage

Covered well:

- Unified search, filePattern on symbols/files/documents, project-relative wildcards
- Backslash wildcard matching at the use case
- CRLF/LF/lone CR source-file ranges and snippets (change-spec rule)
- CLI compact vs detailed, `--file` vs `--files`, GRAPH_BUSY / STALE exit 3
- SDK path projection, aliases, otherMatches, caller-owned provider
- Process-level `--format json --format invalid` structured `INVALID_FORMAT`
- Derived `{configPath}/graph` assertions in config-loader tests

## Missing Tests

- Windows drive-letter `--file`
- Case-different exact `--file`
- SQLite/contract backslash `filePattern`
- `graph search --format json` invalid `--kind` asserting preserved `CLI_VALIDATION_ERROR` (text stderr is asserted)
- TOON structured error for host-context failure (`withProvider` test covers JSON only)
- Full provider mock in CLI search tests
- Given/When/Then rename is process, not a missing assertion

## Spec Dependency Chain

- Testing depends on architecture, conventions, and cross-platform.
- Change verify scenarios for source line endings are implemented as Vitest tests with explicit assertions.
- `cli:graph-search` verify uses POSIX paths such as `--config /tmp/other/specd.yaml`. That is a change-spec example, and it sits uneasily with this testing global’s ban on hardcoded POSIX temp paths (T6).
- Testing’s CRLF/CR identity rule conflicts with the change-spec lone-CR non-break (T5).

## Summary counts

- Requirements reviewed: 9
- Fully conformant: 3
- Partial: 6
- Discrepancies: 6
- Missing tests: 6

---

# Spec: default:\_global/docs

## Requirements Summary (relevant subset + full consistency check)

Docs live under `docs/`. CLI commands have `docs/cli/` pages. Output-contract changes update docs in the same change. `docs/cli/cli-reference.md` stays aligned. Guide pages carry frontmatter. Code Graph search is documented. Configuration docs must match implementation. SDK collection docs (`docs/code-graph/`) need frontmatter. JSDoc on symbols.

Audit focus: CLI graph search docs; graph storage path `{configPath}/graph`; isolated-index `storageRoot`; line-ending and `--file` contract.

Full consistency check: `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents.

## Implementation Status relative to this change

| Surface                                  | Status                                           | Evidence                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/cli/graph.md` search options       | Updated                                          | Documents `--files` vs `--file`, documents category, `--docs`, `--detailed`, compact schema, `otherMatches`, `omitted` vs `omittedCounts`, LF/CRLF/lone CR. Frontmatter present. Intro now names symbols, files, specifications, and documents. |
| `docs/cli/cli-reference.md` graph search | Updated                                          | Same contract: `--file` filters symbols, source files, and documents; compact vs detailed omission keys; line endings; documented `packages/sdk/**` example.                                                                                    |
| `docs/guide/code-graph.md`               | Updated                                          | `--file` filter, compact selectors, `--docs`/`--detailed`, source-file `line`/`col`/`text`, LF/CRLF/lone CR. Frontmatter present. Storage sentence: “stores the graph in `.specd/config/graph/`”.                                               |
| `docs/guide/configuration.md`            | Aligned to merged config                         | Documents `{configPath}/graph` and `{configPath}/tmp`.                                                                                                                                                                                          |
| `docs/code-graph/services.md`            | Frontmatter present; storageRoot example updated | Isolated-index example `storageRoot: '/absolute/path/to/.specd/config'`. Matches CLI `storageRoot: context.config.configPath`.                                                                                                                  |
| `docs/sdk/index.md`                      | storageRoot example updated                      | `storageRoot: '.specd/config'`.                                                                                                                                                                                                                 |
| JSDoc on touched search symbols          | Present on inspected functions                   | Search helpers, provider.search, runGraphSearch, withProvider, formatFromArgv. `CliErrorOptions` has an empty description block. See docs/eslint note.                                                                                          |

CLI graph search docs (excerpt):

```117:117:docs/cli/graph.md
| `--file <path>`               | Filter symbols, source files, and documents by path (supports `*` wildcards). A wildcard matches the canonical graph path or `projectRelativePath`. |
```

Merged `core:config` (change preview) now says:

- `{configPath}/graph` — graph persistence root
- `{configPath}/tmp` — temporary scratch directory

Archived `specs/core/config/spec.md` and `verify.md` still say `{specdPath}/graph`. This audit uses the merged preview, as instructed.

Implementation:

- `createCodeGraphProvider(SpecdConfig)` sets store `storagePath` to `config.configPath`
- SQLite opens `join(storagePath, 'graph')` → `{configPath}/graph`
- Isolated index lock: `join(resolve(storagePath), 'graph', 'index.lock')`
- CLI `graph index` passes `storageRoot: context.config.configPath` (`.specd/config` by default)

## Discrepancies

### D5. Guide storage sentence uses the default expansion, not `{configPath}/graph` (low)

- `docs/guide/code-graph.md:61` — “stores the graph in `.specd/config/graph/`”.
- That equals `{configPath}/graph` only for default `specdPath`. `docs/guide/configuration.md` correctly uses `{configPath}/graph`.
- **If guide docs may use defaults:** acceptable for the common layout.
- **If configuration parameters must match implementation for custom `specdPath`:** the guide should name `{configPath}/graph`.

### D6. Guide compact `omitted` wording omits the empty-key MAY (low)

- `docs/cli/graph.md` and `docs/cli/cli-reference.md` document that compact JSON/TOON MAY omit `omitted` when every count is zero and there is no `expandCommand`.
- `docs/guide/code-graph.md:242-247` says compact JSON/TOON “Includes an `omitted` object reporting non-zero omitted counts” and does not mention the MAY-omit-empty-key rule.
- Change spec `cli:graph-search` requires those three documents to describe compact JSON/TOON omission as `omitted`. The guide does that, and is silent on the empty-key MAY.
- **If silence is acceptable:** the MAY is optional behaviour already documented in the CLI pages.
- **If the three named docs must stay aligned:** the guide should mention the empty-key MAY.

### D7. Guide search section does not repeat the `packages/sdk/**` example (low)

- Design/docs check asked to keep the documented `packages/sdk/**` example on the guide.
- `docs/cli/cli-reference.md:1517` still has `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`.
- Grep of `docs/guide/code-graph.md` found no `packages/sdk/**`.
- **If the CLI reference is the example owner:** the contract is still documented.
- **If the guide must keep the example:** add it back to the search section.

### D8. Archived `core:config` verify still names `{specdPath}/graph` (info / workflow)

- Merged change preview verify scenarios now say `{configPath}/graph`.
- Archived `specs/core/config/spec.md` and `verify.md` still say `{specdPath}/graph`.
- Expected until archive; not an implementation bug. Reviewers using `specs show` without preview will see the old path.
- Docs global requires configuration guide parameters to match core implementation. `configuration.md` matches merged `core:config` and the live store path.

### D9. Structured CLI error contract is not documented on the touched CLI pages (low / baseline)

- This change fixed the global CLI error path so `--format json|toon` emits structured stdout.
- Grep of `docs/cli/graph.md` and `docs/cli/cli-reference.md` found no `INVALID_FORMAT` / structured-error contract text.
- **If docs must describe every user-visible CLI contract changed in the same change:** add a short structured-error note.
- **If structured errors are owned by `cli:entrypoint` docs elsewhere:** the search pages can stay focused on search output. `_global/docs` still says output-contract changes update the corresponding CLI docs in the same change.

## Test Coverage

Docs alignment is review-based. CLI help schema in `search.ts` includes compact fields. `graph-search.spec.ts` asserts help enumerates `declarationText` and the exact schema header.

## Missing Tests

- No automated docs test asserts `storageRoot` examples against `configPath` vs `{configPath}/graph`.
- No docs test asserts guide storage path wording or the empty-`omitted` MAY.

## Spec Dependency Chain

- Docs depends on conventions.
- `cli:graph-search` requires `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` to document compact schema, `otherMatches`, `--detailed`, `--docs`, selectors, `omitted`/`omittedCounts`, and `--file` for symbols, source files, and documents. Those three files currently do so, with the guide gaps in D6/D7.
- `core:config` merged derived directories match configuration.md and the live store path `{configPath}/graph`.
- services.md / sdk index `storageRoot` examples now name `.specd/config`, matching `configPath` rather than `{configPath}/graph`. Previous high-severity storageRoot mismatch is no longer present.
- Docs global requires configuration guide parameters to match core implementation. configuration.md matches merged `core:config`. Archived spec does not, until the change is archived.

## Summary counts

- Requirements reviewed: 16 (docs global is large; scored those relevant to this change plus obvious touched-file issues)
- Conformant / updated: 12
- Discrepancies: 5 (4 low, 1 info)
- Missing tests: 2

---

# Spec: default:\_global/error-handling-conventions

## Requirements Summary (relevant subset + full consistency check)

User-facing errors follow the Specd Error Contract (`specd: true`, `code`, message). Core owns `SpecdError`. Packages extend it. Codes are `UPPER_SNAKE_CASE`. Messages are actionable. CLI structured formats emit machine-readable errors. `INVALID_FORMAT` is the format-validation code.

Full consistency check: `cli:entrypoint` (no-op preview) requires typed validation errors and JSON/TOON structured stdout. `cli:graph-cli-context` requires format-aware reporting when SDK host-context construction fails. This change implements that global CLI path.

## Implementation Status relative to this change

| Path                     | Status                                          | Evidence                                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid `--format`       | Implemented                                     | `parseFormat` throws `InvalidFormatError` with code `INVALID_FORMAT`. `graph search` calls `parseFormat(opts.format)` first. Process-level `index.ts` catches `parseAsync` failures and `handleError`s them using `formatFromArgv`.                       |
| Process format discovery | Implemented with a structured-format preference | `formatFromArgv` prefers the last `json` or `toon` value so `--format json --format invalid` still emits structured stdout. See E3.                                                                                                                       |
| CLI validation           | Implemented                                     | `--spec-content` with text, bad `--limit`, `--config`+`--path`, invalid `--kind` go through `cliError` / typed errors. Invalid `--kind` throws `CliValidationError` (`CLI_VALIDATION_ERROR`); `search.ts` preserves typed Specd errors via `handleError`. |
| Provider failures        | Implemented                                     | `withProvider` catches and `handleError(err, format)`. Search tests expect exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`.                                                                                                                 |
| Host-context failure     | Implemented                                     | `withProvider` builds host context inside `try` and reports with the active format.                                                                                                                                                                       |
| Structured output        | Implemented                                     | `cliError` writes `{ result, code, message, exitCode }` for json/toon. `handleError` recognizes `specd: true`.                                                                                                                                            |
| Package error base       | Implemented                                     | `InvalidFormatError` and `CliValidationError` extend `SpecdCliError` extends `SpecdError` (via `@specd/sdk`).                                                                                                                                             |

```22:26:packages/cli/src/formatter.ts
export function parseFormat(raw: string): OutputFormat {
  if (!VALID_FORMATS.includes(raw)) {
    throw new InvalidFormatError(`invalid format '${raw}' — must be one of: text, json, toon`)
  }
  return raw as OutputFormat
}
```

```14:36:packages/cli/src/index.ts
function formatFromArgv(argv: readonly string[]): string | undefined {
  let format: string | undefined
  let structuredFormat: string | undefined
  ...
  return structuredFormat ?? format
}

const program = createProgram()
program.parseAsync(process.argv).catch((err: unknown) => {
  handleError(err, formatFromArgv(process.argv))
})
```

```35:42:packages/cli/src/commands/graph/with-provider.ts
  try {
    const ctx = options?.host ?? (await createGraphHostContext(config, options?.kernel))
    await withOpenGraphProvider(ctx, fn, {
      ...(options?.beforeOpen !== undefined ? { beforeOpen: options.beforeOpen } : {}),
    })
  } catch (err) {
    handleError(err, format)
  }
```

`cli:graph-cli-context` merged preview requires format-aware reporting when SDK host-context construction fails. Test: `reports host-context construction failure as structured JSON`.

## Discrepancies

### E1. `cliError` default code is `CLI_ERROR` (low / likely acceptable)

- Search validation uses `cliError(...)` without a dedicated code (`--limit`, `--spec-content`, mutual exclusion).
- Global: codes unique and `UPPER_SNAKE_CASE`. `CLI_ERROR` satisfies the shape.
- **If every validation needs a specific code:** these paths are underspecified.
- **If `CLI_ERROR` is the CLI catch-all:** conformant. `INVALID_FORMAT` and `CLI_VALIDATION_ERROR` remain specific.

### E2. Search use case empty-query returns empty results rather than a typed error (info)

- Not a user-facing CLI path by itself; CLI requires `<query>`. No convention break observed.

### E3. `formatFromArgv` prefers json/toon over a later invalid format (low / interpretation)

- Design originally said last `--format` wins.
- Implementation prefers the last `json` or `toon` so `--format json --format invalid` still emits structured stdout. Process test asserts that.
- `cli:entrypoint` verify: invalid format with `--format json` emits structured stdout and `INVALID_FORMAT`.
- **If last-wins is the contract:** a later `invalid` would suppress structured stdout, and the process test would be documenting a special case.
- **If structured reporting should survive a later invalid flag:** current preference matches the verify scenario and the user-facing structured-error requirement.

### E4. `cli:entrypoint` says errors always go to stderr, while structured errors also go to stdout (info / pre-existing spec tension)

- Entrypoint: “Errors always go to stderr as plain `error:` or `fatal:` text” and also “JSON format produces structured error on stdout”.
- Implementation writes both stderr text and, for json/toon, structured stdout.
- **If stderr-only is literal:** structured stdout violates the first sentence.
- **If the structured-error requirement is additive:** current dual-write is the intended CLI contract. This change did not introduce the dual-write; it made format discovery work for process-level throws.

No touched production path throws a bare `Error` for expected search validation.

## Test Coverage

- `formatter.spec.ts` / `handle-error.spec.ts` cover `INVALID_FORMAT` and structured json/toon.
- Process-level test: `graph search kernel --format json --format invalid` emits structured JSON with `INVALID_FORMAT`.
- `graph-search.spec.ts` covers invalid `--limit`/`--kind`/`--category`/`--spec-content` and provider busy/stale exit 3.
- `graph-cli-context.spec.ts` covers structured JSON for host-context failure before open.

## Missing Tests

- `graph search --kind unknownKind --format json` asserting preserved `CLI_VALIDATION_ERROR` on stdout.
- TOON structured error for host-context failure (`withProvider` test covers JSON only).
- Process-level `--format toon --format invalid`.

## Spec Dependency Chain

- Error-handling depends on conventions.
- `cli:entrypoint` depends on this global. Preview is no-op; search still uses shared formatter/`handleError`.
- `cli:graph-cli-context` format-aware host-context failure matches this global’s structured CLI errors.
- Change specs do not introduce a new error class in the touched search files.

## Summary counts

- Requirements reviewed: 7
- Conformant: 5
- Discrepancies: 2 low + 2 info
- Missing tests: 3

---

# Spec: default:\_global/eslint

## Requirements Summary (relevant subset + full consistency check)

ESLint enforces no `any`, named exports, explicit public return types, kebab-case filenames, JSDoc on functions/classes/types, and layer import boundaries.

Full consistency check: ESLint depends on conventions. Change specs do not relax lint rules.

## Implementation Status relative to this change

Inspected touched production files:

- No `any` / default export
- Filenames kebab-case
- Public functions inspected have return types and JSDoc (`@param` / `@returns` where applicable)
- `application/use-cases/search-code-graph.ts` does not import infrastructure or composition
- `infrastructure/sqlite/sqlite-graph-database.ts` does not import composition
- `composition/code-graph-provider.ts` imports application + infrastructure, which composition may do

ESLint config enables type-aware lint for `packages/*/src/**/*.ts` and jsdoc plugin. This audit did not re-run `pnpm lint`; findings are from source inspection.

`row.kind as never` is not an ESLint `no-explicit-any` hit.

## Discrepancies

### L1. Empty JSDoc on `CliErrorOptions` (low)

- `packages/cli/src/handle-error.ts:12-14` has `/**\n *\n */` above `interface CliErrorOptions`.
- ESLint JSDoc rule requires a description of what the symbol represents.
- **If lint is the gate:** this should fail or be filled in. The file is on the error-handling path touched by this change, even though design said mapping stays unchanged.
- **If the empty block is accepted because members have comments:** the interface-level description is still missing.

JSDoc completeness of every private helper in the 5k-line SQLite file was not exhaustively line-checked. Spot checks of the new file-pattern helpers show JSDoc.

## Test Coverage

ESLint exempts `test/**/*.spec.ts` from JSDoc. N/A.

## Missing Tests

- N/A (lint gate, not unit tests)

## Spec Dependency Chain

- ESLint depends on conventions.
- Layer-boundary lint matches architecture and the actual search-file imports.
- Change specs do not relax lint rules.

## Summary counts

- Requirements reviewed: 6
- Conformant on inspected touched files: 5
- Discrepancies: 1 (low)
- Missing tests: 0

---

# Spec: default:\_global/logging

## Requirements Summary (relevant subset + full consistency check)

Logging interface compatible with console methods; `log` aliases `info`; fatal/trace mapping; level semantics; production code should use the logging abstraction rather than global `console`.

Full consistency check: change specs do not introduce logging requirements that conflict with this global.

## Implementation Status relative to this change

- Touched production files (`search-code-graph.ts`, `sqlite-graph-database.ts`, `code-graph-provider.ts`, `search.ts`, `with-provider.ts`, `index.ts`, `run-graph-search.ts`, `handle-error.ts`) contain no `console.log/warn/error/debug/info`.
- `handleError` uses `Logger.error` for unexpected failures.
- Search is a query path; it does not add a new logger.
- Docs examples in `docs/code-graph/services.md` and `docs/sdk/index.md` show `console.log(progress)` in a host snippet. That is documentation of host presentation, not production package logging.

## Discrepancies

None in touched production code.

## Test Coverage

N/A for this change’s search path.

## Missing Tests

- None for this change.

## Spec Dependency Chain

- Logging has no spec dependencies.
- Change specs do not introduce logging requirements that conflict with this global.
- CLI search writes results through `output()` / formatter, not `console`.

## Summary counts

- Requirements reviewed: 5
- Conformant / N/A: 5
- Discrepancies: 0
- Missing tests: 0

---

# Spec: default:\_global/continuous-integration

## Requirements Summary (relevant subset + full consistency check)

Tracked `.github/workflows/ci.yml`; same job on macOS, Ubuntu, and Windows; PR + `main`; pnpm 10.6.5, Node 22, frozen lockfile; `pnpm build`, `pnpm typecheck`, `pnpm test`; listed packages including core, cli, code-graph, sdk; no mcp/public-web.

Full consistency check: CI depends on testing + cross-platform. Change specs do not alter CI.

## Implementation Status relative to this change

This change does not modify CI files. Current workflow matches the spec:

```9:28:.github/workflows/ci.yml
jobs:
  check:
    strategy:
      fail-fast: false
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10.6.5
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm typecheck
      - run: pnpm test
```

Root `package.json` `test` filters the packages named by the spec, including `@specd/cli`, `@specd/code-graph`, and `@specd/sdk`. `.gitignore` re-includes `.github/workflows/`.

The three-OS matrix is the enforcement gate for `_global/cross-platform`. Backslash wildcard tests now exist, so a Windows `\` selector bug is more likely to be caught if those tests run on Windows. Drive-letter absolute `--file` and case-different exact selectors are still untested, so those Windows-only bugs can still pass CI (see cross-platform D2/D3 / testing T3). That is a test-design gap, not a workflow-file violation.

## Discrepancies

None in the workflow file for this change.

Residual risk: CI cannot enforce untested Windows drive-letter or case-different exact selectors.

## Test Coverage

CI runs the Vitest suites that contain the new CRLF, filePattern, backslash, and structured-error tests.

## Missing Tests

- Same Windows drive-letter / case-different selector tests listed under testing/cross-platform. CI itself is not missing a job.

## Spec Dependency Chain

- CI depends on testing + cross-platform. Change specs do not alter CI.
- No change-spec requirement contradicts the workflow.

## Summary counts

- Requirements reviewed: 6
- Conformant: 6
- Discrepancies: 0 workflow; 1 residual enforcement risk carried from testing
- Missing tests: 0 CI-specific

---

# Batch totals

| Spec                       | Reviewed | Conformant / N/A | Discrepancies | Missing tests |
| -------------------------- | -------: | ---------------: | ------------: | ------------: |
| architecture               |       14 |               14 |             0 |             0 |
| conventions                |       10 |                8 |             3 |             0 |
| cross-platform             |       10 |                6 |             4 |             5 |
| testing                    |        9 |                3 |             6 |             6 |
| docs                       |       16 |               12 |             5 |             2 |
| error-handling-conventions |        7 |                5 |             4 |             3 |
| eslint                     |        6 |                5 |             1 |             0 |
| logging                    |        5 |                5 |             0 |             0 |
| continuous-integration     |        6 |                6 |             0 |             0 |
| **Total**                  |   **83** |           **64** |        **23** |        **16** |

Discrepancy counts include interpretation/info items so both readings stay visible. Highest-signal items are listed below.

## Highest-signal findings

1. **Lone CR line model (cross-platform D1, testing T5, medium, deferred).** Global parse rule and testing identity rule say CRLF, lone CR, and LF are equivalent. `cli:graph-search` scopes file search so a lone CR is not a line break. Code, tests, and the three search docs follow the change spec. User deferred fixing the global; still reported with both interpretations.
2. **Exact `--file` lookup is case-sensitive (cross-platform D2, medium).** Wildcard matching is case-insensitive. Exact selector rewrite uses SQL `project_relative_path = ?`. Global case-sensitivity rule says case-different paths must not be treated as distinct files on Windows/macOS.
3. **Windows drive-letter `--file` untested (cross-platform D3, testing T3, medium).** Backslash wildcards are now tested. Drive-letter absolute selectors and `path.win32` coverage are still absent.
4. **CLI tests use partial provider mocks (testing T2, medium).**
5. **Guide docs gaps (docs D6/D7, low).** Guide compact `omitted` prose omits the empty-key MAY; guide search section does not repeat the `packages/sdk/**` example.
6. **Given/When/Then naming incomplete (testing T1, low).** New CRLF and some `--file` tests comply; most older related tests do not.

## Change-spec vs global consistency (batch)

- Merged `core:config` `{configPath}/graph` matches implementation and `docs/guide/configuration.md`. Archived spec/verify still say `{specdPath}/graph` until archive.
- Merged `cli:graph-search` docs requirements are largely met in the three required CLI/guide files. Lone-CR non-break is now documented there, which records the scoped exception and still conflicts with a literal `_global/cross-platform` reading.
- `sdk:run-graph-search` and `cli:entrypoint` previews are no-ops. SDK search still projects `projectRelativePath` and normalizes separators for otherMatches keys. Entrypoint structured-error requirements are implemented on the global CLI path.
- `document-model` / `graph-store` / `composition` filePattern rules match implementation for `/` paths and project-relative wildcards. Implementation also normalizes `\`, which supports cross-platform logical identifiers.
- `cli:graph-cli-context` host-context format-aware reporting matches error-handling and is tested for JSON.

## Resolved since the previous globals partial (20261223-235704)

- Isolated-index `storageRoot` examples now point at `.specd/config` / `configPath`, matching CLI and lock-path derivation.
- `docs/cli/graph.md` search intro now names documents.
- Backslash wildcard `--file` now has use-case matching coverage and a CLI forwarding test.
- Process-level structured `INVALID_FORMAT` coverage now exists.

## Method notes

- Read-only. No source or spec files modified.
- Graph search/impact used for symbol and file navigation.
- Change-spec content taken from `changes spec-preview`, not archived `specs show`, where they differ.
- Lint was not re-run; ESLint findings are from source inspection.
