# Spec Compliance Audit Report — `graph-package-identity-ecosystem`

- **Mode:** Change (`--change graph-package-identity-ecosystem`)
- **Timestamp:** `20261129-194750`
- **Graph Freshness:** `state: current`, `stale: false`, `contentFresh: true`, `currentRef: 516a0d50c`
- **Specs Audited (9 change specs + global/depth-1 dependencies):**
  - `code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`
  - `core:config`, `core:config-loader`
  - `code-graph:typescript-language-adapter`, `code-graph:python-language-adapter`, `code-graph:go-language-adapter`, `code-graph:php-language-adapter`
- **Partial Reports Preserved:**
  - `_partial-code-graph-core.md`
  - `_partial-core-and-adapters.md`

---

## Executive Summary

### Change-Scoped Verdict: **FULLY COMPLIANT (0 Critical, 0 Warning, 0 Missing Tests)**

| Spec                                     | Batch               | Change-Scoped Critical | Change-Scoped Warning | Change-Scoped Info | Change-Scoped Missing Tests |
| ---------------------------------------- | ------------------- | :--------------------: | :-------------------: | :----------------: | :-------------------------: |
| `code-graph:language-adapter`            | `code-graph-core`   |           0            |           0           |         0          |              0              |
| `code-graph:workspace-integration`       | `code-graph-core`   |           0            |           0           |         0          |              0              |
| `code-graph:indexer`                     | `code-graph-core`   |           0            |           0           |         0          |              0              |
| `core:config`                            | `core-and-adapters` |           0            |           0           |         0          |              0              |
| `core:config-loader`                     | `core-and-adapters` |           0            |           0           |         1          |              0              |
| `code-graph:typescript-language-adapter` | `core-and-adapters` |           0            |           0           |         1          |              0              |
| `code-graph:python-language-adapter`     | `core-and-adapters` |           0            |           0           |         0          |              0              |
| `code-graph:go-language-adapter`         | `core-and-adapters` |           0            |           0           |         0          |              0              |
| `code-graph:php-language-adapter`        | `core-and-adapters` |           0            |           0           |         0          |              0              |
| **Change-Scoped Total**                  |                     |         **0**          |         **0**         |       **2**        |            **0**            |

### Pre-Existing Findings (Outside Change Delta)

- `core:config` / `core:config-loader`: 1 Critical (`createDefaultConfigLoader({ configPath })` forced-mode `probeDir`), 3 Warning (`privacy.excludeActors` default, `SpecdAdapterBinding.type` vs `adapter`, `StorageDirectoryNotFoundError` spec tension/test-env guard), 4 Info, 3 Missing Tests.
- `code-graph:indexer`: 1 Info (pre-existing `node:fs` imports unrelated to workspace accessibility or package resolution).
- `code-graph:typescript-language-adapter` / `code-graph:php-language-adapter`: 2 Info (pre-existing `analyzeFile` manifest preparation fallback for direct unit tests).

### Prior Audit Remediation Verification

- **W1 (`PackageWorkspace.packageOverride`):** Resolved (`spec.md.delta.yaml`, `docs/code-graph/language-adapters.md`, `language-adapters-docs.spec.ts`).
- **W2 (`INVALID_LANGUAGE_ADAPTER` docs table & `'ambiguous-package'` test):** Resolved (`docs/code-graph/language-adapters.md`, `language-adapters-docs.spec.ts`).
- **W3 (`realpathSync` moved out of `IndexCodeGraph`):** Resolved (`WorkspaceAccessibilitySource.resolveCanonicalPath` + `NodeWorkspaceAccessibilitySource.resolveCanonicalPath`).
- **W4 (Collision diagnostic emission deferred until after `prepare()` / `link()`):** Resolved (`emitPackageCollisionDiagnostics()` at `index-code-graph.ts:1594`).
- **Prior Test Gaps (7/7):** All 7 resolved and passing.

---

## Detailed Findings

<!-- BEGIN _partial-code-graph-core.md -->

# Partial Spec Compliance Audit — `code-graph-core`

