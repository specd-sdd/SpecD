# Tasks: graph-package-identity-ecosystem

## 1. Core configuration (`@specd/core`)

- [x] 1.1 Add `SpecdWorkspaceGraphPackageConfig` type and `package` field to `SpecdWorkspaceGraphConfig`
      `packages/core/src/application/specd-config.ts`: `SpecdWorkspaceGraphPackageConfig`, `SpecdWorkspaceGraphConfig` — add `readonly package?: SpecdWorkspaceGraphPackageConfig` (`false | { readonly ecosystem: string; readonly name: string }`) with JSDoc
      Approach: export `SpecdWorkspaceGraphPackageConfig` from `specd-config.ts`, `application/index.ts`, and `public.ts`
      (Req: Workspace-level graph configuration)
- [x] 1.2 Add strict Zod validation for `workspaces.<name>.graph.package`
      `packages/core/src/application/ports/config-schema.ts`: workspace graph schema — accept `z.union([z.literal(false), z.object({ ecosystem: z.string().trim().min(1), name: z.string().trim().min(1) }).strict()]).optional()`
      Approach: keep root `projectGraphSchema` strict without `package` so project-level `graph.package` is rejected with `ConfigValidationError`
      (Req: Workspace graph package override field)
- [x] 1.3 Map `ws.graph.package` in `ConfigLoader` with layer replacement semantics
      `packages/core/src/infrastructure/fs/config-loader.ts`: workspace graph mapping — forward `ws.graph.package` only when defined, preserving later-layer replacement in layered config merges
      Approach: spread `...(ws.graph.package !== undefined ? { package: ws.graph.package } : {})` without inventing defaults
      (Req: Workspace graph package override field)
- [x] 1.4 Add unit tests for `workspaces.<name>.graph.package` validation and loading
      `packages/core/test/infrastructure/fs/config-loader.spec.ts`: new describe block — test `false`, `{ ecosystem, name }`, omitted default, local-layer override, and rejection of `true`, blank strings, extra keys, and project-level `graph.package`
      Approach: assert `ConfigValidationError` naming the offending key for invalid shapes
      (Req: Workspace graph package override field)

## 2. Code-Graph domain contracts (`@specd/code-graph`)

- [x] 2.1 Extend `PackageResolutionFacet` and related facet types with ecosystem, manifest claim, and multi-workspace entries
      `packages/code-graph/src/domain/value-objects/language-adapter-facets.ts`: `PackageEcosystem`, `PackageIdentityClaim`, `PackageEntryRequest`, `PackageResolutionFacet`, `PackageEntryResolution`, `ImportUnresolvedReason` — add `ecosystem`, optional `normalizeIdentity`, `{ name, packageRoot, manifestPath }` identity return, `packageRoot` + `workspaces` on `PackageEntryRequest`/`PackageEntryResolution`, and `'ambiguous-package'` on `ImportUnresolvedReason`
      Approach: add full JSDoc and re-export new types from `domain/value-objects/index.ts` and `public.ts`
      (Req: Package resolution facet, Package import resolution context)
- [x] 2.2 Replace flat `packageToWorkspace` on `ImportResolutionContext` and `ReExportLinkContext`
      `packages/code-graph/src/domain/value-objects/language-adapter.ts` & `language-adapter-facets.ts`: `ImportResolutionContext`, `ReExportLinkContext` — remove `packageToWorkspace: ReadonlyMap<string, string>` and add `resolvePackageEntries(importerWorkspace: string, specifier: string): PackageEntryResolution` on `ReExportLinkContext`
      Approach: keep both contexts strictly ecosystem-scoped and language-neutral with full JSDoc
      (Req: Re-export linking facet, Package import resolution context)
- [x] 2.3 Add `WorkspacePackageConfig` to `ProjectGraphConfig` and propagate through effective config and fingerprint
      `packages/code-graph/src/domain/value-objects/index-options.ts`, `packages/code-graph/src/application/use-cases/_shared/resolve-effective-graph-config.ts`, `packages/code-graph/src/application/use-cases/_shared/compute-graph-fingerprint.ts` — add `package?: WorkspacePackageConfig`, forward into `EffectiveWorkspaceGraphConfig`, and serialize `package: wsGraph?.package ?? null` into each workspace's fingerprint input
      Approach: include `WorkspacePackageConfig` in `public.ts` exports and ensure fingerprint changes whenever `package` changes
      (Req: WorkspaceIndexTarget, Canonical module and package resolution identity, Discovery fingerprint uses effective config)

