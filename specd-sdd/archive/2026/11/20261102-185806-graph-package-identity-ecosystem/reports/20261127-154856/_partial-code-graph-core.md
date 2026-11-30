# Spec Compliance Audit — Batch `code-graph-core`

**Change:** `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)
**Audited Specs:**

1. `code-graph:language-adapter`
2. `code-graph:workspace-integration`
3. `code-graph:indexer`

**Global & Dependency Specs Cross-Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `core:config`.

---

## 1. Requirements Summary

### `code-graph:language-adapter` (Modified Requirements)

- **Package resolution facet:** Adds `readonly ecosystem: PackageEcosystem`, optional `normalizeIdentity?(identity: string): string`, structured `PackageIdentityClaim` (`{ name, packageRoot, manifestPath }`) from `identity()`, ecosystem-isolated `knownPackages` in `matchSpecifier()`, and multi-workspace `PackageEntryRequest` (`{ specifier, packageName, packageRoot, workspaces, session }`) in `entrySurface()`.
- **Re-export linking facet:** Replaces flat `packageToWorkspace` in `ReExportLinkContext` with `resolvePackageEntries(importerWorkspace: string, specifier: string): PackageEntryResolution`.
- **Package import resolution context:** Removes `packageToWorkspace` from `ImportResolutionContext`, binds `packageEntryFiles` and `resolvePackageExport` to the importing adapter and importing workspace, and adds `ambiguous-package` to `ImportUnresolvedReason` (counted/sampled as a failure in `importDiagnostics`, unlike `package-unknown`).
- **Package identity extraction:** Keyed by `(ecosystem, normalizedName)` and grouped by canonical `manifestPath`. Same `manifestPath` across multiple workspaces forms one multi-workspace package; different ecosystems never collide; distinct `manifestPath`s in the same `(ecosystem, normalizedName)` emit a non-fatal collision diagnostic and retain all conflicting manifests.

### `code-graph:workspace-integration` (Modified Requirements)

- **Cross-workspace import resolution:** Uses ecosystem-namespaced, manifest-backed package registry; supports nested workspaces sharing a root manifest; reports `ambiguous-package` for unresolvable same-ecosystem collisions.
- **WorkspaceIndexTarget:** Adds `WorkspacePackageConfig` (`false | { readonly ecosystem: string; readonly name: string }`) and optional `package?: WorkspacePackageConfig` on `ProjectGraphConfig.workspaces` entries, populated from `SpecdConfig`.
- **Canonical module and package resolution identity:** Incorporates workspace `graph.package` overrides/opt-outs into canonical package resolution and derivation fingerprints.

### `code-graph:indexer` (Modified Requirements)

- **Discovery fingerprint uses effective config:** Includes each workspace's `package` override or opt-out (`false` or `{ ecosystem, name }`) in the effective discovery fingerprint.
- **Cross-workspace package resolution:** Combines `graph.package` overrides/opt-outs with `packageResolution.identity` across all accessible configured workspaces (`configuredWorkspaces ?? workspaces`), normalizes identities, groups by canonical `manifestPath`, disambiguates real collisions by importer workspace or unique nearest ancestor `codeRoot` (else `ambiguous-package`), purges sole claims of adapters that fail in `identity`/`prepare`, and records `ambiguous-package` in `importDiagnostics` (`total`, `byReason`, `samples`) rather than `externalPackageImports`.

---

## 2. Implementation Status

| Area / File                                                                                                                                                                                                                         | Status           | Notes                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [language-adapter-facets.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/language-adapter-facets.ts)                                                                                 | Compliant        | All new types (`BuiltInPackageEcosystem`, `PackageEcosystem`, `PackageIdentityClaim`, `PackageEntryRequest`, `ReExportLinkContext`, `ImportUnresolvedReason`) and JSDoc match spec.                                                                     |
| [language-adapter.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/language-adapter.ts)                                                                                               | Compliant        | Legacy `packageToWorkspace` removed from `ImportResolutionContext`; JSDoc complete.                                                                                                                                                                     |
| [index-options.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/index-options.ts)                                                                                                     | Compliant        | `WorkspacePackageConfig` and `ProjectGraphConfig.workspaces[].package` match `code-graph:workspace-integration` and `core:config`.                                                                                                                      |
| [domain/value-objects/index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/index.ts) & [public.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/public.ts) | Compliant        | All new public types (`BuiltInPackageEcosystem`, `PackageEcosystem`, `PackageIdentityClaim`, `WorkspacePackageConfig`, etc.) are exported from `@specd/code-graph` (`public.ts`).                                                                       |
| [build-project-graph-config.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/services/build-project-graph-config.ts)                                                                           | Compliant        | Forwards `workspace.graph.package` into `ProjectGraphConfig.workspaces`.                                                                                                                                                                                |
| [resolve-effective-graph-config.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts)                                                          | Compliant        | Propagates `package` onto `EffectiveWorkspaceGraphConfig`.                                                                                                                                                                                              |
| [compute-graph-fingerprint.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts)                                                                    | Mostly Compliant | Both `computeGraphFingerprint` and `computeWorkspaceFingerprint` include `package: wsGraph?.package ?? null`. See Info #9 on `computeRootFingerprint`.                                                                                                  |
| [package-import-resolver.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/services/package-import-resolver.ts)                                                                                 | Minor Issue      | Ecosystem isolation, proximity disambiguation, tie-breaking (`ambiguous-package`), and `forReExportLinking` implemented cleanly. See Warning #4 (`isAncestorPath`).                                                                                     |
| [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts)                                                                                              | Partial / Issues | Core registry, manifest grouping, `graph.package` handling, `purgeDisabledAdapterClaims`, and `importDiagnostics` implemented, but has a Critical partial-run bug (#1), `errors` vs `diagnostics` mismatch (#2), and direct `realpathSync` import (#6). |
| [adapter-registry.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts)                                                                                         | Minor Issue      | Does not validate `packageResolution.ecosystem` or `normalizeIdentity?`. See Warning #3.                                                                                                                                                                |
| [docs/code-graph/language-adapters.md](file:///Users/monki/Documents/Proyectos/specd/docs/code-graph/language-adapters.md)                                                                                                          | Stale            | Several sections and the `zig2` example still reflect the pre-change API (`packageToWorkspace`, missing `ecosystem`, missing `ambiguous-package`). See Warning #5.                                                                                      |

---

## 3. Discrepancies

### Critical

#### 1. Partial runs ignore `graph.package` overrides and opt-outs for unselected configured workspaces

- **Specs:** `code-graph:indexer` (`Requirement: Cross-workspace package resolution`), `code-graph:workspace-integration` (`Requirement: Cross-workspace import resolution`)
- **Code:** [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L457-L461), [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L975), [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1143-L1145)
- **Observation:** `effectiveGraphConfig` is resolved at line 457 using only `options.workspaces` (the selected subset during a partial run such as `--workspace app`). Later, at line 975, the package registry iterates over `accessible` (derived from `options.configuredWorkspaces ?? options.workspaces`), and line 1144 looks up:
  ```ts
  const wsGraphPackage = effectiveGraphConfig.workspaces.get(ws.name)?.package
  ```
  For any configured workspace not in `options.workspaces`, `effectiveGraphConfig.workspaces.get(ws.name)` returns `undefined`. Consequently, during a partial run, `graph.package: false` opt-outs and `graph.package: { ecosystem, name }` overrides on unselected workspaces are silently ignored — causing spurious collisions or missed overrides compared to a full run.
- **Possibility A (Code is wrong — likely):** Line 1144 should read `options.graphConfig.workspaces?.get(ws.name)?.package` (or resolve effective config across `configured`), so partial runs observe the same `graph.package` configuration as full runs.
- **Possibility B (Spec is wrong — unlikely):** The spec explicitly mandates that partial runs produce the same package resolution as full runs across `configuredWorkspaces ?? workspaces`.

---

### Warning

#### 2. `IndexResult.errors` vs `IndexResult.diagnostics` mismatch for non-fatal package resolution issues

- **Specs:** `code-graph:indexer` ([deltas/code-graph/indexer/spec.md.delta.yaml](file:///Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261102-185806-graph-package-identity-ecosystem/deltas/code-graph/indexer/spec.md.delta.yaml#L41-L46)), `code-graph:language-adapter` ([deltas/code-graph/language-adapter/spec.md.delta.yaml](file:///Users/monki/Documents/Proyectos/specd/specd-sdd/changes/20261102-185806-graph-package-identity-ecosystem/deltas/code-graph/language-adapter/spec.md.delta.yaml#L83))
- **Code:** [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L993-L996), [L1176-L1184](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1176-L1184), [L1567-L1572](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1567-L1572), [L1584-L1590](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1584-L1590); [index-result.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/index-result.ts#L135-L141)
- **Observation:** The spec deltas state that manifest skip `report` messages, `identity` throws, `prepare` throws, and inaccessible configured workspaces SHALL be recorded in `IndexResult.errors`, while package identity collisions go to `IndexResult.diagnostics`. In the implementation (and all unit tests in [index-code-graph-package-resolution.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts#L427-L575) and [index-code-graph.package-imports.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/use-cases/index-code-graph.package-imports.spec.ts#L474-L738)), ALL of those non-fatal package/re-export issues are pushed to `IndexResult.diagnostics`, reserving `IndexResult.errors` strictly for file/spec indexing failures.
- **Possibility A (Spec is stale — likely):** `IndexResult.diagnostics` was introduced to keep non-fatal package/re-export problems separate from file/spec failures (`errors`), and the deltas updated the collision sentence to `IndexResult.diagnostics` without updating the remaining sentences in the same section.
- **Possibility B (Code is wrong):** If `identity`/`prepare` throws or inaccessible workspaces are intended to populate `IndexResult.errors`, the implementation and tests would need to be changed accordingly.

#### 3. `AdapterRegistry` does not validate `packageResolution.ecosystem` or `normalizeIdentity?`, and `code-graph:language-adapter` has an internal contradiction on facet members

- **Specs:** `code-graph:language-adapter` (`Requirement: Adapter facet model`, `Requirement: Adapter registration and validation`, `Requirement: Package resolution facet`)
- **Code:** [adapter-registry.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts#L19-L26), [L190-L209](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts#L190-L209)
- **Observation:**
  1. `Requirement: Adapter facet model` still states: _"All members of a facet are required: a facet MUST NOT contain optional members."_ `Requirement: Adapter registration and validation` still states registration must fail when a facet _"is not an object providing every member of that facet as a function."_ Both contradict the updated `Requirement: Package resolution facet`, which adds a required non-function string property (`ecosystem: PackageEcosystem`) and an optional function (`normalizeIdentity?`).
  2. `AdapterRegistry.validateAdapter()` only checks `FACET_MEMBERS.packageResolution = ['identity', 'prepare', 'matchSpecifier', 'entrySurface']` as functions. It accepts a `packageResolution` facet with a missing, empty, or non-string `ecosystem`, or a non-function `normalizeIdentity`.
- **Possibility A (Both spec and code need alignment):** Update `Adapter facet model` and `Adapter registration and validation` to specify validation for required metadata properties (`ecosystem` as a non-empty string) and optional facet hooks (`normalizeIdentity` as a function when present), and enforce both in `AdapterRegistry.validateAdapter()`.
- **Possibility B (Spec intentionally relies on TypeScript types only):** Less likely, since `AdapterRegistry.register()` explicitly validates the public JS/TS runtime contract for third-party adapters and throws `INVALID_LANGUAGE_ADAPTER`.

#### 4. `isAncestorPath` misclassifies child directories whose name starts with `..`

- **Specs:** `code-graph:indexer` (`Requirement: Cross-workspace package resolution`), `default:_global/cross-platform` (`Requirement: Filesystem paths`)
- **Code:** [package-import-resolver.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/services/package-import-resolver.ts#L71-L75)
- **Observation:**
  ```ts
  function isAncestorPath(ancestor: string, target: string): boolean {
    if (ancestor === target) return true
    const rel = relative(ancestor, target)
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
  }
  ```
  If a child directory name begins with `..` (e.g. `/repo/..work` inside `/repo`), `relative('/repo', '/repo/..work')` returns `'..work'`, so `!rel.startsWith('..')` evaluates to `false` and the ancestor relationship is missed. Other helpers in the same package ([index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L368-L373) and [resolve-effective-graph-config.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts#L87-L90)) normalize separators to `/` and check `rel !== '..' && !rel.startsWith('../')`.
- **Possibility A (Code is wrong — likely):** Normalize `rel` with `.replaceAll('\\', '/')` and check `rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)`.
- **Possibility B (Acceptable limitation):** Directory names starting with `..` are uncommon, though fixing it is trivial and aligns with the rest of `@specd/code-graph`.

#### 5. Stale API contracts and broken example in `docs/code-graph/language-adapters.md`

- **Specs:** `default:_global/docs` (`Requirement: Documentation stays aligned...`), `code-graph:language-adapter`
- **Code/Docs:** [docs/code-graph/language-adapters.md](file:///Users/monki/Documents/Proyectos/specd/docs/code-graph/language-adapters.md)
- **Observation:**
  - Line 56: _"No optional members. Every member of a facet is required."_ — contradicts `normalizeIdentity?` documented at line 80.
  - Line 139: Documents `reExportLinking.link({ session, packageToWorkspace })`, whereas `ReExportLinkContext` now exposes `{ session, resolvePackageEntries }` ([language-adapter-facets.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/language-adapter-facets.ts#L210-L221)).
  - Line 146: Lists `packageToWorkspace` on `ImportResolutionContext`, which was removed ([language-adapter.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/domain/value-objects/language-adapter.ts#L49-L67)).
  - Lines 160–167: The `ImportUnresolvedReason` table omits `ambiguous-package` (even though line 19 references it).
  - Lines 231–253: The `zig2` `packageResolution` example does not conform to `PackageResolutionFacet`: it omits `ecosystem`, returns `string | undefined` from `identity` instead of `PackageIdentityClaim | undefined`, and ignores `packageRoot`/`workspaces` in `entrySurface`.
- **Possibility A (Docs are stale — likely):** Update `docs/code-graph/language-adapters.md` to match the updated facet and context contracts in this change.
- **Possibility B (N/A):** The doc clearly intends to reflect the current contract (it was partially updated in lines 19 and 77–84).

#### 6. Direct `node:fs` `realpathSync` call added in `IndexCodeGraph` application use case

- **Specs:** `code-graph:indexer` (`Requirement: Cross-workspace package resolution`), `default:_global/architecture` (`Requirement: Application layer uses ports only`)
- **Code:** [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L8), [L1030-L1040](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1030-L1040)
- **Observation:** `code-graph:indexer` states that the application use case _"MUST NOT import or call `node:fs` directly"_ for workspace accessibility/directory probes, and `default:_global/architecture` restricts `application/` to ports only. While `index-code-graph.ts` already had pre-existing `node:fs` imports, this change added `realpathSync` directly inside `canonicalPath()` rather than routing path canonicalization through an injected port.
- **Possibility A (Code diverges from architecture constraint):** Path canonicalization could be exposed on an application port (e.g. `WorkspaceAccessibilitySource` or a filesystem port) to avoid expanding direct `node:fs` usage in `application/`.
- **Possibility B (Pragmatic scope):** `index-code-graph.ts` already imports `node:fs` directly for file reading and staging, and the spec's prohibition was specifically scoped to the accessibility/directory probe.

---

### Info

#### 7. `purgeDisabledAdapterClaims` retains workspace attribution from a disabled adapter if another active adapter claimed the exact same `manifestPath`

- **Spec:** `code-graph:indexer` (`Requirement: Cross-workspace package resolution`)
- **Code:** [index-code-graph.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/index-code-graph.ts#L1047-L1094)
- **Observation:** `MutableManifestEntry` stores `workspaces: Set<string>` and `adapters: Set<LanguageAdapter>` separately rather than tracking which adapter claimed which workspace. If Adapter A claims `manifestPath` for `ws1` and Adapter B (same ecosystem) claims the same `manifestPath` for `ws2`, and Adapter A subsequently throws, `syncRegistry()` retains `ws1` in `entry.workspaces` because Adapter B is still active. Config overrides (`fromConfig: true`) and distinct manifests from other adapters are properly preserved.
- **Assessment:** Edge case only relevant when two distinct adapters share an ecosystem and claim the exact same `manifestPath` on different workspaces.

#### 8. Internal barrel `src/index.ts` does not re-export the new facet and `WorkspacePackageConfig` types

- **Spec:** `default:_global/architecture` (`Requirement: Curated public package entry points`)
- **Code:** [index.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/index.ts#L139-L205) vs [public.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/public.ts#L116-L136)
- **Observation:** `public.ts` (the `"."` entry point) and `domain/value-objects/index.ts` export all new types (`BuiltInPackageEcosystem`, `PackageEcosystem`, `PackageIdentityClaim`, `WorkspacePackageConfig`, etc.), whereas `src/index.ts` (`"./internal"`) does not re-export facet types or `WorkspacePackageConfig` (matching its pre-existing pattern for facet types).

#### 9. `computeRootFingerprint` does not include per-workspace `package` config

- **Spec:** `code-graph:indexer` (`Requirement: Discovery fingerprint uses effective config`)
- **Code:** [compute-graph-fingerprint.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts#L249-L260)
- **Observation:** Both `computeGraphFingerprint` (line 112) and `computeWorkspaceFingerprint` (line 202) include `package: wsGraph?.package ?? null`. `computeRootFingerprint` includes each workspace's `name`, `codeRoot`, and `resolutionInputs` but omits `package`. In full runs, `detectFingerprintMismatch` checks every workspace via `computeWorkspaceFingerprint`, so any `graph.package` change is caught and forces a full rebuild.

---

## 4. Test Coverage & Missing Tests

### Covered Scenarios

- [package-import-resolver.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/services/package-import-resolver.spec.ts): Ecosystem isolation (`matchSpecifier` receives only own-ecosystem identities), real collision disambiguation (own workspace, ancestor `codeRoot`, unrelated importer -> `ambiguous-package`), `forReExportLinking` disambiguation, `facet-absent`, `package-unknown`, `no-entry-surface`, `not-exported`, `ambiguous`, orphan target, deterministic binding-id tie-break.
- [index-code-graph-package-resolution.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts): Cross-ecosystem same package name (`npm` vs `pypi`), nested workspaces sharing one canonical `package.json`, real same-ecosystem collision -> `ambiguous-package` with `externalPackageImports === 0`, `graph.package: false` opt-out, `graph.package: { ecosystem, name }` override, `computeGraphFingerprint` change on `graph.package`, `identity`/`prepare` failure isolation and dropping earlier sole claims, `WorkspaceAccessibilitySource` port and failure handling, partial run with `configuredWorkspaces`.
- [index-code-graph.package-imports.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/use-cases/index-code-graph.package-imports.spec.ts): Barrel chains, subpath exports, external package counting, bounded sample limit (20), incremental closure, `link`/`prepare`/`identity` throws.

### Missing Tests

1. **Partial run (`configuredWorkspaces`) with `graph.package: false` or `{ ecosystem, name }` on an unselected workspace** — would directly expose Critical Discrepancy #1.
2. **Proximity disambiguation tie & multi-level ancestor depth** — no test in `package-import-resolver.spec.ts` covers:
   - two conflicting manifests with equal ancestor depth tying -> `ambiguous-package`;
   - nested ancestors (`/repo` vs `/repo/packages` for importer `/repo/packages/app`) where the deeper ancestor uniquely wins.
3. **Cross-platform path edge cases (`isAncestorPath`)** — no test for `..`-prefixed directory names or Windows backslash / drive-letter paths (per `default:_global/testing`).
4. **`buildProjectGraphConfig` forwarding `workspace.graph.package`** — [build-project-graph-config.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/services/build-project-graph-config.spec.ts) has no test for `package: false` or `package: { ecosystem, name }`, despite `deltas/code-graph/workspace-integration/verify.md.delta.yaml` defining _"Scenario: Workspace package override is forwarded in ProjectGraphConfig"_.
5. **Fingerprint unit tests for `graph.package` (`computeWorkspaceFingerprint` & `computeGraphFingerprint`)** — [compute-graph-fingerprint.spec.ts](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts) has no test verifying `undefined` vs `false` vs `{ ecosystem, name }` produce three distinct fingerprints for both `computeGraphFingerprint` and `computeWorkspaceFingerprint` (per `deltas/code-graph/indexer/verify.md.delta.yaml`).
6. **`purgeDisabledAdapterClaims` preservation** — no test verifying that when an adapter fails during `identity` or `prepare`, `graph.package: { ecosystem, name }` overrides and claims from other healthy adapters remain intact.
7. **Multi-ecosystem override isolation** — no test verifying that `graph.package: { ecosystem: 'npm', name: '...' }` overrides only `'npm'` while `'pypi'` (or another ecosystem's adapter) still discovers its manifest in the same workspace.
8. **`AdapterRegistry.register` validation of `packageResolution.ecosystem` and `normalizeIdentity`** — absent because validation is not yet implemented (Warning #3).

---

## 5. Global & Dependency Spec Consistency

- **`core:config`:** Fully aligned. `SpecdWorkspaceGraphPackageConfig` (`false | { ecosystem: string; name: string }`) matches `WorkspacePackageConfig` in `@specd/code-graph`, and `buildProjectGraphConfig` forwards it cleanly.
- **`default:_global/architecture`:** Public exports in `public.ts` respect the curated barrel contract (no concrete adapters leaked). Minor layering leak from adding direct `node:fs` `realpathSync` in `index-code-graph.ts` (Warning #6).
- **`default:_global/cross-platform`:** `canonicalPath` handles trailing slashes and root paths; `isAncestorPath` has a minor separator/`..`-prefix edge case (Warning #4).
- **`default:_global/docs`:** JSDoc on all new/modified TypeScript symbols is thorough and compliant. However, `docs/code-graph/language-adapters.md` has stale references (`packageToWorkspace`, missing `ambiguous-package`, non-compiling `zig2` example) (Warning #5).
- **`default:_global/testing`:** Unit tests follow Vitest conventions and mirror `src/`. Missing targeted tests for `buildProjectGraphConfig`, `computeWorkspaceFingerprint`, proximity ties, Windows path semantics, and partial-run `graph.package` overrides.

---

## 6. Summary Counts

- **Specs Audited:** 3 (`code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`)
- **Critical Discrepancies:** 1
- **Warning Discrepancies:** 5
- **Info Discrepancies:** 3
- **Total Discrepancies:** 9
- **Missing Test Areas:** 8
