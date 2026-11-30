# Spec Compliance Audit — Batch: `core-and-adapters` (`graph-package-identity-ecosystem`)

- **Change:** `graph-package-identity-ecosystem`
- **Audit Pass:** Post-tasks 9.1–9.5 regression & compliance confirmation
- **Assigned Specs (6):**
  1. `core:config`
  2. `core:config-loader`
  3. `code-graph:typescript-language-adapter`
  4. `code-graph:python-language-adapter`
  5. `code-graph:go-language-adapter`
  6. `code-graph:php-language-adapter`
- **Dependency / Global Specs Checked:** `core:spec-id-format`, `core:vcs-adapter-port`, `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, `default:_global/testing`, `default:_global/docs`
- **Graph Index Status:** `state: current`, `stale: false`, `lastIndexedRef: 516a0d50c`
- **Verification Runs:**
  - `@specd/core`: `pnpm --filter @specd/core exec vitest run test/infrastructure/fs/config-loader.spec.ts test/infrastructure/fs/config-loader-root-containment.spec.ts test/application/ports/config-schema.spec.ts test/infrastructure/fs/config-writer.spec.ts` — **4/4 files passed (179/179 tests)**.
  - `@specd/code-graph`: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/typescript-language-adapter.spec.ts test/infrastructure/tree-sitter/python-language-adapter.spec.ts test/infrastructure/tree-sitter/go-language-adapter.spec.ts test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/infrastructure/tree-sitter/package-resolution.spec.ts test/application/use-cases/index-code-graph-package-resolution.spec.ts test/application/use-cases/package-resolution.spec.ts` — **7/7 files passed (548/548 tests)**.
- **Regression Check (Tasks 9.1–9.5):** Tasks 9.1–9.5 modified docs/tests, `WorkspaceAccessibilitySource`, `NodeWorkspaceAccessibilitySource`, `IndexCodeGraph`, `adapter-registry.spec.ts`, `build-project-graph-config.spec.ts`, and `index-code-graph-package-resolution.spec.ts`. Neither `packages/core/src/*` nor any of the 4 built-in language adapter implementations (`typescript-language-adapter.ts`, `python-language-adapter.ts`, `go-language-adapter.ts`, `php-language-adapter.ts`) regressed; all unit and integration suites pass (including the 4 new integration tests added in task 9.4).

---

## Overall Summary Counts

### Change-Scoped Findings (`graph-package-identity-ecosystem`)

| Spec                                     | Critical | Warning | Info  | Missing Tests |
| ---------------------------------------- | :------: | :-----: | :---: | :-----------: |
| `core:config`                            |    0     |    0    |   0   |       0       |
| `core:config-loader`                     |    0     |    0    |   1   |       0       |
| `code-graph:typescript-language-adapter` |    0     |    0    |   1   |       0       |
| `code-graph:python-language-adapter`     |    0     |    0    |   0   |       0       |
| `code-graph:go-language-adapter`         |    0     |    0    |   0   |       0       |
| `code-graph:php-language-adapter`        |    0     |    0    |   0   |       0       |
| **Change-Scoped Total**                  |  **0**   |  **0**  | **2** |     **0**     |

### Pre-Existing Findings (Outside Change Scope)

| Spec                                     | Critical | Warning | Info  | Missing Tests |
| ---------------------------------------- | :------: | :-----: | :---: | :-----------: |
| `core:config`                            |    0     |    2    |   3   |       1       |
| `core:config-loader`                     |    1     |    1    |   1   |       2       |
| `code-graph:typescript-language-adapter` |    0     |    0    |   1   |       0       |
| `code-graph:python-language-adapter`     |    0     |    0    |   0   |       0       |
| `code-graph:go-language-adapter`         |    0     |    0    |   0   |       0       |
| `code-graph:php-language-adapter`        |    0     |    0    |   1   |       0       |
| **Pre-Existing Total**                   |  **1**   |  **3**  | **6** |     **3**     |

> **Change-Scoped Verdict:** **FULLY COMPLIANT** — 0 change-scoped Critical, 0 change-scoped Warning, and 0 change-scoped Missing Tests across all 6 assigned specs. No regressions introduced by tasks 9.1–9.5.

---

## 1. `core:config`

### Change-Scoped Requirements Summary

