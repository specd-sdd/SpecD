# Spec Compliance Audit Report — `graph-package-identity-ecosystem`

- **Mode:** Change (`--change graph-package-identity-ecosystem`)
- **Timestamp:** `20261128-204431`
- **Specs Audited (9 change specs + global/depth-1 dependencies):**
  - `core:config`, `core:config-loader`
  - `code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`
  - `code-graph:typescript-language-adapter`, `code-graph:python-language-adapter`, `code-graph:go-language-adapter`, `code-graph:php-language-adapter`
- **Partial Reports Preserved:**
  - `_partial-core.md`
  - `_partial-code-graph-core.md`
  - `_partial-adapters.md`

---

## Executive Summary

### Aggregated Counts by Spec

| Spec                                            | Batch             |      Critical      |      Warning       |  Info  | Missing / Weak Tests | Notes                                                                                                  |
| ----------------------------------------------- | ----------------- | :----------------: | :----------------: | :----: | :------------------: | ------------------------------------------------------------------------------------------------------ |
| `core:config`                                   | `core`            |         0          | 2 _(pre-existing)_ |   3    |          2           | Change-scoped `graph.package`: **0 Critical, 0 Warning**                                               |
| `core:config-loader`                            | `core`            | 1 _(pre-existing)_ | 1 _(pre-existing)_ |   2    |          3           | Change-scoped `graph.package`: **0 Critical, 0 Warning**                                               |
| `code-graph:language-adapter`                   | `code-graph-core` |         0          |         2          |   1    |          2           | Undocumented `PackageWorkspace.packageOverride`; docs table missing new validation rules               |
| `code-graph:workspace-integration`              | `code-graph-core` |         0          |         0          |   1    |          1           | Compliant                                                                                              |
| `code-graph:indexer`                            | `code-graph-core` |         0          |         2          |   1    |          4           | Direct `node:fs` (`realpathSync`) in use case; collision diagnostic ordering on `prepare`/`link` throw |
| Global / Cross-Spec (`architecture`, `testing`) | `code-graph-core` |         0          |   0 _(deduped)_    |   1    |          0           | Deduplicated with `code-graph:indexer` W1                                                              |
| `code-graph:typescript-language-adapter`        | `adapters`        |         0          |         0          |   2    |          0           | Compliant                                                                                              |
| `code-graph:python-language-adapter`            | `adapters`        |         0          |         0          |   0    |          0           | Compliant                                                                                              |
| `code-graph:go-language-adapter`                | `adapters`        |         0          |         0          |   0    |          0           | Compliant                                                                                              |
| `code-graph:php-language-adapter`               | `adapters`        |         0          |         0          |   1    |          0           | Compliant — all 3 prior PHP warnings resolved                                                          |
| **Total (Combined)**                            |                   |       **1**        |       **7**        | **12** |        **12**        |                                                                                                        |
| **Total (Change-Scoped Only)**                  |                   |       **0**        |       **4**        | **8**  |        **9**         | All 4 adapters and `core` change-scoped requirements are clean                                         |

### Prior Re-Audit Warnings Status

- **PHP W1 (standalone nameless `composer.json` skipped-manifest diagnostic):** Resolved and verified (`php-language-adapter.ts:2371-2374`, `php-language-adapter.spec.ts:2736-2751`).
- **PHP W2 (3-workspace nested PHP `entrySurface` & PHP `graph.package` override tests):** Resolved and verified (`php-language-adapter.spec.ts:2753-2796`, `index-code-graph-package-resolution.spec.ts:1135-1197`).

---

## Detailed Findings

<!-- BEGIN _partial-core.md -->

# Spec Compliance Audit — Core Batch (`graph-package-identity-ecosystem`)

**Change:** `graph-package-identity-ecosystem`  
**Assigned Specs:** `core:config`, `core:config-loader`  
**Scope:** Full compliance audit with focus on `workspaces.<name>.graph.package` additions/modifications and dependency/global consistency.

---

## 1. `core:config`

### Requirements Summary

`core:config` defines the `specd.yaml` schema, discovery/cascade semantics, workspaces, storage adapters, `specdPath`/`configPath`, `schema`/`schemaPlugins`/`schemaOverrides`, context selection (`context`, `contextIncludeSpecs`, `contextExcludeSpecs`, `contextMode`), `privacy`, environment variable overrides, `actorProvider`, `invalidationPolicy`, `logging`, `approvals`, `llmOptimizedContext`, `plugins`, `ConfigWriter` port, legacy warnings, and project/workspace `graph` configuration.

For change `graph-package-identity-ecosystem`, `core:config` modifies **Requirement: Workspace-level graph configuration** to add:

- Optional `workspaces.<name>.graph.package` (`false` or `{ ecosystem: string, name: string }`)
- `false` opts the workspace out of claiming manifest-discovered package identities without blocking imports
- `{ ecosystem, name }` (both non-empty strings) overrides manifest discovery for that ecosystem rooted at `codeRoot`, preserving `name` verbatim without project-relative path normalization
- Layered config resolution (`specd.yaml` + `specd.local.yaml`): later layer's `graph.package` replaces earlier layer's value for that workspace.

### Implementation Status

| Area                                                                                                                                              | Status                                  | Primary Locations                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Change-scoped:** `workspaces.<name>.graph.package` types & public exports                                                                       | **Compliant**                           | `packages/core/src/application/specd-config.ts:64-71, 122`, `packages/core/src/application/index.ts:11`, `packages/core/src/public.ts:46`                                                                          |
| **Change-scoped:** `graph.package` schema validation & atomic cascade merge                                                                       | **Compliant**                           | `packages/core/src/application/ports/config-schema.ts:115-140, 305-308`, `packages/core/src/infrastructure/fs/config-loader.ts:479`                                                                                |
| **Change-scoped:** Docs & guide coverage for `graph.package`                                                                                      | **Compliant**                           | `docs/guide/workspaces.md:302-320`, `docs/guide/configuration.md:1176`, `docs/guide/configuration-examples.md:185-187, 557-558`, `docs/code-graph/language-adapters.md:19`, `packages/guide/generated/guides.json` |
| Config cascade, discovery, `extends`, `remove`                                                                                                    | **Compliant**                           | `packages/core/src/infrastructure/fs/config-cascade.ts:95-539`                                                                                                                                                     |
| Workspaces (`default` required, `root` reserved, `prefix`, `codeRoot`, `ownership`, `isExternal`, `metadataPath`)                                 | **Compliant**                           | `packages/core/src/infrastructure/fs/config-loader.ts:378-484`                                                                                                                                                     |
| Workspace names & context pattern rules                                                                                                           | **Compliant**                           | `packages/core/src/application/ports/config-schema.ts:49-113`, `packages/core/src/infrastructure/fs/config-loader.ts:377, 391`                                                                                     |
| Project & workspace `graph` fields (`includePaths`, `excludePaths`, `allowedPaths`, `testPaths`, `ignorePaths`, `maxFileBytes`, `largeFilePaths`) | **Compliant**                           | `packages/core/src/application/ports/config-schema.ts:129-151`, `packages/core/src/infrastructure/fs/config-loader.ts:457-482, 634-649`                                                                            |
| Storage bindings, legacy warnings, `approvals`, `logging`, `contextMode`, `plugins`, `invalidationPolicy`                                         | **Compliant** (see Warnings/Info below) | `packages/core/src/infrastructure/fs/config-loader.ts:73-209, 486-685`                                                                                                                                             |
| `ConfigWriter` port & `FsConfigWriter`                                                                                                            | **Compliant**                           | `packages/core/src/application/ports/config-writer.ts:33-82`, `packages/core/src/infrastructure/fs/config-writer.ts:23-191`                                                                                        |
| `privacy.excludeActors` default on loaded config                                                                                                  | **Discrepancy (Warning)**               | `packages/core/src/application/ports/config-schema.ts:213-231`, `packages/core/src/infrastructure/fs/config-loader.ts:652`                                                                                         |

