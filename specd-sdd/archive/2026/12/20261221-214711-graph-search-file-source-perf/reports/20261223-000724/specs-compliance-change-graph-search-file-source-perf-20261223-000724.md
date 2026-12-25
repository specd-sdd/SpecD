# Specs compliance report: change `graph-search-file-source-perf`

- Timestamp: `20261223-000724`
- Mode: change
- Change path: `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- Graph: current, `stale: false`

## Scope

Change specs:

- `cli:graph-search`
- `sdk:run-graph-search`

Direct dependencies (depth 1):

- `cli:entrypoint`
- `core:config`
- `code-graph:composition`
- `code-graph:document-model`
- `code-graph:graph-store`
- `cli:graph-cli-context`
- `code-graph:resolve-symbol-reference`
- `sdk:host-context`
- `sdk:with-open-graph-provider`

Project-wide globals:

- `default:_global/architecture`
- `default:_global/conventions`
- `default:_global/cross-platform`
- `default:_global/testing`
- `default:_global/continuous-integration`
- `default:_global/docs`
- `default:_global/error-handling-conventions`
- `default:_global/eslint`
- `default:_global/logging`

## Aggregate summary

| Batch               |     Requirements | Compliant / implemented | Partial | Non-compliant / missing | Findings |
| ------------------- | ---------------: | ----------------------: | ------: | ----------------------: | -------: |
| Change specs        |               19 |                      19 |       0 |                       0 |       10 |
| CLI/SDK/config deps | 59 (30 in scope) |                      29 |       1 |                       0 |        7 |
| Code-graph deps     |               60 |                      60 |       0 |                       0 |        2 |
| Globals             |               79 |                      45 |       6 |                       0 |        6 |

Highest-priority finding: lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `createLineIndex` require and implement the opposite for file-search lines. Both interpretations are recorded in the partial reports.

Change-spec implementation matches the merged `cli:graph-search` Source line endings requirement. The open issue is conformance of that change spec to the global cross-platform rule.

## Detailed Findings

The complete contents of every `_partial-*.md` file follow verbatim.

---

## Partial: `_partial-change-specs.md`

# Partial audit: change specs for `graph-search-file-source-perf`

- Change: `graph-search-file-source-perf`
- Change path: `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- Change state: `verifying`
- Spec source: merged preview (`changes spec-preview … --format text`)
- Specs in scope: `cli:graph-search` (delta), `sdk:run-graph-search` (no-op)
- Graph: `stale: false`, `contentFresh: true`, last indexed `2026-12-22T17:38:16.246Z`
- Tests executed: `pnpm --filter @specd/code-graph test -- test/application/use-cases/search-code-graph.spec.ts` → 108 files, 2071 tests passed (the package runner executed the full `@specd/code-graph` suite)
- Audit mode: read-only; neither spec nor code is treated as sole source of truth

Change artifacts read: `proposal.md`, `design.md`, `tasks.md`, plus CLI/SDK spec and verify deltas.

Known implementation surface inspected via graph search/impact, then source reads:

- `packages/code-graph/src/application/use-cases/search-code-graph.ts`
- `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`
- `docs/cli/graph.md`, `docs/guide/code-graph.md`
- `packages/sdk/src/orchestration/run-graph-search.ts`
- CLI host `packages/cli/src/commands/graph/search.ts` and compact projection

---

## Spec: `cli:graph-search`

Merged preview includes the new **Requirement: Source line endings**. The archived workspace spec at `specs/cli/graph-search/spec.md` does **not** yet contain that requirement; this audit uses the change preview.

### 1. Requirements Summary

| #   | Requirement                             | Intent                                                                                                                                                          |
| --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Command signature                       | `specd graph search` flags, four categories, `--files` vs `--file`, one unified request, CLI must not pre-limit/rerank                                          |
| 2   | Search behaviour                        | Code Graph owns expansion, ranking, suppression, page exhaustion, ten-match cap, exact-file exhaustive order, indexed content only                              |
| 3   | Source line endings                     | **Added by this change.** LF/CRLF equivalent ranges and snippets; lone CR is not a line break; UTF-16 columns; identical ranking/counts; persisted content only |
| 4   | Output format                           | Category order, SDK delegation, structured/text/JSON/TOON contracts, snippets, omitted counts                                                                   |
| 5   | Error cases                             | Provider open failure and `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` exit 3                                                                                          |
| 6   | Command signature (filters)             | `--kind`, `--file`, workspace/exclude/category flags                                                                                                            |
| 7   | Reference-aware symbol results          | Logical grouping, bindings, `--kind` unchanged                                                                                                                  |
| 8   | Semantic-first candidate lanes          | Identity lane plus full-query search; qualified tokens; deterministic tiers                                                                                     |
| 9   | Declaration text in search output       | Compact `declarationText` on `exactSymbols`; `--detailed` full text; docs mention compact schema                                                                |
| 10  | Compact default output and `--detailed` | Compact vs detailed payloads across formats                                                                                                                     |
| 11  | Cross-category otherMatches             | Filtered search returns up to 5 secondary matches per other category                                                                                            |

Constraints (CLI has no ranking logic; store indexes; provider-owned busy/stale; `process.exit(0)`) are treated as binding alongside the requirements.

### 2. Implementation Status

#### Requirement 1 — Command signature — **Compliant**

Evidence:

- `registerGraphSearch` in `packages/cli/src/commands/graph/search.ts` exposes the specified flags, including `--files`, `--file`, category inclusion flags, `--snippet`, `--limit`, `--config` / `--path`, `--format`.
- Default categories are all four when no category flag is set (`searchAll` path).
- CLI sends one `runGraphSearch` call and does not merge category results itself.

This change did not edit CLI source. Existing CLI tests still cover default four-category delegation and `--files` distinct from `--file`.

#### Requirement 2 — Search behaviour — **Compliant**

Evidence:

- CLI resolves graph context and delegates to `runGraphSearch` once (`search.ts` around the provider callback).
- `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, then `searchFiles`.
- `searchFiles` pages `store.searchSourceContentCandidates` until `nextCursor` is absent or repeated; it does not stop after filling `input.limit`.
- Page size is now `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`. The spec requires exhausting pages, not a specific page size. Store still caps at `Math.min(query.limit, 512)`.
- Suppression uses returned symbol `selectionRange` only (`isRepresentedByReturnedSymbol`). Symbols omitted by the display limit are sliced before `searchFiles`, so they cannot suppress.
- General searches rank by relevance then cap at 10; exact file keeps every visible occurrence in source order.
- `findSourceMatches` reads `candidate.file.content ?? ''` and does not read live files.
- `getAllFiles` is asserted unused in the paging test.

Page-size 512 is an implementation choice owned by this change; it is consistent with the store cap and with “consume every backend candidate page”.

#### Requirement 3 — Source line endings — **Compliant** (against the change spec)

Clause-by-clause against the merged requirement:

| Clause                                                                                       | Status                              | Evidence                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LF and CRLF are equivalent line breaks for ranges and snippets                               | Compliant                           | `createLineIndex` pushes a new line start only on `\n` (`charCodeAt === 10`). `lines()` drops the `\r` of a CRLF pair.                                                                                                            |
| Identical 1-based lines and columns for corresponding LF/CRLF occurrences                    | Compliant                           | Test `given LF and CRLF copies of the same source…` compares full `range` objects across several queries.                                                                                                                         |
| CRLF `\r` MUST NOT increment the column                                                      | Compliant                           | `range` decrements column when the previous code unit is `13`. Test `ab\r\nX` expects `X` at line 2, column 0.                                                                                                                    |
| Offsets and columns remain UTF-16                                                            | Compliant                           | Index walks `content.length` / `charCodeAt`. Fixture includes `'😀needle'`.                                                                                                                                                       |
| Lone CR MUST NOT start a new line; stays inside the line for ranges and snippets             | Compliant vs **this** spec          | Line starts ignore `\r`. Test `ab\rneedle` expects line 1, `startColumn` 2. Snippet test keeps `\r` in content.                                                                                                                   |
| Snippets split with the same rule and join with `\n`                                         | Compliant                           | `LineIndex.lines()` matches `split(/\r?\n/)`. `buildSnippet` joins with `'\n'`. LF/CRLF snippet test asserts identical content/range, no `\r`, and the ±2 window (`two`…`six`).                                                   |
| Without `--snippet`, precise ranges still exposed                                            | Compliant                           | CRLF no-snippet test: `snippet` undefined, range `{ startLine: 2, startColumn: 0, endLine: 2, endColumn: 6 }`.                                                                                                                    |
| LF/CRLF copies keep identical ranking, suppression, totals, retained matches, omitted counts | Compliant in code; tests incomplete | Scoring/suppression still run on computed ranges. Identity test compares `score`, `totalMatches`, `omittedMatches`, and ranges under `exactFile: true`. It does not run a suppression fixture or a multi-file ranking comparison. |
| Locations from persisted indexed content; no live reads                                      | Compliant                           | Same as Search behaviour. Indexer stores `readFileSync(..., 'utf-8')` content as read.                                                                                                                                            |

Implementation details that match design:

- `offsetsToRange` is gone; graph search no longer finds that symbol.
- `findSourceMatches` builds one `LineIndex` per file and materialises `lines()` once when snippets are requested.
- `buildSnippet(lines, matchRange)` no longer splits the file.
- Mixed-ending oracle uses archived `slice(0, offset).split('\n')` plus trailing-`\r` column strip.

Docs:

- `docs/cli/graph.md` Files bullet: “File `line`/`col` and snippet ranges treat LF and CRLF as equivalent line breaks.”
- `docs/guide/code-graph.md` `--files` section: “Source ranges and snippets treat LF and CRLF as equivalent line breaks.”
- Neither file claims that lone CR is a line break.

#### Requirement 4 — Output format — **Compliant**

Evidence:

- CLI delegates to `sdk:run-graph-search`.
- Compact file rows project `line`/`col`/`text` from `range.startLine` / `range.startColumn` / `matchedText`.
- Detailed JSON/TOON tests still assert four category keys and source ranges.
- `--snippet` omission and `--spec-content` text rejection remain covered by CLI tests.
- This change did not alter output shape; it only constrains how `line`/`col` and snippet ranges are computed.

#### Requirement 5 — Error cases — **Compliant** (implementation); tests incomplete

Evidence:

- `packages/cli/src/handle-error.ts` maps `GRAPH_BUSY` on the infrastructure error path.
- Graph search uses the shared provider lifecycle.
- `packages/cli/test/commands/graph-search.spec.ts` has no `GRAPH_BUSY` / provider-open-failure / exit-code-3 case. That gap is pre-existing and untouched by this change.

#### Requirement 6 — Command signature (filters) — **Compliant**

CLI options and tests cover `--kind`, `--file`, `--workspace`, exclude flags, `--include-tests` / `--include-ignored` / `--all`, and `--category`. Unchanged by this change.

#### Requirement 7 — Reference-aware symbol results — **Compliant**

`SearchCodeGraph.executeSymbols` still groups by logical target and retains public bindings. Tests cover alias grouping and non-exported identity. Unchanged by this change.

#### Requirement 8 — Semantic-first candidate lanes — **Compliant**

Qualified-token lookup, full-query retention, exact-logical-identity, and kind filters remain in `executeSymbols` / `exactQualifiedTargets`. Tests cover ordinary names, `EditChange.execute`, missing tokens, extra words, equal qualified names, and `--kind` after exact lookup. Unchanged by this change.

#### Requirement 9 — Declaration text in search output — **Compliant**

Compact CLI tests cover truncated `declarationText` on `exactSymbols` and omission on `relatedSymbols`. `--help` schema and both docs mention the compact schema. Unchanged by this change.

#### Requirement 10 — Compact default output and `--detailed` — **Compliant**

CLI tests cover compact JSON/TOON, `--docs`, and `--detailed`. File compact rows remain flat `line`/`col`/`text`. Unchanged by this change.

#### Requirement 11 — Cross-category otherMatches — **Compliant**

SDK populates `otherMatches` for strict category subsets; CLI renders them. Tests exist in both packages. Unchanged by this change.

### 3. Discrepancies

Neither spec nor code is assumed correct. Findings below keep both possibilities open.

#### D1 — Lone CR vs `default:_global/cross-platform` “Read CRLF/CR/LF equally”

**Observed behaviour (code + change spec + tests + docs):** file search treats only `\n` and `\r\n` as line breaks. Lone `\r` stays inside the line. For `ab\rneedle`, `needle` is line 1, column 2. Snippet text keeps the `\r`.

**Global production rule:** `default:_global/cross-platform` Requirement “Line endings and encoding”:

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.

`default:_global/testing` adds that tests MUST verify those production rules, and that logical text identity MUST treat CRLF and lone CR as equivalent to LF.

Indexed `FileNode.content` originates from disk (`readFileSync(..., 'utf-8')` in the indexer) and is stored as read. File search then parses that persisted text to compute public line/column ranges.

**Possibility A — change spec / code are wrong; global spec is right**

- A literal reading of the global sentence applies to any parse of disk-originated text, including source-location mapping.
- Lone CR is **not** equivalent to LF/CRLF in file-search ranges: `ab\rneedle` and `ab\nneedle` produce different lines/columns.
- Classic Mac / mixed endings on a consumer graph would report different `line`/`col` than an LF checkout of the “same” logical text.
- Testing spec requires tests that exercise the production line-ending rule. Current tests assert the opposite for lone CR.
- If “equivalent” means the same line model, `cli:graph-search` Source line endings is non-conformant to the global spec, and the implementation follows the change spec rather than the global spec.

**Possibility B — global spec is over-broad / aimed at identity; change spec and code are right**

- The global verify scenario is about content hashes / change detection, not source coordinates.
- Constraints say “LF-normalized comparison” for persisted text identity.
- Testing’s lone-CR sentence is scoped to “logical text identity” (hashes, installed marker files).
- Production helpers such as `normalizeNewlines` rewrite CRLF **and** lone CR to LF for digests. File search is a positional map, not a digest.
- The rest of the graph still uses LF/CRLF splitting: SQLite symbol snippets `split(/\r?\n/)`, CLI `normalizeSnippet` `split(/\r?\n/)`, parser/symbol lines. Treating lone CR as a break **only** in file search would desynchronise file `line`/`col` from symbol lines.
- Proposal/design record an explicit user decision: keep archived file-search lone-CR behaviour; defer graph-wide lone-CR line breaks.
- Archived file search already used `split('\n')` for ranges and `split(/\r?\n/)` for snippets, so lone CR was already not a line break before this change.

**Possibility C — both partially wrong**

- Global spec may need an explicit carve-out or a graph-wide line-ending model.
- Change spec may need to cite the global spec and state why source ranges are not “logical text identity”.
- Code currently matches the change spec and archived behaviour, and matches the rest of the graph’s LF/CRLF model.

This audit does **not** pick a winner. Reviewers must decide whether Source line endings is a permitted specialisation or a global-spec violation.

#### D2 — LF/CRLF identity clause is stronger than the identity test

Requirement: LF and CRLF versions SHALL keep identical ranking, occurrence suppression, `totalMatches`, retained matches, and `omittedMatches`.

Test `given LF and CRLF copies…`:

- Uses `exactFile: true` and searches each copy separately, so it never compares file ranking across a mixed result set.
- Compares ranges, score, totals, and omitted counts.
- Does not include a symbol-suppression fixture.
- Does not assert retained `matches` identity beyond ranges (no `matchedText` / `matchKind` equality).

Code path is shared, so suppression/ranking should stay identical if ranges stay identical. The requirement is still under-asserted.

#### D3 — Verify scenario “Snippets…” omits the lone-CR snippet rule that the requirement states

Requirement text: lone CR remains inside the line for snippet splitting.

Verify scenario “Snippets use the same line-break rule and join with LF” only mentions LF and CRLF copies. Lone-CR snippet behaviour is required by the parent requirement and is tested, but the scenario list is incomplete relative to the requirement.

#### D4 — Docs document LF/CRLF only

Change spec does not require documenting lone CR. Docs match the LF/CRLF sentence. If Possibility A in D1 is accepted, docs would also be incomplete. If Possibility B is accepted, docs match the intended public contract. Design asked docs **not** to claim lone CR is a line break; current docs satisfy that.

#### D5 — `tasks.md` still contains superseded lone-CR-as-break tasks

Tasks 1.3–1.5, 3.2, 3.5, 4.1, 4.2 still describe treating lone CR as a line break. Follow-up section 6 rewrites that. All tasks are checked complete. This is artifact drift, not a runtime discrepancy. Implementation and current tests follow section 6 / design, not the superseded task text.

#### D6 — Pre-existing CLI Error-case test gap

No graph-search CLI test asserts exit code 3 for provider open failure or busy/stale. Unrelated to the line-ending delta.

#### D7 — Compact CLI file rows drop `endLine`/`endColumn`

Compact output is specified separately and only requires `line`, `col`, `text`. Detailed output still carries full ranges. Not a regression from this change.

### 4. Test Coverage

Primary file: `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` (Vitest, in-memory store). Suite run: pass.

| Requirement / scenario                                                                           | Test evidence                                                                                                                                         | Verifies the requirement?                                                     |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Command signature / unified request                                                              | CLI `delegates exactly once…`, `keeps --files distinct from --file…`                                                                                  | Yes for CLI wiring                                                            |
| Search behaviour: suppression                                                                    | `orchestrates all selected categories and suppresses only declaration-name occurrences`                                                               | Yes                                                                           |
| Search behaviour: omitted symbols do not suppress                                                | `does not suppress declaration occurrences for symbols hidden by the display limit`                                                                   | Yes                                                                           |
| Search behaviour: page exhaustion / later page wins                                              | `ranks later source candidate pages before applying the file limit`; `requests subsequent candidate pages until the post-suppression limit is filled` | Yes                                                                           |
| Search behaviour: ten-match cap and exact-file exhaustive                                        | `caps general file matches…`; `ranks complete-query occurrences before the cap…`                                                                      | Yes                                                                           |
| Search behaviour: indexed content only                                                           | `serves non-symbol source text only through the files category` spies candidate search and asserts no `searchFiles` store method                      | Partial (does not spy `readFileSync`)                                         |
| Search behaviour: page size 512                                                                  | `given a file-category search, when candidate pages are requested, then the store limit is 512`                                                       | Implementation assertion; spec does not require 512                           |
| Source line endings: LF/CRLF identical ranges                                                    | `given LF and CRLF copies of the same source…`                                                                                                        | Yes for ranges, score, totals, omitted counts                                 |
| Source line endings: CRLF column                                                                 | same test, `ab\r\nX` → line 2 column 0                                                                                                                | Yes                                                                           |
| Source line endings: first/last line chars, after break, EOF ± newline, multiline token, non-BMP | same test queries `needleStart`, `a`, `d`, `afterBreak`, `endneedle`, `tokenA\ntokenB`, `😀needle`                                                    | Mostly yes; `a`/`d` are weak proxies for “first and last character of a line” |
| Source line endings: lone CR range                                                               | `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`                                                     | Yes vs change spec                                                            |
| Source line endings: LF/CRLF snippets                                                            | `given LF and CRLF copies, when snippet search runs…`                                                                                                 | Yes for identity, no `\r`, `\n` join, ±2 window                               |
| Source line endings: lone CR snippet                                                             | `given lone CR content, when snippet search runs, then the snippet line still contains CR`                                                            | Yes vs change spec; extra vs verify scenario list                             |
| Source line endings: ranges without snippet                                                      | `given CRLF content, when snippet search is off…`                                                                                                     | Yes for CRLF                                                                  |
| Source line endings: oracle                                                                      | `given mixed line endings… every range equals the split oracle`                                                                                       | Yes for `needle` in one mixed string                                          |
| Output format                                                                                    | CLI render/JSON/TOON tests                                                                                                                            | Yes for host projection; no CRLF fixture at CLI                               |
| Filters / categories                                                                             | CLI + code-graph category tests                                                                                                                       | Yes                                                                           |
| Reference-aware / semantic lanes                                                                 | code-graph symbol tests                                                                                                                               | Yes                                                                           |
| Declaration text / compact / otherMatches                                                        | CLI + SDK tests                                                                                                                                       | Yes                                                                           |
| Error cases exit 3                                                                               | none in `graph-search.spec.ts`                                                                                                                        | No                                                                            |

SDK tests confirm file `range`/`snippet` passthrough, but the mock file fixture uses `matches: []` in the main projection test. A later snippet test forwards a file match range and snippet object. No SDK test uses CRLF content.

New tests follow `given … when … then`. Older tests in the same file do not; that is pre-existing vs `_global/testing` naming.

### 5. Missing Tests

For **Source line endings** (this change):

1. LF vs CRLF copies with a returned symbol declaration, asserting identical suppression and identical surviving file matches.
2. LF vs CRLF copies of two files with different match strength, asserting identical file ranking (not only `exactFile` per copy).
3. Explicit assertion that corresponding retained matches share `matchedText` and `matchKind`, not only `range`.
4. Explicit UTF-16 assertion: a match after `'😀'` has column equal to UTF-16 offset, not code-point index. The emoji fixture exists, but the test only checks LF/CRLF range equality.
5. Trailing lone CR (`ab\r`) range/snippet, called out in design edge cases.
6. Empty content / missing `candidate.file.content`.
7. CLI or SDK host test that a CRLF-indexed file’s compact `line`/`col` matches the LF copy. Hosts currently trust Code Graph ranges.
8. Cross-platform test that would satisfy `_global/testing` “tests MUST also verify the production rules defined by `_global/cross-platform`” for lone CR, **if** reviewers accept Possibility A in D1. Current tests lock the opposite rule.

For other `cli:graph-search` requirements (pre-existing, still open):

9. Provider cannot be opened → exit 3.
10. `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` during search → exit 3.

Design asked for a random-offset oracle. The implemented oracle covers one mixed string and `needle` only. That is weaker than design, but the spec does not require random offsets.

### 6. Spec Dependency Chain / global consistency

`cli:graph-search` dependencies (depth 1): `cli:entrypoint`, `core:config`, `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `cli:graph-cli-context`, `code-graph:resolve-symbol-reference`, `sdk:run-graph-search`.

