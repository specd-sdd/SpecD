# Specs compliance audit: graph-search-file-source-perf

- Mode: `--change graph-search-file-source-perf`
- Timestamp: `20261223-094958`
- Change path: `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- Graph: current, `stale: false`
- Scope: change specs `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store`; depth-1 dependencies; project-wide `default:_global/*` except `commits`

## Aggregate summary

| Batch            | Specs                                                                                    | Notes                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| change cli       | `cli:graph-search`                                                                       | 11 reqs: 6 implemented, 5 partial; 7 discrepancies                          |
| change sdk+store | `sdk:run-graph-search`, `code-graph:graph-store`                                         | SDK no-op intact; store candidate paging implemented                        |
| cli deps         | `cli:entrypoint`, `cli:graph-cli-context`                                                | help schema and no `process.exit(0)` now aligned                            |
| code-graph deps  | composition, document-model, resolve-symbol-reference, symbol-model, staleness-detection | 30/32 search-relevant implemented                                           |
| sdk/core deps    | host-context, with-open-graph-provider, config                                           | 16/16 in-scope satisfied                                                    |
| globals          | architecture through CI                                                                  | lone CR vs `_global/cross-platform` remains the primary consistency finding |

Highest-priority findings:

1. `--file` does not constrain every symbol lane (`create` + `*/composition/*` leaks plugin-agent `create` functions).
2. Compact default output vs older Output format / verify sentences (`omittedCounts`, `Excluded from results:`).
3. Lone CR stays inside the line, matching the change spec and contradicting a literal `_global/cross-platform` reading. User already decided this stays for this change.

## Detailed Findings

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

# Partial: change specs sdk:run-graph-search and code-graph:graph-store

Change: `graph-search-file-source-perf`  
Audit mode: change-spec compliance (read-only)  
Spec source: `changes spec-preview` merged artifacts  
Graph: current (`stale: false`)  
Neither spec nor code is treated as automatically correct.

Focused checks requested by the coordinator:

- Source-content candidate page size independent of caller limit; SQLite clamp to 512; next cursor
- Candidate query has no snippet preference; snippets built from `FileNode.content`
- SDK forwards file match ranges/snippets; `projectRelativePath`; no `configRelativePath` / `displayPath`
- SDK tests no longer use `as any` / `as unknown as`
- Depth-1 dependency consistency

---

# Partial: sdk:run-graph-search

Delta: **no-op**. Preview shows the archived spec unchanged. Design states SDK work in this change is test typing and match-payload assertions; `packages/sdk/src/orchestration/run-graph-search.ts` is listed as not modified.

## Requirements Summary

`sdk:run-graph-search` defines host-agnostic `runGraphSearch`:

1. **runGraphSearch orchestration** — accept the full Code Graph search option set; open a transient provider or use a caller-owned one; forward options to `provider.search`; project canonical locations to `projectRelativePath`; return category-grouped results.
2. **Elimination of legacy path properties** — no `configRelativePath` or `displayPath`.
3. **Pure path projection** — project `<workspace>:<relPath>` using config only; no store reads.
4. **No presenter formatting** — structured data only.
5. **Explicit symbol summary with declarationText** — flat hit summary; hide internal contract fields.
6. **Universal selector projection** — `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
7. **Cross-category secondary matches** — filtered search fills `otherMatches` (cap 5) with dedupe.
8. **Limit and truncation metadata** — `meta.limit` and `meta.hasMore`.

The no-op delta is consistent with the change: line-ending arithmetic and candidate paging live in Code Graph / CLI, not in SDK orchestration.

## Implementation Status

| Requirement                                  | Status      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runGraphSearch orchestration                 | Partial     | `runGraphSearch` in `packages/sdk/src/orchestration/run-graph-search.ts:213-591` accepts the listed options, uses `withOpenGraphProvider` or a caller-owned provider, and forwards most options to `provider.search`. File matches are projected with `range`, `matchedText`, `matchKind`, `sourceToken`, and optional `snippet` (`:374-387`). File/document `projectRelativePath` is copied from the persisted node (`:377`, `:408`) rather than recomputed with `toProjectRelativePath`. `specContent` is applied after search (`:399-400`) and is not a `SearchCodeGraphInput` field. |
| Elimination of legacy path properties        | Implemented | Result types omit `configRelativePath` and `displayPath`. File projection comment at `:142`. No `configRelativePath` in `packages/sdk/src`.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pure path projection                         | Partial     | Symbols/bindings/logical surfaces call `toProjectRelativePath(config, …)`. Files and documents reuse `item.file.projectRelativePath` / `item.document.projectRelativePath`. Helper `toProjectRelativePath` is config-only (`packages/sdk/src/orchestration/project-relative-path.ts:63-76`).                                                                                                                                                                                                                                                                                             |
| No presenter formatting                      | Implemented | Returns structured arrays, `meta`, and `omittedCounts`. No ANSI/CLI strings in the orchestration function.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Explicit symbol summary with declarationText | Implemented | Hit projection copies `declarationText` and omits contract fields (`:263-281`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Universal selector projection                | Implemented | `formatUniversalSelector` on groups and hits (`:255-262`, `:301-308`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Cross-category secondary matches             | Implemented | Second `provider.search` with remaining categories, `limit: 5`, `includeSnippet: false` (`:426-432`); file-line dedupe (`:497-499`).                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Limit and truncation metadata                | Implemented | `meta: { limit: effectiveLimit, hasMore }` (`:415-420`, `:582`). Default limit 20 (`:230`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Change-focus checks:

| Check                                   | Status                       | Evidence                                                                                                                                                                                        |
| --------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SDK forwards file match ranges/snippets | Implemented                  | `:381-387` copies range/text/kind/token and snippet when `includeSnippet` is true. Test `forwards file match range, text, kind, token, and snippet unchanged` asserts equality.                 |
| `projectRelativePath` on files          | Implemented                  | `:377`                                                                                                                                                                                          |
| No `configRelativePath` / `displayPath` | Implemented in types/runtime | Tests assert `'configRelativePath' in result.files[0] === false`. `displayPath` is absent from SDK search types; tests do not assert it.                                                        |
| SDK tests no `as any` / `as unknown as` | Implemented                  | `packages/sdk/test/orchestration/run-graph-search.spec.ts` has zero matches. Helpers `createMockGraphProvider` (`satisfies CodeGraphProvider`) and `createSearchHost` (typed `SdkHostContext`). |

## Discrepancies

### D-SDK-1 — File/document path projection copies persisted `projectRelativePath`

- **Spec:** Orchestration SHALL project canonical graph locations to `projectRelativePath` using project configuration. Pure path projection SHALL use configuration alone.
- **Code:** File and document rows copy the indexed node field (`run-graph-search.ts:377`, `:408`). Symbols often prefer the persisted field and fall back to `toProjectRelativePath`.
- **Design:** Lists “recompute `projectRelativePath` at query time” as out of scope and says SDK projection of file matches is unchanged.
- **Assessment:** Unresolved. Spec text requires config projection; implementation and design keep index-time paths. If persisted `projectRelativePath` is always the config projection, observable results match. If config `codeRoot`/`projectRoot` later diverge from index-time values, SDK would return the stored path. Neither artifact is automatically right: the spec may over-require query-time recompute, or the code may skip a required projection. This is pre-existing relative to the no-op delta.

### D-SDK-2 — `specContent` is not forwarded to `provider.search`

- **Spec:** Accept `specContent` among search parameters covering 100% of code-graph search options, then “Forward all search options to `provider.search(...)`.”
- **Code:** `SearchCodeGraphInput` has no `specContent`. SDK attaches `content` after `provider.search` when `input.specContent` is true (`:399-400`).
- **Assessment:** Spec ambiguity / possible spec drift. Code Graph’s public search input cannot receive `specContent`, so forwarding it would be a type error. Observable SDK behaviour still returns spec content when requested. The archived SDK spec wording is broader than the Code Graph input contract (`code-graph:composition` search types).

### D-SDK-3 — Provider mock unused methods are `vi.fn()`, not throwing stubs

- **Global testing spec:** Port mocks implement the port fully; unused methods throw `new Error('not implemented')`. No `as unknown as Port`.
- **Global conventions:** `any` is forbidden.
- **Change design / tasks 8.9–8.10:** Copy the impact-test helper; unused methods remain `vi.fn()`; remove `as any` and `as unknown as`.
- **Code:** Search tests follow the design. `createSearchHost` unused kernel members throw. Provider unused methods are silent `vi.fn()` stubs.
- **Assessment:** The change closed the `as any` / `as unknown as` gap required by conventions and the testing ban on partial casts. It still diverges from the testing rule that unused port methods throw. Design explicitly chose `vi.fn()`. Reviewer should decide whether to update the global testing spec, the design, or the mock helper.

### D-SDK-4 — No-op delta vs change test work

- **Spec delta:** no-op; “SDK test typing does not change this spec.”
- **Assessment:** Consistent. Runtime SDK contract did not need a requirement change for forwarding file matches; that behaviour already existed.

## Test Coverage

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`  
Command: SDK Vitest run completed with 15 files / 151 tests passing (the package script ran the SDK suite).

| Scenario                                                | Coverage | Notes                                                                                                                                                                          |
| ------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full graph search with transient provider               | Covered  | Opens and closes provider; default fixture returns all four categories.                                                                                                        |
| Graph search with caller-owned open provider            | Covered  | Asserts `close` is not called.                                                                                                                                                 |
| Symbols expose projectRelativePath                      | Covered  | Declarations, hits, logical target, public bindings.                                                                                                                           |
| Files and documents expose projectRelativePath          | Covered  | Asserts path values from fixtures.                                                                                                                                             |
| All search options forwarded                            | Partial  | Forwards kinds/filters/limit/snippet. Does not include `specContent` (not a provider option). Does not include `file` alias in the “all options” case (covered by alias test). |
| Aliases file/filePattern and snippet/includeSnippet     | Covered  |                                                                                                                                                                                |
| configRelativePath is not present                       | Covered  | Files and documents.                                                                                                                                                           |
| displayPath is not present                              | Missing  | No assertion in this file.                                                                                                                                                     |
| Path projection does not invoke provider or store reads | Partial  | Uses config fixture; does not spy that projection issues no extra provider/store calls.                                                                                        |
| Pure structured data returned                           | Partial  | Checks arrays/counts; does not assert absence of ANSI/CLI strings.                                                                                                             |
| Search hit exposes flat declarationText                 | Covered  |                                                                                                                                                                                |
| Universal selectors                                     | Covered  | Root class and member `Reader.read`. Extra-query clause not asserted.                                                                                                          |
| Filtered otherMatches                                   | Covered  | Cap 5, declaration-line file match excluded, empty documents omitted. Fixture has 1 spec, not 3.                                                                               |
| Unfiltered search omits otherMatches                    | Covered  |                                                                                                                                                                                |
| meta.limit and hasMore                                  | Covered  | `limit: 1` with fixture length 1 still yields `hasMore: true` because length >= limit.                                                                                         |
| File match payload forwarding (change task 8.11)        | Covered  | `matchKind: 'full-query'`; range/snippet forwarded.                                                                                                                            |
| Typed mocks, no `as any`                                | Covered  | Static inspection of the test file.                                                                                                                                            |

## Missing Tests

- Assert `displayPath` is absent on search results (verify scenario “displayPath is not present”).
- Assert path projection does not call extra provider/store methods.
- Assert returned payload has no ANSI / CLI presentation strings.
- Assert selector projection issues no extra graph queries.
- `specContent: true` result includes spec `content` (orchestration lists `specContent`; no dedicated test in this file).
- Optional: unused provider methods throw, if the project keeps the global testing rule rather than the design’s `vi.fn()` helper.

## Spec Dependency Chain

Depth 1 from the preview:

| Dependency                     | Consistency                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk:host-context`             | Consistent. `runGraphSearch` reads config via `ctx.kernel.project.getConfig.execute()` and creates a provider through context/`withOpenGraphProvider`.                                      |
| `sdk:with-open-graph-provider` | Consistent. Transient path uses the helper; caller-owned provider skips it. Helper must not `process.exit`; SDK search does not.                                                            |
| `core:config`                  | Consistent with config-based projection helper. File/document rows currently skip that helper (D-SDK-1). Config defines project-relative paths from `projectRoot` and workspace `codeRoot`. |
| `code-graph:composition`       | Consistent. SDK calls `provider.search` and consumes source-content, spec, and document results exported by composition. `SearchCodeGraphInput` has no `specContent` (D-SDK-2).             |
| `code-graph:document-model`    | Consistent. Documents carry `projectRelativePath` and `content`; SDK projects those fields and omits `configRelativePath`.                                                                  |

Related global specs used by the change’s SDK test work:

- `default:_global/conventions` No `any`: search tests now comply.
- `default:_global/testing` typed port mocks: casts removed; unused provider methods still `vi.fn()` (D-SDK-3).

`cli:graph-search` (dependent, not a declared SDK dependency) expects SDK file results with `projectRelativePath` and without `configRelativePath`, and full match objects under `--detailed`. SDK forwarding of `range` / snippet supports that CLI contract.

## Summary counts

- Requirements audited: 8
- Implemented: 6
- Partial: 2
- Missing: 0
- Discrepancies: 4 (2 implementation/spec tensions, 1 spec/API ambiguity, 1 global-testing vs design)
- Verify scenarios: 14
- Scenarios fully covered: 8
- Scenarios partial: 5
- Scenarios missing: 1 (`displayPath`)
- Change-focus checks passing: 4 / 4 (forwarding, projectRelativePath, no legacy path fields in types, no `as any`)

---

# Partial: code-graph:graph-store

Delta: **modified** `Requirement: Source-content search candidates` and its verify section. Preview merged text is the audit contract. Archived `specs/code-graph/graph-store/spec.md` still has the old candidate wording (`category limit` and `snippet preference`); that lag is expected until archive.

## Requirements Summary

The Graph Store spec defines the abstract `GraphStore` persistence port: lifecycle, atomic upserts, queries, search, bulk indexing, coverage, freshness, and source-content candidates.

**Changed requirement (merged preview):**

- Persist complete symbol construct/selection ranges.
- Expose a backend-neutral source-content candidate query over persisted `FileNode.content`.
- Candidate input carries normalized query, raw terms, expanded terms, **bounded page size**, optional cursor, path/workspace filters, and exclusions.
- Page size is a store fetch bound, **not** the caller category limit.
- A backend MAY clamp page size; **SQLite SHALL clamp to 512**.
- Candidate output identifies the file, backend relevance, persisted content or occurrence evidence, and a **next cursor** when more candidates remain.
- Candidate query **SHALL NOT** carry snippet preference.
- Snippet construction, when requested, is performed by the Code Graph application use case from persisted `FileNode.content`.
- Substring-capable index for queries of 3+ characters; bounded fallback for shorter queries.
- Store MUST NOT return every stored file for ordinary searches.
- Store results are candidates only; verification, suppression, **snippet construction**, ranking, grouping, and post-suppression limits belong to the application use case.

Unchanged requirements remain in scope for a change-spec audit, with extra depth on the modified candidate contract.

## Implementation Status

| Requirement                                       | Status          | Evidence                                                                                                                                                                                    |
| ------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                   | Implemented     | `export abstract class GraphStore` with `storagePath` in `packages/code-graph/src/domain/ports/graph-store.ts:258-279`. SQLite adapter in `infrastructure/`.                                |
| Minimum graph semantics                           | Implemented     | File rows persist `content`, `category`, `projectRelativePath` (`sqlite-graph-database.ts` `getFile` / `mapFileRow`). Spec wording still says “config-relative file paths” (see D-STORE-3). |
| Connection lifecycle                              | Implemented     | Abstract `open`/`close`; SQLite worker-backed store. Contract: `throws StoreNotOpenError when not open`.                                                                                    |
| Store recreation                                  | Implemented     | `SQLiteGraphStore.recreate` at `sqlite-graph-store.ts:801`.                                                                                                                                 |
| Complete logical clear                            | Implemented     | Abstract `clear`; contract `clear removes everything`.                                                                                                                                      |
| Storage generation tracking                       | Implemented     | `storage-generation` helpers used by SQLite store.                                                                                                                                          |
| Atomic file-level upsert                          | Implemented     | SQLite `upsertFile` transaction; rollback tests in `sqlite-graph-store.spec.ts`.                                                                                                            |
| Additive relation insertion                       | Implemented     | Abstract `addRelations`.                                                                                                                                                                    |
| File removal                                      | Implemented     | `removeFile`; content-candidate search after removal returns no hits.                                                                                                                       |
| Query methods                                     | Implemented     | Abstract getters listed on `GraphStore`; contract covers find/get/coverage queries.                                                                                                         |
| Filtered impact query contract                    | Implemented     | Contract `queries filtered impact frontiers deterministically`.                                                                                                                             |
| Batched symbol traversal reads                    | Implemented     | Contract `batches symbols and traversal relations deterministically`.                                                                                                                       |
| Exact batch node retrieval                        | Implemented     | Contract `batches files, documents, and specs deterministically`. Spec still mentions “display-path derivation”; implementation uses `projectRelativePath`.                                 |
| Metadata-only and lightweight summary queries     | Implemented     | `getAllFileSummaries` and related abstracts; `FileSummary` omits `content`.                                                                                                                 |
| Graph statistics                                  | Implemented     | Contract statistics / fingerprint / `lastIndexedRef` cases.                                                                                                                                 |
| Spec upsert and removal                           | Implemented     | Contract spec upsert cases.                                                                                                                                                                 |
| Search with primary-identity prioritization       | Implemented     | Contract identity-ranking cases.                                                                                                                                                            |
| Bulk operations                                   | Implemented     | `clear`, `getAllFiles`, `getAllSpecs`.                                                                                                                                                      |
| Reference and coverage persistence                | Implemented     | Contract coverage and affected-file batch cases.                                                                                                                                            |
| Logical and declaration batch lookup boundary     | Implemented     | Contract logical/declaration mapping cases.                                                                                                                                                 |
| Member-semantics persistence                      | Implemented     | Covered by logical-symbol contract cases.                                                                                                                                                   |
| Logical-symbol coverage endpoints                 | Implemented     | Contract `isolates logical symbol coverage from physical declarations`.                                                                                                                     |
| Batched logical coverage lookup                   | Implemented     | Same contract block.                                                                                                                                                                        |
| **Source-content search candidates**              | **Implemented** | See focused evidence below.                                                                                                                                                                 |
| Incompatible store handling                       | Implemented     | SQLite schema/open path; verify scenario exists. Not re-audited in depth for this change.                                                                                                   |
| Indexed-input freshness persistence               | Implemented     | Contract freshness observation case.                                                                                                                                                        |
| Single-session bulk indexing                      | Implemented     | Contract bulk-session commit/rollback cases.                                                                                                                                                |
| Symbol contract and file description persistence  | Implemented     | Contract round-trip of description and seven contract fields.                                                                                                                               |
| Incoming symbol dependencies query                | Implemented     | Contract incoming-dependency cases.                                                                                                                                                         |
| Contract-aware symbol search                      | Implemented     | SQLite FTS/schema and ranking tests.                                                                                                                                                        |
| Shared semantic reference reader                  | Implemented     | `GraphStore extends SymbolReferenceReader`.                                                                                                                                                 |
| Atomic scoped implementation coverage replacement | Implemented     | Contract scoped-coverage cases.                                                                                                                                                             |

### Focused implementation: Source-content search candidates

**Query shape.** `SourceContentCandidateQuery` (`packages/code-graph/src/domain/value-objects/source-search.ts:8-18`) has `normalizedQuery`, `rawTerms`, `expandedTerms`, `limit`, optional `cursor`, and path/workspace/exclusion filters. It has **no** `snippet` / `includeSnippet` field.

**Page size independent of caller limit.** `SearchCodeGraph.searchFiles` sets `pageSize = SOURCE_CONTENT_CANDIDATE_PAGE_SIZE` (`512`) and passes `limit: pageSize` on every candidate request (`search-code-graph.ts:125-126`, `:373-392`). It does not pass `input.limit` or snippet preference. The `do/while` continues until `nextCursor` is absent or repeated (`:422-429`), then ranks and applies `input.limit` (`:431-435`).

**SQLite clamp and next cursor.** `SQLiteGraphDatabase.searchSourceCandidates` uses `pageLimit = Math.min(query.limit, 512)`, fetches `pageLimit + 1`, returns at most `pageLimit` candidates, and sets `nextCursor` when more rows remain (`sqlite-graph-database.ts:2277-2386`). Filters are applied in SQL before `LIMIT`. Long queries use `file_content_fts` with `tokenize = 'trigram'` (`schema.ts:212-215`). Short queries use `instr(lower(f.content), ?)` with the same filters and page bound (`:2341-2360`). Candidate files are hydrated with persisted `content` via `mapFileRow`.

**Snippets from persisted content.** `searchFiles` calls `findSourceMatches(candidate.file.content ?? '', plan, input.includeSnippet)` (`:402-405`). `findSourceMatches` builds ranges from content and, when snippets are requested, `buildSnippet` from `lineIndex.lines()` (`:650-678`, `:746-761`). The store never receives snippet preference.

**Port documentation.** `GraphStore.searchSourceContentCandidates` JSDoc (`graph-store.ts:969-979`) says the store supplies candidates only and assigns verification, suppression, grouping, ranking, and limits to `SearchCodeGraph`. It does not mention snippet construction. Runtime behaviour still matches the merged spec.

**In-memory test double.** `InMemoryGraphStore.searchSourceContentCandidates` pages with `query.limit` and does **not** clamp to 512 (`in-memory-graph-store.ts:1446-1484`). Merged spec: a backend MAY clamp; SQLite SHALL clamp to 512. The in-memory helper is allowed not to clamp.

## Discrepancies

### D-STORE-1 — Archived store spec still requires category limit and snippet preference

- **Archived spec** (`specs/code-graph/graph-store/spec.md:351-353`): candidate input carries category limit and snippet preference.
- **Merged preview:** page size is a store fetch bound, not the caller category limit; query SHALL NOT carry snippet preference; snippets are built by the application use case.
- **Code:** matches the merged preview, not the archived text.
- **Assessment:** Expected unarchived-delta lag. After archive, the workspace spec should match the preview. Auditing against archived `specs/` alone would falsely report an implementation bug.

### D-STORE-2 — Verify scenario “Reverse coverage lookup is batched” sits under Source-content search candidates

- **Merged and archived verify:** the coverage-batch scenario is nested under `Requirement: Source-content search candidates`.
- **Spec body:** reverse coverage batching belongs to `Reference and coverage persistence`.
- **Assessment:** Spec/verify organization defect, pre-existing. The coverage behaviour is implemented and contract-tested; the scenario is attached to the wrong requirement. The change delta kept the misplaced scenario while adding the new candidate scenarios.

### D-STORE-3 — Minimum graph semantics still say “config-relative file paths”

- **graph-store spec:** file nodes include “config-relative file paths”.
- **symbol-model / implementation:** `FileNode.projectRelativePath`; SDK/CLI forbid `configRelativePath`.
- **Assessment:** Baseline spec drift in an unchanged graph-store requirement. Depth-1 `code-graph:symbol-model` uses `projectRelativePath`. Implementation follows symbol-model. The graph-store sentence is stale naming, not a candidate-query bug.

### D-STORE-4 — GraphStore candidate JSDoc omits snippet ownership

- **Merged spec:** snippet construction belongs to the application use case.
- **Port JSDoc:** lists verification, suppression, grouping, ranking, and limits; omits snippets.
- **Assessment:** Low documentation gap. Runtime and query type already keep snippets out of the store.

### D-STORE-5 — Short-query verify wording vs archived verify

- **Archived verify:** short-query path “honors … filters before its candidate **limit**”.
- **Merged verify:** “… before its candidate **page size**”.
- **Code:** SQLite applies filters in `WHERE` before `LIMIT`.
- **Assessment:** Preview is aligned with paging language. Implementation matches.

No implementation bug was found for the four focused candidate behaviours.

## Test Coverage

Commands: `vitest run test/application/use-cases/search-code-graph.spec.ts test/infrastructure/sqlite/sqlite-graph-store.spec.ts` — 2 files, 222 tests, all passed.

| Scenario                                                        | Coverage          | Notes                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Indexed content produces bounded substring candidates           | Covered           | Contract `pages bounded source-content candidates with expansion and filters`; SQLite FTS incremental test.                                                                                                              |
| Short query uses bounded fallback                               | Partial           | Contract queries `'xy'` with a workspace filter and expects one hit. Does not assert exclude-path/page-size interaction on the short path, or that the short path stays bounded when many files match.                   |
| Store does not own unified result semantics                     | Covered           | Search use-case tests cover suppression, ranking, limits; snippet test asserts snippets after candidate verification. Store contract returns candidate pages only.                                                       |
| Candidate page size is independent of the caller category limit | Covered           | Use-case test: caller `limit: 10` records store `limit: 512`. SQLite test: 513 files, request `limit: 513`, 512 candidates and defined `nextCursor`. Later-page ranking test shows paging continues past the first page. |
| Candidate query does not carry snippet preference               | Covered           | Spy asserts no `snippet` / `includeSnippet`; returned match still has a snippet built from stored content.                                                                                                               |
| Reverse coverage lookup is batched                              | Covered elsewhere | Contract `batch-queries covering specs for files and symbols`; scenario is misplaced (D-STORE-2).                                                                                                                        |

Additional related coverage:

- Contract paging with `limit: 1` and `nextCursor`.
- Use case does not call `getAllFiles` while consuming candidate pages.
- Repeated cursor consumed at most once.

## Missing Tests

- Short-query fallback with path/exclusion filters **and** a page bound smaller than the matching set (merged scenario: filters before candidate page size).
- Explicit assertion that a 1–2 character SQLite query does not return the full file table to the application (bounded page). Current contract short-query case uses a unique workspace with one matching file.
- Optional: in-memory store is not required to clamp to 512; no test needed unless a second production backend appears.
- Graph-store JSDoc/docs are not a verify scenario.

Unchanged graph-store requirements are covered primarily by `graphStoreContractTests`, executed for both in-memory and SQLite stores. This audit did not re-prove every unchanged scenario line-by-line; the suite passed as part of `sqlite-graph-store.spec.ts`.

## Spec Dependency Chain

Depth 1 from the preview:

| Dependency                       | Consistency                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:symbol-model`        | Mostly consistent. `FileNode` has optional `content` and required `projectRelativePath`. Graph-store candidate query reads persisted content. Naming clash: graph-store “config-relative file paths” vs symbol-model `projectRelativePath` (D-STORE-3). Symbol-model lists `contentHash` on `FileNode` but does not list `content` in the property bullet; graph-store and `file-node.ts` do persist `content`. |
| `default:_global/architecture`   | Consistent. `GraphStore` is an abstract class in `domain/ports/`; SQLite adapter lives in `infrastructure/`.                                                                                                                                                                                                                                                                                                    |
| `code-graph:staleness-detection` | Consistent at the store boundary. Store persists `lastIndexedRef` and fingerprint; candidate search does not redefine staleness.                                                                                                                                                                                                                                                                                |
| `code-graph:document-model`      | Consistent. Documents are a separate searchable family; source-content candidates query `FileNode.content`, not document nodes. Document model depends back on graph-store.                                                                                                                                                                                                                                     |

Dependent / sibling contracts checked for the changed candidate wording:

- `code-graph:sqlite-graph-store` requires the substring-capable source-content index and bounded short-query fallback of the abstract store. Implementation uses trigram FTS + `instr` fallback. SQLite spec does not restate the 512 clamp; the merged graph-store spec assigns that clamp to SQLite. Implementation clamps. No contradiction, but the SQLite spec is thinner than the new abstract wording.
- `cli:graph-search` / `sdk:run-graph-search` consume verified file matches, not raw store pages. Application `searchFiles` owns paging, verification, and snippets, matching the merged store split of responsibilities.
- Application search still uses persisted `FileNode.content` and spies show it does not fall back to `getAllFiles` for ordinary file search.

## Summary counts

- Requirements audited: 32
- Implemented: 32 (changed candidate requirement implemented against the merged preview)
- Partial: 0 at requirement level; short-query scenario coverage is partial
- Missing: 0
- Discrepancies: 5 (1 archive lag, 1 misplaced verify scenario, 1 stale path naming, 1 JSDoc gap, 1 verify wording already updated in preview)
- Change-focus checks passing: page size 512 independent of caller limit; SQLite clamp to 512 with next cursor; candidate query has no snippet preference; snippets built from `FileNode.content`
- Targeted tests: search-code-graph + sqlite-graph-store, 222 passed

---

# Combined notes

The change’s store delta matches current Code Graph behaviour: 512-row candidate pages, SQLite clamp, next cursor, no snippet flag on the store query, snippets from persisted file content. SDK already forwarded file match payloads; this change’s SDK work is typed tests and explicit forwarding assertions, and those tests no longer use `as any` or `as unknown as`.

Open review items are mostly spec/design alignment: SDK file path projection vs “project using configuration”, `specContent` forwarding wording, unused mock methods vs global testing, archived graph-store text until archive, and the misplaced reverse-coverage verify scenario.

# Partial: cli:entrypoint

- Change: `graph-search-file-source-perf`
- Spec source: `node packages/cli/dist/index.js specs show cli:entrypoint` (spec is **not** in the change)
- Scope: graph-search-relevant requirements only (help schema, exit codes, format, plus the entrypoint contracts `graph search` actually exercises)
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T07:46:43.334Z`
- Live CLI: `node packages/cli/dist/index.js graph search …`
- Implementation files: `packages/cli/src/commands/graph/search.ts`, `packages/cli/src/handle-error.ts`, `packages/cli/src/formatter.ts`, `packages/cli/src/index.ts`
- Tests: `packages/cli/test/commands/graph-search.spec.ts` (plus supporting `handle-error.spec.ts`, `formatter.spec.ts`)
- Audit stance: neither spec nor code is assumed correct

Out of scope for this partial (program-wide, not graph-search-specific): banner version labels on root help, auto-show dashboard, top-level `init`, terminal-aware tables, `createProgram()`, `guide-sdk`, hook exit code 2.

## Requirements Summary

| #   | Requirement                          | Graph-search relevance                                                                              |
| --- | ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 1   | Configuration discovery              | `graph search` without `--config` / `--path` uses discovery via `resolveGraphCliContext`            |
| 2   | Config flag override                 | Command declares `--config`; root `--config` is also accepted                                       |
| 3   | Output conventions                   | Success on stdout; errors/warnings on stderr                                                        |
| 4   | Exit codes                           | 0 success, 1 validation/config, 3 provider/system (search spec also requires 3 for open/busy/stale) |
| 5   | Error message format                 | `error:` for exit 1; `fatal:` for exit 3                                                            |
| 6   | Output format flag                   | `--format text\|json\|toon`, default `text`                                                         |
| 7   | Structured error output              | `--format json\|toon` validation errors also emit structured stdout                                 |
| 8   | JSON/TOON output schema in help      | `graph search --help` must document the JSON/TOON shape                                             |
| 9   | Host package SDK dependency boundary | `@specd/cli` must depend on `@specd/sdk` only among platform packages                               |
| 10  | Excess arguments rejected            | Leaf command `search <query>`                                                                       |
| 11  | Banner in help                       | Subcommand help must omit the root banner                                                           |

Constraints that apply to search: stdout/stderr independence; `--format` never changes stderr; json/toon errors go to stderr (plain) and stdout (structured); `--format` last among flags.

## Implementation Status

| Requirement                          | Status    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Satisfied | Live `graph search "withProvider" --symbols --limit 1` succeeded in this repo with no `--config`. Missing `--config /nonexistent/specd.yaml` exited 1 with `error: Config validation failed … config file not found`.                                                                                                                                                                                                                                            |
| Config flag override                 | Satisfied | Live `specd --config specd.yaml graph search … --format json` and `graph search … --config specd.yaml --format json` both exited 0 with valid JSON and empty stderr. `search.ts` declares `--config <path>`.                                                                                                                                                                                                                                                     |
| Output conventions                   | Satisfied | Successful text/json/toon searches wrote results to stdout and left stderr empty. Domain errors wrote only to stderr in text mode.                                                                                                                                                                                                                                                                                                                               |
| Exit codes                           | Satisfied | Live success → 0. Live invalid format, invalid `--kind`, excess args, missing query, `--spec-content` with text, `--config`+`--path`, `--limit 0`, missing config → 1. Unit tests assert exit 3 for provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE`. `handleError` maps those graph codes to 3.                                                                                                                                                  |
| Error message format                 | Satisfied | Live exit-1 failures used a single `error:` line on stderr. `cliError` uses `fatal:` when `exitCode === 3`. `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` go through `cliError(..., 3)`, so they take the `fatal:` prefix.                                                                                                                                                                                                                                               |
| Output format flag                   | Satisfied | Help lists `--format <fmt>` default `"text"` as the last option before `-h`. Live `--format json` produced parseable JSON; `--format toon` produced TOON of the same compact model (`query`, `exactSymbols`, `meta`, `omitted`). Default invocation produced human-readable text.                                                                                                                                                                                |
| Structured error output              | Partial   | Live `--kind unknownKind --format json`, `--limit 0 --format json`, `--config`+`--path --format json`, and missing `--config --format json` wrote `error:` on stderr **and** structured `{ result, code, message, exitCode }` on stdout. Invalid `--format invalid` exited 1 with stderr only (see Discrepancies). Search rewraps some typed errors as `CLI_ERROR`.                                                                                              |
| JSON/TOON output schema in help      | Satisfied | Live `graph search --help` contains the exact header line `JSON/TOON output schema:`, one property per line, `?` on optional fields, inline array element types, and no parenthetical header. Compact live JSON keys match the documented compact shape (`query`, `exactSymbols`/`relatedSymbols`/`files`/`otherMatches`, `meta`, `omitted`; file rows `workspace`/`path`/`totalMatches`/`matches[{line,col,text}]`). Help also notes `--docs` and `--detailed`. |
| Host package SDK dependency boundary | Satisfied | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `search.ts` imports platform symbols from `@specd/sdk`. Graph search of CLI sources found no `from '@specd/core'` / `from '@specd/code-graph'`.                                                                                                                                                                                                           |
| Excess arguments rejected            | Satisfied | `registerGraphSearch` calls `.allowExcessArguments(false)`. Live `graph search kernel extra` exited 1 with `error: too many arguments for 'search'. Expected 1 argument but got 2.`                                                                                                                                                                                                                                                                              |
| Banner in help                       | Satisfied | Live `graph search --help` has no root banner / `cli  v` labels; stderr empty; exit 0.                                                                                                                                                                                                                                                                                                                                                                           |

### Live help schema (excerpt)

```
JSON/TOON output schema:
  {
    query: string
    exactSymbols?: Array<{
      workspace: string
      selector: string
      line: number
      declarationText?: string
      comment?: string
      snippet?: string
    }>
    …
    files?: Array<{
      workspace: string
      path: string
      totalMatches: number
      matches: Array<{
        line: number
        col: number
        text: string
        snippet?: string
      }>
    }>
    …
  }
```

This matches the current `addHelpText('after', …)` block in `packages/cli/src/commands/graph/search.ts` (lines 123–193). The earlier parenthetical header `JSON/TOON output schema (compact default; …)` is gone.

### Format / error routing in code

- `parseFormat` accepts only `text|json|toon` and throws `InvalidFormatError` (`INVALID_FORMAT`).
- Search action calls `parseFormat(opts.format)` with no local catch; `packages/cli/src/index.ts` sends uncaught errors to `handleError(err)` **without** the format string.
- Validation helpers (`cliError`) receive `opts.format`, so json/toon validation after a valid format parse does emit structured stdout.
- `withProvider` catches provider errors and calls `handleError(err, format)`.

## Discrepancies

Neither spec nor code is assumed correct. Each item lists both interpretations.

### D1. Invalid `--format` does not emit structured stdout

- **Spec (`cli:entrypoint`)**
  - Constraint: when `--format` is `json` or `toon`, errors go to stderr (plain) and stdout (structured).
  - Verify scenario “CLI validation error produces structured output”: GIVEN `--format invalid`, WHEN the CLI is executed with `--format json`, THEN stdout has a structured error and code `INVALID_FORMAT`.
- **Live / code**
  - `graph search "kernel" --format invalid` → exit 1, stderr `error: invalid format 'invalid' — must be one of: text, json, toon`, **empty stdout**.
  - `graph search "kernel" --format json --format invalid` → same (Commander last-value-wins leaves format `invalid`).
  - `parseFormat` throws before a valid json/toon format exists; top-level `handleError(err)` is called with `format` undefined, so `cliError` skips structured stdout.
- **If the spec is right:** invalid format should still produce `INVALID_FORMAT` JSON when the user asked for structured output, or the verify scenario should be rewritten. Search should catch `parseFormat` and call `handleError(err, opts.format)` / `cliError`.
- **If the code is right:** `--format invalid` is not `json` or `toon`, so the constraint does not require structured stdout. The verify scenario wording (“executed with `--format json`” vs GIVEN `--format invalid`) is ambiguous. `handle-error.spec.ts` already covers `InvalidFormatError` when `handleError` is invoked with format `'json'`.

### D2. Search rewraps typed errors as `CLI_ERROR`

- **Spec:** user-facing validation/format/configuration errors SHALL use typed error classes so `handleError` can emit structured output. `InvalidFormatError` / `CliValidationError` / `ConfigValidationError` exist for that contract.
- **Code / live:**
  - `parseGraphKinds` throws `CliValidationError` (`CLI_VALIDATION_ERROR`), but `search.ts` catches it and calls `cliError(message, format, 1)` with default code `CLI_ERROR`. Live json payload: `"code":"CLI_ERROR"`.
  - `resolveGraphCliContext` failures are likewise rewrapped: live missing config `--format json` emitted `"code":"CLI_ERROR"` rather than a config-validation code.
  - Structured stdout **is** still emitted when format is json.
- **If the spec is right:** search should pass the original typed error to `handleError` so codes stay `CLI_VALIDATION_ERROR` / config codes.
- **If the code is right:** structured output is present; `CLI_ERROR` is an acceptable CLI umbrella code. The spec does not require preserving the original code except in the `INVALID_FORMAT` scenario.

### D3. `--detailed` JSON shape is not typed in help (observation)

- **Spec (`cli:entrypoint`):** help MUST describe the command’s JSON output schema.
- **Related change spec (`cli:graph-search`):** help SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.
- **Live help:** documents the compact default shape and says “Pass `--detailed` for the full SDK payload.” It does not type the `--detailed` object (`symbols`/`files`/`specs`/`documents`/`omittedCounts`). Live `--detailed --format json` returned those keys.
- **If entrypoint is read strictly:** `--detailed` is a second JSON schema and should be typed.
- **If graph-search + current help notes are enough:** compact default is the default JSON contract; `--detailed` is disclosed in prose. Not scored as a hard entrypoint miss.

### D4. Help nested objects vs spec example inline style (observation, not a miss)

The entrypoint example uses inline nested objects (`symbol: { id: string, name: string, … }`). Search help puts nested properties one per line. That still satisfies “TypeScript-style type annotation with one property per line.”

No other graph-search help-schema, exit-code, or format discrepancy was found against the current implementation. Previous help-header / inline-schema drift is resolved.

## Test Coverage

| Requirement                       | Coverage in `graph-search.spec.ts`                                                                                                                                    | Other tests                                                                                   | Notes                                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Configuration discovery           | Indirect: mocks `resolveGraphCliContext`; asserts `--config` / `--path` are forwarded                                                                                 | `graph-cli-context.spec.ts` covers discovery/bootstrap resolution                             | No live discovery test in the search spec                                                              |
| Config flag override              | Passes `--config` / `--path` into context resolution                                                                                                                  | —                                                                                             | Does not run the real Commander/`preAction` path                                                       |
| Output conventions                | Success paths read stdout; error paths read stderr                                                                                                                    | —                                                                                             | Does not assert stderr empty on success                                                                |
| Exit codes                        | Exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; success does not `process.exit(0)`                                                                     | `handle-error.spec.ts` maps domain vs system codes                                            | Does not assert `process.exit` was called with 1 on validation failures (uses `ExitSentinel` / stderr) |
| Error message format              | Stderr contains validation messages                                                                                                                                   | `handle-error.spec.ts` asserts `error:` / `fatal:`                                            | Search tests do not assert the `error:` or `fatal:` prefix                                             |
| Output format flag                | `--detailed --format json` and `--format toon`; compact `--format json` / toon for `declarationText`                                                                  | `formatter.spec.ts`                                                                           | Compact default toon is not asserted as a full object                                                  |
| Structured error output           | None for json/toon error payloads                                                                                                                                     | `handle-error.spec.ts` covers structured JSON/TOON and `INVALID_FORMAT` when format is passed | Search spec never runs `--format json` on a failing invocation                                         |
| JSON/TOON help schema             | `enumerates declarationText in search help schema`: header `JSON/TOON output schema:`, rejects parenthetical header, checks `declarationText`, `--detailed`, `--docs` | —                                                                                             | Does not assert one-property-per-line, `?` suffixes, or file `line`/`col`/`text` fields                |
| SDK dependency boundary           | None                                                                                                                                                                  | —                                                                                             | Package manifest not asserted in search tests                                                          |
| Excess arguments                  | None                                                                                                                                                                  | `entrypoint.spec.ts` uses a probe command with `.allowExcessArguments(false)`                 | Search-specific excess-arg case missing                                                                |
| Banner omitted on subcommand help | None                                                                                                                                                                  | `entrypoint.spec.ts` covers banner rules generally                                            | Search `--help` banner omission not asserted                                                           |

Help-schema test (current):

```953:966:packages/cli/test/commands/graph-search.spec.ts
    it('enumerates declarationText in search help schema', async () => {
      const { getStdout } = setup()
      await makeSearchProgram()
        .parseAsync(['node', 'specd', 'graph', 'search', '--help'])
        .catch(() => {
          // commander exits after printing help
        })
      const help = getStdout()
      expect(help).toContain('JSON/TOON output schema:')
      expect(help).not.toContain('JSON/TOON output schema (compact default')
      expect(help).toContain('declarationText')
      expect(help).toContain('--detailed')
      expect(help).toContain('--docs')
    })
```

## Missing Tests

1. `graph search --format json` (and toon) on a validation failure asserts structured stdout **and** `error:` stderr (`--kind`, `--limit`, `--spec-content`, `--config`+`--path`).
2. `graph search --format invalid` asserts exit 1, `error:` stderr, and the intended structured-or-not stdout contract (once D1 is decided).
3. Help schema asserts one property per line and compact file fields `line` / `col` / `text`.
4. `graph search kernel extra` asserts exit 1 and a usage error (excess arguments).
5. Successful search asserts stderr is empty (or only allowed health warnings).
6. Exit-3 graph availability errors assert `fatal:` prefix, matching entrypoint system-error format.
7. Search validation errors preserve typed codes (`CLI_VALIDATION_ERROR`) if D2 is treated as a spec requirement.
8. Compact default `--format toon` asserts the same data model as compact JSON.

## Spec Dependency Chain

`cli:entrypoint` depends on:

- `core:config` — config file shape / discovery inputs used by `graph search`
- `default:_global/error-handling-conventions` — typed error contract used by `handleError` / `SpecdCliError`

Dependents relevant here:

- `cli:graph-search` lists `cli:entrypoint` as a dependency (CLI conventions, help schema ownership)
- `cli:graph-cli-context` lists `cli:entrypoint` for exit codes and error formatting

Change `graph-search-file-source-perf` does **not** delta `cli:entrypoint`. Help-schema ownership stays on this spec; the change only updates `cli:graph-search` help/docs wording.

## Summary counts

| Metric                                             | Count                                                 |
| -------------------------------------------------- | ----------------------------------------------------- |
| Requirements audited (graph-search-relevant)       | 11                                                    |
| Satisfied                                          | 10                                                    |
| Partial                                            | 1 (Structured error output)                           |
| Missing / unimplemented                            | 0                                                     |
| Out of scope (not counted)                         | 6 program-wide entrypoint requirements                |
| Discrepancies (incl. observations D3/D4)           | 4                                                     |
| Hard discrepancies needing a spec-or-code decision | 2 (D1, D2)                                            |
| Requirements with full search-spec test coverage   | 2 (help schema header; exit 3 / no `process.exit(0)`) |
| Requirements with partial search-spec coverage     | 7                                                     |
| Requirements with no search-spec coverage          | 2 (SDK boundary; excess arguments)                    |
| Missing-test items listed                          | 8                                                     |

---

# Partial: cli:graph-cli-context

- Change: `graph-search-file-source-perf`
- Spec source: `node packages/cli/dist/index.js specs show cli:graph-cli-context` (spec is **not** in the change)
- Scope: graph-search-relevant requirements (`withProvider`, no `process.exit(0)`, SDK imports, shared context, no lock probes)
- Implementation files: `packages/cli/src/commands/graph/search.ts`, `with-provider.ts`, `resolve-graph-cli-context.ts`, `host-context.ts`, `handle-error.ts`
- Tests: `packages/cli/test/commands/graph-search.spec.ts`, `packages/cli/test/commands/graph-cli-context.spec.ts`
- `graph index` / `runIndexProjectGraph` is listed on this spec but is **out of graph-search scope** except as a dependency note

## Requirements Summary

| #   | Requirement                                         | Binding points for `graph search`                                                                                                                             |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `resolveGraphCliContext` uses SDK imports           | Configured mode via `resolveCliContext` / `openSpecdHost`; platform types from `@specd/sdk`; configured mode works outside VCS; bootstrap requires a VCS root |
| 2   | `withProvider` delegates to `withOpenGraphProvider` | Open/close through SDK; format-aware error reporting; **no** graph-store signal handlers; **no** `process.exit(0)`; cleanup by SDK helper                     |
| 3   | Graph command platform imports                      | `search` uses `resolveGraphCliContext` + `withProvider`; host symbols from `@specd/sdk`                                                                       |
| 4   | Lock helpers via SDK barrel                         | No host-managed pre-open lock probe; busy/stale come from the opened provider                                                                                 |

Verify scenarios that apply to search: configured `resolveCliContext`; configured mode outside VCS; bootstrap synthetic workspace; bootstrap outside VCS fails; provider lifecycle via SDK; successful command returns after cleanup without `process.exit(0)`; configured provider reuses resolved kernel; search uses shared context and `@specd/sdk`; no pre-open lock probe.

## Implementation Status

| Requirement                                         | Status                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveGraphCliContext` uses SDK imports           | Satisfied, with one live bootstrap observation | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` and discovery call `resolveCliContext`, which calls `openSpecdHost`. Configured mode sets `vcsRoot: null` and does not call `createVcsAdapter`. Bootstrap uses `createBootstrapGraphConfig`. Live configured search succeeded. Live `--path .` failed later (see D5). |
| `withProvider` delegates to `withOpenGraphProvider` | Satisfied                                      | `with-provider.ts` imports `withOpenGraphProvider` from `@specd/sdk`, builds `SdkHostContext` via `createGraphHostContext(config, options?.kernel)`, and on failure calls `handleError(err, format)`. No `SIGINT`/`SIGTERM` handlers. No `process.exit(0)` in `with-provider.ts` or `search.ts`. SDK helper closes in `finally`. Search passes `{ kernel }` into `withProvider`.                                                |
| Graph command platform imports                      | Satisfied                                      | `search.ts` imports `runGraphSearch`, `SdkHostContext`, `FileCategory`, `SearchCategory` from `@specd/sdk`; resolves context with `resolveGraphCliContext`; opens with `withProvider`. No backend-specific host bootstrap in the search handler.                                                                                                                                                                                |
| Lock helpers via SDK barrel                         | Satisfied                                      | `search.ts` has no lock/probe helper. Busy/stale tests reject from `provider.search` after open and expect exit 3.                                                                                                                                                                                                                                                                                                              |

### `withProvider` (current)

```25:43:packages/cli/src/commands/graph/with-provider.ts
export async function withProvider(
  config: SpecdConfig,
  format: string,
  fn: (provider: Provider) => Promise<void>,
  options?: {
    readonly beforeOpen?: (provider: Provider) => Promise<void>
    readonly host?: SdkHostContext
    readonly kernel?: Kernel | null
  },
): Promise<void> {
  const ctx = options?.host ?? (await createGraphHostContext(config, options?.kernel))

  try {
    await withOpenGraphProvider(ctx, fn, {
      ...(options?.beforeOpen !== undefined ? { beforeOpen: options.beforeOpen } : {}),
    })
  } catch (err) {
    handleError(err, format)
  }
}
```

### Search lifecycle (current)

```261:271:packages/cli/src/commands/graph/search.ts
        const { config, kernel } = await resolveGraphCliContext({
          configPath: opts.config,
          repoPath: opts.path,
        }).catch((err: unknown) =>
          cliError(
            err instanceof Error ? err.message : 'failed to resolve graph context',
            opts.format,
            1,
          ),
        )
        await withProvider(
```

```469:470:packages/cli/src/commands/graph/search.ts
          { kernel },
        )
```

`createGraphHostContext` reuses a resolved kernel:

```24:26:packages/cli/src/commands/graph/host-context.ts
  return kernel !== undefined && kernel !== null
    ? { kernel, createGraphProvider: () => createCodeGraphProvider(config) }
    : createSdkContext(config, { kernel: buildCliKernelOptions() })
```

Search also builds a second `SdkHostContext` for `runGraphSearch` with the same kernel. That is a second context object, not a second configured kernel.

`process.exit(0)` remains in `graph/index-graph.ts` and `project/init.ts`. It is absent from search, `withProvider`, and `resolveGraphCliContext`. The change delta removes the stale `cli:graph-search` constraint that required `process.exit(0)`, aligning that change spec with this dependency spec. Published `cli:graph-search` still contains the old constraint until archive; this partial audits the dependency spec, which already forbids `process.exit(0)`.

## Discrepancies

### D5. Live `graph search --path .` fails in this repository

- **Spec:** bootstrap mode (`--path` or no-config fallback) requires a resolved VCS root and a synthetic single-workspace project rooted at that VCS root. Bootstrap outside a repository fails with the bootstrap validation error.
- **Live:** `graph search "withProvider" --symbols --limit 1 --path . --format json` exited **1**. stdout empty. stderr: `error: Storage directory not found at '…/specd/.specd/changes': Changes directory does not exist`.
- **Code:** `--path` selects bootstrap and does **not** load this repo’s `specd.yaml` (custom storage under `specd-sdd/`). Synthetic bootstrap config looks for default `.specd/changes`.
- **If the spec is right:** `--path` inside this VCS repo should open a usable bootstrap/provider context, or bootstrap config should locate the actual graph store.
- **If the code/config is right:** `--path` means “ignore project config and use synthetic defaults,” so a repo whose store is not at the default path will fail. Configured search (no `--path`) works. Error formatting still matches `cli:entrypoint` (exit 1, `error:`).
- This is a bootstrap/config interaction. It does not contradict `withProvider` / SDK-import / no-`process.exit(0)` requirements.

### D6. Kernel reuse is implemented but not proven by search tests (coverage, not a code miss)

- **Spec verify:** configured kernel is passed into `withProvider`; no second configured kernel.
- **Code:** `search.ts` passes `{ kernel }`; `createGraphHostContext` reuses it.
- **Tests:** `graph-search.spec.ts` mocks `withProvider` and never asserts the fourth argument. `graph-cli-context.spec.ts` calls `withProvider(config, 'text', fn)` without a kernel and does not assert kernel reuse.

### D7. `graph-search.spec.ts` success/`process.exit(0)` assertion runs against a mocked `withProvider`

- **Spec:** successful read-only command returns after SDK close; `withProvider` does not call `process.exit(0)`.
- **Code:** neither `search.ts` nor `with-provider.ts` contains `process.exit(0)`. Live successful searches returned to the shell with exit 0.
- **Test:** `returns after a successful search without calling process.exit(0)` uses the mocked `withProvider`, so it proves the search action does not call `process.exit(0)`, not that the real helper returns after SDK close.

No discrepancy found for: SDK-only platform imports on the search path; `withOpenGraphProvider` delegation; absence of signal handlers; absence of pre-open lock probes.

## Test Coverage

| Requirement / scenario                          | `graph-search.spec.ts`                                                           | `graph-cli-context.spec.ts`                           | Gap                                                               |
| ----------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| Configured mode uses `resolveCliContext`        | Mocked; asserts `--config` forwarded                                             | Explicit `--config` and discovered config outside VCS | Search spec does not import the real resolver                     |
| Configured mode outside VCS                     | Not covered                                                                      | Covered                                               | —                                                                 |
| Bootstrap synthetic workspace                   | Forwards `--path` only                                                           | `--path` bootstrap with mocked VCS root               | Search spec does not execute bootstrap                            |
| Bootstrap outside repository                    | Not covered                                                                      | No-config bootstrap outside VCS rejects               | `--path` outside VCS not named in context spec tests              |
| `withProvider` → `withOpenGraphProvider`        | Mocked away                                                                      | Asserts `withOpenGraphProvider` called                | Search never exercises real helper                                |
| No signal handlers                              | Not covered                                                                      | Asserts SIGINT/SIGTERM listener count 0               | —                                                                 |
| No `process.exit(0)`                            | Asserts `process.exit` not called with 0 after mocked success                    | Does **not** assert `process.exit`                    | Real `withProvider` path untested for this scenario               |
| Kernel reuse                                    | Not asserted                                                                     | Not asserted                                          | Missing                                                           |
| Search uses shared context + SDK                | Mocked `resolveGraphCliContext` + `withProvider`                                 | Resolver/provider unit tests                          | No unmocked search integration test                               |
| No pre-open lock probe                          | `GRAPH_BUSY` after open expects `provider.search` to have been called and exit 3 | Not covered                                           | Does not inspect source for absent probe; behaviour is consistent |
| Format-aware fatal reporting before/during open | Open failure mocked through `handleError` → exit 3                               | `withProvider` catch not asserted for format          | —                                                                 |

`graph-cli-context.spec.ts` `withProvider` case:

```42:49:packages/cli/test/commands/graph-cli-context.spec.ts
  it('withProvider delegates to withOpenGraphProvider', async () => {
    const config = makeMockConfig()
    await withProvider(config, 'text', async () => {})

    expect(withOpenGraphProvider).toHaveBeenCalled()
    expect(process.listenerCount('SIGINT')).toBe(0)
    expect(process.listenerCount('SIGTERM')).toBe(0)
  })
```

## Missing Tests

1. Search calls `withProvider` with `{ kernel }` equal to the kernel returned by `resolveGraphCliContext`.
2. Real (unmocked) `withProvider` after a successful search: SDK close runs, no `process.exit(0)`, no SIGINT/SIGTERM handlers.
3. `withProvider` open failure uses the search `--format` when reporting (`handleError(err, format)`), including json structured stdout.
4. `graph search --path` bootstrap success in a repository, and bootstrap failure outside a repository, at the search command boundary.
5. Live or integration coverage for `--path` when project storage is not `.specd/changes` (D5), once the intended bootstrap contract is confirmed.
6. Explicit assertion that search performs no pre-open lock probe (source or mock of any lock helper).
7. `graph-cli-context.spec.ts` asserts `withProvider` does not call `process.exit`.

## Spec Dependency Chain

`cli:graph-cli-context` depends on:

- `cli:host-context` — `resolveCliContext` / `openSpecdHost`
- `cli:entrypoint` — exit codes and error formatting (`handleError` / `cliError`)
- `core:config` — bootstrap vs configured mode
- `sdk:with-open-graph-provider` — provider open/close helper
- `sdk:composition` — host-adapter barrel re-exports

Dependents relevant here:

- `cli:graph-search` depends on `cli:graph-cli-context` for lifecycle and selectors
- Other graph commands (`hotspots`, `impact`, `stats`) share the same helper; only `search` is in this audit’s execution scope

`graph impact --file cli:src/commands/graph/search.ts --direction dependencies` is CRITICAL and includes `resolveGraphCliContext`, `withProvider`, `createGraphHostContext`, `withOpenGraphProvider`, `runGraphSearch`, and `handleError`.

Change `graph-search-file-source-perf` does **not** delta `cli:graph-cli-context`. The change **does** delta `cli:graph-search` constraints to drop `process.exit(0)` so the change spec matches this dependency spec.

## Summary counts

| Metric                                             | Count                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| Requirements audited (graph-search-relevant)       | 4                                                                               |
| Satisfied                                          | 4                                                                               |
| Partial                                            | 0                                                                               |
| Missing / unimplemented                            | 0                                                                               |
| Graph-index-only scenario skipped                  | 1 (`graph index` without `withProvider`)                                        |
| Discrepancies (incl. coverage observations D6/D7)  | 3                                                                               |
| Hard discrepancies needing a spec-or-code decision | 1 (D5 `--path` bootstrap storage)                                               |
| Verify scenarios fully covered by existing tests   | 3 (configured outside VCS; bootstrap VCS root; no-config bootstrap outside VCS) |
| Verify scenarios partially covered                 | 5                                                                               |
| Verify scenarios with no search-level coverage     | 2 (kernel reuse; `--path` at search boundary)                                   |
| Missing-test items listed                          | 7                                                                               |

---

# Combined notes for the parent compiler

- This change **did** modify CLI search help and tests (`search.ts` schema header/shape; `graph-search.spec.ts` exit-3 and `process.exit(0)` cases). Implementation of `withProvider` already matched `cli:graph-cli-context`.
- Graph index freshness was current; no re-index was required.
- Transient live failure: one `--format toon` invocation hit `ERR_MODULE_NOT_FOUND` for `@specd/sdk/dist/index.js` while that dist file was being rewritten (`mtime` 09:52). Immediate retry succeeded. Not treated as a spec discrepancy.
- Read-only audit: no code or spec files were modified.

# Partial: code-graph depth-1 dependencies (graph-search focus)

Change: `graph-search-file-source-perf`  
Scope: graph-search-relevant requirements of depth-1 deps that are **not** in the change. Specs loaded with `specs show`. Graph store internals were not re-audited.  
Focus: unified `provider.search`, document results, selectors/file identity, staleness warnings.  
Graph: `stale: false`, `state: current`.

---

# Partial: code-graph:composition

## Requirements Summary

Search-relevant requirements audited:

1. **CodeGraphProvider facade** — querying includes `getDocument`, FTS, and search; each composite operation performs exactly one availability/staleness validation before bounded fan-out.
2. **Lifecycle management** — callers MUST `open()` before query/search.
3. **Host use cases** — search remains a facade delegate; host use cases MUST NOT replace `provider.search`.
4. **Symbol-reference provider surface** — selector resolution distinguishes unique/ambiguous/missing; empty selectors reject with `INVALID_GRAPH_SELECTOR`.
5. **Adapter-backed reference normalization** — unanchored `Tipo.miembro` / `Tipo::miembro` resolves by stored `qualified_name`; other unanchored text stays unresolved.
6. **Code Graph-orchestrated search surface** — one multi-category `search` accepting `symbols | files | specs | documents`, shared filters, per-category limit, snippet preference; exact file filters normalize from canonical, config/project-relative, or absolute form; wildcards stay patterns; Code Graph owns expansion, lanes, suppression, ranking, grouping, and limits; delivery adapters MUST NOT merge category searches; public surface exports unified search contracts, not backend candidates.
7. **Package exports (search slice)** — `SearchOptions`, `SearchCategory`, `SearchCodeGraphInput`, `SearchCodeGraphResult`, source-content/spec/document result types, `DocumentNode`, `normalizeFileSelectorPath`.

Out of search-focus (not re-audited in depth): Pass 1 worker wiring, filtered-impact surface, factory/backend registry, isolated index worker, resolution-aware impact.

## Implementation Status

| Requirement                     | Status                            | Evidence                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facade search + FTS             | Implemented                       | `CodeGraphProvider.search`, `searchDocuments`, `searchSpecs`, `searchSymbols` on the facade. `search()` calls `assertAvailable()` then `SearchCodeGraph`.                                                         |
| One availability check          | Partial                           | `search()` calls `assertAvailable()`. Exact non-wildcard `filePattern` then calls public `resolveFileSelector()`, which calls `assertAvailable()` again.                                                          |
| Lifecycle                       | Implemented                       | `assertProviderOpen()` throws `StoreNotOpenError` before search. CLI/SDK open via `withOpenGraphProvider` / `withProvider`.                                                                                       |
| Host use cases                  | Implemented                       | `GetGraphHealth` is used for diagnostics; search stays on `provider.search`. SDK `runGraphSearch` forwards to `provider.search`.                                                                                  |
| Selector surface                | Implemented                       | `resolveFileSelector` / `resolveSymbolSelector` on the provider; empty selector throws `InvalidGraphSelectorError`.                                                                                               |
| Adapter-backed qualified lookup | Implemented for search exact lane | `SearchCodeGraph.exactQualifiedTargets` uses `qualifiedLookupText` + `findLogicalSymbolsByQualifiedNames`; `::` maps to dotted stored spelling.                                                                   |
| Unified search surface          | Implemented                       | `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, pages source-content candidates (page size 512), suppresses declaration duplicates, ranks, groups, and applies per-category limits. |
| Exact file filter normalization | Implemented                       | Non-wildcard `filePattern` is resolved; a unique `kind: 'file'` match rewrites to `canonicalPath` and sets `exactFile: true`. Wildcards skip resolution.                                                          |
| Delivery adapters               | Implemented                       | CLI `graph search` and SDK `runGraphSearch` each call `provider.search` once and do not call `searchSymbols` / `searchDocuments` to merge.                                                                        |
| Public search contracts         | Implemented                       | `public.ts` exports `SearchCodeGraphInput`/`Result`, `SearchCategory`, source-match types, `DocumentNode`.                                                                                                        |

## Discrepancies

1. **Double availability validation on exact-file search**
   - Spec: “Each composite provider operation performs exactly one availability/staleness validation before bounded fan-out.”
   - Code: `CodeGraphProviderImpl.search` (`packages/code-graph/src/composition/code-graph-provider.ts:1001-1016`) calls `assertAvailable()`, then `this.resolveFileSelector()`, whose public method also calls `assertAvailable()` (`:550-551`).
   - Spec-wrong possibility: nested public selector resolution is a separate facade call, so each public method validating itself is consistent with lifecycle rules.
   - Code-wrong possibility: `search` is one composite operation; the inner public `resolveFileSelector` should be the internal helper, or `search` should skip the second check.
   - Impact on this change: exact `--file` searches pay a second lock/generation check; results still return.

2. **Exact-file resolution keeps only `kind: 'file'`**
   - Spec: normalize an exact file filter to “one graph file”.
   - Code: resolved selector hits are filtered to `entry.kind === 'file'`. A selector that uniquely matches a document does not become `exactFile`.
   - Spec-wrong possibility: “graph file” means source `FileNode`, and CLI `--file` applies to symbol and source-file categories.
   - Code-wrong possibility: document identities are also file-bearing selectors (`ResolvedFileSelector.kind: 'document'`), so an exact document path is not normalized.
   - Search still returns document hits from the documents lane; the path is not rewritten.

No discrepancy found for unified `provider.search` ownership, category grouping, or CLI/SDK single-call delegation.

## Test Coverage

- `packages/code-graph/test/composition/code-graph-provider.spec.ts`: unified `provider.search` for files; config-relative exact file keeps every occurrence; `resolveFileSelector` for project-relative paths.
- `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: multi-category execute, source-content paging, exact-file exhaustive matches, CRLF/LF file ranges, qualified-name exact lane.
- `packages/cli/test/commands/graph-search.spec.ts`: CLI delegates once to `provider.search` with all four categories; does not call lower-level search methods; `--documents` rendering.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: SDK forwards options to `provider.search`; document path projection.

## Missing Tests

- Provider `search` with canonical `workspace:path` and absolute filesystem selectors (verify scenario lists all three forms; composition test covers config-relative only).
- Provider `search` when the exact selector uniquely matches a document.
- Assertion that exact-file `search` performs one availability validation.
- Unified `SearchCodeGraph.execute` with `categories: ['documents']` returning only `DocumentNode` rows (CLI tests mock the provider).

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:traversal`, `default:_global/architecture`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:resolve-symbol-reference`, `code-graph:isolated-index-worker`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

## Summary counts

- Requirements in spec: 16
- Search-relevant requirements audited: 7
- Implemented: 6
- Partial: 1 (single availability validation)
- Missing: 0
- Discrepancies: 2
- Verify scenarios in search-relevant requirements: 4 (orchestrated search) + facade/lifecycle/selector scenarios
- Missing tests: 4

---

# Partial: code-graph:document-model

## Requirements Summary

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — project-global files use `root:<project-relative-path>` and `workspace: root`.
3. **Textual classification fallback** — non-adapter textual files become documents; binary files skipped; filesystem `specsPath` artifacts excluded; workspace-owned files not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; results can be filtered to include or exclude `DocumentNode` hits.

Constraints relevant to search identity: document `path` MUST NOT collide with a `FileNode` path in the same workspace; `root` is reserved; workspace `codeRoot` files MUST NOT also be `root:` documents.

## Implementation Status

| Requirement             | Status                                       | Evidence                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties | Implemented                                  | `DocumentNode` in `packages/code-graph/src/domain/value-objects/document-node.ts` has the five required fields. `createDocumentNode` normalizes paths.                                                                                                          |
| Root namespace          | Implemented                                  | Store contract and SQLite tests persist `root:docs/...` with `workspace: 'root'`. Search results keep canonical `document.path`.                                                                                                                                |
| Textual classification  | Implemented (indexing; search depends on it) | `decodeTextualContent` plus indexer document discovery. Spec artifacts under `specsPath` are indexed as specs. Full indexing audit was not repeated.                                                                                                            |
| Search category         | Implemented                                  | Unified search includes `documents` by default. `SearchCodeGraph` calls `store.searchDocuments` only when `documents` is selected. CLI `--documents` restricts categories. SDK projects document `path` + `projectRelativePath` and omits `configRelativePath`. |

Search result shape: `UnifiedDocumentSearchResult` carries the full `DocumentNode` plus score, snippet, `startLine`, `endLine`. SQLite `searchDocuments` ranks identity and FTS, filters workspace/exclusions, and computes line ranges from persisted `content`.

## Discrepancies

1. **`filePattern` is not applied to document search**
   - Spec (document-model): category include/exclude is required; path filters are not named.
   - Spec (composition): unified search accepts “shared filters”.
   - Spec (cli:graph-search): `--file` “applies to symbol and source-file categories”.
   - Code: `SearchCodeGraph` passes `filePattern` into `SearchOptions` for `searchDocuments`, but SQLite `searchDocuments` (`sqlite-graph-database.ts:2239-2243`) and in-memory `searchDocuments` filter workspace and exclude lists only.
   - Spec-wrong possibility: document-model and CLI intentionally leave `--file` off documents.
   - Code-wrong possibility: composition “shared filters” includes the file filter for every selected category.
   - Observable effect: `graph search <q> --documents --file <path>` still returns documents outside that path.

2. **Document match line ranges vs source-file CRLF rule**
   - Change specs require LF/CRLF-equivalent ranges for **source-file** matches.
   - Document-model only requires searchable documents and match locations.
   - SQLite document ranges use `content.substring(0, index).split(/\r?\n/).length`, which treats CRLF as one break. Lone CR is not a break. This is consistent with the source-file rule even though document-model does not state it.

No discrepancy found for document category presence, `root:` identities in search hits, or `projectRelativePath` on document results.

## Test Coverage

- `graph-store.contract.ts`: upsert/retrieve document; `searchDocuments` prefers identity hits.
- `sqlite-graph-store.spec.ts`: document identity ranking; FTS-unavailable identity fallback including `root:docs/identity.md`.
- `resolve-graph-selector.spec.ts`: project-relative document selector resolves to `root:docs/guide.md`.
- CLI `graph-search.spec.ts`: `--documents` JSON/text output with `projectRelativePath`, no `configRelativePath`.
- SDK `run-graph-search.spec.ts`: document `projectRelativePath` projection.

## Missing Tests

- `SearchCodeGraph.execute({ categories: ['documents'] })` against a store that contains both a matching file and a matching document, asserting only documents return.
- Unified search excluding documents (`categories` without `documents`) returns `documents: []` even when document FTS would hit.
- Document search with `--file` / `filePattern` (current ignore behavior is untested).
- Document-model verify “Documents are searchable separately” is covered at store/CLI presenter level, not at `provider.search`.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`.
- Consumed by change specs: `cli:graph-search`, `sdk:run-graph-search`.

## Summary counts

- Requirements in spec: 4
- Search-relevant requirements audited: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 (filePattern on documents; CLI spec may authorize current behavior)
- Missing tests: 4

---

# Partial: code-graph:resolve-symbol-reference

## Requirements Summary

Search-relevant requirements:

1. **Structured reference input** — `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality; `::` compares as dotted spelling; every equal match is returned; file/public-surface filters visibility; lookup MUST NOT derive `qualified_name` from owner+member.
2. **Logical canonical targets** — search/selector consumers receive logical targets with contributing declarations, not an arbitrary first physical symbol.
3. **Resolution target kind and declaration evidence** — selector entry points return discriminated logical vs declaration targets.
4. **Deterministic resolution precedence** — qualified-name equality is precedence step 2; search exact lane must not treat a bare name as qualified.
5. **Resolution outcomes** — resolved / ambiguous / unresolved / missing with reason codes (selector/impact path).
6. **Freshness and coverage gate** — resolution consumes freshness assessment; search ranking is a separate corpus-wide read.

Out of search-focus: package import bindings, hierarchy-aware members, batch resolver internals, return-principal typing.

Search does **not** call `ResolveSymbolReference` for ranked hits. It uses the same stored `qualified_name` lookup the resolver uses for step 2, which matches `cli:graph-search` semantic-first candidate lanes.

## Implementation Status

| Requirement                   | Status                       | Evidence                                                                                                                                                                            |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qualified-name equality       | Implemented                  | `qualifiedLookupText` accepts dotted and `::` spellings. SQLite `findLogicalSymbolsByQualifiedNames` queries `WHERE qualified_name IN (...)` only. Search exact lane uses that API. |
| Every equal match returned    | Implemented                  | Search test `returns every equal qualified name as an exact identity`. Resolver tests cover the same lookup.                                                                        |
| File filter on qualified hits | Implemented                  | `exactQualifiedTargets` keeps targets whose declaration `filePath` or `surface` equals an anchored `workspace:path` `filePattern`.                                                  |
| Bare name is not qualified    | Implemented                  | `qualifiedLookupText('execute')` is undefined. Search test: query `Change` is not labeled `exact-logical-identity` from simple name alone.                                          |
| Logical targets in search     | Implemented                  | `ReferenceAwareSymbolResult` carries `logicalTarget`, `declarations`, `publicBindings`, `matchedPublicBindings`.                                                                    |
| Selector resolution           | Implemented                  | Provider `resolveSymbolSelector` delegates to the shared resolver. File selectors used by exact search go through `resolveFileSelector`.                                            |
| Freshness gate on search      | Not applied to ranked search | Search is warn-not-block (staleness-detection). Resolver freshness remains on selector/impact. This matches the split between search and resolution.                                |

## Discrepancies

1. **Spec still says logical targets expose “member form”**
   - `code-graph:resolve-symbol-reference` Logical canonical targets: target SHALL expose “member form”.
   - `code-graph:symbol-model`: `MemberForm` MUST NOT remain on `LogicalSymbol`.
   - Code: `LogicalSymbol` exposes `memberSemantics`, not `memberForm`. Search/SDK project `memberSemantics`.
   - Spec-wrong possibility: resolve-symbol-reference wording lagged the member-semantics model.
   - Code-wrong possibility: search/resolver dropped a required field name.
   - Search still returns logical identity, declarations, and member axes.

2. **Search exact lane is identity lookup, not full resolver**
   - Resolve spec describes full `ResolveSymbolReference` outcomes (`resolved`/`ambiguous`/`unresolved`/`missing`).
   - Search adds every equal `qualified_name` hit and ranks it ahead of FTS; it does not emit resolver status codes.
   - Spec-wrong possibility: graph-search intentionally uses identity lookup, not resolver status.
   - Code-wrong possibility: search should surface ambiguity when several logical symbols share a qualified name.
   - Current search returns every equal match, which matches the resolve rule “Every match MUST be returned.”

No discrepancy found for stored `qualified_name` equality, `::` mapping, or refusal to derive qualified names in the SQLite lookup used by search.

## Test Coverage

- `search-code-graph.spec.ts`: `EditChange.execute` exact-logical-identity; mixed query keeps qualified hit plus ordinary hits; anchored file filter; `::` query without a stored match does not invent identity; every equal qualified name returned.
- `resolve-symbol-reference.spec.ts`: unanchored dotted/`::` lookup, stored-name-only comparison, session vs persisted equality.
- `sqlite-graph-store.spec.ts`: `findLogicalSymbolsByQualifiedNames`.

## Missing Tests

- Search exact lane when stored `qualified_name` differs from a derived `Owner.member` spelling (resolver has this scenario; search does not).
- Search with a logical symbol that has an owner but no stored `qualified_name`.
- Unified `provider.search` (not only `executeSymbols`) for a qualified query.

## Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`.
- Consumed by change spec: `cli:graph-search` (canonical reference semantics).

## Summary counts

- Requirements in spec: 11
- Search-relevant requirements audited: 6
- Implemented: 5
- Partial: 1 (search uses identity lookup rather than full resolver outcomes)
- Missing: 0
- Discrepancies: 2
- Missing tests: 3

---

# Partial: code-graph:symbol-model

## Requirements Summary

Search-relevant requirements:

1. **File node** — canonical `path` `{workspace}:{relativeToCodeRoot}`; `projectRelativePath` is display/lookup, not identity; source-file search results must keep canonical identity.
2. **Spec node** — `specId` identity; `content` for FTS; workspace.
3. **Symbol node** — location-backed `id`; `filePath`; denormalized `projectRelativePath`; construct range and `selectionRange` used for occurrence suppression.
4. **Document category** — `DocumentNode` searchable by content and path; identities `workspace:path` including `root:`.
5. **Logical symbol and canonical reference** — search groups by logical identity; `qualified_name` is stored exact-match spelling; FTS MUST NOT be the exact-match store for that spelling.
6. **First-class binding model** — public bindings grouped under logical targets; matched exports remain independently addressable.
7. **Evidence-preserving semantic projection** — search may group by logical identity while retaining declaration evidence.
8. **SymbolKind enum** — `--kind` remains the closed broad enum.

Out of search-focus: relation types, scoped bindings, indexing lookups, coverage facts, immutability/error types.

## Implementation Status

| Requirement                       | Status      | Evidence                                                                                                                                                                                      |
| --------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File identity                     | Implemented | Source-file search results expose `file.path` (canonical) and `file.projectRelativePath`. SDK/CLI project `projectRelativePath` for display. Exact search rewrites filters to canonical path. |
| Spec node search fields           | Implemented | Unified search returns `SpecNode` with `specId`, `path`, `title`, `description`, `workspace`, match lines.                                                                                    |
| Symbol node search fields         | Implemented | Hits carry `SymbolNode` including `filePath`, `projectRelativePath`, ranges, `selectionRange`. Suppression uses returned symbol `selectionRange`.                                             |
| Document category                 | Implemented | See document-model. `DocumentNode` identities follow `workspace:path` / `root:`.                                                                                                              |
| Logical identity + qualified_name | Implemented | Search groups by logical target id. Exact lane uses stored `qualified_name`, not FTS, as identity proof.                                                                                      |
| Public bindings                   | Implemented | Results include all public bindings and `matchedPublicBindings`. CLI detailed text prints `matched export: <projectRelativePath>::<exportedName>`.                                            |
| Semantic projection               | Implemented | Overload/merge declarations group under one logical target; physical hits remain in `hits`/`declarations`.                                                                                    |
| SymbolKind                        | Implemented | Search `--kind` still filters the closed enum.                                                                                                                                                |

`FileNode` also carries `category` (`source`/`test`/`ignored`), used by search admission and `omittedCounts`. That field is used by graph-search even though the symbol-model file-node requirement list in this spec text emphasizes path identity.

## Discrepancies

1. **`qualified_name` vs FTS**
   - Spec: “Full-text search text MUST NOT be the exact-match store for this spelling.”
   - Code: exact lane calls `findLogicalSymbolsByQualifiedNames`; ordinary symbol FTS still runs and can also hit the same member as a textual match. Exact hits are ranked first.
   - No implementation bug found: FTS is not used as identity proof for the exact tier.

2. **Search file results expose canonical `path`**
   - Spec: `projectRelativePath` MUST NOT replace canonical path in persisted identities.
   - Code: SDK file results keep canonical `path` and add `projectRelativePath`. CLI compact JSON currently prints repository-relative `path` for documents (`graph-search.spec.ts` expects `doc.path` = `packages/core/docs/architecture.md`). That is CLI compact projection, not a change to stored identity.

No discrepancy found that would make search return non-canonical file identities from Code Graph itself.

## Test Coverage

- Symbol-model identity and range tests exist in code-graph unit/integration suites (file path normalization, selection ranges).
- Search tests assert canonical file paths on source-content hits and logical grouping.
- SDK tests assert `projectRelativePath` on declarations, hits, files, and documents.
- Qualified-name search tests listed under resolve-symbol-reference.

## Missing Tests

- Unified search result asserting `FileNode.path` remains workspace-prefixed after project-relative `--file` normalization (provider test checks occurrence counts, not canonical path on the result file).
- Document search result asserting `document.path` stays `root:...` while `projectRelativePath` is unprefixed (CLI compact output currently exposes repository-relative path).
- Search suppression using `selectionRange` is tested; search result round-trip of `projectRelativePath` on `SymbolNode` is covered mainly via SDK mocks.

## Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Consumed by change spec: `code-graph:graph-store` (in-change; not re-audited here). Search uses this vocabulary.

## Summary counts

- Requirements in spec: 24
- Search-relevant requirements audited: 8
- Implemented: 8
- Partial: 0
- Missing: 0
- Discrepancies: 0 material search-identity breaks (2 notes above)
- Missing tests: 3

---

# Partial: code-graph:staleness-detection

## Requirements Summary

Search-relevant requirements:

1. **Warn-not-block policy** — `graph search` SHALL warn when the graph is stale and SHALL NOT block; results come from current (possibly stale) data.
2. **Derivation mismatch policy** — read commands including `graph search` SHALL surface derivation-mismatch metadata when known and SHALL NOT treat a mismatched graph as fresh.
3. **Health orchestration** — hosts MUST NOT reimplement VCS/staleness/fingerprint assembly when `GetGraphHealth` is available.
4. **Bootstrap fallback** — graph search can run with synthetic config when `specd.yaml` is absent.
5. **Current-content and coverage freshness** — matching VCS ref does not imply fresh content; health exposes machine-readable reasons.
6. **Indexed resource freshness** — corpus-wide ranking/search MUST retain global stale/unknown diagnostics; validating returned hits cannot prove completeness.
7. **Staleness comparison** — stale / fresh / unknown; unknown MUST NOT be treated as stale.

Out of search-focus: index lock recovery, fingerprint construction details, VCS/filesystem scope evaluation internals, `graph stats` text layout.

Note: `GraphProviderStaleError` is storage-generation invalidation after `open()`, not VCS staleness. CLI graph-search exits 3 on `GRAPH_PROVIDER_STALE`. That is availability, distinct from warn-not-block VCS staleness.

## Implementation Status

| Requirement                  | Status                        | Evidence                                                                                                                                                                                                      |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn-not-block on search     | Implemented                   | CLI `graph search` calls `warnGraphStale` then `runGraphSearch`. Warnings go to stderr. Search still runs. `warnGraphStale` swallows health-probe errors so search remains authoritative.                     |
| Derivation mismatch surfaced | Implemented                   | `warnGraphStale` prints every `health.reasonCodes` entry, including `DERIVATION_MISMATCH`. Search is not blocked.                                                                                             |
| GetGraphHealth orchestration | Implemented                   | `warnGraphStale` uses `provider.getGraphHealth()` only. `isGraphStale` remains the comparison primitive inside health.                                                                                        |
| Warning text                 | Different from stats scenario | Search/impact/hotspots print `⚠ Graph health: <REASON>` (e.g. `VCS_REF_STALE`), not `⚠ Graph is stale (indexed at …)`. The stats-specific sentence is required for `graph stats` text output, not for search. |
| Unknown not treated as stale | Implemented                   | `isGraphStale` returns `null` when either ref is null. Health emits `VCS_REF_UNKNOWN` only when VCS is required and stale is null. Search still proceeds.                                                     |
| Corpus-wide diagnostics      | Implemented                   | Search does not clear or ignore global health; CLI warns from aggregate `reasonCodes` before querying.                                                                                                        |
| Bootstrap                    | Implemented                   | CLI search uses `resolveGraphCliContext`, which supports `--path` bootstrap.                                                                                                                                  |

`assertAvailable()` on search checks open state, index lock, and storage generation. It does **not** refuse VCS-stale graphs. That matches warn-not-block.

## Discrepancies

1. **Verify scenario for warn-not-block names only `graph stats`**
   - Spec requirement lists `graph search` as a warn-not-block command.
   - Verify scenario: “WHEN `graph stats` is executed”.
   - Implementation warns on search via the shared helper.
   - Spec/verify gap, not a search runtime failure.

2. **Search warning format vs stats warning format**
   - Stats spec text: `⚠ Graph is stale (indexed at <7-char-ref>, current: <7-char-ref>)`.
   - Search implementation: `⚠ Graph health: VCS_REF_STALE` (and other reason codes).
   - Spec-wrong possibility: search was later moved to structured health reasons.
   - Code-wrong possibility: search should still print the human stale sentence.
   - Requirement text for search is “SHALL warn”, which the health-reason lines satisfy.

No discrepancy found that would block search on VCS staleness or skip warnings when health reports `VCS_REF_STALE` / `DERIVATION_MISMATCH`.

## Test Coverage

- `isGraphStale` unit behavior; `get-graph-health.spec.ts` for stale/fresh/unknown and fingerprint mismatch.
- `graph-stats.spec.ts` covers stats warning text.
- `graph-why.spec.ts` asserts `Graph health:` stderr lines.
- CLI `graph-search.spec.ts` mocks a provider **without** `getGraphHealth`. `warnGraphStale` catches the failure, so search tests still pass without asserting a warning.

## Missing Tests

- `graph search` on a VCS-stale graph: stderr warning present **and** results still returned.
- `graph search` on derivation mismatch: `DERIVATION_MISMATCH` (or equivalent) surfaced, results still returned.
- `graph search` when `lastIndexedRef` is null: no false stale warning; results returned.
- CLI search test double that implements `getGraphHealth` so warning emission is observable.

## Spec Dependency Chain

- Depends on: `code-graph:graph-store`, `code-graph:indexer`, `code-graph:get-graph-health`, `code-graph:language-adapter`.
- Consumed by change spec: `code-graph:graph-store` (in-change). Search CLI consumes warn-not-block.

## Summary counts

- Requirements in spec: 15
- Search-relevant requirements audited: 7
- Implemented: 7
- Partial: 0
- Missing: 0
- Discrepancies: 2 (verify gap; warning-format note)
- Missing tests: 4

---

# Batch totals

| Spec                                | Audited reqs | Implemented | Partial | Discrepancies | Missing tests |
| ----------------------------------- | -----------: | ----------: | ------: | ------------: | ------------: |
| code-graph:composition              |            7 |           6 |       1 |             2 |             4 |
| code-graph:document-model           |            4 |           4 |       0 |             1 |             4 |
| code-graph:resolve-symbol-reference |            6 |           5 |       1 |             2 |             3 |
| code-graph:symbol-model             |            8 |           8 |       0 |             0 |             3 |
| code-graph:staleness-detection      |            7 |           7 |       0 |             2 |             4 |
| **Total**                           |       **32** |      **30** |   **2** |         **7** |        **18** |

Search still conforms on the main contracts: one `provider.search`, four categories including documents, canonical file/document identity, stored `qualified_name` exact lane, and warn-not-block staleness via `GetGraphHealth`. Remaining issues are the double availability check on exact-file search, document `filePattern` filtering, stale “member form” wording, and missing search-level tests for documents and staleness warnings.

# Partial compliance audit: SDK host / provider / config dependency specs

- Change: `graph-search-file-source-perf`
- Scope of this partial: graph-search-relevant requirements of dependency specs that are **not** in the change
- Specs audited (loaded with `specs show`, including `--artifact verify`):
  - `sdk:host-context`
  - `sdk:with-open-graph-provider`
  - `core:config`
- Related change spec (context only): `sdk:run-graph-search` (`no-op` delta)
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T07:46:43.334Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js specs show …`, `graph search`, `graph impact`, then targeted reads of implementation and tests
- Audit stance: neither spec nor code is assumed correct. This change did not modify SDK host/provider modules or `core:config`. File-search work lives in Code Graph. Remaining gaps below are pre-existing unless marked otherwise.

## Execution path used for this audit

```
specd graph search
  -> reject --config + --path
  -> resolveGraphCliContext
       --config: resolveCliContext -> openSpecdHost({ configPath })   [forced file]
       discovered specd.yaml: resolveCliContext() -> openSpecdHost()  [cwd discovery]
       --path or no config: createBootstrapGraphConfig(vcsRoot)      [bootstrap]
  -> withProvider(config, …, { kernel })
       -> createGraphHostContext(config, kernel)
            configured: reuse kernel; createGraphProvider = () => createCodeGraphProvider(config)
            bootstrap (kernel null): createSdkContext(config, { kernel: buildCliKernelOptions() })
       -> withOpenGraphProvider(ctx, fn)
  -> createGraphHostContext(config, kernel) again
  -> runGraphSearch(hostContext, { …, provider })   [caller-owned provider]
       -> ctx.kernel.project.getConfig.execute()
       -> provider.search(...)
       -> project paths; files/documents copy indexed projectRelativePath
```

SDK-only callers that omit `input.provider` take the transient path:

```
runGraphSearch(ctx, { query })
  -> withOpenGraphProvider(ctx, executeWithProvider)
       -> ctx.createGraphProvider(); open(); search; close
```

`graph impact --symbol runGraphSearch --direction dependencies` is CRITICAL (5 direct deps), including `SdkHostContext` and `withOpenGraphProvider`. `graph impact --spec sdk:host-context --direction dependents` lists `run-graph-search.ts`, `with-open-graph-provider.ts`, `search.ts`, `resolve-graph-cli-context.ts`, `host-context.ts`, and `with-provider.ts`.

---

# Partial: sdk:host-context

## Requirements Summary

`SdkHostContext` is `{ kernel, createGraphProvider }` with no duplicated config; config reads go through `kernel.project.getConfig.execute()`. `createSdkContext` awaits `createKernel` and closes the provider factory over the same config. `openSpecdHost` supports forced `configPath`, discovery `startDir`/`cwd`, rejects mixed inputs, keeps warnings on `config`, and optionally bootstraps a synthetic graph host. Host bootstrap must not write config files.

Graph search uses this spec as follows:

| Requirement              | Search usage                                                                                                                                                                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | `runGraphSearch(ctx, …)` reads `ctx.kernel.project.getConfig.execute()`. CLI builds `SdkHostContext` via `createGraphHostContext`.                                                                                                                                                      |
| createSdkContext         | Bootstrap CLI search (`kernel === null`) and any SDK host that already has a `SpecdConfig`. Configured CLI search reuses the kernel from `openSpecdHost` instead of calling `createSdkContext` again.                                                                                   |
| openSpecdHost            | Configured CLI search: `resolveCliContext` calls `openSpecdHost` with optional `configPath` from `--config`. Discovery uses cwd. `--path` does **not** call `openSpecdHost`; CLI bootstrap is owned by `resolveGraphCliContext`. CLI search does **not** pass `allowBootstrapFallback`. |
| Config mutation boundary | Search/host bootstrap only load or synthesize config.                                                                                                                                                                                                                                   |

All four requirements are in scope for graph search.

## Implementation Status

| Requirement              | Status    | Evidence                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied | `packages/sdk/src/composition/host-context.ts` exposes only `kernel` and `createGraphProvider`. `runGraphSearch` (`run-graph-search.ts:217`) reads config via `ctx.kernel.project.getConfig.execute()`. Factory is synchronous and returns a new `createCodeGraphProvider(...)` instance per call. CLI configured `createGraphHostContext` returns the same two-field shape.                    |
| createSdkContext         | Satisfied | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Same `config` reference is closed over. Omitted `options?.graph` forwards `undefined`, preserving default `@specd/code-graph` composition. Bootstrap search uses this path when `kernel` is null.                                                      |
| openSpecdHost            | Satisfied | Rejects mixed `configPath`+`startDir` before loader creation. Forced path vs `startDir` vs cwd. Warnings stay on `config`. `allowBootstrapFallback` builds synthetic graph config only when discovery fails, the flag is true, and `configPath` is absent. Explicit `configPath` rethrows. Configured CLI search uses this through `resolveCliContext`; `--config` maps to forced `configPath`. |
| Config mutation boundary | Satisfied | No write APIs on `SdkHostContext`. `host-context.ts` does not import `createConfigWriter` or call `initProject` / `addPlugin` / `removePlugin`.                                                                                                                                                                                                                                                 |

Configured CLI search:

- `--config` → `resolveGraphCliContext({ configPath })` → `resolveCliContext({ configPath })` → `openSpecdHost({ configPath, options.kernel })`.
- `withProvider(..., { kernel })` reuses that kernel.
- Search callback builds `hostContext` with `createGraphHostContext(config, kernel)`, which reuses the same kernel and binds `createCodeGraphProvider(config)`.

Bootstrap CLI search (`--path` or no discovered config):

- `resolveGraphCliContext` returns `kernel: null` and synthetic config from `createBootstrapGraphConfig`.
- `createGraphHostContext(config, null)` calls `createSdkContext`.
- Search does not use `openSpecdHost({ allowBootstrapFallback: true })`. That SDK flag remains available for other hosts.

`runGraphSearch` still consumes `SdkHostContext` after the file-search change. File `range`/`snippet` forwarding does not change host bootstrap.

## Discrepancies

1. **File and document `projectRelativePath` are copied from the indexed node (pre-existing; config is still read)**
   - Spec: config reads go through `kernel.project.getConfig.execute()`. `runGraphSearch` does that.
   - Symbol projection still uses `toProjectRelativePath(config, …)` when the indexed field is missing, and always for logical-target / public-binding surfaces.
   - File entries set `projectRelativePath: item.file.projectRelativePath` (`run-graph-search.ts:377`). Document entries do the same (`:408`). Neither recomputes from current `workspaces[].codeRoot`.
   - Possible readings: denormalized index fields (ADR-0028) are the intended source of truth after indexing; or query-time projection should recompute from current config. This change’s design lists “recompute `projectRelativePath` at query time” as an out-of-scope follow-up.
   - Not introduced by this change.

2. **Mixed `openSpecdHost` inputs throw generic `Error` (pre-existing, not search-specific)**
   - Implementation: `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
   - Spec requires rejection and an error that tells the caller to choose one mode; it does not name an error class. The message does tell the caller to choose.
   - Graph search never calls `openSpecdHost` with mixed inputs. CLI rejects `--config`+`--path` earlier with `CliValidationError`.

3. **Bootstrap search constructs `SdkHostContext` twice (observation, not a shape break)**
   - `withProvider` calls `createGraphHostContext(config, kernel)`.
   - The search callback calls `createGraphHostContext` again before `runGraphSearch`.
   - Configured mode reuses the same kernel both times. Bootstrap mode (`kernel === null`) calls `createSdkContext` twice, producing two kernels over the same synthetic config object. Projection still reads config through the second context’s kernel.
   - Spec does not forbid multiple contexts. Search still satisfies the shape and config-read rules.

No host-context break was found from LF/CRLF line indexing or 512-row candidate pages.

## Test Coverage

| Requirement / scenario                                    | Coverage                                                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same config to kernel and provider factory                | `packages/sdk/test/composition/host-context.spec.ts` — `passes the same config to createKernel and createCodeGraphProvider`                                                            |
| Graph options forwarded                                   | Same file — `forwards graph composition options into createGraphProvider`                                                                                                              |
| Fresh provider per call                                   | Same file — `returns a new provider on each createGraphProvider call`                                                                                                                  |
| Discovery from cwd                                        | Same file — `loads config via discovery when configPath is omitted`                                                                                                                    |
| Forced `configPath`                                       | Same file — `uses forced configPath when provided`                                                                                                                                     |
| Explicit `startDir`                                       | Same file — `uses discovery mode from an explicit startDir when provided`                                                                                                              |
| Mixed inputs rejected                                     | Same file — `rejects mixed configPath and startDir inputs before loader creation`                                                                                                      |
| Warnings stay on config; no top-level warnings            | Same file                                                                                                                                                                              |
| SDK composition options forwarded through `openSpecdHost` | Same file                                                                                                                                                                              |
| Bootstrap fallback when enabled                           | Same file — `uses a synthetic graph host only when discovery fallback is enabled`                                                                                                      |
| Search reads kernel config                                | `packages/sdk/test/orchestration/run-graph-search.spec.ts` — `createSearchHost` wires `GetConfig(config)`                                                                              |
| CLI `--config` / `--path` forwarded to context resolution | `packages/cli/test/commands/graph-search.spec.ts` — `passes explicit config and bootstrap paths to context resolution`                                                                 |
| CLI configured kernel reuse into search host              | Search tests mock `resolveGraphCliContext` with a kernel whose `getConfig.execute` returns the fixture config. They do not assert `createGraphHostContext` skipped `createSdkContext`. |

## Missing Tests

- `SdkHostContext` returned by `createSdkContext` has no top-level `config` field (verify scenario: “Context exposes kernel and provider factory only”). Current tests check kernel identity and factory calls, not absence of `config`.
- `createSdkContext` must be awaited (implicit in current tests; no explicit un-awaited misuse check).
- `openSpecdHost({ configPath, allowBootstrapFallback: true })` never synthesizes a fallback when the explicit file fails.
- Discovery fallback omitted or `false` still propagates `ConfigNotFoundError`.
- Fallback with no resolvable VCS root preserves the normal error.
- Host context exposes no `initProject` / `addPlugin` / `removePlugin`.
- CLI `createGraphHostContext`: configured path reuses the provided kernel; bootstrap path calls `createSdkContext`. No unit test file covers this helper (`graph` CLI tests do not mention `createGraphHostContext`).
- Bootstrap `graph search` creates a kernel through `createSdkContext` when `kernel` is null.

## Spec Dependency Chain

- Depends on `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec for host context, kernel, and provider access.
- `sdk:with-open-graph-provider` depends on this spec for `createGraphProvider`.
- Configured graph search reaches this spec through `openSpecdHost` / `createSdkContext`. Bootstrap search reaches `createSdkContext` after CLI synthesizes config.
- Unchanged by this performance change.

## Summary counts

| Metric                       | Count          |
| ---------------------------- | -------------- |
| Requirements in spec         | 4              |
| In scope for graph search    | 4              |
| Satisfied                    | 4              |
| Partial                      | 0              |
| Out of scope                 | 0              |
| Discrepancies / observations | 3 pre-existing |
| Introduced by this change    | 0              |

---

# Partial: sdk:with-open-graph-provider

## Requirements Summary

`withOpenGraphProvider(ctx, fn, options?)` creates a provider from `SdkHostContext.createGraphProvider()`, optionally runs `beforeOpen`, calls parameterless `open()`, runs `fn`, closes, then `afterClose`. Optional `recoverOpenFailure` closes first and retries open at most once. Errors from `fn` must not be masked by close. The helper must not call `process.exit()`.

Graph search uses this helper on both host paths:

- CLI: `withProvider` → `withOpenGraphProvider` → callback calls `runGraphSearch(..., { provider })`. The CLI-opened provider is caller-owned from the SDK’s point of view.
- SDK without caller provider: `runGraphSearch` → `withOpenGraphProvider(ctx, executeWithProvider)` (transient).
- SDK with caller provider: helper is skipped inside `runGraphSearch`; the caller already opened the provider.

All four requirements are in scope because search always depends on this lifecycle, either inside `runGraphSearch` or in the CLI wrapper that then passes the open provider.

## Implementation Status

| Requirement                     | Status    | Evidence                                                                                                                                                                                                                                                     |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| withOpenGraphProvider signature | Satisfied | `with-open-graph-provider.ts` creates via `ctx.createGraphProvider()`, runs `beforeOpen`, parameterless `open()`, `fn`, close, `afterClose`. Recovery: close, invoke callback once with the closed provider and original error, retry `open()` once if true. |
| Error propagation               | Satisfied | `fn` throw closes with suppressed close errors and rethrows the callback error. Initial open failure closes; recovery/retry failure is terminal; `afterClose` still runs. No implicit retry. No `process.exit()`.                                            |
| No process exit side effects    | Satisfied | Helper never calls `process.exit`. Test `does not call process.exit`. `search.ts` has no `process.exit`.                                                                                                                                                     |
| Optional beforeOpen hook        | Satisfied | `beforeOpen` runs after creation and before `open()`. CLI search does not pass `beforeOpen`; that is allowed. `withProvider` forwards `beforeOpen` when present.                                                                                             |

Transient vs caller-owned (`run-graph-search.ts:587-591`):

```
if (input.provider !== undefined) {
  return executeWithProvider(input.provider)
}
return withOpenGraphProvider(ctx, executeWithProvider)
```

CLI `graph search` always supplies the provider opened by `withProvider` (`search.ts:286-303`), so file search runs on that opened provider and `runGraphSearch` does not close it. `withOpenGraphProvider` closes after the CLI callback returns.

The Code Graph page-size and line-index change does not alter this lifecycle.

## Discrepancies

None found against this spec on the current search path.

Notes that are not search-path breaks:

- `afterClose` runs after `provider.close()` is attempted, including when close fails. Spec: `afterClose` runs after the helper attempted close. Implementation matches.
- If `recoverOpenFailure` is set and the pre-recovery `close()` fails, the helper skips recovery and rethrows the original open error (`closeBeforeRecovery` returns false). Spec says close is attempted before optional recovery. Search CLI does not pass recovery.

## Test Coverage

| Requirement / scenario                                                                | Coverage                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Open before callback, close after                                                     | `packages/sdk/test/composition/with-open-graph-provider.spec.ts` — `opens before fn and closes after success` |
| `beforeOpen` ordering                                                                 | Same file — `invokes beforeOpen before open`                                                                  |
| Close after `fn` throw; original error preserved if close fails                       | Same file                                                                                                     |
| Open failure cleanup with/without `beforeOpen`; `afterClose`                          | Same file                                                                                                     |
| Recovery retry once; decline preserves original error; failed recovery/retry terminal | Same file                                                                                                     |
| No `process.exit`                                                                     | Same file                                                                                                     |
| CLI `withProvider` delegates here                                                     | `packages/cli/test/commands/graph-cli-context.spec.ts` — `withProvider delegates to withOpenGraphProvider`    |
| `runGraphSearch` transient open/close                                                 | `run-graph-search.spec.ts` — `opens and closes transient provider when provider is not passed`                |
| Caller-owned provider not closed                                                      | Same file — `does not close caller-owned open provider`                                                       |

## Missing Tests

- CLI `graph search` integration that the provider opened by `withProvider` is the same instance passed to `runGraphSearch`. Current search tests mock `withProvider` and invoke the callback with a mock provider; they assert `provider.search` was called, not lifecycle identity.
- CLI `graph search` does not assert that `runGraphSearch` left the provider open until `withProvider` finished (caller-owned path). SDK unit tests cover the SDK half.
- Search during `recoverOpenFailure` (CLI search does not pass recovery; optional).

Coverage of the helper itself is strong. Search-path wiring tests are thinner because CLI tests mock `withProvider`.

## Spec Dependency Chain

- Depends on `sdk:host-context` and `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec for transient provider lifecycle.
- CLI graph commands depend on this spec through `withProvider`.
- Unchanged by this performance change.

## Summary counts

| Metric                    | Count |
| ------------------------- | ----- |
| Requirements in spec      | 4     |
| In scope for graph search | 4     |
| Satisfied                 | 4     |
| Partial                   | 0     |
| Out of scope              | 0     |
| Discrepancies             | 0     |
| Introduced by this change | 0     |

---

# Partial: core:config

## Requirements Summary

`specd.yaml` is the project configuration source: discovery/`--config`, workspaces and `codeRoot`, graph include/exclude/test/ignore/size settings, project-relative graph paths, derived `specdPath` directories, and startup validation. Many other sections (privacy, schema, plugins, context compilation, approvals, storage writers) are not used by graph search query execution.

Graph search uses:

| Requirement                           | Search usage                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Configured search loads `specd.yaml` via discovery or `--config`. `--config` remains a file entrypoint. `--path` is graph bootstrap, not a config file. The spec allows command families to define bootstrap without loading project config; `--config` still means forced-file bootstrap, never a repository root selector. |
| Workspaces                            | Path projection uses `config.projectRoot` and `workspaces[].codeRoot`. Bootstrap synthesizes one `default` workspace with `codeRoot` at the VCS root. `--workspace` filters by workspace name.                                                                                                                               |
| Workspace-level graph configuration   | Search does not re-read these keys. It consumes indexed `FileNode.category` (`source`/`test`/`ignored`) produced from those settings, then applies `--include-tests` / `--include-ignored` / `--all` / `--category`.                                                                                                         |
| Project-relative graph path semantics | Search results expose `projectRelativePath`. SDK `toProjectRelativePath` uses project root + workspace `codeRoot`. File and document hits currently copy the indexed field. Graph pattern keys themselves are index-time.                                                                                                    |
| Config path and derived directories   | Graph store location is derived from loaded config / bootstrap `projectRoot` (`.specd/graph` under the synthetic or real project root). Search opens that store through the provider; it does not invent a second config root.                                                                                               |
| Startup validation                    | Invalid config fails during `openSpecdHost` / `resolveCliContext` before provider search. Search maps context resolution failure to exit 1.                                                                                                                                                                                  |
| Project-level graph configuration     | Same as workspace graph config: categorization is an index-time product consumed at search time. `--files` searches persisted indexed content, not live files.                                                                                                                                                               |
| Graph file size limit                 | Determines which files were indexed and therefore searchable. Search itself does not apply `maxFileBytes`.                                                                                                                                                                                                                   |

Out of scope for this search-focused pass: Privacy settings, Environment variable overrides, Forced actor provider, Local config override, Cascade identity and removal model, Schema reference, Invalidation policy configuration, Workspace names and context patterns, Storage configuration, Named storage adapters, Template variables, Schema plugins, Schema overrides, Context spec selection, Context mode, Project context instructions, Approvals, Logging configuration, LLM optimization, Plugin declarations, Config writer port, Legacy configuration warnings.

## Implementation Status

| Requirement                           | Status                                                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Satisfied for search                                                                 | `--config` → `resolveCliContext({ configPath })` → `openSpecdHost({ configPath })` → loader forced mode. No `--config`/`--path`: `resolveConfigPath()` then discovery via `openSpecdHost()`. `--path` bypasses discovery and builds bootstrap config from the VCS root. `--config` is never treated as a repository root. `--config` and `--path` together fail with `'--config and --path are mutually exclusive'`. |
| Workspaces                            | Satisfied                                                                            | `SpecdConfig.workspaces` is the projection source for `toProjectRelativePath`. Bootstrap config always includes `default` with `codeRoot: vcsRoot` (`bootstrap-graph-config.ts`). Search `--workspace` is forwarded to Code Graph.                                                                                                                                                                                   |
| Workspace-level graph configuration   | Satisfied as an index-time dependency                                                | Search filters on stored file category. Category flags do not re-walk gitignore or `graph.testPaths` at query time.                                                                                                                                                                                                                                                                                                  |
| Project-relative graph path semantics | Satisfied for symbol/config projection; file and document hits rely on indexed paths | `toProjectRelativePath` implements `relative(projectRoot, join(codeRoot, path))`. File results copy `item.file.projectRelativePath`. Document results copy `item.document.projectRelativePath`.                                                                                                                                                                                                                      |
| Config path and derived directories   | Satisfied indirectly                                                                 | Provider composition uses resolved config. Bootstrap sets `configPath` to `<projectRoot>/.specd/config`. Search does not load a second config file.                                                                                                                                                                                                                                                                  |
| Startup validation                    | Satisfied on the configured path                                                     | Loader/kernel construction happens before `withProvider`. Search catches context errors and exits 1.                                                                                                                                                                                                                                                                                                                 |
| Project-level graph configuration     | Satisfied as an index-time dependency                                                | `SearchCodeGraph.searchFiles` verifies candidates against `candidate.file.content ?? ''`. `search-code-graph.ts` has no `readFile` / `readFileSync`.                                                                                                                                                                                                                                                                 |
| Graph file size limit                 | Satisfied as an index-time dependency                                                | No search-time size check. Unindexed oversized files cannot appear in file search.                                                                                                                                                                                                                                                                                                                                   |

`--config` / `--path` bootstrap detail:

1. `search.ts` declares `--config <path>` (“path to specd.yaml”) and `--path <path>` (“repository root for bootstrap mode”).
2. Both together: `cliError('--config and --path are mutually exclusive')`. `resolveGraphCliContext` repeats the same check.
3. `--config` only: configured mode, forced file, kernel from `openSpecdHost`.
4. `--path` only: bootstrap mode, `createBootstrapGraphConfig({ projectRoot: vcsRoot, vcsRoot })`, `configFilePath: null`.
5. Neither: discover config; if none, bootstrap from `process.cwd()`.

The file-search change still uses persisted indexed content and UTF-16 offsets. It does not change how config is loaded or how workspace roots are interpreted.

## Discrepancies

1. **Query-time file/document path projection vs current workspace `codeRoot` (pre-existing observation)**
   - Spec: the project-relative path of a file is its path from the project root; for `<codeRoot>/<rel>` it is that path relative to the project root.
   - Search file/document projection copies the indexed `projectRelativePath`. If config `codeRoot` changed after indexing without reindex, those hits could disagree with a fresh projection. Symbol hits can still recompute when the indexed field is missing.
   - Possible readings: denormalized index field is the intended source of truth after ADR-0028; or `sdk:run-graph-search` still requires query-time config projection for files. This change’s design leaves query-time recomputation out of scope.
   - Not introduced by this change.

2. **Graph search bootstrap vs default discovery failure (authorized, pre-existing)**
   - Default `core:config` discovery exits with an error when no config is found before or at the VCS root.
   - The same requirement allows command families to define bootstrap without loading project config. Graph search uses that clause via `resolveGraphCliContext`. `--config` remains a file entrypoint. `--path` selects bootstrap explicitly.
   - This is authorized specialization, not a silent override of `--config` meaning.

No config-contract break was found from requesting 512-row FTS pages or from `LineIndex`.

## Test Coverage

| Requirement                                | Coverage                                                                                                                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--config` / `--path` forwarded            | `graph-search.spec.ts` — `passes explicit config and bootstrap paths to context resolution`                                                                                                                                             |
| `--config` forced vs discovery             | `graph-cli-context.spec.ts` — explicit config and discovered config resolve without bootstrap VCS validation                                                                                                                            |
| Bootstrap from `--path` / VCS root         | Same file — `creates bootstrap context with a resolved VCS root`                                                                                                                                                                        |
| Bootstrap outside VCS fails                | Same file — `rejects no-config bootstrap outside VCS`                                                                                                                                                                                   |
| Workspace path projection                  | `run-graph-search.spec.ts` — `projects canonical paths to projectRelativePath across symbols, files, and documents` (file/document mocks already contain `projectRelativePath`; symbol surfaces are recomputed from fixture `codeRoot`) |
| Category filters from indexed categories   | `graph-search.spec.ts` — `--category`, `--include-tests`, `--include-ignored`, `--all`                                                                                                                                                  |
| Persisted content, not live files          | `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` (file search uses store content)                                                                                                                             |
| Config loader discovery / `--config` rules | Core config tests exist project-wide; not re-executed in this read-only pass                                                                                                                                                            |

## Missing Tests

- `graph search --config` + `--path` together is rejected. Implementation checks this in `search.ts` and `resolveGraphCliContext`; `graph-search.spec.ts` has no mutual-exclusion assertion (impact/hotspots/stats tests do).
- File-result `projectRelativePath` recomputed from current `workspaces[].codeRoot` when the indexed field is absent or stale.
- Bootstrap `graph search` projects paths with synthetic `default` workspace `codeRoot` at the VCS root.
- Search after `codeRoot` change without reindex (documents whether indexed or live config wins).
- Configured search with invalid `specd.yaml` fails before provider open.
- Search `--workspace` against a non-default workspace `codeRoot` at the CLI integration level.
- `graph search --config` actually loads that file through `openSpecdHost` forced mode (current CLI test only asserts the path is forwarded to the mocked resolver).

## Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`.
- `sdk:host-context` uses config loading (`createDefaultConfigLoader`) and `SpecdConfig`.
- `sdk:run-graph-search` depends on `core:config` for project configuration and workspace code roots.
- CLI graph search depends on `core:config` for `--config` meaning, discovery, and bootstrap vs configured mode.
- File-search line endings do not depend on config keys; config still governs which files exist in the graph and how their paths are named.

## Summary counts

| Metric                       | Count          |
| ---------------------------- | -------------- |
| Requirements in spec         | 30             |
| In scope for graph search    | 8              |
| Satisfied                    | 8              |
| Partial                      | 0              |
| Out of scope                 | 22             |
| Discrepancies / observations | 2 pre-existing |
| Introduced by this change    | 0              |

---

## Cross-cutting findings for this change

1. **Graph search still uses host context as specified.** Configured search loads config through `openSpecdHost`. Bootstrap search builds a synthetic `SpecdConfig` and a kernel through `createSdkContext`. `runGraphSearch` reads config through `ctx.kernel.project.getConfig.execute()` and never stores a duplicate config on `SdkHostContext`.

2. **Transient vs caller-owned provider is implemented and SDK-tested.** Omitting `input.provider` opens and closes through `withOpenGraphProvider`. CLI search opens the provider in `withProvider` and passes it as caller-owned, so the SDK does not close it. The CLI helper still closes after the callback.

3. **`--config` remains a file entrypoint; `--path` is bootstrap.** Mixed flags are rejected. `--config` does not select a repository root. No-config graph search uses the command-family bootstrap clause in `core:config`.

4. **No SDK host/provider or config implementation was changed by this performance work.** Remaining gaps are pre-existing: file/document `projectRelativePath` copied from the index, missing host-context fallback/negative tests, missing `createGraphHostContext` tests, and missing `graph search --config`+`--path` CLI assertion.

5. **Persisted-content rule still holds.** File search verifies FTS candidates against `FileNode.content` and does not read live files, which keeps search aligned with indexed graph configuration rather than the working tree.

## Aggregate counts (this partial)

| Spec                           | Requirements | In scope | Satisfied | Partial | Out of scope | Discrepancies / observations | Introduced by change |
| ------------------------------ | ------------ | -------- | --------- | ------- | ------------ | ---------------------------- | -------------------- |
| `sdk:host-context`             | 4            | 4        | 4         | 0       | 0            | 3                            | 0                    |
| `sdk:with-open-graph-provider` | 4            | 4        | 4         | 0       | 0            | 0                            | 0                    |
| `core:config`                  | 30           | 8        | 8         | 0       | 22           | 2                            | 0                    |
| **Total**                      | **38**       | **16**   | **16**    | **0**   | **22**       | **5**                        | **0**                |

Verdict for this partial: the current graph search implementation still satisfies the in-scope dependency contracts of these three specs after the file-search performance change. Host-context bootstrap, transient vs caller-owned providers, and `--config`/`--path` wiring remain intact. Remaining issues are pre-existing observations and test gaps, not regressions from line indexing or 512-row candidate pages.

# Partial compliance audit: global specs

- **Change:** `graph-search-file-source-perf`
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Mode:** change-scoped global-spec audit
- **Merged change specs:** `cli:graph-search`, `sdk:run-graph-search`, `code-graph:graph-store` via `changes spec-preview`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Working tree:** implementation and docs for this change are uncommitted. Graph queries were used for discovery; source, tests, and docs were then read from the working tree.
- **Skipped:** `default:_global/commits` (excluded from context)
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.
- **User decision already recorded for this change:** lone CR stays as currently implemented. The contradiction with `default:_global/cross-platform` is still recorded below.

---

## Consistency question: lone CR vs `_global/cross-platform`

This is the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**`default:_global/testing` — Requirement: Tests verify the cross-platform contract**

> tests MUST also verify the production rules defined by `_global/cross-platform`. Code that handles paths, names reaching disk, line endings, external processes, permissions, or file replacement MUST have tests that exercise the platform-specific branch

**Merged `cli:graph-search` — Requirement: Source line endings**

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting.

Verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

`sdk:run-graph-search` forwards Code Graph file-match ranges unchanged. `code-graph:graph-store` persists full file content and does not define a separate line-break rule. The line-model contradiction therefore sits between the global cross-platform spec and `cli:graph-search` plus `LineIndex`.

### Evidence from `LineIndex` / `createLineIndex`

Graph search resolved `createLineIndex` at `packages/code-graph/src/application/use-cases/search-code-graph.ts:561` and `LineIndex` at line 538. Direct caller: `findSourceMatches` at line 650.

JSDoc on `LineIndex`: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Line-start construction treats only `\n` (char code 10) as a break:

```561:566:packages/code-graph/src/application/use-cases/search-code-graph.ts
function createLineIndex(content: string): LineIndex {
  const lineStarts: number[] = [0]
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) {
      lineStarts.push(i + 1)
    }
  }
```

Column mapping decrements when the previous code unit is `\r` (char code 13), including a lone CR immediately before the offset:

```589:593:packages/code-graph/src/application/use-cases/search-code-graph.ts
    const lineStart = lineStarts[lineIndex] ?? 0
    let column = pos - lineStart
    if (pos > lineStart && content.charCodeAt(pos - 1) === 13) {
      column -= 1
    }
```

Snippet splitting keeps a lone CR inside the line. A new line starts only after `\n`; a CRLF pair drops both terminator characters. JSDoc says splitting matches `content.split(/\r?\n/)`.

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1099–1125

Indexed source originates from disk (`contentBuffer.toString('utf-8')` in `index-code-graph.ts`). Search later parses that persisted text. Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` rewrites both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

### Interpretation A — global cross-platform spec is the governing rule

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say only “LF and CRLF as equivalent line breaks” also omit lone-CR equivalence.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity, and requires tests to verify `_global/cross-platform` line-ending rules.
- Classic Mac / some Windows tools emit lone CR. A checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `offsetsToRange` / `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges.
- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer status

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                              |
| -------------------------------------------------- | ------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent          |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                  |
| `createLineIndex` / `LineIndex`                    | No — only `\n` pushes a new line start                  |
| Tests / docs for this change                       | No — tests assert line 1; docs mention LF and CRLF only |

**User decision for this change:** lone CR stays as currently implemented. This finding remains open as a spec-consistency issue. Possible later resolutions, without treating either side as automatically wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

# Partial: default:\_global/architecture

## Requirements Summary

- Packages with business logic use `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain is pure (no I/O).
- Application talks to the outside world only through ports.
- Rich entities enforce invariants; value objects expose behaviour, not structure.
- Ports with shared construction are abstract classes; all port methods are explicit methods.
- Stateless domain services are exported functions.
- Manual dependency injection; no IoC container.
- Optional `composition/` is the only layer that imports infrastructure.
- YAML validated at the infrastructure boundary.
- Adapter packages (`cli`, `mcp`, `plugin-*`) contain no business logic.
- One-way package DAG; CLI/MCP hosts import `@specd/sdk`.
- CLI MAY depend on `@specd/guide` as a delivery adapter.
- Curated public barrels; no concrete adapters on `"."`.

## Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Edits stay in `code-graph` application use case, CLI adapter, tests, and docs. No new layer introduced. `code-graph` already has `domain` / `application` / `infrastructure`.                                                                                                                                                             |
| Domain layer is pure                                | N/A / unchanged             | No domain production files modified. `GraphStore` remains a domain port.                                                                                                                                                                                                                                                                  |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. File header imports `GraphStore` from `../../domain/ports/graph-store.js`. `graph impact --file code-graph:src/application/use-cases/search-code-graph.ts --direction dependencies` shows domain ports/value objects/services. New `LineIndex` is a private application helper. |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                                                                                                                        |
| Value objects expose behaviour                      | N/A                         | No VO production changes. `LineIndex` is not a domain VO.                                                                                                                                                                                                                                                                                 |
| Ports with shared construction are abstract classes | Unchanged / already true    | `export abstract class GraphStore` in `packages/code-graph/src/domain/ports/graph-store.ts`.                                                                                                                                                                                                                                              |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` is an application helper, not a domain service.                                                                                                                                                                                                                                                                         |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`. CLI still calls `runGraphSearch` from `@specd/sdk`.                                                                                                                                                                                                                            |
| Composition layer                                   | N/A                         | Composition files unchanged.                                                                                                                                                                                                                                                                                                              |
| YAML validated at infrastructure boundary           | N/A                         | No YAML I/O in this change.                                                                                                                                                                                                                                                                                                               |
| Adapter packages contain no business logic          | Implemented                 | CLI `search.ts` still resolves context, calls `runGraphSearch` once, and projects compact output. Ranking, line indexing, and candidate paging remain in Code Graph. SDK `runGraphSearch` still forwards provider results and projects paths.                                                                                             |
| No circular package dependencies                    | Implemented                 | No `package.json` dependency edits. `packages/cli/package.json` declares `@specd/sdk` and does not declare `@specd/core` or `@specd/code-graph`. `packages/sdk/package.json` depends on `@specd/code-graph` and `@specd/core`.                                                                                                            |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                                                                                                                                |
| Curated public package entry points                 | Implemented                 | New helpers (`LineIndex`, `createLineIndex`, `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE`) are module-private. Public barrels unchanged.                                                                                                                                                                                                          |

## Discrepancies

None found in the change implementation against architecture requirements.

## Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`, which extends `GraphStore`. SDK tests now construct a typed `CodeGraphProvider` and `SdkHostContext` rather than importing infrastructure adapters.

## Missing Tests

- No architecture-specific tests are required for this performance/line-index/docs change.
- Existing layer-boundary lint remains the enforcement path (`_global/eslint`). This audit did not re-run lint.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- Change spec `code-graph:graph-store` depends on `default:_global/architecture`.
- Change specs `cli:graph-search` and `sdk:run-graph-search` do not list architecture directly; they reach it through Code Graph composition/store and project context.
- Downstream of this audit: architecture constrains `code-graph:graph-store` (abstract port) and CLI/SDK host import policy.

## Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 7
- N/A to this change: 7
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/conventions

## Requirements Summary

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). No `@ts-ignore` / `@ts-expect-error` without a co-located comment.
- ESM / `NodeNext`. Named exports only. `kebab-case.ts` source files; tests in mirrored `test/` as `.spec.ts`.
- No `any`; use `unknown` at boundaries.
- Explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

## Implementation Status

| Requirement                               | Status                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict mode                    | Implemented                                                   | `tsconfig.base.json` has `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. `packages/code-graph/tsconfig.json` and `packages/sdk/tsconfig.json` extend it. New `createLineIndex` guards `lineStarts[mid]` / `lineStarts[k]`. No `@ts-ignore` in the changed use-case file.                                                                                                                                                               |
| ESM only                                  | Implemented                                                   | `@specd/code-graph`, `@specd/cli`, and `@specd/sdk` have `"type": "module"`. New imports keep `.js` suffixes.                                                                                                                                                                                                                                                                                                                                              |
| Named exports only                        | Implemented                                                   | New symbols are private. Existing exports remain named.                                                                                                                                                                                                                                                                                                                                                                                                    |
| File naming                               | Implemented                                                   | `search-code-graph.ts`, `search-code-graph.spec.ts`, `run-graph-search.spec.ts`, `graph-search.spec.ts` follow kebab-case / mirrored `test/`.                                                                                                                                                                                                                                                                                                              |
| No `any`                                  | Implemented in change-touched production and SDK search tests | Graph/file search of changed production files found no `: any` / `as any`. `packages/sdk/test/orchestration/run-graph-search.spec.ts` contains neither `as any` nor `as unknown as`. ESLint turns `no-explicit-any` off for `packages/*/test/**/*.ts`, so lint would not catch test `any`; the SDK search test file is clean by inspection. Other SDK test files still contain `as any` / `as unknown as`; those files are outside this change’s edit set. |
| Explicit return types on public functions | Implemented                                                   | `SearchCodeGraph.execute` / `searchFiles` already annotated. New private helpers also have explicit return types.                                                                                                                                                                                                                                                                                                                                          |
| Error types                               | N/A                                                           | No new errors.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Underscore backing fields                 | Unchanged                                                     | No new getter-backed fields.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Lazy loading — metadata before content    | Implemented / consistent                                      | File search still uses persisted `FileNode.content` from the store. `--snippet` remains opt-in. Change does not add speculative live-file reads. Compact CLI file matches still expose matched `text`, which is the existing search contract.                                                                                                                                                                                                              |
| Immutability preference                   | Implemented                                                   | New types use `readonly` arrays (`readonly string[]`, `SourceRange` fields).                                                                                                                                                                                                                                                                                                                                                                               |

## Discrepancies

None found in the changed production code or in `run-graph-search.spec.ts` for the `any` ban.

Observation, not scored as a change regression: other SDK orchestration tests still use `as any` / `as unknown as`. ESLint exempts test files from `no-explicit-any`.

## Test Coverage

Conventions are mostly compile/lint enforced. The rewritten SDK search tests use typed fixtures (`satisfies CodeGraphProvider`, complete `SpecdConfig`, typed `Kernel`).

## Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.
- This audit did not re-run `pnpm typecheck` or `pnpm lint`.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`, plus a link to `default:_global/error-handling-conventions`.
- `default:_global/eslint` and `default:_global/docs` depend on conventions.
- `default:_global/testing` depends on conventions (ESM-only → Vitest).
- Change specs do not list conventions directly; project context includes it.

## Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 8
- N/A: 2
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/cross-platform

## Requirements Summary

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.
- Tests and the three-OS CI job enforce these rules.

## Implementation Status

| Requirement                            | Status                                | Evidence                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                   | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question. User decision: keep current lone-CR implementation for this change.                                                                                                     |
| Filesystem paths                       | N/A / unchanged for new helpers       | `LineIndex` operates on UTF-16 string offsets, not host paths. SDK path projection still uses `node:path` `join` / `relative`. Search uses persisted logical `FileNode.path` values.                                                                                                                                              |
| Case sensitivity                       | N/A                                   | No path-identity changes.                                                                                                                                                                                                                                                                                                         |
| Names valid on every platform          | N/A                                   | No new disk names.                                                                                                                                                                                                                                                                                                                |
| Line endings and encoding              | **Discrepancy / consistency finding** | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Search parses persisted indexed content that originated from disk. Indexer still reads source as UTF-8 via `contentBuffer.toString('utf-8')`; that path is outside this change’s production edit set. Search itself does not read live files. |
| Processes and shell                    | N/A                                   | No process spawning added.                                                                                                                                                                                                                                                                                                        |
| Permissions and symlinks               | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| File locking, replacement, path length | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| Directories and environment            | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                                                                        |
| Enforcement                            | Partial                               | New Vitest cases cover LF/CRLF identity and lone-CR non-break. CI still runs the three-OS matrix. There is no test that lone CR, LF, and CRLF copies of the same logical lines produce identical file-search ranges.                                                                                                              |

