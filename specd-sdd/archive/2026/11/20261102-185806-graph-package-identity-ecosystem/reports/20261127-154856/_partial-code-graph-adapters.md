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
