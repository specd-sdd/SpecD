# Partial audit: depth-1 CLI/SDK/core dependency specs

- Change: `graph-search-file-source-perf`
- Mode: change audit of **direct dependencies (depth 1)**, not the change specs themselves
- Graph: treated as current; no reindex
- Assigned specs loaded with `node packages/cli/dist/index.js specs show <specId> --format toon`
- Change specs loaded with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format toon`
- Change specs consulted for contradictions: `cli:graph-search`, `sdk:run-graph-search`, `cli:graph-cli-context`, `cli:entrypoint` (`no-op`), `core:config`
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both interpretations.

Assigned specs in this batch:

1. `sdk:host-context`
2. `sdk:with-open-graph-provider`
3. `sdk:composition`
4. `cli:host-context`
5. `core:vcs-adapter-port`
6. `core:spec-id-format`

Audit focus applied: CLI graph-search host/provider wiring, structured errors, SDK graph-search projection (`projectRelativePath` on surfaces), `configPath` / graph storage, change-spec consistency, and tests for requirements the change could have disturbed.

---

# Spec: sdk:host-context

## Requirements Summary

1. **SdkHostContext shape** — readonly `{ kernel, createGraphProvider }`. No duplicate `SpecdConfig` on the context. Config reads go through `kernel.project.getConfig.execute()`. `createGraphProvider` is synchronous and returns a fresh `CodeGraphProvider` on every call.
2. **createSdkContext** — `createSdkContext(config, options?)` awaits `createKernel(config, options?.kernel)` and returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config, options?.graph) }`. Factory closes over the same `config` instance. Omitted `options.graph` preserves default code-graph composition. `SdkContextOptions` is SDK-owned (`kernel?`, `graph?`).
3. **openSpecdHost** — reject mixed `configPath` + `startDir`; load via `createDefaultConfigLoader` (forced `configPath`, discovery `startDir`, else `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }` with warnings remaining on `config.warnings`. Optional `allowBootstrapFallback` (default false) may synthesize a graph-capable config from the VCS root when discovery finds no config; must not fall back for explicit `configPath`; must preserve the normal error when no VCS root exists.
4. **Config mutation boundary** — host bootstrap must not write config files. `initProject` / `addPlugin` / `removePlugin` stay on `createConfigWriter()`.

## Implementation Status

**partial** (core SDK implementation matches; CLI graph-search wiring reuses the shape with extra host construction)

Evidence:

- `SdkHostContext` is `{ kernel, createGraphProvider }` in `packages/sdk/src/composition/host-context.ts` (lines 20–25). No `config` field.
- `createSdkContext` awaits `createKernel(config, options?.kernel)` and closes `createGraphProvider` over the same `config` and `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs with a generic `Error` before loader creation (lines 101–103), maps forced/discovery modes (lines 106–112), returns `configFilePath` from `loader.resolvePath()` (lines 115–116, 131–135), and keeps warnings on `config`.
- Bootstrap fallback: only when `configPath` is absent, `allowBootstrapFallback === true`, and the load error is `ConfigNotFoundError`; then `createVcsAdapter(startDir)` + `rootDir()` + `createBootstrapGraphConfig` (lines 117–128).
- Host context has no write methods. CLI writers live on `createConfigWriter()` (`packages/cli/src/commands/project/init.ts`, plugin install/uninstall).
- Graph search reads config through the kernel: `runGraphSearch` does `ctx.kernel.project.getConfig.execute()` (`packages/sdk/src/orchestration/run-graph-search.ts` line 217).
- CLI graph search builds a second `SdkHostContext` via `createGraphHostContext` (`packages/cli/src/commands/graph/search.ts` lines 287–319; `packages/cli/src/commands/graph/host-context.ts` lines 20–26). With a resolved kernel it returns `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }` without calling `createSdkContext`. Without a kernel it calls `createSdkContext(config, { kernel: buildCliKernelOptions() })`.
- `withProvider` independently builds another host context (`packages/cli/src/commands/graph/with-provider.ts` lines 35–39) to open the provider that search then passes into `runGraphSearch`.
- Provider storage: `createCodeGraphProvider(SpecdConfig)` uses `config.configPath` as `storagePath` (`packages/code-graph/src/composition/create-code-graph-provider.ts` lines 45–59). SQLite then uses `join(storagePath, 'graph')` (`packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts` lines 432–433). Bootstrap synthetic config sets `configPath` to `<projectRoot>/.specd/config` (`packages/code-graph/src/application/services/bootstrap-graph-config.ts` lines 20–23). This matches merged `core:config` `{configPath}/graph`.

## Discrepancies

### D1. CLI graph search constructs `SdkHostContext` outside `createSdkContext` when a kernel already exists

- **Spec interpretation:** `sdk:host-context` defines `createSdkContext` as the factory that binds kernel and provider factory to one config. Config reads must go through the kernel. The context must not store a duplicate config.
- **Code interpretation:** `createGraphHostContext` reuses the already-resolved kernel and closes `createGraphProvider` over the CLI-held `config` object (`host-context.ts` lines 24–25). `runGraphSearch` then reads config from `kernel.project.getConfig.execute()`, not from that closed-over object.
- **Why it matters for this change:** search now depends on kernel config for surface/`projectRelativePath` projection. If the CLI `config` and `kernel.project.getConfig` ever diverged, provider storage (`config.configPath`) and projection (`kernel` config) could disagree.
- **Evidence they currently match in search:** `resolveGraphCliContext` returns the same `config`/`kernel` pair from `resolveCliContext` in configured mode; search passes both into `createGraphHostContext` and `withProvider`.
- **Possible spec drift:** the spec could allow hosts to assemble `SdkHostContext` as long as the shape and same-config binding hold.
- **Possible implementation bug:** graph search could call `createSdkContext` / `openSpecdHost` instead of hand-building the context, or `createGraphProvider` could read config from the kernel.

### D2. Graph search opens the provider on one host context and searches on another

- **Spec interpretation:** one host context owns kernel + provider factory for a bootstrap. `sdk:run-graph-search` allows a caller-owned open provider.
- **Code interpretation:** `withProvider` creates context A and opens a provider; the search callback creates context B and calls `runGraphSearch(B, { provider })`. In bootstrap mode (`kernel === null`) this constructs two kernels (`with-provider.ts` + `search.ts` line 300).
- **Possible spec drift:** change spec `cli:graph-cli-context` requires `withProvider` to build `SdkHostContext`; `cli:graph-search` requires delegation to `runGraphSearch`. Neither forbids two contexts if the provider is caller-owned.
- **Possible implementation bug:** bootstrap search may project paths with a second kernel/config snapshot. Configured mode reuses the same kernel, so projection still uses the resolved kernel config.

### D3. Mixed `configPath`/`startDir` rejection is a generic `Error`

- **Spec interpretation:** `openSpecdHost` SHALL reject mixed inputs. The spec does not require a `SpecdError` subclass.
- **Code interpretation:** `throw new Error('openSpecdHost accepts either configPath or startDir, but never both')`.
- **CLI impact:** graph search never calls `openSpecdHost` with both fields; it uses `resolveGraphCliContext`. Structured CLI errors for mixed `--config`/`--path` are handled in the CLI (`search.ts` lines 244–246, `resolve-graph-cli-context.ts` lines 39–41).
- **Possible spec drift:** SDK host-context could stay untyped for this programmer error.
- **Possible implementation bug:** if a host forwarded mixed inputs, CLI `handleError` would treat this as a generic system error (exit 3, no structured stdout) because it is not `SpecdError`-like (`packages/cli/src/handle-error.ts` lines 188–241).

### D4. Change spec `core:config` graph storage vs host provider factory

- **Change spec:** merged `core:config` now names `{configPath}/graph` as the graph persistence root (delta from `{specdPath}/graph`).
- **Code:** provider factory uses `config.configPath` as storage root; SQLite joins `graph/`. Bootstrap config sets `configPath` to `.specd/config`.
- **Consistency:** host-context’s `createGraphProvider(config)` is compatible with the merged storage rule. No contradiction with `sdk:host-context`.
- **Residual risk:** any leftover `{specdPath}/graph` consumer would miss the store. This batch did not find such a consumer on the search open path.

## Test Coverage

| Requirement                                                                          | Tests                                                                                              | Notes                                                                                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| SdkHostContext shape                                                                 | `packages/sdk/test/composition/host-context.spec.ts`                                               | Checks `kernel` and `createGraphProvider`. Does not assert absence of a top-level `config` on `createSdkContext` result. |
| createSdkContext same config / fresh providers / graph options                       | same file, lines 46–68                                                                             | Covers verify scenarios for same config and new instances.                                                               |
| createSdkContext awaits kernel                                                       | implicit via `async` tests                                                                         | No dedicated “must await” assertion.                                                                                     |
| openSpecdHost discovery / startDir / forced path / mixed inputs / options / warnings | same file, lines 71–153                                                                            | Matches most verify scenarios.                                                                                           |
| allowBootstrapFallback synthesizes host                                              | same file, lines 155–177                                                                           | Happy path only.                                                                                                         |
| Config mutation boundary                                                             | none dedicated                                                                                     | Implementation inspection only.                                                                                          |
| Graph search uses kernel config                                                      | `packages/sdk/test/orchestration/run-graph-search.spec.ts` `createSearchHost` supplies `getConfig` | Projection tests assume kernel config is present.                                                                        |
| CLI `createGraphHostContext`                                                         | no dedicated test file                                                                             | Graph-search tests mock `withProvider` but still call real `createGraphHostContext` + `runGraphSearch`.                  |

## Missing Tests

- `createSdkContext` result has no top-level `config` field.
- `openSpecdHost({ configPath, allowBootstrapFallback: true })` never synthesizes a fallback when the explicit file fails.
- `openSpecdHost({ allowBootstrapFallback: true })` when discovery fails and `rootDir()` throws (no VCS).
- `configFilePath` is `null` when the loader cannot locate a file outside fallback.
- Host context type/runtime object has no `initProject` / `addPlugin` / `removePlugin`.
- CLI `createGraphHostContext` reuses the resolved kernel and does not create a second configured kernel.
- Bootstrap graph search does not create two kernels / two configs (or documents that it does).
- Graph search `--format json` host-context construction failure through the real `withProvider` path (current search tests mock `withProvider`).

## Spec Dependency Chain

- `sdk:composition` — package placement and export surface
- `core:kernel` — `Kernel` / `createKernel`
- `core:composition` — `createDefaultConfigLoader`
- `code-graph:composition` — `CodeGraphCompositionOptions` / `createCodeGraphProvider`

Change specs that consume this dependency:

- `sdk:run-graph-search` depends on `sdk:host-context` and reads config via `ctx.kernel.project.getConfig.execute()` — consistent with this spec.
- `cli:graph-cli-context` builds `SdkHostContext` for `withProvider` — consistent with the shape, with the CLI-side assembly noted in D1/D2.

## Summary counts

- Requirements: 4
- Implemented: 3
- Partial: 1 (`openSpecdHost` / CLI host assembly around graph search)
- Missing: 0
- Discrepancies: 4
- Missing-test items: 8

---

# Spec: sdk:with-open-graph-provider

## Requirements Summary

1. **withOpenGraphProvider signature** — create provider, optional `beforeOpen`, parameterless `open()`, run callback, close, then `afterClose`. Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then callback; if true, retry `open()` exactly once; false preserves the original error; no second recovery on retry failure.
2. **Error propagation** — callback throw still attempts close without masking the original error. Initial open failure closes before optional recovery. Recovery/retry failure is terminal; `afterClose` still runs. No implicit retry, no swallowed non-recoverable errors, no `process.exit()`.
3. **No process exit side effects** — SDK helper must not call `process.exit()`.
4. **Optional beforeOpen hook** — `beforeOpen` after creation and before `open()`; `afterClose` after close attempt on success, callback throw, or open failure after `beforeOpen`. Hooks must not change the provider contract.

## Implementation Status

**implemented**

Evidence:

- `packages/sdk/src/composition/with-open-graph-provider.ts` implements create → `beforeOpen` → `open()` → `fn` → `close` → `afterClose` (lines 22–103).
- Recovery path: `closeBeforeRecovery()` then `recoverOpenFailure`; retry `open()` once; declined recovery rethrows the original open error (lines 67–92).
- Callback errors call `close(true)` so close failures do not mask the callback error (lines 97–100).
- No `process.exit` in the helper.
- CLI `withProvider` delegates to `withOpenGraphProvider` and routes failures through `handleError` (`with-provider.ts` lines 35–42).
- Graph search: `withProvider` opens the provider; `runGraphSearch` receives that open provider and therefore does **not** call `withOpenGraphProvider` again (`run-graph-search.ts` lines 587–591). When `input.provider` is omitted, `runGraphSearch` uses `withOpenGraphProvider`.

## Discrepancies

### D1. Graph search bypasses the SDK helper for lifecycle because the CLI already opened the provider

- **Spec interpretation:** `sdk:with-open-graph-provider` is the shared open/close helper. `sdk:run-graph-search` (change spec) says: omit provider → transient `withOpenGraphProvider`; supplied provider → query it directly and do not close it.
- **Code interpretation:** CLI search always supplies the `withProvider`-opened instance, so search itself does not open/close. Lifecycle remains on the CLI/`withProvider` path.
- **Consistency:** this matches the change spec and does not violate this helper spec. The helper remains the CLI’s open/close mechanism via `withProvider`.

### D2. `withProvider` reports host-context construction failures through `handleError`

- **Change spec `cli:graph-cli-context`:** fatal reporting before provider open includes SDK host-context construction failures; JSON/TOON must emit structured errors.
- **Code:** `withProvider` wraps `createGraphHostContext` and `withOpenGraphProvider` in try/catch → `handleError` (`with-provider.ts` lines 35–42).
- **Structured-output caveat:** `handleError` emits structured stdout only for `SpecdError`-like errors. A generic `Error` from kernel construction becomes `fatal:` on stderr, exit 3, with no JSON/TOON stdout (`handle-error.ts` lines 236–241).
- **Test evidence:** `packages/cli/test/commands/graph-cli-context.spec.ts` lines 51–74 mocks `createSdkContext` rejection with a `specd: true` object, so it proves structured output for typed failures, not for generic construction errors.
- **Possible spec drift:** change verify scenario may assume construction failures are typed.
- **Possible implementation bug:** untyped host-context failures would not satisfy structured JSON/TOON output.

### D3. Recovery close failure skips the recovery callback

- **Spec interpretation:** after initial open failure, the helper MUST first attempt `provider.close()`, then invoke `recoverOpenFailure`.
- **Code interpretation:** if `closeBeforeRecovery()` returns false, recovery is skipped and `close(true)` runs again (`with-open-graph-provider.ts` lines 68–70).
- **Possible spec drift:** “attempt close” could allow skipping recovery when close fails.
- **Possible implementation bug:** a close failure during recovery prep never gives the host a chance to repair.

## Test Coverage

`packages/sdk/test/composition/with-open-graph-provider.spec.ts` covers:

- open before callback, close after success
- `afterClose` ordering and once-only behaviour
- callback error preserved when close fails
- `beforeOpen` ordering
- open failure cleanup with and without `beforeOpen`, including `afterClose`
- recover + single retry
- declined recovery preserves original error
- recovery throw and retry-open failure remain terminal; `afterClose` after final cleanup
- no `process.exit`

CLI: `graph-cli-context.spec.ts` covers `withProvider` delegation and structured JSON for a typed host-context construction failure. Graph-search tests cover provider-open / `GRAPH_BUSY` / `GRAPH_PROVIDER_STALE` exit 3, but mock `withProvider`.

## Missing Tests

- Declined recovery still runs `afterClose`.
- Recovery skipped when the pre-recovery close fails.
- Real (unmocked) graph-search `withProvider` path for host-context construction failure with `--format json|toon`.
- Generic (non-`SpecdError`) host-context construction failure structured output.

## Spec Dependency Chain

- `sdk:host-context` — `SdkHostContext` and `createGraphProvider`
- `code-graph:composition` — `CodeGraphProvider` lifecycle

Change specs:

- `sdk:run-graph-search` uses this helper only when the caller does not supply a provider — consistent.
- `cli:graph-cli-context` requires `withProvider` to delegate here — implemented.

## Summary counts

- Requirements: 4
- Implemented: 4
- Partial: 0
- Missing: 0
- Discrepancies: 3
- Missing-test items: 4

---

# Spec: sdk:composition

## Requirements Summary

1. **Package identity and dependencies** — `@specd/sdk` at `packages/sdk/`; runtime deps limited to `@specd/core` and `@specd/code-graph`.
2. **Layer structure** — may contain `composition/`, `orchestration/`, `presentation/`, `shared/`, narrow `domain/`. No public `shared/` subpath. Root publishes `dist` from `src/index.ts`.
3. **Public barrel exports** — curated explicit exports; no `export * from '@specd/core'`; no infrastructure adapters. Listed composition/orchestration/presentation/core/code-graph symbols. Must not restore removed metadata mutation APIs.
4. **Public barrel exports for host adapters** — isolated worker, health, result types, fingerprint helpers, `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, etc. Must not export lock/IPC internals. Hosts import from SDK.
5. **Import policy** — CLI/MCP depend on `@specd/sdk` only among platform packages. Core-only packages may import core. Custom storage may use ports/extensions.
6. **Version constant** — `SDK_VERSION` matches `package.json`.
7. **Implementation review public orchestration** — export `buildImplementationReview` and related types.

