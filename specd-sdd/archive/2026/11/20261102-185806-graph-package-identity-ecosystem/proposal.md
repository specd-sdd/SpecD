# Proposal: graph-package-identity-ecosystem

## Motivation

Package-specifier import resolution in `@specd/code-graph` currently indexes every package claim into a single flat `Map<identity, workspace>` and deletes any identity claimed by more than one workspace. As a result, two real-world layouts — nested workspaces sharing one root manifest (e.g., `./`, `app`, `app/webroot`, `cake` sharing one `composer.json` or monorepo root `package.json`) and unrelated packages sharing a name across different ecosystems (e.g., npm `utils` and Python `utils`) — trigger false collisions that silently erase the package and drop legitimate `IMPORTS` and `CALLS` edges without reporting an import diagnostic. Fixing this before `code-graph-symbol-contracts` and the `graph-flows-*` chain ensures cross-workspace package resolution is deterministic, ecosystem-isolated, and transparent when genuine collisions occur.

## Current behaviour

- In `packages/code-graph/src/application/use-cases/index-code-graph.ts`, Pass 1 collects package claims from every adapter's `packageResolution.identity(codeRoot, repoRoot, report)` into one flat `packageToWorkspace: Map<string, string>` and `claims: Map<string, Set<string>>` without distinguishing ecosystem or manifest path.
- When two workspaces claim the same raw string, `packageToWorkspace.delete(identity)` removes it for everyone and emits a manifest diagnostic. Every subsequent import of that package falls through to `reason: 'package-unknown'`, which `recordImportDiagnostic` classifies as an external dependency (`externalPackageImports++`) and excludes from `importDiagnostics.byReason` / `samples`, making the broken resolution invisible.
- `PackageResolutionFacet.identity()` discards `manifestPath` and `packageRoot` even though `findPackageManifest` in `packages/code-graph/src/infrastructure/tree-sitter/find-manifest-field.ts` already returns both.
- `PackageImportResolver` (`packages/code-graph/src/application/services/package-import-resolver.ts`) passes `[...packageToWorkspace.keys()]` from all ecosystems to `facet.matchSpecifier`, does not know the importing workspace, and passes a single `workspace: string` to `facet.entrySurface(request)`.
- `ImportResolutionContext` (`packages/code-graph/src/domain/value-objects/language-adapter.ts`) and `ReExportLinkContext` (`packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`) both expose the flat `packageToWorkspace: ReadonlyMap<string, string>`. Both `TypeScriptLanguageAdapter.linkReExports` and `PythonLanguageAdapter.linkReExports` read it directly, inheriting the same cross-ecosystem leakage and single-workspace assumption.
- All four built-in adapters (`TypeScriptLanguageAdapter`, `PythonLanguageAdapter`, `GoLanguageAdapter`, `PhpLanguageAdapter`) key `prepare`/`entrySurface` state by single workspace name and compare package identities as raw strings (no ecosystem normalization such as Python PEP 503).
- `SpecdWorkspaceGraphConfig` (`packages/core/src/application/specd-config.ts`) has no option to override or opt out of manifest-discovered package identity for a workspace.

## Proposed solution

Replace the flat `packageToWorkspace` model with an ecosystem-namespaced, manifest-backed package registry, graceful collision degradation with an explicit `ambiguous-package` diagnostic, and an optional per-workspace configuration escape hatch:

1. **Ecosystem-namespaced `PackageResolutionFacet`**:
   - Add `readonly ecosystem: PackageEcosystem` (`'npm' | 'pypi' | 'composer' | 'go'`, extensible string/closed union declared by each facet — never inferred from language id so TypeScript and JavaScript share `'npm'`).
   - Add optional `normalizeIdentity?(identity: string): string` (defaulting to exact string identity) so ecosystem rules such as Python PEP 503 (`Foo_Bar` ≡ `foo-bar`) govern collision detection and lookup consistently.
   - Change `identity(codeRoot, repoRoot?, report?)` to return a structured `PackageIdentityClaim` (`{ name, packageRoot, manifestPath }`) instead of a bare string, preserving the canonical manifest location that `findPackageManifest` already produces.
2. **Manifest-backed package identity (multi-workspace packages)**:
   - Group claims in `IndexCodeGraph` by `(ecosystem, normalizedName)` → set of distinct canonical manifests (`manifestPath`).
   - Multiple workspaces pointing to the **same manifest** represent **one package** spanning those workspaces (not a collision); the package record holds its `packageRoot`, `manifestPath`, and the sorted list of claiming `workspaces`.
   - Multiple **distinct manifests** claiming the same `(ecosystem, normalizedName)` constitute a **real collision**.
   - Update `PackageEntryRequest` to provide the package's `packageRoot` and claiming `workspaces: readonly string[]` (in place of a single `workspace: string`), and update all four adapters' `prepare`/`entrySurface` implementations so entry files are resolved from the manifest root and attributed to the indexed workspace that owns each file.