## 3. Package registry, resolver, and indexer orchestration

- [x] 3.1 Implement ecosystem-namespaced, manifest-backed `PackageRegistry` and proximity disambiguation in `PackageImportResolver`
      `packages/code-graph/src/application/services/package-import-resolver.ts`: `PackageManifestRecord`, `PackageRegistry`, `PackageImportResolver` — replace `packageToWorkspace` dep with `registry` + `workspaceCodeRoots`; update `forAdapter(adapter, importerWorkspace)` and add `forReExportLinking(adapter)`
      Approach: pass only `registry.get(facet.ecosystem)` keys to `matchSpecifier`; disambiguate multi-manifest collisions by (1) unique manifest containing `importerWorkspace`, (2) unique deepest ancestor `codeRoot`, else return `{ status: 'unresolved', reason: 'ambiguous-package' }`; call `entrySurface({ specifier, packageName, packageRoot, workspaces, session })`
      (Req: Cross-workspace package resolution, Package import resolution context)
- [x] 3.2 Build `PackageRegistry` with config overrides, manifest grouping, and non-destructive collisions in `IndexCodeGraph`
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: Pass 1 package claim collection, `purgeDisabledAdapterClaims`, `reExportLinking.link` call, `resolveImports` call, and `recordImportDiagnostic`
      Approach: honor `graph.package: false` (skip claims) and `graph.package: { ecosystem, name }` (synthetic claim at `canonical(ws.codeRoot)`); normalize via `facet.normalizeIdentity`; merge shared canonical `manifestPath` across workspaces without collision; report non-fatal `IndexResult.diagnostics` for distinct manifests in the same ecosystem while retaining all records; pass `forReExportLinking(adapter)` and `forAdapter(adapter, wsName)`; count/sample `'ambiguous-package'` in `importDiagnostics`
      (Req: Cross-workspace package resolution, Package identity extraction)

## 4. Language adapters (`TS`, `Python`, `Go`, `PHP`)

- [x] 4.1 Update `TypeScriptLanguageAdapter` for `'npm'` ecosystem, structured claim, multi-workspace `entrySurface`, and `resolvePackageEntries` re-exports
      `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`: `packageResolutionFacet`, `getPackageIdentity`, `entryCandidatePaths`, `linkReExports` — declare `ecosystem: 'npm'`, return `{ name, packageRoot, manifestPath }`, project published paths from `request.packageRoot` onto claiming `request.workspaces` (deepest `codeRoot` first), and replace `packageToWorkspace` in `linkReExports` with `context.resolvePackageEntries(importerWorkspace, specifier)`
      Approach: sort claiming workspaces by canonical `codeRoot` length descending (tie-break by name) and use `node:path` + `toPortableGraphPath` with zero I/O in Pass 2
      (Req: Package and build-context boundary)
- [x] 4.2 Update `PythonLanguageAdapter` for `'pypi'` ecosystem, PEP 503 `normalizeIdentity`, multi-workspace `entrySurface`, and `resolvePackageEntries` re-exports
      `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`: `packageResolutionFacet`, `getPackageIdentity`, `entrySurface`, `linkReExports` — declare `ecosystem: 'pypi'` and `normalizeIdentity` (PEP 503), return `{ name, packageRoot, manifestPath }`, search module/stub candidates across all claiming `request.workspaces`, and migrate `linkReExports` to `context.resolvePackageEntries(importerWorkspace, specifier)`
      Approach: keep `.py` preferred over `.pyi` per module across claiming workspaces
      (Req: Imports and package resolution)
