# Spec: core:config

Change: `graph-search-file-source-perf`  
Mode: change (merged spec-preview)  
Scope: exhaustive audit of merged `core:config`, with change-delta vs baseline separated.  
Neither spec nor code is treated as automatically correct.

Merged source: `node packages/cli/dist/index.js changes spec-preview graph-search-file-source-perf core:config --format text`  
Archived baseline `specs/core/config/spec.md` still names `{specdPath}/graph` and `{specdPath}/tmp`. The change delta rewrites those derived directories to `{configPath}/graph` and `{configPath}/tmp`. Change locks stay `{configPath}/tmp/change-locks`.

## Requirements Summary

Merged `core:config` has 30 requirements, 3 constraints, examples, and a verify catalogue.

| #   | Requirement                                               | Kind             |
| --- | --------------------------------------------------------- | ---------------- |
| 1   | Config file location and format                           | baseline         |
| 2   | Privacy settings                                          | baseline         |
| 3   | Environment variable overrides                            | baseline         |
| 4   | Forced actor provider                                     | baseline         |
| 5   | Local config override                                     | baseline         |
| 6   | Cascade identity and removal model                        | baseline         |
| 7   | Schema reference                                          | baseline         |
| 8   | Invalidation policy configuration                         | baseline         |
| 9   | Workspaces                                                | baseline         |
| 10  | Workspace names and context patterns use the shared rules | baseline         |
| 11  | Workspace-level graph configuration                       | baseline         |
| 12  | Project-relative graph path semantics                     | baseline         |
| 13  | Storage configuration                                     | baseline         |
| 14  | Named storage adapters                                    | baseline         |
| 15  | Config path and derived directories                       | **CHANGE DELTA** |
| 16  | Template variables                                        | baseline         |
| 17  | Schema plugins                                            | baseline         |
| 18  | Schema overrides                                          | baseline         |
| 19  | Context spec selection                                    | baseline         |
| 20  | Context mode                                              | baseline         |
| 21  | Project context instructions                              | baseline         |
| 22  | Approvals                                                 | baseline         |
| 23  | Logging configuration                                     | baseline         |
| 24  | LLM optimization                                          | baseline         |
| 25  | Plugin declarations                                       | baseline         |
| 26  | Config writer port                                        | baseline         |
| 27  | Startup validation                                        | baseline         |
| 28  | Legacy configuration warnings                             | baseline         |
| 29  | Project-level graph configuration                         | baseline         |
| 30  | Graph file size limit                                     | baseline         |

**Change delta (requirement 15).** `specd.yaml` may declare `specdPath` (default `.specd`). Resolved `SpecdConfig` exposes absolute `specdPath` and `configPath` (`<specdPath>/config` by default). Derived directories:

- `{configPath}/graph` — graph persistence root for code-graph backends
- `{configPath}/tmp` — temporary scratch for graph/indexing artifacts
- `{configPath}/tmp/change-locks` — change lock files

Loader must throw `StorageDirectoryNotFoundError` when resolved `SpecdConfig` directories (including `specdPath`, storage staging paths, and workspace paths) are missing.

Verify scenarios modified by the change:

- `specdPath` omitted → `configPath` is `.specd/config`; derived dirs `{configPath}/graph` and `{configPath}/tmp`
- explicit `specdPath: custom-specd` → `configPath` is `custom-specd/config`; same derived dirs

Unchanged verify scenario: change locks under `{configPath}/tmp/change-locks/`.

Design intent (`design.md`): no runtime move; `createCodeGraphProvider` already uses `config.configPath`; SQLite opens `{configPath}/graph`. Rejected alternative: move the database to `{specdPath}/graph`.

## Implementation Status

### CHANGE DELTA — Config path and derived directories

