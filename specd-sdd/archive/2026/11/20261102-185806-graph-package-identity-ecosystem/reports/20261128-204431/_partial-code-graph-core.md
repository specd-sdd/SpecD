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
