# Partial compliance audit: CLI / SDK dependency specs

- Change: `graph-search-file-source-perf`
- Change state: `verifying`
- Scope of this partial:
  - Change-owned (loaded via `changes spec-preview`): `cli:entrypoint` (no-op delta; existing structured-error contract still audited), `cli:graph-cli-context`
  - Dependencies (loaded via `specs show`): `sdk:host-context`, `sdk:with-open-graph-provider`, `cli:host-context`, `sdk:composition`
  - Skipped by instruction: `sdk:run-graph-search`
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T10:54:51.744Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js` for `changes spec-preview`, `specs show`, `graph search`, `graph impact`, `graph stats`; targeted source/test reads after graph lookup; live CLI invocations against `packages/cli/dist/index.js`
- Audit stance: neither spec nor code is assumed correct. Both sides of each discrepancy are recorded.

## Requested verification facts

| Fact                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Process-level `handleError` receives format from argv                          | **Satisfied.** `packages/cli/src/index.ts` `formatFromArgv` prefers the last `json` or `toon` value, then last `--format`. `parseAsync(...).catch` calls `handleError(err, formatFromArgv(process.argv))`. Dist build contains the same helper.                                                                                                                               |
| `--format json` plus `--format invalid` emits structured `INVALID_FORMAT` JSON | **Satisfied.** Live `graph search kernel --format json --format invalid` → exit 1, stdout `{"result":"error","code":"INVALID_FORMAT",...}`, stderr `error: invalid format 'invalid'...`, no stack. Same for `--format toon --format invalid` (TOON structured stdout). `--format invalid` alone → exit 1, empty stdout. Covered by `handle-error.spec.ts` process-level test. |
| `withProvider` host-context construction failures are format-aware             | **Satisfied in implementation and unit test.** `withProvider` builds `SdkHostContext` inside `try` and routes every catch through `handleError(err, format)`. `graph-cli-context.spec.ts` asserts JSON stdout and that `withOpenGraphProvider` is not called. TOON path is untested. Structured stdout still requires a `SpecdError`-like throw.                              |
| Graph search preserves typed `SpecdError` codes                                | **Satisfied for `--kind` and configured-context failures.** Live `--kind unknownKind --format json` → `CLI_VALIDATION_ERROR`. Live missing `--config` → `CONFIG_VALIDATION_ERROR`. Remaining search validations still emit `CLI_ERROR` (`--limit`, `--category`, `--config`+`--path`, `--spec-content` with text).                                                            |
| No `process.exit(0)` in graph search                                           | **Satisfied.** `search.ts` and `with-provider.ts` contain no `process.exit`. Success returns after SDK close. Search test asserts `process.exit` is not called with `0`. Live search exited 0. `graph index` still calls `process.exit(0)` after success; that command is outside the search path and outside `withProvider`.                                                 |
| Help schema header exactly `JSON/TOON output schema:`                          | **Satisfied for `graph search`.** Live help and `search.ts` use that exact header; search tests reject the old parenthetical header. **Not satisfied globally:** live `graph impact --help` and `graph hotspots --help` still start with `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):`.                                                  |

---

## Spec: cli:entrypoint

Change delta: `op: no-op`. Original spec and verify scenarios remain the contract.

### Requirements Summary

Global CLI contract:

| Requirement                          | Intent                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Walk up from CWD to git/fs root for `specd.yaml`; missing config → exit 1 + stderr `error:`                             |
| Config flag override                 | Root `--config`, local subcommand `--config`, `preAction` propagation, last-value-wins                                  |
| Output conventions                   | Success on stdout; errors/warnings/diagnostics on stderr                                                                |
| Exit codes                           | 0 success, 1 user/domain, 2 hook, 3 system; no other codes                                                              |
| Error message format                 | Exit 1: `error:`; exit 3: `fatal:`; stack only when logger debug is enabled                                             |
| Output format flag                   | Every command `--format text\|json\|toon`, default `text`; errors always plain on stderr                                |
| Structured error output              | Typed `SpecdError` / `SpecdCliError`; json/toon also emit structured stdout; generic `Error` eliminated from validation |
| JSON/TOON output schema in help      | Header exactly `\nJSON/TOON output schema:`; TypeScript-style shape, one property per line                              |
| Host package SDK dependency boundary | `@specd/cli` and `@specd/mcp` depend on `@specd/sdk` only among platform packages                                       |
| Banner version labels                | Root banner shows cli / sdk / core / graph versions via SDK re-exports                                                  |
| Excess arguments rejected            | Leaf commands reject extra positionals with exit 1                                                                      |
| Banner in help                       | Root `--help` only                                                                                                      |
| Auto-show dashboard                  | Bare `specd` / `specd --config` runs dashboard when config exists                                                       |
| Top-level init alias                 | `specd init` delegates to `project init`                                                                                |
| Terminal-aware table rendering       | `renderTable` / `fitColumnsToTerminal` adapt to terminal width                                                          |
| Decoupled program instantiation      | `createProgram()` without process execution                                                                             |
| Guide SDK command registration       | Top-level `guide-sdk`, sibling of `guide`                                                                               |

Constraints that interact with this change: `--format` never affects stderr; json/toon errors go to both stderr (plain) and stdout (structured).

### Implementation Status

| Requirement                          | Status                                                          | Evidence                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration discovery              | Satisfied                                                       | Live `graph search kernel --symbols --limit 1` succeeded from project CWD. Live `changes list` from `/tmp` exited 1 with `error: Config validation failed in '/private/tmp': no specd.yaml found (searched up to VCS root)`. Graph bootstrap is a command-family specialization owned by `cli:graph-cli-context` / `core:config`. |
| Config flag override                 | Satisfied                                                       | `program.ts` root `--config` + `preAction` copies `program.opts().config`. Live `--config /nonexistent/specd.yaml graph search ... --format json` exited 1 with `CONFIG_VALIDATION_ERROR`. `entrypoint.spec.ts` covers global/local/last-wins propagation.                                                                        |
| Output conventions                   | Satisfied with json/toon exception required by later constraint | Live search success wrote stdout and left stderr empty. Domain errors wrote `error:` to stderr. Json/toon failures also wrote structured stdout, matching the structured-error constraint.                                                                                                                                        |
| Exit codes                           | Satisfied on audited paths                                      | Live success → 0. Live validation/config/excess-args → 1. Search tests assert exit 3 for provider open failure, `GRAPH_BUSY`, `GRAPH_PROVIDER_STALE`. `handleError` maps those codes to 3. Hook failures map to 2.                                                                                                                |
| Error message format                 | Partial                                                         | Exit-1 failures used a single `error:` line. `cliError` uses `fatal:` when `exitCode === 3`. Generic `Error` prints a stack only when `Logger.isLevelEnabled('debug')`. Typed `SpecdError` reporting never prints a stack (see D4).                                                                                               |
| Output format flag                   | Satisfied                                                       | Search help lists `--format <fmt>` default `"text"` last before `-h`. Live `--format json` produced parseable JSON. Live default text produced human-readable output.                                                                                                                                                             |
| Structured error output              | Partial                                                         | Process-level format recovery works. Search preserves `INVALID_FORMAT`, `CLI_VALIDATION_ERROR`, `CONFIG_VALIDATION_ERROR`. Several remaining validation paths still call `cliError` with default `CLI_ERROR`. Commander excess-argument failures emit stderr only even with `--format json`.                                      |
| JSON/TOON output schema in help      | Partial                                                         | `graph search --help` uses the exact header and one property per line. `graph stats`, `graph why`, `changes list` also use the exact header. `graph impact` and `graph hotspots` still use a parenthetical header. Impact compact schema is inline rather than one property per line.                                             |
| Host package SDK dependency boundary | Satisfied                                                       | `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. `packages/mcp/package.json` lists only `@specd/sdk`. CLI `src/` has no `from '@specd/core'` / `from '@specd/code-graph'`.                                                                                                  |
| Banner version labels                | Satisfied                                                       | Live `specd --help` showed `cli  v0.2.0`, `sdk   v0.1.0`, `core  v0.2.0`, `graph v0.3.0`. `program.ts` passes SDK-reexported versions into `renderBanner`.                                                                                                                                                                        |
| Excess arguments rejected            | Satisfied for exit/stderr; structured stdout missing            | Search uses `.allowExcessArguments(false)`. Live `graph search kernel extra --format json` exited 1 with `error: too many arguments for 'search'...` and empty stdout.                                                                                                                                                            |
| Banner in help                       | Satisfied                                                       | Live root help contains the ASCII banner. Live `graph search --help` does not.                                                                                                                                                                                                                                                    |
| Auto-show dashboard                  | Satisfied                                                       | `program.action` dispatches `project dashboard` when config exists. Live `project dashboard --format json` exited 0 with project JSON.                                                                                                                                                                                            |
| Top-level init alias                 | Satisfied                                                       | `program.ts` registers `registerProjectInit(program)`. `entrypoint.spec.ts` asserts `init` appears in root help.                                                                                                                                                                                                                  |
| Terminal-aware table rendering       | Satisfied                                                       | `packages/cli/src/helpers/table.ts` implements right-to-left reduction, min width, wrap/truncate. `table.spec.ts` covers constrained and unconstrained cases.                                                                                                                                                                     |
| Decoupled program instantiation      | Satisfied                                                       | `createProgram()` builds the Commander tree. `index.ts` parses only after factory return. `documentation-coverage.spec.ts` introspects `createProgram()` without parsing argv.                                                                                                                                                    |
| Guide SDK command registration       | Satisfied at registration/help                                  | `program.ts` registers `guide-sdk` as a top-level sibling of `guide` with a lazy `@specd/guide/sdk` import. Live/help coverage exists in `guide-sdk.spec.ts`. Config bootstrap for that command uses `loadConfig` (see `cli:host-context`).                                                                                       |

