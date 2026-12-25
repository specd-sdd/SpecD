# Tasks: graph-search-file-source-perf

## 1. Line index

- [x] 1.1 Add `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: module constant — request the store maximum page size from file search
      Approach: add `const SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512` with JSDoc; do not export it
      (Req: Search behaviour)

- [x] 1.2 Add private `LineIndex` interface
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `LineIndex` — expose `range(start, end)` and `lines()`
      Approach: keep the interface module-private; JSDoc on the interface and both methods; `range` returns `SourceRange`; `lines` returns `readonly string[]`
      (Req: Source line endings)

- [x] 1.3 Implement `createLineIndex`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `createLineIndex(content)` — build line starts for `\n`, `\r\n`, and lone `\r`
      Approach: `lineStarts = [0]`; walk UTF-16 indices; CRLF pushes `i+2` and skips `\n`; lone CR or LF pushes `i+1`; cache snippet lines lazily
      (Req: Source line endings)

- [x] 1.4 Implement `LineIndex.range`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `LineIndex.range` — binary-search line starts and compute columns
      Approach: last `lineStarts[k] <= pos`; line `k+1`; column `pos - lineStarts[k]`; if `pos > lineStarts[k]` and previous code unit is `13`, decrement column so the `\n` of CRLF stays on the same column as `\r`
      (Req: Source line endings)

- [x] 1.5 Implement `LineIndex.lines`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `LineIndex.lines` — split snippet lines without terminators
      Approach: slice each line from its start to the terminator; CRLF terminator width 2; lone CR or LF width 1; trailing terminator yields a final empty line
      (Req: Source line endings)

## 2. File search path

- [x] 2.1 Switch `findSourceMatches` to the line index
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `findSourceMatches` — stop calling per-match `offsetsToRange` and per-match full-file split
      Approach: build `createLineIndex(content)` once; use `lineIndex.range`; when `includeSnippet` is true, materialise `lineIndex.lines()` once and pass those lines to `buildSnippet`; keep `indexOf` scanning and strongest-kind retention
      (Req: Search behaviour, Source line endings, Output format)

- [x] 2.2 Change `buildSnippet` to accept pre-split lines
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `buildSnippet` — new signature `(lines: readonly string[], matchRange: SourceRange)`
      Approach: keep the ±2 line window, `startColumn: 0`, last-line `endColumn`, and `join('\n')`; do not split `content` inside this function
      (Req: Source line endings, Output format)

- [x] 2.3 Remove `offsetsToRange`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `offsetsToRange` — delete the `slice`/`split('\n')` helper after `LineIndex.range` replaces it
      Approach: confirm `findSourceMatches` is the only caller, then remove the function
      (Req: Source line endings)

- [x] 2.4 Request 512-row candidate pages
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.searchFiles` — replace `Math.max(64, input.limit * 4)` with `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE`
      Approach: keep the `do/while` that consumes every `nextCursor`; do not stop after the first page that fills `input.limit`; leave filters, suppression, scoring, and final limit unchanged
      (Req: Search behaviour)

## 3. Tests

- [x] 3.1 Add LF/CRLF identical-range coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — same logical text stored as LF and CRLF
      Approach: upsert both copies; include matches at file start, line edges, after CRLF, EOF with and without trailing newline, a multi-line token, and `'😀'`; assert identical ranges, ranking, suppression, and counts; assert `ab\r\nX` match `X` is line 2 column 0
      (Req: Source line endings, scenario: LF and CRLF copies produce identical match ranges)

- [x] 3.2 Add lone-CR line-break coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — lone CR starts a new line
      Approach: content `ab\rneedle` must report `needle` at line 2 column 0, matching LF fixture `ab\nneedle`
      (Req: Source line endings, scenario: Lone CR is a line break)

- [x] 3.3 Add snippet line-ending coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph snippets — LF, CRLF, and lone CR
      Approach: `includeSnippet: true`; assert identical snippet content and range; snippet text has no `\r` and joins with `\n`; ±2 line window still holds
      (Req: Source line endings, scenario: Snippets use the same line-break rule and join with LF)

- [x] 3.4 Add ranges-without-snippet coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — CRLF and lone CR without snippets
      Approach: `includeSnippet: false`; assert `snippet` is absent and `range` is still populated
      (Req: Source line endings, Output format, scenario: Precise ranges remain without snippet)

- [x] 3.5 Add range oracle coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — compare returned ranges to a test helper
      Approach: helper splits on `/\r\n|\n|\r/` and computes 1-based lines / 0-based columns; assert every returned match range
      (Req: Source line endings)

- [x] 3.6 Assert file search requests page size 512
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: store double — record `searchSourceContentCandidates` queries
      Approach: if `InMemoryGraphStore` cannot observe `limit`, extend the test double only; assert `searchFiles` passes `limit: 512`; do not change production store code
      (Req: Search behaviour)

- [x] 3.7 Keep later-page ranking with 512-row pages
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — later candidate page can still win
      Approach: arrange a weaker early page and a stronger later page; assert the stronger file wins after the page-size change
      (Req: Search behaviour, scenario: Later candidate page can win the final file limit)

- [x] 3.8 Re-run existing search-code-graph tests
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: existing LF cases — must keep passing unchanged
      Approach: `pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts`
      (Req: Search behaviour, Output format)

## 4. Documentation

- [x] 4.1 Document file range line endings in the CLI reference
      `docs/cli/graph.md`: graph search Output Schema Files bullet — state that `line`/`col` and snippet ranges treat LF, CRLF, and lone CR as equivalent line breaks
      Approach: add one sentence to the existing Files bullet; keep compact field names unchanged
      (Req: Source line endings)

- [x] 4.2 Document file range line endings in the user guide
      `docs/guide/code-graph.md`: **Source File Content Search (`--files`)** — state the same line-ending rule for source ranges and snippets
      Approach: add one sentence under the existing `--files` paragraph; keep frontmatter unchanged
      (Req: Source line endings)

## 5. Verification commands

