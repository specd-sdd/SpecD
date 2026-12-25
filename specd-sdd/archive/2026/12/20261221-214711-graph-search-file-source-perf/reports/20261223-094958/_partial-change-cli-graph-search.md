# Partial: cli:graph-search

Change: `graph-search-file-source-perf`  
Mode: `--change`  
Spec source: merged preview of `cli:graph-search`  
Graph: current (`stale: false`, indexed `2026-12-23T07:46:43.334Z`)  
Auditor stance: neither spec nor code is automatically right.

## Requirements Summary

The merged spec defines 11 requirements covering the `specd graph search` CLI: signature and category flags, unified Code Graph delegation, LF/CRLF source ranges, output formats, errors, filters, reference-aware symbols, semantic-first lanes, declaration text, compact/`--detailed` output, and `otherMatches`.

This change’s intended surface is file-source search performance, LF/CRLF range identity, help-schema alignment, and keeping a lone CR inside the current line. Live CLI, graph navigation, and tests show that most of that surface is present. The largest runtime gap is `--file` filtering on symbol results. Several output and verify sentences still describe the pre-compact contract (`omittedCounts`, `Excluded from results:`, `No results found.`, score-bearing JSON). Lone CR remaining inside the line is implemented as specified here and contradicts `default:_global/cross-platform`; that contradiction is a known deferred decision.

## Implementation Status

