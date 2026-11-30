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