- [x] 5.1 Run the code-graph search tests
      `packages/code-graph`: Vitest file for `SearchCodeGraph`
      Approach: `pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts`
      (Req: Search behaviour, Source line endings)

- [x] 5.2 Smoke-test CLI file search
      `packages/cli`: `specd graph search`
      Approach: `node packages/cli/dist/index.js graph search "SearchCodeGraph" --files --format toon` and the same query with `--snippet`; expect `line`/`col`, and snippet text without `\r`
      (Req: Output format, Source line endings)

## 6. Follow-up: keep archived lone-CR file-search behaviour

- [x] 6.1 Stop treating lone CR as a line start
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `createLineIndex` — line starts only after `\n`
      Approach: keep `lineStarts = [0]`; push `i+1` only when `charCodeAt(i) === 10`; do not push a line start for `\r`; update JSDoc so line breaks are `\n` and `\r\n` only
      (Req: Source line endings)

- [x] 6.2 Keep the archived column rule for a preceding `\r`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `LineIndex.range` — a `\r` immediately before an offset does not increment that offset's column
      Approach: after `column = pos - lineStarts[k]`, if `pos > lineStarts[k]` and `content.charCodeAt(pos - 1) === 13`, decrement `column` by 1; this matches archived `offsetsToRange` `.replace(/\r$/, '')`
      (Req: Source line endings)

- [x] 6.3 Split snippet lines with `/\r?\n/` semantics
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `LineIndex.lines` — restore archived snippet splitting
      Approach: produce the same array as `content.split(/\r?\n/)`; a CRLF pair drops both terminator characters; a lone `\r` stays inside the line, including a trailing lone `\r`; a trailing `\n` still yields a final empty line
      (Req: Source line endings)

- [x] 6.4 Rewrite lone-CR range coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — lone CR stays inside the line
      Approach: content `ab\rneedle`; assert `needle` is line 1 and `startColumn` 2; remove assertions that lone CR starts line 2
      (Req: Source line endings, scenario: Lone CR stays inside the line)

- [x] 6.5 Rewrite snippet coverage for LF/CRLF and lone CR
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph snippets — LF and CRLF identical; lone CR remains in the snippet line
      Approach: LF and CRLF copies produce identical snippet content and range, joined with `\n` and without `\r` from those endings; `ab\rneedle` snippet keeps `\r`; ±2 line window still holds
      (Req: Source line endings, scenario: Snippets use the same line-break rule and join with LF)

- [x] 6.6 Keep precise CRLF ranges without snippets
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — CRLF without snippets
      Approach: `includeSnippet: false` on a CRLF fixture; assert `snippet` is absent and `range` is still populated; drop the previous lone-CR-as-new-line no-snippet case
      (Req: Source line endings, Output format, scenario: Precise ranges remain without snippet)

- [x] 6.7 Restore the archived range oracle
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — compare returned ranges to archived `offsetsToRange`
      Approach: helper uses `content.slice(0, offset).split('\n')`, line = parts length, column = last part with trailing `\r` stripped; snippet oracle uses `content.split(/\r?\n/)`; stop splitting the oracle on lone `\r`
      (Req: Source line endings)

- [x] 6.8 Document LF/CRLF file ranges in the CLI reference
      `docs/cli/graph.md`: graph search Output Schema Files bullet — LF and CRLF are equivalent line breaks
      Approach: replace the current lone-CR sentence with one LF/CRLF sentence; keep compact field names unchanged
      (Req: Source line endings)

- [x] 6.9 Document LF/CRLF file ranges in the user guide
      `docs/guide/code-graph.md`: **Source File Content Search (`--files`)** — same LF/CRLF rule
      Approach: replace the current lone-CR sentence; keep frontmatter unchanged
      (Req: Source line endings)

- [x] 6.10 Re-run search-code-graph tests after the lone-CR follow-up
      `packages/code-graph`: Vitest file for `SearchCodeGraph`
      Approach: `pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts`
      (Req: Search behaviour, Source line endings)

- [x] 6.11 Smoke-test CLI file search after the lone-CR follow-up
      `packages/cli`: `specd graph search`
      Approach: `node packages/cli/dist/index.js graph search "SearchCodeGraph" --files --format toon` and the same query with `--snippet`; expect `line`/`col` and snippet previews
      (Req: Output format, Source line endings)

## 7. Follow-up: search-surface alignment

- [x] 7.1 Align `graph search --help` schema header
      `packages/cli/src/commands/graph/search.ts`: `registerGraphSearch` help text — replace the parenthetical schema header
      Approach: emit the header line exactly `JSON/TOON output schema:`; do not keep `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):`
      (Req: Declaration text in search output, Compact default output and --detailed flag)

- [x] 7.2 Rewrite the help schema with one property per line
      `packages/cli/src/commands/graph/search.ts`: `addHelpText('after', ...)` — document the compact default JSON/TOON shape
      Approach: use the exact TypeScript-style block from design.md, including `query`, `exactSymbols`, `relatedSymbols`, `files` with `line`/`col`/`text`/`snippet?`, `specs`, `documents`, `otherMatches`, `meta`, and `omitted`; keep the selector-format note and the `--docs` / `--detailed` notes after the block
      (Req: Declaration text in search output, Compact default output and --detailed flag, Cross-category otherMatches in filtered search, Output format)

- [x] 7.3 Keep successful search returning after provider close
      `packages/cli/src/commands/graph/search.ts`: command action — do not add `process.exit(0)`
      Approach: leave the action returning after `withProvider` closes the provider; confirm the source still contains no `process.exit(0)`
      (Req: Search behaviour, scenario: Successful search returns after provider close)

- [x] 7.4 Leave `handleError` exit-3 mapping unchanged
      `packages/cli/src/handle-error.ts`: `handleError` — `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` already map to exit 3
      Approach: do not edit this file; cover the mapping from `graph-search.spec.ts`
      (Req: Error cases)

- [x] 7.5 Leave `SourceContentCandidateQuery` without a snippet field
      `packages/code-graph/src/domain/value-objects/source-search.ts`: `SourceContentCandidateQuery` — `limit` remains the page size
      Approach: do not add `snippet` or `includeSnippet`; keep `limit`, cursor, and path/workspace/exclusion filters
      (Req: Source-content search candidates)