Hash/marker LF normalization is not part of this change. Existing helpers such as `normalizeNewlines` still rewrite both CRLF and lone CR to LF for digests.

## Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.
   - User already decided lone CR stays as currently implemented for this change. The contradiction remains recorded.

2. **BOM on persisted source (out of change edit set, noted only as context).**
   Cross-platform requires readers to tolerate a leading BOM. This change does not modify indexer reads. File search parses whatever string is already stored. Not scored as a regression introduced here.

## Test Coverage

Present:

- LF vs CRLF identical ranges, scores, totals, omitted counts (`search-code-graph.spec.ts` lines 964–1097).
- CRLF `\r` does not increment column (`ab\r\nX` → line 2, column 0).
- Lone CR stays on line 1 with `startColumn` 2 (lines 1099–1125).
- Snippets for LF/CRLF join with `\n` and contain no `\r`.
- Lone-CR snippet retains `\r`.
- CRLF ranges remain without `--snippet`.
- Mixed-ending oracle using `split('\n')` and trailing-`\r` strip.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.

## Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B / the recorded user decision is accepted: current lone-CR tests match the change spec; a comment or spec note that file-search line arithmetic is exempt from “lone CR is a line break” would make the global contract auditable.
- No Windows-path tests are needed for the new `LineIndex` helpers; they operate on UTF-16 string offsets.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- `default:_global/testing` depends on this spec (tests must verify production portability rules).
- `default:_global/continuous-integration` depends on this spec (three-OS job is the gate).
- Change specs do not list cross-platform directly; `cli:graph-search` Source line endings is the change-level specialization that currently conflicts with the literal global rule.

