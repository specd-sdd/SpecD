# Design: graph-package-identity-ecosystem

## Affected areas

### `@specd/core`

1. `packages/core/src/application/specd-config.ts`
   - Add `SpecdWorkspaceGraphPackageConfig`:
     ```ts
     export type SpecdWorkspaceGraphPackageConfig =
       | false
       | {
           readonly ecosystem: string
           readonly name: string
         }
     ```
   - Add `readonly package?: SpecdWorkspaceGraphPackageConfig` to `SpecdWorkspaceGraphConfig`.
2. `packages/core/src/application/ports/config-schema.ts`
   - Add strict Zod schema for `workspaces.<name>.graph.package`:
     - `z.union([z.literal(false), z.object({ ecosystem: z.string().trim().min(1), name: z.string().trim().min(1) }).strict()]).optional()`
   - Keep `projectGraphSchema` strict without `package` so project-level `graph.package` is rejected with `ConfigValidationError`.
   - In `deepMergeRawConfig`, treat `workspaces.<name>.graph.package` as an atomic replacement leaf (do not deep-merge a partial overlay object with a base object; replace the base value wholesale so incomplete overlay objects fail validation).
3. `packages/core/src/infrastructure/fs/config-loader.ts`
   - Map `ws.graph.package` onto the resolved `SpecdWorkspaceGraphConfig.package` only when declared (absent when omitted).
   - In layered config merge (`specd.yaml` + `specd.local.yaml`), a later layer's `ws.graph.package` replaces the earlier value atomically.
4. `packages/core/src/application/index.ts`, `packages/core/src/public.ts`, and `packages/sdk/src/core-reexports.ts`
   - Export `type SpecdWorkspaceGraphPackageConfig` from `@specd/core` and re-export it from `@specd/sdk`.

### `@specd/code-graph` — Domain (`packages/code-graph/src/domain`)

5. `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`
   - Add `PackageEcosystem` (`'npm' | 'pypi' | 'composer' | 'go' | (string & {})` or `string` with canonical constants `PackageEcosystem`), `PackageIdentityClaim`, and update `PackageEntryRequest`, `PackageResolutionFacet`, `ReExportLinkContext`, `ImportUnresolvedReason`, and `PackageEntryResolution`.
   - Remove `packageToWorkspace: ReadonlyMap<string, string>` from `ReExportLinkContext` and replace with `readonly resolvePackageEntries: (importerWorkspace: string, specifier: string) => PackageEntryResolution`.
   - Add `'ambiguous-package'` to `ImportUnresolvedReason`.
6. `packages/code-graph/src/domain/value-objects/language-adapter.ts`
   - Remove `readonly packageToWorkspace: ReadonlyMap<string, string>` from `ImportResolutionContext`.
7. `packages/code-graph/src/domain/value-objects/index-options.ts`
   - Add `WorkspacePackageConfig = false | { readonly ecosystem: string; readonly name: string }`.
   - Add `readonly package?: WorkspacePackageConfig` to `ProjectWorkspaceGraphConfig` (per-workspace entry in `ProjectGraphConfig.workspaces`).
8. `packages/code-graph/src/domain/value-objects/index.ts` and `packages/code-graph/src/public.ts`
   - Export `type PackageEcosystem`, `type PackageIdentityClaim`, `type WorkspacePackageConfig`.

### `@specd/code-graph` — Application (`packages/code-graph/src/application`)