| Contract                                              | Status                         | Evidence                                                                                                                                                                                                             |
| ----------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `specdPath` default `.specd`                          | Implemented                    | `packages/core/src/infrastructure/fs/config-loader.ts` `_buildConfig`: `path.resolve(configDir, data.specdPath ?? '.specd')`                                                                                         |
| `configPath` default `<specdPath>/config`             | Implemented                    | same function: `data.configPath ?? path.join(specdPath, 'config')`                                                                                                                                                   |
| Loader derives `configPath` from resolved `specdPath` | Implemented                    | loader resolves both absolute paths onto `SpecdConfig`; it does **not** attach `graphDir`/`tmpDir` fields                                                                                                            |
| Graph persistence `{configPath}/graph`                | Implemented                    | `createCodeGraphProvider` sets `storagePath = options.configPath`; `SQLiteGraphDatabase.open` does `join(storagePath, 'graph')`                                                                                      |
| Graph scratch `{configPath}/tmp`                      | Implemented                    | `SQLiteGraphDatabase.open` does `join(storagePath, 'tmp')` and sets `SQLITE_TMPDIR`                                                                                                                                  |
| Change locks `{configPath}/tmp/change-locks`          | Implemented                    | `FsChangeRepository` `path.join(context.configPath, 'tmp', 'change-locks')`                                                                                                                                          |
| Live project layout                                   | Matches delta                  | `.specd/config/graph` and `.specd/config/tmp` exist; `.specd/graph` and `.specd/tmp` do not                                                                                                                          |
| Isolated index storage root                           | Implemented                    | CLI `graph index` passes `storageRoot: context.config.configPath`                                                                                                                                                    |
| Index lock                                            | Implemented                    | `getGraphIndexLockPath(config)` → `{configPath}/graph/index.lock`                                                                                                                                                    |
| Directory existence check                             | Partial                        | loader checks `specdPath`, storage paths, workspace specs/schemas/codeRoot; skips when `skipDirCheck`, `NODE_ENV=test`, or `VITEST` is set; does not check `configPath`, `{configPath}/graph`, or `{configPath}/tmp` |
| Docs `{configPath}/graph` and `{configPath}/tmp`      | Implemented                    | `docs/guide/configuration.md` lines 171–172                                                                                                                                                                          |
| Isolated-index `storageRoot` examples                 | Re-verified, currently aligned | `docs/code-graph/services.md` uses `/absolute/path/to/.specd/config`; `docs/sdk/index.md` uses `.specd/config`                                                                                                       |

**Re-verify: config-loader derives graph dir from configPath.**  
Loader derives `configPath` from `specdPath`. Graph consumers derive `{configPath}/graph` and `{configPath}/tmp`. Tests in `packages/core/test/infrastructure/fs/config-loader.spec.ts` assert `path.join(config.configPath, 'graph'|'tmp')` for default and explicit `specdPath`. The loader itself never concatenates `graph` or `tmp`.

Interpretation A (spec): derived directories are defined from `configPath`; consumers must use that root. Implementation matches.  
Interpretation B (spec): loader should expose or materialize those directories. Implementation leaves derivation to code-graph and change-repository. Spec text says the directories “are defined”, not that `SpecdConfig` must carry extra fields.

### Remaining requirements (baseline of the merged spec)