- **Change**: `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)
- **Batch**: `code-graph-core`
- **Assigned Specs**:
  1. `code-graph:language-adapter`
  2. `code-graph:workspace-integration`
  3. `code-graph:indexer`
- **Graph Freshness**: `state: current`, `stale: false`, `currentRef: 516a0d50c`
- **Targeted Test Execution**: `pnpm --filter @specd/code-graph exec vitest run ...` — **6/6 test files passed, 100/100 tests passed**

---

## Executive Summary & Counts

### Change-Scoped Findings

| Category                            |            Count |
| ----------------------------------- | ---------------: |
| Critical / Blocker                  |                0 |
| Warnings                            |                0 |
| Unresolved Prior Warnings (W1–W4)   | 0 (4/4 resolved) |
| Unresolved Prior Test Gaps (7 gaps) | 0 (7/7 resolved) |

### Pre-Existing (Outside Change Delta) Observations

| Category                                           |             Count | Notes                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------- | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-existing `node:fs` imports in `IndexCodeGraph` | 1 (informational) | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1-8` imports `readFileSync`, `statSync`, `rmSync`, `existsSync`, `mkdirSync`, `writeFileSync` strictly for pre-existing staging chunks, content hashing, file reading, freshness observation, and document statting. None are used for workspace accessibility probing or canonical-path/manifest resolution in this change's delta. |

---

## Verification of Prior Audit Warnings (W1–W4)

| ID     | Prior Warning                                                                                                                                                                                                                                                              | Status       | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **W1** | `PackageWorkspace.packageOverride` documented in `code-graph:language-adapter` spec and `docs/code-graph/language-adapters.md`                                                                                                                                             | **RESOLVED** | - Spec delta (`deltas/code-graph/language-adapter/spec.md.delta.yaml:36,81`): `PackagePreparationContext` and `ImportResolutionContext` both document `packageOverride` (`false \| { ecosystem, name }` from `workspaces.<name>.graph.package`).<br>- Implementation (`packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:13-22`): `PackageWorkspace.packageOverride?: false \| { readonly ecosystem: string; readonly name: string }`.<br>- Docs (`docs/code-graph/language-adapters.md:82,145`): Documents `{ name, codeRoot, repoRoot?, packageOverride? }` under `prepare(...)` and `workspaces` under "Resolving a package import".<br>- Test (`packages/code-graph/test/docs/language-adapters-docs.spec.ts:63`): Asserts `expect(guide).toContain('packageOverride')`.                                                                                                                                         |
| **W2** | `INVALID_LANGUAGE_ADAPTER` table in `docs/code-graph/language-adapters.md` documents `packageResolution.ecosystem`, `packageResolution.normalizeIdentity`, and `resolutionManifests()` rules, and `language-adapters-docs.spec.ts` asserts them plus `'ambiguous-package'` | **RESOLVED** | - Docs (`docs/code-graph/language-adapters.md:163,191,194-195`): Documents `ambiguous-package` in the unresolved reasons table, and documents `resolutionManifests()`, `packageResolution.ecosystem`, and `packageResolution.normalizeIdentity` in the `INVALID_LANGUAGE_ADAPTER` table.<br>- Test (`packages/code-graph/test/docs/language-adapters-docs.spec.ts:46,59-63`): Asserts `'ambiguous-package'`, `'INVALID_LANGUAGE_ADAPTER'`, `'packageResolution.ecosystem'`, `'packageResolution.normalizeIdentity'`, `'resolutionManifests()'`, and `'packageOverride'`.                                                                                                                                                                                                                                                                                                                                                                   |
| **W3** | `realpathSync` moved out of `IndexCodeGraph` onto `WorkspaceAccessibilitySource` / `NodeWorkspaceAccessibilitySource`                                                                                                                                                      | **RESOLVED** | - `packages/code-graph/src/application/use-cases/index-code-graph.ts`: `realpathSync` is completely removed. `canonicalPath` (lines `1031-1039`) delegates to `this.workspaceAccessibility.resolveCanonicalPath(abs)` with safe fallback to `abs`.<br>- `packages/code-graph/src/application/ports/workspace-accessibility-source.ts:21-23`: Declares `resolveCanonicalPath(targetPath: string): string` defaulting to `resolve(targetPath)`.<br>- `packages/code-graph/src/infrastructure/fs/node-workspace-accessibility-source.ts:30-37`: Overrides `resolveCanonicalPath` using `realpathSync(abs)` with fallback to `abs`.<br>- **Pre-existing note**: Remaining `node:fs` imports in `index-code-graph.ts:1-8` (`readFileSync`, `statSync`, `rmSync`, `existsSync`, `mkdirSync`, `writeFileSync`) are strictly pre-existing outside this change's delta (lines `278-304`, `338`, `794`, `804`, `1301`, `1908-1921`, `2107`, `2349`). |
| **W4** | Package identity collision diagnostic emission deferred in `IndexCodeGraph` until after `prepare()` and `reExportLinking.link()` complete so purged sole claims do not leave stale collision diagnostics                                                                   | **RESOLVED** | - `packages/code-graph/src/application/use-cases/index-code-graph.ts:1204-1218`: `emitPackageCollisionDiagnostics()` inspects the live `registry` (synchronized via `syncRegistry()` on every `purgeDisabledAdapterClaims()` call).<br>- `index-code-graph.ts:1559-1594`: Runs `prepare()` loop (lines `1559-1575`), then `reExportLinking.link()` loop (lines `1576-1593`), and only then invokes `emitPackageCollisionDiagnostics()` at line `1594`. Purged sole claims from throwing `identity`, `prepare`, or `link` hooks never produce stale collision diagnostics.                                                                                                                                                                                                                                                                                                                                                                  |