## Summary counts

- Requirements reviewed: 10
- Implemented: 1 (CRLF/LF file-search identity)
- Partial / contested: 2 (portability baseline; line endings)
- N/A: 7
- Discrepancies: 1 primary consistency finding
- Missing tests: 1 (lone-CR equivalence), depending on interpretation

---

# Partial: default:\_global/testing

## Requirements Summary

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; no partial mocks with `as unknown as Port`; unused methods throw `new Error('not implemented')`.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

## Implementation Status

| Requirement                                   | Status                              | Evidence                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented                         | New/updated cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                                                                                                                                                                                                                                      |
| Unit tests for domain and application layers  | Implemented                         | New code-graph tests call `SearchCodeGraph.execute` against `InMemoryGraphStore`. No filesystem. SDK tests mock the provider; they do not open SQLite.                                                                                                                                                                                                                                 |
| Port mocks are typed                          | Partial                             | `run-graph-search.spec.ts` no longer uses `as any` or `as unknown as`. `createMockGraphProvider` builds a full `CodeGraphProvider` with `satisfies CodeGraphProvider`. Unused **kernel** members throw `not implemented`. Unused **provider** methods are silent `vi.fn()` stubs, which return `undefined` rather than throwing. `InMemoryGraphStore` is a full `GraphStore` subclass. |
| Integration tests for infrastructure adapters | Implemented for the new SQLite case | Clamp test uses `mkdtempSync(join(tmpdir(), ...))`. File-level `afterEach` removes `tempDir`.                                                                                                                                                                                                                                                                                          |
| Tests are POSIX- and Windows-compatible       | Partial                             | New code-graph line-ending fixtures are in-memory strings with explicit `\n` / `\r\n` / `\r`. SQLite clamp test uses `os.tmpdir()` + `path.join`. Rewritten SDK tests still hardcode POSIX absolute fixture roots (`/repo`, `/repo/packages/core`). Production `toProjectRelativePath` calls host `relative` / `join` on those config paths.                                           |
| Fixtures are valid on Windows                 | Partial                             | SQLite test does not hardcode `/tmp`. SDK search tests do not create temp dirs, but they do embed `/repo/...` absolute paths in `SpecdConfig`.                                                                                                                                                                                                                                         |
| Tests verify the cross-platform contract      | Partial                             | LF/CRLF production rule is tested. Lone-CR equivalence is tested as a **non**-break, which verifies the change spec and the recorded user decision, and may fail a strict global reading.                                                                                                                                                                                              |
| Test naming                                   | Partial                             | New code-graph cases use `given … when … then …`. Rewritten SDK tests, new CLI exit-3 tests, and the SQLite clamp test use other phrasing.                                                                                                                                                                                                                                             |
| No snapshot tests                             | Implemented                         | New assertions are explicit.                                                                                                                                                                                                                                                                                                                                                           |

## Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF” / “tests verify cross-platform”.** Same consistency question. The testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. The later requirement that tests verify `_global/cross-platform` pulls line endings back in. User decision: keep current lone-CR implementation. Finding still recorded.

2. **SDK provider mock unused methods do not throw.**
   - Spec: unused port methods throw `new Error('not implemented')`.
   - Code: unused `CodeGraphProvider` methods are `vi.fn()`. Kernel unused members do throw.
   - Interpretation A: testing-spec violation in the rewritten SDK tests.
   - Interpretation B: `vi.fn()` still implements every method, and accidental calls would surface as unexpected `undefined` rather than a typed success. The previous `as unknown as` violation is gone.

3. **SDK tests use hardcoded POSIX `/repo` roots while production projection uses host `path.relative` / `path.join`.**
   - Spec: tests that touch filesystem paths must use `node:path`; tests must pass on Windows.
   - Code: fixtures set `projectRoot: '/repo'` and workspace `codeRoot` values under `/repo`. `toProjectRelativePath` calls `relative(config.projectRoot, join(workspace.codeRoot, identity.relativePath))`.
   - Interpretation A: Windows CI risk; fixtures should be host-resolved.
   - Interpretation B: these tests never touch the real filesystem; Node often accepts `/repo` as a path on Windows; assertions compare projected relative strings such as `packages/core/src/auth.ts`. This audit did not run the suite on Windows.