- [x] 4.3 Update `GoLanguageAdapter` for `'go'` ecosystem, structured claim, and multi-workspace `go.mod` `entrySurface`
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`: `packageResolutionFacet`, `getPackageIdentity`, `entrySurface` — declare `ecosystem: 'go'`, return `{ name, packageRoot, manifestPath }`, and map `moduleRelativeDir` under `request.packageRoot` across all claiming `request.workspaces`
      Approach: reuse prepared per-workspace canonical `codeRoot` / module offsets with zero Pass 2 I/O
      (Req: Package identity, exports, and imports)
- [x] 4.4 Update `PhpLanguageAdapter` for `'composer'` ecosystem, structured claim, and multi-workspace PSR-4 `entrySurface`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `packageResolutionFacet`, `getPackageIdentity`, `qualifiedNameEntries` — declare `ecosystem: 'composer'`, return `{ name, packageRoot, manifestPath }`, and project PSR-4 absolute file candidates onto claiming `request.workspaces` (deepest canonical `codeRoot` first)
      Approach: reuse single-parse prepared PSR-4 metadata with zero Pass 2 filesystem I/O
      (Req: Namespaces, use aliases, and Composer resolution)

## 5. Automated tests (`@specd/code-graph`)

- [x] 5.1 Add fingerprint tests for `workspaces.<name>.graph.package`
      `packages/code-graph/test/application/use-cases/_shared/compute-graph-fingerprint.spec.ts`: verify `undefined`, `false`, and `{ ecosystem, name }` produce distinct fingerprints
      Approach: compare fingerprints for identical workspaces differing only in `graph.package`
      (Req: Discovery fingerprint uses effective config, Canonical module and package resolution identity)
- [x] 5.2 Add unit tests for `PackageImportResolver` ecosystem isolation, multi-workspace entries, proximity disambiguation, and `ambiguous-package`
      `packages/code-graph/test/application/services/package-import-resolver.spec.ts`: cover cross-ecosystem isolation, shared manifest multi-workspace requests, own-workspace and ancestor-`codeRoot` disambiguation, unresolvable `'ambiguous-package'`, and `forReExportLinking`
      Approach: mock `IndexSession` and `LanguageAdapter` facets with complete ports (no FS I/O)
      (Req: Package resolution facet, Package import resolution context, Re-export linking facet)
- [x] 5.3 Update and add adapter tests for TS, Python, Go, and PHP
      `packages/code-graph/test/infrastructure/tree-sitter/{typescript,python,go,php}-language-adapter.spec.ts`: verify `ecosystem`, structured `identity()` return, nested multi-workspace `entrySurface` projection, Python PEP 503 `normalizeIdentity`, TS/Python `reExportLinking` via `resolvePackageEntries`, and `ambiguous-package` diagnostics
      Approach: use portable `node:path` fixtures under unique `os.tmpdir()` directories with cleanup
      (Req: Package and build-context boundary, Imports and package resolution, Package identity, exports, and imports, Namespaces, use aliases, and Composer resolution)
- [x] 5.4 Add end-to-end `IndexCodeGraph` integration tests for all collision, manifest, and override scenarios
      `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`: cover cross-ecosystem same name (`npm` + `pypi`), nested workspaces sharing one manifest, real same-ecosystem collision with proximity disambiguation vs `ambiguous-package` in `importDiagnostics`, `graph.package: false`, and `graph.package: { ecosystem, name }`
      Approach: run real adapters + `IndexCodeGraph` over temp directories and assert `diagnostics`, `importDiagnostics.byReason['ambiguous-package']`, `externalPackageImports`, `IMPORTS`, and `CALLS`
      (Req: Cross-workspace package resolution, Cross-workspace import resolution, Package identity extraction)

## 6. Documentation & Verification

- [x] 6.1 Document `workspaces.<name>.graph.package` in configuration guides
      `docs/guide/workspaces.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md` — add `package` to the workspace `graph` table, describe `false` opt-out and `{ ecosystem, name }` override semantics, and add YAML examples
      Approach: keep wording consistent with `core:config` and existing `graph.*` entries
      (Req: Workspace-level graph configuration)
- [x] 6.2 Document ecosystem-isolated, manifest-backed package resolution and `ambiguous-package` in `docs/code-graph/`
      `docs/code-graph/`: update package-resolution/indexer documentation to cover `PackageResolutionFacet.ecosystem`, shared-manifest multi-workspace packages, collision proximity disambiguation, and the `ambiguous-package` diagnostic
      Approach: ensure every new/modified public API also carries complete JSDoc per `default:_global/docs`
      (Req: Package resolution facet, Cross-workspace package resolution)
- [x] 6.3 Run test suites, typecheck, build, and live graph index verification
      Workspace-wide verification — run `pnpm --filter @specd/core test`, `pnpm --filter @specd/code-graph test`, `pnpm build`, and `node packages/cli/dist/index.js graph index --force --format text`
      Approach: confirm all unit/integration tests pass with zero TypeScript errors and zero package collision regressions on the SpecD repository
      (Req: Cross-workspace package resolution)

## 7. Compliance Audit Follow-up

- [x] 7.1 Honor `graph.package` overrides and opt-outs for unselected configured workspaces in partial runs
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: Pass 1 package registry loop — read `options.graphConfig.workspaces?.get(ws.name)?.package` instead of `effectiveGraphConfig.workspaces.get(ws.name)?.package`
      Approach: `effectiveGraphConfig` is built only from `options.workspaces`, whereas the registry iterates `accessible` (`configuredWorkspaces ?? workspaces`); reading from `options.graphConfig.workspaces` ensures unselected workspaces retain their `package: false` / `{ ecosystem, name }` settings in partial runs
      (Req: Cross-workspace package resolution)
- [x] 7.2 Make `workspaces.<name>.graph.package` atomic replacement in `deepMergeRawConfig` and re-export `SpecdWorkspaceGraphPackageConfig` in `@specd/sdk`
      `packages/core/src/application/ports/config-schema.ts` & `packages/sdk/src/core-reexports.ts`: `deepMergeRawConfig`, SDK barrel — replace `workspaces.<name>.graph.package` atomically instead of deep-merging partial overlay objects, and re-export `type SpecdWorkspaceGraphPackageConfig`
      Approach: detect `package` inside workspace `graph` during merge and overwrite directly so partial objects fail validation; add `type SpecdWorkspaceGraphPackageConfig` to `packages/sdk/src/core-reexports.ts`
      (Req: Workspace graph package override field, Workspace-level graph configuration)
- [x] 7.3 Validate `packageResolution.ecosystem` and optional `normalizeIdentity` in `AdapterRegistry`
      `packages/code-graph/src/infrastructure/tree-sitter/adapter-registry.ts`: `validateAdapter` — reject missing/empty/non-string `ecosystem` and non-function `normalizeIdentity` (when defined) with `SpecdError('INVALID_LANGUAGE_ADAPTER')`
      Approach: after checking required function members on `packageResolution`, validate `typeof pr.ecosystem === 'string' && pr.ecosystem.trim().length > 0` and `pr.normalizeIdentity === undefined || typeof pr.normalizeIdentity === 'function'` without mutating registry state on failure
      (Req: Adapter registry, Adapter facet model)
- [x] 7.4 Fix `isAncestorPath` for `..`-prefixed directory names and cross-platform separators
      `packages/code-graph/src/application/services/package-import-resolver.ts`: `isAncestorPath` — normalize `relative(ancestor, target)` backslashes to `/` and check `rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)`
      Approach: align with the containment check used elsewhere in `@specd/code-graph` so directories like `/repo/..work` are not misclassified as outside `/repo`
      (Req: Cross-workspace package resolution)
- [x] 7.5 Canonicalize `codeRoot`/`packageRoot` and use `request.packageRoot` in `TypeScriptLanguageAdapter`
      `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`: `prepare`, `entryCandidatePaths` — store canonical `codeRoot` and canonical `packageRoot` during `prepare`, sort claiming workspaces by canonical `codeRoot.length` descending, and pass `request.packageRoot` into `entryCandidatePaths`
      Approach: preserve zero Pass 2 I/O by canonicalizing paths once in `prepare`
      (Req: Package and build-context boundary)
- [x] 7.6 Store canonical `codeRoot` and use `request.packageRoot` in `GoLanguageAdapter`
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`: `packageResolutionFacet.prepare`, `entrySurface` — store canonical `codeRoot` per workspace in `prepare` and compute each claiming workspace's offset against `request.packageRoot` in `entrySurface`
      Approach: enables `graph.package: { ecosystem: 'go', name }` overrides to resolve even when no `go.mod` exists on disk, with zero Pass 2 I/O
      (Req: Package identity, exports, and imports)