---

## Verification of Prior Audit Test Gaps (7 Gaps)

| #   | Test File                                                                                    | Required Coverage                                                                                                                                         | Status   | Evidence                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts`               | Omitted `ecosystem` rejected with `INVALID_LANGUAGE_ADAPTER`                                                                                              | **PASS** | Lines `380-394` (`omittedEco`)                                                                                                                                                                                    |
| 2   | `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts`               | Non-string `ecosystem` rejected with `INVALID_LANGUAGE_ADAPTER`                                                                                           | **PASS** | Lines `396-410` (`nonStringEco`)                                                                                                                                                                                  |
| 3   | `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts`               | Valid `normalizeIdentity` function accepted and preserved                                                                                                 | **PASS** | Lines `412-424` (`validNormalizer`)                                                                                                                                                                               |
| 4   | `packages/code-graph/test/application/services/build-project-graph-config.spec.ts`           | Omitted `package` stays `undefined`                                                                                                                       | **PASS** | Lines `159-179` (`omitted` workspace with `graph: {}`)                                                                                                                                                            |
| 5   | `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` | Polyglot multi-ecosystem override coexistence (`graph.package` overrides one ecosystem while another ecosystem in the same workspace is still discovered) | **PASS** | Lines `1234-1278` (`keeps other ecosystems discovered when graph.package overrides one ecosystem on a polyglot workspace`)                                                                                        |
| 6   | `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` | Non-fatal `identity(..., report)` callback forwarding without disabling adapter                                                                           | **PASS** | Lines `1280-1338` (`forwards non-fatal identity report diagnostics without disabling the adapter`)                                                                                                                |
| 7   | `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` | End-to-end proximity disambiguation by nearest ancestor `codeRoot`, AND `reExportLinking.link()` throw claim-purge without stale collision diagnostic     | **PASS** | Lines `1340-1380` (`disambiguates a real collision end-to-end by nearest ancestor codeRoot`) and lines `1382-1455` (`purges sole claims and avoids stale collision diagnostics when reExportLinking.link throws`) |

---

## Spec-by-Spec Compliance Matrix

### 1. `code-graph:language-adapter`