9. `packages/code-graph/src/application/services/package-import-resolver.ts`
   - Replace `packageToWorkspace: ReadonlyMap<string, string>` in `PackageImportResolverDeps` with the ecosystem-and-manifest `PackageRegistry` plus workspace `codeRoot` metadata (`workspaceCodeRoots: ReadonlyMap<string, string>`).
   - Update `forAdapter(adapter: LanguageAdapter, importerWorkspace: string): PackageImportHelpers` to bind `importerWorkspace`.
   - Add `forReExportLinking(adapter: LanguageAdapter): (importerWorkspace: string, specifier: string) => PackageEntryResolution` (returns `{ status: 'unresolved', reason: 'facet-absent' }` when the adapter's package resolution is absent or disabled).
   - Query only the registry map for `facet.ecosystem`, pass only that ecosystem's known package names to `facet.matchSpecifier`, disambiguate real collisions by importer workspace or unique nearest ancestor `codeRoot`, return `{ status: 'unresolved', reason: 'ambiguous-package' }` when unresolved, and call `facet.entrySurface({ specifier, packageName, packageRoot, workspaces, session })`.
10. `packages/code-graph/src/application/use-cases/index-code-graph.ts`
    - Build the `PackageRegistry` in Pass 1:
      - Honor `effectiveGraphConfig.workspaces.get(ws.name)?.package`:
        - `false`: skip all `packageResolution.identity` calls for that workspace.
        - `{ ecosystem, name }`: register a synthetic manifest claim (`manifestPath = <synthetic:config:${ws.name}:${ecosystem}>`, `packageRoot = canonical(ws.codeRoot)`) for that ecosystem and skip adapter `identity()` calls whose `facet.ecosystem === ecosystem` for that workspace.
      - Normalize claim names via `facet.normalizeIdentity?.(claim.name) ?? claim.name`.
      - Group by `(ecosystem, normalizedName)` → `Map<canonicalManifestPath, PackageManifestRecord>`.
      - Same `manifestPath` across multiple workspaces merges `workspaces` (sorted, deduplicated) with zero collision diagnostic.
      - Multiple distinct `manifestPath`s under the same `(ecosystem, normalizedName)` emit one non-fatal diagnostic in `IndexResult.diagnostics` naming `ecosystem`, `name`, and conflicting workspaces, and **retain all conflicting records** in the registry.
      - `purgeDisabledAdapterClaims(adapter)` removes only claims contributed solely by that adapter (re-checking whether a manifest record still has claims from other enabled adapters or config overrides).
    - Pass `resolvePackageEntries: packageImportResolver.forReExportLinking(adapter)` to `adapter.reExportLinking.link(...)`.
    - Pass `packageImportResolver.forAdapter(adapter, wsName)` to `adapter.resolveImports(...)` (and stop passing flat `packageToWorkspace`).
    - Ensure `recordImportDiagnostic` counts and samples `'ambiguous-package'` in `importDiagnostics.total`, `byReason['ambiguous-package']`, and `samples` (never in `externalPackageImports`).
11. `packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts`
    - Add `readonly package?: WorkspacePackageConfig` to `EffectiveWorkspaceGraphConfig` and propagate from `graphConfig.workspaces.get(ws)?.package`.
12. `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts`
    - Include `package: wsGraph?.package ?? null` in each workspace's fingerprint payload so changing `workspaces.<name>.graph.package` invalidates the stored fingerprint and triggers a rebuild.

### `@specd/code-graph` — Infrastructure (`packages/code-graph/src/infrastructure/tree-sitter`)

13. `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts`
    - In `validateAdapter()`, validate that when `packageResolution` is present:
      - `ecosystem` is a non-empty trimmed string (`typeof ecosystem === 'string' && ecosystem.trim().length > 0`), else throw `SpecdError('INVALID_LANGUAGE_ADAPTER')`.
      - `normalizeIdentity`, when `!== undefined`, is a function, else throw `SpecdError('INVALID_LANGUAGE_ADAPTER')`.
14. `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`
    - Declare `ecosystem: 'npm'` on `packageResolutionFacet`.
    - Return `{ name, packageRoot: result.match.packageRoot, manifestPath: result.match.manifestPath }` from `getPackageIdentity`.
    - Store canonical `codeRoot` and canonical `packageRoot` during `prepare`, sort claimants by canonical `codeRoot.length` descending (tie-break by workspace name), and use `request.packageRoot` in `entryCandidatePaths` / `entrySurface`.
    - Update `reExportLinking.link` / `linkReExports` to call `context.resolvePackageEntries(importerWorkspace, specifier)` instead of reading `packageToWorkspace`.
15. `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`
    - Declare `ecosystem: 'pypi'` and `normalizeIdentity: normalizePythonPackageName` (PEP 503: `.toLowerCase().replace(/[-_.]+/g, '-')`) on `packageResolutionFacet`.
    - Return `{ name, packageRoot: result.match.packageRoot, manifestPath: result.match.manifestPath }` from `getPackageIdentity`.
    - Update `entrySurface` to search `<ws>:src/<topLevel>` and `<ws>:<topLevel>` across all claiming `request.workspaces` (in deterministic order).
    - Update `reExportLinking.link` / `linkReExports` to call `context.resolvePackageEntries(importerWorkspace, specifier)` for intra-package absolute re-export routes (preserving `Requirement: Public surface and stub behavior`) instead of reading `packageToWorkspace`.
16. `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`
    - Declare `ecosystem: 'go'` on `packageResolutionFacet`.
    - Return `{ name, packageRoot: result.match.packageRoot, manifestPath: result.match.manifestPath }` from `getPackageIdentity`.
    - Store canonical `codeRoot` per workspace in `prepare` (in addition to module offset) and in `entrySurface` compute each claiming workspace's offset relative to `request.packageRoot` (supporting `graph.package: { ecosystem: 'go', name }` overrides even when no `go.mod` exists on disk) with zero Pass 2 I/O.
17. `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`
    - Declare `ecosystem: 'composer'` on `packageResolutionFacet`.
    - Return `{ name, packageRoot: result.match.packageRoot, manifestPath: result.match.manifestPath }` from `getPackageIdentity`, and invoke `report(...)` for a standalone nameless `composer.json` fallback when `result.match?.value.name === undefined` (so every skipped nameless manifest within `repoRoot` is reported even when no named ancestor exists).
    - Support `graph.package` overrides/opt-outs in `preparePackages`, `matchQualifiedNameToPackage`, and `qualifiedNameEntries`: do not reject claiming `request.workspaces` in `qualifiedNameEntries` when on-disk `composer.json` `name` differs from `request.packageName`; check `request.session.getFileId(filePath) !== undefined` (or emit all containing claiming workspaces in deepest-`codeRoot`-first order) so an excluded child workspace does not block a parent workspace's indexed file; and in `resolveImports`, guard the own-PSR-4 fallback so it only runs for nameless workspaces when `packageEntryFiles` did not report `ambiguous-package`.
    - Note on `IndexCodeGraph` (`packages/code-graph/src/application/use-cases/index-code-graph.ts`): read `options.graphConfig.workspaces?.get(ws.name)?.package` when building the package registry across `accessible` (`configuredWorkspaces ?? workspaces`), so partial runs (`--workspace`) honor `graph.package` overrides/opt-outs on unselected workspaces; and fix `isAncestorPath` in `package-import-resolver.ts` to normalize `\` to `/` and check `rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)`.

### Documentation (`docs/`)

18. `docs/guide/workspaces.md` — add `package` to the `graph` row and document `workspaces.<name>.graph.package` (`false` and `{ ecosystem, name }`).
19. `docs/guide/configuration.md` and `docs/guide/configuration-examples.md` — add `graph.package` to prose, the "Complete configuration reference and cascade rules" table, Example 3, and Example 6 (Exhaustive Reference Configuration).
20. `docs/code-graph/language-adapters.md` — remove stale `packageToWorkspace` references on `ReExportLinkContext` / `ImportResolutionContext`, update "No optional members" to reflect `normalizeIdentity?`, add `ambiguous-package` to the `ImportUnresolvedReason` table, and update the `zig2` example to match the new `PackageResolutionFacet` contract.
21. JSDoc on every added or modified public symbol, property, and method (`default:_global/docs`).

### Blast radius & Risk assessment

- `graph impact` over `language-adapter-facets.ts` and `package-import-resolver.ts` reports **`CRITICAL`** (11 direct, 29 indirect, 68 transitive dependents across 102 files; 130 test files omitted) because `packages/code-graph/src/public.ts` re-exports facet/context types.
- No downstream `@specd/sdk` or `@specd/cli` runtime code reads `packageToWorkspace` directly; `IndexResult.importDiagnostics.byReason` is already `Partial<Record<ImportUnresolvedReason, number>>`.
- **SQLite storage is untouched** (`SQLITE_SCHEMA_VERSION` remains `16`).

---

## New constructs

### 1. `PackageEcosystem` & `PackageIdentityClaim` (`packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`)

```ts
/**
 * Closed set of built-in package ecosystems, extensible for custom adapters.
 */
