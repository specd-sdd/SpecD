# Partial compliance audit: CLI / SDK / config dependency specs

- Change: `graph-search-file-source-perf`
- Change state: `verifying`
- Scope of this partial: dependency contracts used by graph search (specs **not** in the change)
- Specs audited:
  - `cli:entrypoint`
  - `cli:graph-cli-context`
  - `sdk:host-context`
  - `sdk:with-open-graph-provider`
  - `core:config`
- Change specs loaded via `changes spec-preview`: `cli:graph-search`, `sdk:run-graph-search` (`no-op`), `code-graph:graph-store`
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T09:59:48.170Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js specs show …`, `changes spec-preview …`, `graph search` / `graph impact` / `graph stats`, targeted source/test reads, live CLI invocations
- Audit stance: neither spec nor code is assumed correct. Unrelated CLI/config surface is listed as out of scope.

## Execution path used for this audit

```
specd graph search
  -> resolveGraphCliContext
       configured: resolveConfigPath / resolveCliContext -> openSpecdHost
       bootstrap: createBootstrapGraphConfig (synthetic default workspace)
  -> withProvider({ kernel })
       -> createGraphHostContext (reuse kernel or createSdkContext)
       -> withOpenGraphProvider
  -> createGraphHostContext again for runGraphSearch
  -> runGraphSearch(hostContext, { …, provider })
       -> ctx.kernel.project.getConfig.execute()
       -> provider.search(...)
       -> toProjectRelativePath(config, canonicalPath)
```

`graph impact --file cli:src/commands/graph/search.ts --direction dependencies` is CRITICAL (12 direct deps), including `resolveGraphCliContext`, `withProvider`, `createGraphHostContext`, `runGraphSearch`, `withOpenGraphProvider`, `openSpecdHost`, `createSdkContext`, and `SpecdConfig`.

Known facts requested for verification:

| Fact                                                                                                 | Result                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Help schema header exactly `JSON/TOON output schema:` and one property per line (`cli:entrypoint`)   | **Verified.** Live `graph search --help` and `search.ts` `addHelpText('after', …)` use that header. Nested objects put one property per line. Tests reject the old parenthetical header. |
| `graph search` does not call `process.exit(0)`; provider close then return (`cli:graph-cli-context`) | **Verified in implementation and tests.** `search.ts` and `with-provider.ts` contain no `process.exit`. Success returns after SDK close. Live search exited 0.                           |
| `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3                                                  | **Verified in code and search tests.** `handleError` maps both codes to `cliError(..., 3)`. Search tests assert `process.exit(3)`.                                                       |

---

## Spec: cli:entrypoint

### Requirements Summary (relevant subset)

Global CLI contract that `graph search` actually exercises:

| Requirement                          | Search usage                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Configuration discovery              | No `--config` / `--path`: `resolveGraphCliContext` discovers via `resolveConfigPath()`             |
| Config flag override                 | Command `--config`; root `preAction` also lifts global `--config`                                  |
| Output conventions                   | Success via `output()` to stdout; errors/warnings to stderr                                        |
| Exit codes                           | 0 success; 1 validation/config; 3 provider/system, including `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` |
| Error message format                 | `error:` for exit 1; `fatal:` for exit 3                                                           |
| Output format flag                   | `--format text\|json\|toon`, default `text`, last option before `-h`                               |
| Structured error output              | json/toon validation errors also emit structured stdout                                            |
| JSON/TOON output schema in help      | `registerGraphSearch` help schema block                                                            |
| Host package SDK dependency boundary | `@specd/cli` depends on `@specd/sdk` only among platform packages                                  |
| Excess arguments rejected            | `search <query>` with `.allowExcessArguments(false)`                                               |
| Banner in help                       | Subcommand help must omit the root banner                                                          |

Out of scope for this search-focused pass: banner version labels on root help, auto-show dashboard, top-level `init`, terminal-aware tables, `createProgram()`, `guide-sdk`, hook exit code 2.

### Implementation Status