Modifies **Requirement: Workspace-level graph configuration** to add optional `workspaces.<name>.graph.package` (`false` or `{ ecosystem: string, name: string }`):

- `false` opts the workspace out of claiming manifest-discovered package identities without blocking imports.
- `{ ecosystem, name }` (both non-empty strings) overrides manifest discovery for that ecosystem rooted at `codeRoot`, preserving `name` verbatim without project-relative path normalization.
- Layered config resolution (`specd.yaml` + `specd.local.yaml`): later layer's `graph.package` replaces earlier layer's value for that workspace.

### Implementation Status

| Area                                                                                                          | Status                                             | Primary Locations                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Change-scoped:** `SpecdWorkspaceGraphPackageConfig` & `SpecdWorkspaceGraphConfig.package` types and exports | **Compliant**                                      | `packages/core/src/application/specd-config.ts:64-71, 122`, `packages/core/src/application/index.ts:11`, `packages/core/src/public.ts:46`, `packages/sdk/src/core-reexports.ts:33` |
| **Change-scoped:** Schema validation & atomic layer replacement                                               | **Compliant**                                      | `packages/core/src/application/ports/config-schema.ts:115-140, 305-308`, `packages/core/src/infrastructure/fs/config-loader.ts:479`                                                |
| **Change-scoped:** User & reference documentation                                                             | **Compliant**                                      | `docs/guide/workspaces.md:302-320`, `docs/guide/configuration.md:1176`, `docs/guide/configuration-examples.md:185-187, 557-558`, `packages/guide/generated/guides.json`            |
| Pre-existing config features (cascade, workspaces, storage, context, logging, approvals, `ConfigWriter`)      | **Compliant** (except pre-existing findings below) | `packages/core/src/infrastructure/fs/config-cascade.ts`, `packages/core/src/infrastructure/fs/config-loader.ts`, `packages/core/src/infrastructure/fs/config-writer.ts`            |

### Discrepancies

- **Change-Scoped:** None (0 Critical, 0 Warning, 0 Info).
- **Pre-Existing (Outside Change Scope):**
  1. **[Warning — Pre-Existing] `privacy.excludeActors` default not applied on loaded config** (`packages/core/src/application/ports/config-schema.ts:217`, `packages/core/src/infrastructure/fs/config-loader.ts:652`): `core:config` `verify.md` expects `excludeActors` to default to `["specd", "system@getspecd.dev"]` when omitted, whereas `FsConfigLoader` leaves it `undefined`.
  2. **[Warning — Pre-Existing] `SpecdAdapterBinding` property name mismatch in `verify.md` (`type` vs `adapter`)** (`packages/core/src/application/specd-config.ts:189-194`): in-memory binding exposes `adapter: string` while `verify.md` checks `.type`.
  3. **[Info — Pre-Existing] Extra env overrides implemented beyond spec** (`packages/core/src/infrastructure/fs/config-cascade.ts:571-591`): `SPECD_LOG_LEVEL`, `SPECD_CONTEXT_MODE`, `SPECD_LLM_OPTIMIZED`, `SPECD_SCHEMA`.
  4. **[Info — Pre-Existing] Top-level `configPath` configurable in code/docs but undocumented in `core:config` spec** (`packages/core/src/application/ports/config-schema.ts:210`, `packages/core/src/infrastructure/fs/config-loader.ts:373-376`).
  5. **[Info — Pre-Existing] Stale `codeRoot`-relative comment on `largeFilePaths` example in `docs/guide/workspaces.md:313`**.

### Test Coverage & Missing Tests

