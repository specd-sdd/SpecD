# Proposal: graph-search-file-source-perf

## Motivation

`specd graph search` file source-content matching is slow because `SearchCodeGraph.searchFiles` repeats work proportional to matches times file size, and it pages the store in small FTS batches. This change removes that avoidable work while keeping LF and CRLF file-search results identical. After full verification, the same change also closes remaining search-surface and CLI-contract gaps found by the compliance audit, including project-relative wildcard `--file` matching.

## Current behaviour

`SearchCodeGraph.searchFiles` in `packages/code-graph/src/application/use-cases/search-code-graph.ts` verifies FTS candidates against persisted `FileNode.content`. The working tree already contains the performance implementation: a per-file line index, one snippet split, and 512-row candidate pages that still exhaust every page. LF and CRLF ranges and snippets match. A lone `\r` stays inside the line, matching archived file search, symbol/parser locations, and Tree-sitter, which does not treat CR as a line break.

`--file` now constrains every symbol lane, including public-binding and logical-id lookups. Compact default output uses `omitted` and `ℹ Excluded: …`. `--detailed` keeps `omittedCounts` and `Excluded from results:`. Help, CLI reference compact schema, exit 3, and `process.exit(0)` wording are already aligned. Document search honours `filePattern` against canonical `path` or `projectRelativePath`. Exact unique `--file` selectors rewrite to one canonical file or document.

Full verification and the compliance audit left these gaps:

- Merged `cli:graph-search` still says returned symbol declaration paths MUST match `--file`. Implementation keeps a grouped symbol when a public-binding surface matches even if the declaration lives elsewhere. The user chose to keep that binding-surface match and relax the MUST.
- Compact JSON/TOON omits the `omitted` key when every count is zero. The user chose to keep that omission and align the compact requirement.
- `docs/cli/graph.md` search options omit `--file` and `--snippet`. `docs/guide/code-graph.md` `--files` prose still says “match kind, source range”.
- CLI tests do not lock the unique no-results token, exact omission prefixes, barrel `--file`, or exact selector forms.
- Lone CR stays inside the line, which matches this change’s spec and the user’s decision, but `cli:graph-search` and the docs do not record that this file-search line model is a scoped exception to a literal reading of `_global/cross-platform`.
- `core:config` names `{specdPath}/graph` as the graph persistence root. `createCodeGraphProvider` opens `{configPath}/graph`. The user chose to align the spec to the implemented location.
- Document search ignores `filePattern`. The user chose to apply `--file` to documents as well as symbols and source files.
- CLI structured-error handling is incomplete: invalid `--format` skips structured stdout, and some validation errors are rewrapped as `CLI_ERROR`. The user chose to fix the global CLI error path, not only `graph search`.
- Wildcard `--file` for symbols and source files matches only the canonical graph path. Live `specd graph search "implementation review" --files --file "packages/sdk/**"` returns no file hits, while the same query without `--file` finds `packages/sdk/src/orchestration/build-implementation-review.ts`. Document wildcards such as `docs/cli/*` already match `projectRelativePath`. `docs/cli/cli-reference.md` still documents the project-relative `--files --file "packages/sdk/**"` example. The user chose to make wildcard `--file` match canonical path or `projectRelativePath` for symbols and source files, the same way documents already do.

## Proposed solution

Keep the observable file-search contract for ranking, suppression, limits, `otherMatches`, and LF/CRLF output. Keep the implemented line index, snippet split, and 512-row page exhaustion. Keep lone CR inside the line.

Then close the remaining gaps:

1. Relax `cli:graph-search` so a symbol group may remain when a declaration path, hit path, or public-binding surface matches `--file`. Returned source-file paths still MUST match. Document results, once `--file` applies to them, MUST match the selector.
2. Align the compact requirement so compact JSON/TOON uses `omitted`, omits zero-valued counts, and MAY omit the `omitted` key when every count is zero and there is no `expandCommand`.
3. Document the lone-CR non-break as the file-search line model for this change. Do not change `LineIndex`.
4. Update `docs/cli/graph.md` and `docs/guide/code-graph.md` for `--file`, `--snippet`, compact `line`/`col`/`text`, and compact versus detailed omission.
5. Add the missing CLI and use-case tests.
6. Change `core:config` so the graph persistence root is `{configPath}/graph` and the graph scratch directory is `{configPath}/tmp`.
7. Apply `--file` / `filePattern` to document search in the store and use case, including `otherMatches` document entries.
8. Fix the global CLI error path so `--format json|toon` emits structured stdout for validation and format errors, typed error codes are preserved, and `withProvider` reports host-context failures with the active format.
9. Make wildcard `--file` match a symbol, source file, or document when the selector matches the canonical graph path or `projectRelativePath`. Exact unique selectors still rewrite to one canonical identity. Keep the documented `packages/sdk/**` example working.