| Requirement                          | Status                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Satisfied for configured search; graph bootstrap is an authorized specialization | Live `graph search "withProvider" --symbols --limit 1` succeeded with no `--config`. Missing `--config /nonexistent/specd.yaml` exited 1 with `error: Config validation failed … config file not found`. `core:config` allows command families to define bootstrap without loading project config.                                       |
| Config flag override                 | Satisfied                                                                        | Live `specd --config specd.yaml graph search … --format json` and `graph search … --config specd.yaml --format json` both exited 0 with empty stderr. `search.ts` declares `--config <path>`. Root `preAction` copies `program.opts().config` onto the action command.                                                                   |
| Output conventions                   | Satisfied                                                                        | Live text/json/toon success wrote results to stdout and left stderr empty. Domain errors wrote `error:` to stderr. `warnGraphStale` writes `⚠ Graph health:` to stderr.                                                                                                                                                                  |
| Exit codes                           | Satisfied on the search path                                                     | Live success → 0. Live invalid format, invalid `--kind`, excess args, missing config, `--config`+`--path`, `--limit 0` → 1. Search tests assert exit 3 for provider open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE`. `handleError` maps those graph codes to 3.                                                                   |
| Error message format                 | Satisfied                                                                        | Live exit-1 failures used a single `error:` line. `cliError` uses `fatal:` when `exitCode === 3`. `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` go through `cliError(..., 3)`.                                                                                                                                                                   |
| Output format flag                   | Satisfied                                                                        | Help lists `--format <fmt>` default `"text"` last before `-h`. Live `--format json` produced parseable compact JSON (`query`, `exactSymbols`, `otherMatches`, `meta`, `omitted`). Live `--format toon` produced TOON of the same compact model. Default invocation produced human-readable text.                                         |
| Structured error output              | Partial                                                                          | Live `--kind unknownKind --format json`, `--config`+`--path --format json`, and missing `--config --format json` wrote `error:` on stderr **and** structured `{ result, code, message, exitCode }` on stdout. Invalid `--format invalid` exited 1 with stderr only (see Discrepancies). Search rewraps some typed errors as `CLI_ERROR`. |
| JSON/TOON output schema in help      | Satisfied                                                                        | Live help contains the exact header line `JSON/TOON output schema:`, one property per line, `?` on optional fields, and no parenthetical header. Compact live JSON keys match the documented compact shape. Help also notes `--docs` and `--detailed`.                                                                                   |
| Host package SDK dependency boundary | Satisfied                                                                        | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `search.ts` imports `runGraphSearch`, `SdkHostContext`, `FileCategory`, `SearchCategory` from `@specd/sdk`. CLI `src/` has no `from '@specd/core'` / `from '@specd/code-graph'`.                                                  |
| Excess arguments rejected            | Satisfied                                                                        | `registerGraphSearch` calls `.allowExcessArguments(false)`. Live `graph search kernel extra` exited 1 with `error: too many arguments for 'search'. Expected 1 argument but got 2.`                                                                                                                                                      |
| Banner in help                       | Satisfied                                                                        | Live `graph search --help` has no root banner / `cli  v` labels; exit 0.                                                                                                                                                                                                                                                                 |

Live help schema (excerpt):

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
    meta: {
      limit: number
      hasMore: boolean
    }
    omitted?: {
      tests?: number
      ignored?: number
      expandCommand?: string
    }
  }
```

### Discrepancies

Neither spec nor code is assumed correct.

#### D1. Invalid `--format` does not emit structured stdout

- **Spec (`cli:entrypoint`)**: when format is json/toon, errors go to stderr (plain) and stdout (structured). Verify scenario “CLI validation error produces structured output”: GIVEN `--format invalid`, WHEN executed with `--format json`, THEN stdout has structured error and code `INVALID_FORMAT`.
- **Live / code**: `graph search "kernel" --format invalid` → exit 1, stderr `error: invalid format 'invalid' — must be one of: text, json, toon`, **empty stdout**. `parseFormat` throws before a valid json/toon format exists; `packages/cli/src/index.ts` calls `handleError(err)` **without** the format string, so `cliError` skips structured stdout.
- **If the spec is right:** invalid format should still produce `INVALID_FORMAT` JSON when the user asked for structured output, or the verify scenario should be rewritten. Search should catch `parseFormat` and call `handleError(err, opts.format)`.
- **If the code is right:** `--format invalid` is not `json` or `toon`, so the constraint does not require structured stdout. The verify scenario wording is ambiguous. `handle-error.spec.ts` already covers `InvalidFormatError` when `handleError` is invoked with format `'json'`.

#### D2. Search rewraps typed errors as `CLI_ERROR`

- **Spec:** user-facing validation/format/configuration errors SHALL use typed error classes so `handleError` can emit structured output.
- **Code / live:** `parseGraphKinds` throws `CliValidationError`, but `search.ts` catches it and calls `cliError(message, format, 1)` with default code `CLI_ERROR`. Live json payload: `"code":"CLI_ERROR"`. `resolveGraphCliContext` failures are likewise rewrapped; live missing config `--format json` emitted `"code":"CLI_ERROR"`. Structured stdout **is** still emitted when format is json.
- **If the spec is right:** search should pass the original typed error to `handleError` so codes stay `CLI_VALIDATION_ERROR` / config codes.
- **If the code is right:** structured output is present; `CLI_ERROR` is an acceptable CLI umbrella code. The spec does not require preserving the original code except in the `INVALID_FORMAT` scenario.

#### D3. `--detailed` JSON shape is not typed in help (observation)

- **Spec (`cli:entrypoint`):** help MUST describe the command’s JSON output schema.
- **Related change spec (`cli:graph-search`):** help SHALL document the compact default schema, `otherMatches`, `--detailed`, `--docs`, and universal selectors.
- **Live help:** documents the compact default shape and says “Pass `--detailed` for the full SDK payload.” It does not type the `--detailed` object. Live `--detailed --format json` returned `symbols` / `files` / `specs` / `documents` / `omittedCounts` / `meta`.
- **If entrypoint is read strictly:** `--detailed` is a second JSON schema and should be typed.
- **If graph-search + current help notes are enough:** compact default is the default JSON contract; `--detailed` is disclosed in prose. Not scored as a hard entrypoint miss.

#### D4. Help nested objects vs spec example inline style (observation, not a miss)