None of those dependency specs define source line-break arithmetic. The no-op on `sdk:run-graph-search` is consistent with that: SDK forwards `SourceContentMatch.range` and snippet objects.

Global specs requested for this audit:

| Global spec                      | Consistency                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/cross-platform` | **Open contradiction or scope question** on lone CR. LF/CRLF equivalence **is** implemented for file ranges/snippets. Lone CR is **not** treated as equivalent to LF. See D1. Other cross-platform rules (paths, processes, permissions) are not implicated by this delta.                                                                                          |
| `default:_global/docs`           | Output-contract documentation updated in `docs/cli/graph.md` in the same change. Guide `--files` section updated. Guide frontmatter present (`title`, `description`, `sidebar_position`). New private helpers have JSDoc. Docs JSDoc requirement vs verify scenario (linter need not flag internal helpers) is satisfied either way because helpers are documented. |
| `default:_global/testing`        | Vitest, `test/` mirror, `.spec.ts`, no snapshots, in-memory unit tests. CRLF fixtures exist. Lone CR is tested as **not** equivalent to LF, which conflicts with the testing sentence on logical text identity if that sentence is read as applying to source ranges. New tests use given/when/then.                                                                |
| `default:_global/conventions`    | Touched source remains kebab-case, ESM, named exports. New helpers are module-private. No new `any` in production search code. SDK tests still use `as any` on host context; pre-existing, not introduced here.                                                                                                                                                     |

`cli:graph-search` Source line endings is internally consistent with archived file-search behaviour and with symbol/snippet splitters that still use `/\r?\n/`. It is **not** obviously consistent with a literal reading of `_global/cross-platform`.

Archived `specs/cli/graph-search/spec.md` still lacks Source line endings until this change is archived. That is expected for an in-flight change.

### 7. Summary counts — `cli:graph-search`

| Metric             | Count                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| Requirements total | 11                                                                                                          |
| Compliant          | 11                                                                                                          |
| Partial            | 0                                                                                                           |
| Non-compliant      | 0                                                                                                           |
| Findings           | 7 discrepancies (D1–D7), of which D1 is the material global-consistency issue; 10 missing/weak tests listed |

Implementation status counts treat Source line endings as compliant **with the change spec**. D1 remains an unresolved spec-vs-global finding and must not be collapsed into “code is fine” or “spec is fine”.

---

## Spec: `sdk:run-graph-search`

Delta: `op: no-op` on both `spec.md` and `verify.md`. Preview shows the original spec unchanged.

### 1. Requirements Summary

| #   | Requirement                                  | Intent                                                                                                                                 |
| --- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | runGraphSearch orchestration                 | Accept full search options, open or reuse provider, forward to `provider.search`, project `projectRelativePath`, return grouped result |
| 2   | Elimination of legacy path properties        | No `configRelativePath` or `displayPath`                                                                                               |
| 3   | Pure path projection                         | Projection uses config only; no store reads                                                                                            |
| 4   | No presenter formatting                      | Structured data only                                                                                                                   |
| 5   | Explicit symbol summary with declarationText | Flat summary; hide internal contract fields                                                                                            |
| 6   | Universal selector projection                | Deterministic selector strings                                                                                                         |
| 7   | Cross-category secondary matches             | `otherMatches` when categories are a strict subset                                                                                     |
| 8   | Limit and truncation metadata                | `meta.limit` and `meta.hasMore`                                                                                                        |

The no-op rationale: SDK forwards Code Graph file results and does not compute line endings.

### 2. Implementation Status

#### Requirement 1 — runGraphSearch orchestration — **Compliant**

`runGraphSearch` maps input aliases, calls `provider.search`, and projects symbols, files, specs, and documents. File projection copies `matches` including `range`, `matchedText`, `matchKind`, `sourceToken`, and optional `snippet`. No line-ending arithmetic exists in this file.

Graph impact: `createLineIndex` dependents include `sdk:run-graph-search` only as a transitive consumer of search output.

#### Requirement 2 — Elimination of legacy path properties — **Compliant**

File and document projections expose `path` + `projectRelativePath`. Tests assert `configRelativePath` is absent.

#### Requirement 3 — Pure path projection — **Compliant**

`toProjectRelativePath(config, …)` is used. File matches are copied without extra store reads.

#### Requirement 4 — No presenter formatting — **Compliant**

Return value is structured arrays/counts/`meta`. CLI owns text layout.

#### Requirement 5 — Explicit symbol summary with declarationText — **Compliant**

Hit projection includes `declarationText` and omits the listed internal fields. SDK test covers this.

#### Requirement 6 — Universal selector projection — **Compliant**

`formatUniversalSelector` is applied to groups and hits. Tests cover root and member selectors.

#### Requirement 7 — Cross-category secondary matches — **Compliant**

Filtered searches query remaining categories with cap 5 and dedupe against primary symbol locations. Tests cover filtered and unfiltered cases.

#### Requirement 8 — Limit and truncation metadata — **Compliant**

`meta.limit` is the effective limit; `hasMore` is true when a category hits the limit or a file has omitted matches. Tests assert `meta`.

**No-op justification:** Compliant. This change does not require an SDK behaviour delta. File ranges and snippets produced by Code Graph flow through unchanged, so LF/CRLF identity at Code Graph is observable through the SDK if hosts request files.

### 3. Discrepancies

#### S1 — No-op is correct only if Code Graph remains the owner of line endings

If reviewers decide file-search line endings must change to satisfy `_global/cross-platform`, SDK still would not need its own arithmetic, but SDK tests would need to observe the new ranges. The no-op remains valid as “SDK does not define line endings”.

#### S2 — SDK tests do not lock CRLF/lone-CR forwarding

The SDK mock file result often has `matches: []`. A snippet test forwards one LF match. There is no assertion that CRLF-derived ranges survive projection. Risk is low because projection is a field copy, but the no-op claim “SDK already forwards Code Graph file results” is only weakly tested for match payloads.

#### S3 — Pre-existing test typing

SDK tests use `as any` for `SdkHostContext` and `as unknown as CodeGraphProvider`. `_global/conventions` forbids `any`; `_global/testing` forbids partial port mocks. Pre-existing; not introduced by this change.

No SDK source discrepancy against the unchanged `sdk:run-graph-search` requirements was found.

### 4. Test Coverage

File: `packages/sdk/test/orchestration/run-graph-search.spec.ts`

| Requirement                                                      | Tests                                                  | Verifies?                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| Orchestration / provider lifecycle / option forwarding / aliases | yes                                                    | Yes                                                 |
| File `projectRelativePath`                                       | `projects canonical paths…`                            | Yes for paths; file `matches` empty in that fixture |
| Snippet passthrough including file match range                   | `retains snippet in results when includeSnippet: true` | Yes for one LF match                                |
| declarationText / selectors / otherMatches / meta                | yes                                                    | Yes                                                 |
| Line endings                                                     | none                                                   | Not required by this SDK spec                       |

### 5. Missing Tests

1. SDK projection of a file result whose `matches` contain CRLF-equivalent ranges and snippets (would document the no-op forwarding claim).
2. Optional: lone-CR range passthrough, if product owners want host-level lock of the deferred line model.

These are coverage gaps, not SDK implementation failures.

### 6. Spec Dependency Chain / global consistency

Dependencies: `sdk:host-context`, `sdk:with-open-graph-provider`, `core:config`, `code-graph:composition`, `code-graph:document-model`.

The no-op does not add requirements that could contradict those specs. SDK still does not parse source text, so the cross-platform parse rule applies to Code Graph file search, not to SDK projection.

`cli:graph-search` depends on `sdk:run-graph-search`. CLI compact `line`/`col` are projections of SDK/Code Graph ranges. Keeping SDK as a pass-through is consistent with that chain.

### 7. Summary counts — `sdk:run-graph-search`

| Metric             | Count                     |
| ------------------ | ------------------------- |
| Requirements total | 8                         |
| Compliant          | 8                         |
| Partial            | 0                         |
| Non-compliant      | 0                         |
| Findings           | 3 (S1–S3); no-op accepted |

---

## Cross-cutting notes for the parent report

### Change intent vs working tree

Proposal/design: performance refactor; identical LF/CRLF public output; lone CR stays a non-break; page size 512; docs LF/CRLF sentence.

Working tree matches that intent:

- Line index, snippet split, 512-row pages, page exhaustion.
- Lone CR is not a line break.
- Docs updated; lone-CR-as-break sentences are gone.

### Blast radius

`graph impact --symbol createLineIndex --direction dependents`: CRITICAL, 75 affected files, because CLI/SDK search flow through `SearchCodeGraph`. Public signatures are unchanged.

### What this partial audit does not close

The parent compiler should keep D1 visible: **lone CR not being a line break contradicts a literal “CRLF/CR/LF equally” reading of `_global/cross-platform`, and also matches archived file search plus the rest of the graph’s `/\r?\n/` model.** Both “spec-wrong” and “code-wrong” remain live.

### Combined counts (change specs only)

| Spec                   | Requirements | Compliant | Partial | Non-compliant | Findings |
| ---------------------- | ------------ | --------- | ------- | ------------- | -------- |
| `cli:graph-search`     | 11           | 11        | 0       | 0             | 7        |
| `sdk:run-graph-search` | 8            | 8         | 0       | 0             | 3        |
| **Total**              | **19**       | **19**    | **0**   | **0**         | **10**   |

Compliance counts are against the **change specs**. The global lone-CR question is a consistency finding, not an automatic Non-compliant mark, because the change spec explicitly requires the current lone-CR behaviour.

---

## Partial: `_partial-cli-sdk-deps.md`

# Partial compliance audit: CLI / SDK / config dependency specs

- Change: `graph-search-file-source-perf`
- Change state: `verifying`
- Scope of this partial: dependency contracts used by graph search
- Specs audited:
  - `cli:entrypoint`
  - `cli:graph-cli-context`
  - `sdk:host-context`
  - `sdk:with-open-graph-provider`
  - `core:config`
- Change specs: `cli:graph-search` (LF/CRLF delta), `sdk:run-graph-search` (`no-op`)
- Implementation note: this change did **not** modify CLI or SDK source. File-search performance work lives in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. CLI still projects `SourceRange` as `line`/`col`; SDK still forwards Code Graph file `range`/`snippet` unchanged.
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-22T17:38:16.246Z`
- Method: `node packages/cli/dist/index.js specs show …`, `graph search`, `graph impact`, then targeted file reads
- Audit stance: neither spec nor code is assumed correct. Pre-existing host/config gaps are reported when graph search still depends on them. Unrelated CLI surface is listed as out of scope.

