# Partial audit: depth-1 CLI/SDK dependency specs

- Change: `graph-search-file-source-perf`
- Mode: change audit (dependency specs not themselves in the change)
- Graph: `stale: false`, `state: current`, `lastIndexedAt: 2026-12-23T15:34:36.537Z`
- Archived specs loaded with `node packages/cli/dist/index.js specs show <specId> --format text`
- Change specs loaded with `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf <specId> --format text`
- Neither spec nor code is treated as automatically correct. Each discrepancy lists both possibilities.

Specs in this batch:

1. `cli:host-context`
2. `sdk:host-context`
3. `sdk:with-open-graph-provider`
4. `sdk:composition`
5. `code-graph:resolve-symbol-reference`

Change specs consulted for dependency use and contradictions: `cli:graph-search`, `sdk:run-graph-search`, `cli:graph-cli-context`, `cli:entrypoint`, `code-graph:composition`.

---

## 1. `cli:host-context`

### Requirements Summary

- `resolveCliContext` in `packages/cli/src/helpers/cli-context.ts` MUST call `openSpecdHost` from `@specd/sdk` with optional `configPath` and CLI `kernelOptions` (argv verbosity, console destination, optional `onLog`).
- MUST return `{ config, configFilePath, kernel }` as `CliContext`.
- Bootstrap warnings MUST come from `config.warnings`, be emitted at most once per call, and MUST NOT depend on a top-level `warnings` field on `OpenSpecdHostResult`.
- CLI-specific kernel wiring (verbosity log levels, TTY-aware console format, optional `onLog`) MUST stay in the CLI layer and be passed through `openSpecdHost`.
- CLI command handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
- `@specd/cli` runtime dependencies MUST include `@specd/sdk` as the sole direct workspace dependency on specd platform packages (`@specd/core`, `@specd/code-graph`, `@specd/sdk`). Core and code-graph symbols used by CLI code MUST be imported from `@specd/sdk` re-exports.

### Implementation Status

**partial**

Evidence:

- `resolveCliContext` calls `openSpecdHost` with optional `configPath` and `options.kernel` from `buildCliKernelOptions`, then returns `{ config, configFilePath, kernel }` (`packages/cli/src/helpers/cli-context.ts` lines 89–109).
- Warnings are read from `host.config.warnings` and each is emitted with `console.warn` once (`cli-context.ts` lines 100–104).
- `buildCliKernelOptions` maps `-v`/`-vv`/`--verbose` to console levels, uses TTY `pretty` vs `json`, and optionally adds a callback destination (`cli-context.ts` lines 49–75).
- Graph search configured mode reaches this helper through `resolveGraphCliContext` → `resolveCliContext` (`packages/cli/src/commands/graph/resolve-graph-cli-context.ts` lines 47–69; `packages/cli/src/commands/graph/search.ts` lines 276–286).
- `packages/cli/package.json` lists `@specd/sdk` and does not list `@specd/core` or `@specd/code-graph`. Fallback grep of `packages/cli/src` found no `from '@specd/core'` or `from '@specd/code-graph'` imports. `search.ts` imports platform symbols from `@specd/sdk`.
- Exceptions to the host-bootstrap entry requirement:
  - `packages/cli/src/load-config.ts` calls `createDefaultConfigLoader` directly.
  - `packages/cli/src/commands/config/show.ts` uses `loadConfig`.
  - `packages/cli/src/commands/guide-sdk/index.ts` uses `loadConfig`.
  - `packages/cli/src/program.ts` lines 285–291 uses `createDefaultConfigLoader` for root dashboard dispatch.
  - Graph bootstrap mode in `resolveGraphCliContext` builds a synthetic config with `createBootstrapGraphConfig` and does not call `resolveCliContext` or `openSpecdHost` (`resolve-graph-cli-context.ts` lines 82–93). Change spec `cli:graph-cli-context` explicitly requires that bootstrap path.

### Discrepancies

1. **Host bootstrap entry vs config-only / root discovery paths**
   - Spec: handlers and helpers (except tests) MUST obtain host context through `resolveCliContext` or `openSpecdHost` for steady-state bootstrap.
   - Code: `config show`, guide-sdk, `loadConfig`, and root `program.ts` discovery call `createDefaultConfigLoader` without those helpers.
   - Possibility A (implementation bug): those paths should go through `openSpecdHost` / `resolveCliContext`.
   - Possibility B (spec drift): “steady-state bootstrap” and “host context” were meant for kernel-bearing commands; config-only inspection and help/dashboard probing were left on the loader. The spec text does not name those exceptions.

2. **Host bootstrap entry vs graph `--path` / no-config bootstrap**
   - Spec `cli:host-context`: configured-mode bootstrap MUST use `resolveCliContext` or `openSpecdHost`.
   - Spec `cli:graph-cli-context` (change spec): bootstrap mode MUST require a VCS root and a synthetic workspace, which current `resolveGraphCliContext` implements without `openSpecdHost`.
   - Code: graph search uses `resolveCliContext` only after config discovery or `--config`; `--path` / no-config fallback skips it.
   - Possibility A: `cli:host-context` is stricter and graph bootstrap should use `openSpecdHost({ allowBootstrapFallback: true })`.
   - Possibility B: `cli:graph-cli-context` is the more specific graph contract, and `cli:host-context` applies to configured kernel bootstrap only. The two specs currently describe different bootstrap entry points.

