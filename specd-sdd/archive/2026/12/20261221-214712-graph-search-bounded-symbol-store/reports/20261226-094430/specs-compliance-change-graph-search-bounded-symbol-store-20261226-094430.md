# Spec compliance: graph-search-bounded-symbol-store (re-audit)

Single audit batch. Full findings below.

## Detailed Findings

# Re-audit: graph-search-bounded-symbol-store (after fixes)

Previous report: `reports/20261226-084255/_partial-change.md`. Merged specs unchanged. Paths: `CG` = `packages/code-graph`, `UC` = `CG/src/application/use-cases/search-code-graph.ts`, `DB` = `CG/src/infrastructure/sqlite/sqlite-graph-database.ts`.

## Verdict

- **D1 is closed for the paths that were reported** (category classification and both surface lookups). One smaller content load remains for an exact `--file` selector.
- **No result regression found** from the new lookup. It does introduce a whole-`files`-table read that one spec sentence can be read to forbid (D9).
- **One new test is vacuous:** "applies kind and excluded-workspace filters before the limit" passes with those filters removed.

## What was run

- code-graph: sqlite store, search bounds, use case, contract suites: 339 passed. SDK search: 18 passed. CLI search: 45 passed.
- `tsc --noEmit` (code-graph) and eslint on the files changed since the last report: clean. Full `pnpm test`/build not run.
- Mutation checks: source was altered in memory by a temporary Vite transform; no repo file was modified. The temporary config and timing script lived in the scratchpad and were removed.

## D1 verification

Closed:

- `UC:138-147` `loadFileSummaries` uses `getAllFileSummaries()`, whose SELECT (`DB:1304`) omits `content` and `description`.
- All three former `getFilesByPaths` uses now go through it: classification (`UC:~226`), `executeSymbols` surfaces (`UC:~350`), `exactQualifiedTargets` (`UC:~553`).
- Category and `projectRelativePath` values are the same as before. The worker already exposes the operation; the in-memory store implements it.

Residual (Low, preexisting, static analysis only):

- `CodeGraphProvider.search` with a non-wildcard `filePattern` calls `resolveFileSelector` (`code-graph-provider.ts:991`), which runs `store.getFile(input)` / `getDocument` (`resolve-graph-selector.ts:447`) and, failing that, `findFilesByProjectRelativePath` / documents. These SELECT `content` (`DB:534`, `DB:581`), also for a symbols-only search without preview.
- Against: sqlite-graph-store "symbol search MUST NOT select file content at all". For: that rule is about the store's symbol search; this is selector normalisation, bounded to the selected resource.
- No other content load was found on the symbol lane. The files, specs and documents categories read content by design.

## New finding

### D9. Every symbol search now reads the whole `files` table (Medium-Low, decision)

- `loadFileSummaries` fetches all summaries and filters in the application. It can run up to three times in one search (`--file` plus a qualified token), and again in the SDK secondary search when that one covers symbols.
- Spec text against it: graph-store, "Source-content search candidates": "It MUST NOT scan and return every stored file to the application layer for ordinary searches."
- Reading for compliance: the sentence sits in the source-content candidate requirement and concerns the content index. Summaries carry no content, the query matches the targeted projection sqlite-graph-store requires, and the summary-query requirement permits such callers ("such as ..."). The indexer and provider already use it, but not on a search path.
- Also against the proposal's aim: work now grows with repository size, not with `limit`.
- Measured on this repo (direct read-only connection, `v8` serialise round trip, not through the worker): all summaries 1366 rows, 448 KB, 8.8 ms per call; 40 full file rows 462 KB, 0.8 ms. Memory per call is similar to 40 full files here; time is higher and grows linearly with file count.
- Alternative: a by-path summary read. It needs a new port method and a spec delta.

Batching requirements (exact batch node retrieval, worker-efficient batch reads) are not violated: it is one set-based RPC with no per-identity calls.

## Do the new tests fail without the behaviour?