## Execution path used for this audit

```
specd graph search
  -> resolveGraphCliContext
       configured: resolveCliContext -> openSpecdHost
       bootstrap: createBootstrapGraphConfig (synthetic default workspace)
  -> withProvider
       -> createGraphHostContext (reuse kernel or createSdkContext)
       -> withOpenGraphProvider
  -> runGraphSearch(hostContext, { …, provider })
       -> ctx.kernel.project.getConfig.execute()
       -> provider.search(...)
            -> SearchCodeGraph.execute
                 -> searchFiles (page size 512, persisted FileNode.content, LineIndex)
       -> file projection copies range/snippet and indexed projectRelativePath
  -> compact/detailed CLI rendering of startLine/startColumn
```

`graph impact --file cli:src/commands/graph/search.ts --direction dependencies` is CRITICAL (12 direct deps), including `resolveGraphCliContext`, `withProvider`, `createGraphHostContext`, `runGraphSearch`, `withOpenGraphProvider`, `openSpecdHost`, `createSdkContext`, `SpecdConfig`, and `search-code-graph.ts`.

`graph impact --symbol createLineIndex --direction dependents` reports only `findSourceMatches` as a direct dependent. Line-ending arithmetic stays inside Code Graph; CLI/SDK consume the resulting 1-based lines and 0-based columns.

---

## 1. `cli:entrypoint`

### Requirements Summary

Global CLI contract: config discovery, `--config` override, stdout/stderr split, exit codes, error prefixes, `--format text|json|toon`, structured errors, JSON/TOON help schema, SDK-only host dependency, excess-argument rejection. Other requirements (banner, dashboard, init alias, tables, `createProgram`, `guide-sdk`) are program-wide and are not re-audited except where `graph search` depends on them.

Graph search uses:

| Requirement                          | Search usage                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration discovery              | No `--config`/`--path`: `resolveGraphCliContext` calls `resolveConfigPath()` then `resolveCliContext()`                                          |
| Config flag override                 | `graph search` declares `--config`; root `preAction` also lifts global `--config`                                                                |
| Output conventions                   | Success via `output()` to stdout; validation via `cliError`; provider failures via `handleError`; health warnings via `warnGraphStale` on stderr |
| Exit codes                           | Validation `1`; `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` `3`; unexpected errors `3`                                                                 |
| Error message format                 | `error:` / `fatal:` through `cliError` / `handleError`                                                                                           |
| Output format flag                   | `--format text\|json\|toon` default `text`; `parseFormat`                                                                                        |
| Structured error output              | `cliError` emits structured JSON/TOON on stdout when format is json/toon                                                                         |
| JSON/TOON output schema in help      | `registerGraphSearch` `addHelpText('after', …)`                                                                                                  |
| Host package SDK dependency boundary | `@specd/cli` depends on `@specd/sdk`; `search.ts` imports platform types only from `@specd/sdk`                                                  |
| Excess arguments rejected            | `.allowExcessArguments(false)` on `search <query>`                                                                                               |

Out of scope for this search-focused pass: Banner version labels, Banner in help, Auto-show dashboard, Top-level init alias, Terminal-aware table rendering, Decoupled program instantiation, Guide SDK Command Registration.

### Implementation Status

| Requirement                          | Status                                                                           | Evidence                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration discovery              | Satisfied for configured search; graph bootstrap is an authorized specialization | `resolve-graph-cli-context.ts` discovers via `resolveConfigPath()`; if none, enters bootstrap instead of failing immediately. `core:config` allows command families to define bootstrap without loading project config.                                                                                |
| Config flag override                 | Satisfied                                                                        | Search option `--config`; `resolveGraphCliContext({ configPath })` -> `resolveCliContext({ configPath })` -> `openSpecdHost({ configPath })`. Root program defines global `--config` and `preAction` copies it onto the action command.                                                                |
| Output conventions                   | Satisfied                                                                        | `formatter.output` writes stdout. `cliError`/`handleError` write stderr. `warnGraphStale` writes `⚠ Graph health:` to stderr.                                                                                                                                                                          |
| Exit codes                           | Satisfied on the search path                                                     | Invalid `--kind`/`--limit`/`--category`/`--spec-content` use `cliError(..., 1)`. `handleError` maps `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` to exit 3. Unexpected errors exit 3 with `fatal:`.                                                                                                         |
| Error message format                 | Satisfied                                                                        | `cliError` prefixes `error:` for non-3 and `fatal:` for 3.                                                                                                                                                                                                                                             |
| Output format flag                   | Satisfied                                                                        | Search registers `--format` default `text`. Compact and `--detailed` paths call `output(..., fmt)`. Tests cover `--detailed --format json` and toon.                                                                                                                                                   |
| Structured error output              | Satisfied at the shared helper                                                   | Search validation uses `cliError`, which writes structured stdout for json/toon. Search tests assert stderr text; they do not parse structured search errors.                                                                                                                                          |
| JSON/TOON output schema in help      | Partial (pre-existing)                                                           | Help contains a schema block and is asserted by `graph-search.spec.ts`. Header is `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):` rather than the spec header `JSON/TOON output schema:`. Compact schema uses inline field lists rather than one property per line. |
| Host package SDK dependency boundary | Satisfied                                                                        | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `search.ts` imports `runGraphSearch`, `SdkHostContext`, `FileCategory`, `SearchCategory` from `@specd/sdk`.                                                                                     |
| Excess arguments rejected            | Satisfied                                                                        | `parent.command('search <query>').allowExcessArguments(false)`.                                                                                                                                                                                                                                        |

The file-search performance change did not alter these CLI entrypoint behaviours. Compact file rows still read `m.range.startLine` / `m.range.startColumn`, which remain 1-based / 0-based after `LineIndex`.

### Discrepancies

1. **Help schema header and shape (pre-existing, search surface)**
   - Spec: every json/toon command MUST start the help schema with `\nJSON/TOON output schema:` and show a TypeScript-style annotation with one property per line.
   - Code: `packages/cli/src/commands/graph/search.ts` uses a compact-default header with a parenthetical suffix and inline compact types.
   - Possible readings: spec is strict and search help drifted; or compact/detailed dual schema made the original header wording obsolete.
   - Not introduced by this change. File-search ranges still appear in the compact files schema as `line`/`col`.

2. **No-config discovery vs graph bootstrap (spec interaction, pre-existing)**
   - `cli:entrypoint` “No config found” says any command without `--config` exits 1.
   - Graph search, via `cli:graph-cli-context` and the `core:config` bootstrap clause, falls back to a synthetic repo-rooted graph when discovery finds no `specd.yaml`.
   - Implementation follows the graph-specific specs. This is a documented specialization, not a regression from the file-search change.

No new entrypoint discrepancy was found from the Code Graph line-index / 512-page change.

### Test Coverage

| Requirement                 | Coverage                                                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Config flag / `--path`      | `packages/cli/test/commands/graph-search.spec.ts` — `passes explicit config and bootstrap paths to context resolution` |
| Output format json/toon     | Same file — `--detailed` json and toon cases, including file `range`                                                   |
| Help schema                 | Same file — `enumerates declarationText in search help schema` asserts `JSON/TOON output schema`                       |
| Validation errors to stderr | Same file — invalid `--kind`, `--category`, `--spec-content`                                                           |
| SDK search delegation       | Same file — unified `provider.search` once; CLI tests run real `runGraphSearch` against a mock provider                |
| Discovery / bootstrap       | `packages/cli/test/commands/graph-cli-context.spec.ts` (shared helper, not search-command E2E)                         |

### Missing Tests

- `graph search` with `--config` and `--path` together (impact/stats/hotspots cover this; search source rejects it, but `graph-search.spec.ts` does not).
- `graph search` excess positional arguments.
- `graph search --format json` structured error payload for a validation failure.
- End-to-end `graph search` with no discoverable config (bootstrap vs entrypoint exit 1).
- `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` during `graph search` mapped to exit 3.
- Help-schema assertion that the header is exactly `JSON/TOON output schema:`.

### Spec Dependency Chain

- `cli:graph-search` depends on `cli:entrypoint` for CLI conventions.
- `cli:entrypoint` depends on `core:config` and `default:_global/error-handling-conventions`.
- Search still reaches entrypoint behaviour through Commander registration, `parseFormat`, `output`, `cliError`, and `handleError`.

### Summary counts

| Metric                           | Count |
| -------------------------------- | ----- |
| Requirements in spec             | 17    |
| In scope for graph search        | 10    |
| Satisfied                        | 9     |
| Partial                          | 1     |
| Out of scope                     | 7     |
| Discrepancies (all pre-existing) | 2     |
| Introduced by this change        | 0     |

---

## 2. `cli:graph-cli-context`

### Requirements Summary

Shared graph-command wiring: `resolveGraphCliContext` via SDK host bootstrap; configured mode without requiring VCS; bootstrap mode requiring a VCS root and a synthetic `default` workspace; `withProvider` delegating open/close to `withOpenGraphProvider`; search/hotspots/impact/stats using the shared context; no host-managed pre-open lock probes.

All four requirements are used by `graph search`.

### Implementation Status

| Requirement                                     | Status               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveGraphCliContext uses SDK imports         | Satisfied            | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` and discovery call `resolveCliContext`. Configured mode returns `projectRoot` from config and `vcsRoot: null` without calling VCS. `--path` or no-config bootstrap requires `resolveRepoRoot` and `createBootstrapGraphConfig`. Mutual exclusion of `--config` and `--path` is enforced. |
| withProvider delegates to withOpenGraphProvider | Satisfied            | `with-provider.ts` builds `SdkHostContext` via `createGraphHostContext`, calls `withOpenGraphProvider`, and on failure calls `handleError`. No SIGINT/SIGTERM handlers and no `process.exit(0)`. Search passes `{ kernel }` so configured mode can reuse the resolved kernel.                                                                                                                                                                      |
| Graph command platform imports                  | Satisfied for search | `search.ts` calls `resolveGraphCliContext`, `withProvider`, `createGraphHostContext`, and `runGraphSearch`. Platform symbols come from `@specd/sdk`. Search does not open a backend-specific host.                                                                                                                                                                                                                                                 |
| Lock helpers via SDK barrel                     | Satisfied            | `search.ts` and `with-provider.ts` contain no pre-open lock probe. Busy/stale errors surface from the opened provider and `handleError`.                                                                                                                                                                                                                                                                                                           |

Configured search then builds a second `SdkHostContext` inside the `withProvider` callback for `runGraphSearch`, passing the already-open provider. That second context is used for `kernel.project.getConfig.execute()` path projection. In configured mode both contexts reuse the same kernel. In bootstrap mode `kernel` is `null`, so each `createGraphHostContext` call creates a new SDK context; search still passes the caller-owned open provider, so `runGraphSearch` does not open a second provider.

The file-search change did not modify these files.

### Discrepancies

1. **`cli:graph-search` constraint vs this spec (pre-existing spec contradiction)**
   - `cli:graph-search` Constraints still say: “The `process.exit(0)` pattern remains required after closing the provider.”
   - `cli:graph-cli-context` says `withProvider` MUST NOT force `process.exit(0)`.
   - Code follows `cli:graph-cli-context`: `with-provider.ts` returns after SDK close; `search.ts` has no `process.exit`.
   - Reviewer choice: update the stale `cli:graph-search` constraint, or restore forced exit (which would violate this dependency spec). Implementation currently matches the dependency spec.

No implementation discrepancy against `cli:graph-cli-context` was introduced by the file-search change.

### Test Coverage

| Requirement / scenario        | Coverage                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider lifecycle via SDK    | `graph-cli-context.spec.ts` — `withProvider delegates to withOpenGraphProvider`; asserts no SIGINT/SIGTERM listeners                            |
| Bootstrap synthetic workspace | Same file — `--path` bootstrap returns VCS root                                                                                                 |
| Bootstrap outside repo fails  | Same file                                                                                                                                       |
| Configured mode outside VCS   | Same file — explicit and discovered config                                                                                                      |
| Search uses shared context    | `graph-search.spec.ts` mocks `resolveGraphCliContext` and `withProvider`; asserts config/path forwarding                                        |
| Kernel reuse                  | `graph-stats.spec.ts` asserts `withProvider(..., { kernel })`. Search source passes `{ kernel }`, but `graph-search.spec.ts` does not assert it |

### Missing Tests

- Search command asserts `withProvider` is called with the resolved kernel.
- Configured `withProvider` reuses the same kernel and does not construct a second kernel (`createGraphHostContext` has no dedicated unit test).
- Successful search returns after SDK cleanup and does not call `process.exit(0)`.
- Search while indexing is busy surfaces provider availability error with no pre-open lock probe.
- Search `--config` / `--path` mutual exclusion.

### Spec Dependency Chain

- Depends on `cli:host-context`, `cli:entrypoint`, `core:config`, `sdk:with-open-graph-provider`, `sdk:composition`.
- `cli:graph-search` depends on this spec for lifecycle and selectors.
- Search still uses this module after the Code Graph file-search change.

### Summary counts

| Metric                    | Count                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Requirements in spec      | 4                                                                                               |
| In scope for graph search | 4                                                                                               |
| Satisfied                 | 4                                                                                               |
| Partial                   | 0                                                                                               |
| Discrepancies             | 1 spec-level contradiction with `cli:graph-search` constraint; implementation matches this spec |
| Introduced by this change | 0                                                                                               |

---

## 3. `sdk:host-context`

### Requirements Summary

`SdkHostContext` is `{ kernel, createGraphProvider }` with no duplicated config; config reads go through `kernel.project.getConfig.execute()`. `createSdkContext` awaits `createKernel` and closes the provider factory over the same config. `openSpecdHost` supports forced `configPath`, discovery `startDir`/`cwd`, rejects mixed inputs, keeps warnings on `config`, and optionally bootstraps a synthetic graph host. Host bootstrap must not write config files.

Graph search uses this spec in two ways:

1. Configured CLI search: `resolveCliContext` -> `openSpecdHost` -> kernel stored on graph CLI context.
2. `runGraphSearch`: `ctx.kernel.project.getConfig.execute()` then path projection.
3. Bootstrap CLI search: `createGraphHostContext` -> `createSdkContext(config)`.

### Implementation Status

| Requirement              | Status    | Evidence                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied | `host-context.ts` exposes only `kernel` and `createGraphProvider`. `runGraphSearch` reads config via `ctx.kernel.project.getConfig.execute()`. Factory is synchronous and returns a new provider each call (`createCodeGraphProvider`).                                                                                               |
| createSdkContext         | Satisfied | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Same `config` reference is closed over.                                                                                                                                                      |
| openSpecdHost            | Satisfied | Rejects mixed `configPath`+`startDir`. Forced path vs discovery vs cwd. Warnings stay on `config`. `allowBootstrapFallback` builds synthetic graph config only when discovery fails and `configPath` is absent. Configured CLI search does **not** pass `allowBootstrapFallback`; CLI bootstrap is owned by `resolveGraphCliContext`. |
| Config mutation boundary | Satisfied | No write APIs on `SdkHostContext`. Search/host bootstrap only load config.                                                                                                                                                                                                                                                            |

CLI configured `createGraphHostContext` returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }` without calling `createSdkContext`. The object still matches `SdkHostContext`. The factory closes over the CLI-resolved `config`; search projection reads config from the reused kernel. Those two configs come from the same `resolveGraphCliContext` result.