export type BuiltInPackageEcosystem = 'npm' | 'pypi' | 'composer' | 'go'
export type PackageEcosystem = BuiltInPackageEcosystem | (string & {})

/**
 * Manifest-backed package identity claim returned by {@link PackageResolutionFacet.identity}.
 */
export interface PackageIdentityClaim {
  /** Package name as declared in the manifest. */
  readonly name: string
  /** Canonical directory path of the matched manifest (the package root). */
  readonly packageRoot: string
  /** Canonical absolute path of the matched manifest file. */
  readonly manifestPath: string
}
```

### 2. Updated `PackageEntryRequest`, `PackageResolutionFacet`, `ReExportLinkContext`, `ImportUnresolvedReason`

```ts
export interface PackageEntryRequest {
  /** Full specifier as written, including any subpath. */
  readonly specifier: string
  /** Package identity returned by `matchSpecifier`. */
  readonly packageName: string
  /** Canonical directory path of the resolved package manifest. */
  readonly packageRoot: string
  /** Sorted workspace names sharing this manifest. */
  readonly workspaces: readonly string[]
  /** Run-scoped session holding data stored by `prepare`. */
  readonly session: IndexSession
}

export interface PackageResolutionFacet {
  /** Ecosystem identifier declared by this facet (e.g. 'npm', 'pypi', 'composer', 'go'). */
  readonly ecosystem: PackageEcosystem
  /**
   * Optional pure normalization mapping a raw package name to its canonical comparison key
   * within `ecosystem` (e.g. PEP 503 for PyPI). Defaults to exact string identity.
   */
  normalizeIdentity?(identity: string): string
  identity(
    codeRoot: string,
    repoRoot?: string,
    report?: (message: string) => void,
  ): PackageIdentityClaim | undefined
  prepare(context: PackagePreparationContext): void
  matchSpecifier(
    specifier: string,
    knownPackages: readonly string[],
    session: IndexSession,
  ): string | undefined
  entrySurface(request: PackageEntryRequest): readonly PackageEntry[]
}