3. **`resolveCliContext` does not forward `startDir`**
   - Spec: `configPath` from caller options when provided; otherwise `openSpecdHost` discovery.
   - Code: omitted `configPath` calls `openSpecdHost` with no `startDir`, so discovery starts at `process.cwd()`.
   - Possibility A: acceptable because CLI discovery is cwd-based (`cli:entrypoint`).
   - Possibility B: if a future host needs a non-cwd discovery root, this helper cannot express `sdk:host-context` `startDir`. Not a current graph-search break.

No contradiction was found between this spec and the change’s search CLI path for configured mode: `graph search` uses `resolveGraphCliContext` / `resolveCliContext` / `@specd/sdk`.

### Test Coverage

- `packages/cli/test/helpers/cli-context.spec.ts`: `openSpecdHost` invocation, `-vv` → trace console level, return shape, warnings from `config.warnings`, each warning once, no emit when warnings missing/empty, `extraNodeModulesPaths`.
- `packages/cli/test/commands/graph-cli-context.spec.ts`: configured graph context calls `resolveCliContext`; bootstrap does not.
- `packages/cli/test/commands/graph-search.spec.ts`: search forwards `--config` / `--path` into `resolveGraphCliContext`.
- Package-boundary: `packages/cli/package.json` inspection is possible, but no CLI test asserts “`@specd/sdk` is the sole specd platform dependency”. `sdk:composition` verify names that CLI `package.json` scenario; `packages/sdk/test/composition/package-boundary.spec.ts` only inspects SDK dependencies.

### Missing Tests

- Verify scenario: optional `onLog` callback receives kernel log entries.
- Verify scenario: `packages/cli/package.json` declares `@specd/sdk` as the sole specd platform dependency.
- `resolveCliContext({ configPath })` forwarding `configPath` into `openSpecdHost` (current CLI helper tests never pass `configPath`).
- A repo-wide assertion that CLI source does not import `@specd/core` / `@specd/code-graph` (only `graph-why.spec.ts` checks one presenter file).
- Explicit coverage of allowed vs forbidden bootstrap exceptions (`loadConfig`, root program discovery, graph `--path`).

### Spec Dependency Chain

- Depends on: `cli:entrypoint`, `sdk:host-context`, `sdk:composition`
- Consumed by change specs: `cli:graph-cli-context` (configured-mode host bootstrap); indirectly `cli:graph-search` via graph CLI context
- Change search path: `cli:graph-search` → `resolveGraphCliContext` → `resolveCliContext` → `openSpecdHost` (configured mode)

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 4     |
| Implemented                        | 3     |
| Partial                            | 1     |
| Missing                            | 0     |
| Discrepancies                      | 3     |
| Verify scenarios                   | 7     |
| Verify scenarios with direct tests | 4     |
| Missing / weak tests               | 3+    |

---

## 2. `sdk:host-context`

### Requirements Summary

- `SdkHostContext` is `{ kernel, createGraphProvider }`. It MUST NOT store a duplicate `SpecdConfig`. Config reads MUST go through `kernel.project.getConfig.execute()`.
- `createGraphProvider` MUST be synchronous and MUST return a fresh `CodeGraphProvider` on every call.
- `createSdkContext(config, options?)` MUST await `createKernel(config, options?.kernel)` and return a factory that calls `createCodeGraphProvider(config, options?.graph)` with the same `config` instance. Omitted `options.graph` MUST preserve default code-graph composition.
- `openSpecdHost` MUST reject mixed `configPath` + `startDir`; load via `createDefaultConfigLoader` (forced path, `startDir`, or `process.cwd()`); await `createSdkContext`; return `{ config, configFilePath, ...ctx }`. Warnings stay on `config`. Optional `allowBootstrapFallback` (default false) may synthesize a graph host from the VCS root when discovery finds no config; explicit `configPath` MUST NOT fall back.
- Host bootstrap MUST NOT write config files. `initProject` / `addPlugin` / `removePlugin` stay on `createConfigWriter()`.

### Implementation Status

**implemented**

Evidence:

- `SdkHostContext` exposes only `kernel` and `createGraphProvider` (`packages/sdk/src/composition/host-context.ts` lines 20–25).
- `createSdkContext` awaits `createKernel` and closes `createGraphProvider` over the same `config` and optional `options?.graph` (lines 76–85).
- `openSpecdHost` rejects mixed inputs, maps forced vs discovery loader options, awaits `createSdkContext`, returns config + path + context, and does not add a top-level `warnings` field (lines 100–136).
- Fallback runs only when `configPath` is absent, `allowBootstrapFallback === true`, and the error is `ConfigNotFoundError`; otherwise the original error propagates (lines 117–128).
- No config-writer calls in host-context bootstrap.
- Change search path: CLI configured mode uses `openSpecdHost` via `resolveCliContext`. `runGraphSearch` reads config with `ctx.kernel.project.getConfig.execute()` (`packages/sdk/src/orchestration/run-graph-search.ts` line 217), matching the “no duplicate config on context” rule.
- Graph CLI configured provider factory is built in `createGraphHostContext` as `{ kernel, createGraphProvider: () => createCodeGraphProvider(config) }` using the already resolved kernel and config (`packages/cli/src/commands/graph/host-context.ts` lines 23–26). That reuses the host-context shape without a second configured kernel.

