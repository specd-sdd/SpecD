# Verification and compliance report — change `graph-search-file-source-perf`

- **Mode:** `specd-verify` full + change audit
- **Timestamp:** 20261224-110051
- **Relation to earlier work:** extends `reports/20261224-101513/` (same source code; no `packages/` source changed since). That report was not edited.
- **Method:** audited inline, without subagents, concentrating on the change core, the delta scenarios, and re-checking earlier findings. This is not a repeat of the 33-spec sweep.
- **Evidence validity:** graph `current`, `stale: false`; `dist` of cli, sdk, code-graph and core is newer than the matching `src`.

## Verdict

**Verification FAILS.** Scenarios in the merged specs of this change do not pass:

| Failing scenario                                                                                                                                                                               | Cause               | Introduced by this change |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------- |
| `cli:graph-search` _Exact file selector accepts every supported path form_, _Exact file selector constrains symbol results_; `code-graph:composition` _Provider normalizes exact file filters_ | F1                  | Yes                       |
| `cli:graph-search` _Text-mode snippet block uses line range header and custom markers_                                                                                                         | compact output (D1) | No                        |
| `cli:entrypoint` _Stack trace shown when logger debug level is enabled_, and the guide scenario _Stack traces are gated on SPECD_DEBUG_                                                        | #3                  | No                        |

“Pre-existing” records origin, not result: these scenarios stay in the merged specs and will fail again on the next verification. Also introduced by this change: D7 (`otherMatches` points at a line that does not exist).

**Recommended: both** (`/specd-design`, then `/specd-implement`). Moving the stack-trace scenarios to a separate change is possible only if the user explicitly accepts them as failing here.

## Test, type and lint results

| Check                                     | Result                                                          |
| ----------------------------------------- | --------------------------------------------------------------- |
| `vitest` code-graph                       | 108 files, 2095 tests passed                                    |
| `vitest` sdk                              | 15 files, 154 tests passed                                      |
| `vitest` cli                              | 90 files, 1327 tests passed                                     |
| `vitest` core `config-loader.spec.ts`     | 159 tests passed (rest of core not run; no core source changed) |
| `tsc --noEmit` code-graph, sdk, cli, core | no errors                                                       |
| `eslint` on changed `.ts` files           | no errors                                                       |

The suites pass because no test uses a path with regex metacharacters.

## New findings

### F1. `--file` treats path characters as regex syntax — BLOCKER (implementation, owned by this change)

`--file` is compiled with `new RegExp` after escaping only `.` and `*`:

- `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` (`compileSearchFilePattern`)
- `packages/code-graph/src/application/use-cases/search-code-graph.ts` (`matchesSearchFilePattern`)
- `packages/sdk/src/orchestration/run-graph-search.ts` (`matchesSearchFilePattern`)
- `packages/code-graph/test/helpers/in-memory-graph-store.ts` (`compileInMemorySearchFilePattern`; the test double has the same defect)

Reproduced on a temporary indexed project with `app/(auth)/page.ts`, `app/[id]/page.ts`, `app/a+b/page.ts`, `app/plain.ts`, all containing `zebraNeedle`:

| Command                                 | Result                                                           |
| --------------------------------------- | ---------------------------------------------------------------- |
| `--files --file app/plain.ts`           | 1 file (correct)                                                 |
| `--files --file 'app/(auth)/page.ts'`   | `No results found`                                               |
| `--files --file 'app/[id]/page.ts'`     | `No results found`                                               |
| `--files --file 'app/a+b/page.ts'`      | `No results found`                                               |
| `--files --file 'app/(auth)/*'`         | `No results found`                                               |
| `--symbols --file 'app/(auth)/page.ts'` | `No results found`                                               |
| `--file '*(*'` (files, documents)       | `fatal: Invalid regular expression … Unterminated group`, exit 3 |
| `--file '*[*'` (files, symbols)         | `fatal: … Unterminated character class`, exit 3                  |

Baseline comparison: source-file candidates were previously filtered with SQLite `lower(f.path) GLOB lower(?)` (removed by this diff). Direct check: `GLOB` self-matches `(auth)` and `a+b` paths, but not `[id]`. So `()` and `+` are **regressions** for `--files`; `[...]` was already broken. For symbols, the full-text lane already used the regex (pre-existing there), but the logical-target lane did not: `HEAD` compared `location.filePath === anchored` and `target.surface === anchored` for selectors containing `:`, which exact selectors become after canonical rewriting. So exact symbol selectors with `()`, `+` or `[...]` **also regress in that lane**. Documents ignored `--file` before, so the crash is new for them.