3. **Graceful collision degradation & `ambiguous-package` diagnostic**:
   - Real collisions no longer delete the package from the registry.
   - `PackageImportResolver.forAdapter(adapter, importerWorkspace)` binds the importing workspace (already known per file in `IndexCodeGraph` Pass 2).
   - When resolving a specifier within the adapter's ecosystem only (`matchSpecifier` receives only known identities of that ecosystem):
     - If one manifest owns the matched identity, resolve it directly.
     - If multiple distinct manifests claim the matched identity, prefer the manifest claimed by `importerWorkspace`, else the unique nearest ancestor whose `codeRoot` contains the importer's `codeRoot`; if still ambiguous, return `{ status: 'unresolved', reason: 'ambiguous-package' }`.
   - Add `'ambiguous-package'` to `ImportUnresolvedReason` so `IndexCodeGraph` counts and samples it in `importDiagnostics` instead of hiding it under `externalPackageImports`.
4. **Replace flat `packageToWorkspace` in `ImportResolutionContext` and `ReExportLinkContext`**:
   - Remove `packageToWorkspace: ReadonlyMap<string, string>` from `ImportResolutionContext` and `ReExportLinkContext`.
   - Provide `ReExportLinkContext` with an ecosystem-scoped, importer-aware package entry lookup helper (backed by `PackageImportResolver`) so TypeScript and Python re-export linking obey the exact same ecosystem isolation, multi-workspace manifest support, and proximity disambiguation as direct imports.
5. **Optional workspace config escape hatch (`workspaces.<name>.graph.package`)**:
   - Extend `SpecdWorkspaceGraphConfig` (`core:config`) and `ConfigLoader` (`core:config-loader`) with an optional `package?: false | { readonly ecosystem: string; readonly name: string }` (or validated ecosystem/name shape).
   - `package: false` opts the workspace out of claiming any manifest-discovered package identity (useful for static-asset or non-package nested workspaces).
   - `package: { ecosystem, name }` declares an explicit synthetic manifest claim rooted at the workspace's `codeRoot` for that ecosystem, overriding manifest discovery for that ecosystem in that workspace.
   - Propagate `package` through `EffectiveWorkspaceGraphConfig` and `computeGraphFingerprint` so changing `workspaces.<name>.graph.package` marks the graph stale and triggers re-indexing.

## Specs affected

### New specs

- none

### Modified specs

- `core:config`: add optional `workspaces.<name>.graph.package` (`false` or `{ ecosystem, name }`) to `SpecdWorkspaceGraphConfig` and its Zod config schema.
  - Depends on (added): none
  - Depends on (removed): none
- `core:config-loader`: validate and map `workspaces.<name>.graph.package` when loading `specd.yaml`, rejecting invalid shapes or empty names/ecosystems.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:language-adapter`: extend `PackageResolutionFacet` with `ecosystem`, optional `normalizeIdentity`, structured `PackageIdentityClaim` (`name`, `packageRoot`, `manifestPath`), and multi-workspace `PackageEntryRequest` (`packageRoot`, `workspaces`); add `'ambiguous-package'` to `ImportUnresolvedReason`; replace flat `packageToWorkspace` in `ImportResolutionContext` and `ReExportLinkContext` with ecosystem-scoped, importer-aware package resolution helpers.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:workspace-integration`: propagate `workspaces.<name>.graph.package` through `EffectiveWorkspaceGraphConfig` and include it in `computeGraphFingerprint` so package identity overrides participate in staleness detection and workspace indexing inputs.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:typescript-language-adapter`: declare `ecosystem: 'npm'`, return `{ name, packageRoot, manifestPath }` from `identity()`, resolve `entrySurface` across all workspaces covered by a manifest root, and migrate `reExportLinking` from flat `packageToWorkspace` to the importer-aware helper.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:python-language-adapter`: declare `ecosystem: 'pypi'` with PEP 503 `normalizeIdentity`, return `{ name, packageRoot, manifestPath }` from `identity()`, resolve `entrySurface` across multi-workspace manifest roots, and migrate `reExportLinking` from flat `packageToWorkspace` to the importer-aware helper.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:go-language-adapter`: declare `ecosystem: 'go'`, return `{ name, packageRoot, manifestPath }` from `identity()`, and resolve `entrySurface` from `packageRoot` across all workspaces covered by the `go.mod` root.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:php-language-adapter`: declare `ecosystem: 'composer'`, return `{ name, packageRoot, manifestPath }` from `identity()`, and resolve `entrySurface` / PSR-4 autoload roots from `packageRoot` across all workspaces covered by the `composer.json` root.
  - Depends on (added): none
  - Depends on (removed): none