## Implementation Status

**partial**

Evidence:

- `packages/sdk/package.json` runtime deps are only `@specd/core` and `@specd/code-graph`. Exports `.`, `./ports`, `./extensions`.
- Source tree has `composition/`, `orchestration/`, `presentation/`, `shared/`, `domain/errors/`. No `infrastructure/`.
- `src/index.ts` uses explicit exports; barrel test asserts no `export * from '@specd/core'`.
- `runGraphSearch` and projection types are exported (`index.ts` lines 17–49). CLI graph search imports `runGraphSearch` from `@specd/sdk` (`search.ts` lines 2–8).
- CLI `package.json` lists `@specd/sdk` and not `@specd/core` / `@specd/code-graph`. CLI source imports of those packages were not found.
- `SDK_VERSION` is read from package.json (`index.ts` line 199).
- `createBootstrapGraphConfig` is re-exported (line 90). `normalizeFileSelectorPath` is **not** present in `packages/sdk/src`.
- Lock helpers are absent from the barrel (barrel test).

## Discrepancies

### D1. `sdk:composition` public barrel list omits `runGraphSearch`

- **Spec interpretation:** `src/index.ts` SHALL export the listed orchestration symbols: `buildProjectStatusSnapshot`, `runIndexProjectGraph`, and their types. `runGraphSearch` is not named.
- **Code interpretation:** the barrel exports `runGraphSearch` and its result types; CLI graph search depends on that export. Barrel tests assert `runGraphSearch` is a function.
- **Change consistency:** `cli:graph-search` requires delegation to `sdk:run-graph-search`. That only works if the SDK barrel exports `runGraphSearch`.
- **Possible spec drift:** composition spec is stale relative to existing graph orchestration exports (`runGraphSearch`, `runGraphHotspots`, `runGraphImpact`, `runGraphWhy`, `toProjectRelativePath`).
- **Possible implementation issue:** exporting extra symbols is allowed if the list is a minimum, but the spec says `src/index.ts` SHALL export explicitly the listed set. Extra curated exports are common; the missing listing is still a spec/code mismatch.