The SDK host module was not modified by this change. `sdk:run-graph-search` remains a no-op because file ranges/snippets are forwarded, not recomputed.

### Discrepancies

1. **File `projectRelativePath` is copied from the indexed `FileNode` (pre-existing, host-config read still occurs)**
   - `sdk:host-context` requires config reads through `kernel.project.getConfig.execute()`. `runGraphSearch` does that.
   - File entries then set `projectRelativePath: item.file.projectRelativePath` and do not recompute via `toProjectRelativePath(config, item.file.path)`. Symbol fallbacks still use config.
   - Possible readings: indexed denormalized paths already applied `core:config` project-relative semantics at index time; or query-time projection should recompute from current workspace `codeRoot`.
   - Not introduced by this change. File range/snippet forwarding is unchanged.

2. **Mixed `openSpecdHost` inputs throw generic `Error` (pre-existing, not search-specific)**
   - Implementation throws `new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
   - Search never calls `openSpecdHost` with mixed inputs; CLI rejects `--config`+`--path` earlier.

No host-context break was found from LF/CRLF line indexing.

### Test Coverage

| Requirement / scenario                     | Coverage                                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Same config to kernel and provider factory | `packages/sdk/test/composition/host-context.spec.ts`                                                              |
| Fresh provider per call                    | Same file                                                                                                         |
| Graph options forwarded                    | Same file                                                                                                         |
| Discovery, forced path, startDir           | Same file                                                                                                         |
| Mixed inputs rejected                      | Same file                                                                                                         |
| Warnings stay on config                    | Same file                                                                                                         |
| Bootstrap fallback when enabled            | Same file                                                                                                         |
| Search reads kernel config                 | `run-graph-search.spec.ts` builds `SdkHostContext` with `getConfig.execute`                                       |
| CLI configured kernel reuse                | Search/stats tests mock kernel `getConfig`; no assertion that `createGraphHostContext` skipped `createSdkContext` |

### Missing Tests

- `openSpecdHost({ configPath, allowBootstrapFallback: true })` never synthesizes a fallback when the explicit file fails.
- `SdkHostContext` has no top-level `config` field.
- Host context exposes no `initProject` / `addPlugin` / `removePlugin`.
- `createSdkContext` must be awaited (implicit in current tests).
- CLI `createGraphHostContext` configured path reuses the provided kernel and binds `createCodeGraphProvider` to the same config.
- Bootstrap `graph search` creates a kernel through `createSdkContext` when `kernel` is null.

### Spec Dependency Chain

- Depends on `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec.
- `sdk:with-open-graph-provider` depends on this spec for `createGraphProvider`.
- Search still consumes this contract after the file-search change.

### Summary counts

| Metric                       | Count          |
| ---------------------------- | -------------- |
| Requirements in spec         | 4              |
| In scope for graph search    | 4              |
| Satisfied                    | 4              |
| Partial                      | 0              |
| Discrepancies / observations | 2 pre-existing |
| Introduced by this change    | 0              |

---

## 4. `sdk:with-open-graph-provider`

### Requirements Summary

`withOpenGraphProvider(ctx, fn, options?)` creates a provider from `SdkHostContext`, optionally runs `beforeOpen`, calls parameterless `open()`, runs `fn`, closes, then `afterClose`. Optional `recoverOpenFailure` closes first and retries open at most once. Errors from `fn` must not be masked by close. The helper must not call `process.exit()`.

Graph search uses this helper on both host paths:

- CLI: `withProvider` -> `withOpenGraphProvider` -> callback calls `runGraphSearch(..., { provider })`.
- SDK without caller provider: `runGraphSearch` -> `withOpenGraphProvider(ctx, executeWithProvider)`.
- SDK with caller provider: helper is skipped; CLI already opened the provider.

### Implementation Status

| Requirement                     | Status    | Evidence                                                                                                                                                                                 |
| ------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| withOpenGraphProvider signature | Satisfied | `with-open-graph-provider.ts` creates via `ctx.createGraphProvider()`, `beforeOpen`, `open()`, `fn`, close, `afterClose`. Recovery closes, invokes callback once, retries `open()` once. |
| Error propagation               | Satisfied | `fn` throw closes with suppressed close errors and rethrows the callback error. Open failure closes; recovery/retry failure is terminal; `afterClose` still runs.                        |
| No process exit side effects    | Satisfied | Helper never calls `process.exit`. Test `does not call process.exit`. CLI `withProvider` also does not exit 0.                                                                           |
| Optional beforeOpen hook        | Satisfied | `beforeOpen` runs after creation and before `open()`. Search CLI does not pass `beforeOpen`; that is allowed.                                                                            |

`runGraphSearch` still opens a transient provider only when `input.provider` is omitted. CLI search always supplies the provider opened by `withProvider`, so file search runs on that opened provider. The Code Graph page-size and line-index change does not alter lifecycle.

### Discrepancies

None found against this spec on the current search path.

Note: `afterClose` runs inside the close helper after `provider.close()`, including when close fails. Spec says `afterClose` runs after the helper attempted close. Implementation matches.

### Test Coverage

| Requirement / scenario                                                                | Coverage                                                                                       |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Open before callback, close after                                                     | `packages/sdk/test/composition/with-open-graph-provider.spec.ts`                               |
| beforeOpen ordering                                                                   | Same file                                                                                      |
| Close after fn throw; original error preserved if close fails                         | Same file                                                                                      |
| Open failure cleanup with/without beforeOpen; afterClose                              | Same file                                                                                      |
| Recovery retry once; decline preserves original error; failed recovery/retry terminal | Same file                                                                                      |
| No process.exit                                                                       | Same file                                                                                      |
| CLI withProvider delegates here                                                       | `graph-cli-context.spec.ts`                                                                    |
| runGraphSearch transient open/close                                                   | `run-graph-search.spec.ts` — `opens and closes transient provider when provider is not passed` |
| Caller-owned provider not closed                                                      | Same file                                                                                      |

### Missing Tests

- CLI `graph search` integration that the provider opened by `withProvider` is the same instance passed to `runGraphSearch` (current search tests mock `withProvider`).
- Search during `recoverOpenFailure` (CLI search does not pass recovery; optional).

Coverage of the helper itself is strong. Search-path wiring tests are thinner because CLI tests mock `withProvider`.

### Spec Dependency Chain

- Depends on `sdk:host-context` and `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec.
- `cli:graph-cli-context` requires `withProvider` to delegate here.
- Unchanged by this performance change.

### Summary counts

| Metric                    | Count |
| ------------------------- | ----- |
| Requirements in spec      | 4     |
| In scope for graph search | 4     |
| Satisfied                 | 4     |
| Partial                   | 0     |
| Discrepancies             | 0     |
| Introduced by this change | 0     |

---

## 5. `core:config`

### Requirements Summary

`specd.yaml` is the project configuration source: discovery/`--config`, workspaces and `codeRoot`, graph include/exclude/test/ignore/size settings, project-relative graph paths, derived `specdPath` directories, and startup validation. Many other sections (privacy, schema, plugins, context compilation, approvals, storage writers) are not used by graph search query execution.

Graph search uses:

| Requirement                           | Search usage                                                                                                                                                                                                                                         |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Configured search loads `specd.yaml` via discovery or `--config`. `--config` remains a file entrypoint. Bootstrap is allowed by the spec’s command-family clause and is implemented by graph CLI context, not by treating `--config` as a repo root. |
| Workspaces                            | Path projection uses `config.projectRoot` and `workspaces[].codeRoot`. Bootstrap synthesizes one `default` workspace with `codeRoot` at the VCS root. `--workspace` filters by workspace name.                                                       |
| Workspace-level graph configuration   | Search does not re-read these keys. It consumes indexed `FileNode.category` (`source`/`test`/`ignored`) produced from those settings, then applies `--include-tests` / `--include-ignored` / `--all` / `--category`.                                 |
| Project-relative graph path semantics | Search results expose `projectRelativePath`. SDK `toProjectRelativePath` uses project root + workspace `codeRoot`. File hits currently copy the indexed field.                                                                                       |
| Config path and derived directories   | Graph store location is derived from loaded config / bootstrap `projectRoot`. Search opens that store through the provider; it does not invent a second config root.                                                                                 |
| Startup validation                    | Invalid config fails during `openSpecdHost` / `resolveCliContext` before provider search. Search maps context resolution failure to exit 1.                                                                                                          |
| Project-level graph configuration     | Same as workspace graph config: categorization is an index-time product consumed at search time. `--files` searches persisted indexed content, not live files.                                                                                       |
| Graph file size limit                 | Determines which files were indexed and therefore searchable. Search itself does not apply `maxFileBytes`.                                                                                                                                           |

Out of scope: Privacy, Environment variable overrides, Forced actor provider, Local config override, Cascade identity, Schema reference, Invalidation policy, Workspace names/context patterns (except names used as `--workspace` filters), Storage configuration, Named storage adapters, Template variables, Schema plugins/overrides, Context spec selection/mode/instructions, Approvals, Logging, LLM optimization, Plugin declarations, Config writer port, Legacy configuration warnings.

### Implementation Status

| Requirement                           | Status                                                           | Evidence                                                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Satisfied for search                                             | Configured path uses SDK loader discovery / forced `--config`. `--path` bypasses discovery and builds bootstrap config. `--config` is never treated as a repository root. |
| Workspaces                            | Satisfied                                                        | `SpecdConfig.workspaces` is the projection source. Bootstrap config always includes `default` with `codeRoot: vcsRoot`. Search `--workspace` is forwarded to Code Graph.  |
| Workspace-level graph configuration   | Satisfied as an index-time dependency                            | Search filters on stored `candidate.file.category`. Category flags do not re-walk gitignore or `graph.testPaths`.                                                         |
| Project-relative graph path semantics | Satisfied for symbol projection; file hits rely on indexed paths | `toProjectRelativePath` implements workspace `codeRoot` + `projectRoot`. File results copy `item.file.projectRelativePath`. `FileNode` stores that field at index time.   |
| Config path and derived directories   | Satisfied indirectly                                             | Provider composition uses resolved config. Search does not load a second config file.                                                                                     |
| Startup validation                    | Satisfied on the configured path                                 | Loader/kernel construction happens before `withProvider`. Search catches context errors and exits 1.                                                                      |
| Project-level graph configuration     | Satisfied as an index-time dependency                            | Search reads persisted `FileNode.content` (`candidate.file.content ?? ''`). `search-code-graph.ts` has no `readFile`/`readFileSync`.                                      |
| Graph file size limit                 | Satisfied as an index-time dependency                            | No search-time size check. Unindexed oversized files cannot appear in file search.                                                                                        |

The file-search change still uses persisted indexed content and UTF-16 offsets. It does not change how config is loaded or how workspace roots are interpreted.

### Discrepancies

1. **Query-time file path projection vs current workspace `codeRoot` (pre-existing observation)**
   - Spec: project-relative path is derived from project root and workspace `codeRoot`.
   - Search file projection copies the indexed `projectRelativePath`. If config `codeRoot` changed after indexing without reindex, file hits could disagree with a fresh projection. Symbol hits can still recompute when the indexed field is missing.
   - Possible readings: denormalized index field is the intended source of truth after ADR-0028; or `sdk:run-graph-search` still requires query-time config projection for files.
   - Not introduced by this change.

2. **Graph search bootstrap vs default discovery failure (authorized, pre-existing)**
   - Default `core:config` discovery exits with an error when no config is found.
   - The same requirement allows command families to define bootstrap without loading project config. Graph search uses that clause. `--config` remains a file entrypoint.

No config-contract break was found from requesting 512-row FTS pages or from `LineIndex`.

### Test Coverage

| Requirement                              | Coverage                                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--config` / discovery / bootstrap       | `graph-cli-context.spec.ts`; `graph-search.spec.ts` forwards `--config`/`--path`                                                                                       |
| Workspace path projection                | `run-graph-search.spec.ts` — `projects canonical paths to projectRelativePath across symbols, files, and documents` (file mock already contains `projectRelativePath`) |
| Category filters from indexed categories | `graph-search.spec.ts` — `--category`, `--include-tests`, `--include-ignored`, `--all`, omission notices                                                               |
| Persisted content, not live files        | `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` (change-owned; file search uses store content)                                              |
| Config loader discovery rules            | Core config tests exist project-wide; not re-executed in this read-only pass                                                                                           |

### Missing Tests

- File-result `projectRelativePath` recomputed from current `workspaces[].codeRoot` when the indexed field is absent or stale.
- Bootstrap `graph search` projects paths with synthetic `default` workspace `codeRoot` at the VCS root.
- Search after `codeRoot` change without reindex (documents whether indexed or live config wins).
- Configured search with invalid `specd.yaml` fails before provider open.
- Search `--workspace` against a non-default workspace `codeRoot`.

### Spec Dependency Chain