| Requirement                     | Status                        | Notes                                                                                                                                                                                                                                                   |
| ------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Config location/format        | Mostly implemented            | Discovery via `findCandidateDirectory` + VCS `rootPath` from `createDefaultConfigLoader`. Forced `--config` uses forced cascade. Candidate order implemented in `discoverCandidateFiles`. Tests cover CWD-only and git walk; no hg/svn discovery tests. |
| 2 Privacy settings              | Partial                       | Modes and hash-requires-salt implemented. `excludeActors` default applied in `PrivacyActorResolver`, not written onto loaded config.                                                                                                                    |
| 3 Env overrides                 | Implemented plus extras       | Spec lists three mappings. Code also applies `SPECD_LOG_LEVEL`, `SPECD_CONTEXT_MODE`, `SPECD_LLM_OPTIMIZED`, `SPECD_SCHEMA`. `.env` / `.env.local` loaded.                                                                                              |
| 4 Forced actor provider         | Implemented                   | `actorProvider` copied onto `SpecdConfig`.                                                                                                                                                                                                              |
| 5 Local config override         | Implemented                   | Cascade merge, `extends`, local gitignore on init.                                                                                                                                                                                                      |
| 6 Cascade identity/removal      | Implemented                   | context `id`, plugin `name`, workspace/storage keys.                                                                                                                                                                                                    |
| 7 Schema reference              | Implemented outside loader    | Loader stores `schemaRef`. Resolution is kernel/schema-registry. Spec says `config validate` skips schema resolution; that command is absent.                                                                                                           |
| 8 Invalidation policy           | Implemented                   | Zod enum + loader copy.                                                                                                                                                                                                                                 |
| 9 Workspaces                    | Implemented                   | default required, reserved `root` rejected, non-default `codeRoot` required, `isExternal` inferred.                                                                                                                                                     |
| 10 Shared name/pattern rules    | Implemented                   | `isValidWorkspaceName`, `parseSpecPattern` via `validateContextPattern`.                                                                                                                                                                                |
| 11 Workspace graph config       | Implemented at load           | Patterns stored; indexing semantics live in code-graph.                                                                                                                                                                                                 |
| 12 Project-relative graph paths | Load stores patterns          | Matching/evaluation is code-graph, not the config loader.                                                                                                                                                                                               |
| 13 Storage configuration        | Implemented                   | Omitted storage defaults under `specdPath`. Guide still says missing storage is a startup error.                                                                                                                                                        |
| 14 Named storage adapters       | Implemented at composition    | Unknown adapter fails in `resolveStorageFactory`. Spec wording says “workspace storage”; YAML storage is project-level.                                                                                                                                 |
| 16 Template variables           | Implemented                   | `TemplateExpander` preserves unknown tokens and optional `onUnknown`.                                                                                                                                                                                   |
| 17 Schema plugins               | Implemented at schema resolve | Loader accepts `schemaPlugins`.                                                                                                                                                                                                                         |
| 18 Schema overrides             | Implemented                   | Structural Zod validation at load.                                                                                                                                                                                                                      |
| 19 Context spec selection       | Partial                       | Patterns load and compile. Spec defaults `['default:*']` / workspace `['*']` are not applied.                                                                                                                                                           |
| 20 Context mode                 | Implemented                   | default `summary` at compile; `lazy` rejected; workspace `contextMode` rejected by strict schema.                                                                                                                                                       |
| 21 Project context instructions | Implemented                   | file paths resolved relative to config dir.                                                                                                                                                                                                             |
| 22 Approvals                    | Implemented                   | both default `false`.                                                                                                                                                                                                                                   |
| 23 Logging                      | Implemented                   | default `info`.                                                                                                                                                                                                                                         |
| 24 LLM optimization             | Partial / drifted             | boolean load + non-boolean reject. Runtime uses the flag for context optimization. Spec’s “first use case” is metadata generation via LLM; `GenerateSpecMetadata` is deterministic extraction.                                                          |
| 25 Plugin declarations          | Partial                       | Zod validates entries when present. Spec says `plugins` MUST be included; schema marks `plugins` optional. Init writes no `plugins` section.                                                                                                            |
| 26 Config writer port           | Implemented                   | `initProject`, `addPlugin`, `removePlugin`, `listPlugins`. Port is an interface.                                                                                                                                                                        |
| 27 Startup validation           | Mostly implemented            | cascade/`remove`/`extends`/legacy fields. Duplicate-workspace warning not found.                                                                                                                                                                        |
| 28 Legacy warnings              | Implemented                   | `config.warnings` preserved.                                                                                                                                                                                                                            |
| 29 Project-level graph config   | Implemented                   | defaults for `testPaths`/`ignorePaths`.                                                                                                                                                                                                                 |
| 30 Graph file size limit        | Implemented                   | omitted stays absent; 0 accepted; invalid rejected.                                                                                                                                                                                                     |