- [x] 7.6 Leave SQLite candidate clamp implementation unchanged
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `searchSourceCandidates` — keep `Math.min(query.limit, 512)`
      Approach: do not edit this method; add the clamp assertion in the SQLite store tests
      (Req: Source-content search candidates, scenario: Candidate page size is independent of the caller category limit)

## 8. Follow-up: remaining tests

- [x] 8.1 Assert candidate queries omit snippet preference
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — snippets requested
      Approach: spy `searchSourceContentCandidates`; execute with `includeSnippet: true`; assert recorded query has `limit: 512` and no `snippet` or `includeSnippet` property; assert returned matches still include snippets
      (Req: Source-content search candidates, scenario: Candidate query does not carry snippet preference)

- [x] 8.2 Keep the existing 512 page-size assertion
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph file search — caller `limit: 10`
      Approach: keep the existing spy assertion that the first candidate query uses `limit: 512`
      (Req: Search behaviour, Source-content search candidates, scenario: Candidate page size is independent of the caller category limit)

- [x] 8.3 Add SQLite clamp coverage for page size above 512
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`: `searchSourceContentCandidates` — requested limit 513
      Approach: upsert 513 files containing the same unique token; call with `limit: 513`; assert `candidates.length === 512` and `nextCursor` is defined
      (Req: Source-content search candidates, scenario: Candidate page size is independent of the caller category limit)

- [x] 8.4 Assert the exact help schema header
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search --help` — schema header
      Approach: assert stdout contains `JSON/TOON output schema:`; assert it does not contain `JSON/TOON output schema (compact default`; keep `declarationText`, `--detailed`, and `--docs` assertions
      (Req: Declaration text in search output, Compact default output and --detailed flag)

- [x] 8.5 Add provider-open failure exit-3 coverage
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search` — provider cannot be opened
      Approach: make mocked `withProvider` call `handleError` with a generic open failure, matching production `withProvider`; run `graph search "kernel"`; assert `process.exit` was called with `3`
      (Req: Error cases, scenario: Provider cannot be opened exits with code 3)

- [x] 8.6 Add `GRAPH_BUSY` exit-3 coverage
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search` — provider busy after open
      Approach: mocked `withProvider` invokes the action; `mockProvider.search` rejects with `GraphBusyError` or `code: 'GRAPH_BUSY'`; route the rejection through `handleError`; assert `process.exit` was called with `3` and no host-managed pre-open lock probe ran
      (Req: Error cases, Search behaviour, scenario: Provider busy or stale exits with code 3, scenario: Search surfaces provider busy after open)

- [x] 8.7 Add `GRAPH_PROVIDER_STALE` exit-3 coverage
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search` — provider stale after open
      Approach: same path as the busy case, with `code: 'GRAPH_PROVIDER_STALE'`; assert `process.exit` was called with `3`
      (Req: Error cases, scenario: Provider busy or stale exits with code 3)

- [x] 8.8 Assert successful search does not call `process.exit(0)`
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search` — successful completion
      Approach: run a successful search with the existing mocks; assert `process.exit` was not called with `0`
      (Req: Search behaviour, scenario: Successful search returns after provider close)

- [x] 8.9 Add typed CodeGraphProvider mock helper
      `packages/sdk/test/orchestration/run-graph-search.spec.ts`: `createMockGraphProvider` — complete provider mock
      Approach: copy the `satisfies CodeGraphProvider` helper from `run-graph-impact.spec.ts`; unused methods stay `vi.fn()`; apply per-test overrides
      (Req: sdk:run-graph-search no-op; testing: Port mocks are typed)

- [x] 8.10 Add typed SDK host and config fixtures
      `packages/sdk/test/orchestration/run-graph-search.spec.ts`: `createSearchHost` — typed `SdkHostContext` and `SpecdConfig`
      Approach: fill every required `SpecdConfig` field; kernel `project.getConfig.execute` returns that config; unused kernel members throw `new Error('not implemented')`; remove every `as any` and `as unknown as`
      (Req: sdk:run-graph-search no-op; conventions: No any)

- [x] 8.11 Assert file-match payload forwarding without `any`
      `packages/sdk/test/orchestration/run-graph-search.spec.ts`: `runGraphSearch` — file matches
      Approach: provider `search` returns a file match with `range`, `matchedText`, `matchKind: 'full-query'`, `sourceToken`, and optional `snippet`; assert those fields are forwarded unchanged; assert `'configRelativePath' in result.files[0]` is `false`; do not use `matchKind: 'content'`
      (Req: Output format, sdk:run-graph-search)

- [x] 8.12 Re-run existing graph-search CLI tests after help and exit-3 changes
      `packages/cli/test/commands/graph-search.spec.ts`: existing command, filter, compact-output, and declaration-text cases
      Approach: keep coverage for command signature, category filters, compact default, `--detailed`, `--docs`, and `otherMatches`
      (Req: Command signature, Command signature (filters), Compact default output and --detailed flag, Cross-category otherMatches in filtered search, Reference-aware symbol results, Semantic-first candidate lanes)

## 9. Follow-up: CLI reference

- [x] 9.1 Add `--docs` and `--detailed` to the CLI reference options table
      `docs/cli/cli-reference.md`: `### graph search` options table — document the current flags
      Approach: add `--docs` and `--detailed` rows matching `docs/cli/graph.md`; keep existing category, filter, and format rows
      (Req: Declaration text in search output, Compact default output and --detailed flag)

- [x] 9.2 Document the compact default search schema in the CLI reference
      `docs/cli/cli-reference.md`: `### graph search` — replace nested `range` wording
      Approach: document `exactSymbols` / `relatedSymbols` with `workspace`, `selector`, `line`; compact file matches as `line`, `col`, `text`, plus `snippet` with `--snippet`; document `otherMatches`, `meta`, `omitted`, and selector format `<projectRelativePath>:<kind>:<qualifiedIdentifier>`
      (Req: Declaration text in search output, Compact default output and --detailed flag, Cross-category otherMatches in filtered search, Output format)

