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
