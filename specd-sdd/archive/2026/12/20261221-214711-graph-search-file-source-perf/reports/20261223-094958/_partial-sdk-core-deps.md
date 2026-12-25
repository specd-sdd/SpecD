# Partial compliance audit: SDK host / provider / config dependency specs

- Change: `graph-search-file-source-perf`
- Scope of this partial: graph-search-relevant requirements of dependency specs that are **not** in the change
- Specs audited (loaded with `specs show`, including `--artifact verify`):
  - `sdk:host-context`
  - `sdk:with-open-graph-provider`
  - `core:config`
- Related change spec (context only): `sdk:run-graph-search` (`no-op` delta)
- Graph: `state: current`, `stale: false`, `lastIndexedAt: 2026-12-23T07:46:43.334Z`, `currentRef: f0a04e4ad`
- Method: `node packages/cli/dist/index.js specs show …`, `graph search`, `graph impact`, then targeted reads of implementation and tests
- Audit stance: neither spec nor code is assumed correct. This change did not modify SDK host/provider modules or `core:config`. File-search work lives in Code Graph. Remaining gaps below are pre-existing unless marked otherwise.

## Execution path used for this audit

```
specd graph search
  -> reject --config + --path
  -> resolveGraphCliContext
       --config: resolveCliContext -> openSpecdHost({ configPath })   [forced file]
       discovered specd.yaml: resolveCliContext() -> openSpecdHost()  [cwd discovery]
       --path or no config: createBootstrapGraphConfig(vcsRoot)      [bootstrap]
  -> withProvider(config, …, { kernel })
       -> createGraphHostContext(config, kernel)
            configured: reuse kernel; createGraphProvider = () => createCodeGraphProvider(config)
            bootstrap (kernel null): createSdkContext(config, { kernel: buildCliKernelOptions() })
       -> withOpenGraphProvider(ctx, fn)
  -> createGraphHostContext(config, kernel) again
  -> runGraphSearch(hostContext, { …, provider })   [caller-owned provider]
       -> ctx.kernel.project.getConfig.execute()
       -> provider.search(...)
       -> project paths; files/documents copy indexed projectRelativePath
```

SDK-only callers that omit `input.provider` take the transient path:

```
runGraphSearch(ctx, { query })
  -> withOpenGraphProvider(ctx, executeWithProvider)
       -> ctx.createGraphProvider(); open(); search; close
```

`graph impact --symbol runGraphSearch --direction dependencies` is CRITICAL (5 direct deps), including `SdkHostContext` and `withOpenGraphProvider`. `graph impact --spec sdk:host-context --direction dependents` lists `run-graph-search.ts`, `with-open-graph-provider.ts`, `search.ts`, `resolve-graph-cli-context.ts`, `host-context.ts`, and `with-provider.ts`.

---

# Partial: sdk:host-context

## Requirements Summary

`SdkHostContext` is `{ kernel, createGraphProvider }` with no duplicated config; config reads go through `kernel.project.getConfig.execute()`. `createSdkContext` awaits `createKernel` and closes the provider factory over the same config. `openSpecdHost` supports forced `configPath`, discovery `startDir`/`cwd`, rejects mixed inputs, keeps warnings on `config`, and optionally bootstraps a synthetic graph host. Host bootstrap must not write config files.

Graph search uses this spec as follows:

| Requirement              | Search usage                                                                                                                                                                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | `runGraphSearch(ctx, …)` reads `ctx.kernel.project.getConfig.execute()`. CLI builds `SdkHostContext` via `createGraphHostContext`.                                                                                                                                                      |
| createSdkContext         | Bootstrap CLI search (`kernel === null`) and any SDK host that already has a `SpecdConfig`. Configured CLI search reuses the kernel from `openSpecdHost` instead of calling `createSdkContext` again.                                                                                   |
| openSpecdHost            | Configured CLI search: `resolveCliContext` calls `openSpecdHost` with optional `configPath` from `--config`. Discovery uses cwd. `--path` does **not** call `openSpecdHost`; CLI bootstrap is owned by `resolveGraphCliContext`. CLI search does **not** pass `allowBootstrapFallback`. |
| Config mutation boundary | Search/host bootstrap only load or synthesize config.                                                                                                                                                                                                                                   |