### D2. Spec requires `normalizeFileSelectorPath` on the SDK barrel; implementation does not export it

- **Spec interpretation:** host-adapter exports SHALL include `normalizeFileSelectorPath` and `createBootstrapGraphConfig`. Hosts MUST import curated symbols from `@specd/sdk`.
- **Code interpretation:** `createBootstrapGraphConfig` is exported. `normalizeFileSelectorPath` exists in code-graph (`resolve-graph-selector.ts`) and is not re-exported by SDK. No SDK test mentions it.
- **Change relevance:** graph search `--file` selectors are forwarded to Code Graph through `runGraphSearch`; CLI does not call `normalizeFileSelectorPath` directly. The missing export is a standing composition gap, not introduced by this change’s search path.
- **Possible spec drift:** hosts may be expected to use higher-level search/impact APIs instead.
- **Possible implementation bug:** composition spec is unmet.

### D3. File/document `projectRelativePath` is copied from the store, not recomputed in SDK projection

- **Change spec `sdk:run-graph-search`:** project canonical graph locations to `projectRelativePath` using project configuration from the kernel.
- **Code:** symbol surfaces/hits/declarations use `toProjectRelativePath(config, …)` or stored hit/declaration paths. File and document results assign `item.file.projectRelativePath` / `item.document.projectRelativePath` directly (`run-graph-search.ts` lines 374–377, 405–408) with no config fallback.
- **Host-context interaction:** kernel config is still loaded, but file/document projection does not use it.
- **Possible spec drift:** indexed `projectRelativePath` is already project-relative, so copying is sufficient.
- **Possible implementation bug:** if the store field is empty or stale, SDK search would not repair it from config, unlike symbol surfaces.

