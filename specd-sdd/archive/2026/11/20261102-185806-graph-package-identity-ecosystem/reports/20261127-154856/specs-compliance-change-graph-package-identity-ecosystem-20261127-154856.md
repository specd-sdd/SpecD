# Spec Compliance Audit Report — Change `graph-package-identity-ecosystem`

- **Change:** `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)
- **Timestamp:** `20261127-154856`
- **Mode:** `--change graph-package-identity-ecosystem`
- **Specs Audited:** 9 change specs (`core:config`, `core:config-loader`, `code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`, `code-graph:typescript-language-adapter`, `code-graph:python-language-adapter`, `code-graph:go-language-adapter`, `code-graph:php-language-adapter`) + 7 global contracts (`default:_global/*`) + documentation

---

## Executive Summary

| Batch                 | Specs Audited | Critical | Warning | Info  | Missing Test Areas / Cases |
| :-------------------- | :-----------: | :------: | :-----: | :---: | :------------------------: |
| `core`                |       2       |    0     |    3    |   1   |             5              |
| `code-graph-core`     |       3       |    1     |    5    |   3   |             8              |
| `code-graph-adapters` |       4       |    2     |    3    |   1   |       8 (+1 partial)       |
| **Total**             |     **9**     |  **3**   | **11**  | **5** |    **21 (+1 partial)**     |

### Critical Findings

1. **Partial runs ignore `graph.package` overrides/opt-outs on unselected workspaces** (`packages/code-graph/src/application/use-cases/index-code-graph.ts:457-461, 1143-1145`): `effectiveGraphConfig` is resolved only from `options.workspaces`, whereas the package registry iterates `options.configuredWorkspaces ?? options.workspaces`.
2. **Python `reExportLinking.link` (`resolvePythonRoute`) blocks cross-package re-exports** (`packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:1239-1271`), contradicting the new `python-language-adapter` delta (`spec.md` & `verify.md`), which also conflicts with the unchanged `Requirement: Public surface and stub behavior`.
3. **`PhpLanguageAdapter` breaks on `graph.package: { ecosystem: 'composer', name }` overrides and ignores `graph.package: false` in `matchSpecifier`** (`packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2375-2479`): `preparePackages`, `matchQualifiedNameToPackage`, and `qualifiedNameEntries` key on `composer.json`'s on-disk `name` rather than the registry's effective package identity.

### Warning Findings

1. `deepMergeRawConfig` (`packages/core/src/application/ports/config-schema.ts:294-312`) deep-merges partial object overrides over base `graph.package` objects instead of replacing atomically.
2. `docs/guide/configuration.md` reference table (L1155-1176) and `docs/guide/configuration-examples.md` Example 6 (L540-566) omit `workspaces.<name>.graph.package`.
3. `SpecdWorkspaceGraphPackageConfig` is exported by `@specd/core` (`public.ts`) but not re-exported by `@specd/sdk` (`packages/sdk/src/core-reexports.ts`).
4. `IndexResult.errors` vs `IndexResult.diagnostics` mismatch in `code-graph:indexer` and `code-graph:language-adapter` spec deltas vs implementation/tests.
5. `AdapterRegistry.validateAdapter` does not validate `packageResolution.ecosystem` or `normalizeIdentity?`, and `code-graph:language-adapter` has an internal contradiction on facet members (`Adapter facet model` / `Adapter registration and validation` vs `Package resolution facet`).
6. `isAncestorPath` (`packages/code-graph/src/application/services/package-import-resolver.ts:71-75`) misclassifies child directories whose name starts with `..` (e.g. `..work`).
7. `docs/code-graph/language-adapters.md` still references removed `packageToWorkspace` (L139, L146), omits `ambiguous-package` (L160-167), contradicts `normalizeIdentity?` (L56), and has a non-compiling `zig2` example (L231-253).
8. Direct `node:fs` `realpathSync` call added in `IndexCodeGraph` application use case (`index-code-graph.ts:8, 1034`).
9. `GoLanguageAdapter` omits canonical `codeRoot` in `prepare` and ignores `request.packageRoot` in `entrySurface`, breaking `graph.package: { ecosystem: 'go', name }` overrides without `go.mod`.
10. `TypeScriptLanguageAdapter` omits canonical `packageRoot` from `PackageEntryManifest`, ignores `request.packageRoot` in `entrySurface`, and sorts nested claimants by raw `codeRoot.length`.
11. `PhpLanguageAdapter.qualifiedNameEntries` breaks after the first containing workspace without checking `session.getFileId`.

---

## Detailed Findings

### Batch 1: `core` (`_partial-core.md`)

# Spec Compliance Audit — Batch `core` (`graph-package-identity-ecosystem`)

**Audited Specs:**

1. `core:config` (delta: `Requirement: Workspace-level graph configuration` — `workspaces.<name>.graph.package`)
2. `core:config-loader` (delta: `Requirement: Workspace graph package override field`)

**Global Contracts & Docs Checked:**

- `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/error-handling-conventions`, `default:_global/eslint`
- `docs/guide/workspaces.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md`

---

## 1. Requirements Summary

| Spec                 | Requirement                                             | Key Obligations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :------------------- | :------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core:config`        | `Workspace-level graph configuration` (`graph.package`) | Optional per-workspace `graph.package` accepting `false` (opt out of manifest claims without preventing imports) or `{ ecosystem: string, name: string }` (non-empty strings, verbatim without project-relative path normalization, overriding manifest discovery for that ecosystem). Later config cascade layer (`specd.local.yaml`) replaces earlier layer's `graph.package` for that workspace.                                                                                                                                     |
| `core:config-loader` | `Workspace graph package override field`                | Accept optional `workspaces.<name>.graph.package` in `specd.yaml` and local layers; expose on `SpecdWorkspaceGraphConfig.package` verbatim without default when omitted. Accept only literal `false` or strict `{ ecosystem, name }` with non-empty, trimmed-non-blank strings and no extra keys. Reject `true`, empty/blank strings, missing required keys, extra keys, other types, and project-level `graph.package` with `ConfigValidationError` naming the offending key and location. Later cascade layer replaces earlier value. |

---

## 2. Implementation Status

| File                                                   | Status            | Notes                                                                                                                                                                                                                                                                                                                                                                 |
| :----------------------------------------------------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/application/specd-config.ts`        | Compliant         | Defines `SpecdWorkspaceGraphPackageConfig = false \| { readonly ecosystem: string; readonly name: string }` (lines 64–71) and `SpecdWorkspaceGraphConfig.package?: SpecdWorkspaceGraphPackageConfig` (line 122) with full JSDoc and `readonly` modifiers.                                                                                                             |
| `packages/core/src/application/ports/config-schema.ts` | Partial / Warning | Defines `WorkspaceGraphPackageZodSchema` (lines 115–127) with `z.literal(false)` unioned with strict `{ ecosystem, name }` trimmed-non-empty validation; wired into `WorkspaceGraphZodSchema` (line 138) and excluded from `ProjectGraphZodSchema` (lines 142–151, `.strict()`). See Discrepancies #1 and #2 regarding `deepMergeRawConfig` and union error messages. |
| `packages/core/src/infrastructure/fs/config-loader.ts` | Compliant         | Maps `ws.graph.package` conditionally when `!== undefined` (line 479), preserving it verbatim without path normalization and omitting the key when absent. Rejects invalid inputs with `ConfigValidationError`.                                                                                                                                                       |
| `packages/core/src/application/index.ts`               | Compliant         | Exports `type SpecdWorkspaceGraphPackageConfig` (line 11).                                                                                                                                                                                                                                                                                                            |
| `packages/core/src/public.ts`                          | Compliant         | Exports `type SpecdWorkspaceGraphPackageConfig` (line 46).                                                                                                                                                                                                                                                                                                            |
| `packages/core/src/index.ts`                           | Compliant         | Re-exports `./application/index.js` (includes `SpecdWorkspaceGraphPackageConfig`).                                                                                                                                                                                                                                                                                    |
| `packages/core/src/ports.ts`                           | Compliant         | Re-exports `./application/ports/config-schema.js` (includes `WorkspaceGraphPackageZodSchema`).                                                                                                                                                                                                                                                                        |

---

## 3. Discrepancies

### D-1 — Warning: Layered cascade deep-merges object-over-object `graph.package` instead of replacing atomically

- **Specs:**
  - `core:config` (`Requirement: Workspace-level graph configuration`): _"In layered config resolution (`specd.yaml` + `specd.local.yaml`), a later layer's `graph.package` value replaces an earlier layer's value for that workspace."_
  - `core:config-loader` (`Requirement: Workspace graph package override field`): _"When both base and local config layers declare `workspaces.<name>.graph.package`, the later layer replaces the earlier value."_
- **Code:** `packages/core/src/application/ports/config-schema.ts:294-312` (`deepMergeRawConfig`).
  - When base has `{ ecosystem: 'npm', name: 'pkg-a' }` and overlay has `false` (or vice versa), `isRecord(existing) && isRecord(value)` is `false`, so the overlay replaces the base.
  - When base has `{ ecosystem: 'npm', name: 'pkg-a' }` and overlay has `{ ecosystem: 'pypi', name: 'pkg-b' }`, both keys are overwritten.
  - **However**, when base has `{ ecosystem: 'npm', name: 'pkg-a' }` and overlay declares a partial object `{ ecosystem: 'pypi' }` (missing `name`) or `{ name: 'pkg-b' }` (missing `ecosystem`), `deepMergeRawConfig` recursively merges the two objects into `{ ecosystem: 'pypi', name: 'pkg-a' }` / `{ ecosystem: 'npm', name: 'pkg-b' }` instead of replacing the value (which would fail validation for the missing required key).
- **Both Possibilities:**
  - _Code gap:_ `deepMergeRawConfig` does not treat `workspaces.<name>.graph.package` as an atomic replacement leaf, so partial object overrides in a local layer silently inherit the omitted field from the base layer instead of replacing it.
  - _Spec imprecision:_ The specs may only intend replacement across valid `graph.package` declarations (or standard YAML object deep-merge when both layers supply objects), in which case the spec wording should clarify whether partial object overrides merge or replace.

### D-2 — Warning: `docs/guide/configuration.md` reference table and `docs/guide/configuration-examples.md` exhaustive example omit `workspaces.<name>.graph.package`

- **Specs:**
  - `default:_global/docs` (`Requirement: User guide documentation and frontmatter`): _"Configuration and workflow guide parameters MUST match the core implementation."_
  - `default:_global/docs` (`Requirement: Documentation stays aligned with removed/renamed template variables and list/summary contracts`): configuration docs across `docs/guide/configuration.md` and `docs/guide/configuration-examples.md` must stay consistent.
- **Docs:**
  - `docs/guide/workspaces.md` (lines 143, 302–321) and `docs/guide/configuration.md` prose (lines 585–588) and `docs/guide/configuration-examples.md` Example 3 (lines 185–187) **do** document `graph.package`.
  - **Missing in `docs/guide/configuration.md` lines 1155–1176:** The _"Complete configuration reference and cascade rules"_ table lists every other `workspaces.<name>.graph.*` field (`respectGitignore`, `excludePaths`, `allowedPaths`, `testPaths`, `ignorePaths`, `maxFileBytes`, `largeFilePaths`), but omits `workspaces.<name>.graph.package`.
  - **Missing in `docs/guide/configuration-examples.md` lines 401–625:** _"Example 6: Exhaustive Reference Configuration"_ (which states _"showcasing every configuration field supported by the SpecD schema"_) omits `graph.package` under `workspaces.core.graph` (lines 551–556) and all other workspaces.
- **Both Possibilities:**
  - _Docs gap:_ The reference table in `docs/guide/configuration.md` and Example 6 in `docs/guide/configuration-examples.md` were overlooked when updating the guide docs for `graph.package`.
  - _Intentional brevity:_ Unlikely given that Example 6 explicitly claims to showcase every configuration field and the reference table catalogs every other `workspaces.<name>.graph.*` option.

### D-3 — Warning: `SpecdWorkspaceGraphPackageConfig` is exported by `@specd/core` but not re-exported by `@specd/sdk`

- **Specs:**
  - `default:_global/architecture` (`Requirement: Curated public package entry points`) & `default:_global/docs` (`Requirement: SDK documentation`): `@specd/sdk` is the single integrator import surface for hosts; hosts must not import directly from `@specd/core`.
- **Code:**
  - `packages/core/src/public.ts:46` exports `type SpecdWorkspaceGraphPackageConfig` alongside `SpecdWorkspaceGraphConfig`.
  - `packages/sdk/src/core-reexports.ts:28-36` re-exports `SpecdConfig`, `SpecdGraphConfig`, `SpecdWorkspaceConfig`, `SpecdWorkspaceGraphConfig`, `SpecdStorageConfig`, `SpecdContextEntry`, but does **not** re-export `SpecdWorkspaceGraphPackageConfig`.
- **Both Possibilities:**
  - _Code gap:_ `packages/sdk/src/core-reexports.ts` was not updated when `SpecdWorkspaceGraphPackageConfig` was added to `@specd/core/src/public.ts`.
  - _Intentional omission:_ Callers can technically derive the type via `SpecdWorkspaceGraphConfig['package']`, though all sibling config types are explicitly re-exported from `@specd/sdk`.

### D-4 — Info: Zod `z.union` error message loses inner key/reason detail for `package: true`, missing required keys, and wrong types

- **Specs:**
  - `core:config-loader` (`Requirement: Workspace graph package override field`): _"The loader MUST reject `package: true`, empty or whitespace-only `ecosystem` or `name`, missing required keys, extra keys, or any other type with a `ConfigValidationError` naming the offending key and location."_
  - `default:_global/error-handling-conventions` (`Requirement: Actionable Messaging`): _"Error messages MUST be descriptive and, whenever possible, tell the user how to fix the problem."_
- **Code:** `packages/core/src/application/ports/config-schema.ts:115-127` + `packages/core/src/infrastructure/fs/config-loader.ts:276-286`.
  - Verified actual formatted messages from `SpecdYamlZodSchema.safeParse`:
    - `package: { ecosystem: '', name: 'pkg' }` → `workspaces.app.graph.package.ecosystem: ecosystem must be a non-empty string` (clear, names key & location)
    - `package: { ecosystem: 'npm', name: '   ' }` → `workspaces.app.graph.package.name: name must be a non-empty string` (clear, names key & location)
    - `package: { ecosystem: 'npm', name: 'pkg', extra: 1 }` → `workspaces.app.graph.package: Unrecognized key(s) in object: 'extra'` (clear, names key & location)
    - `graph: { package: false }` (project-level) → `graph: Unrecognized key(s) in object: 'package'` (clear)
    - `package: true` → `workspaces.app.graph.package: Invalid input` (names `package` & location, but generic `"Invalid input"`)
    - `package: { ecosystem: 'npm' }` (missing `name`) → `workspaces.app.graph.package: Invalid input` (names `workspaces.app.graph.package`, but does **not** name the missing key `name`)
    - `package: 123` → `workspaces.app.graph.package: Invalid input` (names `package` & location, generic message)
- **Both Possibilities:**
  - _Code gap:_ Using `z.union` causes Zod to collapse `invalid_union` failures into `"Invalid input"` at the union path, hiding which required key (`ecosystem` or `name`) is missing or what forms are valid (`false` or `{ ecosystem, name }`). A `z.custom` / `superRefine` or `errorMap` could emit actionable messages naming the missing key.
  - _Spec interpretation:_ Naming `workspaces.<name>.graph.package` satisfies "naming the offending key and location" for `package: true` and wrong-type values, and matches how other Zod union fields in `config-schema.ts` report errors.

---

## 4. Test Coverage & Missing Tests

Reviewed `packages/core/test/infrastructure/fs/config-loader.spec.ts` (lines 3466–3577; all 4 tests in `Requirement: Workspace graph package override field` pass via Vitest).

### Covered Scenarios

- `workspaces.static.graph.package: false` exposed as `false`.
- `workspaces.app.graph.package: { ecosystem: 'npm', name: '@acme/app' }` exposed verbatim.
- Workspace omitting `graph` leaves `graph?.package` as `undefined`.
- `specd.local.yaml` (`extends: ./specd.yaml`) replacing `{ ecosystem: 'npm', name: 'pkg-a' }` with `false`.
- Invalid workspace `graph.package` rejected with `ConfigValidationError`: `true`, `{ ecosystem: "", name: pkg }`, `{ ecosystem: npm, name: "   " }`, `{ ecosystem: npm, name: pkg, extra: 1 }`.
- Project-level `graph.package: false` rejected with `ConfigValidationError`.

### Missing / Incomplete Test Cases

1. **Workspace with `graph` block present but `package` omitted (`'package' in ws.graph === false`):** Current test only checks `default` which has no `graph` block at all; verify scenario states _"a workspace omitting `graph.package` has no `package` key on `graph`"_.
2. **Missing required keys in `graph.package` object:** No tests for `{ ecosystem: 'npm' }` (missing `name`) or `{ name: '@acme/app' }` (missing `ecosystem`).
3. **Additional invalid types & blank variants:** No tests for non-boolean/non-object types (e.g. `package: "pkg"`, `package: 42`, `package: null`, `package: []`), whitespace-only `ecosystem` (`"   "`), or empty `name` (`""`).
4. **Error message assertions:** Both invalid-value tests only assert `.rejects.toThrow(ConfigValidationError)` without verifying that the thrown message names the offending key and location (as specified in `core:config-loader` verify).
5. **Additional layered cascade cases:**
   - Base `package: false` replaced by local `package: { ecosystem, name }`.
   - Base `{ ecosystem: 'npm', name: 'pkg-a' }` replaced by local `{ ecosystem: 'pypi', name: 'pkg-b' }`.
   - Base `{ ecosystem: 'npm', name: 'pkg-a' }` with partial object `{ ecosystem: 'pypi' }` in local layer (would catch D-1).

---

## 5. Global & Dependency Spec Consistency

| Global Contract                              | Status                                     | Notes                                                                                                                                                                                                                                                                                                 |
| :------------------------------------------- | :----------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`               | Compliant (in `core`) / Warning (in `sdk`) | Hexagonal layer boundaries respected (`application` → `domain` only; `infrastructure` → `application`/`domain`). YAML validated with Zod at infrastructure boundary. `SpecdWorkspaceGraphPackageConfig` missing from `@specd/sdk` re-exports (D-3).                                                   |
| `default:_global/conventions`                | Compliant                                  | Strict TS, ESM `.js` imports, named exports only, no `any`, `readonly` fields, `kebab-case` filenames, `ConfigValidationError extends SpecdError`.                                                                                                                                                    |
| `default:_global/cross-platform`             | Compliant                                  | `graph.package.name` is preserved verbatim without filesystem path resolution or separator assumptions; tests use `path.join` and `os.tmpdir()`.                                                                                                                                                      |
| `default:_global/testing`                    | Compliant (with missing cases above)       | Vitest integration tests in `packages/core/test/infrastructure/fs/config-loader.spec.ts` using `os.tmpdir()` with cleanup, no snapshots.                                                                                                                                                              |
| `default:_global/docs`                       | Warning                                    | Guide docs have valid frontmatter and `workspaces.md` is updated, but `docs/guide/configuration.md` reference table and `docs/guide/configuration-examples.md` Example 6 omit `graph.package` (D-2). JSDoc on `SpecdWorkspaceGraphPackageConfig` and `SpecdWorkspaceGraphConfig.package` is complete. |
| `default:_global/error-handling-conventions` | Info                                       | `ConfigValidationError` follows the Specd Error Contract (`specd = true`, `code = 'CONFIG_VALIDATION_ERROR'`). Union error messages for `true` / missing keys are generic `"Invalid input"` (D-4).                                                                                                    |
| `default:_global/eslint`                     | Compliant                                  | No `any`, named exports, JSDoc present on all new types/interfaces/properties, layer imports clean.                                                                                                                                                                                                   |

---

## 6. Summary Counts

- **Requirements checked:** 2 (`core:config` `Workspace-level graph configuration` delta, `core:config-loader` `Workspace graph package override field`) + 7 global contracts + 3 guide docs
- **Compliant (no blocking issues):** 2 / 2 core requirements (implementation matches primary contract; edge-case & doc/re-export warnings noted)
- **Discrepancies by severity:**
  - **Critical:** 0
  - **Warning:** 3 (D-1: `deepMergeRawConfig` deep-merges partial object over object instead of atomic replace; D-2: `docs/guide/configuration.md` reference table & `docs/guide/configuration-examples.md` Example 6 missing `graph.package`; D-3: `SpecdWorkspaceGraphPackageConfig` not re-exported in `@specd/sdk`)
  - **Info:** 1 (D-4: Zod `z.union` emits generic `"Invalid input"` without naming missing `ecosystem`/`name` key)
- **Missing test cases:** 5 test gaps identified (workspace with `graph` block omitting `package`, missing required keys, other invalid types/blank variants, error message assertions, reverse/object-to-object/partial-object cascade overrides)

---

### Batch 2: `code-graph-core` (`_partial-code-graph-core.md`)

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

---

### Batch 3: `code-graph-adapters` (`_partial-code-graph-adapters.md`)

# Spec-Compliance Audit: `code-graph-adapters`

- **Change:** `graph-package-identity-ecosystem` (`20261102-185806-graph-package-identity-ecosystem`)
- **Batch:** `code-graph-adapters`
- **Specs Audited:**
  1. `code-graph:typescript-language-adapter`
  2. `code-graph:python-language-adapter`
  3. `code-graph:go-language-adapter`
  4. `code-graph:php-language-adapter`
- **Dependency & Global Specs Cross-Checked:**
  - `code-graph:language-adapter`, `code-graph:workspace-integration`, `code-graph:indexer`
  - `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`
- **Test Execution:** All 510 tests in the 5 adapter test suites (`package-resolution.spec.ts`, `typescript-language-adapter.spec.ts`, `python-language-adapter.spec.ts`, `go-language-adapter.spec.ts`, `php-language-adapter.spec.ts`) pass.

---

## Requirements Summary

### 1. `code-graph:typescript-language-adapter` (`Requirement: Package and build-context boundary`)

- Declare `packageResolution.ecosystem = 'npm'`.
- `identity(codeRoot, repoRoot?, report?)` returns `{ name, packageRoot, manifestPath }` with canonical paths from the nearest bounded `package.json`, skipping nameless manifests with a diagnostic.
- `prepare` reads each workspace's `package.json` once per run and stores only compact data (`name`, `main`, `exports`, canonical `packageRoot`, workspace `codeRoot` offset relative to `packageRoot`).
- `entrySurface` uses only prepared data (zero Pass 2 I/O) and projects published paths relative to `request.packageRoot` onto all claiming `request.workspaces` (most specific `codeRoot` first when nested), dropping candidates outside all claiming workspaces.
- `reExportLinking.link` resolves non-relative re-export specifiers via `context.resolvePackageEntries(importerWorkspace, specifier)`.
- `resolveImports` propagates unresolved reasons (including `ambiguous-package`) as diagnostics without emitting relations.

### 2. `code-graph:python-language-adapter` (`Requirement: Imports and package resolution`)

- Declare `packageResolution.ecosystem = 'pypi'` and PEP 503 `normalizeIdentity` (lowercase ASCII, collapse runs of `[-_.]+` to `-`).
- `identity(codeRoot, repoRoot?, report?)` returns `{ name, packageRoot, manifestPath }` from `[project].name` in the nearest bounded `pyproject.toml`, skipping manifests lacking `[project].name` with a diagnostic.
- `matchSpecifier` compares normalized first dotted segment against known `'pypi'` package identities.
- `entrySurface` performs zero I/O and resolves module/stub/package candidates across all claiming `request.workspaces` (under `src/<pkg>` and `<pkg>`), suppressing `.pyi` when its `.py` twin is indexed.
- `reExportLinking.link` resolves non-relative re-export specifiers via `context.resolvePackageEntries(importerWorkspace, specifier)`.
- `resolveImports` emits `import:package` steps when a retained local binding exists and reports helper diagnostics (including `ambiguous-package`) with no relation on unresolved imports.

### 3. `code-graph:go-language-adapter` (`Requirement: Package identity, exports, and imports`)

- Declare `packageResolution.ecosystem = 'go'`.
- `identity(codeRoot, repoRoot?, report?)` returns `{ name, packageRoot, manifestPath }` from `module` in the nearest bounded `go.mod` (unquoting quoted module paths).
- `matchSpecifier` matches by longest known `'go'` module-path prefix.
- `prepare` builds the directory index of indexed non-test `.go` files and locates each workspace's module directory once per run, storing only canonical `codeRoot` and its offset relative to the module directory.
- `entrySurface` uses only prepared data and `request.packageRoot` / `request.workspaces`, projecting `specifier - packageName` under `request.packageRoot` onto each claiming workspace whose `codeRoot` contains it, excluding `*_test.go`.
- `resolveImports` obtains package files via `packageEntryFiles`, emits no dependency on unresolved imports, and records diagnostics with the helper's reason (including `ambiguous-package`).

### 4. `code-graph:php-language-adapter` (`Requirement: Namespaces, use aliases, and Composer resolution`)

- Declare `packageResolution.ecosystem = 'composer'`.
- `identity(codeRoot, repoRoot?, report?)` returns `{ name, packageRoot, manifestPath }` from `name` in the nearest bounded `composer.json`, skipping nameless manifests with a diagnostic.
- `prepare` reads each workspace's chosen `composer.json` once (single JSON parse, preferring named over nameless fallback), storing package name, canonical `packageRoot`, canonical `codeRoot`, and merged `autoload` + `autoload-dev` PSR-4 map.
- `matchSpecifier` selects the known `'composer'` package with the longest matching PSR-4 prefix.
- `entrySurface` projects candidates across claiming `request.workspaces` sharing `request.packageRoot` (most specific `codeRoot` first) using only prepared canonical paths and indexed-file lookups with zero Pass 2 I/O.
- `resolveImports` checks exact `qualifiedNames` first, then `packageEntryFiles`, then own-PSR-4 fallback for nameless workspaces, and reports diagnostics (including `ambiguous-package` and `not-exported`) without emitting relations on failure.

---

## Implementation Status

| Adapter / Capability                              |     `ecosystem`     | `identity()` structured claim |       `normalizeIdentity`       |                          Multi-workspace `entrySurface` (zero Pass 2 I/O)                          |  `reExportLinking.link` via `resolvePackageEntries`  |   `ambiguous-package` in `resolveImports`    |                                `graph.package` override compatibility                                 |
| ------------------------------------------------- | :-----------------: | :---------------------------: | :-----------------------------: | :------------------------------------------------------------------------------------------------: | :--------------------------------------------------: | :------------------------------------------: | :---------------------------------------------------------------------------------------------------: |
| **TypeScript** (`typescript-language-adapter.ts`) |   `'npm'` (L833)    |       Yes (L3361–3394)        |           N/A (exact)           |        Partial (L850–856, L3226–3283) — omits `packageRoot`, sorts by raw `codeRoot.length`        |                   Yes (L3179–3201)                   |   Yes (L1692–1696, L1726–1734, L1759–1774)   |              Works when `package.json` exists with `name`; ignores `request.packageRoot`              |
| **Python** (`python-language-adapter.ts`)         |   `'pypi'` (L581)   |       Yes (L2538–2562)        | Yes, PEP 503 (L582, L2571–2573) |                                           Yes (L589–617)                                           | **Partial / Blocked for cross-package** (L1239–1271) |   Yes (L1431–1440, L1478–1487, L1494–1532)   |                    Works (`entrySurface` uses `request.workspaces` + session only)                    |
| **Go** (`go-language-adapter.ts`)                 |    `'go'` (L642)    |       Yes (L2345–2369)        |           N/A (exact)           |           Partial (L644–705) — omits canonical `codeRoot`, ignores `request.packageRoot`           |                         N/A                          |         Yes (L1192–1200, L1421–1422)         |                           **Broken** when workspace lacks `go.mod` on disk                            |
| **PHP** (`php-language-adapter.ts`)               | `'composer'` (L646) |       Yes (L2347–2368)        |           N/A (exact)           | Partial (L2440–2479) — `break`s on first containing workspace without checking `session.getFileId` |                         N/A                          | Yes (L1124–1160), with minor fallback caveat | **Broken** when override `name` differs from `composer.json` `name` (or `composer.json` lacks `name`) |

---

## Discrepancies

### D1. [Critical] Python `reExportLinking.link` blocks cross-package re-exports, contradicting the new `python-language-adapter` delta (which also conflicts with unchanged `Requirement: Public surface and stub behavior`)

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts#L1239-L1271` (`resolvePythonRoute`), `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts#L449-L458` (`pythonTopLevelPackageDir`)
  - Spec delta: `deltas/code-graph/python-language-adapter/spec.md.delta.yaml#L16`, `deltas/code-graph/python-language-adapter/verify.md.delta.yaml#L25-L29`
  - Base spec: `code-graph:python-language-adapter` — `Requirement: Public surface and stub behavior`
  - Existing test: `packages/code-graph/test/infrastructure/tree-sitter/python-language-adapter.spec.ts#L1862-L1868`
- **Evidence:**
  - The new spec delta states: _"`reExportLinking.link` SHALL resolve non-relative re-export specifiers through `context.resolvePackageEntries(importerWorkspace, specifier)` rather than a flat `packageToWorkspace` map, so **cross-package Python re-exports** obey `'pypi'` ecosystem isolation..."_ and the new `verify.md` scenario specifies _"GIVEN a Python package `__init__.py` re-exporting from **another `'pypi'` package** whose name also exists in `'npm'` ... THEN the re-export resolves within `'pypi'` and publishes the re-exported symbol."_
  - However, `resolvePythonRoute` (lines 1254–1265) computes `const packageDir = pythonTopLevelPackageDir(entryPath, first)` and immediately returns `undefined` if `entryPath` does not reside under `<entryWorkspace>:src/<first>/` or `<entryWorkspace>:<first>/`, without ever calling `resolvePackageEntries`. Even when it calls `resolvePackageEntries`, line 1264 filters results to `filePath === packageDir || filePath.startsWith(prefix)`, discarding any file in another package or workspace.
  - Meanwhile, the unchanged `Requirement: Public surface and stub behavior` in `code-graph:python-language-adapter` explicitly mandates that _"An absolute module is **inside the same package** when the resolved file lies under the top-level package directory that contains the entry file ... a file under a different top-level package is not a route"_, and existing test `python-language-adapter.spec.ts:1862` asserts this behavior.
- **Possibilities:**
  - **Spec delta is overbroad (code + base spec are right):** Python re-export linking intentionally restricts absolute re-export routes to the same top-level package. Update `python-language-adapter/spec.md.delta.yaml` and `verify.md.delta.yaml` to specify intra-package absolute re-export routes (e.g., `utils/__init__.py` re-exporting `from utils.helpers import run` while an `'npm'` workspace `utils` also exists).
  - **Code + base spec should change (delta is right):** Cross-package Python re-exports are now intended. Remove the `pythonTopLevelPackageDir` same-package restriction in `resolvePythonRoute`, update `Requirement: Public surface and stub behavior`, and update `python-language-adapter.spec.ts:1862`.

---

### D2. [Critical] `PhpLanguageAdapter` fails when `workspaces.<name>.graph.package: { ecosystem: 'composer', name }` overrides a workspace's package name, and does not ignore `graph.package: false` in `matchSpecifier`

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts#L2375-L2405` (`preparePackages`), `#L2414-L2433` (`matchQualifiedNameToPackage`), `#L2440-L2479` (`qualifiedNameEntries`)
  - Indexer: `packages/code-graph/src/application/use-cases/index-code-graph.ts#L1143-L1164`
  - Specs: `code-graph:php-language-adapter`, `code-graph:indexer` (`Requirement: Cross-workspace package resolution`), `code-graph:workspace-integration`
- **Evidence:**
  - When a workspace configures `graph.package: { ecosystem: 'composer', name: 'acme/override' }` on a workspace whose `composer.json` declares `"name": "acme/legacy"` (or omits `"name"`), `index-code-graph.ts:1155-1163` registers `'acme/override'` in the `'composer'` registry and skips `facet.identity(...)`.
  - In `preparePackages`, `PhpLanguageAdapter` reads `composer.json` and stores `owners.push({ workspace: workspace.name, codeRoot: workspace.codeRoot, packageName: data.name })` (skipping the workspace entirely if `data.name === undefined`).
  - In `matchQualifiedNameToPackage`, line 2425 checks `if (!knownPackages.includes(owner.packageName)) continue`. Because `knownPackages` contains `'acme/override'` and `owner.packageName` is `'acme/legacy'`, `matchSpecifier` returns `undefined` (`package-unknown`).
  - Even if `matchSpecifier` matched, `qualifiedNameEntries` (line 2448) filters `item.packageName === request.packageName`, returning `[]` (`no-entry-surface`).
  - Conversely, if a workspace configures `graph.package: false` while its `composer.json` shares a `name` with another active workspace, `preparePackages` still pushes it into `owners`, so `matchSpecifier` still scans the opted-out workspace's PSR-4 prefixes.
- **Possibilities:**
  - **Code should be updated:** Supply effective workspace package identities or opt-outs to `prepare` (or avoid filtering by `data.name === request.packageName` in `entrySurface` since `request.workspaces` already scopes the claiming workspaces, and resolve `matchSpecifier` using effective workspace package ownership rather than raw `composer.json` `name`).
  - **Spec should be clarified:** If `graph.package: { ecosystem: 'composer', name }` overrides cannot remap Composer PSR-4 prefixes without a matching `composer.json` `name`, document that limitation in `code-graph:php-language-adapter` and `code-graph:language-adapter`.

---

### D3. [Warning] `GoLanguageAdapter` omits canonical `codeRoot` from prepared state and ignores `request.packageRoot` in `entrySurface`, breaking `graph.package: { ecosystem: 'go', name }` overrides without `go.mod`

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts#L644-L705`
  - Spec delta: `deltas/code-graph/go-language-adapter/spec.md.delta.yaml#L11`
- **Evidence:**
  - The spec states: _"`prepare` SHALL ... locate the module directory of every configured workspace with the same package-root search, once per run, storing only the canonical code root and its offset relative to the module directory ... `entrySurface` SHALL use only the prepared data and `request.packageRoot` / `request.workspaces`: the import path minus the module prefix is a directory under `request.packageRoot`, projected onto each claiming workspace in `request.workspaces` whose code root contains it."_
  - `GoLanguageAdapter.prepare` stores only `offsets: Map<string, string | undefined>` (never storing canonical `codeRoot`), and `entrySurface` never reads `request.packageRoot`.
  - If a workspace configures `graph.package: { ecosystem: 'go', name: 'example.com/override' }` without a `go.mod` on disk, `index-code-graph.ts:1159` sets `packageRoot = canonical(codeRoot)`, but `offsets.get(workspace)` is `undefined`, so `entrySurface` returns `[]` (`no-entry-surface`).
- **Possibilities:**
  - **Code should be updated:** Store canonical `codeRoot` per workspace in `prepare` and compute the offset against `request.packageRoot` in `entrySurface` (falling back cleanly when no `go.mod` existed on disk), with zero Pass 2 I/O.
  - **Spec should be updated:** If `GoLanguageAdapter` is intentionally restricted to workspaces with a `go.mod` file on disk, remove the requirement to store canonical `codeRoot` and read `request.packageRoot` in `entrySurface`.

---

### D4. [Warning] `TypeScriptLanguageAdapter` omits canonical `packageRoot` from `PackageEntryManifest`, ignores `request.packageRoot` in `entrySurface`, and sorts nested claimants by raw `codeRoot.length`

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts#L714-L720`, `#L835-L856`, `#L3226-L3283`
  - Spec delta: `deltas/code-graph/typescript-language-adapter/spec.md.delta.yaml#L9,L14`
- **Evidence:**
  - The spec requires `prepare` to store _"the package `name`, `main`, `exports`, canonical `packageRoot`, and the location of each workspace's code root relative to the package root"_ and states _"Published paths are relative to `request.packageRoot`. Each candidate path is projected onto every claiming workspace whose `codeRoot` contains it (most specific `codeRoot` first when workspaces are nested)."_
  - `PackageEntryManifest` does not store `packageRoot`, and `entrySurface` does not pass `request.packageRoot` to `entryCandidatePaths`.
  - `entryCandidatePaths` (lines 3252–3258) sorts claimants using `codeRoot.length` where `codeRoot` is the raw, uncanonicalized `workspace.codeRoot` stored in `WORKSPACE_CODE_ROOTS_KEY`. Trailing separators, `..` segments, or symlinks can distort string-length ordering between parent and child workspaces.
- **Possibilities:**
  - **Code should be updated:** Store canonical `codeRoot` (and canonical `packageRoot`) during `prepare`, sort claimants by canonical `codeRoot` length, and use `request.packageRoot` when projecting published paths.
  - **Spec should be updated:** If `codeRootOffset` computed in `prepare` is considered sufficient without storing `packageRoot` on `PackageEntryManifest`, remove `canonical packageRoot` from the stored-fields list (canonicalizing `codeRoot` for sort order is still recommended).

---

### D5. [Warning] `PhpLanguageAdapter.qualifiedNameEntries` breaks after the first containing workspace without checking `session.getFileId`

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts#L2464-L2476`
  - Spec delta: `deltas/code-graph/php-language-adapter/spec.md.delta.yaml#L9`
- **Evidence:**
  - The spec states: _"projecting each candidate file onto the claiming workspace whose `codeRoot` contains it (most specific `codeRoot` first when workspaces are nested) using only the prepared canonical paths and shared indexed-file lookups with no filesystem access (including no `realpathSync`). The first returned candidate that is an indexed file is the file the import depends on."_
  - `qualifiedNameEntries` loops over `matchingOwners` (deepest `canonicalOwnerRoot` first), emits `${owner.workspace}:${rel}`, and immediately executes `break` (line 2475) without checking `request.session.getFileId(filePath)`.
  - If a nested child workspace excludes a file that the parent workspace indexes (both sharing one root `composer.json`), `entrySurface` emits only the unindexed child path, which `PackageImportResolver` discards, causing `no-entry-surface` instead of falling back to the parent workspace's indexed file.
- **Possibilities:**
  - **Code should be updated:** Either check `request.session.getFileId(filePath) !== undefined` before `break`ing, or remove `break` so all containing claiming workspaces are returned in most-specific-first order (letting `PackageImportResolver` filter to indexed files and `resolveImports` pick `entries.entries[0]`).
  - **Spec should be updated:** Clarify that the most specific containing workspace owns the candidate path exclusively even if that workspace excluded the file from indexing.

---

### D6. [Info] `PhpLanguageAdapter.resolveImports` runs the own-PSR-4 fallback even when `packageEntryFiles` returns `ambiguous-package` (and for named workspaces)

- **Locations:**
  - Code: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts#L1124-L1160`
  - Spec delta: `deltas/code-graph/php-language-adapter/spec.md.delta.yaml#L13,L17`
- **Evidence:**
  - When `context.packageEntryFiles(imp.specifier)` returns `{ status: 'unresolved', reason: 'ambiguous-package' }`, execution still calls `this.resolveQualifiedNameFromSession(...)` before recording the diagnostic. For an unrelated third workspace with a distinct PSR-4 prefix, `ownFile` is `undefined` and `ambiguous-package` is emitted. However, if the importing workspace itself has a PSR-4 mapping for that prefix (even in a named `composer.json`), the fallback would resolve `ownFile` instead of reporting `ambiguous-package`.
- **Possibilities:**
  - **Code should be updated:** Guard the own-PSR-4 fallback so it only runs when the importing workspace's `composer.json` has no `name` and `entries.reason !== 'ambiguous-package'`.
  - **Spec should be updated:** Explicitly specify whether own-PSR-4 fallback takes precedence over `ambiguous-package` or is strictly limited to nameless workspaces.

---

## Test Coverage & Missing Tests

Every new or modified scenario in the 4 adapters' `verify.md.delta.yaml` files was audited against all test files in `packages/code-graph/test/`:

| Spec                          | Scenario (`verify.md.delta.yaml`)                                                                 |   Status    | Notes / Location                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------- | :---------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript-language-adapter` | `TypeScript package entry resolves across nested workspaces sharing one package.json`             | **Partial** | Covered at integration level in `test/application/use-cases/index-code-graph-package-resolution.spec.ts:726`. **Missing** direct unit test on `entrySurface` in `package-resolution.spec.ts`.                                                         |
| `typescript-language-adapter` | `TypeScript re-export linking respects npm ecosystem isolation`                                   | **Missing** | `index-code-graph-package-resolution.spec.ts:682` tests direct `import { helper } from 'utils'`, not barrel re-export `export { helper } from 'utils'` via `reExportLinking.link`.                                                                    |
| `python-language-adapter`     | `Equal normalized names stay unresolved` (modified: PEP 503 collision → `ambiguous-package`)      | **Missing** | `python-language-adapter.spec.ts:1395-1402` only tests the legacy `matchSpecifier('acme_auth.models', ['acme-auth', 'acme_auth']) === undefined`. No test verifies PEP 503 `normalizeIdentity` collision grouping and `ambiguous-package` diagnostic. |
| `python-language-adapter`     | `Python import ignores same-named npm package`                                                    | **Missing** | `index-code-graph-package-resolution.spec.ts:682` only tests a TypeScript consumer, not a Python consumer (`from utils.helpers import run`).                                                                                                          |
| `python-language-adapter`     | `Python re-export linking uses importer-aware package helper`                                     | **Missing** | No test exists (and cross-package Python re-export is currently blocked by D1).                                                                                                                                                                       |
| `go-language-adapter`         | `Go module spanning nested workspaces resolves package files to their owning workspace`           | **Missing** | No unit or integration test for multi-workspace `go.mod` `entrySurface`.                                                                                                                                                                              |
| `go-language-adapter`         | `Go import reports ambiguous-package on unresolvable collision`                                   | **Missing** | No test verifies Go `resolveImports` emitting `ambiguous-package` with no file dependency.                                                                                                                                                            |
| `php-language-adapter`        | `Composer root manifest spanning nested workspaces resolves PSR-4 file to owning child workspace` | **Missing** | No unit or integration test for multi-workspace `composer.json` `entrySurface`.                                                                                                                                                                       |
| `php-language-adapter`        | `PHP use import reports ambiguous-package on unresolvable collision`                              | **Missing** | No test verifies PHP `resolveImports` emitting `ambiguous-package` with no file dependency.                                                                                                                                                           |

**Additional missing edge-case tests recommended:**

- `graph.package: { ecosystem, name }` overrides for PHP (`composer`) and Go (`go`) when the manifest on disk has a different name or is absent.
- Cross-platform path handling (`path.win32` / backslash separators) for multi-workspace `entrySurface` projection in TS, Go, and PHP.

---

## Global & Dependency Spec Consistency

- **`code-graph:language-adapter` & `code-graph:indexer` & `code-graph:workspace-integration`:**
  - All 4 adapters declare the required `ecosystem` (`'npm'`, `'pypi'`, `'go'`, `'composer'`), return structured `PackageIdentityClaim` (`{ name, packageRoot, manifestPath }`) with canonical paths via `findPackageManifest`, and perform zero Pass 2 I/O in `entrySurface` / `matchSpecifier` / `reExportLinking.link`.
  - Inconsistencies with `graph.package` overrides in `code-graph:indexer` / `code-graph:workspace-integration` are captured in **D2** (PHP) and **D3** (Go).
- **`default:_global/architecture`:** Compliant. All 4 adapters remain in `infrastructure/tree-sitter/` and depend only on domain value objects/services and shared infrastructure helpers.
- **`default:_global/conventions`:** Compliant. Strict TypeScript, no `any`, named exports only, explicit return types on public methods, `readonly` properties on facets and state types.
- **`default:_global/cross-platform`:** Mostly compliant (`findPackageManifest` uses `node:path`; offsets and graph paths normalize backslashes to `/`; PHP uses `toPortableGraphPath` and `isAbsoluteGraphFilesystemPath`). Minor concern in **D4** where TS sorts claimants by raw `codeRoot.length` without canonicalizing first.
- **`default:_global/testing`:** Existing tests follow Vitest conventions, use `os.tmpdir()` with cleanup, and avoid snapshots. However, 8 of 9 new/modified `verify.md` scenarios lack test coverage (tracked above).

---

## Summary Counts

- **Specs Audited:** 4 (`typescript-language-adapter`, `python-language-adapter`, `go-language-adapter`, `php-language-adapter`)
- **Discrepancies Found:** 6 total
  - **Critical:** 2 (D1: Python cross-package re-export spec/code contradiction; D2: PHP `graph.package` override broken in `matchSpecifier` & `entrySurface`)
  - **Warning:** 3 (D3: Go `prepare`/`entrySurface` ignores `request.packageRoot` & breaks `go` override without `go.mod`; D4: TS `prepare`/`entrySurface` omits `packageRoot` & sorts by raw `codeRoot.length`; D5: PHP `qualifiedNameEntries` breaks before checking `session.getFileId`)
  - **Info:** 1 (D6: PHP own-PSR-4 fallback runs after `ambiguous-package` / on named workspaces)
- **Verify Scenarios Audited:** 9 new/modified
  - **Fully Covered:** 0
  - **Partially Covered:** 1 (TS nested workspace `package.json` — integration test only, no direct `entrySurface` unit test)
  - **Missing Tests:** 8
- **Existing Adapter Tests Run:** 510 passed / 0 failed