**Re-verify: excludeActors defaults.**  
Spec: default `["specd", "system@getspecd.dev"]`. Verify: when privacy is present and `excludeActors` omitted, **config is loaded** and `excludeActors` contains those values.  
Code: loader copies `data.privacy` as parsed; omitted `excludeActors` stays undefined. `PrivacyActorResolver._isExcluded` uses `this._config.excludeActors ?? ['specd', 'system@getspecd.dev']`. Runtime obfuscation can still match the spec; the loaded `SpecdConfig` does not.

**Re-verify: contextIncludeSpecs defaults.**  
Spec: project default `['default:*']`; workspace default `['*']`.  
Code: loader test `'omits contextIncludeSpecs from SpecdConfig when not declared'` expects `undefined`. `SpecdConfig` comment: “When omitted, no project-level include patterns are applied.” `resolveConfiguredContextSpecs` uses `config.contextIncludeSpecs ?? []` and `workspaceConfig.contextIncludeSpecs ?? []`. `buildCompileContextConfig` skips workspaces with both include and exclude undefined. Compile tests that need includes pass explicit patterns.

**Re-verify: config validate command.**  
Spec requires `specd config validate` to error on unknown workspace qualifiers and warn on unmatched patterns. Schema-reference text lists `config validate` as schema-independent. CLI: `specd config` only registers `show`. `docs/cli/config.md` documents only `show`. `docs/guide/configuration.md` still tells users to run `specd config validate`.

**Re-verify: llmOptimizedContext.**  
Loader accepts boolean, rejects non-boolean, leaves omitted field undefined. Consumers use `?? false` or `=== true`. Spec default false is effectively honored. Spec also says true makes the metadata agent invoke an LLM; current metadata generation does not.

**Re-verify: specd init.**  
`specd init` is a top-level alias of `project init`. `FsConfigWriter.initProject` writes `schema` + default workspace, creates `.specd/{changes,drafts,discarded,archive,metadata}`, gitignores `specd.local.yaml` and `specd.local.*.yaml`. Verify scenario expects storage paths `specd/changes` and `specd/archive`; implementation uses `.specd/...`. Init omits an explicit `storage` block and relies on loader defaults. Init calls `ensureTmpGitignore(storageBase)` with `storageBase = <project>/.specd`, which creates `.specd/tmp/.gitignore`, while runtime tmp is `{configPath}/tmp` (`.specd/config/tmp`).

**Re-verify: docs/examples of storageRoot.**  
Current isolated-index examples pass `.specd/config` / `/absolute/path/to/.specd/config`. That matches `storageRoot`/`storagePath` = `configPath`. Persistence files remain under `{storageRoot}/graph`. Earlier audit snapshots that cited `.specd/config/graph` as `storageRoot` do not match the files on disk now.

## Discrepancies (separate CHANGE-DELTA vs BASELINE)

### CHANGE-DELTA

#### CD-1. Derived graph/tmp roots: merged spec matches implementation; archived spec does not

- **Merged spec:** `{configPath}/graph` and `{configPath}/tmp`.
- **Archived spec / archived verify:** `{specdPath}/graph` and `{specdPath}/tmp`.
- **Code:** `createCodeGraphProvider` → `config.configPath`; SQLite joins `graph` and `tmp`; live DB is `.specd/config/graph`.
- **If merged spec is right:** implementation and change tests comply. Archive must land the delta or the published spec stays wrong.
- **If archived spec is right:** implementation has been writing the graph one directory deeper (`config/` under `specdPath`) than the published spec. Design explicitly rejected moving the DB to `{specdPath}/graph`.
- **If both are incomplete:** spec names persistence directories; isolated-index API names the parent `storageRoot`. Docs now show the parent. Spec does not mention `storageRoot`.

No open implementation bug against the **merged** delta for the live graph location.

#### CD-2. Init still seeds tmp gitignore under `specdPath`, not `{configPath}/tmp`