All four requirements are in scope for graph search.

## Implementation Status

| Requirement              | Status    | Evidence                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SdkHostContext shape     | Satisfied | `packages/sdk/src/composition/host-context.ts` exposes only `kernel` and `createGraphProvider`. `runGraphSearch` (`run-graph-search.ts:217`) reads config via `ctx.kernel.project.getConfig.execute()`. Factory is synchronous and returns a new `createCodeGraphProvider(...)` instance per call. CLI configured `createGraphHostContext` returns the same two-field shape.                    |
| createSdkContext         | Satisfied | Awaits `createKernel(config, options?.kernel)` and returns `createGraphProvider: () => createCodeGraphProvider(config, options?.graph)`. Same `config` reference is closed over. Omitted `options?.graph` forwards `undefined`, preserving default `@specd/code-graph` composition. Bootstrap search uses this path when `kernel` is null.                                                      |
| openSpecdHost            | Satisfied | Rejects mixed `configPath`+`startDir` before loader creation. Forced path vs `startDir` vs cwd. Warnings stay on `config`. `allowBootstrapFallback` builds synthetic graph config only when discovery fails, the flag is true, and `configPath` is absent. Explicit `configPath` rethrows. Configured CLI search uses this through `resolveCliContext`; `--config` maps to forced `configPath`. |
| Config mutation boundary | Satisfied | No write APIs on `SdkHostContext`. `host-context.ts` does not import `createConfigWriter` or call `initProject` / `addPlugin` / `removePlugin`.                                                                                                                                                                                                                                                 |

Configured CLI search:

- `--config` → `resolveGraphCliContext({ configPath })` → `resolveCliContext({ configPath })` → `openSpecdHost({ configPath, options.kernel })`.
- `withProvider(..., { kernel })` reuses that kernel.
- Search callback builds `hostContext` with `createGraphHostContext(config, kernel)`, which reuses the same kernel and binds `createCodeGraphProvider(config)`.

Bootstrap CLI search (`--path` or no discovered config):

- `resolveGraphCliContext` returns `kernel: null` and synthetic config from `createBootstrapGraphConfig`.
- `createGraphHostContext(config, null)` calls `createSdkContext`.
- Search does not use `openSpecdHost({ allowBootstrapFallback: true })`. That SDK flag remains available for other hosts.

`runGraphSearch` still consumes `SdkHostContext` after the file-search change. File `range`/`snippet` forwarding does not change host bootstrap.

## Discrepancies

1. **File and document `projectRelativePath` are copied from the indexed node (pre-existing; config is still read)**
   - Spec: config reads go through `kernel.project.getConfig.execute()`. `runGraphSearch` does that.
   - Symbol projection still uses `toProjectRelativePath(config, …)` when the indexed field is missing, and always for logical-target / public-binding surfaces.
   - File entries set `projectRelativePath: item.file.projectRelativePath` (`run-graph-search.ts:377`). Document entries do the same (`:408`). Neither recomputes from current `workspaces[].codeRoot`.
   - Possible readings: denormalized index fields (ADR-0028) are the intended source of truth after indexing; or query-time projection should recompute from current config. This change’s design lists “recompute `projectRelativePath` at query time” as an out-of-scope follow-up.
   - Not introduced by this change.