### Discrepancies

Neither spec nor code is assumed correct.

#### D1. Help schema header is not exact on every json/toon command

- **Spec:** schema block MUST start with header line `\nJSON/TOON output schema:`.
- **Code / live:** `graph search`, `graph stats`, `graph why`, and most other commands use that exact header. Live `graph impact --help` and `graph hotspots --help` start with `JSON/TOON output schema (compact default; pass --detailed for full SDK payload):`. Impact also documents compact shapes inline (`{ status: "resolved", ... }`) rather than one property per line.
- **If the spec is right:** impact/hotspots help must use the exact header and the required type layout.
- **If the code is right:** the parenthetical is useful compact-vs-detailed guidance, and the entrypoint header rule should allow a documented suffix. Search already moved the compact/detailed note below the schema block.

#### D2. Excess-argument failures with `--format json` omit structured stdout

- **Spec constraint:** when `--format` is `json` or `toon`, errors are written to stderr (plain) and stdout (structured). Verify: extra positional → exit 1 and usage error on stderr.
- **Live:** `graph search kernel extra --format json` and `graph stats extra --format json` exited 1, stderr usage error, **empty stdout**. Commander handles excess args itself; process-level `handleError` never sees a `SpecdError`.
- **If the spec is right:** Commander usage errors need a format-aware structured path, or `exitOverride` plus `handleError`.
- **If the code is right:** Commander usage errors are outside the typed-error contract; the verify scenario only requires stderr. The structured-error constraint would then apply only to `SpecdError` paths.