- **Merged spec:** tmp scratch is `{configPath}/tmp`.
- **Code:** `initProject` calls `ensureTmpGitignore(<project>/.specd)`, creating `.specd/tmp/.gitignore`. Runtime change locks and graph scratch use `.specd/config/tmp`.
- **If spec is right:** init prepares the old tmp root and never creates `{configPath}/tmp`.
- **If code is right:** init only needs workflow storage dirs; runtime creates config tmp on first lock/index. Spec does not require init to create graph/tmp.
- Severity: medium for layout consistency; not a search-behavior bug.

#### CD-3. Loader does not existence-check `{configPath}/graph` or `{configPath}/tmp`

- **Spec:** loader MUST verify physical existence of resolved absolute directory paths in `SpecdConfig` (including `specdPath`, storage, workspace paths). Graph/tmp are derived, not `SpecdConfig` fields.
- **Code:** checks `specdPath` and storage/workspace paths; does not check `configPath` or derived graph/tmp. SQLite `mkdirSync`s graph/tmp on open.
- **If spec is right and “all resolved directories” includes derived dirs:** missing graph/tmp should fail load.
- **If spec is right as written:** derived dirs are outside the listed `SpecdConfig` paths; lazy mkdir is allowed.
- Severity: low / ambiguity.

#### CD-4. Config-loader tests assert derived paths by joining `configPath`, not by reading a loader-produced graph dir

- Tests match the merged verify scenarios’ path math.
- They do not open a graph store or assert on-disk `{configPath}/graph`.
- Coverage gap, not a contradiction. See Missing Tests.

### BASELINE

#### B-1. `specd config validate` is specified and documented in the guide, but the CLI has no such command

- **Spec:** unknown workspace qualifiers fail `specd config validate`; unmatched patterns warn; `config validate` skips schema resolution.
- **Code:** `packages/cli/src/program.ts` registers only `registerConfigShow`. `specd config --help` lists `show` only.
- **Docs:** `docs/guide/configuration.md` instructs `specd config validate`. `docs/cli/config.md` documents only `show`. Global docs: guide parameters MUST match implementation.
- **If spec is right:** missing command; validate-only error/warning scenarios cannot run.
- **If code is right:** spec and guide still describe a command that was never shipped or was removed.
- Severity: high (baseline).

#### B-2. Context include defaults are not applied

- **Spec:** omitted project `contextIncludeSpecs` behaves as `['default:*']`; omitted workspace includes behave as `['*']`.
- **Code:** omitted values stay undefined / `[]`. Comment on `SpecdConfig.contextIncludeSpecs` says omitted means no project-level includes. Loader test locks that behavior.
- **If spec is right:** projects that omit the field silently drop the default include set.
- **If code is right:** spec and this repo’s own `specd.yaml` (`contextIncludeSpecs: default:*`) describe an explicit opt-in, not a default.
- Severity: high (baseline). This repo currently sets the pattern explicitly, so local behavior can look correct.

#### B-3. `excludeActors` default is not materialized at load

- **Spec verify:** after load, omitted `excludeActors` contains the two defaults.
- **Code:** default applied later in `PrivacyActorResolver`.
- **If spec/verify is right:** `config show` / loaded config omit the default list.
- **If code is right:** verify over-specifies load-time materialization; runtime still excludes those actors.
- Severity: medium (baseline).

#### B-4. `plugins` MUST vs optional

- **Spec:** “`specd.yaml` MUST include a `plugins` section”.
- **Code:** `plugins: PluginsZodSchema.optional()`. Init writes no plugins. This repo’s config does include plugins.
- **If spec is right:** configs without `plugins` should fail load.
- **If code is right:** spec MUST is stale; plugins are optional until install.
- Severity: medium (baseline). Spec also shows `plugins.agents?`, which already weakens MUST.

#### B-5. Init storage paths: verify says `specd/changes`; implementation uses `.specd/changes`

- **Verify:** init creates storage paths `specd/changes` and `specd/archive`.
- **Code:** creates `.specd/changes` etc. Loader defaults omitted storage to `<specdPath>/changes`.
- **If verify is right:** init writes the wrong directories.
- **If code is right:** verify/examples still use the pre-`.specd` layout (`specd/changes` also appears in spec examples).
- Severity: medium (baseline spec drift).