- [x] 9.3 Replace the nested JSON example in the CLI reference
      `docs/cli/cli-reference.md`: `### graph search` examples — compact file-match JSON
      Approach: replace the nested `range` / `provenance` example with the compact JSON example from design.md using `line`, `col`, and `text`
      (Req: Compact default output and --detailed flag, Output format, scenario: CLI reference documents the compact search schema)

- [x] 9.4 Document LF/CRLF file ranges in the CLI reference
      `docs/cli/cli-reference.md`: `### graph search` — file `line`/`col` and snippet ranges
      Approach: add one sentence that file `line`/`col` and snippet ranges treat LF and CRLF as equivalent line breaks; do not claim that lone CR is a line break
      (Req: Source line endings, scenario: CLI reference documents the compact search schema)

- [x] 9.5 Keep LF/CRLF sentences in graph command docs and the user guide
      `docs/cli/graph.md` and `docs/guide/code-graph.md`: existing `--files` / Files bullets
      Approach: leave the current LF/CRLF sentences; confirm neither file claims that lone CR is a line break
      (Req: Source line endings, Declaration text in search output)

## 10. Follow-up: verification commands

- [x] 10.1 Run code-graph search and SQLite candidate tests
      `packages/code-graph`: Vitest files for `SearchCodeGraph` and `SqliteGraphStore`
      Approach: `pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts` and `pnpm --filter @specd/code-graph test -- test/infrastructure/sqlite/sqlite-graph-store.spec.ts`
      (Req: Search behaviour, Source line endings, Source-content search candidates)

- [x] 10.2 Run CLI graph-search tests
      `packages/cli`: `graph-search.spec.ts`
      Approach: `pnpm --filter @specd/cli test -- test/commands/graph-search.spec.ts`
      (Req: Error cases, Search behaviour, Declaration text in search output, Compact default output and --detailed flag)

- [x] 10.3 Run SDK run-graph-search tests
      `packages/sdk`: `run-graph-search.spec.ts`
      Approach: `pnpm --filter @specd/sdk test -- test/orchestration/run-graph-search.spec.ts`
      (Req: Output format)

- [x] 10.4 Smoke-test help and file search
      `packages/cli`: `specd graph search`
      Approach: `node packages/cli/dist/index.js graph search --help`; expect header `JSON/TOON output schema:`; then `node packages/cli/dist/index.js graph search "SearchCodeGraph" --files --format toon` and the same query with `--snippet`; expect `line`/`col` and snippet previews
      (Req: Output format, Source line endings, Declaration text in search output)

- [x] 10.5 Check documentation after the CLI-reference rewrite
      `docs/cli/cli-reference.md`, `docs/cli/graph.md`, `docs/guide/code-graph.md`
      Approach: confirm the CLI reference documents the compact schema, `otherMatches`, `--detailed`, `--docs`, universal selectors, compact `line`/`col`/`text` file matches, and the LF/CRLF sentence; confirm the other two docs keep the LF/CRLF sentence and do not claim lone CR is a line break
      (Req: Declaration text in search output, Source line endings, scenario: CLI reference documents the compact search schema)

## 11. Follow-up: `--file` symbol lanes and compact docs

- [x] 11.1 Add `matchesSearchFilePattern`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `matchesSearchFilePattern` — reuse the SQLite `searchSymbols` glob
      Approach: escape `.`, replace `*` with `.*`, anchor `^...$`, compare case-insensitively; add JSDoc
      (Req: Command signature (filters))

- [x] 11.2 Filter grouped symbol results by `--file`
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.executeSymbols` — drop groups with no matching declaration, hit, or binding surface
      Approach: after kind filtering and before sort/slice, keep a group only when at least one declaration `location.filePath`, hit `symbol.filePath`, or public-binding `surface` matches `options.filePattern`
      (Req: Command signature (filters), Semantic-first candidate lanes, scenario: Filter by file path wildcard)

- [x] 11.3 Apply `--file` to qualified-target lookup
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.exactQualifiedTargets` — stop requiring `:` in `filePattern`
      Approach: when `filePattern` is present, keep a target only when a declaration path or `surface` matches `matchesSearchFilePattern`
      (Req: Command signature (filters), scenario: Exact file selector constrains symbol results)

- [x] 11.4 Update `--file` help text
      `packages/cli/src/commands/graph/search.ts`: `--file <path>` option description
      Approach: change the help string to `filter symbols and source files by file path (supports * wildcards)`
      (Req: Command signature, Command signature (filters))

- [x] 11.5 Add wildcard `--file` symbol coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph symbols — `*/composition/*`
      Approach: index `create` in a composition file and in `plugin-agent-codex/src/index.ts`; search with `filePattern: '*/composition/*'`; assert only composition paths remain
      (Req: Command signature (filters), scenario: Filter by file path wildcard)

- [x] 11.6 Add exact `--file` symbol coverage
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph symbols — canonical file path
      Approach: search with `filePattern` equal to one indexed file canonical path; assert every returned declaration path matches that file
      (Req: Command signature, scenario: Exact file selector accepts every supported path form, scenario: Exact file selector constrains symbol results)

- [x] 11.7 Assert secondary search keeps `filePattern`
      `packages/sdk/test/orchestration/run-graph-search.spec.ts`: `runGraphSearch` — filtered `otherMatches`
      Approach: call with a strict category subset and `filePattern`; assert the secondary `provider.search` request still includes that `filePattern`
      (Req: Cross-category otherMatches in filtered search, scenario: File filter constrains otherMatches symbols)

- [x] 11.8 Assert `--file` help mentions source files
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search --help`
      Approach: assert help contains `filter symbols and source files by file path`
      (Req: Command signature (filters))

- [x] 11.9 Update user-guide omission notices
      `docs/guide/code-graph.md`: **Omission Notices in Human & Structured Output**
      Approach: document compact text `ℹ Excluded: …`, compact JSON/TOON `omitted`, and detailed `omittedCounts` plus `Excluded from results:`; keep frontmatter unchanged
      (Req: Output format, Declaration text in search output, Compact default output and --detailed flag)

- [x] 11.10 Confirm CLI reference `--file` wording
      `docs/cli/cli-reference.md`: `### graph search` `--file` row
      Approach: keep `--file` described as a path filter for selected categories; do not describe nested `range` objects
      (Req: Command signature, Declaration text in search output)