A later full verification found further gaps, which this change also closes:

10. `--file` compiles its value as a regular expression with only `.` and `*` escaped, so paths containing `()`, `+` or `[]` match nothing and `*(` or `*[` crash. `*` becomes the only wildcard, through one shared matcher.
11. With `--file`, source candidates are filtered in JavaScript and every page re-reads earlier rows. Move the filter back into the SQLite query with `LIKE … ESCAPE`, before paging. Measured on this repository it is 4 to 13 times faster than the current filtering and on par with the previous `GLOB`.
12. `otherMatches` can pair a barrel `path` with a declaration `line` from another file. Both must describe the same file.
13. Compact text `--snippet` renders the labeled `snippet @ L` / `>>>` / `<<<` block for every category.
14. Stack traces are printed only for `-v` / `--verbose` or `SPECD_LOG_LEVEL=debug|trace`. `SPECD_DEBUG`, never implemented, is removed from the contract. The project `logging.level` only configures the log file.
15. Console logs go to stderr, and unexpected errors also emit a structured `UNEXPECTED_ERROR` payload on stdout for `json` / `toon`.
16. Case-insensitive source matching keeps offsets aligned with the original content (today `İ` shifts them).

A third full verification, and the decision that followed it, added:

17. `--file` never applied to specs. The command now says so: `--specs` without `--symbols`, `--files` or `--documents` fails when `--file` is given; `--specs` combined with another of them runs, filters the other categories and warns on stderr; help and docs state the rule. `sdk:run-graph-search` narrows its `otherMatches` filter rule to symbol, file and document entries.
18. CLI error paths that bypass `handleError` print no stack trace with `-v`, and some lose the typed error code.

Other `core:config` findings moved to the change `config-contract-gaps`.

Acceptance remains identical LF and CRLF output for path, score, matches, ranges, totals, omitted counts, and snippets. Lone-CR files keep the archived file-search ranges and snippets.

## Specs affected

### New specs

None.

### Modified specs

- `cli:graph-search`: `--file` applies to symbols, source files, and documents. A symbol group remains when a declaration path, hit path, or public-binding surface matches. A wildcard selector matches the canonical graph path or `projectRelativePath`. `--file` does not apply to specs: it is an error when `--specs` is the only category selector, and a stderr warning when combined with others. Compact JSON/TOON MAY omit `omitted` when empty. Source line endings keep the lone-CR non-break and record that scoped file-search rule. Docs named by the declaration-text requirement include `graph.md` option coverage for `--file`.
  - Depends on (added): none
  - Depends on (removed): none

- `code-graph:graph-store`: keep the candidate-query wording already in this change. Apply `filePattern` to document search. Honour `filePattern` for symbols, documents, and source-content candidates against canonical path and `projectRelativePath`. Replace stale “config-relative file paths” wording with `projectRelativePath`.
  - Depends on (added): none
  - Depends on (removed): none

- `code-graph:composition`: unified search shared filters include `filePattern` for the documents category. Exact document selectors normalize the same way as source-file selectors when they uniquely identify one document. Wildcard `filePattern` remains a pattern and matches canonical path or `projectRelativePath`. The path-matching rule is exported from the public package surface as `matchesFilePattern`, so hosts such as `@specd/sdk` apply the same semantics.
  - Depends on (added): none
  - Depends on (removed): none

- `code-graph:document-model`: document search honours the same path filter used by unified search.
  - Depends on (added): none
  - Depends on (removed): none

- `core:config`: derived graph directories are `{configPath}/graph` and `{configPath}/tmp`.
  - Depends on (added): none
  - Depends on (removed): none

- `cli:entrypoint`: stack-trace gating moves to per-invocation diagnostics (`-v` or `SPECD_LOG_LEVEL`); unexpected errors emit structured output; stdout carries no logs.
  - Depends on (added): none
  - Depends on (removed): none