Such paths are common (Next.js route groups and dynamic segments, `c++` directories).

Violates: merged `cli:graph-search` (“An exact file selector SHALL accept canonical workspace-relative, config/project-relative, and absolute path forms”; “Returned source-file and document results MUST match the selector”), its scenarios _Exact file selector accepts every supported path form_ and _Exact file selector constrains symbol results_, and `code-graph:composition` _Provider normalizes exact file filters_.

Suggested fix: one shared matcher that escapes every regex metacharacter except `*` (the logic is currently copied four times); add tests with `()`, `[]`, `+`, `$`. Whether `[...]` should be literal or a class is not stated by the spec; literal is consistent with “supports `*` wildcards”.

### F2. Case folding can shift match offsets — pre-existing, not blocking

`findSourceMatches` searches `content.toLowerCase()` and applies the offsets to the original content. `İ` lowercases to two UTF-16 units. A file with `İİİİ` before `zebraColumn` returned `text: "umn here\n"` with a wrong column. `HEAD` has the same lowercase-then-slice logic, so this change did not introduce it. No delta scenario covers it.

### F3. `--file` candidate scan restarts for every store page — low

With `filePattern`, `searchSourceCandidates` re-reads candidates from offset 0 (512 rows, with content) until `offset + fetchLimit` matches exist. Cost grows quadratically once matches exceed one page. No slowdown observed here (`const --files`: 5.7 s without `--file`, 3.9–5.0 s with it; single runs).

### F4. Logger output reaches stdout for unexpected errors — pre-existing

With this project's `logging.level: debug`, the F1 crash under `--format json` printed a pino log line with the stack on **stdout** and no structured error. `cli:entrypoint` says diagnostics go to stderr.

## Equivalence check of the performance rewrite

`createLineIndex` (from the built bundle) was compared with the removed `offsetsToRange` and `split(/\r?\n/)` on random strings over `a b \n \r \r\n space 😀`: **1,268,279 ranges, 0 mismatches**, line splitting identical. No defect found in the binary search, the CRLF column rule or the lone-CR rule.

## Delta scenarios (added or modified by this change)

| Spec                                     | Scenarios                                                                               | Result                                                                                                                   | Evidence                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `cli:graph-search`                       | LF/CRLF ranges, lone CR, snippets, precise ranges                                       | PASS                                                                                                                     | code-graph suite, differential check |
| `cli:graph-search`                       | No results; document delegation; compact `line`/`col`                                   | PASS                                                                                                                     | live, source                         |
| `cli:graph-search`                       | Exact selector accepts every path form; exact selector constrains symbols               | **FAIL**                                                                                                                 | F1                                   |
| `cli:graph-search`                       | Wildcard `--file`                                                                       | PASS for the documented patterns, **FAIL** with literal metacharacters                                                   | F1                                   |
| `cli:graph-search`                       | Detailed-mode scenarios (headers, TOON, snippets, grouping, bindings, omissions, order) | PASS                                                                                                                     | cli suite                            |
| `cli:graph-search`                       | _JSON output includes workspace and scores…_                                            | **Artifact mismatch**: this change's delta says `{symbols, specs, documents}`; requirement and code also include `files` | delta text, D5                       |
| `cli:graph-search`                       | Compact vs detailed omission keys; empty `omitted`                                      | PASS                                                                                                                     | live, suite                          |
| `cli:graph-search`                       | `otherMatches` symbols and documents; public-binding surface                            | PASS (see D7)                                                                                                            | suite, live                          |
| `cli:graph-search`                       | Document filter; `packages/sdk/**`                                                      | PASS                                                                                                                     | live, suite                          |
| `cli:graph-search`                       | Declaration text; documentation coverage; return after close                            | PASS                                                                                                                     | suite, docs, source                  |
| `code-graph:composition`                 | Exact filters normalize                                                                 | **FAIL**                                                                                                                 | F1                                   |
| `code-graph:composition`                 | Documents and project-relative wildcard                                                 | PASS                                                                                                                     | suite                                |
| `code-graph:document-model`              | Document `filePattern`                                                                  | PASS                                                                                                                     | suite                                |
| `code-graph:graph-store`                 | `filePattern` (documents, symbols, source), page size, snippet preference               | PASS for tested patterns (F1 applies)                                                                                    | suite                                |
| `core:config`                            | Derived `{configPath}/graph` and `tmp`                                                  | PASS                                                                                                                     | config-loader tests                  |
| `cli:graph-cli-context`                  | Host-context failure is format-aware                                                    | PASS for `SpecdError`; a generic `Error` gets stderr only                                                                | suite, source                        |
| `cli:entrypoint`, `sdk:run-graph-search` | no-op deltas                                                                            | —                                                                                                                        | —                                    |

