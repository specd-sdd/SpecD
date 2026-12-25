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
