# Spec Compliance Re-Audit Report — Change `graph-package-identity-ecosystem`

- **Change:** `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)
- **Timestamp:** `20261127-173925`
- **Mode:** `--change graph-package-identity-ecosystem` (Post-remediation re-audit)
- **Specs Audited:** 9 change specs (`core:config`, `core:config-loader`, `code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`, `code-graph:typescript-language-adapter`, `code-graph:python-language-adapter`, `code-graph:go-language-adapter`, `code-graph:php-language-adapter`) + 7 global contracts (`default:_global/*`) + documentation

---

## Executive Summary

| Batch                 | Specs Audited | Critical | Warning | Info  |
| :-------------------- | :-----------: | :------: | :-----: | :---: |
| `core`                |       2       |    0     |    0    |   1   |
| `code-graph-core`     |       3       |    0     |    0    |   3   |
| `code-graph-adapters` |       4       |    0     |    2    |   3   |
| **Total**             |     **9**     |  **0**   |  **2**  | **7** |

- **Critical Discrepancies:** **0** (down from 3 in prior audit — all 3 resolved).
- **Warning Discrepancies:** **2** (down from 11 in prior audit):
  1. **W1 (`php-language-adapter`):** Standalone nameless `composer.json` without a named ancestor does not invoke `report(...)` in `PhpLanguageAdapter.getPackageIdentity` (pre-existing `findPackageManifest` fallback behavior).
  2. **W2 (`php-language-adapter`):** The nested-workspace PHP test in `index-code-graph-package-resolution.spec.ts:1135-1182` hits `qualifiedNames` before `entrySurface`, only asserts Pass 1 `localBindings` presence, uses 2 workspaces instead of 3, and omits a PHP `graph.package` override despite the test title.

---

## Detailed Findings

### Batch 1: `core` (`_partial-core.md`)

# Spec Compliance Re-Audit — Batch `core` (`graph-package-identity-ecosystem`)

**Audited Specs:**

1. `core:config` (delta: `Requirement: Workspace-level graph configuration` — `workspaces.<name>.graph.package`)
2. `core:config-loader` (delta: `Requirement: Workspace graph package override field`)

**Global Contracts, Code, Tests & Docs Checked:**

- Global contracts: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/error-handling-conventions`, `default:_global/eslint`
- Source files: `packages/core/src/application/specd-config.ts`, `packages/core/src/application/ports/config-schema.ts`, `packages/core/src/infrastructure/fs/config-loader.ts`, `packages/core/src/application/index.ts`, `packages/core/src/public.ts`, `packages/core/src/index.ts`, `packages/core/src/ports.ts`, `packages/sdk/src/core-reexports.ts`, `packages/sdk/src/index.ts`
- Tests: `packages/core/test/infrastructure/fs/config-loader.spec.ts`, `packages/core/test/application/ports/config-schema.spec.ts` (all 161 tests pass via Vitest)
- Docs: `docs/guide/workspaces.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md`

---

## 1. Requirements Summary

| Spec                 | Requirement                                             | Key Obligations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------- | :------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core:config`        | `Workspace-level graph configuration` (`graph.package`) | Optional per-workspace `graph.package` accepting `false` (opts out of manifest claims without preventing imports) or `{ ecosystem: string, name: string }` (non-empty strings, preserved verbatim without project-relative path normalization, overriding manifest discovery for that ecosystem). In layered config resolution (`specd.yaml` + `specd.local.yaml`), a later layer's `graph.package` value replaces an earlier layer's value for that workspace.                                                                                                                                                          |
| `core:config-loader` | `Workspace graph package override field`                | Accept optional `workspaces.<name>.graph.package` in `specd.yaml` and local config layers; expose on `SpecdWorkspaceGraphConfig.package` verbatim without applying a default when omitted (`'package' in ws.graph === false`). Valid forms: literal `false` or strict `{ ecosystem, name }` where both are non-empty, trimmed-non-blank strings and no extra keys exist. Reject `true`, empty/whitespace-only strings, missing required keys, extra keys, other types, and project-level `graph.package` with `ConfigValidationError` naming the offending key and location. Later cascade layer replaces earlier value. |

---

## 2. Implementation Status

| File                                                               | Status             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :----------------------------------------------------------------- | :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/application/specd-config.ts`                    | Compliant          | Defines `SpecdWorkspaceGraphPackageConfig = false \| { readonly ecosystem: string; readonly name: string }` (lines 64–71) and `SpecdWorkspaceGraphConfig.package?: SpecdWorkspaceGraphPackageConfig` (line 122) with full JSDoc and `readonly` modifiers.                                                                                                                                                                                                                                                                                                                                                       |
| `packages/core/src/application/ports/config-schema.ts`             | Compliant (1 Info) | Defines `WorkspaceGraphPackageZodSchema` (lines 115–127) with `z.literal(false)` unioned with strict `{ ecosystem, name }` trimmed-non-blank validation; wired into `WorkspaceGraphZodSchema` (line 138, `.strict()`) and excluded from `ProjectGraphZodSchema` (lines 142–151, `.strict()`). `deepMergeRawConfig` (lines 296–317) tracks `path` and treats `workspaces.<name>.graph.package` (`key === 'package' && path.length === 3 && path[0] === 'workspaces' && path[2] === 'graph'`) as an atomic replacement leaf rather than recursively merging objects. See I-1 for generic `z.union` error wording. |
| `packages/core/src/infrastructure/fs/config-loader.ts`             | Compliant          | Conditionally spreads `...(ws.graph.package !== undefined ? { package: ws.graph.package } : {})` (line 479), preserving `false` and `{ ecosystem, name }` verbatim without path normalization and omitting the key when absent. Rejects invalid inputs with `ConfigValidationError` formatted with `formatZodPath`.                                                                                                                                                                                                                                                                                             |
| `packages/core/src/application/index.ts`                           | Compliant          | Exports `type SpecdWorkspaceGraphPackageConfig` (line 11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `packages/core/src/public.ts`                                      | Compliant          | Exports `type SpecdWorkspaceGraphPackageConfig` (line 46).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `packages/core/src/index.ts`                                       | Compliant          | Re-exports `./application/index.js` (includes `SpecdWorkspaceGraphPackageConfig`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `packages/core/src/ports.ts`                                       | Compliant          | Re-exports `./application/ports/config-schema.js` (includes `WorkspaceGraphPackageZodSchema` and `deepMergeRawConfig`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `packages/sdk/src/core-reexports.ts` & `packages/sdk/src/index.ts` | Compliant          | Re-exports `type SpecdWorkspaceGraphPackageConfig` from `@specd/core` (`core-reexports.ts:33`), surfaced at `@specd/sdk` root via `export * from './core-reexports.js'`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `docs/guide/workspaces.md`                                         | Compliant          | Documents `graph.package` in the workspace fields table (line 143), prose (lines 302–304), and YAML example (lines 314–320). Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `docs/guide/configuration.md`                                      | Compliant          | Documents `graph.package` in workspace graph prose (lines 585–588) and in the complete configuration reference table (line 1176) with type, default, cascade rule (`Replaces`), and effect. Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                    |
| `docs/guide/configuration-examples.md`                             | Compliant          | Includes `graph.package` in Example 3 (lines 185–187) and Example 6: Exhaustive Reference Configuration (lines 557–560). Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

---

## 3. Discrepancies

### Critical

_None._

### Warning

_None._ (All 3 warnings from the prior audit — atomic replacement in `deepMergeRawConfig`, missing `graph.package` entries in `docs/guide/configuration.md` reference table and `docs/guide/configuration-examples.md` Example 6, and missing `SpecdWorkspaceGraphPackageConfig` re-export in `@specd/sdk` — have been verified as resolved.)

### Info

#### I-1 — Info: Zod `z.union` error message emits generic `"Invalid input"` for `package: true`, missing required keys, and wrong types

- **Specs:**
  - `core:config-loader` (`Requirement: Workspace graph package override field`): _"The loader MUST reject `package: true`, empty or whitespace-only `ecosystem` or `name`, missing required keys, extra keys, or any other type with a `ConfigValidationError` naming the offending key and location."_
  - `default:_global/error-handling-conventions` (`Requirement: Actionable Messaging`): _"Error messages MUST be descriptive and, whenever possible, tell the user how to fix the problem."_
- **Code:** `packages/core/src/application/ports/config-schema.ts:115-127` (`WorkspaceGraphPackageZodSchema`) + `packages/core/src/infrastructure/fs/config-loader.ts:276-286`.
  - For empty/blank strings (`ecosystem: ""`, `name: "   "`), Zod surfaces `workspaces.<name>.graph.package.ecosystem: ecosystem must be a non-empty string` / `...name: name must be a non-empty string`.
  - For extra keys, Zod surfaces `workspaces.<name>.graph.package: Unrecognized key(s) in object: 'extra'`.
  - For `package: true`, `package: "pkg"`, `package: 42`, `package: null`, and missing required keys (`{ ecosystem: 'npm' }` or `{ name: 'pkg' }`), Zod's `z.union` collapses the issue to `workspaces.<name>.graph.package: Invalid input`. It names `workspaces.<name>.graph.package` (key and location), but does not name the missing `ecosystem`/`name` key or explain that valid forms are `false` or `{ ecosystem, name }`.
- **Both Possibilities:**
  - _Code improvement opportunity:_ Replacing `z.union` with a `z.custom` / `superRefine` validator or custom `errorMap` would produce actionable diagnostics naming the missing required key (`ecosystem` or `name`) and the accepted shapes.
  - _Spec interpretation:_ Reporting `workspaces.<name>.graph.package: Invalid input` satisfies naming the offending key (`package`) and its location (`workspaces.<name>.graph.package`) and is consistent with other `z.union` fields in `config-schema.ts`.

---

## 4. Test Coverage & Missing Tests

Executed `pnpm --filter @specd/core exec vitest run test/infrastructure/fs/config-loader.spec.ts test/application/ports/config-schema.spec.ts`: **2 test files passed, 161/161 tests passed** (including all 6 tests under `Requirement: Workspace graph package override field` in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649`).

### Covered Scenarios

- Valid `false` (`workspaces.static.graph.package`) and `{ ecosystem: 'npm', name: '@acme/app' }` (`workspaces.app.graph.package`) forms preserved verbatim; omitted workspace (`default`) is `undefined`.
- Workspace declaring `graph` without `package` (`respectGitignore: false`) omits the `package` key (`'package' in wsGraph === false`).
- Layered cascade (`specd.local.yaml` extending `./specd.yaml`):
  - Object `{ ecosystem: 'npm', name: 'pkg-a' }` replaced by `false`.
  - Atomic replacement of object-over-object: partial object `{ ecosystem: 'pypi' }` in `specd.local.yaml` does not inherit `name` from base and throws `ConfigValidationError`; full object `{ ecosystem: 'pypi', name: 'pkg-b' }` replaces base completely.
- Rejection of 11 invalid forms (`true`, `"pkg"`, `42`, `null`, empty/blank `ecosystem`, empty/blank `name`, missing `name`, missing `ecosystem`, extra key `extra: 1`) with error matching `/workspaces\.default\.graph\.package/`.
- Rejection of project-level `graph.package: false` with `ConfigValidationError`.

### Minor Optional Test Additions (Non-Blocking)

1. **Reverse cascade direction (`false` → `{ ecosystem, name }`):** Base `package: false` replaced by local `package: { ecosystem: 'npm', name: 'pkg-a' }` (already covered structurally by `deepMergeRawConfig`, not explicitly asserted in `config-loader.spec.ts`).
2. **Direct unit test for `deepMergeRawConfig` atomic replacement** in `packages/core/test/application/ports/config-schema.spec.ts` (currently covered via filesystem integration tests in `config-loader.spec.ts`).

---

## 5. Global & Dependency Spec Consistency

| Global Contract                              | Status    | Notes                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`               | Compliant | Hexagonal layer boundaries respected (`application` → `domain` only; `infrastructure` → `application`/`domain`). YAML validated with Zod at the infrastructure boundary. `SpecdWorkspaceGraphPackageConfig` is exported from `@specd/core` (`public.ts`) and re-exported from `@specd/sdk` (`core-reexports.ts` → `index.ts`). |
| `default:_global/conventions`                | Compliant | Strict TS, ESM `.js` imports, named exports only, no `any`, `readonly` properties, `kebab-case` filenames, `ConfigValidationError extends SpecdError`, explicit return types on exported functions (`deepMergeRawConfig`).                                                                                                     |
| `default:_global/cross-platform`             | Compliant | `graph.package.name` is preserved verbatim without filesystem path normalization or separator assumptions; tests use `path.join` and `os.tmpdir()`.                                                                                                                                                                            |
| `default:_global/testing`                    | Compliant | Vitest integration tests in `packages/core/test/infrastructure/fs/config-loader.spec.ts` using `os.tmpdir()` with cleanup, no snapshots, all 161 tests passing.                                                                                                                                                                |
| `default:_global/docs`                       | Compliant | `docs/guide/workspaces.md`, `docs/guide/configuration.md` (prose + reference table), and `docs/guide/configuration-examples.md` (Example 3 + Example 6) are aligned with core config semantics and carry complete frontmatter. JSDoc is present on all new/updated types, properties, and functions.                           |
| `default:_global/error-handling-conventions` | Info      | `ConfigValidationError` conforms to the Specd Error Contract (`specd = true`, `code = 'CONFIG_VALIDATION_ERROR'`). Generic `"Invalid input"` message from `z.union` noted in I-1.                                                                                                                                              |
| `default:_global/eslint`                     | Compliant | No `any`, named exports only, JSDoc present on all new/modified symbols, clean layer imports.                                                                                                                                                                                                                                  |

---

## 6. Summary Counts

- **Requirements checked:** 2 (`core:config` `Workspace-level graph configuration` delta, `core:config-loader` `Workspace graph package override field`) + 7 global contracts + 3 guide docs
- **Compliant:** 2 / 2 core requirements, 7 / 7 global contracts, 3 / 3 guide docs
- **Discrepancies by severity:**
  - **Critical:** 0
  - **Warning:** 0
  - **Info:** 1 (I-1: Zod `z.union` emits generic `"Invalid input"` at `workspaces.<name>.graph.package` for `package: true`, wrong types, and missing required keys instead of naming the missing `ecosystem`/`name` key)
- **Prior audit warnings remediated:** 3 / 3 (`deepMergeRawConfig` atomic replacement, guide reference table & exhaustive example, `@specd/sdk` re-export)
- **Tests:** 161 / 161 passing (`config-loader.spec.ts` + `config-schema.spec.ts`); 0 blocking test gaps (2 minor optional additions noted)

---

### Batch 2: `code-graph-core` (`_partial-code-graph-core.md`)

# Spec-Compliance Audit — Batch `code-graph-core` (Post-Remediation Re-Audit)

**Change:** `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)  
**Audited Specs:**

- `code-graph:language-adapter`
- `code-graph:workspace-integration`
- `code-graph:indexer`

**Test Execution:** `pnpm --filter @specd/code-graph exec vitest run` on all 5 targeted test files — **5 passed (5), 92 passed (92)**.

---

## Requirements Summary

### `code-graph:language-adapter`

1. **Adapter facet model** (`deltas/code-graph/language-adapter/spec.md.delta.yaml`): Allows facet metadata properties (`ecosystem`) and explicitly declared optional hooks (`normalizeIdentity?`); requires all required members of any exposed facet; isolates facet failures (`identity`, `prepare`, `link`) by recording non-fatal `IndexResult.diagnostics`, purging sole claims, disabling package resolution for that adapter, listing it once in `importDiagnostics.adaptersWithoutPackageResolution`, and preserving `reExportLinking` for relative routes.
2. **Package resolution facet**: Adds `ecosystem: PackageEcosystem`, optional `normalizeIdentity?(identity: string): string`, structured `PackageIdentityClaim` (`{ name, packageRoot, manifestPath }`) with optional `report` callback, `prepare(PackagePreparationContext)`, ecosystem-scoped `matchSpecifier`, and multi-workspace `PackageEntryRequest` (`{ specifier, packageName, packageRoot, workspaces, session }`).
3. **Re-export linking facet**: Replaces flat `packageToWorkspace` in `ReExportLinkContext` with `resolvePackageEntries(importerWorkspace: string, specifier: string): PackageEntryResolution`.
4. **Package import resolution context**: Removes `packageToWorkspace` from `ImportResolutionContext`; binds `packageEntryFiles` and `resolvePackageExport` to the importing adapter and workspace; adds `ambiguous-package` to `ImportUnresolvedReason` (counted and sampled in `importDiagnostics`, unlike external `package-unknown`).
5. **Package identity extraction**: Builds an ecosystem-namespaced, manifest-backed registry keyed by `(ecosystem, normalizedName)` → canonical `manifestPath`; groups multi-workspace shared manifests without collision; isolates identical names across ecosystems; preserves real same-ecosystem collisions with non-fatal diagnostics for proximity disambiguation or `ambiguous-package`.
6. **Adapter registry**: Validates atomically that `packageResolution.ecosystem` is a non-empty trimmed string and optional `packageResolution.normalizeIdentity` (when `!== undefined`) is a function, throwing `SpecdError` (`INVALID_LANGUAGE_ADAPTER`) without mutating registry state.

### `code-graph:workspace-integration`

1. **Cross-workspace import resolution**: Resolves package imports via the ecosystem-namespaced, manifest-backed registry (supporting nested workspaces sharing one manifest and `workspaces.<name>.graph.package` overrides), reporting `ambiguous-package` for unresolvable real collisions and never resolving through test files.
2. **WorkspaceIndexTarget**: Adds `WorkspacePackageConfig = false | { readonly ecosystem: string; readonly name: string }` and `package?: WorkspacePackageConfig` to `ProjectGraphConfig.workspaces` entries, forwarded from `SpecdConfig`.
3. **Canonical module and package resolution identity**: Incorporates workspace `graph.package` overrides/opt-outs into canonical resolution identity and derivation fingerprints.

### `code-graph:indexer`

1. **Discovery fingerprint uses effective config**: Includes each workspace's `package` override or opt-out (`false` or `{ ecosystem, name }`) in effective discovery fingerprints.
2. **Cross-workspace package resolution**: Honors `graph.package: false` (skips all adapters for that workspace) and `graph.package: { ecosystem, name }` (synthetic claim rooted at canonical `codeRoot`, overriding only that ecosystem while still querying other ecosystems); covers all `configuredWorkspaces ?? workspaces` in partial runs; disambiguates real collisions by importer workspace, then deepest unique ancestor `codeRoot`, else `ambiguous-package`; purges sole claims of adapters whose `identity`, `prepare`, or `link` throws; counts `ambiguous-package` in `importDiagnostics` and `package-unknown` only in `externalPackageImports`.

---

## Implementation Status

| Spec / Area               | Artifact                                                                                  | Status    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Facet & context contracts | `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`                 | Compliant | Defines `BuiltInPackageEcosystem`, `PackageEcosystem`, `PackageIdentityClaim`, `PackageWorkspace` (with `packageOverride?`), `PackageEntryRequest`, `PackageResolutionFacet` (`ecosystem`, `normalizeIdentity?`), `ReExportLinkContext` (`resolvePackageEntries`), `ImportUnresolvedReason` (with `ambiguous-package`), and `PackageEntryResolution`.                                                                                                                                                                          |
| Core adapter & context    | `packages/code-graph/src/domain/value-objects/language-adapter.ts`                        | Compliant | `ImportResolutionContext` omits `packageToWorkspace` and exposes `workspaces`, `packageEntryFiles`, `resolvePackageExport`.                                                                                                                                                                                                                                                                                                                                                                                                    |
| Public exports            | `packages/code-graph/src/public.ts`                                                       | Compliant | Exports all new facet, ecosystem, claim, and `WorkspacePackageConfig` types.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Index options             | `packages/code-graph/src/domain/value-objects/index-options.ts`                           | Compliant | Defines `WorkspacePackageConfig` and adds `package?: WorkspacePackageConfig` to `ProjectGraphConfig.workspaces`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| Config assembly           | `packages/code-graph/src/application/services/build-project-graph-config.ts`              | Compliant | Forwards `workspace.graph?.package` into `ProjectGraphConfig.workspaces`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Effective graph config    | `packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts` | Compliant | Carries `package?: WorkspacePackageConfig` on `EffectiveWorkspaceGraphConfig`.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Derivation fingerprint    | `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts`      | Compliant | Includes `package: wsGraph?.package ?? null` in both `computeGraphFingerprint` (`normalizeWorkspaceFingerprintInput`) and `computeWorkspaceFingerprint`, triggering `detectFingerprintMismatch` on changes.                                                                                                                                                                                                                                                                                                                    |
| Package import resolver   | `packages/code-graph/src/application/services/package-import-resolver.ts`                 | Compliant | Isolates `knownPackages` by `facet.ecosystem`; normalizes matched names; disambiguates collisions via own workspace → deepest unique ancestor `codeRoot` (correctly handling `..`-prefixed directory names and ties) → `ambiguous-package`; discards unindexed/test entries; exposes `forAdapter` and `forReExportLinking`.                                                                                                                                                                                                    |
| Indexer orchestration     | `packages/code-graph/src/application/use-cases/index-code-graph.ts`                       | Compliant | Builds ecosystem-and-manifest registry across `configuredWorkspaces ?? workspaces`; honors `graph.package: false` and `{ ecosystem, name }`; normalizes via `facet.normalizeIdentity`; groups by canonical `manifestPath`; reports non-fatal collision diagnostics and retains conflicting manifests; isolates `identity`/`prepare`/`link` failures via `purgeDisabledAdapterClaims` and live `syncRegistry()`; counts `ambiguous-package` in `importDiagnostics` and excludes `package-unknown`/`facet-absent` from failures. |
| Adapter validation        | `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts`                  | Compliant | Validates `packageResolution.ecosystem` (non-empty trimmed string) and `packageResolution.normalizeIdentity` (function when defined) before mutating registry state; throws `InvalidLanguageAdapterError` (`INVALID_LANGUAGE_ADAPTER`).                                                                                                                                                                                                                                                                                        |
| Documentation             | `docs/code-graph/language-adapters.md`                                                    | Compliant | Accurately documents ecosystem isolation, `normalizeIdentity?`, structured `PackageIdentityClaim`, multi-workspace `PackageEntryRequest`, `ReExportLinkContext.resolvePackageEntries`, `ambiguous-package`, and updated `zig2` example.                                                                                                                                                                                                                                                                                        |

---

## Discrepancies

### Critical

None.

### Warning

None.

### Info

1. **Adapter registration error table in `docs/code-graph/language-adapters.md` omits `ecosystem` and `normalizeIdentity` rows**
   - **Spec / Code Evidence:** `deltas/code-graph/language-adapter/spec.md.delta.yaml` (L137) and `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts` (L210–227) validate `packageResolution.ecosystem` (non-empty trimmed string) and optional `packageResolution.normalizeIdentity` (function when provided).
   - **Doc Evidence:** `docs/code-graph/language-adapters.md` (L56, L79–80) documents both members in the facet contract, but the illustrative validation table under "Registering an adapter" (L186–193) does not include rows for invalid `ecosystem` or non-function `normalizeIdentity`.
   - **Assessment:** Low impact (the table is illustrative and the facet section already specifies both rules). Adding two rows to the table would make the guide completely self-contained.

2. **No dedicated end-to-end `IndexCodeGraph` test for ancestor `codeRoot` proximity disambiguation**
   - **Spec Evidence:** `deltas/code-graph/indexer/verify.md.delta.yaml` (`Scenario: Real collision disambiguates by importer workspace or nearest ancestor codeRoot`).
   - **Test Evidence:** `packages/code-graph/test/application/services/package-import-resolver.spec.ts` (L414–581) thoroughly unit-tests own-workspace selection, ancestor `codeRoot` selection, deepest-ancestor preference, `..`-prefixed child directory handling, and tie rejection (`ambiguous-package`). `index-code-graph-package-resolution.spec.ts` tests own-workspace collision behavior (L209–245) and unrelated-workspace `ambiguous-package` (L774–809), but does not include an end-to-end `IndexCodeGraph` run where a child workspace disambiguates a real collision via ancestor `codeRoot` proximity.
   - **Assessment:** Low risk because `IndexCodeGraph` passes canonical `workspaceCodeRoots` directly into `PackageImportResolver` (L1044–1046, L1224), which is unit-tested.

3. **No test verifying cross-ecosystem coexistence when `graph.package: { ecosystem, name }` is configured**
   - **Spec Evidence:** `deltas/code-graph/indexer/spec.md.delta.yaml` (L36) and `deltas/core/config/spec.md.delta.yaml` (L75): `graph.package: { ecosystem, name }` overrides manifest discovery for that `ecosystem` while still asking adapters of other ecosystems in the same workspace.
   - **Code Evidence:** `packages/code-graph/src/application/use-cases/index-code-graph.ts` (L1173–1175) correctly skips only adapters where `wsGraphPackage.ecosystem === facet.ecosystem`.
   - **Assessment:** Low risk; implementation is straightforward, though a multi-ecosystem test with an override on one ecosystem would lock in the behavior.

---

## Test Coverage & Missing Tests

All 5 targeted test suites pass (**92/92 tests**):

- `packages/code-graph/test/application/services/package-import-resolver.spec.ts` (13 tests): Covers resolved exports, `not-exported` without name search, `ambiguous` across entries/spaces, deterministic lowest binding id, `package-unknown`, `facet-absent`, `no-entry-surface` (test/unindexed filtering), orphan target, ecosystem isolation of `knownPackages`, real collision disambiguation (own workspace, ancestor `codeRoot`, deepest ancestor, `..`-prefixed child dirs, ties → `ambiguous-package`), and `forReExportLinking`.
- `packages/code-graph/test/application/services/build-project-graph-config.spec.ts` (5 tests): Covers default exclusions, overrides, `maxFileBytes`/`largeFilePaths`, and forwarding `graph.package: false` and `{ ecosystem, name }`.
- `packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts` (26 tests): Covers version/config/manifest hashing, CRLF normalization, built-in adapter manifests, repoRoot bounds, size limits, path semantics, and distinct graph/workspace fingerprints for `graph.package` `undefined` vs `false` vs `{ ecosystem, name }`.
- `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts` (22 tests): Covers registration, replacement, capabilities/policy, core/manifest/facet validation, and rejection of missing/blank `packageResolution.ecosystem` and non-function `packageResolution.normalizeIdentity`.
- `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (26 tests): Covers multi-adapter identity queries, real collisions (TS, Python PEP 503, Go, PHP), VCS repoRoot isolation, partial runs (including unselected `graph.package` overrides/opt-outs), inaccessible workspace port + failure isolation, `identity`/`prepare` failure isolation preserving relative barrel re-exports and purging sole claims, `externalPackageImports` vs `ambiguous-package`, no-I/O linking, cross-ecosystem isolation (npm + pypi), nested workspaces sharing one manifest (TS, Go, PHP), and `graph.package` opt-out/override end-to-end.

**Missing Tests (Optional / Info-level):**

- End-to-end `IndexCodeGraph` test for ancestor `codeRoot` proximity disambiguation of a real collision.
- End-to-end `IndexCodeGraph` test confirming `graph.package: { ecosystem: 'npm', name: '...' }` still allows a `'pypi'` adapter to discover `pyproject.toml` on the same workspace.

---

## Global & Dependency Spec Consistency

- **`core:config` (`deltas/core/config/spec.md.delta.yaml`)**: `workspaces.<name>.graph.package` (`false` or `{ ecosystem: string, name: string }`) matches `WorkspacePackageConfig` in `index-options.ts`, `build-project-graph-config.ts`, `resolve-effective-graph-config.ts`, `compute-graph-fingerprint.ts`, and `index-code-graph.ts` exactly.
- **No legacy `packageToWorkspace` in production code or docs**: `rg "packageToWorkspace"` confirmed zero occurrences in `packages/code-graph/src` and `docs/code-graph` (only test helper compatibility adapters in `packages/code-graph/test/helpers/import-resolution-context.ts` remain for legacy adapter unit tests).
- **Untouched baseline spec sections**: Checked `specs/code-graph/{language-adapter,workspace-integration,indexer}/spec.md` for stale references to `packageToWorkspace` or single-workspace package maps; all targeted requirements are cleanly updated by the deltas.

---

## Summary Counts

| Severity | Count |
| -------- | ----- |
| Critical | 0     |
| Warning  | 0     |
| Info     | 3     |

---

### Batch 3: `code-graph-adapters` (`_partial-code-graph-adapters.md`)

# Spec Compliance Re-Audit: `code-graph-adapters`

**Change:** `20261102-185806-graph-package-identity-ecosystem`
**Batch:** `code-graph-adapters`
**Specs Audited:**

1. `code-graph:typescript-language-adapter`
2. `code-graph:python-language-adapter`
3. `code-graph:go-language-adapter`
4. `code-graph:php-language-adapter`

**Test Verification:** Executed 6 targeted Vitest suites (`typescript-language-adapter.spec.ts`, `python-language-adapter.spec.ts`, `go-language-adapter.spec.ts`, `php-language-adapter.spec.ts`, `package-resolution.spec.ts`, `index-code-graph-package-resolution.spec.ts`): **6/6 files passed (536/536 tests passed)**.

---

## Requirements Summary

| Spec                                     | Delta Requirement                                               | Core Contract Checked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:typescript-language-adapter` | `Requirement: Package and build-context boundary`               | `packageResolution.ecosystem: 'npm'`; `identity` returns `{ name, packageRoot, manifestPath }` via repo-bounded `package.json` walk skipping nameless manifests with diagnostic; `matchSpecifier` handles scoped/bare names; `prepare` reads once per workspace and stores compact `{ name, main, exports, packageRoot, codeRootOffset }`; `entrySurface` projects across claiming `request.workspaces` (most specific `codeRoot` first) with `exports`/`main`, `import`/`default`/`types`, and `dist`→`src` rules; `reExportLinking.link` uses `context.resolvePackageEntries(importerWorkspace, specifier)`; `resolutionManifests()` = `['package.json']`; `buildContext: false`.                                                                                                                                                                                                                                 |
| `code-graph:python-language-adapter`     | `Requirement: Imports and package resolution`                   | `packageResolution.ecosystem: 'pypi'` with PEP 503 `normalizeIdentity`; `identity` reads `[project].name` from repo-bounded `pyproject.toml` walk, returns `{ name, packageRoot, manifestPath }`, skips nameless manifests with `report`; `matchSpecifier` normalizes first dotted segment against known `'pypi'` identities; `entrySurface` performs no FS I/O, searches `request.workspaces` under `<ws>:src/<pkg>` and `<ws>:<pkg>`, prefers `.py` over `.pyi`; `reExportLinking.link` uses `context.resolvePackageEntries(importerWorkspace, specifier)` within the same top-level package; unresolved diagnostics propagate `ambiguous-package`; `resolutionManifests()` = `['pyproject.toml']`.                                                                                                                                                                                                               |
| `code-graph:go-language-adapter`         | `Requirement: Package identity, exports, and imports`           | `packageResolution.ecosystem: 'go'`; `identity` reads unquoted/quoted `module` from repo-bounded `go.mod` walk and returns `{ name, packageRoot, manifestPath }`; `matchSpecifier` uses longest `'go'` module-path prefix; `prepare` builds per-run `.go` directory index and stores canonical `codeRoot` + module offset; `entrySurface` projects `moduleRelativeDir` from `request.packageRoot` onto claiming `request.workspaces`, excluding `_test.go`; `resolveImports` emits `ambiguous-package` on unresolved collision and resolves uppercase qualified selectors via `resolvePackageExport`; `resolutionManifests()` = `['go.mod']`.                                                                                                                                                                                                                                                                       |
| `code-graph:php-language-adapter`        | `Requirement: Namespaces, use aliases, and Composer resolution` | `packageResolution.ecosystem: 'composer'` + `qualifiedNameResolution`; `identity` reads `name` from repo-bounded `composer.json` walk, returns `{ name, packageRoot, manifestPath }`, skips nameless manifests with diagnostic; `prepare` prefers named `composer.json` over nameless fallback in a single read/parse, merges `autoload` before `autoload-dev`, honors `graph.package` override/opt-out; `matchSpecifier` uses longest PSR-4 prefix across active owners; `entrySurface` projects onto claiming `request.workspaces` (most specific `codeRoot` first) with zero FS I/O (no `realpathSync`); `resolveImports` checks exact `qualifiedNames` first, then `packageEntryFiles`, then own-PSR-4 fallback only for nameless workspaces when `reason !== 'ambiguous-package'`, emitting `ambiguous-package` / `not-exported` and no `import:package` steps; `resolutionManifests()` = `['composer.json']`. |

---

## Implementation Status

| Spec                                     | Implementation File                                                                 | Status                           | Notes                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:typescript-language-adapter` | `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts` | **Compliant**                    | All delta requirements implemented cleanly (`ecosystem: 'npm'`, structured claim, compact `prepare`, multi-workspace `entrySurface` sorted by `canonicalRootLength` desc, importer-aware `resolvePackageEntries` in `linkReExports`).                                                                                                           |
| `code-graph:python-language-adapter`     | `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`     | **Compliant**                    | All delta requirements implemented cleanly (`ecosystem: 'pypi'`, PEP 503 `normalizeIdentity`, `[project].name`-only `readPythonProjectName`, `report` on skipped manifests, no-I/O multi-workspace `entrySurface`, importer-aware `resolvePackageEntries` in `resolvePythonRoute`).                                                             |
| `code-graph:go-language-adapter`         | `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`         | **Compliant**                    | All delta requirements implemented cleanly (`ecosystem: 'go'`, quoted/unquoted `readGoModulePath`, single-run `prepare` directory index & canonical roots/offsets, multi-workspace `entrySurface` from `request.packageRoot`, `_test.go` exclusion, `ambiguous-package` diagnostic propagation).                                                |
| `code-graph:php-language-adapter`        | `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`        | **Mostly Compliant (1 Warning)** | Single-read/single-parse `findPackageManifest`, `autoload`/`autoload-dev` merge, `packageOverride` handling, no-FS-I/O multi-workspace `entrySurface`, and own-PSR-4 fallback guard (`reason !== 'ambiguous-package'`) are all implemented. One Warning found in `getPackageIdentity` diagnostic reporting for a lone nameless `composer.json`. |

---

## Discrepancies

### Critical

None.

### Warning

#### W1. `php-language-adapter`: Nameless `composer.json` without a named ancestor does not emit a skipped-manifest diagnostic in `identity()`

- **Spec evidence:**
  - `deltas/code-graph/php-language-adapter/spec.md.delta.yaml` (line 9): "`identity` SHALL read the Composer `name` from the nearest `composer.json` found by the package-root search defined in 'Package resolution facet' of `code-graph:language-adapter` and return `{ name, packageRoot, manifestPath }`; the search is bounded by the repository root of the code root, and a `composer.json` without `name` is skipped with a diagnostic for identity purposes while the walk continues within that bound."
  - `deltas/code-graph/language-adapter/spec.md.delta.yaml` (line 59): "A manifest that cannot be read, cannot be parsed, or lacks the identity field does not yield an identity; it is skipped with a non-fatal diagnostic and the walk continues within the bound."
- **Code evidence:**
  - `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:631-634`: `inspectComposerManifest` returns `{ kind: 'fallback', value: parsed }` when `parsedName === undefined`.
  - `packages/code-graph/src/infrastructure/tree-sitter/find-manifest-field.ts:126-147`: `findPackageManifest` only pushes `fallback.manifestPath` onto `skipped` if a later `match` is found (lines 113–115). When the walk reaches `boundary` with no named `composer.json`, `findPackageManifest` returns `{ match: fallback, skipped: [] }`.
  - `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2368-2377`: `getPackageIdentity` iterates only `result.skipped`, so `report` is never invoked when the sole `composer.json` in the repo bound lacks `name` (even though `getPackageIdentity` returns `undefined`).
- **Both interpretations:**
  - **Code should be updated:** In `getPackageIdentity`, also invoke `report` when `result.match !== undefined && result.match.value.name === undefined` (or use a `match`/`skip` inspector for `identity`, since `identity` never uses a nameless fallback).
  - **Spec could be clarified:** If a standalone nameless `composer.json` (which intentionally uses own-PSR-4 fallback) is not meant to produce a skipped-manifest diagnostic when no parent manifest exists, `php-language-adapter` should explicitly note that a diagnostic is emitted only when a nameless manifest is bypassed on the way to a parent manifest.

#### W2. `php-language-adapter`: Nested-workspace `entrySurface` verify scenario is not actually exercised by the integration test (and PHP `graph.package` override is advertised in the test name but not tested)

- **Spec evidence:**
  - `deltas/code-graph/php-language-adapter/verify.md.delta.yaml` (lines 8–12):
    - `Scenario: Composer root manifest spanning nested workspaces resolves PSR-4 file to owning child workspace` — GIVEN nested workspaces `root`, `app`, and `app-web` sharing one root `composer.json` whose PSR-4 prefix `App\\` maps to `app/src/`, WHEN `entrySurface` runs for `App\\Service\\Mailer` with `packageRoot` and all claiming workspaces, THEN the candidate class file is projected onto the most specific claiming workspace (`app:src/Service/Mailer.php`) without collision.
- **Test evidence:**
  - `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:1135-1182`:
    1. Because `app/src/Service/Mailer.php` declares `namespace App\Service; class Mailer {}`, `PhpLanguageAdapter.resolveImports` (`php-language-adapter.ts:1116-1120`) resolves `use App\Service\Mailer;` via `qualifiedNames.get(imp.specifier)` and `continue`s before ever calling `context.packageEntryFiles` or `entrySurface`.
    2. The assertion on lines 1177–1181 only checks `expect(facts.localBindings.find((b) => b.filePath === 'php-consumer:index.php' && b.localName === 'Mailer')).toBeDefined()`, which succeeds even if resolution did not happen (local bindings are created in Pass 1) and never verifies `entrySurface` projection or `app:src/Service/Mailer.php` file-dependency ownership.
    3. The test only creates 2 workspaces (`php-root` with `app/**` excluded and `php-app`) rather than 3 nested workspaces (`root`, `app`, `app-web`) to prove most-specific `codeRoot` projection order.
    4. The test title (`"Given nested PHP workspaces sharing root composer.json, PHP override, and PHP collision..."`) claims to test a PHP `graph.package` override, but no `package` override is configured in `graphConfig` in that test.
- **Both interpretations:**
  - **Tests should be strengthened:** Add a direct unit test for `PhpLanguageAdapter.packageResolution.entrySurface` with 3 nested workspaces (`root`, `app`, `app-web`) asserting `app:src/Service/Mailer.php` is projected first, and tighten the integration test (including testing a PHP `graph.package` override and asserting resolved import targets / `getImportees`).
  - **Spec is sound:** The verify scenario itself is clear and directly reflects the `entrySurface` contract.

### Info

#### I1. `typescript-language-adapter` & `php-language-adapter`: Eager manifest preparation inside `analyzeFile`

- `TypeScriptLanguageAdapter.analyzeFile` (`typescript-language-adapter.ts:1007`) and `PhpLanguageAdapter.analyzeFile` (`php-language-adapter.ts:782`) eagerly prepare the workspace manifest during Pass 1 and cache it on the session. Because `packageResolution.prepare` checks the session cache (`manifests.has(workspace.codeRoot)` / `manifestByCodeRoot.has(codeRoot)`), each manifest is still read at most once per run. This is benign and preserves unit tests that invoke `analyzeFile` without calling `packageResolution.prepare`, though `code-graph:language-adapter` notes that manifest I/O belongs in `identity` and `prepare`.

#### I2. `php-language-adapter`: Overlapping `autoload` and `autoload-dev` directory path

- In `inspectComposerManifest` (`php-language-adapter.ts:608-611`), if both `autoload` and `autoload-dev` map a prefix to the exact same directory path, `autoloadDevDirs.add(abs)` marks that directory as dev-only, which would exclude it for non-test importers in own-PSR-4 fallback. Unlikely in real Composer projects.

#### I3. Direct unit tests for multi-workspace `entrySurface`

- `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` covers single-workspace `entrySurface` thoroughly for all four adapters, while multi-workspace `entrySurface` is tested via `index-code-graph-package-resolution.spec.ts` for TS, Python, and Go (and not yet exercised for PHP — see W2).

---

## Test Coverage & Missing Tests

| Spec                          | Verify Scenario (from `verify.md.delta.yaml`)                                                   | Test Location                                                                                        | Coverage Status                                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript-language-adapter` | TypeScript package entry resolves across nested workspaces sharing one `package.json`           | `index-code-graph-package-resolution.spec.ts:728-772`                                                | **Covered** (end-to-end; verifies no collision and `greet` binding resolves via child workspace)                                                                                                   |
| `typescript-language-adapter` | TypeScript re-export linking respects npm ecosystem isolation                                   | `index-code-graph-package-resolution.spec.ts:946-1017`                                               | **Covered** (verifies `ts-barrel:src/index.ts` publishes `helper` from npm `utils` alongside pypi `utils`)                                                                                         |
| `python-language-adapter`     | Equal normalized names stay unresolved                                                          | `index-code-graph-package-resolution.spec.ts:1019-1054`; `python-language-adapter.spec.ts:1388-1403` | **Covered** (verifies PEP 503 collision diagnostic in `pypi`, `ambiguous-package: 1`, `externalPackageImports: 0`)                                                                                 |
| `python-language-adapter`     | Python import ignores same-named npm package                                                    | `index-code-graph-package-resolution.spec.ts:946-1017`                                               | **Covered** (verifies `from utils.helpers import run` resolves in `pypi` without collision)                                                                                                        |
| `python-language-adapter`     | Python re-export linking uses importer-aware package helper                                     | `index-code-graph-package-resolution.spec.ts:946-1017`                                               | **Covered** (verifies `py-utils:utils/__init__.py` publishes `run` via `resolvePackageEntries` alongside npm `utils`)                                                                              |
| `go-language-adapter`         | Go module spanning nested workspaces resolves package files to their owning workspace           | `index-code-graph-package-resolution.spec.ts:1056-1107`                                              | **Covered** (verifies `go-app:main.go` imports `pkg-auth:auth.go` with no collision; also tests Go `graph.package` override)                                                                       |
| `go-language-adapter`         | Go import reports `ambiguous-package` on unresolvable collision                                 | `index-code-graph-package-resolution.spec.ts:1108-1133`                                              | **Covered** (verifies `ambiguous-package: 1`, `externalPackageImports: 0`)                                                                                                                         |
| `php-language-adapter`        | Composer root manifest spanning nested workspaces resolves PSR-4 file to owning child workspace | `index-code-graph-package-resolution.spec.ts:1135-1182`                                              | **Partial / Weak (W2)** (`qualifiedNames` short-circuits `entrySurface`; assertion does not check `targetId` or `entrySurface` projection; missing 3-workspace nesting test and PHP override test) |
| `php-language-adapter`        | PHP `use` import reports `ambiguous-package` on unresolvable collision                          | `index-code-graph-package-resolution.spec.ts:1183-1214`                                              | **Covered** (uses `Dup\\MissingClass` to bypass `qualifiedNames`, verifies `ambiguous-package: 1`, `externalPackageImports: 0`)                                                                    |

**Additional Missing Unit Test (related to W1):**

- `php-language-adapter.spec.ts:2717-2734` tests `identity(..., report)` only when a named parent `composer.json` exists above a nameless one; there is no test for `identity(..., report)` when the only `composer.json` in the repo bound has no `name`.

---

## Global & Dependency Spec Consistency

Checked against `deltas/code-graph/language-adapter/spec.md.delta.yaml`, `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`, and `packages/code-graph/src/application/services/package-import-resolver.ts`:

- **Ecosystem identifiers:** All four adapters declare the exact ecosystems required by the `language-adapter` table (`'npm'`, `'pypi'`, `'go'`, `'composer'`).
- **Optional `normalizeIdentity`:** Only `PythonLanguageAdapter` defines `normalizeIdentity` (PEP 503); TS, Go, and PHP omit it (exact string identity). `PackageImportResolver` passes one representative per normalized key to `matchSpecifier`, so colliding PEP 503 names (`acme-auth` vs `acme_auth`) match cleanly and reach collision disambiguation / `ambiguous-package`.
- **Structured `PackageIdentityClaim`:** All four adapters return `{ name, packageRoot, manifestPath }` from `identity` using the shared `findPackageManifest` walk bounded by `repoRoot`.
- **`ReExportLinkContext.resolvePackageEntries`:** Both adapters exposing `reExportLinking` (TypeScript and Python) use `context.resolvePackageEntries(importerWorkspace, specifier)` with no remaining flat `packageToWorkspace` dependency in production code.
- **No filesystem I/O in `entrySurface` / `matchSpecifier` / `reExportLinking.link`:** Verified across all four adapters (including no `realpathSync` in PHP `entrySurface`).
- **`resolutionManifests()`:** All four return exact basenames matching the manifest they read (`['package.json']`, `['pyproject.toml']`, `['go.mod']`, `['composer.json']`).

---

## Summary Counts

| Category                       | Count                                                                                                                                                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Specs Audited                  | 4                                                                                                                                                                                                          |
| Critical Discrepancies         | 0                                                                                                                                                                                                          |
| Warning Discrepancies          | 2 (W1: PHP `identity` missing `report` on lone nameless `composer.json`; W2: PHP nested-workspace `entrySurface` verify test short-circuited by `qualifiedNames` / weak assertion / untested PHP override) |
| Info Notes                     | 3                                                                                                                                                                                                          |
| Verify Scenarios Fully Covered | 8 / 9 (1 partial/weak: PHP nested-workspace `entrySurface`)                                                                                                                                                |
| Test Runs                      | 6/6 files, 536/536 tests passed                                                                                                                                                                            |
