# Spec Compliance Re-Audit — Batch `core` (`graph-package-identity-ecosystem`)

**Audited Specs:**

1. `core:config` (delta: `Requirement: Workspace-level graph configuration` — `workspaces.<name>.graph.package`)
2. `core:config-loader` (delta: `Requirement: Workspace graph package override field`)

**Global Contracts, Code, Tests & Docs Checked:**

- Global contracts: `default:_global/architecture`, `default:_global/conventions`, `default:_global/cross-platform`, `default:_global/testing`, `default:_global/docs`, `default:_global/error-handling-conventions`, `default:_global/eslint`
- Source files: `packages/core/src/application/specd-config.ts`, `packages/core/src/application/ports/config-schema.ts`, `packages/core/src/infrastructure/fs/config-loader.ts`, `packages/core/src/application/index.ts`, `packages/core/src/public.ts`, `packages/core/src/index.ts`, `packages/core/src/ports.ts`, `packages/sdk/src/core-reexports.ts`, `packages/sdk/src/index.ts`
- Tests: `packages/core/test/infrastructure/fs/config-loader.spec.ts`, `packages/core/test/application/ports/config-schema.spec.ts` (all 161 tests pass via Vitest)
- Docs: `docs/guide/workspaces.md`, `docs/guide/configuration.md`, `docs/guide/configuration-examples.md`

---

## 1. Requirements Summary