This is primarily a change-spec vs code issue, recorded here because this batch was asked to check SDK graph-search projection against host/composition wiring.

## Test Coverage

- `packages/sdk/test/barrel.spec.ts` — version, bootstrap/orchestration exports including `runGraphSearch`, core re-exports, worker/lock exclusion, ports/extensions, no infrastructure classes.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts` — projection of `projectRelativePath` on logical target, declarations, public bindings, hits, files, documents; no `configRelativePath`.
- CLI `graph-search.spec.ts` — detailed JSON includes `matchedPublicBindings[].projectRelativePath` and hit/file `projectRelativePath`.
- No test asserts CLI `package.json` SDK-only platform dependency (inspection only).
- No test asserts `normalizeFileSelectorPath` SDK export.

## Missing Tests

- SDK barrel exports `normalizeFileSelectorPath` (currently would fail).
- Composition spec vs actual graph orchestration export list.
- CLI/MCP package.json platform-dependency boundary as an automated test.
- File/document projection fallback when store `projectRelativePath` is missing.
- CLI detailed JSON asserts `logicalTarget.projectRelativePath` (current detailed JSON test checks bindings and hits, not the logical-target field).

## Spec Dependency Chain

- `default:_global/architecture`
- `core:composition`
- `code-graph:composition`
- `cli:host-context`
- `sdk:context-markdown`
- `sdk:build-implementation-review`
- `code-graph:isolated-index-worker`

Change specs: `cli:graph-cli-context` requires graph commands to import platform symbols from `@specd/sdk` — CLI search does. `sdk:run-graph-search` is the orchestration the CLI imports; composition spec lag is D1.

## Summary counts

- Requirements: 7
- Implemented: 5
- Partial: 2 (public barrel completeness; host-adapter export `normalizeFileSelectorPath`)
- Missing: 0
- Discrepancies: 3
- Missing-test items: 5

---

# Spec: cli:host-context

## Requirements Summary

1. **resolveCliContext delegates to openSpecdHost** — in `packages/cli/src/helpers/cli-context.ts`, call `openSpecdHost` with optional `configPath` and CLI kernel options (argv verbosity, console destination, optional `onLog`). Return `{ config, configFilePath, kernel }`. Warnings come from `config.warnings`, emitted at most once, not from a top-level host `warnings` field.
2. **CLI kernel options preservation** — verbosity log levels, TTY-aware console format, optional `onLog` stay in CLI and pass through `openSpecdHost`.
3. **Host bootstrap entry point** — CLI handlers/helpers (except tests) obtain host context through `resolveCliContext` or `openSpecdHost`.
4. **CLI package runtime dependencies** — `@specd/sdk` is the sole direct specd platform dependency. Core/code-graph symbols used by CLI must be imported from SDK re-exports.

## Implementation Status

**partial**

Evidence:

- `resolveCliContext` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions` (`cli-context.ts` lines 89–109). Returns `{ config, configFilePath, kernel }`.
- Warnings read from `host.config.warnings` and printed once each (lines 100–104).
- `buildCliKernelOptions` maps `-v`/`-vv`/`--verbose` to debug/trace, TTY pretty vs json, optional callback destination (lines 49–75).
- Graph search configured mode: `resolveGraphCliContext` → `resolveCliContext` (`resolve-graph-cli-context.ts` lines 47–69). Explicit `--config` and discovered config both go through `resolveCliContext`.
- Graph search bootstrap (`--path` or no config): `createBootstrapContext` uses `createVcsAdapter` + `createBootstrapGraphConfig` and does **not** call `resolveCliContext` or `openSpecdHost` (lines 82–93). Kernel is `null`. Later `createGraphHostContext` calls `createSdkContext`.
- CLI source imports platform symbols from `@specd/sdk`. `packages/cli/package.json` has `@specd/sdk` and no `@specd/core` / `@specd/code-graph`.
- Graph search context failures: typed errors go to `handleError`; untyped errors become `cliError(..., exit 1)` (`search.ts` lines 276–285). `ConfigNotFoundError` is a `SpecdError` (`config-not-found-error.ts`), so missing config is structured. Bootstrap VCS failure is `CliValidationError` (`resolve-graph-cli-context.ts` lines 102–111).