2. **Mixed `openSpecdHost` inputs throw generic `Error` (pre-existing, not search-specific)**
   - Implementation: `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
   - Spec requires rejection and an error that tells the caller to choose one mode; it does not name an error class. The message does tell the caller to choose.
   - Graph search never calls `openSpecdHost` with mixed inputs. CLI rejects `--config`+`--path` earlier with `CliValidationError`.

3. **Bootstrap search constructs `SdkHostContext` twice (observation, not a shape break)**
   - `withProvider` calls `createGraphHostContext(config, kernel)`.
   - The search callback calls `createGraphHostContext` again before `runGraphSearch`.
   - Configured mode reuses the same kernel both times. Bootstrap mode (`kernel === null`) calls `createSdkContext` twice, producing two kernels over the same synthetic config object. Projection still reads config through the second context’s kernel.
   - Spec does not forbid multiple contexts. Search still satisfies the shape and config-read rules.

No host-context break was found from LF/CRLF line indexing or 512-row candidate pages.

## Test Coverage

| Requirement / scenario                                    | Coverage                                                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same config to kernel and provider factory                | `packages/sdk/test/composition/host-context.spec.ts` — `passes the same config to createKernel and createCodeGraphProvider`                                                            |
| Graph options forwarded                                   | Same file — `forwards graph composition options into createGraphProvider`                                                                                                              |
| Fresh provider per call                                   | Same file — `returns a new provider on each createGraphProvider call`                                                                                                                  |
| Discovery from cwd                                        | Same file — `loads config via discovery when configPath is omitted`                                                                                                                    |
| Forced `configPath`                                       | Same file — `uses forced configPath when provided`                                                                                                                                     |
| Explicit `startDir`                                       | Same file — `uses discovery mode from an explicit startDir when provided`                                                                                                              |
| Mixed inputs rejected                                     | Same file — `rejects mixed configPath and startDir inputs before loader creation`                                                                                                      |
| Warnings stay on config; no top-level warnings            | Same file                                                                                                                                                                              |
| SDK composition options forwarded through `openSpecdHost` | Same file                                                                                                                                                                              |
| Bootstrap fallback when enabled                           | Same file — `uses a synthetic graph host only when discovery fallback is enabled`                                                                                                      |
| Search reads kernel config                                | `packages/sdk/test/orchestration/run-graph-search.spec.ts` — `createSearchHost` wires `GetConfig(config)`                                                                              |
| CLI `--config` / `--path` forwarded to context resolution | `packages/cli/test/commands/graph-search.spec.ts` — `passes explicit config and bootstrap paths to context resolution`                                                                 |
| CLI configured kernel reuse into search host              | Search tests mock `resolveGraphCliContext` with a kernel whose `getConfig.execute` returns the fixture config. They do not assert `createGraphHostContext` skipped `createSdkContext`. |

## Missing Tests

- `SdkHostContext` returned by `createSdkContext` has no top-level `config` field (verify scenario: “Context exposes kernel and provider factory only”). Current tests check kernel identity and factory calls, not absence of `config`.
- `createSdkContext` must be awaited (implicit in current tests; no explicit un-awaited misuse check).
- `openSpecdHost({ configPath, allowBootstrapFallback: true })` never synthesizes a fallback when the explicit file fails.
- Discovery fallback omitted or `false` still propagates `ConfigNotFoundError`.
- Fallback with no resolvable VCS root preserves the normal error.
- Host context exposes no `initProject` / `addPlugin` / `removePlugin`.
- CLI `createGraphHostContext`: configured path reuses the provided kernel; bootstrap path calls `createSdkContext`. No unit test file covers this helper (`graph` CLI tests do not mention `createGraphHostContext`).
- Bootstrap `graph search` creates a kernel through `createSdkContext` when `kernel` is null.

## Spec Dependency Chain

- Depends on `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec for host context, kernel, and provider access.
- `sdk:with-open-graph-provider` depends on this spec for `createGraphProvider`.
- Configured graph search reaches this spec through `openSpecdHost` / `createSdkContext`. Bootstrap search reaches `createSdkContext` after CLI synthesizes config.
- Unchanged by this performance change.

## Summary counts

| Metric                       | Count          |
| ---------------------------- | -------------- |
| Requirements in spec         | 4              |
| In scope for graph search    | 4              |
| Satisfied                    | 4              |
| Partial                      | 0              |
| Out of scope                 | 0              |
| Discrepancies / observations | 3 pre-existing |
| Introduced by this change    | 0              |

---

# Partial: sdk:with-open-graph-provider

## Requirements Summary

`withOpenGraphProvider(ctx, fn, options?)` creates a provider from `SdkHostContext.createGraphProvider()`, optionally runs `beforeOpen`, calls parameterless `open()`, runs `fn`, closes, then `afterClose`. Optional `recoverOpenFailure` closes first and retries open at most once. Errors from `fn` must not be masked by close. The helper must not call `process.exit()`.

Graph search uses this helper on both host paths:

- CLI: `withProvider` → `withOpenGraphProvider` → callback calls `runGraphSearch(..., { provider })`. The CLI-opened provider is caller-owned from the SDK’s point of view.
- SDK without caller provider: `runGraphSearch` → `withOpenGraphProvider(ctx, executeWithProvider)` (transient).
- SDK with caller provider: helper is skipped inside `runGraphSearch`; the caller already opened the provider.

All four requirements are in scope because search always depends on this lifecycle, either inside `runGraphSearch` or in the CLI wrapper that then passes the open provider.

## Implementation Status

| Requirement                     | Status    | Evidence                                                                                                                                                                                                                                                     |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| withOpenGraphProvider signature | Satisfied | `with-open-graph-provider.ts` creates via `ctx.createGraphProvider()`, runs `beforeOpen`, parameterless `open()`, `fn`, close, `afterClose`. Recovery: close, invoke callback once with the closed provider and original error, retry `open()` once if true. |
| Error propagation               | Satisfied | `fn` throw closes with suppressed close errors and rethrows the callback error. Initial open failure closes; recovery/retry failure is terminal; `afterClose` still runs. No implicit retry. No `process.exit()`.                                            |
| No process exit side effects    | Satisfied | Helper never calls `process.exit`. Test `does not call process.exit`. `search.ts` has no `process.exit`.                                                                                                                                                     |
| Optional beforeOpen hook        | Satisfied | `beforeOpen` runs after creation and before `open()`. CLI search does not pass `beforeOpen`; that is allowed. `withProvider` forwards `beforeOpen` when present.                                                                                             |

Transient vs caller-owned (`run-graph-search.ts:587-591`):

```
if (input.provider !== undefined) {
  return executeWithProvider(input.provider)
}
return withOpenGraphProvider(ctx, executeWithProvider)
```

CLI `graph search` always supplies the provider opened by `withProvider` (`search.ts:286-303`), so file search runs on that opened provider and `runGraphSearch` does not close it. `withOpenGraphProvider` closes after the CLI callback returns.

The Code Graph page-size and line-index change does not alter this lifecycle.

## Discrepancies

None found against this spec on the current search path.

Notes that are not search-path breaks:

- `afterClose` runs after `provider.close()` is attempted, including when close fails. Spec: `afterClose` runs after the helper attempted close. Implementation matches.
- If `recoverOpenFailure` is set and the pre-recovery `close()` fails, the helper skips recovery and rethrows the original open error (`closeBeforeRecovery` returns false). Spec says close is attempted before optional recovery. Search CLI does not pass recovery.

## Test Coverage

| Requirement / scenario                                                                | Coverage                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Open before callback, close after                                                     | `packages/sdk/test/composition/with-open-graph-provider.spec.ts` — `opens before fn and closes after success` |
| `beforeOpen` ordering                                                                 | Same file — `invokes beforeOpen before open`                                                                  |
| Close after `fn` throw; original error preserved if close fails                       | Same file                                                                                                     |
| Open failure cleanup with/without `beforeOpen`; `afterClose`                          | Same file                                                                                                     |
| Recovery retry once; decline preserves original error; failed recovery/retry terminal | Same file                                                                                                     |
| No `process.exit`                                                                     | Same file                                                                                                     |
| CLI `withProvider` delegates here                                                     | `packages/cli/test/commands/graph-cli-context.spec.ts` — `withProvider delegates to withOpenGraphProvider`    |
| `runGraphSearch` transient open/close                                                 | `run-graph-search.spec.ts` — `opens and closes transient provider when provider is not passed`                |
| Caller-owned provider not closed                                                      | Same file — `does not close caller-owned open provider`                                                       |

## Missing Tests

- CLI `graph search` integration that the provider opened by `withProvider` is the same instance passed to `runGraphSearch`. Current search tests mock `withProvider` and invoke the callback with a mock provider; they assert `provider.search` was called, not lifecycle identity.
- CLI `graph search` does not assert that `runGraphSearch` left the provider open until `withProvider` finished (caller-owned path). SDK unit tests cover the SDK half.
- Search during `recoverOpenFailure` (CLI search does not pass recovery; optional).

