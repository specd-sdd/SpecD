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