- [x] 11.11 Re-run search tests after the `--file` filter
      `packages/code-graph`, `packages/cli`, `packages/sdk`
      Approach: run the three search test files from design.md Testing
      (Req: Command signature (filters), Output format)

- [x] 11.12 Smoke-test `--file` and the unique no-results query
      `packages/cli`: `specd graph search`
      Approach: `node packages/cli/dist/index.js graph search "create" --file "*/composition/*" --symbols --format json` must return only composition paths; `node packages/cli/dist/index.js graph search "qqqqzzzzxxxx9999uniquetoken" --format text` must print `No results found for "qqqqzzzzxxxx9999uniquetoken".`
      (Req: Command signature (filters), Output format, scenario: No results, scenario: Filter by file path wildcard)

## 12. Follow-up: document `--file`, CLI errors, and remaining docs

- [x] 12.1 Honour `filePattern` in SQLite `searchDocuments`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `searchDocuments` — filter documents by path
      Approach: after workspace and exclude filters, if `options.filePattern` is set, keep a row only when the anchored case-insensitive glob matches `row.path` or `row.project_relative_path`; apply the filter before `slice(0, limit)`
      (Req: Search with primary-identity prioritization, Search category)

- [x] 12.2 Honour `filePattern` in the in-memory document search double
      `packages/code-graph/test/helpers/in-memory-graph-store.ts`: `searchDocuments` — same keep rule as SQLite
      Approach: keep a document when `path` or `projectRelativePath` matches the anchored glob; apply the filter before the result limit
      (Req: Search with primary-identity prioritization, Search category)

- [x] 12.3 Drop unmatched documents in unified search
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.execute` — keep documents whose path matches `--file`
      Approach: after `store.searchDocuments`, keep a hit only when `matchesSearchFilePattern` matches `document.path` or `document.projectRelativePath`; apply before document limiting and `otherMatches` collection
      (Req: Command signature (filters), Search category, scenario: File filter constrains document results)

- [x] 12.4 Normalize a unique exact document selector
      `packages/code-graph/src/composition/code-graph-provider.ts`: `CodeGraphProviderImpl.search` — rewrite unique document selectors
      Approach: resolve the selector; if exactly one file remains, keep the current file rewrite and `exactFile: true`; if exactly one document remains, rewrite `filePattern` to that document canonical path and do not set `exactFile`; otherwise keep the original pattern
      (Req: Code Graph-orchestrated search surface, scenario: Provider normalizes exact file filters, scenario: Unified search applies filePattern to documents)

- [x] 12.5 Extract `--format` in the process-level CLI catch
      `packages/cli/src/index.ts`: `formatFromArgv` — pass argv format into `handleError`
      Approach: add the JSDoc helper; scan `--format <value>` and `--format=<value>`; last occurrence wins; call `handleError(err, formatFromArgv(process.argv))`
      (Req: Structured error output, scenario: CLI validation error produces structured output)

- [x] 12.6 Preserve typed graph-search validation codes
      `packages/cli/src/commands/graph/search.ts`: action catches — stop rewrapping Specd errors as `CLI_ERROR`
      Approach: if the caught value is a `SpecdError` or `{ specd: true, code }`, call `handleError(err, opts.format)`; otherwise keep `cliError` with the current message and `opts.format`; do not wrap `InvalidFormatError`
      (Req: Structured error output)

- [x] 12.7 Report `withProvider` host-context failures with format
      `packages/cli/src/commands/graph/with-provider.ts`: `withProvider` — move host-context construction into `try`
      Approach: build `options?.host ?? createGraphHostContext(...)` inside the existing `try`; keep `handleError(err, format)` in `catch`
      (Req: withProvider delegates to withOpenGraphProvider, scenario: Host-context failure before provider open is format-aware)

- [x] 12.8 Update `--file` help to mention documents
      `packages/cli/src/commands/graph/search.ts`: `--file <path>` option description
      Approach: change the help string to `filter symbols, source files, and documents by file path (supports * wildcards)`
      (Req: Command signature, Command signature (filters))

- [x] 12.9 Add SQLite and contract coverage for document `filePattern`
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` and `packages/code-graph/test/domain/ports/graph-store.contract.ts`: `searchDocuments`
      Approach: upsert two documents with different paths; call `searchDocuments` with `filePattern`; assert only matching documents return and the filter runs before the limit
      (Req: Search with primary-identity prioritization, scenario: Document search honours filePattern)

- [x] 12.10 Add use-case coverage for document `--file` and barrel surfaces
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: SearchCodeGraph documents and symbols
      Approach: two documents with the same token, search with `filePattern` matching one path; barrel export whose surface matches `--file` while the declaration lives elsewhere must remain
      (Req: Command signature (filters), scenario: File filter constrains document results, scenario: File filter keeps a matching public-binding surface)

- [x] 12.11 Add CLI coverage for unique no-results, omission prefixes, and `--file` help
      `packages/cli/test/commands/graph-search.spec.ts`: `graph search`
      Approach: assert unique token `qqqqzzzzxxxx9999uniquetoken`; assert compact `Excluded:` and detailed `Excluded from results:`; assert help mentions documents; keep compact `omitted` versus detailed `omittedCounts`
      (Req: Output format, Command signature (filters), scenario: No results, scenario: Omission notice displayed in text mode when search prunes non-admitted files)

- [x] 12.12 Add structured-error coverage for argv format and host-context failure
      `packages/cli/test/handle-error.spec.ts` and graph CLI tests: process catch and `withProvider`
      Approach: `--format json` plus a process-level error emits structured stdout with the typed code; host-context construction failure with `--format json` emits structured stdout
      (Req: Structured error output, withProvider delegates to withOpenGraphProvider, scenario: Host-context failure before provider open is format-aware)