- `cli:entrypoint` depends on `core:config`.
- `cli:graph-cli-context` depends on `core:config` for bootstrap vs configured mode.
- `cli:graph-search` depends on `core:config` for graph configuration.
- `sdk:run-graph-search` depends on `core:config` for project configuration and workspace code roots.
- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`.
- File-search line endings do not depend on config keys; config still governs which files exist in the graph and how their paths are named.

### Summary counts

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

1. **CLI and SDK hosts still satisfy their dependency contracts after the file-search performance change.** Search still resolves config through the graph CLI context, opens the provider through `withOpenGraphProvider`, reads config through `kernel.project.getConfig.execute()`, and forwards Code Graph file `range`/`snippet` without recomputing line endings.

2. **`sdk:run-graph-search` no-op is consistent with the host contracts.** File matches remain `SourceContentMatch` objects. Compact CLI output still maps `range.startLine`/`startColumn` to `line`/`col`. LF/CRLF identity is owned by Code Graph and `cli:graph-search`, not by these dependency specs.

3. **No CLI/SDK/config implementation was changed**, so remaining gaps are pre-existing: search help-schema header, stale `process.exit(0)` constraint on `cli:graph-search`, file `projectRelativePath` copied from the index, and missing search-specific tests for kernel reuse, busy-provider exit 3, and `--config`+`--path`.

4. **Persisted-content rule still holds.** `SearchCodeGraph.searchFiles` verifies FTS candidates against `candidate.file.content` and never reads live files, which keeps search aligned with indexed graph configuration rather than the working tree.

## Aggregate counts (this partial)

| Spec                           | Requirements | In scope | Satisfied | Partial | Out of scope | Discrepancies / observations | Introduced by change |
| ------------------------------ | ------------ | -------- | --------- | ------- | ------------ | ---------------------------- | -------------------- |
| `cli:entrypoint`               | 17           | 10       | 9         | 1       | 7            | 2                            | 0                    |
| `cli:graph-cli-context`        | 4            | 4        | 4         | 0       | 0            | 1                            | 0                    |
| `sdk:host-context`             | 4            | 4        | 4         | 0       | 0            | 2                            | 0                    |
| `sdk:with-open-graph-provider` | 4            | 4        | 4         | 0       | 0            | 0                            | 0                    |
| `core:config`                  | 30           | 8        | 8         | 0       | 22           | 2                            | 0                    |
| **Total**                      | **59**       | **30**   | **29**    | **1**   | **29**       | **7**                        | **0**                |

Verdict for this partial: the current graph search implementation still satisfies the in-scope dependency contracts of these five specs after the file-search performance change. Remaining issues are pre-existing host/spec mismatches and test gaps, not regressions from line indexing or 512-row candidate pages.

---

## Partial: `_partial-code-graph-deps.md`

# Partial compliance audit: code-graph dependency specs

- Change: `graph-search-file-source-perf`
- Scope: `code-graph:composition`, `code-graph:document-model`, `code-graph:graph-store`, `code-graph:resolve-symbol-reference`
- Spec source: `node packages/cli/dist/index.js specs show <id>`
- Implementation focus: `packages/code-graph/src/application/use-cases/search-code-graph.ts` (file-search line indexing, candidate page size 512)
- Store/schema: not changed by this change; SQLite still caps candidate pages at 512
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-22T17:38:16.246Z`
- Mode: read-only; neither spec nor code is treated as automatically correct

Change intent (from proposal/design): keep ranking, suppression, snippets, and LF/CRLF file-search output; build a per-file `LineIndex`; request 512-row `searchSourceContentCandidates` pages; leave SQLite schema/FTS/`searchSourceCandidates` untouched.

---

## Spec: `code-graph:composition`

### Requirements Summary

1. **CodeGraphProvider facade** — lifecycle-managed facade; query/search/traversal delegate; force index clears logical contents without physical recreate.
2. **Pass 1 chunk analyzer wiring** — default `ChildProcessPass1ChunkAnalyzer`; worker internals stay off `"."`.
3. **Filtered-impact provider surface** — typed impact filter delegated intact; `affectedSpecs` present.
4. **Factory function** — workspace-aware and standalone factories; SQLite default; additive store/adapter registries.
5. **Package exports** — exact runtime allow-list including unified search types and source-match value objects.
6. **Public and internal entry points** — `"."` vs `"./internal"`; isolated child not a public subpath.
7. **Lifecycle management** — explicit `open`/`close`; no auto-open.
8. **Dependency on @specd/core** — runtime dependency; factory accepts `SpecdConfig`.
9. **Host use cases** — health/index/coverage orchestration; search remains a facade delegate.
10. **Symbol-reference provider surface** — single/batch resolution; exact public-binding lookup bypasses search pagination.
11. **Resolution-aware impact provider surface** — logical/declaration/binding impact without collapsing to one physical id.
12. **Adapter-backed reference normalization** — shared registry; unanchored `Tipo.miembro` / `Tipo::miembro` by stored `qualified_name`.
13. **Code Graph-orchestrated search surface** — one multi-category search; normalize exact file filters; application use case owns expansion, candidate lanes, occurrence location, symbol suppression, ranking, grouping, and post-suppression limits; exact single-file searches return every retained occurrence; delivery adapters must not reimplement cross-category behavior; backend candidate types stay internal.

Constraints relevant here: provider holds no domain logic; search remains a facade delegate.

### Implementation Status

| Requirement                              | Status                                 | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeGraphProvider facade                 | IMPLEMENTED (unchanged by this change) | `CodeGraphProviderImpl` delegates search to `SearchCodeGraph`; availability via `assertAvailable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Pass 1 chunk analyzer wiring             | IMPLEMENTED (unchanged)                | Covered by `index-pass1-rss-bounds.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Filtered-impact provider surface         | IMPLEMENTED (unchanged)                | Provider impact tests in `code-graph-provider.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Factory function                         | IMPLEMENTED (unchanged)                | Factory/backend tests in `code-graph-provider.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Package exports                          | IMPLEMENTED (unchanged)                | `public.ts` exports `SearchCodeGraphInput`/`SearchCodeGraphResult` and `SourceContentMatch`/`SourceFileSearchResult`/`SourceSearchSnippet`. `barrel.spec.ts` compares runtime exports to the allow-list.                                                                                                                                                                                                                                                                                                                                                                     |
| Public and internal entry points         | IMPLEMENTED (unchanged)                | `packages/code-graph/package.json` maps `"."` and `"./internal"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Lifecycle management                     | IMPLEMENTED (unchanged)                | Open/close/idempotent close tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Dependency on @specd/core                | IMPLEMENTED (unchanged)                | `package.json` depends on `@specd/core`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Host use cases                           | IMPLEMENTED (unchanged)                | Host factories exported; search stays on the provider.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Symbol-reference provider surface        | IMPLEMENTED (unchanged)                | Batch resolution and exact public-binding lookup tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Resolution-aware impact provider surface | IMPLEMENTED (unchanged)                | Logical declaration-set impact test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Adapter-backed reference normalization   | IMPLEMENTED (unchanged)                | Shared-registry test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Code Graph-orchestrated search surface   | IMPLEMENTED                            | `CodeGraphProviderImpl.search` normalizes exact file selectors then calls `referenceSearch.execute`. `SearchCodeGraph.execute` expands the query, runs symbol/spec/document lanes, then `searchFiles`. `searchFiles` pages `store.searchSourceContentCandidates` with `limit: 512`, verifies `candidate.file.content ?? ''` via `findSourceMatches`, suppresses symbol-represented ranges, ranks, caps general matches at 10, and applies `input.limit` after grouping. Exact-file mode keeps every retained occurrence. No live filesystem reads in `search-code-graph.ts`. |

Focus check for this change:

- Unified search still lives in one application use case.
- File occurrence location still uses persisted `FileNode.content`.
- Snippet preference is applied in `findSourceMatches` / `buildSnippet`, not by re-reading disk.
- Page size 512 is an internal request size; public search input/result shapes are unchanged.
- Store still caps at `Math.min(query.limit, 512)` in `SQLiteGraphDatabase.searchSourceCandidates`.

### Discrepancies

None found against this spec for the current `search-code-graph.ts` implementation.

Notes (not composition violations):

- Composition does not define LF/CRLF arithmetic or the 512 page size. Those belong to `cli:graph-search` and the store implementation.
- `searchFiles` still exhausts every `nextCursor` before the final file limit, matching the composition rule that category limits apply after grouping/suppression.

### Test Coverage

| Requirement / scenario                                         | Coverage                  | Tests                                                                                    |
| -------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| One provider call owns unified search                          | COVERED                   | `code-graph-provider.spec.ts`: `exposes one unified Code Graph-owned search operation`   |
| Provider normalizes exact file filters                         | COVERED                   | `normalizes an exact config-relative search file and keeps every occurrence`             |
| Public search/source-match types                               | COVERED                   | `barrel.spec.ts` allow-list                                                              |
| File occurrence verification, suppression, paging, 512 request | COVERED at use-case level | `search-code-graph.spec.ts` (see graph-store section)                                    |
| Delivery adapter does not merge category searches              | PARTIAL in this batch     | CLI/SDK specs are outside this partial; composition tests only cover the provider entry. |

### Missing Tests

- No composition-level test that unified search still returns file snippets from persisted content after the line-index change.
- No composition-level assertion that candidate pages are requested at 512 (covered in the use-case test, not the provider test).

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:traversal`, `default:_global/architecture`, `code-graph:get-graph-health`, `code-graph:index-project-graph`, `code-graph:get-spec-coverage`, `code-graph:get-change-spec-coverage`, `code-graph:resolve-symbol-reference`, `code-graph:isolated-index-worker`
- This change’s search path consumes `graph-store` candidate pages and persisted file content.
- `resolve-symbol-reference` is a composition dependency for selector/impact, not for file-source matching.

### Summary counts

- Requirements: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 2 (composition-level snippet and 512-page assertions)

---

## Spec: `code-graph:document-model`

### Requirements Summary

1. **DocumentNode properties** — `path`, `projectRelativePath`, `contentHash`, `content`, `workspace`.
2. **Reserved root namespace** — `root:<project-relative-path>` for project-global files.
3. **Textual classification fallback** — no adapter + textual → `DocumentNode`; binary skipped; filesystem-backed spec artifacts excluded; workspace-owned files not duplicated as `root:` documents.
4. **Search category** — documents are a first-class search category; results can be filtered to include or exclude `DocumentNode`s.

Constraints: documents produce no symbols/structural relations by default; document `path` must not collide with a `FileNode` path; `root` is reserved.

### Implementation Status

| Requirement                     | Status                  | Evidence                                                                                                                                                                                                                                                                               |
| ------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DocumentNode properties         | IMPLEMENTED (unchanged) | `document-node.ts` requires all five fields; `createDocumentNode` normalizes paths.                                                                                                                                                                                                    |
| Reserved root namespace         | IMPLEMENTED (unchanged) | Indexing tests persist `root:docs/...` identities.                                                                                                                                                                                                                                     |
| Textual classification fallback | IMPLEMENTED (unchanged) | Incremental index treats markdown as documents; `discover-files.spec.ts` skips binaries; `workspace-indexing.spec.ts` excludes filesystem-backed spec files and avoids workspace/`root:` duplication.                                                                                  |
| Search category                 | IMPLEMENTED             | `SearchCodeGraphInput.categories` includes `'documents'`. `SearchCodeGraph.execute` calls `store.searchDocuments` only when `'documents'` is selected, then slices to `input.limit`. Provider `searchDocuments` remains a store delegate. This change did not alter the document lane. |

Focus check:

- File-source search uses `FileNode.content` and `searchSourceContentCandidates`. Document search remains a separate store FTS lane over `DocumentNode.content`.
- Line-index / 512 page-size changes apply only to the files category.
- Document snippets still come from `searchDocuments`, not from `createLineIndex`.

### Discrepancies

None found. Document search contracts are unaffected by the file-source performance change.

### Test Coverage

| Requirement / scenario                   | Coverage | Tests                                                                                                                                                                                                                                            |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DocumentNode required properties         | COVERED  | `document-node.spec.ts`                                                                                                                                                                                                                          |
| `root:` identity                         | COVERED  | indexing / size-limit tests (`root:docs/small.md`)                                                                                                                                                                                               |
| Text file becomes DocumentNode           | COVERED  | `index-code-graph-incremental.spec.ts` markdown document                                                                                                                                                                                         |
| Binary skipped                           | COVERED  | `discover-files.spec.ts` binary filtering                                                                                                                                                                                                        |
| Spec artifact not a document             | COVERED  | `workspace-indexing.spec.ts`                                                                                                                                                                                                                     |
| Workspace file not duplicated as `root:` | COVERED  | `workspace-indexing.spec.ts` (`root:ws1/docs/guide.md` undefined)                                                                                                                                                                                |
| Documents searchable separately          | PARTIAL  | Store contract and SQLite tests cover `searchDocuments`. Unified `SearchCodeGraph` tests include `'documents'` in a multi-category request but never assert a documents-only filter or that file-source hits stay out of the documents category. |

### Missing Tests

- No `SearchCodeGraph.execute({ categories: ['documents'] })` test that only `DocumentNode` results are returned.
- No unified-search test that a source-file content hit is absent from `result.documents`.

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `code-graph:graph-store`, `core:config`
- Document search depends on graph-store `searchDocuments` and persisted `DocumentNode.content`.
- File-source candidate search is a sibling graph-store contract, not a document-model contract.

### Summary counts

- Requirements: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 2

---

## Spec: `code-graph:graph-store`

### Requirements Summary

The store port persists files (including full textual `content` and `category`), symbols, specs, documents, relations, and search indexes. Search-relevant requirements:

- **Minimum graph semantics** — persist full file `content` so snippets can be extracted without re-reading disk; persist documents and search them.
- **Search with primary-identity prioritization** — `searchSymbols` / `searchSpecs` / `searchDocuments` return ranked hits with match-aware snippets and 1-based line ranges; identity ranking; shared lexical expansion; filters before limit.
- **Source-content search candidates** — persist complete symbol construct/selection ranges; backend-neutral candidate query over persisted `FileNode.content`; input carries normalized query, raw/expanded terms, category limit, path/workspace filters, exclusions, and snippet preference; output identifies file, backend relevance, and enough content/occurrence evidence to verify matches without live filesystem reads; substring-capable index for queries of 3+ characters; bounded fallback for shorter queries; must not return every stored file for ordinary searches; store results are candidates only.
- **Contract-aware symbol search** — index declaration/return/throws supplements; file `description` is not in symbol FTS.
- Other requirements (lifecycle, upsert/remove, impact filters, batch reads, coverage, bulk indexing, freshness, semantic reader, scoped coverage) remain in force and were not modified by this change.

Verify scenario **Persisted file content is not a file result category**: `searchSymbols`/`searchSpecs`/`searchDocuments` do not add a persisted-file category; non-symbol source matches are served only by `searchSourceContentCandidates`, surfaced as the `files` category by reference-aware search.

### Implementation Status