## Discrepancies

### D1. Graph bootstrap does not use `resolveCliContext` or `openSpecdHost`

- **Spec interpretation:** CLI handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
- **Code interpretation:** graph commands use `resolveGraphCliContext`. Configured mode delegates to `resolveCliContext`. Bootstrap mode synthesizes config locally and later uses `createSdkContext`.
- **Change spec `cli:graph-cli-context`:** configured mode MUST use `resolveCliContext` / `openSpecdHost`; bootstrap mode requires a VCS root and synthetic workspace. That change spec authorizes a graph-specific bootstrap path.
- **Possible spec drift:** `cli:host-context` is the steady-state configured bootstrap; graph bootstrap is a documented exception in `cli:graph-cli-context`.
- **Possible implementation bug:** graph bootstrap bypasses the host-context entry required by this spec.

### D2. `resolveCliContext` does not pass `startDir` or `allowBootstrapFallback`

- **Spec interpretation:** this spec only requires `configPath` and kernel options. Discovery defaults to cwd inside `openSpecdHost`.
- **Code interpretation:** matches this spec. Graph discovery uses `resolveConfigPath()` first, then `resolveCliContext()` without `configPath` (`resolve-graph-cli-context.ts` lines 59–69).
- **No contradiction** with `sdk:host-context` discovery-from-cwd.