### Discrepancies

1. **[Warning] `privacy.excludeActors` default is not applied when loading config** _(pre-existing)_
   - **Location:** `packages/core/src/application/ports/config-schema.ts:217`, `packages/core/src/infrastructure/fs/config-loader.ts:652`
   - **Spec (`core:config`):** Requirement "Privacy settings" states `excludeActors` defaults to `["specd", "system@getspecd.dev"]`, and `verify.md` Scenario "excludeActors defaults applied" asserts that when `privacy` is present and `excludeActors` is omitted, `excludeActors` contains `["specd", "system@getspecd.dev"]` after config is loaded.
   - **Code:** `SpecdYamlZodSchema` declares `excludeActors: z.array(z.string()).optional()` without a default, and `FsConfigLoader._buildConfig` copies `data.privacy` verbatim (`config-loader.ts:652`), leaving `config.privacy.excludeActors` as `undefined`.
   - **Analysis (Spec Drift vs. Implementation Bug):**
     - _Evidence of implementation bug:_ `verify.md` explicitly tests `WHEN config is loaded THEN excludeActors contains ["specd", "system@getspecd.dev"]`, and other defaulted sections (`logging.level`, `approvals`, `graph.testPaths`) are populated by `FsConfigLoader`.
     - _Evidence of spec drift:_ `PrivacyConfig.excludeActors` JSDoc (`packages/core/src/application/specd-config.ts:51-53`) types it as `readonly string[] | undefined`, suggesting consumers may apply the default downstream when absent.

2. **[Warning] `SpecdAdapterBinding` property name mismatch in `core:config` verification scenario (`type` vs `adapter`)** _(pre-existing)_
   - **Location:** `packages/core/src/application/specd-config.ts:189-194` vs. `core:config` `verify.md` ("Storage layout uses generic adapter bindings")
   - **Spec (`core:config`):** `verify.md` states `config.storage.changesAdapter.type` is `'fs'`.
   - **Code:** `SpecdAdapterBinding` exposes `{ readonly adapter: string; readonly config: Record<string, unknown> }` (`specd-config.ts:191`).
   - **Analysis (Spec Drift vs. Implementation Bug):**
     - _Evidence of spec drift:_ The YAML input uses `adapter: { type: 'fs', config: ... }`, while the in-memory `SpecdAdapterBinding` uses `adapter: string` consistently across `packages/core/src/infrastructure/fs/config-loader.ts:202, 206` and `packages/core/test/infrastructure/fs/config-loader.spec.ts:358-365`.
     - _Evidence of implementation bug:_ None observed beyond naming inconsistency with YAML `type`.

3. **[Info] Additional environment variable overrides implemented beyond `core:config` spec** _(pre-existing)_
   - **Location:** `packages/core/src/infrastructure/fs/config-cascade.ts:571-591`
   - **Spec (`core:config`):** Requirement "Environment variable overrides" lists only `SPECD_ACTOR_PROVIDER`, `SPECD_PRIVACY_SALT`, and `SPECD_PRIVACY_MODE`.
   - **Code:** `applyEnvOverrides` also supports `SPECD_LOG_LEVEL` → `logging.level`, `SPECD_CONTEXT_MODE` → `contextMode`, `SPECD_LLM_OPTIMIZED` → `llmOptimizedContext`, and `SPECD_SCHEMA` → `schema` (also documented in `docs/guide/configuration.md:1157, 1195, 1199, 1200`).
   - **Analysis:** Likely spec drift — the spec was not updated when these 4 env overrides were added to code and user documentation.

4. **[Info] Configurable top-level `configPath` accepted in code/docs but undocumented in `core:config` spec** _(pre-existing)_
   - **Location:** `packages/core/src/application/ports/config-schema.ts:210`, `packages/core/src/infrastructure/fs/config-loader.ts:373-376, 553-555`, `docs/guide/configuration.md:1159`
   - **Spec (`core:config`):** Requirement "Config path and derived directories" documents `specdPath` as configurable and describes `configPath` as derived (`<specdPath>/config`).
   - **Code:** `SpecdYamlZodSchema` accepts an optional top-level `configPath` string, resolves it relative to `configDir`, and validates VCS root containment (tested in `config-loader.spec.ts:324-348`).
   - **Analysis:** Spec drift — implementation, tests, and user guide all support top-level `configPath`.

5. **[Info] Stale `codeRoot`-relative comment in `docs/guide/workspaces.md` example adjacent to `graph.package`** _(pre-existing)_
   - **Location:** `docs/guide/workspaces.md:313` (vs. `docs/guide/workspaces.md:301` and `core:config` Requirement "Project-relative graph path semantics")
   - **Finding:** Line 301 correctly states `largeFilePaths` is evaluated relative to the project root, but the YAML example at line 313 (directly above the new `package:` lines 314-316) retains the stale comment `# Relative to packages/core codeRoot` on `src/generated/ast-tokens.ts`.

### Test Coverage & Missing Tests