The entrypoint example uses inline nested objects. Search help puts nested properties one per line. That still satisfies “TypeScript-style type annotation with one property per line.”

### Test Coverage

| Requirement                       | Coverage                                                                                                                  | Notes                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Configuration discovery           | Indirect in `graph-search.spec.ts` (mocks `resolveGraphCliContext`)                                                       | `graph-cli-context.spec.ts` covers discovery/bootstrap resolution                        |
| Config flag override              | Search spec asserts `--config` / `--path` forwarded                                                                       | Does not run the real Commander/`preAction` path                                         |
| Output conventions                | Success paths read stdout; error paths read stderr                                                                        | Does not assert stderr empty on success                                                  |
| Exit codes                        | Exit 3 for open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`; success does not `process.exit(0)`                         | `handle-error.spec.ts` maps domain vs system codes; does not name `GRAPH_BUSY`           |
| Error message format              | Stderr contains validation messages                                                                                       | Search tests do not assert the `error:` / `fatal:` prefix                                |
| Output format flag                | Compact `--format json` / toon; `--detailed --format json`                                                                | `formatter.spec.ts` covers serializer                                                    |
| Structured error output           | None in search spec for json/toon error payloads                                                                          | `handle-error.spec.ts` covers structured JSON and `INVALID_FORMAT` when format is passed |
| JSON/TOON help schema             | Asserts header `JSON/TOON output schema:`, rejects parenthetical header, checks `declarationText`, `--detailed`, `--docs` | Does not assert one-property-per-line or file `line`/`col`/`text` fields                 |
| SDK dependency boundary           | None                                                                                                                      | Package manifest not asserted in search tests                                            |
| Excess arguments                  | None in search spec                                                                                                       | `entrypoint.spec.ts` uses a probe command                                                |
| Banner omitted on subcommand help | None in search spec                                                                                                       | `entrypoint.spec.ts` covers banner rules generally                                       |

### Missing Tests

- Search-specific `--format json` / `--format toon` failure payloads (invalid kind, missing config, `--config`+`--path`).
- Search-specific invalid `--format` structured-output behaviour (whichever interpretation of D1 is accepted).
- Search `--help` one-property-per-line schema fields (`line`, `col`, `text`, `meta.limit`).
- Search excess-argument rejection.
- `handleError` unit test that `GRAPH_BUSY` and `GRAPH_PROVIDER_STALE` exit 3 with `fatal:`.
- Assertion that `@specd/cli` does not depend on `@specd/core` / `@specd/code-graph`.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` depends on `cli:entrypoint` for CLI conventions.
- Merged `cli:graph-search` requires help to document the compact default schema; live help does that and uses the entrypoint header.
- Merged `cli:graph-search` error cases require exit 3 for open failure, `GRAPH_BUSY`, and `GRAPH_PROVIDER_STALE`. That is compatible with entrypoint’s “no other exit codes” rule by placing those failures in the system/infrastructure bucket (exit 3).
- Compact default json/toon (`omitted` rather than `omittedCounts`) is defined by the change spec’s compact requirement. The older “Output format” requirement still says json/toon SHALL include `omittedCounts`. That is an internal change-spec tension; default live JSON matches compact help and compact requirement, while `--detailed` still emits `omittedCounts`. Entrypoint only requires that whatever JSON shape is produced be documented in help.
- Merged `cli:graph-search` constraint “The `process.exit(0)` pattern remains required after closing the provider” does **not** come from `cli:entrypoint`. Entrypoint success is exit 0, which Node provides by returning. See `cli:graph-cli-context` for the direct contradiction.

### Summary counts

| Metric                        | Count                       |
| ----------------------------- | --------------------------- |
| Relevant requirements audited | 11                          |
| Satisfied                     | 10                          |
| Partial                       | 1 (structured error output) |
| Hard discrepancies            | 2 (D1, D2)                  |
| Observations                  | 2 (D3, D4)                  |
| Missing-test items            | 6                           |

---

## Spec: cli:graph-cli-context

### Requirements Summary (relevant subset)

All four requirements are relevant to `graph search`:

1. `resolveGraphCliContext` uses SDK imports; configured mode uses resolved project root without requiring VCS; bootstrap requires a VCS root and a synthetic single-workspace project.
2. `withProvider` delegates open/close to `withOpenGraphProvider`; retains format-aware fatal error reporting; MUST NOT install graph-store signal handlers or force `process.exit(0)`.
3. Graph command handlers (`search`, `hotspots`, `impact`, `stats`) obtain lifecycle through `withProvider` and shared context; platform symbols from `@specd/sdk`. (`graph index` is out of this search path except as a contrast.)
4. Graph commands MUST NOT perform host-managed pre-open lock probes; busy/stale errors come from the opened provider.

### Implementation Status