#### B-6. Undocumented YAML `configPath` override

- **Merged spec requirement 15:** only `specdPath` is declared; `configPath` is derived as `<specdPath>/config`.
- **Code / guide:** Zod accepts optional YAML `configPath`; loader resolves it relative to the config file. Guide documents `configPath: .specd/config`.
- **If spec is right:** extra YAML key should be rejected by the strict schema, or the spec should document the override.
- **If code/guide is right:** spec omitted a real field. Change delta did not add it.
- Severity: medium (baseline). Affects derived graph root when overridden.

#### B-7. Extra environment overrides

- **Spec:** three mappings (`SPECD_ACTOR_PROVIDER`, `SPECD_PRIVACY_SALT`, `SPECD_PRIVACY_MODE`).
- **Code:** also `SPECD_LOG_LEVEL`, `SPECD_CONTEXT_MODE`, `SPECD_LLM_OPTIMIZED`, `SPECD_SCHEMA`. Guide mentions `SPECD_SCHEMA`.
- **If spec is right:** extra overrides are unspecified behavior.
- **If code is right:** spec env list is incomplete.
- Severity: low (baseline).

#### B-8. Directory-existence check disabled under Vitest / `NODE_ENV=test`

- **Spec:** missing directories MUST throw `StorageDirectoryNotFoundError`.
- **Code:** `checkDir` returns immediately when `skipDirCheck`, `NODE_ENV === 'test'`, or `VITEST !== undefined`.
- **If spec is right:** production behavior may still throw; tests never observe the loader throw, and any test process with `VITEST` set skips the check even without `skipDirCheck`.
- **If code is right:** tests need the skip because fixtures often omit directories; spec should document the test escape.
- Severity: medium (baseline). No `config-loader.spec.ts` assertion for this error.

#### B-9. metadataPath auto-derivation walks `.git` only

- **Spec / vcs-adapter-port:** VCS root includes git, hg, svn.
- **Code:** `resolveMetadataPathForWorkspace` walks parents looking only for `.git`.
- **If spec is right:** hg/svn projects get fallback metadata paths.
- **If code is right:** metadata layout is git-specific despite VCS-neutral discovery.
- Severity: medium (baseline). Discovery itself uses `createVcsAdapter`.

#### B-10. Duplicate workspace names: verify requires `specd config validate` warning

- YAML last-wins is inherent. No warning implementation found. Command in B-1 is missing, so the scenario cannot pass as written.
- Severity: low/medium (baseline).

#### B-11. LLM optimization “first use case” vs current metadata pipeline

- **Spec:** `llmOptimizedContext: true` makes the metadata agent invoke an LLM for richer descriptions/scenarios/`dependsOn`.
- **Code:** flag gates optimized context rendering and persisted spec optimizations. `GenerateSpecMetadata` extracts structurally.
- **If spec is right:** metadata generation ignores the flag.
- **If code is right:** spec describes an older or planned metadata-agent behavior.
- Severity: medium (baseline).

#### B-12. Guide says omitted `storage` is a startup error; spec and loader default it

- **Spec:** storage section completely optional; loader fills fs defaults under `specdPath`.
- **Guide:** “`storage` section is missing, or `changes` or `archive` sub-key is absent” is a startup error.
- **Code:** omitted storage succeeds (see omitted-storage tests / init without storage block).
- Global docs: guide parameters MUST match implementation.
- Severity: medium (baseline docs).

#### B-13. Named storage adapters wording vs project-level `storage`

- Spec requirement title/body: “Workspace storage configuration SHALL support named storage adapter selection”.
- Implementation: named adapters apply to workspace specs/schemas bindings and project storage bindings; unknown names fail at composition.
- Ambiguity, not a proven runtime bug.

#### B-14. Loader does not check `configPath` directory existence

- Spec lists `specdPath`, storage, workspace paths. `configPath` is a resolved `SpecdConfig` path. Init does not mkdir `.specd/config`. Graph open creates `graph`/`tmp` later.
- If spec’s “all resolved absolute directory paths” includes `configPath`, load should fail when `.specd/config` is absent. Live projects usually already have it.