4. **LF/CRLF identity test is narrower than the change-spec scenario.** The scenario requires identical ranking and occurrence suppression as well as ranges and counts. The new test searches each copy as an exact single file, so it compares per-file ranges/score/counts, not a combined ranking of LF vs CRLF files in one result set and not suppression against returned symbols.

5. **Test naming.** Spec requires `"given <state>, when <action>, then <outcome>"` for behaviour tests. New code-graph tests comply. Rewritten SDK tests (`projects canonical paths…`, `forwards file match range…`) and new CLI tests (`exits with code 3 when…`) do not.

## Test Coverage

New/updated tests added by this change:

- `given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical`
- `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`
- `given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins`
- `given lone CR content, when snippet search runs, then the snippet line still contains CR`
- `given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted`
- `given mixed line endings, when file search returns matches, then every range equals the split oracle`
- `given a file-category search, when candidate pages are requested, then the store limit is 512`
- `given snippet search, when candidate pages are requested, then the query omits snippet preference`
- SQLite: `clamps a source-content candidate page size above 512`
- CLI: help header `JSON/TOON output schema:`; exit 3 on open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; successful search does not call `process.exit(0)`
- SDK: typed fixtures; `forwards file match range, text, kind, token, and snippet unchanged`

Pre-existing related coverage kept:

- `ranks later source candidate pages before applying the file limit`

SDK search-test cast check requested by the auditor:

- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: **no** `as any`, **no** `as unknown as`
- Other SDK test files still contain those casts; they were not modified by this change

## Missing Tests

- Combined LF vs CRLF ranking/suppression in one result set.
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- Windows run of rewritten SDK path-projection fixtures, if `/repo` host-path behaviour is in doubt.
- Assertion that unused SDK provider mock methods throw, if the strict testing-spec reading is accepted.
- No CLI/SDK line-ending contract test; design says those hosts only project Code Graph ranges. Acceptable if Code Graph tests are the contract tests.

## Spec Dependency Chain

- Depends on `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`.
- `default:_global/continuous-integration` depends on this spec (CI runs the Vitest suite).
- Change implementation tests live in `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`, all on the CI test path.

## Summary counts

- Requirements reviewed: 9
- Implemented: 4
- Partial: 5
- N/A: 0
- Discrepancies: 5
- Missing tests: 4

---

# Partial: default:\_global/docs

## Requirements Summary

Relevant to this change:

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/cli-reference.md` is explicitly listed when a listing/summary or CLI output contract changes.
- User-facing CLI recipes live in `docs/guide/cli.md`.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Illustrative doc list is not exhaustive.

Change-spec documentation requirement (`cli:graph-search`):

> The CLI `--help` schema, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, and `docs/guide/code-graph.md` SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.

Design docs check: mention LF/CRLF; do not claim lone CR is a line break. Also rewrite `cli-reference.md` compact contract.

Other requirements (ADR format/numbering, MCP, SDK tombstone, skills guide, guide-sdk) are project-wide and not modified by this change.

## Implementation Status

| Requirement                             | Status                                                            | Evidence                                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                                                       | Updates are in `docs/cli/cli-reference.md`, `docs/cli/graph.md`, and `docs/guide/code-graph.md`.                                                                                                                                                                                                           |
| User guide frontmatter                  | Implemented                                                       | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                                                                                                                                                                       |
| Code Graph prominently documented       | Implemented                                                       | `--files` section remains; LF/CRLF sentence present. Compact default output section remains.                                                                                                                                                                                                               |
| CLI documentation / output contract     | Implemented for the three named files, with residual wording gaps | See docs check below. `cli-reference.md` now documents compact `line`/`col`/`text`, `--docs`, `--detailed`, `otherMatches`, selectors, and LF/CRLF.                                                                                                                                                        |
| Guide recipes                           | Partial / unchanged                                               | `docs/guide/cli.md` still lists graph-search flags and does not document compact schema or LF/CRLF. Change design named the three files above, not `cli.md`.                                                                                                                                               |
| SDK collection frontmatter              | N/A for the three edited files                                    | `docs/guide/code-graph.md` is a user guide. `docs/cli/*` are command references.                                                                                                                                                                                                                           |
| JSDoc on all symbols                    | Implemented for new production symbols                            | `LineIndex`, `range`, `lines`, `createLineIndex`, nested `resolve`, page-size constant, and updated `buildSnippet` have JSDoc with `@param` / `@returns`. Tests are JSDoc-exempt. SDK test helpers added JSDoc even though tests are exempt.                                                               |
| Docs stay aligned with contract changes | Mostly implemented                                                | The three required files were updated in this working tree. Residual: user-guide `--files` prose still describes “match kind, source range”.                                                                                                                                                               |
| ADR creation                            | Observation                                                       | Design chose a non-obvious line-ending rule (lone CR is not a break) and rejected the alternative. No new ADR was added. `_global/docs` says significant decisions include non-obvious choices between real alternatives. This may be considered restoration of archived behaviour, or it may need an ADR. |

### Docs check requested by the auditor

**`docs/cli/cli-reference.md` (`### graph search`, lines 1380–1535)**

- Options table includes `--docs` and `--detailed`.
- Compact default: `exactSymbols` / `relatedSymbols` with `workspace`, `selector`, `line`.
- Compact file matches: `line`, `col`, `text`, plus `snippet` with `--snippet`.
- Documents `otherMatches`, `meta`, and `omitted`.
- Documents universal selectors: `<projectRelativePath>:<kind>:<qualifiedIdentifier>`.
- JSON example uses compact `{ "line": 8, "col": 3, "text": "implementation review" }`.
- States: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Does **not** claim lone CR is a line break.
- Nested `range` / `provenance` example from the previous audit is gone.

**`docs/cli/graph.md`**

- Frontmatter present.
- Output Schema documents compact symbols, files (`line`, `col`, `text`), `otherMatches`, `--docs`, `--detailed`, selectors.
- Files bullet: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Options table still omits `--snippet` (and several other search flags that `cli-reference.md` lists). `--snippet` appears only in the Files output bullet.

**`docs/guide/code-graph.md`**

- Frontmatter present.
- Compact Default Output section documents selectors, `otherMatches`, `--docs`, `--detailed`.
- **Source File Content Search (`--files`)**: `Source ranges and snippets treat LF and CRLF as equivalent line breaks.`
- The same `--files` paragraph still says: `Each hit reports the file, match kind, source range, and matched text.` That wording describes the detailed/internal match shape more than compact `line` / `col` / `text`.
- Does **not** mention lone CR.

**Help schema (`packages/cli/src/commands/graph/search.ts`)**

- Header is exactly `JSON/TOON output schema:`.
- Compact typed block includes `files[].matches` with `line`, `col`, `text`, `snippet?`, plus `otherMatches`, `meta`, `omitted`.
- Help text does not mention LF/CRLF or lone CR. The change-spec docs requirement names `--help` for compact schema, not for the line-ending sentence.

## Discrepancies

1. **Docs document LF/CRLF equivalence and omit lone CR.**
   - Aligns with Interpretation B, the change design, and the recorded user decision.
   - Under Interpretation A, docs also fail to state that lone CR is equivalent to LF/CRLF.
   - Even under Interpretation B, a reader of `_global/cross-platform` cannot tell from these docs that file search keeps lone CR inside the line.

2. **`docs/guide/code-graph.md` `--files` prose still uses “match kind, source range”.**
   - Change spec requires that file to document the compact default schema.
   - Compact schema is documented in the earlier Compact Default Output section, but the `--files` subsection was not rewritten to `line` / `col` / `text`.
   - Counter-evidence: LF/CRLF sentence was added; compact selectors/`otherMatches`/`--docs`/`--detailed` are documented higher on the page.

3. **`docs/cli/graph.md` options table omits `--snippet`.**
   - Compact output schema mentions `--snippet`.
   - `cli-reference.md` lists `--snippet`.
   - This gap likely pre-exists the two-line LF/CRLF edit; it still leaves the dedicated command page incomplete relative to `_global/docs` CLI documentation.

4. **`docs/guide/cli.md` not updated.**
   - Global docs: CLI recipes live there.
   - Current text lists flags, not compact schema or line endings.
   - Counter-evidence: change design and `cli:graph-search` named three other files, all of which were updated.

5. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also an implementation restoration of archived behaviour rather than a new architecture.

Previous-audit finding that `cli-reference.md` still described nested `range` is **resolved** in the current working tree.

## Test Coverage

Docs requirements are not unit-tested in this change. CLI help tests assert the schema header and `--docs` / `--detailed`, not the docs files.

## Missing Tests

- No automated docs assertion that the three files mention LF/CRLF and do not claim lone CR is a line break.
- No docs test that `cli-reference.md`, `graph.md`, and `code-graph.md` all describe compact `line`/`col`/`text`.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Change spec `cli:graph-search` imposes the concrete doc targets: `--help`, `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`.
- `_global/docs` CLI documentation and “documentation stays aligned” requirements are the global counterparts of that change-spec docs clause.

## Summary counts

- Requirements reviewed: 12 (change-relevant subset of the global docs spec)
- Implemented: 7
- Partial: 3
- N/A / unchanged project-wide: 2
- Discrepancies: 5
- Missing tests: 2

---

# Partial: default:\_global/eslint

## Requirements Summary

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.
- Verify scenario: `: any` or `as any` in a `.ts` file must be reported. ESLint config currently turns `no-explicit-any` **off** for `packages/*/test/**/*.ts`.

## Implementation Status

| Requirement                         | Status                                  | Evidence                                                                                                                                                              |
| ----------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented in changed production files | No `: any` / `as any` in `search-code-graph.ts` or CLI `search.ts`. SDK search tests also contain no `as any`, even though test lint would allow it.                  |
| Named exports only                  | Implemented                             | New helpers are not exported.                                                                                                                                         |
| Explicit return types on public API | Implemented                             | Public methods already annotated; new private helpers also annotated.                                                                                                 |
| Kebab-case filenames                | Implemented                             | `search-code-graph.ts`, `run-graph-search.spec.ts`.                                                                                                                   |
| JSDoc on all functions and classes  | Implemented for new production symbols  | Interface, methods, `createLineIndex`, nested `resolve`, constant, and `buildSnippet` have descriptions and required tags. Nested `resolve` is a function with JSDoc. |
| Layer boundary enforcement          | Implemented                             | Application file still imports domain ports/services/VOs only.                                                                                                        |

This audit did not re-run `pnpm lint`. Status is from source inspection.

## Discrepancies

None found in the new production symbols.

Observation: the ESLint verify scenario says `as any` in a `.ts` file must be reported, but test files disable `no-explicit-any`. That is a pre-existing spec/config mismatch, not introduced by this change. The rewritten SDK search tests do not rely on that exemption.

## Test Coverage

ESLint is the enforcement mechanism. Test helpers such as `oracleRange` are in `*.spec.ts` and exempt from JSDoc.

## Missing Tests

- Lint was not executed in this read-only audit.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- Enforces architecture layer import rules from `default:_global/architecture`.
- Change production edits are in packages covered by root `eslint.config.js`.

## Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

# Partial: default:\_global/error-handling-conventions

## Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

## Implementation Status

| Requirement              | Status          | Evidence                                                                                                                    |
| ------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | N/A / unchanged | No new error classes. CLI tests construct busy/stale failures with `specd: true` and `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE`. |
| core Mandate             | N/A             | Core untouched.                                                                                                             |
| Monorepo Package Mandate | N/A             | No new code-graph errors.                                                                                                   |
| Error Code Naming        | N/A / unchanged | Existing `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` remain `UPPER_SNAKE_CASE`.                                                 |
| Actionable Messaging     | N/A / unchanged | Store/provider failures still propagate. CLI tests use the existing busy message.                                           |
| Metadata Extraction      | N/A             | Unchanged.                                                                                                                  |
| JSDoc Documentation      | N/A             | No new error classes. New helpers document parameters and returns; they do not throw domain errors.                         |

CLI `search.ts` still routes failures through `handleError` / `cliError`. `search.ts` contains no `process.exit`. Merged `cli:graph-search` requires exit 3 for open failure, busy, and stale; tests cover those paths.

## Discrepancies

None. Design states: no new error classes; store failures propagate unchanged; `handleError` mapping stays as-is.

## Test Coverage

- CLI: provider open failure exits 3.
- CLI: `GRAPH_BUSY` after open exits 3.
- CLI: `GRAPH_PROVIDER_STALE` after open exits 3.

## Missing Tests

None required by this global spec beyond the change-spec exit-3 scenarios, which now exist.

## Spec Dependency Chain

- Depends on `default:_global/conventions`.
- `code-graph:graph-store` constraints require store errors to extend `SpecdCodeGraphError` → `SpecdError`.
- Change spec `cli:graph-search` Error cases depend on the existing infrastructure error path.

## Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/logging

## Requirements Summary

- Console-compatible `log` / `info` / `debug` / `warn` / `error`.
- `log` aliases `info`.
- Minimal implementations map `fatal` → `error` + `[FATAL]`, `trace` → `debug`/`log` + `[TRACE]`.
- Level semantics.
- Production code SHOULD avoid direct global `console` in favour of the logging abstraction.

## Implementation Status

| Requirement             | Status      | Evidence                                                                                          |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| Console Compatibility   | N/A         | No logging interface added.                                                                       |
| Method Aliasing         | N/A         | Unchanged.                                                                                        |
| Level Mapping           | N/A         | Unchanged.                                                                                        |
| Log Level Semantics     | N/A         | Unchanged.                                                                                        |
| Policy on Console Usage | Implemented | Search of `search-code-graph.ts` and CLI `search.ts` found no `console.`. New helpers do not log. |

## Discrepancies

None.

## Test Coverage

No logging tests apply.

## Missing Tests

None.

## Spec Dependency Chain

- This spec: `_none — this is a global constraint spec_`
- Change specs do not list logging; production search path remains silent except existing CLI output/error handling.

## Summary counts

- Requirements reviewed: 5
- Implemented: 1
- N/A: 4
- Discrepancies: 0
- Missing tests: 0

---

# Partial: default:\_global/continuous-integration

## Requirements Summary

- Track `.github/workflows/ci.yml`.
- Same job on macOS, Ubuntu, and Windows; any failure blocks merge.
- PR + push to `main`; do not call Gemini workflows.
- pnpm 10.6.5, Node 22, frozen lockfile; native modules from install.
- `pnpm build` → `pnpm typecheck` → `pnpm test`.
- Vitest includes `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`; excludes mcp/public-web.

## Implementation Status

| Requirement                             | Status                | Evidence                                                                                                                                                                                                      |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow file is tracked                | Unchanged / compliant | `.github/workflows/ci.yml` still present. This change does not edit CI files.                                                                                                                                 |
| Three operating systems                 | Unchanged / compliant | Matrix remains `macos-latest`, `ubuntu-latest`, `windows-latest`.                                                                                                                                             |
| Matrix enforces cross-platform contract | Unchanged             | New tests will run on all three runners once CI executes this branch. No runner exclusion added. Residual: lone-CR policy is not something CI can decide; Windows would only show whether current tests pass. |
| When the workflow runs                  | Unchanged / compliant | `pull_request` and `push` to `main`.                                                                                                                                                                          |
| Toolchain install                       | Unchanged / compliant | pnpm 10.6.5, Node 22, `pnpm install --frozen-lockfile`.                                                                                                                                                       |
| Checks                                  | Unchanged / compliant | build → typecheck → test. `@specd/code-graph`, `@specd/cli`, and `@specd/sdk` remain in the test set via package `vitest run`.                                                                                |

## Discrepancies

None introduced by this change.

Residual risk: rewritten SDK tests use POSIX `/repo` fixture roots while production projection uses host `path.relative`. If that fails only on Windows, the CI matrix is the gate that would catch it. This audit did not run the three-OS matrix.

## Test Coverage

CI coverage is workflow-level. This audit did not re-run the full three-OS matrix.

## Missing Tests

- None required of the CI spec itself.
- The new Vitest files are already on the CI test path for `@specd/code-graph`, `@specd/cli`, and `@specd/sdk`.

## Spec Dependency Chain

- Depends on `default:_global/testing` and `default:_global/cross-platform`.
- Enforcement path for the lone-CR / cross-platform consistency question is review, not a CI rule of its own.
- Change tests added under code-graph, CLI, and SDK packages are included by `pnpm test`.

## Summary counts

- Requirements reviewed: 6
- Implemented / unchanged-compliant: 6
- Discrepancies: 0
- Missing tests: 0

---

## Cross-cutting notes

### Change implementation vs merged `cli:graph-search` line-ending requirement

For LF/CRLF and lone-CR **file search**, implementation matches the merged change spec:

- LF and CRLF copies produce identical ranges in tests.
- `\r` of a CRLF pair does not increment the column.
- Lone CR stays inside the line (`ab\rneedle` → line 1, column 2).
- Snippets split with `/\r?\n/` semantics and join with `\n`.
- Ranges remain present without snippets.
- Search still uses persisted content; page size is 512; later pages can still win.
- Candidate queries omit snippet preference.
- SQLite clamps a requested page of 513 to 512.

The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`. The user already decided lone CR stays as currently implemented for this change.