#### D3. Some CLI validations still emit umbrella `CLI_ERROR`

- **Spec:** all user-facing validation/format/configuration errors SHALL use typed error classes so `handleError` can emit structured JSON/TOON. `SpecdCliError` is the CLI base.
- **Live / code:** search now preserves `CLI_VALIDATION_ERROR` for `--kind` and `CONFIG_VALIDATION_ERROR` for missing config. Remaining search checks still call `cliError(...)` with default `CLI_ERROR`: `--limit 0`, `--category unknown`, `--config`+`--path`, `--spec-content` with text. `parseFileCategories` calls `cliError` directly. Sibling graph commands still rewrap typed `--kind` / context errors as `CLI_ERROR` (`hotspots`, `impact`, `stats`).
- **If the spec is right:** those paths should throw/forward `CliValidationError` or the original `SpecdError` so codes stay specific.
- **If the code is right:** structured stdout is still present for json/toon, and `CLI_ERROR` is an acceptable CLI umbrella. Only the `INVALID_FORMAT` scenario names a required code.

#### D4. Typed `SpecdError` debug reporting never includes a stack

- **Spec verify:** GIVEN a `SpecdError` AND logger level `debug`, WHEN the error is reported, THEN the stack trace is included in stderr.
- **Code:** `handleError` sends every `SpecdError`-like value through `cliError`, which writes prefix + message and never a stack. Stack printing exists only on the generic `Error` branch.
- **If the spec is right:** typed-error reporting should honor debug stack output.
- **If the code is right:** typed domain errors should stay stack-free; the verify scenario should apply only to system/generic failures. `handle-error.spec.ts` currently tests stacks only for generic `Error`.

#### D5. Spec-internal stdout rule vs structured-error rule (observation)

- Output-conventions verify says a domain error writes stderr only and stdout is empty.
- Structured-error constraint/verify says json/toon also write structured stdout.
- Implementation follows the later structured-error rule for json/toon and the empty-stdout rule for text. This is spec tension, not a code miss, unless a reviewer treats the earlier scenario as absolute.

### Test Coverage

| Requirement                                                               | Coverage                            | Notes                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration discovery                                                   | Indirect                            | Live discovery works. Search unit tests mock `resolveGraphCliContext`.                                                                                                               |
| Config flag override                                                      | `entrypoint.spec.ts`                | Probe command covers global/local/last-wins.                                                                                                                                         |
| Output conventions                                                        | Partial                             | Search tests read stdout/stderr on success and some errors; they do not assert empty stderr on success.                                                                              |
| Exit codes                                                                | `handle-error.spec.ts`, search spec | Domain/hook/system mapping covered. Search covers exit 3 graph codes.                                                                                                                |
| Error message format                                                      | `handle-error.spec.ts`              | `error:` / `fatal:` covered. Debug stack covered only for generic `Error`.                                                                                                           |
| Output format flag                                                        | Search spec + `formatter.spec.ts`   | json/toon/text serializers and search compact output.                                                                                                                                |
| Structured error output                                                   | `handle-error.spec.ts`              | Unit structured JSON/TOON, `INVALID_FORMAT` when format is passed, and process-level `--format json --format invalid`. Search spec does not assert structured search-error payloads. |
| JSON/TOON help schema                                                     | Search spec + several command specs | Search asserts exact header and rejects parenthetical. No repo-wide assertion that every json/toon command uses the exact header.                                                    |
| SDK dependency boundary                                                   | None in CLI tests                   | Manifest inspection is manual/this audit.                                                                                                                                            |
| Excess arguments                                                          | `project-init.spec.ts`              | Search excess-args path is untested.                                                                                                                                                 |
| Banner / versions / dashboard / init / tables / createProgram / guide-sdk | Dedicated specs                     | Covered outside the search unit file.                                                                                                                                                |

### Missing Tests

- Search `--format json` / `--format toon` structured payloads for invalid kind, missing config, invalid category, invalid limit.
- Excess arguments with `--format json` structured stdout (currently fails live).
- Repo-wide help-header assertion covering `graph impact` and `graph hotspots`.
- Debug stack for typed `SpecdError` reporting.
- CLI/MCP `package.json` platform-dependency assertion.

### Spec Dependency Chain

- `core:config` — config file format and discovery inputs
- `default:_global/error-handling-conventions` — Specd Error Contract used by structured output

Change consistency: the no-op delta states that existing typed-validation and JSON/TOON stdout requirements already cover this change. That is consistent with `cli:graph-cli-context` format-aware `withProvider` reporting. Remaining implementation gaps above are against the existing entrypoint contract, not against a rewritten delta.

### Summary counts