### Discrepancies

1. **CLI graph bootstrap does not use `openSpecdHost({ allowBootstrapFallback: true })`**
   - Spec: SDK host may synthesize a graph-capable config when fallback is opted in.
   - Change spec `cli:graph-cli-context`: CLI bootstrap uses `--path` / no-config fallback and `createBootstrapGraphConfig`.
   - Code: `resolveGraphCliContext` implements CLI bootstrap itself; `openSpecdHost` fallback is unused by `graph search`.
   - Possibility A: CLI should reuse the SDK fallback so bootstrap config construction lives in one place.
   - Possibility B: CLI bootstrap is intentionally host-owned (`cli:graph-cli-context`), and SDK fallback is for other hosts. Current search still obtains an `SdkHostContext` afterwards via `createGraphHostContext` / `createSdkContext`.

2. **`createGraphHostContext` configured branch bypasses `createSdkContext`**
   - Spec: `createGraphProvider` MUST close over the same config passed to `createKernel`.
   - Code: configured graph commands reuse the kernel from `resolveCliContext` and create providers from the same `config` object returned with that kernel.
   - Possibility A: this still satisfies the same-config rule because kernel and provider share the bootstrap config instance.
   - Possibility B: a later config mutation on `kernel.project.getConfig` could diverge from the closed-over `config` used by `createCodeGraphProvider`. `runGraphSearch` path projection uses `kernel.project.getConfig.execute()`, while provider construction uses the closed-over `config`. No current search failure was observed; this is a latent consistency risk.

No contradiction with `sdk:run-graph-search`: that change spec depends on `SdkHostContext` for kernel and provider access, and `runGraphSearch` uses `ctx.kernel` plus either a caller-owned provider or `withOpenGraphProvider(ctx, ...)`.

### Test Coverage

- `packages/sdk/test/composition/host-context.spec.ts`: same config to kernel and provider; graph options forwarded; new provider each call; discovery from cwd; warnings preserved and not duplicated; SDK options forwarded; forced `configPath`; explicit `startDir`; mixed inputs rejected; fallback when flag is true.
- Missing from that file: fallback omitted/false; explicit `configPath` never falls back; missing VCS root preserves error; `SdkHostContext` has no top-level `config`; no write methods on the context type.

### Missing Tests

- Verify: “Explicit configuration never falls back”.
- Verify: fallback omitted or false keeps discovery failure.
- Verify: fallback with no VCS root preserves the normal error.
- Verify: `createSdkContext` result has no top-level `config`.
- Verify: host context type has no `initProject` / `addPlugin` / `removePlugin`.
- Verify: caller must await `createSdkContext` (async contract is implemented; no dedicated test).

### Spec Dependency Chain

- Depends on: `sdk:composition`, `core:kernel`, `core:composition`, `code-graph:composition`
- Consumed by change specs: `sdk:run-graph-search`
- Change search path: CLI `resolveCliContext` → `openSpecdHost` → `createSdkContext`; `runGraphSearch(ctx, ...)`

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 4     |
| Implemented                        | 4     |
| Partial                            | 0     |
| Missing                            | 0     |
| Discrepancies                      | 2     |
| Verify scenarios                   | 16    |
| Verify scenarios with direct tests | 10    |
| Missing tests                      | 6     |

---

## 3. `sdk:with-open-graph-provider`

### Requirements Summary

- `withOpenGraphProvider(ctx, fn, options?)` MUST create a provider, run `beforeOpen`, call parameterless `provider.open()`, invoke `fn`, close, then run `afterClose`.
- Optional `recoverOpenFailure(error, provider)`: after initial open failure, close first, then invoke the callback with the closed provider and original error. `true` retries `open()` exactly once. `false` preserves the original error. The callback MUST NOT run again after a failed retry.
- If `fn` throws, close MUST be attempted without masking the original error. Initial open failure MUST close before optional recovery. Recovery or retry-open failure is terminal; `afterClose` still runs. No implicit retry, no swallowed non-recoverable errors, no `process.exit()`.
- SDK helper MUST NOT call `process.exit()`. Signal handling stays in the host adapter.
- Hooks MUST NOT change the `CodeGraphProvider` contract.

### Implementation Status

**implemented**

Evidence:

- Helper lives at `packages/sdk/src/composition/with-open-graph-provider.ts`. Order is create → `beforeOpen` → `open()` → `fn` → `close` → `afterClose`.
- Recovery path: `closeBeforeRecovery()` then `recoverOpenFailure`; success retries `open()` once; decline rethrows the original open error; recovery throw or retry failure is terminal and still runs `afterClose`.
- `fn` throw uses `close(true)` so close errors do not mask the callback error. Success uses `close(false)` so a close failure can surface.
- No `process.exit` in `packages/sdk/src`.
- Change search path:
  - `sdk:run-graph-search`: when `input.provider` is omitted, `runGraphSearch` calls `withOpenGraphProvider(ctx, executeWithProvider)`; when provided, it searches on the caller-owned open provider and does not close it (`run-graph-search.ts` lines 587–591).
  - CLI `graph search` opens through `withProvider`, which delegates to `withOpenGraphProvider`, then passes the already-open provider into `runGraphSearch` (`search.ts` lines 287–319; `with-provider.ts` lines 35–39). That matches both `cli:graph-search` (“opens via `withProvider`”) and `sdk:run-graph-search` (caller-owned provider is not closed by the SDK).
  - `withProvider` does not install graph-store signal handlers and does not call `process.exit(0)` (`with-provider.ts`; `graph-cli-context.spec.ts`).

### Discrepancies

1. **CLI search opens the provider twice in the type-level lifecycle, once in the actual lifecycle**
   - `cli:graph-search` verify: search resolves context via `resolveGraphCliContext` and opens via `withProvider`.
   - `sdk:run-graph-search`: omitted provider uses `withOpenGraphProvider`.
   - Code: CLI always supplies `provider`, so `runGraphSearch` does not open a second provider. `warnGraphStale(provider, ...)` runs on the CLI-opened provider before search.
   - Possibility A: this is the intended split — CLI owns command lifecycle; SDK search accepts a caller-owned provider.
   - Possibility B: a reader of `sdk:run-graph-search` alone might expect CLI to omit `provider` and let the SDK helper own open/close. Current CLI tests mock `withProvider`, so they do not prove the nested lifecycle.

2. **Recovery close-failure path attempts close twice**
   - Spec: after initial open failure, attempt `provider.close()`, then optionally recover.
   - Code: if `recoverOpenFailure` is set and `closeBeforeRecovery()` fails, the helper calls `close(true)` and rethrows the original open error (`with-open-graph-provider.ts` lines 67–70). `close()` is specified as idempotent on the provider (`code-graph:composition`).
   - Possibility A: acceptable because provider `close()` is idempotent and the original open error is preserved.
   - Possibility B: a failing first close could hide a distinct close error; the spec says close must be attempted, not that a failed recovery-close is ignored.

No contradiction between this spec and the change specs: both `sdk:run-graph-search` and `cli:graph-cli-context` require this helper, and current search uses it.

### Test Coverage

- `packages/sdk/test/composition/with-open-graph-provider.spec.ts`: open/fn/close order; `afterClose` after success; callback error preserved when close fails; `beforeOpen` before open; open failure cleanup with and without `beforeOpen`; recover/retry once; declined recovery; recovery throw; retry-open failure; no `process.exit`.
- `packages/sdk/test/orchestration/run-graph-search.spec.ts`: transient provider open+close; caller-owned provider is not closed.
- `packages/cli/test/commands/graph-cli-context.spec.ts`: `withProvider` delegates to `withOpenGraphProvider`.
- `packages/cli/test/commands/graph-search.spec.ts`: successful search does not `process.exit(0)`; open/busy/stale failures exit 3. Those tests mock `withProvider`, so they do not execute the real SDK helper.

### Missing Tests

- Declined recovery with `afterClose` present (spec: `afterClose` still runs after final cleanup).
- CLI `graph search` integration that the real `withProvider` / `withOpenGraphProvider` closes after success (current search tests mock the helper).
- `beforeOpen` failure path (implementation closes and rethrows; verify emphasizes open/beforeOpen ordering more than this failure).

### Spec Dependency Chain

- Depends on: `sdk:host-context`, `code-graph:composition`
- Consumed by change specs: `sdk:run-graph-search`, `cli:graph-cli-context`
- Change search path: CLI `withProvider` → `withOpenGraphProvider`; SDK `runGraphSearch` uses the helper only when no caller provider is supplied

### Per-spec counts

| Metric                             | Count                                   |
| ---------------------------------- | --------------------------------------- |
| Requirements                       | 4                                       |
| Implemented                        | 4                                       |
| Partial                            | 0                                       |
| Missing                            | 0                                       |
| Discrepancies                      | 2                                       |
| Verify scenarios                   | 10                                      |
| Verify scenarios with direct tests | 10                                      |
| Missing tests                      | 2 (integration / afterClose-on-decline) |

---

## 4. `sdk:composition`

### Requirements Summary