- `cli:graph-cli-context`: `withProvider` format-aware reporting covers host-context construction failures before provider open.
  - Depends on (added): none
  - Depends on (removed): none

- `sdk:run-graph-search`: for symbol, file and document entries, `otherMatches` `path` and `line` describe the same file and honour the file filter; `spec` entries are not filtered.
  - Depends on (added): none
  - Depends on (removed): none

- `core:pino-logger`: the console destination writes every level to stderr.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

Primary edit surface:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`: keep line index, snippet split, 512-row pages, and symbol-lane `--file` filtering. Match `--file` against canonical path or `projectRelativePath` for symbols, source files, and documents.
- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: apply `filePattern` in `searchDocuments`, `searchSymbols`, and `searchSourceCandidates` against both path forms.
- `packages/code-graph/src/composition/code-graph-provider.ts`: normalize exact document selectors when `--file` uniquely identifies a document. Leave wildcard selectors as patterns.
- `packages/code-graph/test/helpers/in-memory-graph-store.ts`: apply the same dual-path `filePattern` keep rule.
- `packages/cli/src/index.ts`, `packages/cli/src/handle-error.ts`, `packages/cli/src/commands/graph/search.ts`, `packages/cli/src/commands/graph/with-provider.ts`: global structured errors, preserved typed codes, format-aware `withProvider` failures.
- `packages/cli/src/commands/graph/{search,hotspots,index-graph,impact}.ts`, `commands/guide/index.ts`, `commands/guide-sdk/index.ts`, `commands/change/transition.ts`: stack traces and typed codes on error paths that bypass `handleError`.
- Tests under `packages/code-graph/test/`, `packages/cli/test/`, and `packages/sdk/test/orchestration/run-graph-search.spec.ts`.
- `docs/cli/graph.md`, `docs/cli/cli-reference.md`, `docs/guide/code-graph.md`.

`createCodeGraphProvider` already derives storage from `config.configPath`. Aligning `core:config` does not move the database.

Overlap accepted by the user: `cli:graph-search`, `sdk:run-graph-search`, and `code-graph:graph-store` are also targeted by other active changes. Archive order needs coordination. Adding `core:config`, `code-graph:composition`, `code-graph:document-model`, and `cli:graph-cli-context` may create further overlap.

## Technical context

Agreed in design and verification:

- Pure performance refactor for LF and CRLF: identical path, score, matches, ranges, totals, omitted counts, and snippets.
- Lone CR stays a non-break in this change. Tree-sitter does not treat CR as a line break. Graph-wide lone-CR handling is a later change. This rewrite documents the scoped file-search rule; it does not amend `_global/cross-platform`.
- Keep exhausting candidate pages. Page size 512 is owned by `SearchCodeGraph.searchFiles`. The store keeps `Math.min(query.limit, 512)`.
- Compact default is the governing default CLI contract. `--detailed` keeps the older detailed payload.
- `--file` keeps a symbol group when a public-binding surface matches, even if declarations live elsewhere.
- Compact JSON/TOON omits the `omitted` key when there is nothing to report.
- `--file` applies to documents.
- Graph persistence root is `{configPath}/graph`.
- Structured CLI errors are fixed on the global CLI path.
- Wildcard `--file` matches canonical path or `projectRelativePath` for symbols, source files, and documents. Exact unique selectors still rewrite to one canonical identity. The documented example `--files --file "packages/sdk/**"` must return SDK source-file hits.
- Out of scope: indexing symbols by file path in `isRepresentedByReturnedSymbol`, computing ranges only for retained matches, materialising match arrays only for the top `limit` files, skipping content load for dropped file categories, graph-wide lone-CR line breaks, `projectRelativePath` query-time recomputation, and moving the on-disk graph database.

- `--file` with specs: rejected only by the CLI. The SDK and Code Graph accept the combination and leave specs unfiltered. Filtering specs by path would be a new feature.

Offsets remain UTF-16 code units. The `\r` that belongs to a CRLF pair must not inflate the column.

## Open questions

None. The user resolved `--file` binding-surface keep, compact `omitted` key omission, docs and test follow-ups, lone-CR documentation, graph-path spec alignment, document `--file` filtering, the global CLI structured-error fix, and project-relative wildcard `--file` matching for symbols and source files.