| Spec                 | Requirement                                             | Key Obligations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------- | :------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core:config`        | `Workspace-level graph configuration` (`graph.package`) | Optional per-workspace `graph.package` accepting `false` (opts out of manifest claims without preventing imports) or `{ ecosystem: string, name: string }` (non-empty strings, preserved verbatim without project-relative path normalization, overriding manifest discovery for that ecosystem). In layered config resolution (`specd.yaml` + `specd.local.yaml`), a later layer's `graph.package` value replaces an earlier layer's value for that workspace.                                                                                                                                                          |
| `core:config-loader` | `Workspace graph package override field`                | Accept optional `workspaces.<name>.graph.package` in `specd.yaml` and local config layers; expose on `SpecdWorkspaceGraphConfig.package` verbatim without applying a default when omitted (`'package' in ws.graph === false`). Valid forms: literal `false` or strict `{ ecosystem, name }` where both are non-empty, trimmed-non-blank strings and no extra keys exist. Reject `true`, empty/whitespace-only strings, missing required keys, extra keys, other types, and project-level `graph.package` with `ConfigValidationError` naming the offending key and location. Later cascade layer replaces earlier value. |

---

## 2. Implementation Status

| File                                                               | Status             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :----------------------------------------------------------------- | :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/application/specd-config.ts`                    | Compliant          | Defines `SpecdWorkspaceGraphPackageConfig = false \| { readonly ecosystem: string; readonly name: string }` (lines 64–71) and `SpecdWorkspaceGraphConfig.package?: SpecdWorkspaceGraphPackageConfig` (line 122) with full JSDoc and `readonly` modifiers.                                                                                                                                                                                                                                                                                                                                                       |
| `packages/core/src/application/ports/config-schema.ts`             | Compliant (1 Info) | Defines `WorkspaceGraphPackageZodSchema` (lines 115–127) with `z.literal(false)` unioned with strict `{ ecosystem, name }` trimmed-non-blank validation; wired into `WorkspaceGraphZodSchema` (line 138, `.strict()`) and excluded from `ProjectGraphZodSchema` (lines 142–151, `.strict()`). `deepMergeRawConfig` (lines 296–317) tracks `path` and treats `workspaces.<name>.graph.package` (`key === 'package' && path.length === 3 && path[0] === 'workspaces' && path[2] === 'graph'`) as an atomic replacement leaf rather than recursively merging objects. See I-1 for generic `z.union` error wording. |
| `packages/core/src/infrastructure/fs/config-loader.ts`             | Compliant          | Conditionally spreads `...(ws.graph.package !== undefined ? { package: ws.graph.package } : {})` (line 479), preserving `false` and `{ ecosystem, name }` verbatim without path normalization and omitting the key when absent. Rejects invalid inputs with `ConfigValidationError` formatted with `formatZodPath`.                                                                                                                                                                                                                                                                                             |
| `packages/core/src/application/index.ts`                           | Compliant          | Exports `type SpecdWorkspaceGraphPackageConfig` (line 11).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `packages/core/src/public.ts`                                      | Compliant          | Exports `type SpecdWorkspaceGraphPackageConfig` (line 46).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `packages/core/src/index.ts`                                       | Compliant          | Re-exports `./application/index.js` (includes `SpecdWorkspaceGraphPackageConfig`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `packages/core/src/ports.ts`                                       | Compliant          | Re-exports `./application/ports/config-schema.js` (includes `WorkspaceGraphPackageZodSchema` and `deepMergeRawConfig`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `packages/sdk/src/core-reexports.ts` & `packages/sdk/src/index.ts` | Compliant          | Re-exports `type SpecdWorkspaceGraphPackageConfig` from `@specd/core` (`core-reexports.ts:33`), surfaced at `@specd/sdk` root via `export * from './core-reexports.js'`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `docs/guide/workspaces.md`                                         | Compliant          | Documents `graph.package` in the workspace fields table (line 143), prose (lines 302–304), and YAML example (lines 314–320). Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `docs/guide/configuration.md`                                      | Compliant          | Documents `graph.package` in workspace graph prose (lines 585–588) and in the complete configuration reference table (line 1176) with type, default, cascade rule (`Replaces`), and effect. Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                    |
| `docs/guide/configuration-examples.md`                             | Compliant          | Includes `graph.package` in Example 3 (lines 185–187) and Example 6: Exhaustive Reference Configuration (lines 557–560). Complete Docusaurus frontmatter.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

---

## 3. Discrepancies

### Critical

_None._

### Warning

_None._ (All 3 warnings from the prior audit — atomic replacement in `deepMergeRawConfig`, missing `graph.package` entries in `docs/guide/configuration.md` reference table and `docs/guide/configuration-examples.md` Example 6, and missing `SpecdWorkspaceGraphPackageConfig` re-export in `@specd/sdk` — have been verified as resolved.)

### Info

#### I-1 — Info: Zod `z.union` error message emits generic `"Invalid input"` for `package: true`, missing required keys, and wrong types

- **Specs:**
  - `core:config-loader` (`Requirement: Workspace graph package override field`): _"The loader MUST reject `package: true`, empty or whitespace-only `ecosystem` or `name`, missing required keys, extra keys, or any other type with a `ConfigValidationError` naming the offending key and location."_
  - `default:_global/error-handling-conventions` (`Requirement: Actionable Messaging`): _"Error messages MUST be descriptive and, whenever possible, tell the user how to fix the problem."_
- **Code:** `packages/core/src/application/ports/config-schema.ts:115-127` (`WorkspaceGraphPackageZodSchema`) + `packages/core/src/infrastructure/fs/config-loader.ts:276-286`.
  - For empty/blank strings (`ecosystem: ""`, `name: "   "`), Zod surfaces `workspaces.<name>.graph.package.ecosystem: ecosystem must be a non-empty string` / `...name: name must be a non-empty string`.
  - For extra keys, Zod surfaces `workspaces.<name>.graph.package: Unrecognized key(s) in object: 'extra'`.
  - For `package: true`, `package: "pkg"`, `package: 42`, `package: null`, and missing required keys (`{ ecosystem: 'npm' }` or `{ name: 'pkg' }`), Zod's `z.union` collapses the issue to `workspaces.<name>.graph.package: Invalid input`. It names `workspaces.<name>.graph.package` (key and location), but does not name the missing `ecosystem`/`name` key or explain that valid forms are `false` or `{ ecosystem, name }`.
- **Both Possibilities:**
  - _Code improvement opportunity:_ Replacing `z.union` with a `z.custom` / `superRefine` validator or custom `errorMap` would produce actionable diagnostics naming the missing required key (`ecosystem` or `name`) and the accepted shapes.
  - _Spec interpretation:_ Reporting `workspaces.<name>.graph.package: Invalid input` satisfies naming the offending key (`package`) and its location (`workspaces.<name>.graph.package`) and is consistent with other `z.union` fields in `config-schema.ts`.

---

## 4. Test Coverage & Missing Tests

Executed `pnpm --filter @specd/core exec vitest run test/infrastructure/fs/config-loader.spec.ts test/application/ports/config-schema.spec.ts`: **2 test files passed, 161/161 tests passed** (including all 6 tests under `Requirement: Workspace graph package override field` in `packages/core/test/infrastructure/fs/config-loader.spec.ts:3466-3649`).

### Covered Scenarios

- Valid `false` (`workspaces.static.graph.package`) and `{ ecosystem: 'npm', name: '@acme/app' }` (`workspaces.app.graph.package`) forms preserved verbatim; omitted workspace (`default`) is `undefined`.
- Workspace declaring `graph` without `package` (`respectGitignore: false`) omits the `package` key (`'package' in wsGraph === false`).
- Layered cascade (`specd.local.yaml` extending `./specd.yaml`):
  - Object `{ ecosystem: 'npm', name: 'pkg-a' }` replaced by `false`.
  - Atomic replacement of object-over-object: partial object `{ ecosystem: 'pypi' }` in `specd.local.yaml` does not inherit `name` from base and throws `ConfigValidationError`; full object `{ ecosystem: 'pypi', name: 'pkg-b' }` replaces base completely.
- Rejection of 11 invalid forms (`true`, `"pkg"`, `42`, `null`, empty/blank `ecosystem`, empty/blank `name`, missing `name`, missing `ecosystem`, extra key `extra: 1`) with error matching `/workspaces\.default\.graph\.package/`.
- Rejection of project-level `graph.package: false` with `ConfigValidationError`.

### Minor Optional Test Additions (Non-Blocking)

1. **Reverse cascade direction (`false` → `{ ecosystem, name }`):** Base `package: false` replaced by local `package: { ecosystem: 'npm', name: 'pkg-a' }` (already covered structurally by `deepMergeRawConfig`, not explicitly asserted in `config-loader.spec.ts`).
2. **Direct unit test for `deepMergeRawConfig` atomic replacement** in `packages/core/test/application/ports/config-schema.spec.ts` (currently covered via filesystem integration tests in `config-loader.spec.ts`).

---

## 5. Global & Dependency Spec Consistency

| Global Contract                              | Status    | Notes                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture`               | Compliant | Hexagonal layer boundaries respected (`application` → `domain` only; `infrastructure` → `application`/`domain`). YAML validated with Zod at the infrastructure boundary. `SpecdWorkspaceGraphPackageConfig` is exported from `@specd/core` (`public.ts`) and re-exported from `@specd/sdk` (`core-reexports.ts` → `index.ts`). |
| `default:_global/conventions`                | Compliant | Strict TS, ESM `.js` imports, named exports only, no `any`, `readonly` properties, `kebab-case` filenames, `ConfigValidationError extends SpecdError`, explicit return types on exported functions (`deepMergeRawConfig`).                                                                                                     |
| `default:_global/cross-platform`             | Compliant | `graph.package.name` is preserved verbatim without filesystem path normalization or separator assumptions; tests use `path.join` and `os.tmpdir()`.                                                                                                                                                                            |
| `default:_global/testing`                    | Compliant | Vitest integration tests in `packages/core/test/infrastructure/fs/config-loader.spec.ts` using `os.tmpdir()` with cleanup, no snapshots, all 161 tests passing.                                                                                                                                                                |
| `default:_global/docs`                       | Compliant | `docs/guide/workspaces.md`, `docs/guide/configuration.md` (prose + reference table), and `docs/guide/configuration-examples.md` (Example 3 + Example 6) are aligned with core config semantics and carry complete frontmatter. JSDoc is present on all new/updated types, properties, and functions.                           |
| `default:_global/error-handling-conventions` | Info      | `ConfigValidationError` conforms to the Specd Error Contract (`specd = true`, `code = 'CONFIG_VALIDATION_ERROR'`). Generic `"Invalid input"` message from `z.union` noted in I-1.                                                                                                                                              |
| `default:_global/eslint`                     | Compliant | No `any`, named exports only, JSDoc present on all new/modified symbols, clean layer imports.                                                                                                                                                                                                                                  |

---

## 6. Summary Counts

- **Requirements checked:** 2 (`core:config` `Workspace-level graph configuration` delta, `core:config-loader` `Workspace graph package override field`) + 7 global contracts + 3 guide docs
- **Compliant:** 2 / 2 core requirements, 7 / 7 global contracts, 3 / 3 guide docs
- **Discrepancies by severity:**
  - **Critical:** 0
  - **Warning:** 0
  - **Info:** 1 (I-1: Zod `z.union` emits generic `"Invalid input"` at `workspaces.<name>.graph.package` for `package: true`, wrong types, and missing required keys instead of naming the missing `ecosystem`/`name` key)
- **Prior audit warnings remediated:** 3 / 3 (`deepMergeRawConfig` atomic replacement, guide reference table & exhaustive example, `@specd/sdk` re-export)
- **Tests:** 161 / 161 passing (`config-loader.spec.ts` + `config-schema.spec.ts`); 0 blocking test gaps (2 minor optional additions noted)