- `@specd/sdk` lives at `packages/sdk/`; runtime deps limited to `@specd/core` and `@specd/code-graph`; MUST NOT depend on CLI, MCP, or plugins.
- Source MAY contain `composition/`, `orchestration/`, `presentation/`, `shared/`, and a narrow `domain/`. No public `shared/` subpath. Root export publishes built `dist`.
- Root barrel MUST export bootstrap helpers, orchestration, presentation, curated core re-exports, curated code-graph host-adapter symbols, and version constants. MUST NOT use `export * from '@specd/core'`. MUST NOT restore removed metadata mutation APIs. MUST NOT export lock helpers or raw worker IPC.
- Host-adapter list includes `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, fingerprint helpers, search/hotspot types, isolated worker contracts, and related symbols.
- Delivery hosts that use both core and code-graph MUST depend on `@specd/sdk` only. CLI MUST import curated symbols from `@specd/sdk`.
- `SDK_VERSION` MUST match `package.json`.
- Barrel MUST export `buildImplementationReview` and required reference/result types.

### Implementation Status

**partial**

Evidence:

- `packages/sdk/package.json` runtime deps are only `@specd/core` and `@specd/code-graph`. Exports are `.`, `./ports`, `./extensions`.
- `packages/sdk/src/` contains `composition/`, `orchestration/`, `presentation/`, `shared/`, `domain/`; no `infrastructure/`.
- `packages/sdk/src/index.ts` exports `openSpecdHost`, `createSdkContext`, `withOpenGraphProvider`, `runGraphSearch`, `buildImplementationReview`, `SDK_VERSION`, `createBootstrapGraphConfig`, fingerprint helpers, `SearchOptions`, `ResolveSymbolReferenceInput`, and other host types. It uses `export * from './core-reexports.js'`, not `export * from '@specd/core'`.
- CLI `package.json` and `packages/cli/src` satisfy the SDK-only platform import rule (see `cli:host-context`).
- **Gap:** `sdk:composition` requires the root barrel to re-export `normalizeFileSelectorPath`. That function is exported from `@specd/code-graph` (`packages/code-graph/src/index.ts` line 317) and is **not** present in `packages/sdk/src/index.ts`. Fallback grep found no `normalizeFileSelectorPath` in `packages/sdk/src` or `packages/sdk/test`.
- Change search currently does not import `normalizeFileSelectorPath` in CLI; `--file` is forwarded to `runGraphSearch` / `provider.search`. The missing re-export is still a composition-spec gap for any host that needs that selector helper without importing code-graph.

### Discrepancies

1. **`normalizeFileSelectorPath` missing from the SDK barrel**
   - Spec: `src/index.ts` SHALL re-export `normalizeFileSelectorPath` and `createBootstrapGraphConfig` for delivery hosts. Hosts MUST import curated symbols from `@specd/sdk`.
   - Code: `createBootstrapGraphConfig` is exported; `normalizeFileSelectorPath` is not.
   - Possibility A (implementation bug): add the re-export and a barrel test.
   - Possibility B (spec drift): the helper is unused by current CLI hosts, and the spec list is ahead of the published SDK surface. The spec text is explicit, so leaving it unpublished still violates the written requirement.

2. **`packages/sdk/src/index.ts` re-exports a large code-graph surface beyond the named host-adapter list**
   - Spec lists required host-adapter symbols and forbids infrastructure/lock/IPC symbols.
   - Code also exports additional types such as `ExplainGraphPathInput`, `GraphProviderStaleError`, `SearchCodeGraphInput`, coverage types, and similar.
   - Possibility A: extra curated public types are allowed because the spec says the barrel SHALL re-export the listed symbols, not that the list is exhaustive.
   - Possibility B: the public surface has grown past the spec and should be specified. No lock/IPC leak was found in barrel tests.

3. **Change search and SDK-only imports**
   - Change specs `cli:graph-search` and `cli:graph-cli-context` require platform symbols from `@specd/sdk`. Current `search.ts`, `with-provider.ts`, `resolve-graph-cli-context.ts`, and `host-context.ts` do that.
   - No contradiction: the change depends on this composition boundary correctly for search. The missing `normalizeFileSelectorPath` re-export is a standing composition gap, not a search-path import violation.

### Test Coverage

- `packages/sdk/test/composition/package-boundary.spec.ts`: SDK depends only on core and code-graph.
- `packages/sdk/test/barrel.spec.ts`: `SDK_VERSION`; bootstrap/orchestration exports; core factories; no removed metadata APIs; host-adapter worker symbols; no lock/IPC; built dist; no `./shared` or `./domain` subpath; `/ports`.
- Barrel tests do **not** assert `normalizeFileSelectorPath`, `createBootstrapGraphConfig`, or fingerprint helpers.
- CLI package.json “SDK only” scenario is specified in `sdk:composition` verify and is not automated in the SDK package-boundary test.

### Missing Tests

- Verify: CLI `package.json` lists only `@specd/sdk` among specd platform packages.
- Barrel assertion that `normalizeFileSelectorPath` is exported (would currently fail).
- Barrel assertion for `createBootstrapGraphConfig` and fingerprint helpers named in the host-adapter requirement.
- Verify: plugin-manager may depend on core directly (import-policy scenario).
- Layer-structure listing of `packages/sdk/src/` is only partly covered by the domain/shared export test.

### Spec Dependency Chain

- Depends on: `default:_global/architecture`, `core:composition`, `code-graph:composition`, `cli:host-context`, `sdk:context-markdown`, `sdk:build-implementation-review`, `code-graph:isolated-index-worker`
- Consumed by change specs: `cli:graph-cli-context`
- Change search path: CLI graph modules import `@specd/sdk` only; SDK internally imports core and code-graph

### Per-spec counts

| Metric                             | Count |
| ---------------------------------- | ----- |
| Requirements                       | 7     |
| Implemented                        | 6     |
| Partial                            | 1     |
| Missing                            | 0     |
| Discrepancies                      | 3     |
| Verify scenarios                   | 18    |
| Verify scenarios with direct tests | 14    |
| Missing tests                      | 4+    |

---

## 5. `code-graph:resolve-symbol-reference`

### Requirements Summary

- Structured `ResolveSymbolReference` input; `Tipo.miembro` / `Tipo::miembro` resolve by equality on stored `qualified_name` only; `::` compares as dotted spelling; every equal match is returned; file/public-surface filters visibility; no derived qualified names; session and persisted stores return the same candidates.
- Other human owner-qualified text uses a proven language adapter / `symbolReferenceSyntax`; otherwise `REFERENCE_UNPROVEN`. No generic dotted fallback.
- Logical canonical targets; discriminated logical vs exact-declaration results; public/local binding identity; deterministic precedence; package-import provenance; outcomes `resolved` / `ambiguous` / `unresolved` / `missing`.
- Freshness and coverage gate via batch `AssessIndexedResourceFreshness`; dirty/stale/incomplete evidence is `unresolved`, not `missing`.
- Hierarchy-aware members; batch/backend-independent resolution on `SymbolReferenceReader`; return-principal and return-driven binding typing.
- Constraints: no mutation of stored links; no fuzzy matching; adapter syntax stays in adapters.

### Implementation Status

**implemented** (resolver capability)

**partial** as a dependency of change search (search reuses qualified-name equality, not the resolver entry point)

Evidence for the resolver:

- `ResolveSymbolReference` is implemented in `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts`. Batch execution extracts `qualifiedLookupText` spellings and calls `store.findLogicalSymbolsByQualifiedNames` (lines 146–193).
- SQLite lookup is `WHERE qualified_name IN (...)` with no owner/member derivation (`sqlite-graph-database.ts` lines 2776–2789).
- Session store indexes only rows with stored `qualifiedName` (`session-reference-store.ts` lines 51–54, 96–100).
- Provider `resolveSymbolReference` / `resolveSymbolReferences` call the resolver after `assertAvailable()` (`code-graph-provider.ts` lines 716–731).
- Dedicated tests: `packages/code-graph/test/application/use-cases/resolve-symbol-reference.spec.ts` (59 `it(...)` cases), including unanchored `EditChange.execute` / `::` spelling, no adapter parse, stored-name-only lookup, and session/persisted equality (`session-reference-store.spec.ts`).

Evidence for change search use:

- `cli:graph-search` depends on this spec for “canonical reference semantics” and requires the provider, not the CLI, to extract `Tipo.miembro` / `Tipo::miembro` tokens.
- CLI `search.ts` does not parse member syntax (only help text mentions `qualifiedIdentifier` in selector format).
- `SearchCodeGraph.executeSymbols` does **not** call `ResolveSymbolReference`. It extracts qualified tokens with the same `qualifiedLookupText` helper and queries `store.findLogicalSymbolsByQualifiedNames` (`search-code-graph.ts` lines 264–270, 496–535).
- That lookup matches the resolver’s stored-`qualified_name` equality, `::` → dotted mapping, “every equal match”, and file-filter behavior used by search tests (`search-code-graph.spec.ts` lines 720–896).
- Search does **not** apply resolver outcomes (`resolved` / `ambiguous` / `unresolved` / `missing`) or the resolver freshness/coverage gate. Provider `search()` only calls `assertAvailable()` (open, index lock, storage generation) (`code-graph-provider.ts` lines 1001–1022, 1071–1088). CLI `warnGraphStale` prints health reasons and does not block search (`warn-graph-staleness.ts`).
- Graph impact: `SearchCodeGraph` file dependencies include `resolve-symbol-reference.ts` at the file level, but class `ResolveSymbolReference` direct callers are the provider, indexer, and resolver methods — not `SearchCodeGraph`.

### Discrepancies

1. **Search exact lane uses store qualified-name lookup, not `ResolveSymbolReference`**
   - Dependency spec: resolution of `Tipo.miembro` / `Tipo::miembro` is defined as `ResolveSymbolReference` behavior, including freshness/coverage and outcome statuses.
   - Change spec `cli:graph-search`: symbol search SHALL extract qualified tokens and look each one up by exact identity; every equal logical symbol SHALL be included and ranked ahead of full-query hits; a missing spelling leaves normal search unchanged. It cites this dependency as “canonical reference semantics”.
   - Code: search shares `qualifiedLookupText` and `findLogicalSymbolsByQualifiedNames` with the resolver, then treats hits as `exact-logical-identity` search results rather than resolver outcomes.
   - Possibility A (implementation bug): search should call `provider.resolveSymbolReference` / batch resolution so dirty, stale, or incomplete evidence cannot become exact search hits, and so ambiguous equal names follow resolver status rules.
   - Possibility B (intentional consumer split): search is a discovery command. The change spec wants every equal qualified name as an exact hit and wants a miss to fall through to lexical search, which is different from resolver `ambiguous` / `unresolved`. Reusing the stored-name query without the full resolver is then consistent with `cli:graph-search`, while `resolve-symbol-reference` remains the contract for selectors, impact, and implementation links.

2. **Several equal qualified names: resolver vs search**
   - Resolver spec: every match MUST be returned; competing logical targets are `ambiguous` at resolution time.
   - Change search spec: several equal qualified names are all exact hits.
   - Code: search returns every equal logical symbol as exact identity (`search-code-graph.spec.ts` “returns every equal qualified name as an exact identity”). Resolver tests treat a unique unanchored member as `resolved`.
   - Possibility A: search should surface ambiguity instead of listing both as exact hits.
   - Possibility B: listing both is correct for search ranking; ambiguity belongs to selector/resolution consumers. The two specs can coexist if search is not required to emit resolver statuses.

3. **Freshness: resolver gate vs search availability**
   - Resolver: VCS ref equality alone does not prove freshness; dirty/stale/incomplete required evidence yields `unresolved`.
   - Change `cli:graph-search`: busy/stale availability is provider-owned; `GRAPH_PROVIDER_STALE` exits 3. Health warnings may still print.
   - Code: search exact-lane reads stored logical symbols after `assertAvailable()`. Content-stale indexes can still be searchable while the CLI prints `Graph health: ...`.
   - Possibility A: exact qualified search hits should be withheld or marked unresolved when resolver freshness would refuse the same text.
   - Possibility B: search freshness is the provider generation/stale-open contract, and per-file resolver freshness is out of scope for BM25/identity search. The change spec does not require search to emit resolver reason codes.

4. **CLI search tests do not exercise qualified-name queries**
   - Not an implementation discrepancy by itself. `packages/cli/test/commands/graph-search.spec.ts` has no `EditChange.execute` / `ArchiveChange::execute` cases. Coverage lives in code-graph search and resolver tests. CLI still must not parse member syntax; current `search.ts` does not.

No hard contradiction was found in the shared equality rules: both resolver and search compare stored `qualified_name`, map `::` to `.`, return every equal symbol, and refuse derived names at the store layer. The contradiction risk is whether “depends on resolve-symbol-reference” means the full resolver contract or only those canonical spellings.

### Test Coverage

- Resolver: `resolve-symbol-reference.spec.ts` covers structured input, qualified-name scenarios, logical targets, precedence, outcomes, freshness, hierarchy, package imports, and return-driven typing named in verify.md.
- Store contract: `session-reference-store.spec.ts` and SQLite tests cover stored vs derived qualified names and session/persisted equality.
- Search consumer: `search-code-graph.spec.ts` covers unanchored `EditChange.execute`, mixed extra words, file filter, kind filter, several equal names, and anchored PHP `ArchiveChange::execute`. The unanchored PHP assertion in “keeps ordinary names...” uses a fixture that does not contain `ArchiveChange.execute`, so it proves a miss leaves no exact hit; the later anchored test proves a present PHP spelling.
- Provider: `code-graph-provider.spec.ts` covers resolver qualified-name requests.
- CLI search: lifecycle and forwarding tests exist; qualified-name CLI scenarios from `cli:graph-search` verify.md are not present in `graph-search.spec.ts`.

### Missing Tests

- Search exact lane under dirty/stale/incomplete declaration evidence, compared with resolver `unresolved` for the same text.
- Unanchored search `ArchiveChange::execute` when `qualified_name` `ArchiveChange.execute` exists (change verify scenario; code-graph search currently shows the anchored case).
- CLI-level `graph search "EditChange.execute"` / `"ArchiveChange::execute"` proving the CLI did not parse delimiters.
- Search behavior when two equal qualified names exist and resolver would return `ambiguous`.
- Batch/backend identity of search exact-lane results vs resolver candidates for the same stored spellings.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model`, `code-graph:graph-store`, `code-graph:language-adapter`, `code-graph:workspace-integration`
- Consumed by change specs: `cli:graph-search` (canonical reference semantics); also listed on change spec `code-graph:composition`
- Change search path: CLI → `runGraphSearch` → `provider.search` → `SearchCodeGraph.executeSymbols` → `findLogicalSymbolsByQualifiedNames` (shared store query with the resolver; resolver class not invoked)