- [x] 7.7 Fix `PhpLanguageAdapter` `graph.package` override handling, `qualifiedNameEntries` fallback, and own-PSR-4 guard
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `preparePackages`, `matchQualifiedNameToPackage`, `qualifiedNameEntries`, `resolveImports` — support workspace `graph.package` overrides/opt-outs without dropping workspaces whose on-disk `composer.json` `name` differs from `request.packageName`; check `request.session.getFileId(filePath) !== undefined` before `break`ing in `qualifiedNameEntries` (or return all containing claiming workspaces in deepest-first order); guard own-PSR-4 fallback in `resolveImports` so it runs only for nameless workspaces when `entries.reason !== 'ambiguous-package'`
      Approach: keep zero Pass 2 I/O and preserve existing Composer autoload precedence
      (Req: Namespaces, use aliases, and Composer resolution)
- [x] 7.8 Update stale documentation in `docs/code-graph/language-adapters.md` and `docs/guide/configuration*.md`
      `docs/code-graph/language-adapters.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md` — remove stale `packageToWorkspace` references, update "No optional members" to reflect `normalizeIdentity?`, add `ambiguous-package` to the unresolved-reason table, update the `zig2` example to conform to `PackageResolutionFacet`, and add `workspaces.<name>.graph.package` to `configuration.md`'s reference table and `configuration-examples.md` Example 6
      Approach: rebuild generated guide bundles if modified docs feed `packages/guide/generated/`
      (Req: Package resolution facet, Workspace-level graph configuration)
