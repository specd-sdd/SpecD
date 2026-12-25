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