### Per-spec counts

| Metric                        | Count                            |
| ----------------------------- | -------------------------------- |
| Requirements                  | 11                               |
| Implemented                   | 11 (resolver capability)         |
| Partial                       | 1 (search dependency use)        |
| Missing                       | 0                                |
| Discrepancies                 | 4                                |
| Verify scenarios              | ~45 named scenarios in verify.md |
| Dedicated resolver tests      | 59 `it` cases                    |
| Missing search-consumer tests | 5                                |

---

## Change-path conformance (search / CLI)

Configured `graph search` currently:

1. Resolves context with `resolveGraphCliContext` → `resolveCliContext` → `openSpecdHost` (`cli:host-context`, `sdk:host-context`).
2. Opens a provider with `withProvider` → `withOpenGraphProvider` (`sdk:with-open-graph-provider`, `cli:graph-cli-context`).
3. Builds `SdkHostContext` with `createGraphHostContext`, reusing the configured kernel.
4. Calls `runGraphSearch(hostContext, { ..., provider })`, which searches the caller-owned provider and leaves close to `withProvider` (`sdk:run-graph-search`).
5. Imports CLI platform symbols from `@specd/sdk` (`cli:host-context`, `sdk:composition`, `cli:entrypoint`).
6. Relies on Code Graph search to extract qualified tokens and query stored `qualified_name`; CLI does not parse `Tipo.miembro` / `::`.