export interface ReExportLinkContext {
  /** Session containing declarations, bindings, and prepared manifest facts. */
  readonly session: IndexSession
  /**
   * Resolves non-relative re-export specifiers for an importing workspace within the
   * adapter's ecosystem, applying manifest grouping and collision disambiguation.
   */
  readonly resolvePackageEntries: (
    importerWorkspace: string,
    specifier: string,
  ) => PackageEntryResolution
}

export type ImportUnresolvedReason =
  | 'facet-absent'
  | 'package-unknown'
  | 'ambiguous-package'
  | 'no-entry-surface'
  | 'not-exported'
  | 'ambiguous'

export type PackageEntryResolution =
  | {
      readonly status: 'resolved'
      readonly packageName: string
      readonly packageRoot: string
      readonly workspaces: readonly string[]
      readonly entries: readonly PackageEntry[]
    }
  | { readonly status: 'unresolved'; readonly reason: ImportUnresolvedReason }
```

### 3. `PackageManifestRecord` & `PackageRegistry` (`packages/code-graph/src/application/services/package-import-resolver.ts`)

```ts
/**
 * One canonical package manifest and the workspaces that resolve to it.
 */
export interface PackageManifestRecord {
  /** Ecosystem this package belongs to. */
  readonly ecosystem: PackageEcosystem
  /** Representative raw package name as declared in the manifest (or config override). */
  readonly name: string
  /** Normalized comparison key produced by `facet.normalizeIdentity ?? identity`. */
  readonly normalizedName: string
  /** Canonical directory path of the manifest (or workspace codeRoot for synthetic config override). */
  readonly packageRoot: string
  /** Canonical manifest file path, or synthetic key `config:<workspace>:<ecosystem>`. */
  readonly manifestPath: string
  /** Sorted workspace names claiming this manifest. */
  readonly workspaces: readonly string[]
}

/**
 * Ecosystem-namespaced registry mapping ecosystem -> normalizedName -> distinct manifest records.
 */
export type PackageRegistry = ReadonlyMap<
  PackageEcosystem,
  ReadonlyMap<string, readonly PackageManifestRecord[]>
>
```

### 4. `SpecdWorkspaceGraphPackageConfig` (`packages/core/src/application/specd-config.ts`) & `WorkspacePackageConfig` (`packages/code-graph/src/domain/value-objects/index-options.ts`)

```ts
export type SpecdWorkspaceGraphPackageConfig =
  | false
  | {
      readonly ecosystem: string
      readonly name: string
    }