### D3. Graph search structured errors vs generic host failures

- **Change/entrypoint expectation:** JSON/TOON errors are structured on stdout for typed errors.
- **Code:** search wraps untyped context errors as `CLI_ERROR` exit 1 via `cliError`, which does emit structured stdout for json/toon. `withProvider` uses `handleError`, which does **not** emit structured stdout for generic errors.
- **Possible spec drift:** host-context spec does not define error formatting; entrypoint/graph-cli-context do.
- **Possible implementation bug:** the same class of bootstrap failure can be exit 1 structured (search catch) or exit 3 unstructured (`withProvider`/`handleError`) depending on where it is thrown.

## Test Coverage

- `packages/cli/test/helpers/cli-context.spec.ts` — `-vv` → trace; warning emission once; return shape; empty warnings; node_modules paths.
- `packages/cli/test/commands/graph-cli-context.spec.ts` — configured `--config` and discovered config outside VCS call `resolveCliContext`; bootstrap uses VCS root; no-config outside VCS fails.
- `packages/cli/test/commands/graph-search.spec.ts` — passes `--config` / `--path` into `resolveGraphCliContext` (mocked). Does not exercise real `resolveCliContext`.
- No `onLog` test in `cli-context.spec.ts`.
- No automated package.json dependency-boundary test found.

## Missing Tests

- `resolveCliContext({ configPath })` forwards `configPath` to `openSpecdHost`.
- `resolveCliContext({ onLog })` wires the callback destination and receives kernel logs.
- Graph search end-to-end configured bootstrap through real `resolveCliContext` / `openSpecdHost` (current tests mock context resolution).
- Graph search `--format json` structured error for missing config / bootstrap validation.
- CLI package.json SDK-only platform dependency.

## Spec Dependency Chain

- `cli:entrypoint` — config discovery consumed by host bootstrap
- `sdk:host-context` — `openSpecdHost` / `SdkHostContext`
- `sdk:composition` — SDK boundary

Change specs: `cli:graph-cli-context` depends on this spec and is the graph-command specialization. `cli:graph-search` uses that shared graph context. `cli:entrypoint` preview is `no-op` for this change.

## Summary counts

- Requirements: 4
- Implemented: 3
- Partial: 1 (host bootstrap entry vs graph bootstrap)
- Missing: 0
- Discrepancies: 3
- Missing-test items: 5

---

# Spec: core:vcs-adapter-port

## Requirements Summary

1. **rootDir** — absolute repository root; throws if cwd is not in a VCS repo.
2. **branch** — current branch; detached/unknown returns `"HEAD"` (git) or equivalent; must not throw.
3. **isClean** — boolean working-tree cleanliness.
4. **ref** — short revision or `null`; must not encode dirty state; must not throw when VCS unavailable or no commits.
5. **refAt** — revision at/before ISO timestamp, or `null`; must not throw for no-data cases.
6. **show** — file content at revision, or `null`; must not throw for missing revision/path.
7. **modifiedFiles** — normalized repo-relative changed paths; empty array not `null`; backend failures reject.
8. **Abstract class base** — abstract class with protected `cwd`.
9. **Public port export** — `VcsAdapter` exported from `@specd/core` public API.
10. **Null fallback** — `NullVcsAdapter` contract (`rootDir` throws, `branch` `"none"`, `isClean` true, `ref`/`refAt`/`show` null, `modifiedFiles` `[]`, identity unknown/null).
11. **identity** — `VcsIdentity` with name/email/provider.
12. **static detect** — default returns `null`; subclasses override.
13. **Constraints** — async methods; `null` for no-data; implementations under `infrastructure/<vcs>/`.

## Implementation Status

**implemented** (no change-driven regression found on the search/host path)

Evidence:

- Port is an abstract class with protected `cwd` (`packages/core/src/application/ports/vcs-adapter.ts`).
- Public export: `packages/core/src/public.ts` line 55.
- `NullVcsAdapter` matches the documented contract (`packages/core/src/infrastructure/null/vcs-adapter.ts`).
- `GitVcsAdapter.rootDir()` returns a normalized absolute root (`git/vcs-adapter.ts` lines 42–44).
- `createVcsAdapter` probes providers and falls back to `NullVcsAdapter` (`composition/vcs-adapter.ts`).
- Host/search usage:
  - `openSpecdHost` fallback: `createVcsAdapter(startDir)` then `rootDir()` (`host-context.ts` lines 125–127).
  - Graph bootstrap: `createVcsAdapter` + `rootDir()`; failure becomes `CliValidationError` (`resolve-graph-cli-context.ts` lines 102–111).
  - Configured graph mode does **not** require VCS; `vcsRoot` is `null` (`resolve-graph-cli-context.ts` lines 54–56, 66–68), matching change spec `cli:graph-cli-context`.