## Test Coverage

Primary suites: `packages/core/test/infrastructure/fs/config-loader.spec.ts`, `config-writer.spec.ts`, `change-repository.spec.ts`, `compile-context.spec.ts`, `privacy-actor-resolver.spec.ts`, `template-expander.spec.ts`, `packages/cli/test/commands/project-init.spec.ts`, `config-show.spec.ts`.

| Area                                                           | Coverage                | Notes                                                              |
| -------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| CHANGE: default specdPath/configPath + derived graph/tmp joins | Covered                 | `Requirement: configPath` tests assert `.specd/config/{graph,tmp}` |
| CHANGE: explicit specdPath derived dirs                        | Covered                 | `custom-specd/config/{graph,tmp}`                                  |
| CHANGE: explicit YAML `configPath`                             | Covered                 | resolves relative to specd.yaml                                    |
| Change locks path                                              | Covered                 | `change-repository.spec.ts`                                        |
| Graph store `{storagePath}/graph`                              | Indirect                | code-graph tests; not a core:config loader test                    |
| Discovery / CWD-only                                           | Partial                 | git-oriented; no hg/svn                                            |
| Privacy hash salt                                              | Covered                 |                                                                    |
| excludeActors defaults at load                                 | Missing                 | resolver tests only custom exclude lists                           |
| Env privacy override                                           | Covered                 |                                                                    |
| Cascade / local / removal                                      | Covered                 | large loader suite                                                 |
| Workspaces / reserved root / graph package                     | Covered                 |                                                                    |
| Graph path semantics                                           | Mostly code-graph       | loader stores patterns                                             |
| Storage defaults / named adapters                              | Partial                 | named adapter load tests exist                                     |
| Context include **defaults when omitted**                      | Contradicted by tests   | loader asserts omitted → `undefined`                               |
| Context pattern compile behavior                               | Partial                 | tests pass explicit patterns                                       |
| `config validate` command                                      | Missing                 | command absent                                                     |
| llmOptimizedContext true / non-boolean                         | Covered                 | omitted default-false not asserted on load                         |
| plugins parse/reject                                           | Covered                 | optional absence allowed                                           |
| init gitignore + `.specd` dirs                                 | Covered                 | does not assert `{configPath}/tmp`                                 |
| Missing-dir `StorageDirectoryNotFoundError`                    | Missing in loader tests | check skipped under Vitest                                         |
| Template unknown tokens                                        | Covered                 |                                                                    |
| maxFileBytes                                                   | Covered                 |                                                                    |
| Logging / approvals / invalidationPolicy                       | Covered                 |                                                                    |

Testing global: loader tests use `path.join` for derived dirs (good). Config-loader tests run under Vitest, which disables the existence check (gap vs spec MUST).

## Missing Tests

### CHANGE-DELTA

1. No test that `createCodeGraphProvider(specdConfig)` opens `{config.configPath}/graph` (composition is asserted in code-graph/docs, not in core:config tests).
2. No test that init creates or gitignores `{configPath}/tmp` rather than `{specdPath}/tmp`.
3. No loader test that missing `{configPath}/graph` is accepted or rejected (spec ambiguity CD-3).
4. Verify scenarios for derived dirs are covered by path-join assertions only.

### BASELINE

1. `excludeActors` defaults `["specd", "system@getspecd.dev"]` after load, and runtime exclusion of those actors when the field is omitted.
2. Omitted project `contextIncludeSpecs` behaves as `['default:*']` (current tests assert the opposite).
3. Omitted workspace `contextIncludeSpecs` behaves as `['*']` when that workspace is active.
4. `specd config validate` unknown-qualifier error and unmatched-pattern warning.
5. Loader throws `StorageDirectoryNotFoundError` for missing specd/storage/workspace dirs outside the Vitest skip.
6. `llmOptimizedContext` omitted → effective false at metadata/context entry points.
7. Duplicate workspace name warning.
8. Discovery bounded by hg/svn roots.
9. `plugins` section required vs optional.
10. Init storage paths vs verify `specd/changes`.
11. `llmOptimizedContext: true` causes metadata-agent LLM use (if spec remains as written).