| Mutation                                           | Result                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| classification back to `getFilesByPaths`           | caught ("never loads full files", `search-code-graph.spec.ts:152`) |
| `executeSymbols` surface lookup back to full files | caught (same test)                                                 |
| `exactQualifiedTargets` lookup back to full files  | **not caught**                                                     |
| preview options not forwarded                      | caught (`:137`)                                                    |
| SQLite ignores `excludePaths`                      | caught (`sqlite-search-bounds.spec.ts:174`)                        |
| SQLite filters after the limit (symbols)           | caught (`:174`)                                                    |
| SQLite reads previews beyond the limit             | caught (`:189` and the one-read test)                              |
| SQLite ignores `kinds`                             | **not caught**                                                     |
| SQLite ignores `excludeWorkspaces` (both checks)   | **not caught**                                                     |
| SQLite ignores `workspace`                         | **not caught**                                                     |
| in-memory ignores `excludePaths`                   | caught (`graph-store.contract.ts:125`)                             |
| CLI stops passing `includePreviewRange`            | caught (3 tests)                                                   |
| CLI always passes `includePreviewRange: true`      | caught (2 tests)                                                   |

SQLite mutations were run against the use-case, search-bounds and in-memory contract suites, not the worker-backed `sqlite-graph-store.spec.ts`. A grep found no search-level `kinds`/`excludeWorkspaces` test there, and only one `workspace` test.

**Why `:197` is vacuous:** the target is a `class`, which outranks the `function` fixtures through the kind tier, so it is first with no filter at all. With `limit: 1` both loop iterations return it. Fix: make the target rank lowest (for example a `variable`, filtered with `kinds: [Variable]`).

## Status of earlier findings

| Id  | Finding                                               | Status                                                  |
| --- | ----------------------------------------------------- | ------------------------------------------------------- |
| D1  | Full file content loaded without preview              | Fixed for reported paths; exact-selector residual above |
| D2  | Spec/document `snippet()` over all FTS matches        | Open (left deliberately)                                |
| D3  | "every requested filter" wording; `kind` vs `kinds`   | Open                                                    |
| D4  | Lone CR vs `default:_global/cross-platform`           | Open                                                    |
| D5  | `Infinity` limit differs between SQLite and in-memory | Open                                                    |
| D6  | Preview read not atomic with candidate query          | Open                                                    |
| D7  | `cli-reference.md` not updated                        | **Closed**; table row and paragraph match the behaviour |
| D8  | `SymbolSearchHit` not exported                        | Open                                                    |

| #   | Earlier test gap                                             | Status                                                                                                |
| --- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 1   | Lower-ranked row asserted only length                        | Closed, verified by mutation                                                                          |
| 2   | Files cut by limit not tested                                | Closed, verified by mutation                                                                          |
| 3   | No check of spec/document content outside retained rows      | Open                                                                                                  |
| 4   | Contract lacked limit-after-filters                          | Partly: symbols with `excludePaths` only; specs and documents absent                                  |
| 5   | `kinds`/workspace predicate untested                         | **Open**; the new test does not cover it                                                              |
| 6   | No spec/document tie-break test                              | Open                                                                                                  |
| 7   | Preference combinations at composition level                 | Open                                                                                                  |
| 8   | SDK secondary search `includePreviewRange: false` unasserted | Open                                                                                                  |
| 9   | CLI output fields                                            | Partly: detailed JSON closed; TOON, text guard, compact view with missing range, LF/CRLF via CLI open |
| 10  | Throwing predicate                                           | Open                                                                                                  |
| 11  | In-memory `localeCompare` vs binary order                    | Open                                                                                                  |
| 12  | Test reaches into private `db`                               | Open (style)                                                                                          |

## Not audited

Same as the previous report: requirements outside the touched set were not re-audited in depth.

The tree still holds modified `specs/*/spec-lock.json` and untracked `packages/schema-std/test/.gitkeep`; check they are not swept into this change's commit.
