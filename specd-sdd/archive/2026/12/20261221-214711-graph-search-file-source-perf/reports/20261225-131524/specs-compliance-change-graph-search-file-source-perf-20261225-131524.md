# Spec compliance: graph-search-file-source-perf

Date: 2026-12-25. Mode: change (full verification). Audited inline, without subagents.

## Scope and method

- Scenarios added or modified in this pass (`cli:graph-search` `--file` with specs,
  `sdk:run-graph-search` filtered `otherMatches`) and the two findings of
  `reports/20261225-125045`.
- The other scenarios of the change were verified in that report. The code added since then
  touches `--file`/`--specs` handling and error reporting only; the test suites were rerun.
- Evidence: tests, CLI runs in this repository and in a temporary project, code reading, a
  scan of every `catch` in `packages/cli/src` that reports an error, and the post-verifying
  hooks (exit 0).
- Final run: `pnpm test` 25/25 tasks, `pnpm typecheck` 26/26, `pnpm lint` and `pnpm build`
  exit 0.

## Result

**Passing**, with one known limitation that predates the change.

## Previous findings

| Finding                                                   | Status               | Evidence                                                                                                                                                                  |
| --------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1: no stack with `-v` on several error paths             | fixed                | `test/commands/error-diagnostics.spec.ts`; `-v guide nope` prints a stack, `guide nope` does not; the `catch` scan finds no error report without `handleError` or a stack |
| F1b: context failures reported `CLI_ERROR`                | fixed                | `graph hotspots --config /nonexistent.yaml --format json` reports `CONFIG_VALIDATION_ERROR`                                                                               |
| F2: `spec` `otherMatches` under `--file`                  | resolved in the spec | requirement narrowed to symbol, file and document entries; SDK test added                                                                                                 |
| F3: term containing `İ` finds no candidate file in SQLite | open, known          | `design.md` (F-C), `EXPLORATION_SOURCE_SEARCH_UNICODE_CASE.md`; 1–2 character non-ASCII terms are case-sensitive                                                          |

## New scenarios

| Scenario                                                                                                                   | Result |
| -------------------------------------------------------------------------------------------------------------------------- | ------ |
| `--specs --file` fails before opening the provider, structured error in json and toon                                      | pass   |
| `--specs --symbols --file`: symbols filtered, specs identical to the unfiltered run, one stderr warning, stdout valid JSON | pass   |
| No category selectors with `--file`: no warning                                                                            | pass   |
| `--symbols --file`: no warning, `spec` `otherMatches` unfiltered                                                           | pass   |
| `--file` help and both CLI documents state that it does not apply to specs                                                 | pass   |

## Behaviour changes to note

- `graph hotspots`, `impact`, `index`, `stats` and `why` report the typed error code on
  context failures. An untyped failure there, and in `search`, is now `UNEXPECTED_ERROR` with
  exit code 3 instead of exit code 1.
- Indexing worker failures report their own code instead of `CLI_ERROR`, still with exit 3.

## Context failures with real inputs

| Input                                                                      | Code                      | Exit |
| -------------------------------------------------------------------------- | ------------------------- | ---- |
| no `specd.yaml` and no VCS; `--path` nonexistent, non-repository or a file | `CLI_VALIDATION_ERROR`    | 1    |
| malformed or invalid `specd.yaml`                                          | `CONFIG_VALIDATION_ERROR` | 1    |

The user mistakes tried stay typed with exit 1; exit 3 applies only to untyped failures.
`-v graph hotspots` and `-v graph index` with a missing config print the stack. No document
under `docs/` states the replaced codes.

## Deviations and gaps

- The stack tests live in one file, `error-diagnostics.spec.ts`, not spread over the
  per-command files listed in `design.md` and `tasks.md`.
- No dedicated test for an indexing failure that is not a worker error.

## Outside this change

- `graph impact ... | head` ends with an unhandled `write EPIPE`.