Coverage of the helper itself is strong. Search-path wiring tests are thinner because CLI tests mock `withProvider`.

## Spec Dependency Chain

- Depends on `sdk:host-context` and `code-graph:composition`.
- `sdk:run-graph-search` depends on this spec for transient provider lifecycle.
- CLI graph commands depend on this spec through `withProvider`.
- Unchanged by this performance change.

## Summary counts

| Metric                    | Count |
| ------------------------- | ----- |
| Requirements in spec      | 4     |
| In scope for graph search | 4     |
| Satisfied                 | 4     |
| Partial                   | 0     |
| Out of scope              | 0     |
| Discrepancies             | 0     |
| Introduced by this change | 0     |

---

# Partial: core:config

## Requirements Summary

`specd.yaml` is the project configuration source: discovery/`--config`, workspaces and `codeRoot`, graph include/exclude/test/ignore/size settings, project-relative graph paths, derived `specdPath` directories, and startup validation. Many other sections (privacy, schema, plugins, context compilation, approvals, storage writers) are not used by graph search query execution.

Graph search uses:

| Requirement                           | Search usage                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Configured search loads `specd.yaml` via discovery or `--config`. `--config` remains a file entrypoint. `--path` is graph bootstrap, not a config file. The spec allows command families to define bootstrap without loading project config; `--config` still means forced-file bootstrap, never a repository root selector. |
| Workspaces                            | Path projection uses `config.projectRoot` and `workspaces[].codeRoot`. Bootstrap synthesizes one `default` workspace with `codeRoot` at the VCS root. `--workspace` filters by workspace name.                                                                                                                               |
| Workspace-level graph configuration   | Search does not re-read these keys. It consumes indexed `FileNode.category` (`source`/`test`/`ignored`) produced from those settings, then applies `--include-tests` / `--include-ignored` / `--all` / `--category`.                                                                                                         |
| Project-relative graph path semantics | Search results expose `projectRelativePath`. SDK `toProjectRelativePath` uses project root + workspace `codeRoot`. File and document hits currently copy the indexed field. Graph pattern keys themselves are index-time.                                                                                                    |
| Config path and derived directories   | Graph store location is derived from loaded config / bootstrap `projectRoot` (`.specd/graph` under the synthetic or real project root). Search opens that store through the provider; it does not invent a second config root.                                                                                               |
| Startup validation                    | Invalid config fails during `openSpecdHost` / `resolveCliContext` before provider search. Search maps context resolution failure to exit 1.                                                                                                                                                                                  |
| Project-level graph configuration     | Same as workspace graph config: categorization is an index-time product consumed at search time. `--files` searches persisted indexed content, not live files.                                                                                                                                                               |
| Graph file size limit                 | Determines which files were indexed and therefore searchable. Search itself does not apply `maxFileBytes`.                                                                                                                                                                                                                   |

Out of scope for this search-focused pass: Privacy settings, Environment variable overrides, Forced actor provider, Local config override, Cascade identity and removal model, Schema reference, Invalidation policy configuration, Workspace names and context patterns, Storage configuration, Named storage adapters, Template variables, Schema plugins, Schema overrides, Context spec selection, Context mode, Project context instructions, Approvals, Logging configuration, LLM optimization, Plugin declarations, Config writer port, Legacy configuration warnings.

## Implementation Status