- Code-graph provider still constructs `VcsRepositoryRootSource(createVcsAdapter)` (`create-code-graph-provider.ts` line 80).

This change’s specs do not alter the VCS port. `core:config` still depends on the adapter for discovery bounding.

## Discrepancies

### D1. `openSpecdHost` fallback calls `rootDir()` on whatever `createVcsAdapter` returns

- **Spec interpretation:** `rootDir()` throws when not in a repository. `createVcsAdapter` returns `NullVcsAdapter` rather than throwing when no VCS is detected.
- **Code interpretation:** fallback therefore surfaces `NullVcsAdapter`’s `"no VCS detected"` throw. Host-context requires preserving the normal error when no VCS root can be resolved.
- **Possible spec drift:** “normal error” means the VCS `rootDir` error, not `ConfigNotFoundError`.
- **Possible implementation bug:** callers expecting `ConfigNotFoundError` after failed discovery-with-fallback would see a VCS error instead. Graph CLI bootstrap wraps any `rootDir` failure as `CliValidationError`.

### D2. Configured graph commands set `vcsRoot: null` without calling the adapter

- **Change spec:** configured mode must not require a VCS repository; VCS root may be absent.
- **Port spec:** does not require every command to call `rootDir()`.
- **Consistency:** no contradiction. Provider health may later observe unavailable VCS data.

No evidence this change modified VCS adapters.

## Test Coverage

- `packages/core/test/infrastructure/null/vcs-adapter.spec.ts` — `rootDir`, `branch`, `isClean`, `ref`, `show`, `identity`. **Missing `refAt` and `modifiedFiles`.**
- `packages/core/test/infrastructure/git/vcs-adapter.spec.ts` — root caching/normalization and other git behaviours.
- hg/svn adapter tests exist.
- `packages/core/test/composition/vcs-adapter.spec.ts` — base `detect` returns null; git detection; external provider order.
- `graph-cli-context.spec.ts` — bootstrap uses VCS root; configured mode outside VCS does not call `createVcsAdapter`.
- `host-context.spec.ts` — fallback calls `createVcsAdapter` and `rootDir`.

## Missing Tests

- `NullVcsAdapter.refAt` returns `null`.
- `NullVcsAdapter.modifiedFiles` returns `[]`.
- `openSpecdHost` fallback when `rootDir()` throws.
- Public `@specd/core` import of `VcsAdapter` as a runtime value (export exists; no dedicated consumer test found in this pass).

## Spec Dependency Chain

- `default:_global/architecture`
- `core:vcs-adapter` — factory selecting the concrete implementation

Change specs: `core:config` depends on this port. Graph bootstrap in `cli:graph-cli-context` uses VCS root resolution. No change-spec text contradicts the port contract.

## Summary counts

- Requirements: 13
- Implemented: 13
- Partial: 0
- Missing: 0
- Discrepancies: 2 (usage/error-surface, not port breakage)
- Missing-test items: 4

---

# Spec: core:spec-id-format

## Requirements Summary

1. **Canonical format** — `workspace:capabilityPath`.
2. **Bare path shorthand** — no colon means `default` workspace at input boundaries; contextual bare paths need explicit `defaultWorkspace`.
3. **Unknown workspace rejection** — `WorkspaceNotFoundError` when a workspace set is supplied.
4. **Parsing rules** — `parseSpecId` steps; no slash workspace detection.
5. **Windows device names** — reserved capability segments rejected.
6. **Normalization** — boundary functions qualify bare paths.
7. **Workspace name rule** — `isValidWorkspaceName` / `^[a-z][a-z0-9-]+$`.
8. **Capability path segment rule** — shared segment validator.
9. **Syntax validation** — `InvalidSpecIdError`; reject empty, colon-edge, uppercase, backslash, etc.
10. **Single validator** — one domain `parseSpecId`, no I/O.
11. **Use cases validate and normalize** — adapters pass raw strings and do not qualify IDs for display.
12. **Patterns and schema references** — dedicated parsers, not `parseSpecId`.
13. **Persisted IDs fully qualified**.
14. **specDependsOn format** — fully qualified IDs in the change manifest.

## Implementation Status

**implemented** (no change-driven regression found)

Evidence:

- `parseSpecId` lives in `packages/core/src/domain/services/parse-spec-id.ts` and uses shared `isValidWorkspaceName` / `isValidCapabilitySegment`.
- `WorkspaceNotFoundError` application module re-exports the domain class (`application/errors/workspace-not-found-error.ts`).
- `ConfigLoader` uses `isValidWorkspaceName` (`config-loader.ts` line 391).
- CLI `project init` uses `isValidWorkspaceName` from `@specd/sdk` (`project/init.ts`).
- CLI source has no `parseSpecId` / qualify helper. SDK source except `core-reexports.ts` has no `parseSpecId`.
- Graph search prints `specId` from SDK/use-case results (`search.ts` lines 433–434; compact views keep `specId`). SDK search copies `item.spec.specId` (`run-graph-search.ts` lines 390–392).
- SDK `splitWorkspaceIdentity` splits graph paths on the first colon (`project-relative-path.ts` lines 32–37). That is graph-path grammar (`workspace:relPath`), not spec-ID parsing. Drive-letter paths are excluded.