| Requirement (Delta Scope)                                                                                                                                                                                                                                      | Status        | Implementation & Test Evidence                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Adapter facet model** (metadata property `ecosystem`, explicitly declared optional hook `normalizeIdentity?`, failure isolation & claim purge)                                                                                                               | **COMPLIANT** | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:90-144`; `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts:210-227`; `packages/code-graph/src/application/use-cases/index-code-graph.ts:1095-1098,1178-1185,1568-1574,1585-1592`.                                                     |
| **Package resolution facet** (`ecosystem`, `normalizeIdentity?`, `identity` returning `PackageIdentityClaim`, `prepare` with `PackageWorkspace.packageOverride`, ecosystem-isolated `matchSpecifier`, multi-workspace `PackageEntryRequest` in `entrySurface`) | **COMPLIANT** | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:13-144`; `packages/code-graph/src/application/services/package-import-resolver.ts:171-228`; `docs/code-graph/language-adapters.md:63-102`.                                                                                                                  |
| **Re-export linking facet** (`ReExportLinkContext.resolvePackageEntries(importerWorkspace, specifier)` replacing flat `packageToWorkspace`)                                                                                                                    | **COMPLIANT** | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:212-223`; `packages/code-graph/src/application/services/package-import-resolver.ts:114-118`; `packages/code-graph/src/application/use-cases/index-code-graph.ts:1579-1582`.                                                                                 |
| **Package import resolution context** (no flat `packageToWorkspace`, `workspaces` includes `packageOverride`, `ambiguous-package` reason counted/sampled as failure while `package-unknown` stays external)                                                    | **COMPLIANT** | `packages/code-graph/src/domain/value-objects/language-adapter.ts:49-67`; `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts:251-258`; `packages/code-graph/src/application/use-cases/index-code-graph.ts:1230-1247`; `packages/code-graph/test/application/services/package-import-resolver.spec.ts:368-581`. |
| **Package identity extraction** (all adapters queried, `(ecosystem, normalizedName)` grouping by canonical `manifestPath`, no collision for shared manifest or cross-ecosystem same names, real collision retained & diagnosed)                                | **COMPLIANT** | `packages/code-graph/src/application/use-cases/index-code-graph.ts:1046-1218`; `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:685-811`.                                                                                                                                                 |
| **Adapter registry** (`INVALID_LANGUAGE_ADAPTER` validation for `packageResolution.ecosystem` non-empty trimmed string and optional `normalizeIdentity` function, leaving registry unchanged on failure)                                                       | **COMPLIANT** | `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts:210-227`; `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts:328-424`.                                                                                                                                                            |
| **Adding a language adapter** (`docs/code-graph/language-adapters.md` parity with spec)                                                                                                                                                                        | **COMPLIANT** | `docs/code-graph/language-adapters.md:19,56-58,77-85,137-147,159-168,186-196`; `packages/code-graph/test/docs/language-adapters-docs.spec.ts:13-65`.                                                                                                                                                                                 |

### 2. `code-graph:workspace-integration`

| Requirement (Delta Scope)                                                                                                                                        | Status        | Implementation & Test Evidence                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cross-workspace import resolution** (ecosystem-namespaced manifest registry, nested workspaces sharing one manifest, `ambiguous-package` vs `package-unknown`) | **COMPLIANT** | `packages/code-graph/src/application/services/package-import-resolver.ts:128-228`; `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:686-811,948-1232`.                                                                                                        |
| **WorkspaceIndexTarget / ProjectGraphConfig** (`WorkspacePackageConfig` type and optional `package` field forwarded by `buildProjectGraphConfig`)                | **COMPLIANT** | `packages/code-graph/src/domain/value-objects/index-options.ts:16-23,120-124`; `packages/code-graph/src/application/services/build-project-graph-config.ts:66`; `packages/code-graph/test/application/services/build-project-graph-config.spec.ts:134-180`.                                              |
| **Canonical module and package resolution identity** (`graph.package` overrides participate in resolution identity and derivation fingerprint)                   | **COMPLIANT** | `packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts:46,152`; `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts:61,112,202`; `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:864-882`. |

### 3. `code-graph:indexer`

| Requirement (Delta Scope)                                                                                                                                                                                                                                                                                                                                                                                                                               | Status        | Implementation & Test Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Discovery fingerprint uses effective config** (per-workspace `package` override/opt-out included in `NormalizedWorkspaceFingerprint`)                                                                                                                                                                                                                                                                                                                 | **COMPLIANT** | `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts:61,112,202` (both `computeGraphFingerprint` and `computeWorkspaceFingerprint`); `packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts` (26/26 passing); `index-code-graph-package-resolution.spec.ts:864-882`.                                                                                                                                       |
| **Cross-workspace package resolution** (`graph.package: false` opt-out, `{ ecosystem, name }` synthetic override without blocking other ecosystems, manifest grouping, real collision retention + proximity disambiguation + `ambiguous-package`, partial runs over `configuredWorkspaces`, `WorkspaceAccessibilitySource` port for accessibility & canonical paths, non-fatal `report` forwarding, failure isolation & deferred collision diagnostics) | **COMPLIANT** | `packages/code-graph/src/application/use-cases/index-code-graph.ts:974-1263,1559-1595`; `packages/code-graph/src/application/ports/workspace-accessibility-source.ts:6-24`; `packages/code-graph/src/infrastructure/fs/node-workspace-accessibility-source.ts:9-38`; `packages/code-graph/src/application/services/package-import-resolver.ts:87-276`; `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (30/30 passing). |

---

## Test Run Summary

Command:

```bash
pnpm --filter @specd/code-graph exec vitest run \
  test/docs/language-adapters-docs.spec.ts \
  test/infrastructure/tree-sitter/adapter-registry.spec.ts \
  test/application/services/build-project-graph-config.spec.ts \
  test/application/services/package-import-resolver.spec.ts \
  test/application/use-cases/index-code-graph-package-resolution.spec.ts \
  test/application/use-cases/compute-graph-fingerprint.spec.ts
```

Results:

- `test/docs/language-adapters-docs.spec.ts`: **4 passed**
- `test/infrastructure/tree-sitter/adapter-registry.spec.ts`: **22 passed**
- `test/application/services/build-project-graph-config.spec.ts`: **5 passed**
- `test/application/services/package-import-resolver.spec.ts`: **13 passed**
- `test/application/use-cases/index-code-graph-package-resolution.spec.ts`: **30 passed**
- `test/application/use-cases/compute-graph-fingerprint.spec.ts`: **26 passed**
- **Total**: **6/6 files, 100/100 tests passed**.
<!-- END _partial-code-graph-core.md -->

---

<!-- BEGIN _partial-core-and-adapters.md -->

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
<!-- END _partial-core-and-adapters.md -->