- `code-graph:indexer`: build the ecosystem-and-manifest package registry from adapter claims and workspace config overrides (`package: false` / `{ ecosystem, name }`); treat shared manifests across workspaces as a single multi-workspace package; preserve real collisions and resolve them by importer workspace or ancestor proximity; report unresolved collisions as `ambiguous-package` in `importDiagnostics`; pass importer-scoped helpers to `resolveImports` and `reExportLinking`.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Blast radius**: `graph impact` over `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts` and `packages/code-graph/src/application/services/package-import-resolver.ts` reports **`CRITICAL`** risk — **11 direct, 29 indirect, 68 transitive dependents** across **102 files** (130 test files omitted), primarily because `packages/code-graph/src/public.ts` re-exports the facet and context types to `@specd/sdk` and `@specd/cli`. Concrete code edits are concentrated inside `packages/core` (config types/schema/loader) and `packages/code-graph` (facets, resolver, indexer, config resolution, and the 4 Tree-sitter adapters).
- **Core (`packages/core/src`)**: `application/specd-config.ts`, `application/ports/config-schema.ts`, `infrastructure/fs/config-loader.ts`.
- **Code Graph Domain (`packages/code-graph/src/domain`)**: `value-objects/language-adapter-facets.ts`, `value-objects/language-adapter.ts`, `value-objects/index-options.ts` (workspace package override input), `value-objects/index.ts`, `public.ts`.
- **Code Graph Application (`packages/code-graph/src/application`)**: `services/package-import-resolver.ts`, `use-cases/index-code-graph.ts`, `use-cases/_shared/resolve-effective-graph-config.ts`, `use-cases/_shared/compute-graph-fingerprint.ts`.
- **Code Graph Infrastructure (`packages/code-graph/src/infrastructure/tree-sitter`)**: `{typescript,python,go,php}-language-adapter.ts` (all 4 already use `findPackageManifest`, which already returns `packageRoot` and `manifestPath`).
- **Storage / Schema**: **No SQLite schema version bump** (`SQLITE_SCHEMA_VERSION` stays 16). `importDiagnostics` is non-persisted and already typed as `Partial<Record<ImportUnresolvedReason, number>>`.
- **Documentation (`default:_global/docs`)**:
  - `docs/guide/workspaces.md` (document `workspaces.<name>.graph.package` in the workspace configuration table and option descriptions).
  - `docs/guide/configuration.md` and `docs/guide/configuration-examples.md` (add `graph.package` override / opt-out examples).
  - `docs/code-graph/` pages covering package resolution, multi-workspace manifests, ecosystem isolation, and the `ambiguous-package` diagnostic.
  - JSDoc on every added or modified public type, property, and method.
- **Tests**: unit and integration tests for `core:config`/`config-loader`, `PackageImportResolver`, `IndexCodeGraph` (cross-ecosystem same-name, nested workspaces sharing one manifest, real same-ecosystem collision with proximity disambiguation and `ambiguous-package` diagnostic, `package: false` and `package: { ecosystem, name }` overrides, fingerprint invalidation), and all 4 adapters + TS/Python re-export linking.

## Technical context

- **Position in roadmap**: Step 0 (before `code-graph-symbol-contracts` and the `graph-flows-01..15` chain, per `EXPLORATION_CODE_GRAPH_FLOWS.md` §22 and §23.4).
- **Consumer language-neutrality**: ecosystems (`'npm'`, `'pypi'`, `'composer'`, `'go'`) are declared by each adapter's `packageResolution.ecosystem` property; `IndexCodeGraph` and `PackageImportResolver` never branch on language id (so TypeScript and JavaScript naturally share `'npm'`).
- **Determinism ("no guessing" rule)**: a real collision between two distinct manifests in the same ecosystem resolves only when the importer's own workspace or a unique nearest ancestor `codeRoot` selects one manifest; otherwise no edge is emitted and `ambiguous-package` is recorded.
- **Replacing `packageToWorkspace`**: agreed to replace the flat `ReadonlyMap<string, string>` on both `ImportResolutionContext` and `ReExportLinkContext` rather than keeping parallel legacy and structured maps.
- **Config escape hatch included now**: agreed to include `workspaces.<name>.graph.package` (`false | { ecosystem, name }`) in this change rather than deferring it, adding `core:config` and `core:config-loader` to scope. Because `name` is a package identifier rather than a filesystem path, project-relative path normalization rules do not apply to it.
- **Rejected alternative**: restricting manifest discovery to a workspace's own `codeRoot` (no upward walk unless opted in) was rejected because it breaks legitimate root-manifest / subdirectory-code layouts; grouping claims by canonical `manifestPath` solves nested workspaces cleanly without breaking upward discovery.
- **Edge cases to cover in specs/design**:
  - A single workspace containing manifests for two different ecosystems (e.g., `package.json` + `pyproject.toml`): allowed without collision because claims are keyed by `(ecosystem, normalizedName)`.
  - Python PEP 503 normalization (`Foo_Bar` vs `foo-bar`) vs case-sensitive ecosystems.
  - Distribution name vs import name differences (e.g., `Pillow` / `PIL` in Python) remain handled by `matchSpecifier` while collision grouping uses normalized manifest identity.
  - `workspaces.<name>.graph.package: false` suppresses manifest claims for that workspace without disabling imports _from_ that workspace to other packages.

## Open questions

- none