- Requirements audited: 18
- Satisfied: 13
- Partial: 5 (error message format, structured error output, help schema, and the structured-stdout side of excess arguments; output conventions treated as satisfied)
- Missing: 0
- Discrepancies: 4 hard (D1–D4) + 1 spec-internal observation (D5)
- Missing-test groups: 5

---

## Spec: cli:graph-cli-context

Change delta: modified `withProvider` requirement plus added verify scenario for format-aware host-context failure before provider open.

### Requirements Summary

| Requirement                                         | Intent                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveGraphCliContext` uses SDK imports           | Configured mode via `resolveCliContext` / `openSpecdHost`; platform types from `@specd/sdk`; configured mode works outside VCS with absent VCS root; bootstrap requires VCS root and synthetic default workspace    |
| `withProvider` delegates to `withOpenGraphProvider` | Build `SdkHostContext` from config (and kernel when available); format-aware fatal reporting before open, including host-context construction failures; no graph-store signal handlers; no forced `process.exit(0)` |
| Graph command platform imports                      | `search` / `hotspots` / `impact` / `stats` use shared context + `withProvider`; `graph index` delegates to `runIndexProjectGraph`; handlers obtain host symbols from SDK                                            |
| Lock helpers via SDK barrel                         | No host-managed pre-open lock probes; provider lifecycle surfaces busy/unavailable                                                                                                                                  |

### Implementation Status

| Requirement                                      | Status                            | Evidence                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveGraphCliContext uses SDK imports          | Satisfied                         | `resolve-graph-cli-context.ts` imports `createVcsAdapter`, `Kernel`, `SpecdConfig`, `createBootstrapGraphConfig` from `@specd/sdk`. Configured `--config` / discovery calls `resolveCliContext`. Configured returns `vcsRoot: null`. Bootstrap uses `createBootstrapGraphConfig` at VCS root. Tests cover configured-outside-VCS and bootstrap-outside-VCS.        |
| withProvider delegates to withOpenGraphProvider  | Satisfied                         | `with-provider.ts` imports `withOpenGraphProvider` from `@specd/sdk`, builds context via `createGraphHostContext` or `options.host`, catches into `handleError(err, format)`. No signal handlers, no `process.exit`. Search/hotspots/impact/stats/why pass `{ kernel }`. `createGraphHostContext` reuses a resolved kernel and otherwise calls `createSdkContext`. |
| Host-context failure before open is format-aware | Satisfied for json; toon untested | Unit test mocks `createSdkContext` rejection with a specd-like error and asserts JSON stdout plus no provider open. Implementation would also format TOON because `handleError` receives `format`. A generic `Error` from kernel construction would take the fatal stderr-only path.                                                                               |
| Successful command returns after cleanup         | Satisfied                         | `withOpenGraphProvider` closes then returns. Search test asserts no `process.exit(0)`. Live search exited 0.                                                                                                                                                                                                                                                       |
| Graph command platform imports                   | Partial                           | `search`, `hotspots`, `impact`, `stats` (and `why`) resolve via `resolveGraphCliContext` and open via `withProvider`, importing SDK symbols. Parent `graph index` calls `runIsolatedGraphIndex`; the worker task `graph-index-task.ts` then calls `runIndexProjectGraph`. Spec text names `runIndexProjectGraph` on `graph index`.                                 |
| Lock helpers via SDK barrel                      | Satisfied                         | Graph CLI sources contain no `acquireGraphIndexLock` / `assertGraphIndexUnlocked`. SDK barrel tests assert those lock symbols are absent. Search tests map provider `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` to exit 3.                                                                                                                                               |

`graph impact --file cli:src/commands/graph/with-provider.ts --direction dependents` is HIGH risk: dependents are `search`, `hotspots`, `impact`, `stats`, `why`, plus `program.ts` / `index.ts`.

### Discrepancies

#### D1. `graph index` parent does not call `runIndexProjectGraph` directly

- **Spec:** `graph index` MUST delegate indexing orchestration to `runIndexProjectGraph` from `@specd/sdk`; it does not open a provider through `withProvider`.
- **Code:** parent `index-graph.ts` calls `runIsolatedGraphIndex`. The isolated task then calls `runIndexProjectGraph`. Tests assert the parent calls `runIsolatedGraphIndex` and the task calls `runIndexProjectGraph`.
- **Dependency spec `sdk:composition`:** delivery hosts SHALL invoke the high-level isolated worker for graph writes.
- **If graph-cli-context is read literally:** parent should call `runIndexProjectGraph`.
- **If composition + isolated-index architecture is right:** graph-cli-context wording is stale; the worker is the host write path and `runIndexProjectGraph` remains the in-process orchestration inside the task. Implementation matches composition more closely than the literal graph-cli-context sentence.

#### D2. Sibling graph commands rewrap typed context/kind errors

- **Spec:** graph handlers share context and format-aware reporting; `cli:entrypoint` requires typed validation errors.
- **Live:** `graph search --kind unknownKind --format json` → `CLI_VALIDATION_ERROR`. `graph hotspots --kind unknownKind --format json` → `CLI_ERROR`. `graph stats --config /nonexistent/specd.yaml --format json` → `CLI_ERROR`, while search with the same missing config → `CONFIG_VALIDATION_ERROR`.
- **If the specs are right:** hotspots/impact/stats/index should preserve typed codes the way search now does.
- **If current sibling handlers are acceptable:** structured stdout still appears; only search was updated in this change.

#### D3. Host-context structured output depends on a typed throw

- **Spec scenario:** host-context construction failure with json/toon → stdout contains the structured error; provider is not left open.
- **Code:** `handleError` emits structured stdout only for `SpecdError`-like values. The unit test injects `{ specd: true, code: 'CLI_ERROR' }`. A generic kernel/bootstrap `Error` would exit 3 with stderr `fatal:` and empty stdout.
- **If the spec is right:** host-context construction failures should be typed, or `withProvider` should wrap them before `handleError`.
- **If the code is right:** unexpected construction failures are system errors; structured stdout is reserved for typed errors.

### Test Coverage

| Requirement                                 | Coverage                                          | Notes                                                                                                      |
| ------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Configured mode uses resolveCliContext      | `graph-cli-context.spec.ts`                       | Explicit and discovered config outside VCS.                                                                |
| Bootstrap synthetic workspace / outside VCS | Same file                                         | Bootstrap success and no-config outside VCS.                                                               |
| Provider lifecycle via SDK                  | Same file                                         | `withOpenGraphProvider` called; no SIGINT/SIGTERM listeners.                                               |
| Host-context failure format-aware           | Same file                                         | JSON only; fake specd-like error; bootstrap path (`createSdkContext`) only.                                |
| Successful command no `process.exit(0)`     | Search spec                                       | Search handler, with `withProvider` mocked.                                                                |
| Read-only commands use shared context       | Command specs                                     | Search/hotspots/impact/stats mock `withProvider`.                                                          |
| Graph index without withProvider            | `graph-index.spec.ts`, `graph-index-task.spec.ts` | Parent isolated worker; task `runIndexProjectGraph`.                                                       |
| No pre-open lock probe                      | Indirect                                          | No lock-helper imports; busy/stale mapped after open.                                                      |
| Configured provider reuses kernel           | Implementation only                               | Search/stats/etc. pass `{ kernel }`. No test asserts `createSdkContext` is skipped when kernel is present. |

### Missing Tests

- Host-context failure with `--format toon`.
- Host-context failure when a resolved kernel path fails (`createCodeGraphProvider` / inline context).
- Configured `withProvider({ kernel })` reuses the same kernel and does not call `createSdkContext`.
- Sibling graph commands preserving typed context/`--kind` codes.
- Direct assertion that graph handlers perform no pre-open lock probe.

### Spec Dependency Chain

- `cli:host-context` — configured-mode host bootstrap (`resolveCliContext` → `openSpecdHost`)
- `cli:entrypoint` — exit codes and error formatting
- `core:config` — bootstrap vs configured mode
- `sdk:with-open-graph-provider` — provider lifecycle wrapper
- `sdk:composition` — host-adapter barrel re-exports, including isolated worker

Consistency with change specs:

- `cli:graph-search` requires shared graph CLI context, SDK types, and no host-managed pre-open lock probe. Implementation of search matches that and this spec.
- Format-aware `withProvider` reporting is consistent with `cli:entrypoint` structured json/toon errors.
- `cli:graph-cli-context` still names `runIndexProjectGraph` for `graph index`, while `sdk:composition` requires the isolated worker. The implementation follows composition at the parent and `runIndexProjectGraph` inside the worker. That is a spec-to-spec wording mismatch, not a search-path bug.

### Summary counts

- Requirements audited: 4
- Satisfied: 3
- Partial: 1 (graph command platform imports / index orchestration wording)
- Missing: 0
- Discrepancies: 3
- Missing-test groups: 5

---

## Spec: sdk:host-context

### Requirements Summary

| Requirement              | Intent                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Readonly `{ kernel, createGraphProvider }`; no duplicate config; factory is sync and returns a fresh provider                                                                                  |
| createSdkContext         | Await `createKernel`; factory closes over the same config; omitted graph options keep default composition                                                                                      |
| openSpecdHost            | Reject mixed `configPath`+`startDir`; loader forced/discovery/`cwd`; return config, path, context; warnings stay on config; optional bootstrap fallback never applies to explicit `configPath` |
| Config mutation boundary | No writes on host context                                                                                                                                                                      |

### Implementation Status

| Requirement              | Status    | Evidence                                                                                                                                                                                                                                                                      |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied | Interface has `kernel` and `createGraphProvider` only. `createSdkContext` returns those two fields.                                                                                                                                                                           |
| createSdkContext         | Satisfied | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Tests assert same config reference, option forwarding, and distinct providers.                                                       |
| openSpecdHost            | Satisfied | Mixed inputs throw before loader creation. Forced/discovery/`startDir` paths exist. Warnings remain on `config`; result has no top-level `warnings`. Bootstrap fallback is gated on `allowBootstrapFallback` and `ConfigNotFoundError`, and skipped when `configPath` is set. |
| Config mutation boundary | Satisfied | Context type has no write methods. Writes remain on `createConfigWriter()`.                                                                                                                                                                                                   |

CLI graph bootstrap does **not** call `openSpecdHost({ allowBootstrapFallback: true })`. It uses `resolveGraphCliContext` + `createBootstrapGraphConfig`. That is allowed: the SDK flag is optional.

`createGraphHostContext` reconstructs `SdkHostContext` around an existing kernel instead of calling `createSdkContext`. That reuses the configured kernel required by `cli:graph-cli-context` and still closes `createGraphProvider` over the same config.

### Discrepancies

#### D1. Mixed bootstrap inputs throw generic `Error`

- **Spec:** mixed `configPath` and `startDir` fails; JSDoc says `@throws {Error}`.
- **Global `error-handling-conventions`:** expected failure modes SHOULD be typed `SpecdError`s; generic `Error` is reserved for unexpected/system failures.
- **Code:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **If host-context + JSDoc are right:** generic Error is the documented SDK contract for this programmer error.
- **If global error conventions are right:** this should be a typed SDK error. CLI graph commands never pass both fields into `openSpecdHost`; they reject `--config`+`--path` earlier.

No other host-context implementation miss was found.

### Test Coverage

| Requirement                                                       | Coverage                                     | Notes                                                                                                               |
| ----------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Context shape                                                     | Partial                                      | Tests check `kernel` and factory; they do not assert absence of a top-level `config` on `createSdkContext` results. |
| Same config / await / fresh provider                              | `host-context.spec.ts`                       | Covered.                                                                                                            |
| Discovery, startDir, forced path, mixed inputs, options, warnings | Same file                                    | Covered.                                                                                                            |
| Bootstrap fallback                                                | Same file                                    | Opt-in synthetic host covered.                                                                                      |
| Explicit configuration never falls back                           | Missing                                      | Implementation skips fallback when `configPath` is set; no test.                                                    |
| No write methods                                                  | Missing as a dedicated type/export assertion | Implementation has none.                                                                                            |

### Missing Tests

- Explicit `configPath` failure does not synthesize a bootstrap host even if `allowBootstrapFallback: true`.
- `createSdkContext` result has no duplicate `config` field.
- Mixed-input error type/code, if the project wants a typed SDK error.

### Spec Dependency Chain

- `sdk:composition` — package placement and export surface
- `core:kernel` — `Kernel` / `createKernel`
- `core:composition` — `createDefaultConfigLoader`
- `code-graph:composition` — `createCodeGraphProvider` / composition options

Consistency: `cli:graph-cli-context` builds `SdkHostContext` from resolved config/kernel; `cli:host-context` consumes `openSpecdHost`. Both match this spec. `sdk:with-open-graph-provider` consumes `SdkHostContext.createGraphProvider`.

### Summary counts

- Requirements audited: 4
- Satisfied: 4
- Partial: 0
- Missing: 0
- Discrepancies: 1 (generic Error vs global typed-error convention; host-context JSDoc currently allows `Error`)
- Missing-test groups: 3

---

## Spec: sdk:with-open-graph-provider

### Requirements Summary

| Requirement                  | Intent                                                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Signature                    | Create provider, optional `beforeOpen`, `open()`, callback, close, `afterClose`; optional `recoverOpenFailure` closes first, retries open once |
| Error propagation            | Preserve original callback/open error; close on failure; recovery/retry failure is terminal; never implicit retry; never `process.exit()`      |
| No process exit side effects | SDK helper MUST NOT call `process.exit()`                                                                                                      |
| Optional beforeOpen hook     | `beforeOpen` after create and before open; `afterClose` after close attempt                                                                    |

### Implementation Status

| Requirement            | Status    | Evidence                                                                                                                                                                                                                   |
| ---------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signature and recovery | Satisfied | `with-open-graph-provider.ts` implements create/open/fn/close, `recoverOpenFailure` with close-before-callback and a single retry. Tests cover success order, one retry, declined recovery, failed recovery, failed retry. |
| Error propagation      | Satisfied | Callback error preserved when close fails. Close attempted after fn throw and after open failure. `afterClose` runs after cleanup.                                                                                         |
| No process exit        | Satisfied | Source has no `process.exit`. Test spies `process.exit` and asserts it is not called.                                                                                                                                      |
| Optional hooks         | Satisfied | `beforeOpen` order tested. `afterClose` runs on success and open failure.                                                                                                                                                  |

CLI `withProvider` is the host adapter: it catches helper throws and calls `handleError`, which does exit. That matches this spec’s statement that signal/exit semantics remain with the host.

### Discrepancies

None found against this spec.

Note: the spec sentence “Unlike CLI-specific `withProvider`, the SDK helper MUST NOT call `process.exit()`” is still accurate. Current CLI `withProvider` also does not call `process.exit(0)` on success; error exits happen in `handleError`.

### Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers open/close order, hook order, cleanup on open/fn failure, original-error preservation, recovery retry/decline/throw, retry-open failure, and no `process.exit`.

### Missing Tests

- None required for the listed verify scenarios. Optional: CLI `withProvider` integration that uses the real helper rather than a mock (current CLI context test mocks the helper).

### Spec Dependency Chain

- `sdk:host-context` — `SdkHostContext` and `createGraphProvider`
- `code-graph:composition` — `CodeGraphProvider` lifecycle

Consistency: `cli:graph-cli-context` requires `withProvider` to open/close through this helper and not force `process.exit(0)`. Implementation matches.

### Summary counts

- Requirements audited: 4
- Satisfied: 4
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing-test groups: 1 optional integration gap

---

## Spec: cli:host-context

### Requirements Summary

| Requirement                                  | Intent                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| resolveCliContext delegates to openSpecdHost | Pass `configPath` when provided; pass CLI kernel logging options; return `{ config, configFilePath, kernel }`; warnings from `config.warnings`, emitted once |
| CLI kernel options preservation              | Verbosity, TTY-aware console format, optional `onLog` stay in CLI and flow through `openSpecdHost`                                                           |
| Host bootstrap entry point                   | CLI handlers/helpers (except tests) obtain host context through `resolveCliContext` or `openSpecdHost`                                                       |
| CLI package runtime dependencies             | `@specd/sdk` is the sole specd platform dependency; core/code-graph symbols imported from SDK re-exports                                                     |

### Implementation Status

| Requirement                                  | Status    | Evidence                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| resolveCliContext delegates to openSpecdHost | Satisfied | `cli-context.ts` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions`. Returns config, path, kernel. Warnings read from `config.warnings` and `console.warn` once each. Tests cover return shape, `-vv` → trace, warning emission.                                                    |
| CLI kernel options preservation              | Satisfied | Verbosity from argv, TTY pretty vs json console format, optional callback destination. `onLog` is implemented; no test currently names `onLog`.                                                                                                                                                                                     |
| Host bootstrap entry point                   | Partial   | Most commands call `resolveCliContext`. `project status` / `project dashboard` call `openSpecdHost`. Graph index worker uses `openSpecdHost` / `createSdkContext`. `config show` and `guide-sdk` call `loadConfig`, which uses `createDefaultConfigLoader` directly and does not go through `resolveCliContext` or `openSpecdHost`. |
| CLI package runtime dependencies             | Satisfied | CLI depends on `@specd/sdk` among platform packages. CLI `src/` imports platform symbols from `@specd/sdk`.                                                                                                                                                                                                                         |