| Requirement                                    | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                              | partial     | Flags exist in `packages/cli/src/commands/graph/search.ts` (`--symbols/--files/--specs/--documents`, category flags, `--file`, `--detailed`, `--docs`). CLI sends one `runGraphSearch` request. Exact `--file` selectors work for `--files` with project-relative, canonical, and absolute forms and return all 124 `create` occurrences in `packages/core/src/composition/kernel.ts`. The same three selector forms fail for `--symbols`: live `graph search "create" --symbols --file <kernel.ts forms>` returned plugin-agent `src/index.ts` `create` functions. `--file` help text still says “filter symbols by file path”. |
| Search behaviour                               | partial     | CLI uses `resolveGraphCliContext`, `withProvider`, `@specd/sdk`, and one `runGraphSearch` call (`search.ts` 261–303). Code Graph `SearchCodeGraph.searchFiles` pages at 512 and consumes every cursor before limiting (`search-code-graph.ts` 365–435). Source matching uses persisted `candidate.file.content`. Symbol `--file` is not applied on every candidate lane (see filters). Verify still says documents delegate to `CodeGraphProvider.searchDocuments`; implementation uses unified `provider.search`.                                                                                                               |
| Source line endings                            | implemented | `createLineIndex` treats only `\n` as a line break (`search-code-graph.ts` 561–567). CRLF `\r` is stripped from snippet lines and does not increment the column when it belongs to CRLF (`591–593`, `631–635`). Lone CR stays on the line. Tests in `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` cover LF/CRLF identity (964–1096), lone CR range `startColumn: 2` (1099–1125), and snippet LF joins (1128–1198).                                                                                                                                                                                  |
| Output format                                  | partial     | Default compact JSON/TOON/text and `--detailed` payloads both exist. Detailed JSON includes `omittedCounts`, precise file ranges, `totalMatches`/`omittedMatches`, and no `configRelativePath`. Compact JSON uses `omitted`. Default compact text notice is `ℹ Excluded: …`. Detailed text notice is `ℹ Excluded from results: …`. Compact empty-result text is `No results found for "<query>".` Compact omitted file matches render `... (+N more)` rather than `N more matches in this file`. Spec Output format still requires `omittedCounts` for all JSON/TOON and the longer exclusion sentence.                          |
| Error cases                                    | implemented | Provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE` exit 3 via `handleError`. Tests: `graph-search.spec.ts` 1054–1094. No host pre-open lock probe in `search.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Command signature (filters)                    | partial     | `--kind`, `--workspace`, `--exclude-*`, `--include-tests`, `--include-ignored`, `--all`, `--category` are wired and covered by CLI unit tests that assert the unified request. Live `--file "*/composition/*" --symbols` leaked five plugin-agent `create` functions whose paths are `packages/plugin-agent-*/src/index.ts`. `--files --file "*/composition/*"` stayed inside composition paths. `--kind property` plus the same file glob returned only composition properties, so the leak is lane-specific.                                                                                                                   |
| Reference-aware symbol results                 | implemented | `--detailed` JSON exposes `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`, `matchTier`, `matchReasons`, `selectionRange`, and `score`. Detailed text prints `matched export:` and declaration locations. CLI tests cover matched-export rendering.                                                                                                                                                                                                                                                                                                                                                    |
| Semantic-first candidate lanes                 | partial     | Exact/related grouping, `matchTier`/`matchReasons`, and `--kind` filtering exist. Spec requires path filters to remain authoritative. `SearchCodeGraph.executeSymbols` applies `filePattern` in `store.searchSymbols`, but `findPublicBindingsByExportedNames` and `findLogicalSymbolsByIds` are unfiltered (`search-code-graph.ts` 243–247, 293–314). `exactQualifiedTargets` filters only when `filePattern` contains `:`. Live leak of exact-name `create` functions matches that gap.                                                                                                                                        |
| Declaration text in search output              | implemented | Compact exact rows include truncated single-line `declarationText`; related rows omit it; `--docs` adds comments; `--detailed` returns full declaration text. Help, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` document compact schema, `otherMatches`, `--detailed`, `--docs`, and selectors. Guide still describes JSON omission as `omittedCounts` in the category-pruning section.                                                                                                                                                                                                     |
| Compact default output and `--detailed` flag   | implemented | Default JSON/TOON share `projectCompactSearch`. Compact rows use `workspace`/`selector`/`line`; empty categories omitted; `meta.limit`/`hasMore` present; `--detailed` restores the SDK payload. Live `helper` JSON confirmed compact `omitted` vs detailed `omittedCounts`.                                                                                                                                                                                                                                                                                                                                                     |
| Cross-category otherMatches in filtered search | implemented | `--symbols` live output includes `otherMatches` for files/specs/documents. Compact and detailed text both render the other-matches block. CLI test asserts compact `otherMatches`. `otherMatches` symbol paths also leak when `--file` is set, because they reuse the same symbol lanes.                                                                                                                                                                                                                                                                                                                                         |

Constraints:

| Constraint                                                  | Status      | Evidence                                                                                                                                                 |
| ----------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI has no search-plan/ranking/limit logic                  | implemented | `search.ts` delegates once to `runGraphSearch`.                                                                                                          |
| `--file` is a path filter; `--files` is the source category | implemented | CLI test “keeps --files distinct from --file”.                                                                                                           |
| Busy/stale owned by provider after open                     | implemented | Tests reject busy/stale after `search()`.                                                                                                                |
| Success returns after provider close; no `process.exit(0)`  | implemented | `with-provider.ts` has no `process.exit(0)`. Test `returns after a successful search without calling process.exit(0)`. Matches `cli:graph-cli-context`.  |
| Help schema header exactly `JSON/TOON output schema:`       | implemented | Live `graph search --help` and `search.ts` line 126. Test asserts the exact header and rejects the old compact-default suffix. Matches `cli:entrypoint`. |

## Discrepancies

### D1. `--file` does not constrain symbol results (implementation bug)

- Spec: `--file` applies to symbol and source-file categories; wildcard scenario `graph search "create" --file "*/composition/*"` returns only matching symbols; exact selectors accept canonical, project-relative, and absolute forms; semantic-first lanes keep path filters authoritative.
- Live:
  - `graph search "create" --file "*/composition/*" --symbols` returned `packages/plugin-agent-{codex,claude,copilot,opencode,standard}/src/index.ts` `create` functions.
  - Exact selectors `packages/core/src/composition/kernel.ts`, `core:src/composition/kernel.ts`, and the absolute kernel path also returned those plugin-agent functions for `--symbols`.
  - The same exact selectors for `--files` correctly returned only `packages/core/src/composition/kernel.ts` with all 124 occurrences.
- Code: `executeSymbols` filters `searchSymbols` hits, then unions unfiltered public-binding and logical-id lookups. Kind filtering happens later; path filtering does not.
- Tests: CLI tests only assert that `filePattern` is forwarded. No test asserts that returned symbol paths match `--file`.
- Neither-side note: design lists “No symbol-search, identity-lane, or memory-bounding work” as a non-goal. The merged `cli:graph-search` contract still requires the filter. The live CLI violates the current spec.

### D2. Compact vs detailed omission contracts disagree inside the spec, and compact text disagrees with Output format

- Spec Output format: text notice `ℹ Excluded from results: <count> test files, <count> ignored files. Use --include-tests, --include-ignored, or --all to view them.`; JSON/TOON include `omittedCounts`.
- Spec Compact default: compact output includes `omitted` and omits zero-valued counts.
- Live default text: `ℹ Excluded: 235 test files (--include-tests / --include-ignored / --all)`.
- Live default JSON: `"omitted":{"tests":235,...}` with no `omittedCounts`.
- Live `--detailed` JSON: `"omittedCounts":{"tests":235,"ignored":0}`.
- Live `--detailed` text: `ℹ Excluded from results: 235 test files. Use --include-tests, --include-ignored, or --all to view them.`
- Code: compact notice in `compact-views.ts` 445–455; detailed notice in `format-omission-notice.ts` 24.
- Tests lock the compact/detailed split (`graph-search.spec.ts` 708–762) and do not require the spec’s `Excluded from results:` sentence on default text.
- Docs: `docs/cli/cli-reference.md` matches the compact/detailed split. `docs/guide/code-graph.md` 240–247 still shows the long notice and `omittedCounts` for JSON.
- Classification: spec drift between Output format, Compact default, verify scenarios, and current CLI. Compact default is the newer contract; Output format and two verify scenarios were not fully updated.

### D3. Compact text wording differs from Output format / verify

- Spec: empty results `No results found.`; omitted file matches `N more matches in this file`; headers like `Symbols (N shown, limit 5):`.
- Live compact: empty mock path in tests expects `No results found`; live unique queries can still hit indexed spec text. Compact omitted matches: `... (+189 more)`. Compact file header: `Files (3, limit 3 — more available):`.
- Detailed text still uses `N more matches in this file` and `Symbols (N shown, limit N):`.
- `docs/cli/cli-reference.md` 1472–1473 still documents `<n> more matches in this file` and structured `omittedMatches` without distinguishing compact vs detailed.
- Classification: compact presenter drifted from older Output format sentences; detailed mode still matches those sentences.

### D4. Lone CR stays inside the line (known deferred decision; report anyway)

- `default:_global/cross-platform` Requirement: Line endings and encoding: “Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.”
- Merged `cli:graph-search` Source line endings: “A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line”.
- Implementation and tests keep lone CR on line 1. Design non-goal: “No graph-wide lone-CR line breaks.”
- This change intentionally keeps lone CR inside the line. The contradiction with the global spec remains and is a known deferred decision, not an accidental omission.
- Additional internal tension: the same requirement says columns remain UTF-16 code units, while the lone-CR scenario expects `ab\rneedle` / `needle` to have `startColumn: 2`. UTF-16 indexing would be 3 if `\r` occupies a column. Implementation subtracts 1 when the previous code unit is `\r`, matching the scenario and departing from a strict UTF-16 column count.

### D5. Verify scenarios still describe the pre-compact / pre-unified CLI

- “JSON output includes workspace and scores…” expects `{symbols, specs, documents}`, `score`, `startLine`/`endLine`. Default JSON is compact (`exactSymbols`/`relatedSymbols`, no scores). `--detailed` JSON includes files and scores.
- “Search JSON output includes omittedCounts” is true only for `--detailed`.
- “Omission notice displayed…” expects `Excluded from results: 8 test files`. Default text uses `Excluded:`.
- “Search delegates document queries to the provider” expects `CodeGraphProvider.searchDocuments`. CLI calls unified `search`. Search behaviour requires that unified path.
- “No results” uses query `xyznonexistent`, which currently hits `cli:graph-search` itself because the scenario text is indexed.
- Classification: verify/spec drift. Implementation follows compact + unified search.

### D6. `--file` option help under-describes the filter

- Spec: `--file` applies to symbol and source-file categories.
- CLI help: `filter symbols by file path (supports * wildcards)`.
- Runtime file-category filtering works; symbol filtering does not fully work (D1).

### D7. Guide docs still present the older JSON omission field

- `docs/guide/code-graph.md` 242–247 says JSON/TOON includes `omittedCounts`.
- Compact default JSON uses `omitted`. `docs/cli/graph.md` and `docs/cli/cli-reference.md` describe the compact/`--detailed` split correctly.
- Spec Declaration text requires those four doc surfaces to document the compact schema.

## Test Coverage

| Area                                                              | Coverage       | Notes                                                                                                                                                          |
| ----------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI flags, one unified request, `--files` vs `--file`             | covered        | `packages/cli/test/commands/graph-search.spec.ts` 183–235. Mocked provider.                                                                                    |
| Compact vs `--detailed` rendering                                 | covered        | Same file, including declarationText, `--docs`, `otherMatches`, compact `omitted` vs detailed `omittedCounts`.                                                 |
| Help schema header                                                | covered        | Asserts exact `JSON/TOON output schema:` and absence of the old suffix.                                                                                        |
| Exit 3 / no `process.exit(0)`                                     | covered        | 1054–1100.                                                                                                                                                     |
| Category flags                                                    | covered        | Request wiring only.                                                                                                                                           |
| LF/CRLF range identity, snippets, lone CR                         | covered        | `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` 964–1198. User observation confirmed.                                               |
| Per-file cap, exact-file exhaustive matches, later candidate page | covered        | search-code-graph tests 530–643.                                                                                                                               |
| 512 page clamp                                                    | covered        | search-code-graph and sqlite-graph-store tests mention 512.                                                                                                    |
| `--file` actually restricts returned symbols                      | missing        | CLI tests never inspect result paths. Live CLI fails.                                                                                                          |
| Exact file selector path forms for symbols                        | missing        | Live CLI fails; files path forms work but have no CLI-level test.                                                                                              |
| Default compact text omission sentence vs spec                    | partial        | Test checks `3 test files` and `No results found`, not `Excluded from results:`.                                                                               |
| CLI-level LF/CRLF                                                 | missing at CLI | Behaviour is owned by Code Graph and tested there. Acceptable if CLI remains a presenter, but the CLI spec scenarios are not exercised through `graph search`. |
| Compact `... (+N more)` vs spec `N more matches in this file`     | partial        | CLI test expects `+55 more` for compact `--files`.                                                                                                             |

CLI tests mock `withProvider` / `provider.search`, so they cannot catch D1.

## Missing Tests

1. Integration or provider-level test: `graph search "create" --file "*/composition/*" --symbols` returns only symbols whose declaration/hit paths match the glob.
2. Exact `--file` selector test for symbols using project-relative, canonical, and absolute forms of one file.
3. `--file` applied to `otherMatches` symbol entries.
4. Default compact text assertion for the omission notice, once the intended sentence is decided (`Excluded:` vs `Excluded from results:`).
5. CLI or SDK test that compact JSON uses `omitted` and `--detailed` JSON uses `omittedCounts`, if Output format is updated to match compact default.
6. Lone-CR vs `_global/cross-platform` is intentionally deferred; a comment or follow-up test is still useful so the contradiction stays visible.
7. No-results scenario needs a query that is not present in indexed specs.

## Spec Dependency Chain

`cli:graph-search` depends on:

- `cli:entrypoint` — help schema header is now exact `JSON/TOON output schema:`; live help and tests agree.
- `cli:graph-cli-context` — search uses shared context/`withProvider`; success does not call `process.exit(0)`.
- `sdk:run-graph-search` — CLI delegates path projection and unified search here; SDK still returns `omittedCounts`, and CLI compact mode remaps that to `omitted`.
- `code-graph:composition` / `code-graph:graph-store` / `code-graph:document-model` / `code-graph:resolve-symbol-reference` — ranking, paging, source matches, and symbol identity live below the CLI. The `--file` leak is in `SearchCodeGraph.executeSymbols`, which this CLI spec still observes.
- `core:config` — `--config` / `--path` wiring is present.
- Project-wide `default:_global/cross-platform` — LF/CRLF equivalence is implemented for source-file search; lone CR is not treated as a line break. Known deferred contradiction.

Change also touches `sdk:run-graph-search` and `code-graph:graph-store`; those specs were not fully audited in this partial.

## Summary counts

- Requirements total: 11
- Implemented: 6  
  Source line endings; Error cases; Reference-aware symbol results; Declaration text in search output; Compact default output and `--detailed` flag; Cross-category otherMatches
- Partial: 5  
  Command signature; Search behaviour; Output format; Command signature (filters); Semantic-first candidate lanes
- Missing: 0
- Discrepancies: 7
- Missing tests: 7

Known live observations:

- Confirmed: `--file "*/composition/*" --symbols` returned plugin-agent `index.ts` `create` functions.
- Confirmed: compact text omission notice is `Excluded:` rather than `Excluded from results:`.
- Confirmed: default JSON uses `omitted`; `--detailed` uses `omittedCounts`.
- Confirmed: help schema header is exact `JSON/TOON output schema:`.
- Confirmed: LF/CRLF tests exist in `search-code-graph.spec.ts`.
