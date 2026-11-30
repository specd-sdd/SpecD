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