| Requirement                           | Status                                                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config file location and format       | Satisfied for search                                                                 | `--config` → `resolveCliContext({ configPath })` → `openSpecdHost({ configPath })` → loader forced mode. No `--config`/`--path`: `resolveConfigPath()` then discovery via `openSpecdHost()`. `--path` bypasses discovery and builds bootstrap config from the VCS root. `--config` is never treated as a repository root. `--config` and `--path` together fail with `'--config and --path are mutually exclusive'`. |
| Workspaces                            | Satisfied                                                                            | `SpecdConfig.workspaces` is the projection source for `toProjectRelativePath`. Bootstrap config always includes `default` with `codeRoot: vcsRoot` (`bootstrap-graph-config.ts`). Search `--workspace` is forwarded to Code Graph.                                                                                                                                                                                   |
| Workspace-level graph configuration   | Satisfied as an index-time dependency                                                | Search filters on stored file category. Category flags do not re-walk gitignore or `graph.testPaths` at query time.                                                                                                                                                                                                                                                                                                  |
| Project-relative graph path semantics | Satisfied for symbol/config projection; file and document hits rely on indexed paths | `toProjectRelativePath` implements `relative(projectRoot, join(codeRoot, path))`. File results copy `item.file.projectRelativePath`. Document results copy `item.document.projectRelativePath`.                                                                                                                                                                                                                      |
| Config path and derived directories   | Satisfied indirectly                                                                 | Provider composition uses resolved config. Bootstrap sets `configPath` to `<projectRoot>/.specd/config`. Search does not load a second config file.                                                                                                                                                                                                                                                                  |
| Startup validation                    | Satisfied on the configured path                                                     | Loader/kernel construction happens before `withProvider`. Search catches context errors and exits 1.                                                                                                                                                                                                                                                                                                                 |
| Project-level graph configuration     | Satisfied as an index-time dependency                                                | `SearchCodeGraph.searchFiles` verifies candidates against `candidate.file.content ?? ''`. `search-code-graph.ts` has no `readFile` / `readFileSync`.                                                                                                                                                                                                                                                                 |
| Graph file size limit                 | Satisfied as an index-time dependency                                                | No search-time size check. Unindexed oversized files cannot appear in file search.                                                                                                                                                                                                                                                                                                                                   |

`--config` / `--path` bootstrap detail:

1. `search.ts` declares `--config <path>` (“path to specd.yaml”) and `--path <path>` (“repository root for bootstrap mode”).
2. Both together: `cliError('--config and --path are mutually exclusive')`. `resolveGraphCliContext` repeats the same check.
3. `--config` only: configured mode, forced file, kernel from `openSpecdHost`.
4. `--path` only: bootstrap mode, `createBootstrapGraphConfig({ projectRoot: vcsRoot, vcsRoot })`, `configFilePath: null`.
5. Neither: discover config; if none, bootstrap from `process.cwd()`.

The file-search change still uses persisted indexed content and UTF-16 offsets. It does not change how config is loaded or how workspace roots are interpreted.

## Discrepancies

1. **Query-time file/document path projection vs current workspace `codeRoot` (pre-existing observation)**
   - Spec: the project-relative path of a file is its path from the project root; for `<codeRoot>/<rel>` it is that path relative to the project root.
   - Search file/document projection copies the indexed `projectRelativePath`. If config `codeRoot` changed after indexing without reindex, those hits could disagree with a fresh projection. Symbol hits can still recompute when the indexed field is missing.
   - Possible readings: denormalized index field is the intended source of truth after ADR-0028; or `sdk:run-graph-search` still requires query-time config projection for files. This change’s design leaves query-time recomputation out of scope.
   - Not introduced by this change.

2. **Graph search bootstrap vs default discovery failure (authorized, pre-existing)**
   - Default `core:config` discovery exits with an error when no config is found before or at the VCS root.
   - The same requirement allows command families to define bootstrap without loading project config. Graph search uses that clause via `resolveGraphCliContext`. `--config` remains a file entrypoint. `--path` selects bootstrap explicitly.
   - This is authorized specialization, not a silent override of `--config` meaning.

No config-contract break was found from requesting 512-row FTS pages or from `LineIndex`.

## Test Coverage