Change specs:

- `core:config` still requires workspace names and prefixes to follow this spec; preview only changed graph storage path wording and a markdown emphasis character.
- `cli:graph-search` / `sdk:run-graph-search` keep `specId` on spec results and do not ask the CLI to qualify IDs.

## Discrepancies

### D1. Graph path splitting vs spec-ID parsing

- **Spec interpretation:** helpers that derive part of a persisted spec ID must use `parseSpecId`, not a raw colon split. Spec IDs and graph identities both use `workspace:…`.
- **Code interpretation:** search projection splits **file/surface** identities with `splitWorkspaceIdentity`, not spec IDs. Spec results keep the stored `specId`.
- **Possible spec drift:** graph identities are a different grammar (`code-graph:graph-path-identity`).
- **Possible implementation bug:** if a spec ID were ever passed through `splitWorkspaceIdentity`, it would not apply spec-ID validation. Current search code does not do that.

### D2. `--workspace` filter is not validated as a spec-ID workspace at the CLI

- **Spec interpretation:** adapters may reject malformed command lines for their own syntax, but must not replace use-case spec-ID validation. Workspace **names** in config must satisfy the workspace-name rule.
- **Code interpretation:** graph search forwards `opts.workspace` unchanged to `runGraphSearch` / provider search (`search.ts` line 310). No CLI `parseSpecId`.
- **Possible spec drift:** graph workspace filters are not spec IDs.
- **Possible implementation bug:** invalid workspace filter strings are not rejected with `InvalidSpecIdError`. That may be correct if the filter is a graph workspace name checked elsewhere.

No contradiction found between this spec and the change specs.

## Test Coverage

- `packages/core/test/domain/services/parse-spec-id.spec.ts` — nested IDs, bare paths, defaultWorkspace, invalid inputs, workspace iterables, unknown workspace, instanceof across import paths.
- Broader core tests exist for patterns, locks, and metadata (not re-audited exhaustively here; change did not touch those modules).
- Graph search tests assert spec rows keep `specId` (e.g. compact otherMatches label `core:change`; SDK test expects `core:auth`).
- CLI source inspection: no spec-ID helper.

## Missing Tests

- Graph search `--workspace` with an invalid workspace name (whatever the intended error is).
- Explicit assertion that CLI search display prints result `specId` and does not qualify it.
- Guard that `splitWorkspaceIdentity` is not used on spec IDs (inspection-level today).

## Spec Dependency Chain

- `core:change`
- `core:change-manifest`
- `core:spec-metadata`
- `core:compile-context`
- `core:workspace`

Change specs: `core:config` depends on this spec for workspace names, prefixes, and `parseSpecPattern`. Search change specs consume `specId` as an already-qualified result field.

## Summary counts

- Requirements: 14
- Implemented: 14
- Partial: 0
- Missing: 0
- Discrepancies: 2 (boundary/usage, not parser breakage)
- Missing-test items: 3

---

# Batch totals

| Spec                         | Requirements | Implemented | Partial | Missing | Discrepancies | Missing-test items |
| ---------------------------- | -----------: | ----------: | ------: | ------: | ------------: | -----------------: |
| sdk:host-context             |            4 |           3 |       1 |       0 |             4 |                  8 |
| sdk:with-open-graph-provider |            4 |           4 |       0 |       0 |             3 |                  4 |
| sdk:composition              |            7 |           5 |       2 |       0 |             3 |                  5 |
| cli:host-context             |            4 |           3 |       1 |       0 |             3 |                  5 |
| core:vcs-adapter-port        |           13 |          13 |       0 |       0 |             2 |                  4 |
| core:spec-id-format          |           14 |          14 |       0 |       0 |             2 |                  3 |
| **Total**                    |       **46** |      **42** |   **4** |   **0** |        **17** |             **29** |

## Change-focus findings (cross-spec)

1. **Host/provider wiring:** configured graph search resolves through `resolveCliContext` → `openSpecdHost`, then `withProvider` → `withOpenGraphProvider`. Search then builds another `SdkHostContext` and calls `runGraphSearch` with the already-open provider. Configured mode reuses the kernel; bootstrap mode can construct two kernels.
2. **Structured errors:** typed context errors (`ConfigNotFoundError`, `CliValidationError`) can reach `handleError`/`cliError`. Generic host-context construction errors inside `withProvider` become unstructured exit 3. The new graph-cli-context JSON test uses a typed mock error.
3. **SDK projection:** symbol declarations, hits, logical targets, and public bindings receive `projectRelativePath`. File/document results copy store `projectRelativePath`. Kernel config is read as `sdk:host-context` requires, and is used for surface projection and selectors.
4. **configPath / graph storage:** merged `core:config` `{configPath}/graph` matches provider storage (`config.configPath` + `graph/`) and bootstrap `configPath = <root>/.specd/config`.
5. **Consistency:** change specs do not contradict `sdk:with-open-graph-provider` or `core:spec-id-format`. Tensions exist with `cli:host-context` (graph bootstrap entry), `sdk:host-context` (CLI-assembled context), and `sdk:composition` (barrel list vs `runGraphSearch` / missing `normalizeFileSelectorPath`).
6. **VCS port:** unchanged; graph configured mode correctly avoids requiring a repository; bootstrap still depends on `rootDir()`.
