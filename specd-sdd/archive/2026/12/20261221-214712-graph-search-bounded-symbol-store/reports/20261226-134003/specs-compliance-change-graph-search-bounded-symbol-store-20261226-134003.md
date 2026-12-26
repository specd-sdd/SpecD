# Spec compliance: graph-search-bounded-symbol-store (20261226-134003)

Verdict: all traced added/modified scenarios pass except one. "Backend hands over no more rows than the limit" is not met as written for specs and documents (F1). Findings: 1 medium, 3 low, 2 info.

## Detailed Findings

## Audit: graph-search-bounded-symbol-store (5 change specs)

### Scope and method

- Specs: code-graph:graph-store, code-graph:sqlite-graph-store, code-graph:composition, sdk:run-graph-search, cli:graph-search.
- Added/modified requirements and scenarios (all deltas) traced to code and tests individually.
- Unchanged scenarios: covered only by the passing package suites, not traced one by one.
- Global specs: consistency checked against the compiled global contracts; cross-platform also read for line endings. Depth-1 dependency specs were seen as summaries only, not loaded in full.

### Execution evidence

- pnpm build, pnpm typecheck, pnpm lint: pass.
- Tests: code-graph 2151/2151, sdk 158/158, cli 1380/1380.
- Manual CLI: `--detailed --format json` symbol hits carry only symbol and score; with `--snippet` also startLine, endLine, snippet. Text snippet block renders. Wildcard `--file` plus `--kind` filters work; regex metacharacter selector raises no error; `--limit 0` rejected by CLI validation.

### Implementation status

| Requirement                                                                                      | Status                                                            | Evidence                                                                          |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| graph-store: filters before limit, no more than limit rows, unique tie-break, non-positive limit | Partial: scenario content clause not met for specs/documents (F1) | sqlite-graph-database.ts searchSymbols/searchSpecs/searchDocuments; toSearchLimit |
| graph-store: optional symbol previews                                                            | Implemented                                                       | build-symbol-preview.ts, createPreviewContentReader                               |
| graph-store / sqlite: getFileSummariesByPaths                                                    | Implemented                                                       | summary columns only, chunked, one RPC, empty input short-circuits                |
| sqlite: SQL filtering via specd_search_accepts, bound LIMIT, no schema bump                      | Implemented                                                       | configureDatabase, runFiltered                                                    |
| composition: independent preview preferences, content-free summaries                             | Implemented                                                       | search-code-graph.ts execute, loadFileSummaries                                   |
| sdk: includePreviewRange, omitted fields absent                                                  | Implemented                                                       | run-graph-search.ts                                                               |
| cli: --snippet requests both preview fields                                                      | Implemented                                                       | search.ts, compact-views.ts, docs updated                                         |

### Findings

**F1 (medium) Spec and document search process content for candidates outside the limit.**
`snippet(spec_fts, ...)` / `snippet(document_fts, ...)` run in `raw_candidates` for every FTS match and are aggregated with `max(snippet)` before `LIMIT`; `s.content` / `d.content` are selected in the same statement as `ORDER BY ... LIMIT`.

- graph-store requirement: the backend MUST NOT materialise content of candidates outside the retained rows "in order to filter or slice it". Scenario: "no content of a candidate outside those rows is materialised".
- Reading A (spec wording too broad): JavaScript receives at most `limit` rows and the content is not used to filter or slice; the design kept this path as it was.
- Reading B (implementation gap): the scenario names spec and document search, and SQLite does build snippets for non-retained candidates.
- Tests assert only row counts for spec/document search, not content materialisation.

**F2 (low, test coverage) Composition scenario "Preview preferences are independent".**
The unified-level test checks one combination (snippet on, range default off) by argument forwarding. It does not run all four or assert that file, spec and document ranges are unchanged. The store contract covers the four combinations for symbols.

**F3 (low) SymbolSearchHit is not exported.**
It is the return type of the public `CodeGraphProvider.searchSymbols`, but neither code-graph index.ts nor public.ts exports it. composition says backend candidate types remain internal, so the intent is ambiguous.

**F4 (low, spec consistency) Lone CR.**
default:\_global/cross-platform: text read from disk is parsed with CRLF, lone CR and LF equivalent. cli:graph-search declares a scoped exception (lone CR does not split), now extended to symbol previews. The global spec does not acknowledge the exception.

**F5 (info, pre-existing) Naming drift.**
graph-store `SearchOptions` lists `kind`; code uses `kinds`.

**F6 (info, test coverage)**

- Symbol preview LF/CRLF is tested at store level, not through the CLI.
- CLI preview-range scenarios are tested for json, not toon.
- Spec/document filtered-top-candidate test uses excludePaths only.

### Summary counts

Discrepancies: 0 high, 1 medium, 3 low, 2 info.