| Requirement                                                                                                        | Status                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphStore port                                                                                                    | IMPLEMENTED (unchanged) | Abstract `GraphStore` in `domain/ports/graph-store.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Minimum graph semantics                                                                                            | IMPLEMENTED (unchanged) | SQLite `files.content` plus `file_content_fts` (`tokenize = 'trigram'`). Candidate SELECTs include `f.content`. `mapFileRow` restores `content` when non-null.                                                                                                                                                                                                                                                                                                                                                                                                                |
| Connection lifecycle / recreation / clear / generation                                                             | IMPLEMENTED (unchanged) | Store/provider tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Atomic upsert / addRelations / removeFile / spec upsert                                                            | IMPLEMENTED (unchanged) | Contract suite.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Query methods / filtered impact / batch reads / summaries / statistics                                             | IMPLEMENTED (unchanged) | Contract suite.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Search with primary-identity prioritization                                                                        | IMPLEMENTED (unchanged) | Store search methods; symbol snippets still split persisted `file_content` with `/\r?\n/` in `sqlite-graph-database.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Bulk operations                                                                                                    | IMPLEMENTED (unchanged) | `clear` / `getAllFiles` / `getAllSpecs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Reference/coverage / logical batch / member semantics / logical coverage                                           | IMPLEMENTED (unchanged) | Store + resolver tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Source-content search candidates                                                                                   | IMPLEMENTED             | Port `searchSourceContentCandidates`. SQLite uses trigram FTS for terms ≥ 3 and `instr(lower(f.content), ?)` fallback for shorter queries, with path/workspace/exclusion filters and `LIMIT`. Page cap: `const pageLimit = Math.min(query.limit, 512)`. Candidates include full `FileNode` rows. `SearchCodeGraph.searchFiles` consumes those candidates, verifies exact occurrences against persisted content, and owns suppression/ranking/limits. `searchFiles` requests `limit: 512`, matching the store maximum, and continues until `nextCursor` is absent or repeated. |
| Incompatible store / freshness / bulk indexing / contract fields / incoming deps / shared reader / scoped coverage | IMPLEMENTED (unchanged) | Existing store/index tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Contract-aware symbol search                                                                                       | IMPLEMENTED (unchanged) | Symbol FTS path unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Focus check for `search-code-graph.ts`:

- Still calls `searchSourceContentCandidates`; does not call `getAllFiles` for ordinary file search (use-case test spies `getAllFiles` and expects it unused).
- Still verifies against `candidate.file.content ?? ''`.
- Still builds snippets from that persisted content when `includeSnippet` is true.
- Line index treats `\n` / `\r\n` as breaks; lone `\r` stays in-line, matching archived file-search and store symbol-snippet splitting (`/\r?\n/`).
- Requesting 512 does not exceed the store cap; if a caller asked for more than 512, SQLite would still clamp.

### Discrepancies

1. **Candidate input omits snippet preference (baseline, not introduced by this change)**
   - Spec: candidate input SHALL carry snippet preference.
   - Code: `SourceContentCandidateQuery` has no snippet field; `searchFiles` does not pass `input.includeSnippet` to the store. Snippets are built later in `findSourceMatches` from persisted content.
   - Possibility A — spec drift: snippet preference is an application concern because the store returns candidate files, not final snippets.
   - Possibility B — implementation gap: the query DTO never grew the field the spec names.
   - Store/schema were not changed here; this is pre-existing. Observable file snippets still work.

2. **`SourceContentCandidateQuery.limit` is a page size, while the spec says “category limit” (ambiguity, baseline)**
   - Spec: candidate input carries the category limit.
   - Code: `searchFiles` always sends `512`, not `input.limit`. Final category limiting happens after page exhaustion, suppression, and ranking.
   - Possibility A — spec wording means the bounded candidate page size.
   - Possibility B — spec means the caller’s per-category result limit, which would conflict with later-page ranking.
   - Current behavior matches the change design (exhaust 512-row pages, then apply `input.limit`).

No change-caused store discrepancy: SQLite still caps at 512; schema/FTS unchanged.

### Test Coverage

| Requirement / scenario                                | Coverage                            | Tests                                                                                                                                                                                 |
| ----------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persist file content for preview extraction           | PARTIAL                             | Contract `getFile` equality after bulk commit includes the upserted node; source-candidate tests upsert `content`. Dedicated “round-trip full content via getFile” assertion is thin. |
| Search snippets and line ranges                       | COVERED for symbols/specs/documents | `graph-store.contract.ts` search ranking/snippet cases                                                                                                                                |
| Persisted file content is not a file result category  | COVERED                             | `search-code-graph.spec.ts`: `serves non-symbol source text only through the files category`                                                                                          |
| Indexed content produces bounded substring candidates | COVERED                             | Contract paging/filter test; SQLite candidate tests                                                                                                                                   |
| Short query uses bounded fallback                     | COVERED                             | Contract short-query `'xy'` case                                                                                                                                                      |
| Store does not own unified result semantics           | COVERED                             | Use case owns verification/suppression/limits; store returns candidates                                                                                                               |
| File search uses persisted content, not `getAllFiles` | COVERED                             | `requests subsequent candidate pages until the post-suppression limit is filled`                                                                                                      |
| Page size 512 requested by `searchFiles`              | COVERED                             | `given a file-category search, when candidate pages are requested, then the store limit is 512`                                                                                       |
| Store cap 512                                         | PARTIAL                             | Implementation `Math.min(query.limit, 512)` present; no SQLite/contract test requests `limit > 512` and asserts at most 512 rows                                                      |
| Later page can outrank earlier page                   | COVERED                             | `ranks later source candidate pages before applying the file limit` (mocked pages, not a real 512-row SQLite page)                                                                    |
| LF/CRLF ranges and snippets from persisted content    | COVERED                             | LF/CRLF identity, lone-CR, snippet, no-snippet, and oracle tests in `search-code-graph.spec.ts`                                                                                       |
| In-memory candidate helper                            | DIVERGENT TEST DOUBLE               | `InMemoryGraphStore.searchSourceContentCandidates` scans stored files and honors `query.limit` without a 512 cap. Acceptable for the helper; production SQLite still caps.            |

### Missing Tests

- SQLite/contract test that `searchSourceContentCandidates({ limit: 513 })` (or any value > 512) returns at most 512 candidates.
- Integration test that later-page ranking still holds when pages are actually 512 rows, not mocked 1-row pages.
- Explicit store round-trip assertion that `getFile` / candidate pages return the same persisted `content` used for snippet extraction.
- Candidate-query test for snippet preference (blocked until the DTO/spec disagreement is resolved).

### Spec Dependency Chain

- Declared: `code-graph:symbol-model`, `default:_global/architecture`, `code-graph:staleness-detection`, `code-graph:document-model`
- `SearchCodeGraph` is the application consumer of source-content candidates.
- Document search uses document FTS, not `file_content_fts`.
- This change did not alter store APIs; it only changed how the application pages and maps persisted file content.

### Summary counts

- Requirements: 32
- Implemented: 32
- Partial: 0
- Missing: 0
- Discrepancies: 2 (both baseline/ambiguity; 0 change-caused)
- Missing tests: 4

---

## Spec: `code-graph:resolve-symbol-reference`

### Requirements Summary

1. **Structured reference input** — structured fields authoritative; `Tipo.miembro` / `Tipo::miembro` resolve by stored `qualified_name` equality; other owner-qualified text needs a proven adapter/`symbolReferenceSyntax`.
2. **Logical canonical targets** — logical symbol plus every contributing declaration.
3. **Resolution target kind and declaration evidence** — discriminated logical vs exact-declaration results.
4. **Public and local binding identity** — export slots and lexical local bindings stay distinct.
5. **Deterministic resolution precedence** — canonical id, qualified name, file/owner declaration, public binding, import/alias, hierarchy.
6. **Package import bindings** — persisted `import:package` only; no same-name guess.
7. **Resolution outcomes** — `resolved` / `ambiguous` / `unresolved` / `missing` with reason codes.
8. **Freshness and coverage gate** — batch freshness assessment; stale/unknown corpus cannot prove absence.
9. **Hierarchy-aware members** — local override wins; competing inherited members ambiguous.
10. **Batch and backend-independent resolution** — shared health, no per-link full scan, session/persisted parity.
11. **Return principal resolution and return-driven binding typing** — depth-bounded return typing for calls/throws.

This spec does not define file-search line endings, snippet windows, or source-content candidate paging.

### Implementation Status

| Requirement                                                  | Status                  | Evidence                                                                                                                |
| ------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Structured reference input                                   | IMPLEMENTED (unchanged) | `ResolveSymbolReference` + `qualifiedLookupText`; tests for unanchored `EditChange.execute` / `ArchiveChange::execute`. |
| Logical canonical targets                                    | IMPLEMENTED (unchanged) | Discriminated logical results with declaration sets.                                                                    |
| Resolution target kind and declaration evidence              | IMPLEMENTED (unchanged) | Logical vs physical selector tests.                                                                                     |
| Public and local binding identity                            | IMPLEMENTED (unchanged) | Alias/ambiguity/local-binding tests.                                                                                    |
| Deterministic resolution precedence                          | IMPLEMENTED (unchanged) | Precedence and “do not borrow another owner’s member” tests.                                                            |
| Package import bindings                                      | IMPLEMENTED (unchanged) | Covered in resolver/index package-import tests.                                                                         |
| Resolution outcomes                                          | IMPLEMENTED (unchanged) | Ambiguity and missing-absence tests.                                                                                    |
| Freshness and coverage gate                                  | IMPLEMENTED (unchanged) | Dirty/stale/partial/public-surface tests.                                                                               |
| Hierarchy-aware members                                      | IMPLEMENTED (unchanged) | Ancestor-member and MRO tests.                                                                                          |
| Batch and backend-independent resolution                     | IMPLEMENTED (unchanged) | Mixed-batch and high-cardinality tests.                                                                                 |
| Return principal resolution and return-driven binding typing | IMPLEMENTED (unchanged) | Resolver/index tests for return-driven typing.                                                                          |

Focus check:

- `search-code-graph.ts` does not import or call `ResolveSymbolReference`. Graph dependents of `ResolveSymbolReference` are provider, indexer, and selector services.
- Symbol search still uses `findLogicalSymbolsByQualifiedNames` / `qualifiedLookupText` for exact-lane grouping. That is a search identity lane, not the resolver contract. This change did not modify `exactQualifiedTargets`.
- File-source line indexing does not feed resolver locations. Parser/symbol lines remain independent of `LineIndex`.
- The change therefore does not alter resolver inputs, outcomes, freshness gates, or qualified-name equality.

### Discrepancies

None found. The file-source performance change does not implement or bypass this spec.

Observation (not a discrepancy): search and resolution both use `qualifiedLookupText`, but only `ResolveSymbolReference` is bound by this spec’s freshness, ambiguity, and evidence-path rules. Search grouping is covered by composition/search specs.

### Test Coverage

| Requirement                             | Coverage       | Tests                                                               |
| --------------------------------------- | -------------- | ------------------------------------------------------------------- |
| Qualified-name equality, including `::` | COVERED        | `resolve-symbol-reference.spec.ts` unanchored and multi-owner cases |
| Adapter/syntax fallback rules           | COVERED        | no-facet / PHP syntax cases                                         |
| Logical vs declaration discrimination   | COVERED        | logical/public-binding/physical selector cases                      |
| Ambiguity, missing, freshness, coverage | COVERED        | dedicated outcome/freshness cases                                   |
| Hierarchy and return-driven typing      | COVERED        | ancestor/MRO and return-principal cases                             |
| Batch parity                            | COVERED        | mixed/reordered/high-cardinality batch cases                        |
| Search file-source change vs resolver   | NOT APPLICABLE | No resolver scenario depends on `LineIndex` or candidate page size  |

### Missing Tests

- None required by this spec for the file-source performance change.
- Optional regression: confirm `SearchCodeGraph.executeSymbols` qualified-name hits still match resolver equality after unrelated search edits (search tests already cover `keeps ordinary names on the existing tiers and proves an unanchored member`).

### Spec Dependency Chain

- Composition depends on this spec for provider resolution.
- Graph-store persists `qualified_name` and reference facts consumed by the resolver.
- File-source search depends on persisted `FileNode.content`, not on resolver output, except that returned symbol selection ranges suppress overlapping file occurrences.

### Summary counts

- Requirements: 11
- Implemented: 11
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing tests: 0 (for this change’s file-source scope)

---

## Cross-spec focus: search, candidates, snippets, `FileNode.content`, page cap 512

| Contract                                    | Current behaviour                                                          | Satisfied?     |
| ------------------------------------------- | -------------------------------------------------------------------------- | -------------- |
| Unified search owned by Code Graph          | `CodeGraphProviderImpl.search` → `SearchCodeGraph.execute`                 | Yes            |
| Source-content candidates from store        | `searchFiles` pages `searchSourceContentCandidates`                        | Yes            |
| Verify against persisted `FileNode.content` | `findSourceMatches(candidate.file.content ?? '', ...)`                     | Yes            |
| No live file reads at query time            | No `fs` usage in `search-code-graph.ts`                                    | Yes            |
| Snippets from persisted content             | `includeSnippet` builds `buildSnippet(lineIndex.lines(), range)`           | Yes            |
| Precise ranges without snippets             | `includeSnippet: false` omits snippet, keeps `range`                       | Yes            |
| Store page cap 512                          | `SQLiteGraphDatabase.searchSourceCandidates`: `Math.min(query.limit, 512)` | Yes, unchanged |
| Application requests store maximum          | `SOURCE_CONTENT_CANDIDATE_PAGE_SIZE = 512`                                 | Yes            |
| Exhaust pages before final file limit       | `do/while` until cursor exhausted; later-page ranking test                 | Yes            |
| Documents remain a separate category        | `store.searchDocuments` when `'documents'` selected                        | Yes            |
| Resolver contract untouched                 | `ResolveSymbolReference` not on the file-search path                       | Yes            |

---

## Batch totals

| Spec                                  | Requirements | Implemented | Partial | Missing | Discrepancies        | Missing tests |
| ------------------------------------- | ------------ | ----------- | ------- | ------- | -------------------- | ------------- |
| `code-graph:composition`              | 13           | 13          | 0       | 0       | 0                    | 2             |
| `code-graph:document-model`           | 4            | 4           | 0       | 0       | 0                    | 2             |
| `code-graph:graph-store`              | 32           | 32          | 0       | 0       | 2 baseline/ambiguity | 4             |
| `code-graph:resolve-symbol-reference` | 11           | 11          | 0       | 0       | 0                    | 0             |
| **Total**                             | **60**       | **60**      | **0**   | **0**   | **2**                | **8**         |

Change-caused implementation violations against these four specs: **0**.

`search-code-graph.ts` still satisfies the composition search surface and the graph-store source-content candidate/snippet/`FileNode.content` contracts. SQLite still caps candidate pages at 512, and file search now requests that maximum.

---

## Partial: `_partial-globals.md`

# Partial compliance audit: global specs

- **Change:** `graph-search-file-source-perf`
- **Change path:** `/Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261221-214711-graph-search-file-source-perf`
- **Mode:** change-scoped global-spec audit
- **Merged change spec used:** `cli:graph-search` via `changes spec-preview`
- **Graph:** `state: current`, `stale: false`, `lastIndexedRef: f0a04e4ad`
- **Implementation files in scope (working tree vs HEAD):**
  - `packages/code-graph/src/application/use-cases/search-code-graph.ts`
  - `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`
  - `docs/cli/graph.md`
  - `docs/guide/code-graph.md`
- **Audit rule:** neither spec nor code is treated as automatically correct. Discrepancies list both interpretations.

---

## Consistency question: lone CR vs `_global/cross-platform`

This is the primary cross-spec finding for this change.

### Evidence from specs

**`default:_global/cross-platform` — Requirement: Line endings and encoding**

> Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent. Content hashes, change detection, and marker files that record installed state MUST compute on content normalized to LF. Text written by specd MUST be UTF-8 without BOM, and readers MUST tolerate a leading BOM. Code MUST NOT use `os.EOL` to decide the format of persisted files.

**`default:_global/testing` — Requirement: Tests are POSIX- and Windows-compatible**

> When logical text identity matters (content hashes, “already installed” marker files), tests and production helpers under test MUST treat CRLF and lone CR as equivalent to LF so Windows checkouts do not spuriously fail.

**Merged `cli:graph-search` — Requirement: Source line endings** (from `changes spec-preview`)

> Source-file match ranges and snippet previews SHALL treat LF (`\n`) and CRLF (`\r\n`) as equivalent line breaks. Indexed source content that differs only in those line endings SHALL produce identical 1-based `startLine`/`endLine` and identical `startColumn`/`endColumn` for corresponding occurrences. A `\r` that belongs to a CRLF pair MUST NOT increment the column. Offsets and columns SHALL remain UTF-16 code units.
>
> A lone CR (`\r`) that is not part of a CRLF pair MUST NOT start a new line. It SHALL remain inside the current line for both match ranges and snippet splitting.

Verify scenario **Lone CR stays inside the line**:

> GIVEN indexed source content `ab\rneedle` whose only `\r` is a lone CR  
> WHEN source-content search runs for `needle`  
> THEN the match range stays on line 1  
> AND the `\r` immediately before `needle` does not increment the start column  
> AND `startColumn` is `2`

### Evidence from `createLineIndex`

`createLineIndex` lives in `packages/code-graph/src/application/use-cases/search-code-graph.ts`. Graph search resolved it as `code-graph:packages/code-graph/src/application/use-cases/search-code-graph.ts:function:createLineIndex` at line 561. Direct caller: `findSourceMatches` at line 650.

Line-start construction only treats `\n` (char code 10) as a break:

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

Snippet splitting keeps a lone CR inside the line. A new line starts only after `\n`; a CRLF pair drops both terminator characters:

```620:636:packages/code-graph/src/application/use-cases/search-code-graph.ts
    lines(): readonly string[] {
      if (cachedLines !== undefined) return cachedLines
      const result: string[] = []
      for (let k = 0; k < lineStarts.length; k += 1) {
        const lineStart = lineStarts[k]
        if (lineStart === undefined) continue
        const nextStart = lineStarts[k + 1]
        if (nextStart === undefined) {
          result.push(content.slice(lineStart))
          continue
        }
        const crlf =
          nextStart >= 2 &&
          content.charCodeAt(nextStart - 2) === 13 &&
          content.charCodeAt(nextStart - 1) === 10
        result.push(content.slice(lineStart, nextStart - (crlf ? 2 : 1)))
      }
```

JSDoc on `LineIndex` states: `Line breaks are \n and \r\n. A lone \r is not a line break.`

Worked result for `ab\rneedle` / query `needle`:

- no `\n`, so `lineStarts = [0]`
- `needle` starts at offset 3
- previous code unit is `\r`, so column becomes `3 - 1 = 2`
- range is line 1, `startColumn` 2 — matches the merged `cli:graph-search` scenario and the test at `search-code-graph.spec.ts` lines 1099–1125

### Interpretation A — global cross-platform spec is the governing rule

If “CRLF, lone CR, and LF are equivalent” means every parser of disk-originated text must treat all three as line breaks, then:

- `cli:graph-search` contradicts `_global/cross-platform` by requiring that a lone CR MUST NOT start a new line.
- `createLineIndex` implements the change spec, and therefore also diverges from the global spec.
- Tests that lock `ab\rneedle` to line 1 / column 2 encode that divergence.
- Docs that say only “LF and CRLF as equivalent line breaks” also omit lone-CR equivalence.

Supporting evidence for A:

- The global requirement names lone CR explicitly, alongside CRLF and LF.
- `_global/testing` also names lone CR for logical text identity.
- Indexed file content originates from disk (`readFileSync(..., 'utf-8')` / `contentBuffer.toString('utf-8')` in `index-code-graph.ts`). Search later parses that persisted text.
- Classic Mac / some Windows tools emit lone CR. A Windows or macOS checkout that stored lone-CR files would get different line numbers than an LF copy of the same logical lines.

### Interpretation B — change spec and implementation are a scoped line-model, and “equivalent” is about identity/readability rather than making lone CR a line break

If “equivalent” means text using any of those endings remains readable and comparable, while line-oriented source locations follow the repository’s existing LF/CRLF line model, then:

- `cli:graph-search` can specialize file-search line arithmetic without rewriting the global hashing rule.
- `createLineIndex` matches the merged change spec and the archived `offsetsToRange` / `split(/\r?\n/)` behavior.
- Lone CR remaining inside the line keeps file-search ranges aligned with parser locations, symbol snippets, and spec/document snippet ranges, which the design says still split on LF/CRLF only.
- Hash helpers elsewhere already treat lone CR as equivalent to LF (`normalizeNewlines` in `packages/core/src/domain/services/normalize-newlines.ts` and `compute-graph-fingerprint.ts` rewrite both `\r\n` and lone `\r` to `\n`). That is a different operation from source-range line numbering.

Supporting evidence for B:

- `_global/cross-platform` verify scenario for line endings is **CRLF checkout does not change identity** and talks about hashes / change detection, not 1-based source columns.
- `_global/testing` scopes lone-CR equivalence to “logical text identity” for hashes and marker files.
- The change design records an explicit decision: keep archived LF/CRLF and lone-CR file-search behaviour; treating lone CR as a line break across the graph is deferred.
- `createLineIndex` still makes CRLF and LF produce identical public ranges, which is the Windows-checkout case the global verify scenario actually describes.

### Reviewer decision needed

The two specs currently give opposite instructions for lone CR in file search:

| Source                                             | Lone CR starts a new line?                              |
| -------------------------------------------------- | ------------------------------------------------------- |
| `default:_global/cross-platform` (literal reading) | Yes — CRLF, lone CR, and LF MUST be equivalent          |
| Merged `cli:graph-search`                          | No — lone CR MUST NOT start a new line                  |
| `createLineIndex`                                  | No — only `\n` pushes a new line start                  |
| Tests / docs for this change                       | No — tests assert line 1; docs mention LF and CRLF only |

Possible resolutions, without assuming which side is wrong:

1. Treat this as a global-spec violation: change `cli:graph-search`, `createLineIndex`, tests, and docs so lone CR is a line break.
2. Treat this as an intentional scoped exception: amend `_global/cross-platform` (or add a documented exception) so source-location parsing may keep lone CR inside the line, while hashes still normalize lone CR to LF.
3. Treat “equivalent” as underspecified: clarify in the global spec whether equivalence means “same line breaks” or “same logical text after normalization.”

---

## Spec: `default:_global/architecture`

### Requirements Summary

- Packages with business logic use `domain` / `application` / `infrastructure`; inner layers never import outer layers.
- Domain is pure (no I/O).
- Application talks to the outside world only through ports.
- Rich entities, value objects, abstract-class ports, pure domain functions, manual DI.
- Optional `composition/` is the only layer that imports infrastructure.
- YAML validated at the infrastructure boundary.
- Adapter packages (`cli`, `mcp`, `plugin-*`) contain no business logic.
- One-way package DAG; curated public barrels.

### Implementation Status

| Requirement                                         | Status                      | Evidence                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layered structure                                   | Implemented for this change | Edits stay in `code-graph` application use case, tests, and docs. No new layer introduced.                                                                                                                                                                                                                             |
| Domain layer is pure                                | N/A / unchanged             | No domain files modified.                                                                                                                                                                                                                                                                                              |
| Application layer uses ports only                   | Implemented                 | `SearchCodeGraph` still depends on abstract `GraphStore`. `graph impact --file code-graph:src/application/use-cases/search-code-graph.ts --direction dependencies` shows domain ports/value objects/services; no new infrastructure import. File header imports `GraphStore` from `../../domain/ports/graph-store.js`. |
| Rich domain entities                                | N/A                         | No entity changes.                                                                                                                                                                                                                                                                                                     |
| Value objects expose behaviour                      | N/A                         | No VO changes. New `LineIndex` is a private application helper, not a domain VO.                                                                                                                                                                                                                                       |
| Ports with shared construction are abstract classes | Unchanged / already true    | `GraphStore` is `export abstract class GraphStore`.                                                                                                                                                                                                                                                                    |
| Pure functions for stateless domain services        | N/A                         | `createLineIndex` is an application helper, not a domain service.                                                                                                                                                                                                                                                      |
| Manual dependency injection                         | Implemented                 | `SearchCodeGraph` constructor still receives `GraphStore`.                                                                                                                                                                                                                                                             |
| Composition layer                                   | N/A                         | Composition files unchanged.                                                                                                                                                                                                                                                                                           |
| YAML validated at infrastructure boundary           | N/A                         | No YAML I/O in this change.                                                                                                                                                                                                                                                                                            |
| Adapter packages contain no business logic          | Implemented                 | Design and git diff: CLI and SDK sources unchanged. Search semantics remain in Code Graph.                                                                                                                                                                                                                             |
| No circular package dependencies                    | Implemented                 | No `package.json` dependency edits.                                                                                                                                                                                                                                                                                    |
| CLI guide delivery adapter                          | N/A                         | Unrelated.                                                                                                                                                                                                                                                                                                             |
| Curated public package entry points                 | Implemented                 | New helpers are module-private; public barrels unchanged.                                                                                                                                                                                                                                                              |

### Discrepancies

None found in the change implementation against architecture requirements.

### Test Coverage

Architecture itself is structural. Application tests instantiate `SearchCodeGraph` with `InMemoryGraphStore`, which is a store double rather than a concrete SQLite adapter. That matches “use cases receive ports.”

### Missing Tests

- No architecture-specific tests are required for this performance/line-index change.
- Existing layer-boundary lint remains the enforcement path (`_global/eslint`).

### Summary counts

- Requirements reviewed: 14
- Implemented / unchanged-compliant: 8
- N/A to this change: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/conventions`

### Requirements Summary

- Strict TypeScript, ESM / NodeNext, named exports, kebab-case files.
- No `any`; explicit return types on public functions.
- Domain/application errors extend `SpecdError`.
- Private backing fields use `_`.
- Collection `list`/`search` return metadata first; content loaded on demand.
- Prefer `readonly` / `as const`.

### Implementation Status

| Requirement                               | Status                   | Evidence                                                                                                                                                                                                                 |
| ----------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript strict mode                    | Implemented              | `packages/code-graph/tsconfig.json` extends `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. New code uses `lineStarts[mid]` guards consistent with unchecked index access. |
| ESM only                                  | Implemented              | `@specd/code-graph` has `"type": "module"`. New imports keep `.js` suffixes.                                                                                                                                             |
| Named exports only                        | Implemented              | New symbols are private (`LineIndex`, `createLineIndex`, page-size constant). Existing exports remain named.                                                                                                             |
| File naming                               | Implemented              | `search-code-graph.ts` and `search-code-graph.spec.ts` under mirrored `test/`.                                                                                                                                           |
| No `any`                                  | Implemented              | Graph file search for `: any` in the use-case file returned no file hits.                                                                                                                                                |
| Explicit return types on public functions | Implemented              | `SearchCodeGraph.execute` / `searchFiles` already annotated. New private helpers also have explicit return types.                                                                                                        |
| Error types                               | N/A                      | No new errors.                                                                                                                                                                                                           |
| Underscore backing fields                 | Unchanged                | No new getter-backed fields.                                                                                                                                                                                             |
| Lazy loading — metadata before content    | Implemented / consistent | File search still uses persisted `FileNode.content` from the store. `--snippet` remains opt-in. Change does not add speculative live-file reads.                                                                         |
| Immutability preference                   | Implemented              | New types use `readonly` arrays (`readonly string[]`, `SourceRange` fields).                                                                                                                                             |

### Discrepancies

None found in the changed production code.

### Test Coverage

Conventions are mostly compile/lint enforced. The new tests live at `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts`.

### Missing Tests

- No dedicated convention tests; enforcement is `tsc` + ESLint.

### Summary counts

- Requirements reviewed: 10
- Implemented / unchanged-compliant: 9
- N/A: 1
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/cross-platform`

### Requirements Summary

- Equivalent production behaviour on macOS, Linux, and Windows.
- Paths via `node:path`; logical IDs keep `/`.
- No case-sensitivity assumptions; disk names Windows-valid.
- **Text read from disk MUST be parsed so that CRLF, lone CR, and LF are equivalent.**
- Hashes / markers normalize to LF; UTF-8 without BOM on write; readers tolerate BOM.
- Portable process spawning; no POSIX-only permission/symlink assumptions; atomic replace; OS dirs from `os.*`.

### Implementation Status

| Requirement                            | Status                                | Evidence                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portability is a baseline requirement  | Partial / contested                   | LF vs CRLF file-search output is implemented and tested as identical. Lone CR is intentionally **not** treated as a line break. See consistency question.                                                                                                                               |
| Filesystem paths                       | N/A / unchanged                       | Search uses persisted logical `FileNode.path` values. New code does not concatenate host paths.                                                                                                                                                                                         |
| Case sensitivity                       | N/A                                   | No path-identity changes.                                                                                                                                                                                                                                                               |
| Names valid on every platform          | N/A                                   | No new disk names.                                                                                                                                                                                                                                                                      |
| Line endings and encoding              | **Discrepancy / consistency finding** | CRLF and LF ranges/snippets are equivalent. Lone CR is not treated as a line break. Indexer still reads source as UTF-8 without a BOM-strip in the sampled `contentBuffer.toString('utf-8')` path; that path is outside this change’s edit set. Search itself does not read live files. |
| Processes and shell                    | N/A                                   | No process spawning added.                                                                                                                                                                                                                                                              |
| Permissions and symlinks               | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| File locking, replacement, path length | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| Directories and environment            | N/A                                   | Unchanged.                                                                                                                                                                                                                                                                              |
| Enforcement                            | Partial                               | New Vitest cases cover LF/CRLF identity and lone-CR non-break. CI still runs the three-OS matrix. There is no test that lone CR, LF, and CRLF copies of the same logical lines produce identical file-search ranges.                                                                    |

Hash/marker LF normalization is not part of this change. Existing helpers such as `normalizeNewlines` still rewrite both CRLF and lone CR to LF for digests.

### Discrepancies

1. **Lone CR line-break policy (primary).**
   - Global spec: CRLF, lone CR, and LF MUST be equivalent when parsing text read from disk.
   - Change spec + `createLineIndex` + tests: lone CR MUST NOT start a new line.
   - Both interpretations are in the consistency section above.

2. **BOM on persisted source (out of change edit set, noted only as context).**  
   Cross-platform requires readers to tolerate a leading BOM. This change does not modify indexer reads. File search parses whatever string is already stored. Not scored as a regression introduced here.

### Test Coverage

Present:

- LF vs CRLF identical ranges, scores, totals, omitted counts.
- CRLF `\r` does not increment column (`ab\r\nX` → line 2, column 0).
- Lone CR stays on line 1 with `startColumn` 2.
- Snippets for LF/CRLF join with `\n` and contain no `\r`.
- Lone-CR snippet retains `\r`.
- CRLF ranges remain without `--snippet`.
- Mixed-ending oracle using `split('\n')` and trailing-`\r` strip.

Absent relative to a strict global reading:

- No test that a lone-CR copy of a multi-line file yields the same line numbers as LF/CRLF copies.

### Missing Tests

- If Interpretation A is accepted: add LF / CRLF / lone-CR equivalence tests for file-search ranges and snippets.
- If Interpretation B is accepted: current lone-CR tests match the change spec; a comment or spec note that file-search line arithmetic is exempt from “lone CR is a line break” would make the global contract auditable.
- No Windows-path tests are needed for the new helpers; they operate on UTF-16 string offsets, not host paths.

### Summary counts

- Requirements reviewed: 10
- Implemented: 1 (CRLF/LF file-search identity)
- Partial / contested: 2 (portability baseline; line endings)
- N/A: 7
- Discrepancies: 1 primary consistency finding
- Missing tests: 1 (lone-CR equivalence), depending on interpretation

---

## Spec: `default:_global/testing`

### Requirements Summary

- Vitest only; tests in mirrored `test/` with `.spec.ts`.
- Unit-test use cases with mocked ports; no FS/network in unit tests.
- Port mocks fully implement the port; unused methods throw.
- Infra integration uses unique `os.tmpdir()` dirs and cleanup.
- Tests POSIX- and Windows-compatible; `node:path`; no sole `chmod 0o000`.
- Logical text identity treats CRLF and lone CR as equivalent to LF.
- Tests must also verify `_global/cross-platform` production rules.
- Given/When/Then names; no snapshots.

### Implementation Status

| Requirement                                   | Status                     | Evidence                                                                                                                                                  |
| --------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test runner                                   | Implemented                | New cases use Vitest `describe` / `it` / `expect` / `vi`.                                                                                                 |
| Unit tests for domain and application layers  | Implemented                | New tests call `SearchCodeGraph.execute` against `InMemoryGraphStore`. No filesystem.                                                                     |
| Port mocks are typed                          | Implemented / pre-existing | Tests use the existing `InMemoryGraphStore` helper, not `as unknown as GraphStore`.                                                                       |
| Integration tests for infrastructure adapters | N/A                        | Store adapter unchanged.                                                                                                                                  |
| Tests are POSIX- and Windows-compatible       | Implemented for new cases  | Fixtures are in-memory strings with explicit `\n` / `\r\n` / `\r`. No host temp paths, no `chmod`, no process spawn.                                      |
| Fixtures are valid on Windows                 | Implemented                | No hardcoded `/tmp` or `file:///tmp`.                                                                                                                     |
| Tests verify the cross-platform contract      | Partial                    | LF/CRLF production rule is tested. Lone-CR equivalence is tested as a **non**-break, which verifies the change spec and may fail a strict global reading. |
| Test naming                                   | Implemented for new cases  | New `it(...)` titles use `given … when … then …`. Older tests in the same file still use other phrasing; that pre-exists this change.                     |
| No snapshot tests                             | Implemented                | New assertions are explicit.                                                                                                                              |

### Discrepancies

1. **Lone CR vs “CRLF and lone CR equivalent to LF”.** Same consistency question. The testing spec’s lone-CR sentence is scoped to hashes and marker files. File-search ranges are a different identity. If reviewers read the sentence as applying to any logical text identity, the new tests contradict it. If they keep the hash/marker scope, the tests are compliant with testing and with `cli:graph-search`.

2. **LF/CRLF identity test is narrower than the change-spec scenario.** The scenario requires identical ranking and occurrence suppression as well as ranges and counts. The new test searches each copy as an exact single file, so it compares per-file ranges/score/counts, not a combined ranking of LF vs CRLF files and not suppression against returned symbols.

### Test Coverage

New tests added by this change:

- `given LF and CRLF copies of the same source, when file search runs, then match ranges ranking and counts are identical`
- `given lone CR content, when file search runs, then the match stays on line 1 with startColumn 2`
- `given LF and CRLF copies, when snippet search runs, then previews share content range and LF joins`
- `given lone CR content, when snippet search runs, then the snippet line still contains CR`
- `given CRLF content, when snippet search is off, then precise ranges remain and snippets are omitted`
- `given mixed line endings, when file search returns matches, then every range equals the split oracle`
- `given a file-category search, when candidate pages are requested, then the store limit is 512`

Pre-existing related coverage kept:

- `ranks later source candidate pages before applying the file limit`

### Missing Tests

- Combined LF vs CRLF ranking/suppression in one result set (change-spec scenario; also the testing rule that tests verify production line-ending behaviour).
- Lone-CR vs LF/CRLF line-number equivalence, if Interpretation A is accepted.
- No CLI/SDK test was added; design says those hosts only project Code Graph ranges. Acceptable if Code Graph tests are the contract tests.

### Summary counts

- Requirements reviewed: 9
- Implemented: 7
- Partial: 1
- N/A: 1
- Discrepancies: 2
- Missing tests: 2

---

## Spec: `default:_global/continuous-integration`

### Requirements Summary

- Track `.github/workflows/ci.yml`.
- Same job on macOS, Ubuntu, and Windows; any failure blocks merge.
- PR + push to `main`; do not call Gemini workflows.
- pnpm 10.6.5, Node 22, frozen lockfile; native modules from install.
- `pnpm build` → `pnpm typecheck` → `pnpm test`.
- Vitest includes `@specd/code-graph`; excludes mcp/public-web.

### Implementation Status

| Requirement                             | Status                | Evidence                                                                                         |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Workflow file is tracked                | Unchanged / compliant | `.github/workflows/ci.yml` still present. This change does not edit CI files.                    |
| Three operating systems                 | Unchanged / compliant | Matrix remains `macos-latest`, `ubuntu-latest`, `windows-latest`.                                |
| Matrix enforces cross-platform contract | Unchanged             | New tests will run on all three runners once CI executes this branch. No runner exclusion added. |
| When the workflow runs                  | Unchanged / compliant | `pull_request` and `push` to `main`.                                                             |
| Toolchain install                       | Unchanged / compliant | pnpm 10.6.5, Node 22, `pnpm install --frozen-lockfile`.                                          |
| Checks                                  | Unchanged / compliant | build → typecheck → test. `@specd/code-graph` remains in the test set via package `vitest run`.  |

### Discrepancies

None introduced by this change.

Residual risk: the lone-CR / cross-platform consistency question is not something CI can decide. CI can only show that the new tests pass on all three OS runners.

### Test Coverage

CI coverage is workflow-level. This audit did not re-run the full three-OS matrix.

### Missing Tests

- None required of the CI spec itself.
- The new Vitest file is already on the CI test path for `@specd/code-graph`.

### Summary counts

- Requirements reviewed: 6
- Implemented / unchanged-compliant: 6
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/docs`

### Requirements Summary

Relevant to this change:

- Docs live under `docs/` in the prescribed tree.
- `docs/guide/` requires `title`, `description`, integer `sidebar_position`.
- Code Graph capabilities MUST be prominently documented.
- Every CLI command has a `docs/cli/` page; **output contract changes MUST update the corresponding documentation in the same change**.
- `docs/cli/index.md` completeness; sidebar reachability.
- Hand-written SDK-collection docs (`docs/code-graph/`, etc.) need the same frontmatter.
- JSDoc on functions/methods/classes/types/interfaces.
- Documentation stays aligned when public contracts change; follow-up-only doc fixes are rejected.
- Illustrative doc list is not exhaustive.

Other requirements (ADR format/numbering, MCP, SDK tombstone, skills guide, guide-sdk) are project-wide and not modified by this change.

### Implementation Status

| Requirement                             | Status                                 | Evidence                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory structure                     | Implemented                            | Updates are in `docs/cli/graph.md` and `docs/guide/code-graph.md`.                                                                                                                                                                                                                                                          |
| User guide frontmatter                  | Implemented                            | `docs/guide/code-graph.md` still has `title`, `description`, `sidebar_position: 10`.                                                                                                                                                                                                                                        |
| Code Graph prominently documented       | Implemented                            | `--files` section remains; line-ending sentence added.                                                                                                                                                                                                                                                                      |
| CLI documentation / output contract     | Partial                                | `docs/cli/graph.md` Files bullet now says file `line`/`col` and snippet ranges treat LF and CRLF as equivalent line breaks. `docs/cli/cli-reference.md` still describes graph-search file matches without that line-ending sentence, and still talks about a zero-based half-open `range` rather than compact `line`/`col`. |
| Guide recipes                           | Partial / unchanged                    | `docs/guide/code-graph.md` was updated. `docs/guide/cli.md` was not inspected as a required target by the change design; global docs say CLI recipes live there.                                                                                                                                                            |
| SDK collection frontmatter              | N/A for the two edited files           | `docs/guide/code-graph.md` is a user guide, not an SDK-collection root. `docs/cli/graph.md` is a command reference.                                                                                                                                                                                                         |
| JSDoc on all symbols                    | Implemented for new production symbols | `LineIndex`, `range`, `lines`, `createLineIndex`, nested `resolve`, page-size constant, and updated `buildSnippet` have JSDoc with `@param` / `@returns`. Tests are JSDoc-exempt.                                                                                                                                           |
| Docs stay aligned with contract changes | Partial                                | Design required the two files that were updated. Global docs also say any in-repo doc that documents the old shape is in scope.                                                                                                                                                                                             |
| ADR creation                            | Observation                            | Design chose a non-obvious line-ending rule (lone CR is not a break) and rejected the alternative. No new ADR was added. `_global/docs` says significant decisions include non-obvious choices between real alternatives. This may be considered already covered by existing architecture ADRs, or it may need an ADR.      |

Checked docs against the change:

**`docs/cli/graph.md`**

- Frontmatter present.
- Output Schema Files bullet: `File line/col and snippet ranges treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.
- Does **not** claim lone CR is a line break.
- Matches design docs check: mention LF/CRLF; do not claim lone CR is a line break.

**`docs/guide/code-graph.md`**

- Frontmatter present.
- **Source File Content Search (`--files`)**: `Source ranges and snippets treat LF and CRLF as equivalent line breaks.`
- Does **not** mention lone CR.

**`docs/cli/cli-reference.md`** (graph search section around line 1430)

- Still describes file matches with original matched text and a zero-based half-open `range`.
- No LF/CRLF sentence.
- This file was not in the change diff.

### Discrepancies

1. **Docs document LF/CRLF equivalence and omit lone CR.**
   - Aligns with Interpretation B and the change design.
   - Under Interpretation A, docs also fail to state that lone CR is equivalent to LF/CRLF.
   - Even under Interpretation B, a reader of `_global/cross-platform` cannot tell from these docs that file search keeps lone CR inside the line.

2. **`docs/cli/cli-reference.md` not updated.**
   - `_global/docs`: output contract changes MUST update corresponding documentation in the same change; the illustrative list is not exhaustive.
   - Counter-evidence: the dedicated command page `docs/cli/graph.md` was updated, and the change design named only `graph.md` and `code-graph.md`.
   - Pre-existing compact-output drift in `cli-reference.md` (`range` vs `line`/`col`) is outside this change’s intended contract delta, but the new line-ending sentence is part of the output contract.

3. **Possible missing ADR** for the lone-CR line-model decision. Both sides: the decision is non-obvious and rejected a real alternative; it is also an implementation restoration of archived behaviour rather than a new architecture.

### Test Coverage

Docs requirements are not unit-tested in this change. Design listed a manual docs check.

### Missing Tests

- No automated docs assertion that `graph.md` / `code-graph.md` mention LF/CRLF and do not claim lone CR is a line break.
- No docs test that `cli-reference.md` matches the command page.

### Summary counts

- Requirements reviewed: 12 (change-relevant subset of the global docs spec)
- Implemented: 7
- Partial: 3
- N/A / unchanged project-wide: 2
- Discrepancies: 3
- Missing tests: 2

---

## Spec: `default:_global/error-handling-conventions`

### Requirements Summary

- User-facing errors follow the Specd Error Contract (`specd: true`, stable `code`, actionable message).
- Core and dependent packages extend `SpecdError`.
- `UPPER_SNAKE_CASE` codes; optional metadata; JSDoc on error classes.
- Expected validation failures MUST NOT use generic `Error`.

### Implementation Status

| Requirement              | Status | Evidence                                                                                            |
| ------------------------ | ------ | --------------------------------------------------------------------------------------------------- |
| Specd Error Contract     | N/A    | No new error classes.                                                                               |
| core Mandate             | N/A    | Core untouched.                                                                                     |
| Monorepo Package Mandate | N/A    | No new code-graph errors.                                                                           |
| Error Code Naming        | N/A    | Unchanged.                                                                                          |
| Actionable Messaging     | N/A    | Unchanged. Store failures still propagate.                                                          |
| Metadata Extraction      | N/A    | Unchanged.                                                                                          |
| JSDoc Documentation      | N/A    | No new error classes. New helpers document parameters and returns; they do not throw domain errors. |

### Discrepancies

None. Design states: no new error classes; store failures propagate unchanged.

### Test Coverage

No new error-path tests were required for this change.

### Missing Tests

None for this spec.

### Summary counts

- Requirements reviewed: 7
- Implemented / N/A: 7
- Discrepancies: 0
- Missing tests: 0

---

## Spec: `default:_global/eslint`

### Requirements Summary

- No `any`; named exports; explicit public return types; kebab-case filenames.
- JSDoc on all functions, methods, classes, type aliases, and interfaces, including internal helpers: description, `@param`, `@returns` (omit for void), `@throws` when applicable.
- Layer boundaries via `no-restricted-imports`.
- Tests exempt from JSDoc; `dist/` and `node_modules/` excluded.
- Lint errors resolved before commit.

### Implementation Status

| Requirement                         | Status                                 | Evidence                                                                                                                                                              |
| ----------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `any`                            | Implemented                            | No `: any` in the changed use-case file.                                                                                                                              |
| Named exports only                  | Implemented                            | New helpers are not exported.                                                                                                                                         |
| Explicit return types on public API | Implemented                            | Public methods already annotated; new private helpers also annotated.                                                                                                 |
| Kebab-case filenames                | Implemented                            | `search-code-graph.ts`.                                                                                                                                               |
| JSDoc on all functions and classes  | Implemented for new production symbols | Interface, methods, `createLineIndex`, nested `resolve`, constant, and `buildSnippet` have descriptions and required tags. Nested `resolve` is a function with JSDoc. |
| Layer boundary enforcement          | Implemented                            | Application file still imports domain ports/services/VOs only.                                                                                                        |

This audit did not re-run `pnpm lint`. Status is from source inspection.

### Discrepancies

None found in the new production symbols.

### Test Coverage

ESLint is the enforcement mechanism. Test helpers such as `oracleRange` are in `*.spec.ts` and exempt from JSDoc.

### Missing Tests

- Lint was not executed in this read-only audit.

### Summary counts

- Requirements reviewed: 6
- Implemented: 6
- Discrepancies: 0
- Missing tests: 0 (lint run not part of this partial)

---

## Spec: `default:_global/logging`

### Requirements Summary

- Console-compatible `log` / `info` / `debug` / `warn` / `error`.
- `log` aliases `info`.
- Minimal implementations map `fatal` → `error` + `[FATAL]`, `trace` → `debug`/`log` + `[TRACE]`.
- Level semantics.
- Production code SHOULD avoid direct global `console` in favour of the logging abstraction.

### Implementation Status

| Requirement             | Status      | Evidence                                                                                                  |
| ----------------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| Console Compatibility   | N/A         | No logging interface added.                                                                               |
| Method Aliasing         | N/A         | Unchanged.                                                                                                |
| Level Mapping           | N/A         | Unchanged.                                                                                                |
| Log Level Semantics     | N/A         | Unchanged.                                                                                                |
| Policy on Console Usage | Implemented | Graph file search for `console.` in `search-code-graph.ts` returned no file hits. New helpers do not log. |

### Discrepancies

None.

### Test Coverage

No logging tests apply.

### Missing Tests

None.

### Summary counts

- Requirements reviewed: 5
- Implemented: 1
- N/A: 4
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

The open issue is conformance of that change spec to `_global/cross-platform`, not a mismatch between `createLineIndex` and `cli:graph-search`.

### Other docs checked

- `docs/cli/graph.md`: updated; LF/CRLF sentence present; lone CR not mentioned.
- `docs/guide/code-graph.md`: updated; LF/CRLF sentence present; frontmatter intact; lone CR not mentioned.

---

## Aggregate summary counts

| Spec                                         | Reviewed | Implemented / compliant | Partial / contested |    N/A | Discrepancies | Missing tests |
| -------------------------------------------- | -------: | ----------------------: | ------------------: | -----: | ------------: | ------------: |
| `default:_global/architecture`               |       14 |                       8 |                   0 |      6 |             0 |             0 |
| `default:_global/conventions`                |       10 |                       9 |                   0 |      1 |             0 |             0 |
| `default:_global/cross-platform`             |       10 |                       1 |                   2 |      7 |             1 |             1 |
| `default:_global/testing`                    |        9 |                       7 |                   1 |      1 |             2 |             2 |
| `default:_global/continuous-integration`     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/docs`                       |       12 |                       7 |                   3 |      2 |             3 |             2 |
| `default:_global/error-handling-conventions` |        7 |                       0 |                   0 |      7 |             0 |             0 |
| `default:_global/eslint`                     |        6 |                       6 |                   0 |      0 |             0 |             0 |
| `default:_global/logging`                    |        5 |                       1 |                   0 |      4 |             0 |             0 |
| **Total**                                    |   **79** |                  **45** |               **6** | **28** |         **6** |         **5** |

**Highest-priority finding:** lone CR. `_global/cross-platform` says CRLF, lone CR, and LF MUST be equivalent when parsing disk text. Merged `cli:graph-search` and `createLineIndex` require and implement the opposite for file-search lines. Both interpretations are recorded above for reviewer decision.