## Spec Dependency Chain / global consistency

Depth-1 dependencies of `core:config`:

- `core:vcs-adapter-port` — discovery uses `createVcsAdapter` / `rootDir()`. Compatible with the change delta. Baseline gap: metadataPath walk is git-only (B-9). No contradiction with `{configPath}/graph`.
- `core:spec-id-format` — workspace names and `parseSpecPattern` used at load. Compatible. Change delta does not alter ID rules.
- `default:_global/architecture` — YAML validated at infrastructure boundary; `ConfigLoader` is an abstract class; `ConfigWriter` is an interface (allowed: no shared constructor invariants). Graph store lives in `@specd/code-graph`; hosts derive storage from `SpecdConfig.configPath`. Compatible with the delta.

Globals:

- **conventions:** kebab-case modules, named exports, `SpecdError` subclasses (`ConfigValidationError`, `StorageDirectoryNotFoundError`). No change-delta conflict.
- **cross-platform:** derived paths use `path.resolve` / `path.join`. Spec ID / workspace rules reject Windows device names. Change delta paths are host-joined. No contradiction.
- **testing:** Vitest, `test/` layout. Loader tests skip directory checks under Vitest, which weakens the spec MUST. Path assertions use `path.join`.
- **docs:** guide correctly documents `{configPath}/graph` and `{configPath}/tmp`. Isolated-index `storageRoot` examples currently show `configPath`. Guide still documents missing `specd config validate` and treats omitted `storage` as fatal, which disagrees with spec+loader. `docs/cli/config.md` does not mention `validate`. Global docs rule: guide parameters MUST match implementation.

Change-delta vs dependencies: no depth-1 spec requires `{specdPath}/graph`. Aligning persistence to `configPath` matches code-graph composition and does not break VCS, spec-id, or architecture contracts.

## Summary counts

| Metric                                                                    |                                                                        Count |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------: |
| Requirements audited                                                      |                                                                           30 |
| Constraints audited                                                       |                                                                            3 |
| Change-delta requirements                                                 |                                                                            1 |
| Change-delta verify scenarios modified                                    |                                                                            2 |
| CHANGE-DELTA open implementation bugs vs **merged** spec (graph location) |                                                                            0 |
| CHANGE-DELTA discrepancies / ambiguities                                  | 4 (CD-1 archive drift; CD-2 init tmp; CD-3 existence check; CD-4 test depth) |
| BASELINE discrepancies                                                    |                                                              14 (B-1 … B-14) |
| Requirements fully implemented                                            |                                                                           18 |
| Requirements partial / drifted                                            |                                                                           12 |
| Requirements missing                                                      |   0 entire requirements; 1 specified CLI command missing (`config validate`) |
| Test areas covered (approx.)                                              |                                                                           22 |
| Test areas partial                                                        |                                                                            8 |
| Test areas missing                                                        |                                                                    11 listed |
| Depth-1 contradictions with the change                                    |                                                                            0 |

**CHANGE-DELTA verdict:** merged `core:config` `{configPath}/graph` and `{configPath}/tmp` match loader-derived `configPath`, code-graph storage, live `.specd/config/{graph,tmp}`, change-lock layout, and current isolated-index `storageRoot` docs. Remaining delta issues are init tmp gitignore location, existence-check scope, and archive-vs-merged spec until the change is archived.

**BASELINE verdict:** several long-standing `core:config` gaps remain, especially missing `specd config validate`, unapplied context-include defaults, and `excludeActors` defaults not materialized at load.

## Depth-1 dependency notes

No depth-1 dependency contradicts the change. `core:vcs-adapter-port` still bounds discovery; the graph root move from `{specdPath}` to `{configPath}` does not change VCS APIs. `core:spec-id-format` is unused by the path delta. Architecture still wants hosts to consume resolved config rather than hardcoding `.specd/graph`.