- [x] 12.13 Assert derived graph directories use `configPath`
      `packages/core` config tests or `createCodeGraphProvider` coverage: derived graph root
      Approach: if a test already asserts derived directories, expect `{configPath}/graph` and `{configPath}/tmp`; otherwise add that assertion; do not move the on-disk database
      (Req: Config path and derived directories, scenario: specdPath defaults to repo-local .specd directory)

- [x] 12.14 Update `docs/cli/graph.md` search options
      `docs/cli/graph.md`: graph search Options table and Files bullet
      Approach: add `--file`, `--snippet`, `--kind`, and `--documents`; state that `--file` filters symbols, source files, and documents; keep LF/CRLF; add lone-CR non-break; note compact `omitted` MAY be absent when empty
      (Req: Declaration text in search output, Source line endings, Command signature)

- [x] 12.15 Update `docs/guide/code-graph.md` search prose
      `docs/guide/code-graph.md`: search section and **Source File Content Search (`--files`)**
      Approach: document `--file`; replace “match kind, source range” with compact `line`/`col`/`text`; keep LF/CRLF; add lone-CR non-break; keep compact versus detailed omission notices; keep frontmatter unchanged
      (Req: Declaration text in search output, Source line endings)

- [x] 12.16 Update `docs/cli/cli-reference.md` `--file` and line-ending wording
      `docs/cli/cli-reference.md`: `### graph search`
      Approach: `--file` names symbols, source files, and documents; keep compact schema; add lone-CR non-break; document that compact JSON/TOON MAY omit empty `omitted`
      (Req: Declaration text in search output, Source line endings, Compact default output and --detailed flag)

- [x] 12.17 Align the services storage-root example
      `docs/code-graph/services.md`: storageRoot example
      Approach: if the example still shows `.specd/graph`, change it to `.specd/config/graph`; do not move any database
      (Req: Config path and derived directories)

- [x] 12.18 Re-run search, store, CLI, and SDK tests
      `packages/code-graph`, `packages/cli`, `packages/sdk`
      Approach: run the search, SQLite, graph-search, handle-error, and run-graph-search test files from design.md Testing
      (Req: Command signature (filters), Search category, Structured error output, Source line endings)

- [x] 12.19 Smoke-test document `--file`, unique no-results, and structured invalid format
      `packages/cli`: `specd graph search`
      Approach: document search with `--file "docs/cli/*"` returns only matching documents; unique token prints the no-results sentence; `graph search "kernel" --format json --format invalid` emits structured JSON when format json is requested
      (Req: Command signature (filters), Output format, Structured error output)

## 13. Follow-up: project-relative wildcard `--file`

- [x] 13.1 Match SQLite `searchSymbols` against `projectRelativePath`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `searchSymbols` — keep a symbol when the selector matches either path form
      Approach: keep the existing anchored case-insensitive glob; keep a row when it matches `row.file_path` or `row.project_relative_path`; apply the filter before the result slice
      (Req: Search with primary-identity prioritization, scenario: Symbol search honours filePattern on projectRelativePath)

- [x] 13.2 Match SQLite source-content candidates against `projectRelativePath`
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: `searchSourceCandidates` — replace canonical-only GLOB
      Approach: when `query.filePattern` is set, keep a candidate only when the same anchored glob used by `searchSymbols` matches `f.path` or `f.project_relative_path`; apply that filter before OFFSET/LIMIT paging; keep the 512 clamp, ranking SQL, and cursor behaviour
      (Req: Source-content candidate query, scenario: Source-content candidates honour filePattern on projectRelativePath)

- [x] 13.3 Match in-memory `searchSymbols` against `projectRelativePath`
      `packages/code-graph/test/helpers/in-memory-graph-store.ts`: `searchSymbols` — same keep rule as SQLite
      Approach: replace the unanchored canonical-only regex; keep a symbol when the anchored glob matches `sym.filePath` or `sym.projectRelativePath`; apply before the result limit
      (Req: Search with primary-identity prioritization, scenario: Symbol search honours filePattern on projectRelativePath)

- [x] 13.4 Match in-memory source-content candidates against `projectRelativePath`
      `packages/code-graph/test/helpers/in-memory-graph-store.ts`: `searchSourceContentCandidates` — keep a file when either path form matches
      Approach: keep the anchored glob; test `file.path` or `file.projectRelativePath`; apply before paging
      (Req: Source-content candidate query, scenario: Source-content candidates honour filePattern on projectRelativePath)

- [x] 13.5 Keep grouped symbols when either path form matches
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.executeSymbols` — dual-path keep rule
      Approach: after grouping and kind filtering, keep a group when a declaration `location.filePath` or `location.projectRelativePath`, a hit `symbol.filePath` or `symbol.projectRelativePath`, or a public-binding `surface` matches `matchesSearchFilePattern`; apply before sort/slice
      (Req: Command signature (filters), scenario: Filter by file path wildcard)

- [x] 13.6 Keep qualified targets when either path form matches
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.exactQualifiedTargets` — dual-path keep rule
      Approach: keep a target when a declaration `location.filePath`, `location.projectRelativePath`, or the target `surface` matches; apply for wildcards and exact selectors, including project-relative wildcards
      (Req: Command signature (filters), scenario: Filter by file path wildcard)

- [x] 13.7 Drop unmatched source-file candidates in file search
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `SearchCodeGraph.searchFiles` — safety-net dual-path filter
      Approach: after a candidate page returns, if `input.filePattern` is set, skip a candidate whose `candidate.file.path` and `candidate.file.projectRelativePath` both fail `matchesSearchFilePattern`
      (Req: Command signature (filters), scenario: Project-relative wildcard file filter constrains source files)

- [x] 13.8 Update `matchesSearchFilePattern` JSDoc for both path forms
      `packages/code-graph/src/application/use-cases/search-code-graph.ts`: `matchesSearchFilePattern` — document that callers test canonical path and `projectRelativePath`
      Approach: keep the existing glob implementation; change the `@param filePath` JSDoc to say canonical graph file path or project-relative path
      (Req: Command signature (filters))