### SDK tests cast check

`packages/sdk/test/orchestration/run-graph-search.spec.ts` contains no `as any` and no `as unknown as`. Typed provider, config, and host fixtures replaced the previous casts. Remaining testing-spec questions are unused provider methods using `vi.fn()` rather than throwing, POSIX `/repo` fixtures, and test naming.

### Docs updates vs previous global audit

`docs/cli/cli-reference.md` is now updated for compact schema and LF/CRLF. The earlier finding that it still described nested `range` is closed. Remaining docs gaps are lone-CR omission, user-guide `--files` wording, and the `graph.md` options table omitting `--snippet`.

### Tasks artifact drift (not a global spec, noted for reviewers)

`tasks.md` sections 1.3 and 3.2 still describe lone CR as a line start. Section 6 records the follow-up that restored archived lone-CR-inside-line behaviour. Implementation and merged specs follow section 6.

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `default:_global/architecture`               |       14 |                       7 |                   0 |      7 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       8 |                   0 |      2 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       1 |                   2 |      7 |             1 |             1 |
| `default:_global/testing`                    |        9 |                       4 |                   5 |      0 |             5 |             4 |
| `default:_global/docs`                       |       12 |                       7 |                   3 |      2 |             5 |             2 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/error-handling-conventions` |        7 |                       0 |                   0 |      7 |             0 |             0 |
| `default:_global/logging`                    |        5 |                       1 |                   0 |      4 |             0 |             0 |
| `default:_global/continuous-integration`     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| **Total**                                    |   **79** |                  **40** |              **10** | **29** |        **11** |         **7** |

**Highest-priority finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `LineIndex` require and implement the opposite for file-search lines. The user already decided lone CR stays as currently implemented for this change; the contradiction is still recorded for reviewer traceability.