- **Change-Scoped:** All 3 `core:config` `verify.md` delta scenarios (opt-out `false`, explicit override verbatim preservation, local layer replacement) are covered in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649`. **Missing Tests (Change-Scoped): 0.**
- **Pre-Existing Missing Tests (1):** No test for `privacy.excludeActors` default when `privacy` is configured without `excludeActors`.

### Spec Dependency Chain & Global Consistency

- Consistent with `core:spec-id-format`, `core:vcs-adapter-port`, `default:_global/architecture`, `default:_global/testing`, and `default:_global/docs`. Graph impact confirms `SpecdWorkspaceGraphPackageConfig` is re-exported cleanly from `@specd/core` and `@specd/sdk`.

---

## 2. `core:config-loader`

### Change-Scoped Requirements Summary

Adds **Requirement: Workspace graph package override field**:

- Accept optional `workspaces.<name>.graph.package` (`false` or strict `{ ecosystem, name }` with trimmed-non-blank strings) and expose on `SpecdWorkspaceGraphConfig.package` without defaulting when omitted.
- Reject `package: true`, empty/whitespace-only `ecosystem` or `name`, missing keys, extra keys, or other types with `ConfigValidationError` naming the offending key and location.
- Reject `graph.package` at project root level (`ProjectGraphZodSchema` strict validation).
- Later config layer replaces earlier layer's `workspaces.<name>.graph.package` value atomically.

### Implementation Status

| Area                                                                                       | Status                                             | Primary Locations                                                                                        |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Change-scoped:** `WorkspaceGraphPackageZodSchema` & `WorkspaceGraphZodSchema.package`    | **Compliant**                                      | `packages/core/src/application/ports/config-schema.ts:115-140`                                           |
| **Change-scoped:** Strict project-level `ProjectGraphZodSchema` rejects `graph.package`    | **Compliant**                                      | `packages/core/src/application/ports/config-schema.ts:142-151`                                           |
| **Change-scoped:** Atomic overlay replacement in `deepMergeRawConfig`                      | **Compliant**                                      | `packages/core/src/application/ports/config-schema.ts:305-308`                                           |
| **Change-scoped:** Verbatim mapping & omitted key absence in `FsConfigLoader._buildConfig` | **Compliant**                                      | `packages/core/src/infrastructure/fs/config-loader.ts:479`                                               |
| Pre-existing `ConfigLoader` / `FsConfigLoader` / `createDefaultConfigLoader`               | **Compliant** (except pre-existing findings below) | `packages/core/src/composition/config-loader.ts`, `packages/core/src/infrastructure/fs/config-loader.ts` |

### Discrepancies

- **Change-Scoped:**
  - **Critical:** None.
  - **Warning:** None.
  - **Info (1):** Zod `z.union` error message for invalid `workspaces.<name>.graph.package` reports `workspaces.<name>.graph.package: Invalid input` (naming key and location as required by spec), while inner refinement messages (`ecosystem must be a non-empty string` / `name must be a non-empty string`) remain inside Zod `unionErrors` (`packages/core/src/application/ports/config-schema.ts:115-127`, `packages/core/src/infrastructure/fs/config-loader.ts:278-285`). Fully compliant with spec; minor diagnostic UX note.
- **Pre-Existing (Outside Change Scope):**
  1. **[Critical — Pre-Existing] `createDefaultConfigLoader({ configPath })` passes file path instead of `path.dirname(options.configPath)` to `createVcsAdapter()`**, causing `rootPath = null` in forced mode (`packages/core/src/composition/config-loader.ts:18-29`).
  2. **[Warning — Pre-Existing] `StorageDirectoryNotFoundError` vs "All errors are ConfigValidationError" tension**, and test-env short-circuit (`NODE_ENV === 'test' || VITEST !== undefined`) in `packages/core/src/infrastructure/fs/config-loader.ts:586-612`.
  3. **[Info — Pre-Existing] `createDefaultConfigLoader` returns `Promise<ConfigLoader>`** while spec prose says "return a `ConfigLoader`" (`packages/core/src/composition/config-loader.ts:15-17`).

### Test Coverage & Missing Tests

- **Change-Scoped:** All 3 `core:config-loader` `verify.md` delta scenarios (valid `false`/object + omitted absence, invalid values with `ConfigValidationError` naming key/location, project-level rejection) are covered by 6 dedicated tests (including 11 invalid variants and atomic layer cascade tests) in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649`. **Missing Tests (Change-Scoped): 0.**
- **Pre-Existing Missing Tests (2):** (1) No unit tests for `createDefaultConfigLoader()`, (2) No unit test for `StorageDirectoryNotFoundError`.

### Spec Dependency Chain & Global Consistency

- Fully aligned with `core:config`, `core:spec-id-format`, `default:_global/architecture`, and `default:_global/testing`.

---

## 3. `code-graph:typescript-language-adapter`

### Change-Scoped Requirements Summary

Modifies **Requirement: Package and build-context boundary**:

- `packageResolution` facet declares `ecosystem: 'npm'`, bounded `identity()` returning `{ name, packageRoot, manifestPath }` and skipping nameless `package.json` with a diagnostic, single-read compact `prepare()` storing canonical `packageRoot` and `codeRootOffset`, scoped/bare `matchSpecifier()`, and `entrySurface()` projecting `exports`/`main` (with `import` > `default`, `types` fallback, `dist`→`src`, `.d.ts`→`.ts`) across all claiming `request.workspaces` sharing `request.packageRoot` (most specific canonical `codeRoot` first).
- `reExportLinking.link` resolves non-relative re-exports via `context.resolvePackageEntries(importerWorkspace, specifier)` for `'npm'` ecosystem isolation.
- `resolutionManifests()` returns `['package.json']`.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'npm'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:749-809, 839-871, 3241-3319, 3371-3430, 3453-3560`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:3385-3387`.
- `reExportLinking.link`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:906-916, 3075-3215` (calls `context.resolvePackageEntries` at L3203-3208).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:1602-1792`.

### Discrepancies

- **Change-Scoped:**
  - **Critical:** None.
  - **Warning:** None.
  - **Info (1):** Nameless `package.json` with `graph.package: { ecosystem: 'npm', name }` override (`typescript-language-adapter.ts:773-785`): `prepareWorkspaceManifest` skips nameless `package.json`, so `entrySurface` returns empty if a workspace overrides an unnamed `package.json` (overriding a named `package.json` works normally). Not required by spec; informational only.
- **Pre-Existing (Outside Change Scope):**
  - **Info (1):** `analyzeFile` invokes `prepareWorkspaceManifest` (`typescript-language-adapter.ts:1001-1011`) to support direct `analyzeFile` unit tests; session caching ensures at-most-once read per manifest and `entrySurface` performs zero I/O.

### Test Coverage & Missing Tests

- **Unit tests:** `typescript-language-adapter.spec.ts` (128/128 passed), `package-resolution.spec.ts` (34/34 passed).
- **Integration tests:** `index-code-graph-package-resolution.spec.ts` (30/30 passed — covers nested workspaces sharing `package.json`, npm/pypi isolation, TS barrel re-export isolation, `ambiguous-package`, `graph.package` opt-out & override, multi-ecosystem coexistence, proximity disambiguation) and `package-resolution.spec.ts` (6/6 passed).
- **Missing Tests:** 0.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

---

## 4. `code-graph:python-language-adapter`

### Change-Scoped Requirements Summary

Modifies **Requirement: Imports and package resolution**:

- `packageResolution` facet declares `ecosystem: 'pypi'` and PEP 503 `normalizeIdentity` (lowercase ASCII, collapse `[-_.]+` to `-`).
- Bounded `identity()` reads `[project].name` from nearest `pyproject.toml`, returning `{ name, packageRoot, manifestPath }` and reporting skipped manifests via `report`.
- Normalized `matchSpecifier()`, I/O-free `entrySurface()` over `request.workspaces` checking `src/<topLevel>` and `<topLevel>` (preferring `.py` over `.pyi`).
- `reExportLinking.link` resolves intra-package absolute routes via `context.resolvePackageEntries(importerWorkspace, route.module)` for `'pypi'` ecosystem isolation.
- `resolveImports` surfaces `ambiguous-package` diagnostics and emits `import:package` steps only when a local binding exists.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'pypi'`, `normalizeIdentity`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:580-618, 2508-2594`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:2526-2528`.
- `reExportLinking.link` & `resolvePythonRoute`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:657-659, 1142-1271` (uses `context.resolvePackageEntries` at L1258-1265).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:1418-1537`.

### Discrepancies

- **Change-Scoped:** None (0 Critical, 0 Warning, 0 Info).
- **Pre-Existing:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `python-language-adapter.spec.ts` (108/108 passed), `package-resolution.spec.ts` (34/34 passed).
- **Integration tests:** `index-code-graph-package-resolution.spec.ts` (30/30 passed — covers PEP 503 `acme-auth` vs `acme_auth` collision → `ambiguous-package`, npm/pypi isolation, intra-package absolute re-export via `resolvePackageEntries`), `package-resolution.spec.ts` (6/6 passed).
- **Missing Tests:** 0.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

---

## 5. `code-graph:go-language-adapter`

### Change-Scoped Requirements Summary

Modifies **Requirement: Package identity, exports, and imports**:

- `packageResolution` facet declares `ecosystem: 'go'`, bounded `identity()` reading and unquoting `module` from `go.mod` returning `{ name, packageRoot, manifestPath }` with skipped-manifest diagnostics.
- `prepare()` builds per-workspace directory index and stores canonical `codeRoot` and module offsets once per run.
- Longest-prefix `matchSpecifier()`, I/O-free `entrySurface()` projecting `request.packageRoot` across all claiming `request.workspaces` (supporting nested workspaces and `graph.package` overrides without `go.mod`, excluding `_test.go`).
- `resolveImports` delegates to `packageEntryFiles` / `resolvePackageExport`, reports `ambiguous-package` diagnostics, and preserves namespace precedence & Go lexical shadowing.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'go'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:530-579, 641-720, 2327-2382`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:2346-2348`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:1182-1249`.