- [x] 13.9 Add use-case tests for project-relative wildcard `--file`
      `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`: symbol and file search — project-relative wildcards
      Approach: `filePattern: 'packages/code-graph/src/composition/*'` keeps composition symbols and drops out-of-path symbols; `filePattern: 'packages/sdk/**'` keeps an SDK source file whose canonical path is `sdk:src/...` and drops a CLI file
      (Req: Command signature (filters), scenario: Filter by file path wildcard, scenario: Project-relative wildcard file filter constrains source files)

- [x] 13.10 Add store tests for project-relative `filePattern`
      `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts` and `packages/code-graph/test/domain/ports/graph-store.contract.ts`: `searchSymbols` and `searchSourceContentCandidates`
      Approach: upsert files with canonical `sdk:src/a.ts` / `cli:src/b.ts` and project-relative `packages/sdk/src/a.ts` / `packages/cli/src/b.ts`; call both methods with `filePattern: 'packages/sdk/**'`; assert only the SDK rows remain and the filter runs before the limit
      (Req: Search with primary-identity prioritization, Source-content candidate query)

- [x] 13.11 Add CLI coverage for the documented SDK wildcard
      `packages/cli/test/commands/graph-search.spec.ts`: graph search `--file` — documented project-relative example
      Approach: when the CLI harness can observe live or richly mocked results, assert `graph search "implementation review" --files --file "packages/sdk/**"` returns at least one file whose `projectRelativePath` is under `packages/sdk/`
      (Req: Command signature (filters), scenario: Project-relative wildcard file filter constrains source files)

- [x] 13.12 Document dual-path `--file` matching in `docs/cli/graph.md`
      `docs/cli/graph.md`: graph search `--file` option
      Approach: keep the existing `--file` row; add that a wildcard matches the canonical graph path or `projectRelativePath`
      (Req: Declaration text in search output, Command signature (filters))

- [x] 13.13 Document dual-path `--file` matching in `docs/guide/code-graph.md`
      `docs/guide/code-graph.md`: search section `--file` prose
      Approach: keep `--file` as a path filter for symbols, source files, and documents; add that a wildcard matches the canonical graph path or `projectRelativePath`; keep the documented `packages/sdk/**` example
      (Req: Declaration text in search output, Command signature (filters))

- [x] 13.14 Document dual-path `--file` matching in `docs/cli/cli-reference.md`
      `docs/cli/cli-reference.md`: `### graph search` `--file` row and example
      Approach: keep `--file` naming symbols, source files, and documents; add that `--file` matches the canonical graph path or `projectRelativePath`; keep `specd graph search "implementation review" --files --file "packages/sdk/**" --snippet`
      (Req: Declaration text in search output, Command signature (filters))

- [x] 13.15 Rebuild `@specd/code-graph` so SQLite worker tests see source edits
      `packages/code-graph`: compiled `dist/infrastructure/sqlite/sqlite-worker.js`
      Approach: run `pnpm --filter @specd/code-graph build` after the SQLite matcher changes, because store tests load the compiled worker
      (Req: Search with primary-identity prioritization, Source-content candidate query)

- [x] 13.16 Re-run search, store, and CLI tests
      `packages/code-graph` and `packages/cli`
      Approach: run the search, SQLite, graph-store contract, and graph-search test files from design.md Testing
      (Req: Command signature (filters), Search with primary-identity prioritization, Source-content candidate query)

- [x] 13.17 Smoke-test project-relative wildcard `--file`
      `packages/cli`: `specd graph search`
      Approach: `node packages/cli/dist/index.js graph search "implementation review" --files --file "packages/sdk/**" --limit 5 --format json` returns at least one file under `packages/sdk/`; `node packages/cli/dist/index.js graph search "create" --symbols --file "packages/code-graph/src/composition/*" --limit 5 --format json` returns composition symbols
      (Req: Command signature (filters), scenario: Project-relative wildcard file filter constrains source files, scenario: Filter by file path wildcard)

## 14. Follow-up: literal `--file` and SQL filtering

- [x] 14.1 Add `compileFilePattern` / `matchesFilePattern` in `code-graph/src/domain/services/matches-file-pattern.ts` and export both from `src/index.ts`
- [x] 14.2 Add `matches-file-pattern.spec.ts` with literal metacharacter, wildcard, case, and backslash cases
- [x] 14.3 Use the shared matcher in `search-code-graph.ts`; delete its local helpers
- [x] 14.4 Use it in `sqlite-graph-database.ts` `searchSymbols` / `searchDocuments`; delete the local helpers
- [x] 14.5 Replace the `searchSourceCandidates` scan loop with the `LIKE … ESCAPE` filter
- [x] 14.6 Use it in `in-memory-graph-store.ts`; delete its local matchers
- [x] 14.7 Make `hasWildcard` in `code-graph-provider.ts` test `*` only
- [x] 14.8 Add store and contract tests for literal patterns and filtered multi-page candidates
- [x] 14.9 Add use-case and provider tests for `(auth)`, `[id]`, `a+b` selectors

## 15. Follow-up: offsets and `otherMatches`

- [x] 15.1 Add `foldCase` and use it for content and tokens in `findSourceMatches`
- [x] 15.2 Add the `İ` offset test
- [x] 15.3 Use `matchesFilePattern` in `run-graph-search.ts`; delete its local helpers
- [x] 15.4 Return `path` and `line` from the same file in `selectOtherMatchSymbolLocation`
- [x] 15.5 Add SDK tests for the barrel-surface line and the filtered `otherMatches`

## 16. Follow-up: compact snippet blocks

- [x] 16.1 Move `renderSnippetBlock` to `commands/graph/render-snippet-block.ts`
- [x] 16.2 Add `includeSnippetRange` to `projectCompactSearch` and pass it for text output only
- [x] 16.3 Render labeled blocks for the four categories in `formatCompactSearchText`
- [x] 16.4 Add CLI tests for text blocks and unchanged JSON/TOON

## 17. Follow-up: errors and logs