Bootstrap `graph search --path` skips `resolveCliContext` / `openSpecdHost` and uses graph CLI synthetic config, then still builds an SDK host context and opens through `withOpenGraphProvider`.

---

## Contradictions between these dependency specs and change merged specs

| Topic                | Dependency spec                                                                          | Change spec                                                                                                              | Observation                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider lifecycle   | `sdk:with-open-graph-provider` owns open/close                                           | `sdk:run-graph-search` uses the helper unless a caller provider is supplied; `cli:graph-search` opens via `withProvider` | Compatible if CLI supplies the already-open provider. Not a textual contradiction.                                                                                                                                     |
| Host bootstrap       | `cli:host-context` requires `resolveCliContext` / `openSpecdHost`                        | `cli:graph-cli-context` allows graph bootstrap without those helpers                                                     | Tension between dependency spec and change spec for `--path` / no-config search. Configured search follows `cli:host-context`.                                                                                         |
| Qualified names      | `code-graph:resolve-symbol-reference` defines resolver equality, outcomes, and freshness | `cli:graph-search` requires exact identity lookup of the same spellings and listing every equal symbol                   | Shared spelling rules match. Outcome/freshness contracts differ. Either search should call the resolver, or the change dependency note should say search reuses canonical spelling lookup rather than full resolution. |
| SDK barrel           | `sdk:composition` requires `normalizeFileSelectorPath`                                   | Change search forwards `--file` and does not import that helper                                                          | No change-spec contradiction; standing SDK surface gap.                                                                                                                                                                |
| SDK-only CLI imports | `cli:host-context`, `sdk:composition`, `cli:entrypoint`                                  | `cli:graph-search` / `cli:graph-cli-context`                                                                             | Current search CLI code conforms.                                                                                                                                                                                      |

