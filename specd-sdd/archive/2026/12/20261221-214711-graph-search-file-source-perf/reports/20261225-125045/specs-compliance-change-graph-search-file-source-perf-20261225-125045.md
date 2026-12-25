# Spec compliance: graph-search-file-source-perf

Date: 2026-12-25. Mode: change (full verification). Audited inline, without subagents.

## Scope and method

- Every scenario added or modified by the change's verify deltas, across its nine specs.
  Unchanged base scenarios were not re-read one by one; they rely on the test suites.
- Merged `specs` previews searched for contradictions with the replaced rules
  (`SPECD_DEBUG`, logger-level stack gating, `GLOB`, console logs on stdout): none found.
- Evidence: CLI runs in a temporary project and in this repository, code reading, and the
  post-verifying hooks (exit 0).
- Base: earlier report `reports/20261224-110051`; its findings were addressed by task
  groups 14–18.

## Result

**Not passing.** Two scenarios fail and one requirement has a known gap.

## Findings

### F1. Stack traces missing with `-v` on several error paths (implementation)

`cli:entrypoint`, `Requirement: Error message format`, scenarios "Stack trace shown on
request" and "Guide stack traces follow the shared rule".

Paths that call `cliError` directly do not pass `stack`:

| Location (`packages/cli/src/commands/`)          | Observed                                                 |
| ------------------------------------------------ | -------------------------------------------------------- |
| `guide/index.ts` `handleGuideError`              | `-v guide nope-topic`: no stack                          |
| `guide-sdk/index.ts` `handleGuideSdkError`       | `-v guide-sdk nope-topic`: no stack                      |
| `graph/hotspots.ts` context resolution           | `-v graph hotspots --config /nonexistent.yaml`: no stack |
| `graph/index-graph.ts` context resolution (~235) | `-v graph index --config /nonexistent.yaml`: no stack    |
| `graph/index-graph.ts` indexing failure (~318)   | code reading only                                        |
| `change/transition.ts` invalid transition (~309) | code reading only                                        |

`graph search` goes through `handleError` and does print the stack. The design covered only
`handle-error.ts`. No test covers these paths.

Fix: pass `stack` at each site (or route through `handleError`), with tests.

### F2. `spec` entries in `otherMatches` ignore `--file` (spec or implementation)

`sdk:run-graph-search`: "When `file` / `filePattern` is set, every `otherMatches` path SHALL
satisfy it"; scenario "otherMatches honour the file filter".

`graph search "graph search" --symbols --file 'packages/sdk/src/*'` returns `spec` entries
(`graph-search`, `run-graph-search`, `spec-search`, …) whose `path` is a spec path, which
the selector cannot match. `run-graph-search.ts` pushes spec entries without filtering;
symbol, file and document entries are filtered.

`cli:graph-search` and `code-graph:composition` apply `--file` to symbols, source files and
documents only, so the delta wording is broader than the rest of the change.

Options: (a) narrow the `sdk:run-graph-search` wording to symbol, file and document entries
(recommended); (b) omit `spec` entries when a file filter is set.

### F3. SQLite search for a term containing `İ` finds no candidate files (known gap)

`code-graph:composition`: "Source-content matching SHALL be case-insensitive". Predates the
change. Recorded in `design.md` (F-C) and in
`EXPLORATION_SOURCE_SEARCH_UNICODE_CASE.md`, which also notes that 1–2 character non-ASCII
terms are case-sensitive.

## Verified as satisfied

- Literal `--file`: `(auth)`, `[id]`, `a+b` exact selectors in canonical, project-relative and
  absolute form; `*[id]*`; `*(*` and `*[*` do not fail. Filter applied in SQL before paging,
  with no post-filter shrinking pages.
- Console logs on stderr; stdout stays pure JSON; default runs of `changes list`,
  `specs list`, `project status`, `graph stats`, `graph search`, `config show` write nothing
  to stderr.
- Host-context failure before provider open is format-aware.
- `UNEXPECTED_ERROR` payload, `otherMatches` path/line consistency, compact snippet blocks,
  LF/CRLF ranges, candidate paging, derived config directories: covered by passing tests.
- `matchesFilePattern` exported from the public surface; `compileFilePattern` is not.

## Summary

| Finding | Type                             | Severity |
| ------- | -------------------------------- | -------- |
| F1      | implementation and tests         | medium   |
| F2      | spec wording (or implementation) | low      |
| F3      | known limitation                 | low      |

## User decision (2026-12-25)

- **F2:** `--file` does not apply to specs, by design. Narrow the `sdk:run-graph-search`
  requirement and scenario to symbol, file and document entries. `spec` entries in
  `otherMatches` stay unfiltered.
- **New behaviour for `graph search` (`cli:graph-search`):**
  - `--file` with `--specs` as the only category flag fails with an error.
  - `--file` with `--specs` plus another category flag runs: the filter applies to the other
    categories, specs come unfiltered, and a warning goes to stderr.
  - No category flags: no error and no warning.
  - Help and CLI docs state that `--file` does not apply to specs.
- **F1:** fix on the same pass (not discussed further; drop it if the user says otherwise).