- [x] 7.9 Add missing unit and integration tests identified by the compliance audit
      `packages/core/test/infrastructure/fs/config-loader.spec.ts`, `packages/code-graph/test/application/services/package-import-resolver.spec.ts`, `packages/code-graph/test/application/services/build-project-graph-config.spec.ts`, `packages/code-graph/test/application/use-cases/compute-graph-fingerprint.spec.ts`, `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts`, `packages/code-graph/test/infrastructure/tree-sitter/{adapter-registry,package-resolution,typescript-language-adapter,python-language-adapter,go-language-adapter,php-language-adapter}.spec.ts` — cover partial-run `graph.package`, `AdapterRegistry` facet validation, `buildProjectGraphConfig` & `computeWorkspaceFingerprint`/`computeGraphFingerprint` for `graph.package`, proximity ties & `isAncestorPath` (`..work`), core `config-loader` missing-key/blank/atomic-cascade/error-message cases, and all 9 adapter `verify.md` scenarios (TS nested `entrySurface` & re-export npm isolation; Python PEP 503 collision -> `ambiguous-package`, ignoring same-named npm package, intra-package re-export; Go nested `go.mod` `entrySurface`, `ambiguous-package`, & `go` override without `go.mod`; PHP nested `composer.json` `entrySurface`, `ambiguous-package`, & `composer` override)
      Approach: follow `default:_global/testing` (Vitest, Given/When/Then, portable `node:path` + `os.tmpdir()` cleanup)
      (Req: Cross-workspace package resolution, Adapter registry, Workspace graph package override field, Package and build-context boundary, Imports and package resolution, Package identity, exports, and imports, Namespaces, use aliases, and Composer resolution)
- [x] 7.10 Run build, typecheck, affected test suites, and live graph re-index
      Workspace-wide verification — run `pnpm build && pnpm typecheck`, Vitest for `@specd/core`, `@specd/code-graph`, `@specd/sdk`, `@specd/guide`, and `node packages/cli/dist/index.js graph index --format toon`
      Approach: confirm zero errors, zero regressions, and clean graph indexing before re-verifying
      (Req: Cross-workspace package resolution)

## 8. Re-Audit Follow-up

- [x] 8.1 Emit skipped-manifest diagnostic for standalone nameless `composer.json` in `PhpLanguageAdapter.getPackageIdentity`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: `getPackageIdentity` — when `result.match !== undefined && result.match.value.name === undefined`, invoke `report?.(\`Package manifest skipped (no identity): ${result.match.manifestPath}\`)`before returning`undefined`    Approach: preserves`findPackageManifest`'s fallback behavior for `preparePackages`while ensuring`identity(..., report)`reports every nameless`composer.json`within`repoRoot` even when no named ancestor exists
      (Req: Namespaces, use aliases, and Composer resolution, Package resolution facet)
- [x] 8.2 Strengthen PHP nested-workspace `entrySurface`, `graph.package` override, and standalone nameless `composer.json` tests
      `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` & `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts`: add direct 3-workspace (`root`, `app`, `app-web`) unit test for `PhpLanguageAdapter.packageResolution.entrySurface` projecting `App\\Service\\Mailer` onto `app:src/Service/Mailer.php` first; add unit test for `getPackageIdentity(..., report)` on a standalone nameless `composer.json`; tighten the nested PHP integration test to exercise `entrySurface` (verifying `getImportees` resolves `php-app:src/Service/Mailer.php`) and explicitly test a PHP `graph.package: { ecosystem: 'composer', name }` override
      Approach: use portable `node:path` fixtures under unique `os.tmpdir()` directories with cleanup per `default:_global/testing`
      (Req: Namespaces, use aliases, and Composer resolution)