Scenarios not touched by the deltas were **not** re-evaluated one by one. They rest on the green suites and the 10:15 report. Exceptions checked are listed below.

## Review of report 20261224-101513

| Earlier item                                                               | Re-check                                                                                                                                                                          | Result                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #2 “configured graph commands do not pass the resolved kernel” (CONFIRMED) | All five commands pass `{ kernel }` as the fourth argument: `search.ts:485`, `hotspots.ts:276`, `impact.ts:505`, `stats.ts:168`, `why.ts:176`; `createGraphHostContext` reuses it | **REFUTED.** Scenario _Configured provider reuses resolved kernel_ passes. The CLI partial was right                                                                                                                                                                                |
| #1 / D1 compact `--snippet` lacks `snippet @ L` and `>>>`                  | Live output confirms                                                                                                                                                              | **Confirmed.** The literal scenario _Text-mode snippet block uses line range header and custom markers_ fails on default output. The scenario predates compact default; recommend scoping it to `--detailed` (artifact), or implement markers in compact                            |
| #3 SpecdError stack / `SPECD_DEBUG`                                        | `cliError` never prints a stack; CLI does not read `SPECD_DEBUG`                                                                                                                  | **Confirmed, pre-existing.** `cli:entrypoint` also contradicts itself (`SPECD_DEBUG` vs logger level)                                                                                                                                                                               |
| #4 `--file` gaps closed                                                    | Barrel and `packages/sdk/**` work                                                                                                                                                 | **Confirmed**, but incomplete: F1 was not detected                                                                                                                                                                                                                                  |
| #5 `{configPath}/graph`                                                    | Delta and runtime agree                                                                                                                                                           | Confirmed; canonical spec updates on archive                                                                                                                                                                                                                                        |
| #6, #7 baseline `core:config` / init tmp gitignore                         | Not re-verified                                                                                                                                                                   | Pre-existing, not blocking                                                                                                                                                                                                                                                          |
| #8 / D9 lone CR vs cross-platform                                          | —                                                                                                                                                                                 | Already decided by the user; not reopened                                                                                                                                                                                                                                           |
| #9, #10 downgrades                                                         | —                                                                                                                                                                                 | No objection                                                                                                                                                                                                                                                                        |
| D4 verify wording names two default categories                             | Four categories still satisfy “both symbol and spec results are returned”                                                                                                         | Stale wording only, passes                                                                                                                                                                                                                                                          |
| D5 detailed JSON listed without `files`                                    | The text is in this change's own delta                                                                                                                                            | Artifact mismatch owned by this change; fix in design                                                                                                                                                                                                                               |
| D7 `otherMatches` path/line pairing                                        | `Change --specs --file 'packages/core/src/index*'` returns `packages/core/src/index.ts` line **277**; that file has 8 lines                                                       | **Regression owned by this change** (medium): the removed code took `relPath` and `line` from the same declaration or hit; `selectOtherMatchSymbolLocation` can pair a barrel path with another file's line. No spec sentence governs `line`, so it needs a spec sentence and a fix |

## Recommended route

1. **`/specd-design` first:** scope the snippet-marker scenario to `--detailed` (or require markers in compact); add `files` to the detailed JSON scenario; state the `otherMatches.line` rule and the `[...]` semantics; resolve the `cli:entrypoint` stack-trace contradiction (or explicitly defer it).
2. **`/specd-implement` next:** fix F1 with tests, and D7.
3. **Separate changes (not blocking):** F2, F4, baseline `core:config` items. F3 is optional.

## Limits of this audit

- Scenarios outside the deltas were not re-evaluated one by one.
- Run inline, not with the subagent batches the compliance skill prescribes; there are no `_partial-*.md` files.
- The speed-up was **not measured** against the old code. The timings only compare runs with and without `--file`.

## User decision (2026-12-24)

Route: **both** (design, then implement). The user also wants the pre-existing problems fixed **in this change**, so item 3 of the recommended route no longer defers them.

In scope for design:

- F1 and D7 (introduced by this change).
- Compact `--snippet` markers (D1). The request is to fix it, so decide in design how compact output satisfies the scenario; narrowing the scenario to `--detailed` would not be a fix.
- Stack trace for `SpecdError` and the `SPECD_DEBUG` / logger-level contradiction (#3).

To confirm with the user during design (pre-existing, not named as failing scenarios in the summary given to them):

- F2 (offset shift after `İ`), F3 (candidate rescans), F4 (logger output on stdout).
- Baseline `core:config` items (#6, #7); they were not re-verified in this audit.