- [x] 17.1 Export `isDiagnosticsRequested` from `helpers/cli-context.ts`
- [x] 17.2 Print stacks in `cliError` only on request; pass `stack` from every `handleError` branch
- [x] 17.3 Emit `UNEXPECTED_ERROR` for unexpected and non-`Error` throws, logging the stack at debug only
- [x] 17.4 Update `handle-error.spec.ts`
- [x] 17.5 Send pino console destinations to fd 2 and select the CLI format from `process.stderr.isTTY`
- [x] 17.6 Add the pino console stderr test

## 18. Follow-up: docs and verification

- [x] 18.1 Update `docs/cli/cli-reference.md` (wildcard rule, snippet blocks, stack rule, `UNEXPECTED_ERROR`, stderr logs)
- [x] 18.2 Update `docs/cli/graph.md` (wildcard rule, snippet blocks)
- [x] 18.3 Update `docs/guide/configuration.md` (`logging.level` is the file level)
- [x] 18.4 Build core, code-graph, sdk, cli; run their test suites, typecheck, and lint
- [x] 18.5 Run the manual checks from design.md "Testing for this section"

## 19. Follow-up: `--file` and specs

- [x] 19.1 Reject `--file` when `--specs` is the only selector
      packages/cli/src/commands/graph/search.ts: action
      Approach: next to the `--config`/`--path` check, `cliError('--file does not apply to specs; add --symbols, --files or --documents, or remove --file', opts.format, 1)`
      (Req: Error cases)
- [x] 19.2 Warn when `--specs` runs with other selectors and `--file`
      packages/cli/src/commands/graph/search.ts: action
      Approach: after argument validation write `warning: --file does not apply to specs; spec results are not filtered` once to stderr
      (Req: Command signature (filters))
- [x] 19.3 State the rule in the `--file` help text
      packages/cli/src/commands/graph/search.ts: `--file` option
      Approach: append `; does not apply to specs`
      (Req: Declaration text in search output)
- [x] 19.4 Test error, warning, no-warning cases and help
      packages/cli/test/commands/graph-search.spec.ts
      Approach: specs only: exit 1, no provider, json error; mixed: one warning, stdout parses; no selector and `--symbols`: silent
      (Req: Command signature (filters))
- [x] 19.5 Test that `spec` `otherMatches` survive a file filter
      packages/sdk/test/orchestration/run-graph-search.spec.ts
      Approach: mock a spec secondary match with `file` set; expect it returned
      (Req: sdk:run-graph-search Cross-category secondary matches)

## 20. Follow-up: stack traces and codes on bypassing error paths

- [x] 20.1 Route context-resolution failures to `handleError`
      packages/cli/src/commands/graph/{search,hotspots,impact,index-graph,stats,why}.ts
      Approach: catch body becomes `handleError(err, opts.format)`; delete `isTypedCliError`
      (Req: cli:entrypoint Error message format)
- [x] 20.2 Route `parseGraphKinds` failures to `handleError`
      packages/cli/src/commands/graph/{search,hotspots,impact}.ts
      Approach: catch body becomes `handleError(err, format)`
      (Req: cli:entrypoint Error message format)
- [x] 20.3 Keep exit 3 and add code and stack on indexing failures
      packages/cli/src/commands/graph/index-graph.ts
      Approach: typed: `cliError(err.message, opts.format, 3, err.code, { stack: err.stack })` (diagnostics rendering unchanged); untyped: `handleError`
      (Req: cli:entrypoint Error message format)
- [x] 20.4 Pass stack in guide error handler
      packages/cli/src/commands/guide/index.ts: handleGuideError
      Approach: add `stack` to the options of every `cliError` call
      (Req: Guide stack traces follow the shared rule)
- [x] 20.5 Pass stack in guide-sdk error handler
      packages/cli/src/commands/guide-sdk/index.ts: handleGuideSdkError
      Approach: add `stack` to the options of every `cliError` call
      (Req: Guide stack traces follow the shared rule)
- [x] 20.6 Print stack for invalid transitions on request
      packages/cli/src/commands/change/transition.ts
      Approach: in the `InvalidStateTransitionError` branch write `err.stack` to stderr when `isDiagnosticsRequested()`
      (Req: cli:entrypoint Error message format)
- [x] 20.7 Pass stack on invalid optimizations JSON
      packages/cli/src/commands/spec/optimizations.ts
      Approach: `cliError(..., format, 1, 'CLI_ERROR', { stack })`
      (Req: cli:entrypoint Error message format)
- [x] 20.8 Test graph context failures
      packages/cli/test/commands/graph-{search,hotspots,impact,index,stats,why-errors}.spec.ts
      Approach: typed code kept; stack with `-v`, none without
      (Req: cli:entrypoint Error message format)
- [x] 20.9 Test invalid `--kind` stacks
      packages/cli/test/commands/graph-{search,hotspots,impact}.spec.ts
      Approach: stack with `-v`, none without
      (Req: cli:entrypoint Error message format)
- [x] 20.10 Test indexing failure output
      packages/cli/test/commands/graph-index.spec.ts
      Approach: exit 3, own code, stack only with `-v`, with and without diagnostics
      (Req: cli:entrypoint Error message format)
- [x] 20.11 Test guide, transition and optimizations stacks
      packages/cli/test/commands/{guide/,guide-sdk/,change-transition.spec.ts,spec-optimizations.spec.ts}
      Approach: stack with `-v`, none without
      (Req: cli:entrypoint Error message format)

## 21. Follow-up: docs and verification

- [x] 21.1 Document `--file` with specs
      docs/cli/cli-reference.md, docs/cli/graph.md
      Approach: state that `--file` does not apply to specs, the error and the warning
      (Req: Declaration text in search output)
- [x] 21.2 Build, test, typecheck and lint
      repository root
      Approach: `pnpm build` (regenerates guides), `pnpm test`, `pnpm typecheck`, `pnpm lint`
      (Req: Command signature (filters))
- [x] 21.3 Run the manual checks
      temporary project
      Approach: specs-only error, mixed warning, `-v guide nope` stack, `graph hotspots --config /nonexistent.yaml --format json` code
      (Req: cli:entrypoint Error message format)