| Requirement                                | Coverage                                                                                                                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--config` / `--path` forwarded            | `graph-search.spec.ts` — `passes explicit config and bootstrap paths to context resolution`                                                                                                                                             |
| `--config` forced vs discovery             | `graph-cli-context.spec.ts` — explicit config and discovered config resolve without bootstrap VCS validation                                                                                                                            |
| Bootstrap from `--path` / VCS root         | Same file — `creates bootstrap context with a resolved VCS root`                                                                                                                                                                        |
| Bootstrap outside VCS fails                | Same file — `rejects no-config bootstrap outside VCS`                                                                                                                                                                                   |
| Workspace path projection                  | `run-graph-search.spec.ts` — `projects canonical paths to projectRelativePath across symbols, files, and documents` (file/document mocks already contain `projectRelativePath`; symbol surfaces are recomputed from fixture `codeRoot`) |
| Category filters from indexed categories   | `graph-search.spec.ts` — `--category`, `--include-tests`, `--include-ignored`, `--all`                                                                                                                                                  |
| Persisted content, not live files          | `packages/code-graph/test/application/use-cases/search-code-graph.spec.ts` (file search uses store content)                                                                                                                             |
| Config loader discovery / `--config` rules | Core config tests exist project-wide; not re-executed in this read-only pass                                                                                                                                                            |

## Missing Tests

- `graph search --config` + `--path` together is rejected. Implementation checks this in `search.ts` and `resolveGraphCliContext`; `graph-search.spec.ts` has no mutual-exclusion assertion (impact/hotspots/stats tests do).
- File-result `projectRelativePath` recomputed from current `workspaces[].codeRoot` when the indexed field is absent or stale.
- Bootstrap `graph search` projects paths with synthetic `default` workspace `codeRoot` at the VCS root.
- Search after `codeRoot` change without reindex (documents whether indexed or live config wins).
- Configured search with invalid `specd.yaml` fails before provider open.
- Search `--workspace` against a non-default workspace `codeRoot` at the CLI integration level.
- `graph search --config` actually loads that file through `openSpecdHost` forced mode (current CLI test only asserts the path is forwarded to the mocked resolver).

## Spec Dependency Chain

- `core:config` depends on `core:vcs-adapter-port`, `default:_global/architecture`, `core:spec-id-format`.
- `sdk:host-context` uses config loading (`createDefaultConfigLoader`) and `SpecdConfig`.
- `sdk:run-graph-search` depends on `core:config` for project configuration and workspace code roots.
- CLI graph search depends on `core:config` for `--config` meaning, discovery, and bootstrap vs configured mode.
- File-search line endings do not depend on config keys; config still governs which files exist in the graph and how their paths are named.

## Summary counts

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

1. **Graph search still uses host context as specified.** Configured search loads config through `openSpecdHost`. Bootstrap search builds a synthetic `SpecdConfig` and a kernel through `createSdkContext`. `runGraphSearch` reads config through `ctx.kernel.project.getConfig.execute()` and never stores a duplicate config on `SdkHostContext`.

2. **Transient vs caller-owned provider is implemented and SDK-tested.** Omitting `input.provider` opens and closes through `withOpenGraphProvider`. CLI search opens the provider in `withProvider` and passes it as caller-owned, so the SDK does not close it. The CLI helper still closes after the callback.

3. **`--config` remains a file entrypoint; `--path` is bootstrap.** Mixed flags are rejected. `--config` does not select a repository root. No-config graph search uses the command-family bootstrap clause in `core:config`.

4. **No SDK host/provider or config implementation was changed by this performance work.** Remaining gaps are pre-existing: file/document `projectRelativePath` copied from the index, missing host-context fallback/negative tests, missing `createGraphHostContext` tests, and missing `graph search --config`+`--path` CLI assertion.

5. **Persisted-content rule still holds.** File search verifies FTS candidates against `FileNode.content` and does not read live files, which keeps search aligned with indexed graph configuration rather than the working tree.

## Aggregate counts (this partial)

| Spec                           | Requirements | In scope | Satisfied | Partial | Out of scope | Discrepancies / observations | Introduced by change |
| ------------------------------ | ------------ | -------- | --------- | ------- | ------------ | ---------------------------- | -------------------- |
| `sdk:host-context`             | 4            | 4        | 4         | 0       | 0            | 3                            | 0                    |
| `sdk:with-open-graph-provider` | 4            | 4        | 4         | 0       | 0            | 0                            | 0                    |
| `core:config`                  | 30           | 8        | 8         | 0       | 22           | 2                            | 0                    |
| **Total**                      | **38**       | **16**   | **16**    | **0**   | **22**       | **5**                        | **0**                |

Verdict for this partial: the current graph search implementation still satisfies the in-scope dependency contracts of these three specs after the file-search performance change. Host-context bootstrap, transient vs caller-owned providers, and `--config`/`--path` wiring remain intact. Remaining issues are pre-existing observations and test gaps, not regressions from line indexing or 512-row candidate pages.
