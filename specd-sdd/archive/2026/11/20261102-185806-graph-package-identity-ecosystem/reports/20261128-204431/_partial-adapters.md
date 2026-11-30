# Spec Compliance Audit — Batch: `adapters`

- **Change:** `graph-package-identity-ecosystem`
- **Assigned Specs:**
  1. `code-graph:typescript-language-adapter`
  2. `code-graph:python-language-adapter`
  3. `code-graph:go-language-adapter`
  4. `code-graph:php-language-adapter`
- **Dependency / Global Specs Checked:** `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, `default:_global/testing`
- **Verification Run:** `pnpm --filter @specd/code-graph exec vitest run` on 7 adapter & package-resolution test suites — **7/7 files passed (544/544 tests)**.

---

## Overall Summary Counts

| Spec                                     | Critical | Warning |  Info | Missing Tests |
| ---------------------------------------- | -------: | ------: | ----: | ------------: |
| `code-graph:typescript-language-adapter` |        0 |       0 |     2 |             0 |
| `code-graph:python-language-adapter`     |        0 |       0 |     0 |             0 |
| `code-graph:go-language-adapter`         |        0 |       0 |     0 |             0 |
| `code-graph:php-language-adapter`        |        0 |       0 |     1 |             0 |
| **Total**                                |    **0** |   **0** | **3** |         **0** |

> **Prior PHP Warnings Status:** All 3 prior PHP warnings are **fully resolved** and verified by passing unit and integration tests:
>
> 1. Standalone nameless `composer.json` skipped-manifest diagnostic (`php-language-adapter.ts:2371-2374`, `php-language-adapter.spec.ts:2736-2751`).
> 2. 3-workspace nested PHP `entrySurface` unit & integration tests (`php-language-adapter.spec.ts:2753-2796`, `index-code-graph-package-resolution.spec.ts:1135-1197`).
> 3. PHP `graph.package` override integration test (`index-code-graph-package-resolution.spec.ts:1154-1197`).

---

## 1. `code-graph:typescript-language-adapter`

### Requirements Summary

- Handles `.ts`, `.tsx`, `.js`, `.jsx`; single parse per file with immediate `session.parserResources.register(sgRoot)` and compact serializable `FileAnalysisDraft`.
- `resolutionManifests()` returns `['package.json']`.
- `packageResolution` facet declares `ecosystem: 'npm'` (exact identity), bounded `identity()` skipping nameless `package.json` with diagnostic, single-read compact `prepare()`, scoped/bare `matchSpecifier()`, and `entrySurface()` projecting published `exports`/`main` (with `import`/`default`/`types`, `dist`→`src`, `.d.ts`→`.ts`) across all claiming `request.workspaces` sharing `request.packageRoot` (most specific `codeRoot` first).
- `reExportLinking.link` resolves non-relative re-exports via `context.resolvePackageEntries(importerWorkspace, specifier)` for `'npm'` ecosystem isolation.
- `resolveImports` delegates non-relative imports to `context.packageEntryFiles` and `context.resolvePackageExport`, handling default, namespace, type-only, side-effect, dynamic, require, and re-export dependencies.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'npm'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:749-809`, `839-871`, `3241-3319`, `3371-3430`, `3453-3560`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:3385-3387`.
- `reExportLinking.link`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:906-916`, `3075-3215` (uses `context.resolvePackageEntries` at L3203-3208).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:1602-1792`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:998-1000`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:**
  1. **`analyzeFile` invokes `prepareWorkspaceManifest` (pre-existing I/O boundary note)** — `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:1001-1011`.
     - _Spec drift evidence:_ `code-graph:language-adapter` states that I/O is permitted only in `identity` and `prepare`, while `analyzeFile` should not perform I/O. The pre-existing call in `analyzeFile` supports direct unit tests that invoke `analyzeFile` without running `prepare`.
     - _Implementation note:_ Session caching (`manifests.has(workspace.codeRoot)` at L758) ensures each manifest is still read at most once per run, and `entrySurface` performs zero I/O.
  2. **Nameless `package.json` with `graph.package: { ecosystem: 'npm', name }` override** — `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts:773-785`.
     - _Evidence:_ `prepareWorkspaceManifest` returns `{ kind: 'skip' }` when `package.json` lacks a non-empty `name`. If a workspace has a nameless `package.json` containing `exports`/`main` and sets `graph.package: { ecosystem: 'npm', name: '...' }`, `entrySurface` will skip the workspace because `manifests.get(codeRoot)` is `null` (overriding an already-named `package.json` works normally). Neither spec requires nameless `package.json` fallback (unlike PHP's explicit nameless Composer fallback), so this is informational only.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/typescript-language-adapter.spec.ts` (128 tests passing, including `TypeScript package resolution hardening` L2502-2799 and `Parser-owned resource registration` L3068) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (TS entry surface & facet shape).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (npm/pypi isolation L684 & L946, nested workspaces sharing root `package.json` L728, `ambiguous-package` collision L774, `graph.package` false & override L811 & L882, TS barrel re-export ecosystem isolation L946) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 2 | Missing Tests: 0

---

## 2. `code-graph:python-language-adapter`

### Requirements Summary

- Handles `.py` and `.pyi`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['pyproject.toml']`.
- `packageResolution` facet declares `ecosystem: 'pypi'` and PEP 503 `normalizeIdentity` (lowercase ASCII, collapse `[-_.]+` to `-`), bounded `identity()` reading `[project].name` only and reporting skipped manifests via `report`, `prepare()` (no-op permitted), normalized `matchSpecifier()`, and I/O-free `entrySurface()` over `request.workspaces` checking `src/<topLevel>` and `<topLevel>` (preferring `.py` over `.pyi`).
- `reExportLinking.link` resolves intra-package absolute routes via `context.resolvePackageEntries(importerWorkspace, route.module)` and supports static `__all__` filtering.
- `resolveImports` uses `context.packageEntryFiles` / `context.resolvePackageExport`, supports submodule imports, emits `import:package` steps only when a local binding exists, and surfaces `ambiguous-package` diagnostics.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'pypi'`, `normalizeIdentity`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:580-618`, `2508-2594`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:2526-2528`.
- `reExportLinking.link` & `resolvePythonRoute`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:657-659`, `1142-1271` (uses `context.resolvePackageEntries` at L1258-1265).
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:1418-1537`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts:740-742`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/python-language-adapter.spec.ts` (108 tests passing, including `[project].name` vs `[tool.poetry].name` L654-715, skipped `pyproject.toml` diagnostic L1519-1535, re-export linking & `__all__` L1847-2265) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (Python entry surface L258-335, deleted `pyproject.toml` L525).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (npm/pypi isolation L684 & L946, intra-package absolute re-export via `resolvePackageEntries` L946, PEP 503 collision `acme-auth` vs `acme_auth` → `ambiguous-package` L1019) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 0 | Missing Tests: 0

---

## 3. `code-graph:go-language-adapter`

### Requirements Summary

- Handles `.go`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['go.mod']`.
- `packageResolution` facet declares `ecosystem: 'go'`, bounded `identity()` reading and unquoting `module` from `go.mod` with skipped-manifest diagnostics, `prepare()` indexing non-test `.go` directories and module offsets once per run, longest-prefix `matchSpecifier()`, and I/O-free `entrySurface()` projecting `request.packageRoot` across all claiming `request.workspaces` (excluding `_test.go`).
- `resolveImports` delegates to `context.packageEntryFiles` and `context.resolvePackageExport`, reports `ambiguous-package` diagnostics, binds namespace names with explicit-alias > declared-package-name > last-segment precedence, and enforces Go lexical shadowing across `call`, `construct`, and `type` qualified reference facts.

### Implementation Status

**Compliant.**

- `packageResolution` (`ecosystem: 'go'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:530-579`, `641-719`, `2327-2382`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:2346-2348`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:1182-1249`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts:822-824`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:** None.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/go-language-adapter.spec.ts` (105 tests passing, including `go.mod` manifest/identity/unquoting/offsets L594-650 & L1295-1410, qualified selectors & shadowing L1879-2610, parser resource registration L1860) and `packages/code-graph/test/infrastructure/tree-sitter/package-resolution.spec.ts` (Go entry surface & longest-prefix matching L336-395).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts` (nested Go workspaces sharing root `go.mod`, Go `graph.package` override without `go.mod`, and Go collision → `ambiguous-package` L1056-1133) and `packages/code-graph/test/application/use-cases/package-resolution.spec.ts`.
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 0 | Missing Tests: 0

---

## 4. `code-graph:php-language-adapter`

### Requirements Summary

- Handles `.php`; single parse with immediate `session.parserResources.register(sgRoot)`.
- `resolutionManifests()` returns `['composer.json']`.
- `packageResolution` facet declares `ecosystem: 'composer'`; `identity()` reads `name` from nearest bounded `composer.json` and reports skipped diagnostics for nameless/unparseable `composer.json` files (including standalone nameless manifests).
- `prepare()` selects named manifest first (falling back to nearest nameless `composer.json` only when no named manifest exists within repo bound), reads and parses the chosen `composer.json` once, merges `autoload` before `autoload-dev` keeping all directories, and honors `workspace.packageOverride` (`false` opt-out and `{ ecosystem: 'composer', name }` override).
- `matchSpecifier()` resolves longest PSR-4 prefix among active prepared owners; `entrySurface()` projects PSR-4 candidates onto all claiming `request.workspaces` sharing `request.packageRoot` (most specific `codeRoot` first) in portable `/` form with zero filesystem I/O (including no `realpathSync`).
- `resolveImports()` checks exact `qualifiedNames` first, then `context.packageEntryFiles` (selecting first indexed non-test candidate), then own-PSR-4 fallback only for nameless workspaces when `entries.reason !== 'ambiguous-package'`, surfacing `ambiguous-package` and `not-exported` diagnostics.
- `qualifiedNameResolution.resolveToPath()` reads only session-prepared PSR-4 maps and never falls back to unindexed absolute paths.

### Implementation Status

**Compliant.**

- `inspectComposerManifest` (single-parse, `autoload` + `autoload-dev` merge, portable canonical paths): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:577-638`.
- `packageResolution` (`ecosystem: 'composer'`, `identity`, `prepare`, `matchSpecifier`, `entrySurface`): `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:645-660`, `2293-2500`.
- Standalone nameless `composer.json` diagnostic fix: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2371-2374`.
- `graph.package` opt-out & override handling in `preparePackages`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2402-2416`.
- `resolutionManifests()`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:2282-2284`.
- `qualifiedNameResolution`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:674-686`, `2533-2592`.
- `resolveImports`: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:1083-1175`.
- Parser resource registration: `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:784-786`.

### Discrepancies

- **Critical:** None.
- **Warning:** None.
- **Info:**
  1. **`analyzeFile` invokes `prepareResolutionMetadata` (pre-existing I/O boundary note)** — `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts:782`, `2506-2520`.
     - _Spec drift evidence:_ Same pre-existing pattern as `TypeScriptLanguageAdapter`: `analyzeFile` populates session PSR-4 state via `readComposerManifest` when `context.codeRoot !== undefined` so direct `analyzeFile` unit tests work without calling `prepare`. Session caching (`manifestByCodeRoot.has(codeRoot)` at L2301) ensures each manifest is read at most once per run, and Pass 2 (`entrySurface` / `resolveToPath` / `resolveImports`) performs zero filesystem I/O.

### Test Coverage & Missing Tests

- **Unit tests:** `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` (137 tests passing), including:
  - Single-parse `prepare` + `autoload`/`autoload-dev` merge (L2427), longest-prefix ordering (L2461), own PSR-4 fallback & non-test exclusion (L2544, L2610).
  - Skipped nameless `composer.json` with named parent (L2717) and **standalone nameless `composer.json` diagnostic** (L2736-2751).
  - **3-workspace nested PHP `entrySurface`** (`root`, `app`, `app-web` → `app:src/Service/Mailer.php`) (L2753-2796).
  - `prepare` prefers named `composer.json` over nearest nameless (L2798) and `entrySurface` performs no `realpathSync`/FS I/O (L2830).
- **Integration tests:** `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts:1135-1230` covering **3-workspace nested PHP** (`php-root`, `php-app`, `php-app-web`), **PHP `graph.package` override** (`php-override` → `{ ecosystem: 'composer', name: 'acme/override' }`), and **PHP collision** (`ambiguous-package: 1`, `externalPackageImports: 0`).
- **Missing Tests:** None.

### Spec Dependency Chain & Global Consistency

- Consistent with `code-graph:language-adapter`, `code-graph:workspace-integration`, `default:_global/architecture`, and `default:_global/testing`.

### Summary Counts

- Critical: 0 | Warning: 0 | Info: 1 | Missing Tests: 0