- **Change-scoped (`graph.package`):** Well covered in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649` (opt-out `false`, explicit `{ ecosystem, name }` verbatim preservation, omitted key absence, local layer replacement `{ ecosystem, name } -> false` and `{ ecosystem, name } -> { ecosystem, name }`, atomic replacement rejection of partial object overlay, invalid values, and project-level rejection).
- **Missing Tests:**
  1. No test for `privacy.excludeActors` default (`["specd", "system@getspecd.dev"]`) when `privacy` is configured without `excludeActors`.
  2. Minor gap for `graph.package` cascade: no test for `false -> { ecosystem, name }` replacement across layers or `extends: true` (existing cascade tests use `extends: ./specd.yaml` with object base).

### Spec Dependency Chain & Global Consistency

- **`core:spec-id-format`:** Workspace names and `prefix` segments delegate to `isValidWorkspaceName` and `isValidCapabilitySegment` (`config-loader.ts:18`, `config-schema.ts:5`); context patterns delegate to `parseSpecPattern` (`config-schema.ts:4`). Consistent.
- **`core:vcs-adapter-port`:** `ConfigLoader` is bounded by resolved `rootPath` rather than holding a `VcsAdapter`. Consistent (see `core:config-loader` Critical finding below regarding forced mode).
- **`default:_global/architecture`:** Ports (`ConfigLoader`, `ConfigWriter`) live in `application/ports/`; `SpecdConfig` types live in `application/`; implementations live in `infrastructure/fs/`; composition factories live in `composition/`. `FsConfigLoader` is not exported from `@specd/core`. Consistent.
- **`default:_global/docs`:** `docs/guide/workspaces.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md`, `docs/code-graph/language-adapters.md`, and `packages/guide/generated/guides.json` document `workspaces.<name>.graph.package` accurately (aside from the pre-existing `largeFilePaths` comment noted in Info #5).

---

## 2. `core:config-loader`

### Requirements Summary

`core:config-loader` defines the `createDefaultConfigLoader(options)` factory, `ConfigLoader` abstract class (`load()`, `resolvePath()`), discovery mode, forced mode, layer merge semantics, `.env`/`.env.local` loading, YAML parsing & Zod validation, workspace validation and defaults, path resolution, VCS root containment, `isExternal` inference, `graph` size limit fields, and error normalization to `ConfigValidationError`.

For change `graph-package-identity-ecosystem`, `core:config-loader` adds **Requirement: Workspace graph package override field**:

- Accept optional `workspaces.<name>.graph.package` (`false` or strict `{ ecosystem, name }` with trimmed-non-blank strings) and expose on `SpecdWorkspaceGraphConfig.package` without defaulting when omitted.
- Reject `package: true`, empty/whitespace-only `ecosystem` or `name`, missing keys, extra keys, or other types with `ConfigValidationError` naming the offending key and location.
- Reject `graph.package` at project root level.
- Later config layer replaces earlier layer's `workspaces.<name>.graph.package` value.

### Implementation Status

| Area                                                                                        | Status                                      | Primary Locations                                                                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Change-scoped:** `WorkspaceGraphPackageZodSchema` & `WorkspaceGraphZodSchema.package`     | **Compliant**                               | `packages/core/src/application/ports/config-schema.ts:115-140`                                                                          |
| **Change-scoped:** Project-level `graph.package` rejected by strict `ProjectGraphZodSchema` | **Compliant**                               | `packages/core/src/application/ports/config-schema.ts:142-151`                                                                          |
| **Change-scoped:** Atomic layer replacement in `deepMergeRawConfig`                         | **Compliant**                               | `packages/core/src/application/ports/config-schema.ts:305-308`                                                                          |
| **Change-scoped:** Verbatim mapping & omitted key absence in `FsConfigLoader._buildConfig`  | **Compliant**                               | `packages/core/src/infrastructure/fs/config-loader.ts:479`                                                                              |
| `createDefaultConfigLoader` factory & forced-mode VCS root detection                        | **Discrepancy (Critical)**                  | `packages/core/src/composition/config-loader.ts:15-31`                                                                                  |
| `ConfigLoader` abstract class & `FsConfigLoader` encapsulation                              | **Compliant**                               | `packages/core/src/application/ports/config-loader.ts:26-60`, `packages/core/src/public.ts:5-8`                                         |
| Discovery mode, forced mode, cascade merge/removal, `resolvePath()`                         | **Compliant**                               | `packages/core/src/infrastructure/fs/config-cascade.ts:95-539`, `packages/core/src/infrastructure/fs/config-loader.ts:301-352`          |
| Workspace name & context pattern shared rules (no private regex copies)                     | **Compliant**                               | `packages/core/src/application/ports/config-schema.ts:4-5, 49-113`, `packages/core/src/infrastructure/fs/config-loader.ts:18, 377, 391` |
| Path resolution, containment, `isExternal`, defaults, `maxFileBytes`/`largeFilePaths`       | **Compliant** (when `rootPath` is resolved) | `packages/core/src/infrastructure/fs/config-loader.ts:366-685`                                                                          |
| `StorageDirectoryNotFoundError` vs `ConfigValidationError`                                  | **Discrepancy (Warning)**                   | `packages/core/src/infrastructure/fs/config-loader.ts:586-612`                                                                          |

### Discrepancies

1. **[Critical] `createDefaultConfigLoader({ configPath })` passes a file path instead of its parent directory to `createVcsAdapter()`, silently yielding `rootPath = null` in forced mode** _(pre-existing)_
   - **Location:** `packages/core/src/composition/config-loader.ts:18-29` (with `packages/core/src/infrastructure/git/vcs-adapter.ts:32-39` and `packages/core/src/infrastructure/git/exec.ts:14-16`)
   - **Spec (`core:config-loader`):** Requirements "Factory signature and return type", "Storage path containment", "isExternal inference for workspaces", and "Config file stays inside the repository root" require `createDefaultConfigLoader` to resolve the VCS repository root as `rootPath` so containment checks and `isExternal` inference operate in both discovery and forced modes.
   - **Code:** Line 18 computes:
     ```ts
     const probeDir = 'startDir' in options ? options.startDir : options.configPath
     const vcsAdapter = await createVcsAdapter(probeDir)
     ```
     When called with `{ configPath: '/repo/specd.yaml' }`, `probeDir` is a file path, not `path.dirname(options.configPath)`. `GitVcsAdapter.detect(probeDir)` runs `execFile('git', ['rev-parse', '--show-toplevel'], { cwd: '/repo/specd.yaml' })`, which throws `ENOTDIR`; all VCS probes catch and return `null`, so `createVcsAdapter` returns `NullVcsAdapter` and `rootPath` becomes `null`. Consequently, forced mode (`--config`) silently skips config-file containment, `configPath` containment, storage-path containment, and sets `isExternal = false` for all workspaces.
   - **Analysis (Spec Drift vs. Implementation Bug):**
     - _Evidence of implementation bug:_ `packages/core/test/infrastructure/fs/config-loader.spec.ts:86` explicitly uses `path.dirname(options.configPath)` in its local `createLoader` test helper ("mirrors the composition-layer root resolution contract"), proving the intended behavior was to probe the parent directory and the bug was masked because `createDefaultConfigLoader` itself is untested.
     - _Evidence of spec drift:_ None — spec clearly requires VCS root resolution in forced mode.

2. **[Warning] `StorageDirectoryNotFoundError` thrown by `FsConfigLoader.load()` is not reconciled with "All errors are ConfigValidationError" and is suppressed in test environments** _(pre-existing)_
   - **Location:** `packages/core/src/infrastructure/fs/config-loader.ts:586-612`
   - **Spec:** `core:config` ("Config path and derived directories") requires `load()` to throw `StorageDirectoryNotFoundError` when resolved directories do not exist on disk; `core:config-loader` ("All errors are ConfigValidationError") states every validation failure during `load()` MUST be surfaced as `ConfigValidationError` without mentioning `StorageDirectoryNotFoundError`.
   - **Code:** `FsConfigLoader._buildConfig` throws `StorageDirectoryNotFoundError`, but short-circuits when `process.env.NODE_ENV === 'test' || process.env.VITEST !== undefined` (`config-loader.ts:588-592`).
   - **Analysis (Spec Drift vs. Implementation Bug):**
     - _Evidence of spec drift:_ `core:config-loader` was not updated when `core:config` added the `StorageDirectoryNotFoundError` requirement.
     - _Evidence of implementation concern:_ Checking `process.env.NODE_ENV === 'test' || process.env.VITEST !== undefined` inside production infrastructure code couples runtime behavior to the test runner and leaves the directory-existence check untested in `config-loader.spec.ts`.

3. **[Info] `createDefaultConfigLoader` returns `Promise<ConfigLoader>` (async) while spec prose says "return a `ConfigLoader`"** _(pre-existing)_
   - **Location:** `packages/core/src/composition/config-loader.ts:15-17`
   - **Spec (`core:config-loader`):** "`createDefaultConfigLoader(options)` SHALL accept an `FsConfigLoaderOptions` discriminated union and return a `ConfigLoader`."
   - **Code:** `export async function createDefaultConfigLoader(options: FsConfigLoaderOptions): Promise<ConfigLoader>`.
   - **Analysis:** Minor spec wording drift; async return is required by `await createVcsAdapter(probeDir)` and all callers in `packages/cli` and `packages/sdk` `await` it.

4. **[Info] Zod `z.union` error message for invalid `workspaces.<name>.graph.package` reports generic `Invalid input` rather than inner field refinement message**
   - **Location:** `packages/core/src/application/ports/config-schema.ts:115-127`, `packages/core/src/infrastructure/fs/config-loader.ts:278-285`
   - **Finding:** `FsConfigLoader.load()` surfaces `workspaces.<name>.graph.package: Invalid input` (naming the key and location as required by spec), while the custom messages `'ecosystem must be a non-empty string'` / `'name must be a non-empty string'` inside the union branch are nested inside Zod's `unionErrors` and not printed. Compliant with spec, minor diagnostic UX note.

### Test Coverage & Missing Tests

- **Executed Tests:** `pnpm --filter @specd/core exec vitest run test/infrastructure/fs/config-loader.spec.ts test/infrastructure/fs/config-loader-root-containment.spec.ts test/application/ports/config-schema.spec.ts test/infrastructure/fs/config-writer.spec.ts` (4 test files, 179 tests).
- **Change-scoped (`graph.package`):** Covered by 6 dedicated test cases in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649` (including 11 invalid value variants).
- **Missing Tests:**
  1. **No unit tests for `createDefaultConfigLoader()`** (`packages/core/src/composition/config-loader.ts`) in `packages/core/test/` — tests only instantiate `FsConfigLoader` directly via a local helper, which missed Critical finding #1.
  2. **No unit test for `StorageDirectoryNotFoundError`** thrown by `FsConfigLoader.load()` when directories are missing (suppressed by `VITEST` env check).
  3. **Minor gap for project-level `graph.package` error assertion:** `config-loader.spec.ts:3647` asserts `ConfigValidationError` without asserting the error message references `graph` / unknown key `package`.