---

## Batch summary

| Spec                                  | Status                                    | Requirements | Implemented | Partial | Missing | Discrepancies | Missing-test groups |
| ------------------------------------- | ----------------------------------------- | ------------ | ----------- | ------- | ------- | ------------- | ------------------- |
| `cli:host-context`                    | partial                                   | 4            | 3           | 1       | 0       | 3             | 5                   |
| `sdk:host-context`                    | implemented                               | 4            | 4           | 0       | 0       | 2             | 6                   |
| `sdk:with-open-graph-provider`        | implemented                               | 4            | 4           | 0       | 0       | 2             | 3                   |
| `sdk:composition`                     | partial                                   | 7            | 6           | 1       | 0       | 3             | 5                   |
| `code-graph:resolve-symbol-reference` | implemented resolver / partial search use | 11           | 11          | 1       | 0       | 4             | 5                   |
| **Total**                             |                                           | **30**       | **28**      | **3**   | **0**   | **14**        | **24**              |

Highest-priority findings:

1. **Search exact-lane vs `ResolveSymbolReference` (high).** Change search reuses stored `qualified_name` equality and does not invoke the resolver, so resolver freshness, coverage, and `ambiguous` / `unresolved` outcomes do not govern exact search hits. Decide whether `cli:graph-search`’s dependency on this spec requires the resolver or only the canonical spelling rules.
2. **`sdk:composition` barrel omits `normalizeFileSelectorPath` (high for the dependency spec; low for current search).** The written host-adapter export list is not fully implemented, and barrel tests do not catch it.
3. **`cli:host-context` bootstrap-entry exceptions (medium).** Config-only commands, root discovery, and graph bootstrap do not use `resolveCliContext` / `openSpecdHost`. Graph bootstrap is authorized by the change’s `cli:graph-cli-context`; the other paths are not named as exceptions in `cli:host-context`.
4. **Test gaps on host bootstrap and CLI search lifecycle (medium).** Missing `onLog`, CLI `package.json` platform-deps, `openSpecdHost` explicit-config no-fallback, and CLI-level qualified-name search tests. Graph search unit tests mock `withProvider`, so they do not prove real SDK open/close.
5. **Configured graph host context reuses kernel/config without `createSdkContext` (low).** Same-config intent appears preserved; path projection reads kernel config while provider construction closes over bootstrap config.

Configured search currently follows the intended SDK host, SDK-only import, and `withOpenGraphProvider` lifecycle. The main compliance questions for this batch are the search/resolver dependency interpretation, the missing SDK selector-helper export, and named bootstrap-entry exceptions.