```

---

## Data models & Contracts

- **Config YAML shape (`specd.yaml` / `specd.local.yaml`)**:
  ```yaml
  workspaces:
    static-assets:
      codeRoot: app/webroot
      graph:
        package: false
    app:
      codeRoot: app
      graph:
        package:
          ecosystem: composer
          name: acme/app
  ```
- **Validation constraints**:
  - Allowed only under `workspaces.<name>.graph.package` (never under root `graph`).
  - Either literal `false` or strict object `{ ecosystem, name }` with trimmed non-empty strings.
  - `true`, empty strings, whitespace-only strings, missing keys, or extra keys throw `ConfigValidationError`.
- **Fingerprint serialization**:
  - `computeGraphFingerprint` includes `package: wsGraph?.package ?? null` per workspace in canonical JSON order (`false`, `{ ecosystem, name }`, or `null`).
- **Workspace path containment helper** (cross-platform via `node:path`):
  - A canonical `codeRoot` contains a target path iff `const rel = path.relative(canonicalCodeRoot, canonicalTarget)` satisfies `rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))`.
  - Specificity ranking for nested workspaces: sort matching workspaces by `canonicalCodeRoot.length` descending, tie-breaking by `workspace.name.localeCompare(...)`.

---

## Approach & Execution flow

### Phase A — Building the `PackageRegistry` in `IndexCodeGraph` (before Pass 1)

1. For every accessible configured workspace `ws`:
   - Read `pkgOverride = effectiveGraphConfig.workspaces.get(ws.name)?.package`.
   - If `pkgOverride === false`: skip all manifest claims for `ws` and continue to next workspace.
   - If `pkgOverride` is `{ ecosystem, name }`:
     - Find any registered adapter with `adapter.packageResolution?.ecosystem === pkgOverride.ecosystem` to obtain `normalizeIdentity` (fallback: identity function).
     - Register a synthetic claim `{ ecosystem: pkgOverride.ecosystem, name: pkgOverride.name, normalizedName, packageRoot: canonical(ws.codeRoot), manifestPath: 'config:' + ws.name + ':' + pkgOverride.ecosystem, workspace: ws.name, source: 'config' }`.
   - For each registered adapter with `adapter.packageResolution !== undefined`:
     - Skip if `disabledPackageResolution.has(adapter)`.
     - Skip if `pkgOverride` is an object with `pkgOverride.ecosystem === adapter.packageResolution.ecosystem` (explicit config override wins for that ecosystem in `ws`).
     - Call `adapter.packageResolution.identity(ws.codeRoot, wsRepoRoot, report)`.
     - On thrown error: record in `errors`, add adapter to `disabledPackageResolution`, and purge claims contributed solely by that adapter.
     - If a `PackageIdentityClaim` is returned:
       - Compute `normalizedName = facet.normalizeIdentity ? facet.normalizeIdentity(claim.name) : claim.name`.
       - Merge into `registry[ecosystem][normalizedName]`:
         - If an entry with the same `canonical(claim.manifestPath)` already exists, add `ws.name` to its `workspaces` set and record `adapter` as a contributor.
         - Otherwise insert a new manifest entry for `canonical(claim.manifestPath)`.
2. After all workspaces and adapters are processed:
   - For every `(ecosystem, normalizedName)` with `records.length > 1` (multiple distinct `manifestPath`s):
     - Collect all workspace names across conflicting records, sort them, and push one non-fatal diagnostic into `IndexResult.diagnostics`:
       `Package identity collision in ecosystem "${ecosystem}": "${displayName}" is claimed by distinct manifests across workspaces ${sortedWorkspaces.join(', ')}`.
     - **Do NOT delete** the identity from the registry.

### Phase B — `prepare` and `reExportLinking` (between Pass 1 and Pass 2)

3. Call `adapter.packageResolution.prepare({ session, workspaces: packageWorkspaces, projectRoot })` once per enabled adapter. On failure, record diagnostic and purge claims contributed solely by that adapter.
4. For each adapter with `reExportLinking`:
   - Call `adapter.reExportLinking.link({ session, resolvePackageEntries: packageImportResolver.forReExportLinking(adapter) })`.
   - Inside TS and Python `linkReExports`, derive `importerWorkspace` from the barrel file's workspace prefix (`workspaceIdentityName(filePath)`) and call `context.resolvePackageEntries(importerWorkspace, specifier)`.

### Phase C — `PackageImportResolver.entryFiles(adapter, importerWorkspace, specifier)` (Pass 2 & Re-exports)

5. Resolve `facet`: if absent or adapter is in `disabledPackageResolution`, return `{ status: 'unresolved', reason: 'facet-absent' }`.
6. Read `ecosystemMap = registry.get(facet.ecosystem)`:
   - If `ecosystemMap === undefined || ecosystemMap.size === 0`, return `{ status: 'unresolved', reason: 'package-unknown' }`.
   - Build `knownPackages`: one representative `name` per `normalizedName` bucket in `ecosystemMap` (for adapters whose `matchSpecifier` compares raw or normalized names).
7. Call `matchedName = facet.matchSpecifier(specifier, knownPackages, session)`.
   - If `matchedName === undefined`, return `{ status: 'unresolved', reason: 'package-unknown' }`.
8. Normalize `key = facet.normalizeIdentity ? facet.normalizeIdentity(matchedName) : matchedName` and look up `records = ecosystemMap.get(key)`.
   - If `records === undefined || records.length === 0`, return `{ status: 'unresolved', reason: 'package-unknown' }`.
9. Select the target `PackageManifestRecord`:
   - If `records.length === 1`: select `records[0]`.
   - If `records.length > 1` (real same-ecosystem collision):
     - **Rule 1 (own workspace)**: filter `records` to those where `record.workspaces.includes(importerWorkspace)`. If exactly 1 matches, select it.
     - **Rule 2 (nearest ancestor `codeRoot`)**: look up `importerRoot = workspaceCodeRoots.get(importerWorkspace)`. For each record, find the deepest `codeRoot` among `record.workspaces` that is an ancestor of `importerRoot`. If a unique record has the strictly deepest ancestor `codeRoot`, select it.
     - **Otherwise**: return `{ status: 'unresolved', reason: 'ambiguous-package' }`.
10. Call `entries = facet.entrySurface({ specifier, packageName: selected.name, packageRoot: selected.packageRoot, workspaces: selected.workspaces, session })` and filter to indexed, non-test files.
    - If `entries.length === 0`, return `{ status: 'unresolved', reason: 'no-entry-surface' }`.
    - Return `{ status: 'resolved', packageName: selected.name, packageRoot: selected.packageRoot, workspaces: selected.workspaces, entries }`.

### Phase D — Multi-workspace `entrySurface` projection in the 4 adapters

- **TypeScript**: look up manifest by `packageRoot` (or any claiming workspace's prepared manifest entry); map each published target path relative to `packageRoot` to candidate relative paths, project onto claiming `request.workspaces` ordered by deepest canonical `codeRoot` first, and return indexed `${ws}:${rel}` entries.
- **Python**: for each claiming workspace in `request.workspaces` (ordered deepest `codeRoot` first), check `${ws}:src/${topLevel}` and `${ws}:${topLevel}` candidates against `session.getFileId`, deduplicating `.pyi` when `.py` is present.
- **Go**: compute `moduleRelativeDir` from `request.specifier` minus `request.packageName`; for each claiming workspace in `request.workspaces`, map `moduleRelativeDir` relative to that workspace's offset from `request.packageRoot` and return indexed non-test `.go` files from `goPackageFiles(session, ws, codeRootRelativeDir)`.
- **PHP**: resolve PSR-4 absolute file candidates from the prepared manifest for `request.packageRoot` (matching longest prefix first); project each absolute candidate onto claiming `request.workspaces` ordered by deepest canonical `codeRoot` first and return `${ws}:${rel}` entries.

---

## Error handling & Edge cases

- **Invalid `workspaces.<name>.graph.package`**: throws `ConfigValidationError` with key path; never silently ignored.
- **Same workspace with manifests in two ecosystems** (e.g. `package.json` + `pyproject.toml`): stored in `'npm'` and `'pypi'` maps independently; no collision.
- **Nested workspaces sharing one manifest** (e.g. `./`, `app`, `app/webroot`, `cake` → root `composer.json`): canonical `manifestPath` matches; merged into one `PackageManifestRecord` with `workspaces: ['app', 'app-webroot', 'cake', 'default']`; zero collision diagnostic.
- **`graph.package: false` on a nested workspace**: workspace is excluded from `workspaces` of the shared manifest; imports _from_ that workspace still resolve normally.
- **`graph.package: { ecosystem, name }` pointing to an ecosystem without a registered adapter**: claim is stored under that ecosystem without error, and has no effect on other ecosystems.
- **Python PEP 503 collision (`acme-auth` vs `acme_auth`)**: both normalize to `'acme-auth'` under `'pypi'`; grouped as a real collision, disambiguated by proximity or reported as `'ambiguous-package'`.
- **Two conflicting manifests both containing `importerWorkspace` or tied at equal ancestor depth**: neither wins → returns `'ambiguous-package'` (no guessing).
- **Adapter failure during `identity` or `prepare`**: claims contributed solely by that adapter are purged; config overrides and other ecosystems' claims remain intact.
- **Cross-platform paths**: all `codeRoot`, `packageRoot`, and `manifestPath` comparisons use `canonical(...)` + `node:path` (`path.relative`) and emit forward-slash graph paths via `toPortableGraphPath`.

---

## Key decisions

- **Decision 1 — Ecosystem declared on `PackageResolutionFacet.ecosystem` (not inferred from language id)**: TypeScript and JavaScript share `'npm'` and consumers stay strictly language-neutral. _Rejected_: mapping language ids to ecosystems inside `IndexCodeGraph`.
- **Decision 2 — Group claims by canonical `manifestPath` instead of restricting upward discovery**: preserves legitimate root-manifest / subdirectory-code layouts while eliminating false collisions in nested workspaces. _Rejected_: opt-in upward walk only.
- **Decision 3 — Retain conflicting manifests and degrade via proximity + `ambiguous-package`**: stops silent conversion of colliding internal packages into invisible external dependencies. _Rejected_: deleting colliding identities from the map.
- **Decision 4 — Replace flat `packageToWorkspace` on both `ImportResolutionContext` and `ReExportLinkContext`**: ensures direct imports and re-export barrels share one ecosystem-isolated, manifest-backed resolution path with zero duplicated maps. _Rejected_: keeping `packageToWorkspace` alongside the new helper.
- **Decision 5 — Include `workspaces.<name>.graph.package` in this change**: gives monorepos with non-package nested workspaces or non-standard layouts an immediate, clean escape hatch without waiting for a follow-up change.

---

## Trade-offs

- **Breaking change on internal/extension facet interfaces** (`PackageResolutionFacet.identity`, `PackageEntryRequest`, `ReExportLinkContext`, `ImportResolutionContext`) → Mitigated by updating all 4 built-in adapters, `IndexCodeGraph`, `PackageImportResolver`, test fixtures, and JSDoc in the same change; no external third-party language adapters exist yet.
- **Cross-package scope (`core` + `code-graph`)** → Adds `core:config` and `core:config-loader` to the change, overlapping with `fs-decouple-04-config-loader-opaque-bindings` and `graph-exclude-paths-project-relative`; mitigated by keeping the `core` addition strictly additive (`SpecdWorkspaceGraphConfig.package`).

---

## Spec impact

- **Direct dependents of modified specs**:
  - `code-graph:composition`, `code-graph:index-project-graph`, `code-graph:isolated-index-worker`, `sdk:run-index-project-graph`, `cli:graph-index`: consume `IndexResult.importDiagnostics` (already typed as `Partial<Record<ImportUnresolvedReason, number>>`) and `ProjectGraphConfig` (additive `package` field); existing requirements remain valid without spec changes.
  - `code-graph:resolve-symbol-reference`: operates on persisted bindings and `import:package` steps; unaffected.
- **No additional specs need to be added to scope.**

---

## Dependency map

```mermaid
graph LR
  Config["core:config + config-loader<br/>workspaces.&lt;w&gt;.graph.package"] --> EffCfg["resolveEffectiveGraphConfig<br/>+ computeGraphFingerprint"]
  EffCfg --> Indexer["IndexCodeGraph<br/>PackageRegistry (ecosystem, normalizedName -> manifests)"]
  Adapters["TS / Python / Go / PHP<br/>packageResolution (ecosystem, identity, entrySurface)"] --> Indexer
  Indexer --> Resolver["PackageImportResolver<br/>forAdapter(adapter, importerWs)<br/>forReExportLinking(adapter)"]
  Resolver --> ResolveImports["adapter.resolveImports"]
  Resolver --> ReExports["adapter.reExportLinking.link"]