### Spec Dependency Chain & Global Consistency

- **`core:config` ↔ `core:config-loader`:** Fully aligned for `workspaces.<name>.graph.package`. Minor pre-existing tension on `StorageDirectoryNotFoundError` vs "All errors are ConfigValidationError".
- **`core:spec-id-format`:** Verified — zero private copies of workspace/segment regexes in `config-loader.ts` or `config-schema.ts`; both delegate to `isValidWorkspaceName`, `isValidCapabilitySegment`, and `parseSpecPattern`.
- **`core:vcs-adapter-port`:** `ConfigLoader` depends only on `rootPath: string | null`, not `VcsAdapter`; however `createDefaultConfigLoader` fails to pass a directory to `createVcsAdapter` in forced mode (Critical #1).
- **`default:_global/architecture` & `default:_global/testing`:** Export boundary respected (`FsConfigLoader` not exported from `@specd/core`); Vitest suite covers `FsConfigLoader`, `config-schema`, `config-writer`, and Windows path containment (`config-loader-root-containment.spec.ts`).

---

## Summary Counts

| Spec                 | Critical | Warning | Info  | Missing Tests |
| -------------------- | :------: | :-----: | :---: | :-----------: |
| `core:config`        |    0     |    2    |   3   |       2       |
| `core:config-loader` |    1     |    1    |   2   |       3       |
| **Total**            |  **1**   |  **3**  | **5** |     **5**     |

> **Change-scoped verdict (`graph-package-identity-ecosystem`):** All new/modified requirements for `workspaces.<name>.graph.package` in `core:config` and `core:config-loader` (types, exports, Zod schema validation, atomic cascade merge, loader mapping, unit tests, and user/reference docs) are **compliant** with 0 change-scoped Critical/Warning findings. The 1 Critical and 3 Warning findings above are pre-existing issues in `core:config` / `core:config-loader`.

<!-- END _partial-core.md -->

---

<!-- BEGIN _partial-code-graph-core.md -->

# Spec Compliance Audit — `code-graph-core` Batch

- **Change**: `graph-package-identity-ecosystem`
- **Assigned Specs**:
  1. `code-graph:language-adapter`
  2. `code-graph:workspace-integration`
  3. `code-graph:indexer`
- **Dependency / Global Specs Checked**: `default:_global/architecture`, `default:_global/testing`, `core:config`, `code-graph:symbol-model`

---

## 1. `code-graph:language-adapter`

### Requirements Summary

Key requirements added/modified by `graph-package-identity-ecosystem`:

- **Adapter facet model**: Permits metadata properties (`ecosystem`) and explicitly declared optional hooks (`normalizeIdentity?`) on facets; requires facet presence to be the sole capability check; isolates facet failures (`identity`, `prepare`, `link`) by recording a non-fatal diagnostic, dropping sole claims, disabling `packageResolution`, listing the adapter once in `importDiagnostics.adaptersWithoutPackageResolution`, and preserving `reExportLinking` for relative routes.
- **Package resolution facet (`PackageResolutionFacet`)**: Declares `ecosystem: PackageEcosystem`, optional `normalizeIdentity?(identity: string): string`, `identity(codeRoot, repoRoot?, report?) => PackageIdentityClaim | undefined` (`{ name, packageRoot, manifestPath }`), `prepare(PackagePreparationContext)`, `matchSpecifier(specifier, knownPackages, session)` (receiving only same-ecosystem identities), and `entrySurface(PackageEntryRequest)` (receiving `packageRoot` and sorted claiming `workspaces`). Shared bounded walk via `findPackageManifest` canonicalizing `codeRoot` and reporting skipped manifests.
- **Re-export linking facet (`ReExportLinkingFacet`)**: Replaces flat `packageToWorkspace` with ecosystem-scoped `resolvePackageEntries(importerWorkspace, specifier): PackageEntryResolution`.
- **Package import resolution context (`ImportResolutionContext`)**: Removes flat `packageToWorkspace`; binds `packageEntryFiles` and `resolvePackageExport` to importing adapter + workspace; adds `'ambiguous-package'` to `ImportUnresolvedReason` (counted and sampled as a failure, unlike `'package-unknown'`).
- **Package identity extraction**: Ecosystem-namespaced, manifest-backed claims grouped by canonical `manifestPath`; shared manifests form one multi-workspace package; distinct manifests in the same ecosystem emit a collision diagnostic and retain all conflicting manifests.
- **Adapter registry (`AdapterRegistry`)**: Validates `packageResolution.ecosystem` (non-empty trimmed string) and optional `packageResolution.normalizeIdentity` (function when defined), throwing `InvalidLanguageAdapterError` (`INVALID_LANGUAGE_ADAPTER`) without mutating state.
- **Adding a language adapter**: `docs/code-graph/language-adapters.md` must state the same contract and rules without referring readers to the spec.

### Implementation Status

| Requirement                           | Status                                  | Primary Implementation                                                                                                                                                     |
| ------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adapter facet model                   | Implemented                             | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:90-246`, `packages/code-graph/src/application/use-cases/index-code-graph.ts:1065-1264, 1560-1594` |
| Package resolution facet              | Implemented (with minor contract drift) | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:13-144`, `packages/code-graph/src/infrastructure/tree-sitter/find-manifest-field.ts:54-155`       |
| Re-export linking facet               | Implemented                             | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:212-246`, `packages/code-graph/src/application/services/package-import-resolver.ts:114-118`       |
| Package import resolution context     | Implemented                             | `packages/code-graph/src/domain/value-objects/language-adapter.ts:49-67`, `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:251-322`                |
| Package identity extraction           | Implemented                             | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1103-1219`                                                                                              |
| Adapter registry                      | Implemented                             | `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts:190-228`                                                                                           |
| Adding a language adapter (docs sync) | Partial (docs table stale)              | `docs/code-graph/language-adapters.md:184-195`                                                                                                                             |

### Discrepancies

- **[Warning] Undocumented `packageOverride` field on `PackageWorkspace`**
  - **Location**: `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:20-21`, `packages/code-graph/src/application/use-cases/index-code-graph.ts:1021-1030`, `docs/code-graph/language-adapters.md:82, 145`
  - **Evidence**: `PackageWorkspace` includes `readonly packageOverride?: false | { readonly ecosystem: string; readonly name: string }`, which `IndexCodeGraph` populates from `graphConfig` and passes into `PackagePreparationContext.workspaces` and `ImportResolutionContext.workspaces`. However, `code-graph:language-adapter` (`Requirement: Package resolution facet` and `Requirement: Package import resolution context`) and `docs/code-graph/language-adapters.md` only document `{ name, codeRoot, repoRoot? }`.
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: Language adapters need `packageOverride` during `prepare()` to support `graph.package` overrides on workspaces without manifests (e.g., Go/PHP overrides tested in `index-code-graph-package-resolution.spec.ts:1098, 1190`). The spec and docs omitted this field.
    - _Implementation bug_: If `PackageWorkspace` is meant to remain free of `specd.yaml` override details, the indexer should pass normalized manifest/package metadata rather than leaking raw config overrides onto `PackageWorkspace`.

- **[Warning] `docs/code-graph/language-adapters.md` omits new `AdapterRegistry` validation rules**
  - **Location**: `docs/code-graph/language-adapters.md:184-195` vs. `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts:160-228`
  - **Evidence**: `code-graph:language-adapter` (`Requirement: Adding a language adapter`) requires `docs/code-graph/language-adapters.md` to state the same rules as the spec. The `INVALID_LANGUAGE_ADAPTER` table in `docs/code-graph/language-adapters.md:186-193` lists 5 rules and omits validation of `packageResolution.ecosystem` (non-empty trimmed string), `packageResolution.normalizeIdentity` (function when provided), and `resolutionManifests()` (exact basenames without separators or globs).
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: Unlikely — the validation rules are explicitly required in `Requirement: Adapter registry` and implemented in `adapter-registry.ts`.
    - _Implementation/Docs bug_: Documentation was not updated alongside `adapter-registry.ts`.

- **[Info] `findPackageManifest` does not canonicalize symlinked manifest files themselves**
  - **Location**: `packages/code-graph/src/infrastructure/tree-sitter/find-manifest-field.ts:94, 118-119`
  - **Evidence**: `findPackageManifest` canonicalizes `codeRoot` via `canonical(codeRoot)` (`realpathSync`), so `packageRoot` (`dir`) is canonical, and constructs `manifestPath: join(dir, filename)` without calling `canonical(candidate)`. If the manifest file itself is a symlink, `identity()` returns the symlink path instead of the resolved target path (though `IndexCodeGraph` independently calls `canonicalPath(claim.manifestPath)` at `index-code-graph.ts:1198`).
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: Spec says "canonical paths of the matched manifest directory and file", primarily targeting symlinked `codeRoot` directories.
    - _Implementation bug_: Direct callers of `facet.identity()` on a symlinked manifest file receive a non-canonical `manifestPath`.

### Test Coverage & Missing Tests

- **Covered**:
  - `AdapterRegistry` validation for empty/blank `ecosystem` and non-function `normalizeIdentity` (`packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts:328-379`).
  - `findPackageManifest` bounded walk, symlinked/trailing-separator `codeRoot`, skipped manifests, terminal skip reporting, single-parse inspector reuse, and match vs. fallback selection (`packages/code-graph/test/infrastructure/tree-sitter/find-manifest-field.spec.ts:11-349`).
  - `PackageImportResolver` ecosystem isolation, `ambiguous-package`, own-workspace and ancestor-depth disambiguation, ties, and `forReExportLinking` (`packages/code-graph/test/application/services/package-import-resolver.spec.ts:368-581`).
- **Missing / Weak Tests**:
  1. `packages/code-graph/test/docs/language-adapters-docs.spec.ts:43-49`: The unresolved-reasons check omits `'ambiguous-package'` (even though the doc contains it) and does not verify that `ecosystem` / `normalizeIdentity` validation rules are documented.
  2. `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts:328-379`: Does not test omitted (`undefined`) or non-string `ecosystem` (e.g., `123`), nor registration succeeding with a valid `normalizeIdentity` function.

---

## 2. `code-graph:workspace-integration`

### Requirements Summary

Key requirements added/modified by `graph-package-identity-ecosystem`:

- **Cross-workspace import resolution**: Ecosystem-namespaced, manifest-backed package registry supporting monorepo, multirepo, and nested workspaces sharing a root manifest; unresolved reasons include `'ambiguous-package'`; external unknown packages in the importing adapter's ecosystem are counted only; test files are never package entries.
- **WorkspaceIndexTarget / ProjectGraphConfig**: Adds `WorkspacePackageConfig = false | { readonly ecosystem: string; readonly name: string }` and `readonly package?: WorkspacePackageConfig` on `ProjectGraphConfig.workspaces` entries; populated by `buildProjectGraphConfig` from `SpecdConfig`.
- **Canonical module and package resolution identity**: Incorporates workspace `graph.package` overrides/opt-outs into canonical package resolution identity and invalidates the derivation fingerprint when changed.

### Implementation Status

| Requirement                                      | Status      | Primary Implementation                                                                                                                                                                               |
| ------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-workspace import resolution                | Implemented | `packages/code-graph/src/application/services/package-import-resolver.ts:87-276`, `packages/code-graph/src/application/use-cases/index-code-graph.ts:1145-1264, 1637-1656`                           |
| `WorkspaceIndexTarget` / `ProjectGraphConfig`    | Implemented | `packages/code-graph/src/domain/value-objects/index-options.ts:16-23, 123`, `packages/code-graph/src/application/services/build-project-graph-config.ts:66`                                          |
| Canonical module and package resolution identity | Implemented | `packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts:46, 152`, `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts:61, 112, 202` |

### Discrepancies

- **[Info] `IndexOptions.configuredWorkspaces` absent from `code-graph:workspace-integration` type block**
  - **Location**: `packages/code-graph/src/domain/value-objects/index-options.ts:150` vs. `code-graph:workspace-integration` (`Requirement: WorkspaceIndexTarget`)
  - **Evidence**: `IndexOptions` in `index-options.ts:150` declares `readonly configuredWorkspaces?: readonly ProjectWorkspace[]` (explicitly referenced by `code-graph:indexer`), while the `IndexOptions` interface snippet in `code-graph:workspace-integration` omits it.
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: `code-graph:workspace-integration`'s snippet was not updated when `configuredWorkspaces` was introduced in `code-graph:indexer`.
    - _Implementation bug_: None; the field is required by `code-graph:indexer` for partial runs.

### Test Coverage & Missing Tests

- **Covered**:
  - `buildProjectGraphConfig` forwarding `graph.package: false` and `{ ecosystem, name }` (`packages/code-graph/test/application/services/build-project-graph-config.spec.ts:134-168`).
  - Fingerprint invalidation when `workspaces.<name>.graph.package` changes (`packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts:742-765`, `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:862-879`).
  - Nested workspaces sharing one root manifest across TS, Go, and PHP (`packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:728-772, 1056-1230`).
- **Missing / Weak Tests**:
  1. `packages/code-graph/test/application/services/build-project-graph-config.spec.ts:134-168`: Does not explicitly assert that `package` is `undefined` when omitted from workspace graph config.

---

## 3. `code-graph:indexer`

### Requirements Summary

Key requirements added/modified by `graph-package-identity-ecosystem`:

- **Discovery fingerprint uses effective config**: Includes each workspace's `package` override or opt-out (`false` or `{ ecosystem, name }`) in the effective discovery fingerprint.
- **Cross-workspace package resolution**:
  - Resolves per-workspace VCS `repoRoot` once per run; never uses `projectRoot` as search boundary.
  - Probes workspace accessibility via an injected application port (`WorkspaceAccessibilitySource`), MUST NOT import or call `node:fs` directly; inaccessible workspaces or probe failures produce a non-fatal diagnostic in `IndexResult.diagnostics`.
  - Honors `graph.package: false` (skips manifest identity discovery for all adapters, allows importing) and `graph.package: { ecosystem, name }` (registers synthetic claim rooted at canonical `codeRoot` for that ecosystem only, still asks other ecosystems' adapters).
  - Asks every `packageResolution` adapter per workspace; normalizes via `normalizeIdentity?`; groups by `(ecosystem, normalizedName)` → canonical `manifestPath`; shared manifests do not collide; distinct manifests in the same ecosystem emit a collision diagnostic in `IndexResult.diagnostics` and retain all records.
  - Forwards `report` skip diagnostics to `IndexResult.diagnostics` without disabling the adapter; catches thrown errors from `identity`, `prepare`, or `link`, records diagnostic, purges sole claims, disables `packageResolution` for the rest of the run, preserves `reExportLinking` for relative routes.
  - Covers `IndexOptions.configuredWorkspaces ?? IndexOptions.workspaces` in partial runs (including `graph.package` overrides/opt-outs on unselected workspaces).
  - Disambiguates collisions by own workspace, then unique nearest ancestor `codeRoot`, else `'ambiguous-package'` (counted in `importDiagnostics.total`, `byReason['ambiguous-package']`, and `samples`, never in `externalPackageImports`).
  - Lists adapters without `packageResolution` (or disabled by failure) once each by first declared language, sorted, in `importDiagnostics.adaptersWithoutPackageResolution`.

### Implementation Status

| Requirement                                             | Status                                                                   | Primary Implementation                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Discovery fingerprint includes `graph.package`          | Implemented                                                              | `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts:61, 112, 202`   |
| Accessibility probe via port & no `node:fs` in use case | Partial (port used, but direct `node:fs` remains + `realpathSync` added) | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1-9, 976-998, 1032-1042`         |
| `graph.package` override & opt-out wiring               | Implemented                                                              | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1145-1175`                       |
| Ecosystem-namespaced, manifest-backed registry          | Implemented                                                              | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1048-1219`                       |
| `PackageImportResolver` wiring & `ambiguous-package`    | Implemented                                                              | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1221-1264, 1560-1594, 1637-1653` |
| Partial run `configuredWorkspaces` handling             | Implemented                                                              | `packages/code-graph/src/application/use-cases/index-code-graph.ts:975-1030, 1145-1203`             |
| Facet failure isolation & claim purging                 | Implemented (with minor diagnostic ordering edge case)                   | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1067-1101, 1181-1188, 1569-1594` |

### Discrepancies

- **[Warning] Direct `node:fs` imports (including newly added `realpathSync`) in `IndexCodeGraph`**
  - **Location**: `packages/code-graph/src/application/use-cases/index-code-graph.ts:1-9, 1032-1042`
  - **Evidence**: `code-graph:indexer` (`Requirement: Cross-workspace package resolution`) states: _"The application use case SHALL obtain the accessibility and directory probe through an injected application port; it MUST NOT import or call `node:fs` directly."_ Similarly, `default:_global/architecture` (`Requirement: Application layer uses ports only`) prohibits direct I/O imports in `application/`. While `IndexCodeGraph` injects `WorkspaceAccessibilitySource` for accessibility checks (`index-code-graph.ts:979`), the file still imports `node:fs` directly (`readFileSync`, `statSync`, `rmSync`, `existsSync`, `mkdirSync`, `writeFileSync`) and this change added `realpathSync` (`index-code-graph.ts:8, 1036`) for `canonicalPath()`.
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: Pre-existing `node:fs` calls for file reading/staging/statting have long lived in `index-code-graph.ts`, and the spec sentence may have been intended narrowly for workspace accessibility probing.
    - _Implementation bug_: Adding a new direct `realpathSync` call in the application use case deepens the architectural violation rather than encapsulating canonical path resolution behind a port or infrastructure helper.

- **[Warning] Stale collision diagnostic if a conflicting adapter's `prepare()` or `link()` later throws**
  - **Location**: `packages/code-graph/src/application/use-cases/index-code-graph.ts:1207-1219` vs. `1560-1594`
  - **Evidence**: Collision diagnostics are appended to `diagnostics` at lines 1207–1219 immediately after `identity()` runs and before Pass 1 / `prepare()` / `link()`. If adapter A and adapter B (or a config override) claim distinct manifests for the same `(ecosystem, normalizedName)` and adapter A's `prepare()` or `link()` throws at lines 1569–1593, `purgeDisabledAdapterClaims(adapter)` removes adapter A's claims from `registry`, yet the earlier collision diagnostic remains in `IndexResult.diagnostics`. (By contrast, if `identity()` threw on a later workspace, `syncRegistry()` ran before line 1207 so no collision diagnostic was emitted.)
  - **Spec drift vs. Implementation bug**:
    - _Spec drift_: Spec does not explicitly specify whether pre-`prepare` collision diagnostics should be retracted on a `prepare` failure.
    - _Implementation bug_: Inconsistent behavior between `identity()` failure and `prepare()`/`link()` failure.

- **[Info] Minor diagnostic wording difference between `language-adapter` and `indexer` specs**
  - **Location**: `packages/code-graph/src/application/use-cases/index-code-graph.ts:1216`
  - **Evidence**: `code-graph:language-adapter` (`Requirement: Package identity extraction`) specifies naming "the ecosystem, package name, and conflicting workspaces/manifests", while `code-graph:indexer` specifies "the ecosystem, package name, and conflicting workspaces". `index-code-graph.ts:1216` includes ecosystem, package name, and conflicting workspace names, but not manifest paths.
  - **Spec drift vs. Implementation bug**: Minor spec wording inconsistency; implementation satisfies `code-graph:indexer`.

### Test Coverage & Missing Tests

- **Covered**:
  - Cross-ecosystem same name without collision (`index-code-graph-package-resolution.spec.ts:684-726, 946-1017`).
  - Nested workspaces sharing one manifest across TS, Go, PHP (`index-code-graph-package-resolution.spec.ts:728-772, 1056-1230`).
  - PEP 503 Python collision → `ambiguous-package` (`index-code-graph-package-resolution.spec.ts:1019-1054`).
  - `graph.package: false` opt-out and `{ ecosystem, name }` override, including partial runs with `configuredWorkspaces` (`index-code-graph-package-resolution.spec.ts:811-944`).
  - `WorkspaceAccessibilitySource` port usage and non-fatal probe rejection (`index-code-graph-package-resolution.spec.ts:439-494`).
  - `identity()` and `prepare()` throwing, earlier sole claim purging, `adaptersWithoutPackageResolution` deduplication, and relative barrel linking preservation (`index-code-graph-package-resolution.spec.ts:497-606`).
  - Language-independence static source scan and stub `zig2` adapter (`index-code-graph.language-independence.spec.ts:32-189`).
- **Missing / Weak Tests**:
  1. **Multi-ecosystem `graph.package` override coexistence**: No test verifies that setting `graph.package: { ecosystem: 'npm', name: '@acme/override' }` on a workspace that also contains a `pyproject.toml` (or `composer.json`) overrides only `'npm'` while still discovering the other ecosystem's manifest.
  2. **Non-fatal skipped-manifest `report` callback through `IndexCodeGraph`**: No test in `index-code-graph-package-resolution.spec.ts` exercises `facet.identity(..., report)` invoking `report(message)` and asserts that the message appears in `IndexResult.diagnostics` while the adapter remains enabled (absent from `adaptersWithoutPackageResolution`).
  3. **End-to-end proximity disambiguation in `IndexCodeGraph`**: While `package-import-resolver.spec.ts` unit-tests ancestor proximity, no end-to-end `IndexCodeGraph` test verifies `verify.md`'s scenario _"Real collision disambiguates by importer workspace or nearest ancestor codeRoot"_ where an importer in `ws-a` or a nested child of `ws-a` successfully **resolves** a symbol from `ws-a`'s manifest despite `ws-b` colliding on the same name.
  4. **`reExportLinking.link()` failure isolation**: No test verifies that a throwing `reExportLinking.link()` records a diagnostic, purges the adapter's sole `packageResolution` claims, and adds the adapter to `adaptersWithoutPackageResolution`.

---

## 4. Spec Dependency Chain & Global Consistency

| Dependency / Global Spec       | Status     | Notes                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core:config`                  | Consistent | `WorkspacePackageConfig` (`false \| { ecosystem: string; name: string }`) aligns with `SpecdWorkspaceGraphConfig.package` and is forwarded verbatim by `buildProjectGraphConfig`.                                                                                                                                                                                        |
| `code-graph:symbol-model`      | Consistent | `FileNode`, `SymbolNode`, `PublicBinding`, `LocalBinding`, and `ResolutionStep` (`import:package`) align with `PackageImportResolver` and `IndexCodeGraph`.                                                                                                                                                                                                              |
| `default:_global/architecture` | Warning    | `IndexCodeGraph` (`application/use-cases/`) imports `node:fs` directly, including newly added `realpathSync` (see `code-graph:indexer` Warning 1).                                                                                                                                                                                                                       |
| `default:_global/testing`      | Info       | Tests follow Vitest, `test/` layout, `.spec.ts` naming, `os.tmpdir()` + `afterEach` cleanup, and no snapshots. Minor note: `packages/code-graph/test/application/services/package-import-resolver.spec.ts:46, 96, 285` uses partial `as unknown as IndexSession` / `as unknown as LanguageAdapter` casts (domain value-object/interface doubles rather than port mocks). |

---

## 5. Summary Counts

| Spec                                            | Critical |              Warning               | Info  | Missing / Weak Tests |
| ----------------------------------------------- | :------: | :--------------------------------: | :---: | :------------------: |
| `code-graph:language-adapter`                   |    0     |                 2                  |   1   |          2           |
| `code-graph:workspace-integration`              |    0     |                 0                  |   1   |          1           |
| `code-graph:indexer`                            |    0     |                 2                  |   1   |          4           |
| Global / Cross-Spec (`architecture`, `testing`) |    0     | 0 _(deduplicated with indexer W1)_ |   1   |          0           |
| **Total**                                       |  **0**   |               **4**                | **4** |        **7**         |

<!-- END _partial-code-graph-core.md -->

---

<!-- BEGIN _partial-adapters.md -->

# Spec Compliance Audit — Batch: `adapters`

- **Change:** `graph-package-identity-ecosystem`
- **Assigned Specs:**
  1. `code-graph:typescript-language-adapter`
  2. `code-graph:python-language-adapter`
  3. `code-graph:go-language-adapter`
  4. `code-graph:php-language-adapter`
- **Dependency / Global Specs Checked:** `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, `default:_global/testing`
- **Verification Run:** `pnpm --filter @specd/code-graph exec vitest run` on 7 adapter & package-resolution test suites — **7/7 files passed (544/544 tests)**.

---

## Overall Summary Counts

| Spec                                     | Critical | Warning |  Info | Missing Tests |
| ---------------------------------------- | -------: | ------: | ----: | ------------: |
| `code-graph:typescript-language-adapter` |        0 |       0 |     2 |             0 |
| `code-graph:python-language-adapter`     |        0 |       0 |     0 |             0 |
| `code-graph:go-language-adapter`         |        0 |       0 |     0 |             0 |
| `code-graph:php-language-adapter`        |        0 |       0 |     1 |             0 |
| **Total**                                |    **0** |   **0** | **3** |         **0** |

> **Prior PHP Warnings Status:** All 3 prior PHP warnings are **fully resolved** and verified by passing unit and integration tests:
>
> 1. Standalone nameless `composer.json` skipped-manifest diagnostic (`php-language-adapter.ts:2371-2374`, `php-language-adapter.spec.ts:2736-2751`).
> 2. 3-workspace nested PHP `entrySurface` unit & integration tests (`php-language-adapter.spec.ts:2753-2796`, `index-code-graph-package-resolution.spec.ts:1135-1197`).
> 3. PHP `graph.package` override integration test (`index-code-graph-package-resolution.spec.ts:1154-1197`).

---

## 1. `code-graph:typescript-language-adapter`

### Requirements Summary

- Handles `.ts`, `.tsx`, `.js`, `.jsx`; single parse per file with immediate `session.parserResources.register(sgRoot)` and compact serializable `FileAnalysisDraft`.
- `resolutionManifests()` returns `['package.json']`.
- `packageResolution` facet declares `ecosystem: 'npm'` (exact identity), bounded `identity()` skipping nameless `package.json` with diagnostic, single-read compact `prepare()`, scoped/bare `matchSpecifier()`, and `entrySurface()` projecting published `exports`/`main` (with `import`/`default`/`types`, `dist`→`src`, `.d.ts`→`.ts`) across all claiming `request.workspaces` sharing `request.packageRoot` (most specific `codeRoot` first).
- `reExportLinking.link` resolves non-relative re-exports via `context.resolvePackageEntries(importerWorkspace, specifier)` for `'npm'` ecosystem isolation.
- `resolveImports` delegates non-relative imports to `context.packageEntryFiles` and `context.resolvePackageExport`, handling default, namespace, type-only, side-effect, dynamic, require, and re-export dependencies.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'npm'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:749-809`, `839-871`, `3241-3319`, `3371-3430`, `3453-3560`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:3385-3387`.
- `reExportLinking.link`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:906-916`, `3075-3215` (uses `context.resolvePackageEntries` at L3203-3208).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:1602-1792`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:998-1000`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:**
  1. **`analyzeFile` invokes `prepareWorkspaceManifest` (pre-existing I/O boundary note)** — `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:1001-1011`.
     - _Spec drift evidence:_ `code-graph:language-adapter` states that I/O is permitted only in `identity` and `prepare`, while `analyzeFile` should not perform I/O. The pre-existing call in `analyzeFile` supports direct unit tests that invoke `analyzeFile` without running `prepare`.
     - _Implementation note:_ Session caching (`manifests.has(workspace.codeRoot)` at L758) ensures each manifest is still read at most once per run, and `entrySurface` performs zero I/O.
  2. **Nameless `package.json` with `graph.package: { ecosystem: 'npm', name }` override** — `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:773-785`.
     - _Evidence:_ `prepareWorkspaceManifest` returns `{ kind: 'skip' }` when `package.json` lacks a non-empty `name`. If a workspace has a nameless `package.json` containing `exports`/`main` and sets `graph.package: { ecosystem: 'npm', name: '...' }`, `entrySurface` will skip the workspace because `manifests.get(codeRoot)` is `null` (overriding an already-named `package.json` works normally). Neither spec requires nameless `package.json` fallback (unlike PHP's explicit nameless Composer fallback), so this is informational only.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/typescript-language-adapter.spec.ts` (128 tests passing, including `TypeScript package resolution hardening` L2502-2799 and `Parser-owned resource registration` L3068) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (TS entry surface & facet shape).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (npm/pypi isolation L684 & L946, nested workspaces sharing root `package.json` L728, `ambiguous-package` collision L774, `graph.package` false & override L811 & L882, TS barrel re-export ecosystem isolation L946) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 2 | Missing Tests: 0

---

## 2. `code-graph:python-language-adapter`

### Requirements Summary

- Handles `.py` and `.pyi`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['pyproject.toml']`.
- `packageResolution` facet declares `ecosystem: 'pypi'` and PEP 503 `normalizeIdentity` (lowercase ASCII, collapse `[-_.]+` to `-`), bounded `identity()` reading `[project].name` only and reporting skipped manifests via `report`, `prepare()` (no-op permitted), normalized `matchSpecifier()`, and I/O-free `entrySurface()` over `request.workspaces` checking `src/<topLevel>` and `<topLevel>` (preferring `.py` over `.pyi`).
- `reExportLinking.link` resolves intra-package absolute routes via `context.resolvePackageEntries(importerWorkspace, route.module)` and supports static `__all__` filtering.
- `resolveImports` uses `context.packageEntryFiles` / `context.resolvePackageExport`, supports submodule imports, emits `import:package` steps only when a local binding exists, and surfaces `ambiguous-package` diagnostics.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'pypi'`, `normalizeIdentity`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:580-618`, `2508-2594`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:2526-2528`.
- `reExportLinking.link` & `resolvePythonRoute`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:657-659`, `1142-1271` (uses `context.resolvePackageEntries` at L1258-1265).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:1418-1537`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:740-742`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/python-language-adapter.spec.ts` (108 tests passing, including `[project].name` vs `[tool.poetry].name` L654-715, skipped `pyproject.toml` diagnostic L1519-1535, re-export linking & `__all__` L1847-2265) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (Python entry surface L258-335, deleted `pyproject.toml` L525).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (npm/pypi isolation L684 & L946, intra-package absolute re-export via `resolvePackageEntries` L946, PEP 503 collision `acme-auth` vs `acme_auth` → `ambiguous-package` L1019) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 0 | Missing Tests: 0

---

## 3. `code-graph:go-language-adapter`

### Requirements Summary

- Handles `.go`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['go.mod']`.
- `packageResolution` facet declares `ecosystem: 'go'`, bounded `identity()` reading and unquoting `module` from `go.mod` with skipped-manifest diagnostics, `prepare()` indexing non-test `.go` directories and module offsets once per run, longest-prefix `matchSpecifier()`, and I/O-free `entrySurface()` projecting `request.packageRoot` across all claiming `request.workspaces` (excluding `_test.go`).
- `resolveImports` delegates to `context.packageEntryFiles` and `context.resolvePackageExport`, reports `ambiguous-package` diagnostics, binds namespace names with explicit-alias > declared-package-name > last-segment precedence, and enforces Go lexical shadowing across `call`, `construct`, and `type` qualified reference facts.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'go'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:530-579`, `641-719`, `2327-2382`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:2346-2348`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:1182-1249`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:822-824`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` (105 tests passing, including `go.mod` manifest/identity/unquoting/offsets L594-650 & L1295-1410, qualified selectors & shadowing L1879-2610, parser resource registration L1860) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (Go entry surface & longest-prefix matching L336-395).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (nested Go workspaces sharing root `go.mod`, Go `graph.package` override without `go.mod`, and Go collision → `ambiguous-package` L1056-1133) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 0 | Missing Tests: 0

---

## 4. `code-graph:php-language-adapter`

### Requirements Summary

- Handles `.php`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['composer.json']`.
- `packageResolution` facet declares `ecosystem: 'composer'`; `identity()` reads `name` from nearest bounded `composer.json` and reports skipped diagnostics for nameless/unparseable `composer.json` files (including standalone nameless manifests).
- `prepare()` selects named manifest first (falling back to nearest nameless `composer.json` only when no named manifest exists within repo bound), reads and parses the chosen `composer.json` once, merges `autoload` before `autoload-dev` keeping all directories, and honors `workspace.packageOverride` (`false` opt-out and `{ ecosystem: 'composer', name }` override).
- `matchSpecifier()` resolves longest PSR-4 prefix among active prepared owners; `entrySurface()` projects PSR-4 candidates onto all claiming `request.workspaces` sharing `request.packageRoot` (most specific `codeRoot` first) in portable `/` form with zero filesystem I/O (including no `realpathSync`).
- `resolveImports()` checks exact `qualifiedNames` first, then `context.packageEntryFiles` (selecting first indexed non-test candidate), then own-PSR-4 fallback only for nameless workspaces when `entries.reason !== 'ambiguous-package'`, surfacing `ambiguous-package` and `not-exported` diagnostics.
- `qualifiedNameResolution.resolveToPath()` reads only session-prepared PSR-4 maps and never falls back to unindexed absolute paths.

### Implementation Status

**Compliant.**

- `inspectComposerManifest` (single-parse, `autoload` + `autoload-dev` merge, portable canonical paths): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:577-638`.
- `packageResolution` (`ecosystem: 'composer'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:645-660`, `2293-2500`.
- Standalone nameless `composer.json` diagnostic fix: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2371-2374`.
- `graph.package` opt-out & override handling in `preparePackages`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2402-2416`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2282-2284`.
- `qualifiedNameResolution`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:674-686`, `2533-2592`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:1083-1175`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:784-786`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:**
  1. **`analyzeFile` invokes `prepareResolutionMetadata` (pre-existing I/O boundary note)** — `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:782`, `2506-2520`.
     - _Spec drift evidence:_ Same pre-existing pattern as `TypeScriptLanguageAdapter`: `analyzeFile` populates session PSR-4 state via `readComposerManifest` when `context.codeRoot !== undefined` so direct `analyzeFile` unit tests work without calling `prepare`. Session caching (`manifestByCodeRoot.has(codeRoot)` at L2301) ensures each manifest is read at most once per run, and Pass 2 (`entrySurface` / `resolveToPath` / `resolveImports`) performs zero filesystem I/O.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` (137 tests passing), including:
  - Single-parse `prepare` + `autoload`/`autoload-dev` merge (L2427), longest-prefix ordering (L2461), own PSR-4 fallback & non-test exclusion (L2544, L2610).
  - Skipped nameless `composer.json` with named parent (L2717) and **standalone nameless `composer.json` diagnostic** (L2736-2751).
  - **3-workspace nested PHP `entrySurface`** (`root`, `app`, `app-web` → `app:src/Service/Mailer.php`) (L2753-2796).
  - `prepare` prefers named `composer.json` over nearest nameless (L2798) and `entrySurface` performs no `realpathSync`/FS I/O (L2830).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:1135-1230` covering **3-workspace nested PHP** (`php-root`, `php-app`, `php-app-web`), **PHP `graph.package` override** (`php-override` → `{ ecosystem: 'composer', name: 'acme/override' }`), and **PHP collision** (`ambiguous-package: 1`, `externalPackageImports: 0`).
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 1 | Missing Tests: 0
<!-- END _partial-adapters.md -->