### Discrepancies

- **Change-Scoped:** None (0 Critical, 0 Warning, 0 Info).
- **Pre-Existing:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `go-language-adapter.spec.ts` (105/105 passed), `package-resolution.spec.ts` (34/34 passed).
- **Integration tests:** `index-code-graph-package-resolution.spec.ts` (30/30 passed — covers nested Go workspaces sharing root `go.mod`, Go `graph.package` override without `go.mod`, and Go collision → `ambiguous-package`), `package-resolution.spec.ts` (6/6 passed).
- **Missing Tests:** 0.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

---

## 6. `code-graph:php-language-adapter`

### Change-Scoped Requirements Summary

Modifies **Requirement: Namespaces, use aliases, and Composer resolution**:

- `packageResolution` facet declares `ecosystem: 'composer'`; bounded `identity()` reads `name` from nearest `composer.json`, returning `{ name, packageRoot, manifestPath }` and reporting skipped-manifest diagnostics for nameless `composer.json` (including standalone nameless manifests).
- `prepare()` selects named manifest first (falling back to nearest nameless `composer.json` only when no named manifest exists within repo bound), parses the chosen `composer.json` once, merges `autoload` before `autoload-dev` preserving all directories, and honors `workspace.packageOverride` (`false` opt-out and `{ ecosystem: 'composer', name }` override).
- `matchSpecifier()` resolves longest PSR-4 prefix among active prepared owners; `entrySurface()` projects PSR-4 candidates onto all claiming `request.workspaces` sharing `request.packageRoot` (most specific canonical `codeRoot` first) in portable `/` form with zero filesystem I/O (including no `realpathSync`).
- `resolveImports()` checks exact `qualifiedNames` first, then `packageEntryFiles` (selecting first indexed non-test candidate), then own-PSR-4 fallback only for nameless workspaces when `entries.reason !== 'ambiguous-package'`, surfacing `ambiguous-package` and `not-exported` diagnostics.

### Implementation Status

**Compliant.**

- `inspectComposerManifest` (single-parse, `autoload` + `autoload-dev` merge, portable canonical paths): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:577-638`.
- `packageResolution` (`ecosystem: 'composer'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:645-660, 2293-2500`.
- Standalone nameless `composer.json` diagnostic: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2371-2374`.
- `graph.package` opt-out & override handling in `preparePackages`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2402-2416`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2282-2284`.
- `qualifiedNameResolution`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:674-686, 2533-2592`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:1083-1175`.

### Discrepancies

- **Change-Scoped:** None (0 Critical, 0 Warning, 0 Info).
- **Pre-Existing (Outside Change Scope):**
  - **Info (1):** `analyzeFile` invokes `prepareResolutionMetadata` (`php-language-adapter.ts:782, 2506-2520`) to support direct `analyzeFile` unit tests; session caching ensures at-most-once read per manifest and Pass 2 (`entrySurface` / `resolveToPath` / `resolveImports`) performs zero filesystem I/O.

### Test Coverage & Missing Tests

- **Unit tests:** `php-language-adapter.spec.ts` (137/137 passed — includes standalone nameless `composer.json` diagnostic, 3-workspace nested `entrySurface`, single-parse `prepare`, `autoload`/`autoload-dev` merge, zero-I/O `entrySurface`), `package-resolution.spec.ts` (34/34 passed).
- **Integration tests:** `index-code-graph-package-resolution.spec.ts` (30/30 passed — covers 3-workspace nested PHP `entrySurface`, PHP `graph.package` override, and PHP collision → `ambiguous-package`), `package-resolution.spec.ts` (6/6 passed).
- **Missing Tests:** 0.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.
