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