| Requirement                                     | Status                                                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveGraphCliContext uses SDK imports         | Satisfied                                                                                     | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` / discovery calls `resolveCliContext` → `openSpecdHost`. Configured mode sets `vcsRoot: null` and does not call VCS. Bootstrap uses `createBootstrapGraphConfig({ projectRoot: vcsRoot, vcsRoot })` with synthetic `default` workspace. Outside VCS, bootstrap throws `CliValidationError`. Tests cover bootstrap, no-config outside VCS, and configured mode outside VCS. |
| withProvider delegates to withOpenGraphProvider | Satisfied for lifecycle and `process.exit(0)`; partial for format-aware reporting before open | `with-provider.ts` builds `SdkHostContext` via `createGraphHostContext` and calls `withOpenGraphProvider`. No SIGINT/SIGTERM handlers, no `process.exit`. Search passes `{ kernel }`. Search test: successful search does not `process.exit(0)`. Live search returned exit 0. Format-aware catch exists around `withOpenGraphProvider`, but `createGraphHostContext` runs **outside** that `try` (see D5).                                                                                                                           |
| Graph command platform imports                  | Satisfied                                                                                     | `search.ts` calls `resolveGraphCliContext` then `withProvider`, imports platform types from `@specd/sdk`, and passes the already-open provider into `runGraphSearch`.                                                                                                                                                                                                                                                                                                                                                                |
| Lock helpers via SDK barrel                     | Satisfied                                                                                     | `search.ts` has no lock probe. Busy/stale tests mock provider `search` rejection after open.                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`createGraphHostContext`: with a resolved kernel it returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }`; without a kernel it calls `createSdkContext(config, { kernel: buildCliKernelOptions() })`.

### Discrepancies

#### D5. Host-context construction failures before open are not format-aware inside `withProvider`

- **Spec:** `withProvider` MUST retain format-aware fatal error reporting before provider open.
- **Code:** `createGraphHostContext(...)` runs before the `try`. If it throws, the error bypasses `handleError(err, format)` and reaches `index.ts` `handleError(err)` with format undefined. Provider open failures inside `withOpenGraphProvider` are format-aware.
- **If the spec is right:** wrap host-context construction in the same `try` / `handleError(err, format)`.
- **If the code is right:** “before provider open” may have been intended to cover open failures, not kernel construction. Kernel construction failures are rare after a successful `resolveGraphCliContext`.

#### D6. Change spec `cli:graph-search` still requires `process.exit(0)` (consistency finding)

- **Dependency spec (`cli:graph-cli-context`):** `withProvider` MUST NOT force a successful `process.exit(0)`; normal completion returns to the CLI runtime.
- **Change spec (`cli:graph-search` Constraints):** “The `process.exit(0)` pattern remains required after closing the provider.”
- **Implementation:** follows `cli:graph-cli-context`. `search.ts` / `with-provider.ts` do not call `process.exit(0)`. Search test asserts success does not `process.exit(0)`.
- **If graph-cli-context is right:** the change-spec constraint is stale and should be removed.
- **If graph-search constraint is right:** search would need to restore forced exit, which would violate graph-cli-context and current tests.

#### D7. Search builds a second host context after `withProvider` already built one (observation)

- Search calls `withProvider(config, format, fn, { kernel })`, which builds a host context to open the provider. Inside the callback, search calls `createGraphHostContext(config, kernel)` again for `runGraphSearch`.
- Configured mode reuses the same kernel both times. Bootstrap (`kernel: null`) constructs two SDK contexts / kernels.
- Spec requires configured kernel reuse for the provider lifecycle; it does not forbid a second host object for SDK orchestration. Not scored as a hard miss.

### Test Coverage

| Scenario                                        | Coverage                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Configured mode uses `resolveCliContext`        | `graph-cli-context.spec.ts` explicit and discovered config                                        |
| Configured mode outside a repository            | Same file, explicit and discovered                                                                |
| Bootstrap synthetic default workspace           | `--path` bootstrap test                                                                           |
| Bootstrap outside repository fails              | no-config bootstrap outside VCS                                                                   |
| Provider lifecycle via SDK                      | `withProvider delegates to withOpenGraphProvider`                                                 |
| Successful command returns after cleanup        | Search spec: no `process.exit(0)`; withProvider test checks no SIGINT/SIGTERM listeners           |
| Configured provider reuses resolved kernel      | **No dedicated test**                                                                             |
| Read-only graph commands use shared context     | Search spec mocks context/`withProvider`; does not assert the real wiring in one integration test |
| Provider availability replaces host lock probes | Search busy/stale tests assert search was called (no pre-open skip)                               |

### Missing Tests