- [x] 8.3 Run build, typecheck, lint, and targeted PHP + package-resolution test suites
      Workspace verification — run `pnpm build && pnpm typecheck && pnpm lint` and Vitest on `php-language-adapter.spec.ts` and `index-code-graph-package-resolution.spec.ts`
      Approach: confirm zero errors and all tests pass before re-verifying
      (Req: Namespaces, use aliases, and Composer resolution)

## 9. Third-Pass Audit Remediation

- [x] 9.1 Sync `docs/code-graph/language-adapters.md` and `language-adapters-docs.spec.ts` with adapter contract
      `docs/code-graph/language-adapters.md` & `packages/code-graph/test/docs/language-adapters-docs.spec.ts`: document `PackageWorkspace.packageOverride?: false | { readonly ecosystem: string; readonly name: string }`, add `packageResolution.ecosystem`, `packageResolution.normalizeIdentity`, and `resolutionManifests()` rules to the `INVALID_LANGUAGE_ADAPTER` table, and assert `'ambiguous-package'` plus those validation rules in `language-adapters-docs.spec.ts`
      Approach: keep docs standalone without referring readers to specs
      (Req: Package resolution facet, Adapter registry, Adding a language adapter)
- [x] 9.2 Move `realpathSync` out of `IndexCodeGraph` onto `WorkspaceAccessibilitySource`
      `packages/code-graph/src/application/ports/workspace-accessibility-source.ts`, `packages/code-graph/src/infrastructure/fs/node-workspace-accessibility-source.ts`, `packages/code-graph/src/application/use-cases/index-code-graph.ts`: add `resolveCanonicalPath(targetPath: string): string` on `WorkspaceAccessibilitySource` (defaulting to `path.resolve(targetPath)`), override with `realpathSync` in `NodeWorkspaceAccessibilitySource`, and replace `realpathSync` in `IndexCodeGraph.canonicalPath()` with `accessibilitySource.resolveCanonicalPath(...)`
      Approach: preserves backward compatibility for existing test doubles while eliminating the newly added direct `node:fs` call from the application use case
      (Req: Cross-workspace package resolution)
- [x] 9.3 Defer collision diagnostic emission until after `prepare()` and `reExportLinking.link()`
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: emit package identity collision diagnostics from the final `registry` after `prepare()` and `reExportLinking.link()` complete so claims purged when an adapter throws during `prepare()`/`link()` do not leave stale collision diagnostics
      Approach: extract a small helper called once after `prepare()`/`link()` isolation completes
      (Req: Cross-workspace package resolution, Adapter facet model)
- [x] 9.4 Close remaining audit test gaps in `@specd/code-graph`
      `packages/code-graph/test/infrastructure/tree-sitter/adapter-registry.spec.ts`, `packages/code-graph/test/application/services/build-project-graph-config.spec.ts`, `packages/code-graph/test/application/use-cases/index-code-graph-package-resolution.spec.ts`: add tests for omitted/non-string `ecosystem` and valid `normalizeIdentity` in `AdapterRegistry`; assert `package` is `undefined` when omitted in `buildProjectGraphConfig`; add integration tests for multi-ecosystem `graph.package` override coexistence, non-fatal `identity(..., report)` callback forwarding to `IndexResult.diagnostics`, end-to-end proximity disambiguation resolving a symbol under collision, and `reExportLinking.link()` throwing purging sole claims without stale collision diagnostics
      Approach: use portable `node:path` fixtures under unique `os.tmpdir()` directories with cleanup per `default:_global/testing`
      (Req: Adapter registry, WorkspaceIndexTarget, Cross-workspace package resolution)
- [x] 9.5 Run build, typecheck, lint, targeted test suites, and graph index
      Workspace verification — run `pnpm build && pnpm typecheck && pnpm lint`, Vitest on the modified test files, and `node packages/cli/dist/index.js graph index --format toon`
      Approach: confirm zero errors, zero regressions, and fresh graph before re-verifying
      (Req: Cross-workspace package resolution)