```

```
┌─────────────────────────────────┐
│ specd.yaml (core:config-loader) │
│  workspaces.<w>.graph.package   │
└───────────────┬─────────────────┘
                ▼
┌─────────────────────────────────┐     ┌──────────────────────────────────┐
│ resolveEffectiveGraphConfig()   │────▶│ computeGraphFingerprint()        │
└───────────────┬─────────────────┘     └──────────────────────────────────┘
                ▼
┌─────────────────────────────────┐     ┌──────────────────────────────────┐
│ IndexCodeGraph (Pass 1)         │◀────│ 4 Adapters: packageResolution    │
│  PackageRegistry:               │     │  ecosystem + normalizeIdentity   │
│  (ecosystem, normName) ->       │     │  identity() -> {name, root, path}│
│    PackageManifestRecord[]      │     └──────────────────────────────────┘
└───────────────┬─────────────────┘
                ▼
┌─────────────────────────────────┐
│ PackageImportResolver [CRITICAL]│
│  - ecosystem isolation          │
│  - importer / ancestor proximity│
│  - 'ambiguous-package' reason   │
└───────┬─────────────────┬───────┘
        ▼                 ▼
┌───────────────┐ ┌────────────────────┐
│resolveImports │ │reExportLinking.link│
└───────────────┘ └────────────────────┘
```

---

## Migration / Rollback

- **Storage migration**: none (`SQLITE_SCHEMA_VERSION` remains `16`).
- **Automatic re-index**: projects that add or modify `workspaces.<name>.graph.package` automatically trigger a full re-index via the updated `computeGraphFingerprint`.
- **Rollback**: reverting the change restores the previous flat `packageToWorkspace` behavior without any database schema rollback.

---

## Audit Remediation Notes (Pass 3)

- **`PackageWorkspace.packageOverride` contract alignment (W1):** Document `packageOverride?: false | { readonly ecosystem: string; readonly name: string }` in `code-graph:language-adapter` and `docs/code-graph/language-adapters.md` so `PackagePreparationContext` and `ImportResolutionContext` match the implemented type.
- **`INVALID_LANGUAGE_ADAPTER` docs sync (W2):** Update the validation table in `docs/code-graph/language-adapters.md` to include `packageResolution.ecosystem`, `packageResolution.normalizeIdentity`, and `resolutionManifests()` rules, and verify them in `packages/code-graph/test/docs/language-adapters-docs.spec.ts` alongside `'ambiguous-package'`.
- **Canonical path port boundary (W3):** Remove the newly added `realpathSync` import from `IndexCodeGraph` (`packages/code-graph/src/application/use-cases/index-code-graph.ts`) and expose `resolveCanonicalPath(targetPath: string): string` on `WorkspaceAccessibilitySource` (with a safe `path.resolve(targetPath)` default so custom/test subclasses stay compatible) overridden with `realpathSync` in `NodeWorkspaceAccessibilitySource`.
- **Collision diagnostic emission order (W4):** Emit real-collision diagnostics into `IndexResult.diagnostics` after `prepare()` and `reExportLinking.link()` finish (on the post-failure-isolation registry) so a throwing adapter whose sole claims are purged never leaves a stale collision diagnostic.

---

## Testing

### Automated tests

1. **Core config & loader unit tests** (`packages/core/test/infrastructure/fs/config-loader.spec.ts`):
   - Valid `workspaces.<name>.graph.package: false` and `{ ecosystem, name }`.
   - Omitted `package` leaves property absent; local config layer replaces base layer.
   - Invalid values (`true`, empty/whitespace `ecosystem` or `name`, extra keys, project-level `graph.package`) throw `ConfigValidationError`.
2. **Fingerprint & effective config tests** (`packages/code-graph/test/application/use-cases/_shared/compute-graph-fingerprint.spec.ts`):
   - Changing `workspaces.<name>.graph.package` (`undefined` → `false` → `{ ecosystem, name }`) produces distinct fingerprints.
3. **`PackageImportResolver` unit tests** (`packages/code-graph/test/application/services/package-import-resolver.spec.ts`):
   - Ecosystem isolation (`matchSpecifier` never receives foreign-ecosystem identities).
   - Multi-workspace manifest record passes `packageRoot` and all claiming `workspaces` to `entrySurface`.
   - Real collision disambiguated by importer workspace, then by nearest ancestor `codeRoot`, else returns `'ambiguous-package'`.
   - `forReExportLinking` enforces the same rules and returns `'facet-absent'` when adapter package resolution is disabled.
4. **Adapter unit/integration tests** (`packages/code-graph/test/infrastructure/tree-sitter/{typescript,python,go,php}-language-adapter.spec.ts`):
   - Each adapter declares its `ecosystem` and returns `{ name, packageRoot, manifestPath }` from `identity()`.
   - Multi-workspace `entrySurface` projection onto nested child workspaces for TS, Python, Go, and PHP.
   - Python PEP 503 `normalizeIdentity` (`Acme_Auth` ≡ `acme-auth`).
   - TS and Python `reExportLinking.link` via `context.resolvePackageEntries`.
5. **Indexer end-to-end integration tests** (`packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`):
   - Cross-ecosystem same name (`npm` `utils` + `pypi` `utils`) resolves without collision.
   - Nested workspaces sharing one root manifest resolve without collision and attribute files to owning child workspace.
   - Real same-ecosystem collision emits non-fatal diagnostic in `IndexResult.diagnostics`, resolves via proximity for owning/child importer, and reports `byReason['ambiguous-package']` (not `externalPackageImports`) for unrelated importer.
   - `workspaces.<name>.graph.package: false` opts out without blocking outbound imports.
   - `workspaces.<name>.graph.package: { ecosystem, name }` overrides manifest discovery for that ecosystem.

### Manual / E2E verification

- Run `pnpm --filter @specd/core test` and `pnpm --filter @specd/code-graph test`.
- Run `pnpm build && node packages/cli/dist/index.js graph index --force --format text` on the SpecD repository and verify zero package collision diagnostics and zero regressions in `importDiagnostics`.
- Verify updated documentation pages under `docs/guide/` and `docs/code-graph/` build cleanly and match the implemented config schema.