- `withProvider` / search configured path asserts the same kernel instance is passed through and reused.
- `withProvider` success path asserts `process.exit` is not called (search spec covers the command; context spec only checks signal listeners).
- Format-aware structured output when host-context construction fails before open.
- Integration test that `graph search` uses real `resolveGraphCliContext` + `withProvider` rather than mocks.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` depends on `cli:graph-cli-context` and states the command uses shared graph CLI context, SDK types, and no host-managed pre-open lock probe. Implementation matches those statements.
- Direct contradiction: change-spec constraint still requires `process.exit(0)` (D6). Implementation and tests follow this dependency spec.
- `sdk:run-graph-search` (`no-op` in this change) opens a transient provider only when `input.provider` is omitted. CLI search always passes the `withProvider` instance, so the CLI owns lifecycle. That matches this spec.
- `sdk:with-open-graph-provider` is the helper `withProvider` delegates to. Search does not pass `recoverOpenFailure`.

### Summary counts

| Metric                        | Count                                                    |
| ----------------------------- | -------------------------------------------------------- |
| Relevant requirements audited | 4                                                        |
| Satisfied                     | 3                                                        |
| Partial                       | 1 (`withProvider` format-aware reporting before open)    |
| Hard discrepancies            | 1 implementation (D5) + 1 change-spec contradiction (D6) |
| Observations                  | 1 (D7)                                                   |
| Missing-test items            | 4                                                        |

---

## Spec: sdk:host-context

### Requirements Summary (relevant subset)

All four requirements are on the search bootstrap path:

1. `SdkHostContext` shape: `kernel` + `createGraphProvider`; no duplicate `config`; factory is synchronous and returns a fresh provider.
2. `createSdkContext` awaits `createKernel`, closes over the same `config`, preserves default code-graph composition when `options.graph` is omitted.
3. `openSpecdHost` discovery / forced path / mixed-input rejection / options forwarding / warnings on `config` / opt-in bootstrap fallback.
4. Config mutation boundary: host context has no write methods.

Search configured mode uses `openSpecdHost` through `resolveCliContext` **without** `allowBootstrapFallback`. CLI bootstrap is owned by `resolveGraphCliContext`, not by SDK fallback. `runGraphSearch` reads config only through `ctx.kernel.project.getConfig.execute()`.

### Implementation Status

| Requirement              | Status                                                                             | Evidence                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied                                                                          | `host-context.ts` exposes `kernel` and `createGraphProvider` only. `createGraphHostContext` with a kernel builds the same shape. `runGraphSearch` reads config via `kernel.project.getConfig.execute()`.                                                                                                                                                               |
| createSdkContext         | Satisfied                                                                          | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Tests assert same config reference, graph option forwarding, and distinct providers per call.                                                                                                                                 |
| openSpecdHost            | Satisfied for implemented scenarios that tests cover; one verify scenario untested | Rejects mixed `configPath`+`startDir`. Discovery uses `createDefaultConfigLoader`. Forced path uses `{ configPath }`. `startDir` discovery supported. Warnings stay on `config`. Fallback only when `allowBootstrapFallback === true`, discovery fails with `ConfigNotFoundError`, and `configPath` is absent. CLI `resolveCliContext` does not set the fallback flag. |
| Config mutation boundary | Satisfied                                                                          | `SdkHostContext` has no `initProject` / `addPlugin` / `removePlugin`.                                                                                                                                                                                                                                                                                                  |

CLI `createGraphHostContext` with an existing kernel does **not** call `createSdkContext`; it still closes `createGraphProvider` over the same `config` used for that kernel. That matches the “same config” intent.

### Discrepancies

No hard implementation discrepancy found on the search path.

#### D8. `openSpecdHost` mixed-input rejection throws a generic `Error` (observation)

- Spec requires the call to fail before loader bootstrap and tell the caller to choose either `configPath` or `startDir`. Implementation throws `new Error('openSpecdHost accepts either configPath or startDir, but never both')`. Behaviour matches; the error is not a `SpecdError`. CLI search never calls `openSpecdHost` with both inputs.

#### D9. Bootstrap config omits optional `specdPath` (observation, shared with `core:config`)

- `createBootstrapGraphConfig` sets `configPath` to `<projectRoot>/.specd/config` and does not set `specdPath`. Provider composition uses `config.configPath`. Search in this configured repo does not use bootstrap config.

### Test Coverage

| Scenario                                          | Coverage in `host-context.spec.ts`                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Context exposes kernel and provider factory only  | Partial: asserts kernel identity; does not assert absence of top-level `config` |
| Provider factory uses same config as kernel       | Yes                                                                             |
| createSdkContext awaits kernel construction       | Implicit (async tests)                                                          |
| Each provider call returns new instance           | Yes                                                                             |
| Discovery from cwd                                | Yes                                                                             |
| Discovery from startDir                           | Yes                                                                             |
| Forced config path                                | Yes                                                                             |
| Mixed bootstrap inputs rejected                   | Yes                                                                             |
| SDK composition options forwarded                 | Yes                                                                             |
| Config warnings remain on returned config         | Yes                                                                             |
| Host result does not duplicate warnings           | Yes                                                                             |
| Opt-in bootstrap fallback constructs a graph host | Yes                                                                             |
| Explicit configuration never falls back           | **Missing**                                                                     |
| Host context has no write methods                 | **Missing** as a type/export assertion                                          |

### Missing Tests

- `openSpecdHost({ configPath, allowBootstrapFallback: true })` propagates the explicit load error and does not synthesize a host.
- Bootstrap fallback when no VCS root can be resolved preserves the normal error.
- `SdkHostContext` / `createSdkContext` result has no top-level `config`.
- Type/export assertion that host context has no mutation methods.
- CLI test that configured `graph search` does not enable `allowBootstrapFallback`.

### Spec Dependency Chain / consistency with change specs

- `sdk:run-graph-search` depends on `sdk:host-context` and reads config through `ctx.kernel.project.getConfig.execute()`, matching “MUST NOT store a duplicate copy of SpecdConfig”.
- Path projection uses `projectRoot` and workspace `codeRoot` from that config, matching `core:config` workspaces.
- `cli:graph-search` configured mode goes through CLI context → `openSpecdHost`; bootstrap stays in CLI/`createBootstrapGraphConfig`. No contradiction with host-context fallback rules because CLI does not enable SDK fallback.
- `code-graph:graph-store` does not redefine host-context shape.

### Summary counts

| Metric                        | Count      |
| ----------------------------- | ---------- |
| Relevant requirements audited | 4          |
| Satisfied                     | 4          |
| Partial                       | 0          |
| Hard discrepancies            | 0          |
| Observations                  | 2 (D8, D9) |
| Missing-test items            | 5          |

---

## Spec: sdk:with-open-graph-provider

### Requirements Summary (relevant subset)

All four requirements apply to search, because CLI `withProvider` and SDK `runGraphSearch` (when no caller provider is passed) both use this helper:

1. Signature: create provider, optional `beforeOpen`, parameterless `open()`, callback, close, optional `afterClose`; optional `recoverOpenFailure` closes first, retries open at most once.
2. Error propagation: close without masking the original error; no implicit retry; never `process.exit()`.
3. No process exit side effects.
4. Optional `beforeOpen` / `afterClose` hooks.

CLI search does not pass recovery or lifecycle hooks. SDK search uses the helper only when `input.provider` is omitted; CLI always supplies a provider, so the CLI helper owns open/close for the command.

### Implementation Status

| Requirement                     | Status    | Evidence                                                                                                                                                                                                                                          |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| withOpenGraphProvider signature | Satisfied | `with-open-graph-provider.ts`: `createGraphProvider()`, `beforeOpen`, `provider.open()`, `fn`, close. Recovery path: `closeBeforeRecovery()`, callback, single retry `open()`. Tests cover success order, recovery retry once, declined recovery. |
| Error propagation               | Satisfied | Callback throw: close with suppressed close errors, original error rethrown. Open failure without recovery: close then throw. Failed recovery / retry: no further retry; `afterClose` still runs. Tests cover these cases.                        |
| No process exit side effects    | Satisfied | Implementation never calls `process.exit`. Test `does not call process.exit`.                                                                                                                                                                     |
| Optional beforeOpen hook        | Satisfied | `beforeOpen` runs after creation and before `open()`. `afterClose` runs after close attempts, including open failure. Tests cover order.                                                                                                          |

CLI `withProvider` does not install signal handlers and does not call `process.exit(0)`, matching both this spec and `cli:graph-cli-context`.

### Discrepancies

No hard implementation discrepancy found.

#### D10. Declined recovery does not close again (observation)

- After initial open failure, implementation closes, then invokes recovery. If recovery returns `false`, it runs `afterClose` and throws the original error without a second close. Spec says close before recovery; the provider is already closed. Tests assert `close` once on declined recovery.

#### D11. Recovery is unused on the CLI search path (observation)

- Spec allows optional recovery. Search/`withProvider` do not pass `recoverOpenFailure`. Stale/busy failures surface as thrown provider errors. Compatible with graph-search “busy and stale availability semantics remain provider-owned.”

### Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers:

- open before fn, close after success
- afterClose after success, afterClose failure, close failure
- original error preserved when close fails
- beforeOpen before open
- close and afterClose when open fails with/without beforeOpen
- recover, retry once
- declined recovery preserves original failure
- recovery throw and retry-open failure remain terminal
- no `process.exit`

`run-graph-search.spec.ts` covers transient open/close when provider is omitted, and no close of a caller-owned provider.

`graph-cli-context.spec.ts` covers `withProvider` delegation.

### Missing Tests

- Declined recovery asserts `afterClose` runs.
- CLI search integration that the provider `close` ran after a successful command (current search tests mock `withProvider`).
- Search path with json format when `withOpenGraphProvider` throws `GRAPH_BUSY` through the real `withProvider` (current tests mock `withProvider` and call `handleError` themselves).

### Spec Dependency Chain / consistency with change specs

- `sdk:run-graph-search` requires `withOpenGraphProvider` when `input.provider` is omitted, and caller-owned lifecycle when provided. Implementation matches.
- `cli:graph-cli-context` requires `withProvider` to delegate to this helper and not `process.exit(0)`. Implementation matches this SDK spec.
- Merged `cli:graph-search` constraint requiring `process.exit(0)` contradicts this spec’s “MUST NOT call `process.exit()`” only at the CLI adapter; the SDK helper itself complies.
- `code-graph:graph-store` busy/stale errors propagate through this helper unchanged; CLI maps them to exit 3.

### Summary counts

| Metric                        | Count        |
| ----------------------------- | ------------ |
| Relevant requirements audited | 4            |
| Satisfied                     | 4            |
| Partial                       | 0            |
| Hard discrepancies            | 0            |
| Observations                  | 2 (D10, D11) |
| Missing-test items            | 3            |

---

## Spec: core:config

### Requirements Summary (relevant subset)

`core:config` is large. Requirements that graph search actually consumes:

| Requirement                           | Why it is in scope                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Config file location and format       | `--config` forced load; discovery walk; bootstrap exception for graph commands                       |
| Workspaces                            | Path projection uses `projectRoot` and workspace `codeRoot`; bootstrap synthetic `default` workspace |
| Workspace-level graph configuration   | Indexed categories / include-tests / include-ignored / exclude paths originate here                  |
| Project-relative graph path semantics | Search results expose `projectRelativePath`; graph filters are project-root-relative                 |
| Config path and derived directories   | Provider storage root for the graph database searched at query time                                  |
| Startup validation                    | Invalid config must fail before search proceeds                                                      |
| Project-level graph configuration     | `testPaths` / `ignorePaths` / `includePaths` / `excludePaths` affect what search can see             |
| Graph file size limit                 | Files omitted at index time cannot appear in source-content search                                   |
| Legacy configuration warnings         | Loaded config warnings are emitted at CLI bootstrap                                                  |

Out of scope: privacy, actor provider, schema reference/plugins/overrides, storage adapters for changes, template variables, context spec selection, context mode, approvals, logging, LLM optimization, plugin declarations, config writer port.

### Implementation Status

| Requirement                           | Status                                                                 | Evidence                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Satisfied for configured search; bootstrap is the documented exception | `--config` loads that file only. Discovery uses `createDefaultConfigLoader`. Live missing forced path exits 1. Graph `--path` / no-config inside a repo uses bootstrap, which this requirement explicitly allows.                                                                                        |
| Workspaces                            | Satisfied on the search projection path                                | `toProjectRelativePath` looks up `config.workspaces` `codeRoot` and `relative(projectRoot, join(codeRoot, path))`. Bootstrap config declares one `default` workspace with `codeRoot` at the VCS root.                                                                                                    |
| Workspace-level graph configuration   | Satisfied as consumed input, not re-validated here                     | Search forwards `includeTests` / `includeIgnored` / `fileCategories` / `excludePaths` to the provider. Category membership is an index-time product of this config.                                                                                                                                      |
| Project-relative graph path semantics | Satisfied on SDK projection                                            | `runGraphSearch` projects to `projectRelativePath`. Live compact selectors use project-relative paths (`packages/cli/src/commands/graph/with-provider.ts:function:withProvider`).                                                                                                                        |
| Config path and derived directories   | Partial / discrepant on graph persistence root                         | Spec: `{specdPath}/graph` is the graph persistence root. Implementation: `createCodeGraphProvider(SpecdConfig)` uses `config.configPath` as store `storagePath`; SQLite then opens `join(storagePath, 'graph')`, i.e. `{configPath}/graph`. This repo’s live DB is under `.specd/config/graph`. See D12. |
| Startup validation                    | Satisfied on the search path                                           | Invalid/missing `--config` fails before provider open (live missing config exit 1).                                                                                                                                                                                                                      |
| Project-level graph configuration     | Satisfied as consumed input                                            | Search `--include-tests` / `--include-ignored` / `--all` / `--category` map onto indexed categories defined by project+workspace graph config.                                                                                                                                                           |
| Graph file size limit                 | Not re-audited as indexer behaviour                                    | Search reads persisted `FileNode.content`. Files skipped by the size limit are absent from search. No search-path contradiction found.                                                                                                                                                                   |
| Legacy configuration warnings         | Satisfied at CLI bootstrap                                             | `resolveCliContext` emits `config.warnings` as `warning:` lines. `openSpecdHost` leaves warnings on `config`.                                                                                                                                                                                            |

### Discrepancies

#### D12. Graph persistence root: `{specdPath}/graph` vs `{configPath}/graph`

- **Spec (`core:config`)**: derived directory `{specdPath}/graph` is “graph persistence root used by code-graph backends”; `{specdPath}/tmp` is temporary scratch for graph/indexing artifacts. In memory, `specdPath` defaults to `<projectRoot>/.specd` and `configPath` defaults to `<specdPath>/config`.
- **Code:** `createCodeGraphProvider` comment and implementation: “When given `SpecdConfig`, derives the storage path from `config.configPath`.” SQLite store treats that path as the root owning `graph/` and `tmp/`, so files land in `<configPath>/graph` and `<configPath>/tmp`. Live tree: `.specd/config/graph/` exists and holds the searched database. Bootstrap config likewise sets `configPath` to `<projectRoot>/.specd/config`.
- **If the spec is right:** provider composition should open `{specdPath}/graph` (and tmp under `{specdPath}/tmp`). Search currently queries a different directory than the spec names.
- **If the code is right:** `core:config` derived-directory text is stale; `{configPath}/graph` is the actual persistence root. `code-graph:composition` / store comments already describe `storagePath` as the root owning `graph/` and `tmp/`.
- Search still works against the implemented location. This is a config/composition contract mismatch that search inherits.

#### D13. Merged `code-graph:graph-store` still mentions “config-relative file paths” (consistency observation)

- Store spec: file nodes carry “canonical workspace-prefixed paths and config-relative file paths”.
- `sdk:run-graph-search` and `cli:graph-search` require public search output to use `projectRelativePath` and omit `configRelativePath`.
- Store persistence of an alternate path identity is not by itself a public-output contradiction. Public search projection follows the SDK/CLI specs and `core:config` project-relative semantics.

#### D14. Change-spec file-search performance vs config (no contradiction found)

- This change’s store/search work (persisted content, source-content candidates, LF/CRLF line resolution) consumes already-indexed files. It does not redefine discovery, workspace layout, or `--config` meaning.
- `sdk:run-graph-search` remains `no-op` and still projects paths from kernel config.

### Test Coverage

This batch did not re-run the full config-loader suite. Search-relevant coverage:

| Area                                      | Coverage                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| Forced `--config` on search               | Live CLI; search unit test forwards `configPath`                          |
| Discovery                                 | Live search without `--config`; context unit tests                        |
| Bootstrap synthetic workspace             | `graph-cli-context.spec.ts`; `createBootstrapGraphConfig`                 |
| Path projection from workspace `codeRoot` | `run-graph-search.spec.ts` projectRelativePath assertions                 |
| Graph DB location                         | No search/config test asserts `{specdPath}/graph` vs `{configPath}/graph` |
| include-tests / category filters          | Search and SDK option-forwarding tests                                    |

### Missing Tests

- Assert the opened graph store path against the `core:config` derived directory (`{specdPath}/graph` or the intended `{configPath}/graph` after the discrepancy is resolved).
- Search against a non-default `specdPath` to prove the provider follows the resolved config.
- Configured search with workspace `codeRoot` outside project root still emits the specified project-relative / fallback path.
- Bootstrap search uses the synthetic `default` workspace `codeRoot` for `projectRelativePath`.

### Spec Dependency Chain / consistency with change specs

- `cli:graph-search` and `sdk:run-graph-search` both depend on `core:config`.
- SDK path projection “using project and workspace configuration alone” matches Workspaces + project-relative path semantics.
- Change spec `--config` / `--path` mutual exclusion matches config’s rule that `--config` is a file entrypoint, never a repository-root selector (`--path` is the bootstrap selector).
- Store spec `storagePath` is backend-neutral; the `{specdPath}/graph` vs `{configPath}/graph` mismatch is between `core:config` and provider composition, not a new contradiction introduced by the file-source performance deltas.
- Graph file size / testPaths / ignorePaths remain index-time config; search only filters the indexed categories.

### Summary counts

| Metric                        | Count                                          |
| ----------------------------- | ---------------------------------------------- |
| Relevant requirements audited | 9                                              |
| Satisfied                     | 7                                              |
| Partial                       | 1 (config path / graph persistence root)       |
| Not re-audited in depth       | 1 (graph file size limit as indexer behaviour) |
| Hard discrepancies            | 1 (D12)                                        |
| Observations                  | 2 (D13, D14)                                   |
| Missing-test items            | 4                                              |

---

## Batch summary

| Spec                           | Relevant reqs | Satisfied | Partial | Hard discrepancies | Change-spec contradictions                                                                                                     |
| ------------------------------ | ------------- | --------- | ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `cli:entrypoint`               | 11            | 10        | 1       | 2 (D1, D2)         | Compact vs older `omittedCounts` wording is internal to `cli:graph-search`; help matches compact default                       |
| `cli:graph-cli-context`        | 4             | 3         | 1       | 1 (D5)             | **Yes:** `cli:graph-search` still requires `process.exit(0)` (D6)                                                              |
| `sdk:host-context`             | 4             | 4         | 0       | 0                  | None                                                                                                                           |
| `sdk:with-open-graph-provider` | 4             | 4         | 0       | 0                  | Change-spec `process.exit(0)` would contradict SDK “MUST NOT call process.exit” at the host; SDK helper complies               |
| `core:config`                  | 9             | 7         | 1       | 1 (D12)            | Store “config-relative file paths” vs public `projectRelativePath` is persistence vs output, not a search-output contradiction |

**Known facts**

- Help header is exactly `JSON/TOON output schema:` with one property per line: **pass**.
- `graph search` does not call `process.exit(0)`; provider close then return: **pass** (implementation + tests + live exit 0).
- `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` map to exit 3: **pass** (`handleError` + search tests).

**Highest-priority findings**

1. **D6** — merged `cli:graph-search` constraint still requires `process.exit(0)` after provider close, contradicting `cli:graph-cli-context` and `sdk:with-open-graph-provider`. Code and tests follow the dependency specs.
2. **D12** — `core:config` names `{specdPath}/graph` as the graph persistence root; search’s provider opens `{configPath}/graph`.
3. **D1 / D2** — entrypoint structured-error / typed-error gaps on the search command (`--format invalid` empty stdout; validation rewrapped as `CLI_ERROR`).
4. **D5** — `withProvider` host-context construction sits outside format-aware error handling.

**Batch totals**

- Specs audited: 5
- Relevant requirements: 32
- Satisfied: 28
- Partial: 3
- Hard implementation discrepancies: 4 (D1, D2, D5, D12)
- Change-spec contradictions with this batch: 1 (D6)
- Observations: 9

This change did not modify the five dependency specs. File-source performance work lives mainly in code-graph search/store; CLI/SDK search still consume these host, lifecycle, and config contracts as described above.
