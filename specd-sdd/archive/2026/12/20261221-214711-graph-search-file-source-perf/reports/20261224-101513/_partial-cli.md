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