### Discrepancies

#### D1. Some CLI commands bootstrap through `loadConfig`

- **Spec:** handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost`.
- **Code:** `packages/cli/src/commands/config/show.ts` and `packages/cli/src/commands/guide-sdk/index.ts` call `loadConfig`. `loadConfig` uses `createDefaultConfigLoader` from `@specd/sdk` and emits warnings itself.
- **If the spec is right:** those commands should bootstrap through `resolveCliContext` or `openSpecdHost`.
- **If the code is right:** config-only commands do not need a kernel, and `loadConfig` is a historical helper. The spec text currently forbids that third path.

This does not affect graph search: configured graph mode uses `resolveCliContext`.

### Test Coverage

| Requirement                        | Coverage                      | Notes                                                                                           |
| ---------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| SDK bootstrap + return shape       | `helpers/cli-context.spec.ts` | Covered with mocked `openSpecdHost`.                                                            |
| Verbosity kernel options           | Same file                     | `-vv` → trace.                                                                                  |
| Warnings from config, once         | Same file                     | Covered.                                                                                        |
| Optional `onLog`                   | Missing                       | Implementation supports it.                                                                     |
| Commands use resolveCliContext     | Partial                       | Many command tests mock it; no inventory test that every handler uses the allowed entry points. |
| package.json SDK-only platform dep | Missing in CLI tests          | Manifest inspected in this audit.                                                               |

### Missing Tests

- `onLog` callback destination.
- Guard that production handlers do not call `loadConfig` / raw loaders, or a spec update if `loadConfig` remains allowed.
- CLI `package.json` platform-dependency assertion.

### Spec Dependency Chain

- `cli:entrypoint` — config discovery semantics
- `sdk:host-context` — `openSpecdHost` / `SdkHostContext`
- `sdk:composition` — SDK package boundary

Consistency: `cli:graph-cli-context` configured mode uses `resolveCliContext`, which matches this spec. Graph bootstrap is a separate synthetic path and does not violate host-context for configured commands.

### Summary counts

- Requirements audited: 4
- Satisfied: 3
- Partial: 1 (host bootstrap entry point)
- Missing: 0
- Discrepancies: 1
- Missing-test groups: 3

---

## Spec: sdk:composition

### Requirements Summary

| Requirement                         | Intent                                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package identity and dependencies   | `packages/sdk`, runtime deps only `@specd/core` and `@specd/code-graph`                                                                                   |
| Layer structure                     | composition / orchestration / presentation / shared / narrow domain; no public `shared` subpath; root publishes `dist` from `src/index.ts`                |
| Public barrel exports               | Explicit curated exports; no `export * from '@specd/core'`; bootstrap, orchestration, core and code-graph host symbols; no removed metadata mutation APIs |
| Host-adapter exports                | Isolated worker, health, result types, search option types, fingerprint helpers; no raw lock/IPC symbols                                                  |
| Import policy                       | CLI/MCP depend on SDK only                                                                                                                                |
| Version constant                    | `SDK_VERSION` matches package.json                                                                                                                        |
| Implementation review orchestration | `buildImplementationReview` and related types from SDK                                                                                                    |

### Implementation Status

| Requirement                         | Status    | Evidence                                                                                                                                                                                                                  |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package identity and dependencies   | Satisfied | `packages/sdk/package.json` runtime deps are `@specd/core` and `@specd/code-graph` only. `package-boundary.spec.ts` asserts this.                                                                                         |
| Layer structure                     | Satisfied | `src/` has composition, orchestration, presentation, shared, domain. No `infrastructure/`. `shared/` has no package export. Root exports point at `dist`.                                                                 |
| Public barrel exports               | Satisfied | `src/index.ts` has no `export * from '@specd/core'`. Barrel tests import bootstrap/orchestration/core factories, metadata materialization surface, and assert removed mutation APIs are absent.                           |
| Host-adapter exports                | Satisfied | Barrel exports `runIsolatedGraphIndex`, health/result/search types, fingerprint helpers, `createBootstrapGraphConfig`. Lock/IPC names are absent from the barrel. CLI graph code imports those symbols from `@specd/sdk`. |
| Import policy                       | Satisfied | CLI and MCP package.json files list `@specd/sdk` and not core/code-graph as direct platform deps.                                                                                                                         |
| Version constant                    | Satisfied | Barrel test asserts `SDK_VERSION === package.json.version`. Live banner showed `sdk   v0.1.0`.                                                                                                                            |
| Implementation review orchestration | Satisfied | `buildImplementationReview` is exported from the root barrel.                                                                                                                                                             |

### Discrepancies

None found against this spec.

Related wording issue lives on `cli:graph-cli-context` (`runIndexProjectGraph` vs isolated worker), not on the SDK barrel: both `runIndexProjectGraph` and `runIsolatedGraphIndex` are exported, as composition requires.

### Test Coverage

| Requirement                                         | Coverage                                        | Notes                                                                                                              |
| --------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Package deps                                        | `package-boundary.spec.ts`                      | Covered.                                                                                                           |
| Barrel symbols / no export star / no lock internals | `barrel.spec.ts`                                | Covered, including publish-shaped declaration compile.                                                             |
| Host adapter isolated worker                        | Barrel + publish-shaped consumer fixture        | Covered.                                                                                                           |
| Layer structure / no shared subpath                 | Partial                                         | Directory layout inspected in this audit; no dedicated “no infrastructure directory” test beyond package-boundary. |
| CLI has no direct core dependency                   | Not in SDK tests                                | CLI manifest inspected here.                                                                                       |
| Implementation review export                        | Barrel test imports `buildImplementationReview` | Covered.                                                                                                           |

### Missing Tests

- Explicit assertion that `packages/sdk/src/infrastructure` does not exist and `src/shared` has no package subpath (currently true by inspection).
- CLI package.json assertion could live with CLI tests rather than SDK tests.

### Spec Dependency Chain

- `default:_global/architecture`
- `core:composition`
- `code-graph:composition`
- `cli:host-context`
- `sdk:context-markdown`
- `sdk:build-implementation-review`
- `code-graph:isolated-index-worker`

Consistency: `cli:graph-cli-context` requires SDK imports and no host lock helpers. Implementation matches composition. The remaining index-orchestration wording mismatch is on the CLI spec, not on this barrel.

### Summary counts

- Requirements audited: 7
- Satisfied: 7
- Partial: 0
- Missing: 0
- Discrepancies: 0
- Missing-test groups: 2 low-risk inventory gaps

---

## Cross-spec consistency (change vs these dependencies)

| Change / dependency pair                                          | Consistency                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli:entrypoint` no-op vs current structured-error implementation | Consistent in intent. Process-level format recovery and `INVALID_FORMAT` JSON now match the existing verify scenario. Remaining entrypoint gaps (help headers on impact/hotspots, excess-arg structured stdout, leftover `CLI_ERROR` rewraps, typed-error debug stacks) are pre-existing or sibling-command issues. |
| `cli:graph-cli-context` vs `cli:entrypoint`                       | Consistent. `withProvider` now forwards `format` into `handleError`, including host-context construction failures.                                                                                                                                                                                                  |
| `cli:graph-cli-context` vs `sdk:with-open-graph-provider`         | Consistent. CLI adapter delegates open/close; SDK helper does not exit.                                                                                                                                                                                                                                             |
| `cli:graph-cli-context` vs `sdk:host-context`                     | Consistent. Configured kernel reuse builds `SdkHostContext` without a second kernel; bootstrap uses `createSdkContext`.                                                                                                                                                                                             |
| `cli:graph-cli-context` vs `cli:host-context`                     | Consistent for graph configured mode (`resolveCliContext`).                                                                                                                                                                                                                                                         |
| `cli:graph-cli-context` vs `sdk:composition`                      | Implementation of graph reads/writes matches composition (SDK imports, isolated worker, no lock helpers). Graph-cli-context text still says `graph index` delegates to `runIndexProjectGraph`.                                                                                                                      |
| `cli:graph-search` vs these deps                                  | Search uses shared context, `withProvider`, SDK types, no pre-open lock probe, exact help header, typed `--kind`/config errors, and no `process.exit(0)`.                                                                                                                                                           |

---

## Partial totals

| Spec                           | Requirements | Satisfied | Partial | Discrepancies              | Missing-test groups |
| ------------------------------ | ------------ | --------- | ------- | -------------------------- | ------------------- |
| `cli:entrypoint`               | 18           | 13        | 5       | 4 hard + 1 observation     | 5                   |
| `cli:graph-cli-context`        | 4            | 3         | 1       | 3                          | 5                   |
| `sdk:host-context`             | 4            | 4         | 0       | 1                          | 3                   |
| `sdk:with-open-graph-provider` | 4            | 4         | 0       | 0                          | 1 optional          |
| `cli:host-context`             | 4            | 3         | 1       | 1                          | 3                   |
| `sdk:composition`              | 7            | 7         | 0       | 0                          | 2                   |
| **Total**                      | **41**       | **34**    | **7**   | **9 hard + 1 observation** | **19**              |

Requested-fact score: 5 fully satisfied (`formatFromArgv`, `INVALID_FORMAT` JSON, host-context json reporting, no search `process.exit(0)`, search help header). Typed-code preservation is satisfied on the search `--kind`/config paths and incomplete on remaining search validations and sibling graph commands. Global help-header exactness is incomplete because `graph impact` and `graph hotspots` still use a parenthetical header.
