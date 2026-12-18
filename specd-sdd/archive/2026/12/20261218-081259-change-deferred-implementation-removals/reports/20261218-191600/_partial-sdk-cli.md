# Spec Compliance Audit Report — Batch: `sdk-cli`

- **Change:** `change-deferred-implementation-removals`
- **Batch:** `sdk-cli`
- **Specs Audited:**
  1. `sdk:build-implementation-review`
  2. `cli:change-implementation`
- **Global Specs Checked:** `default:_global/architecture`, `default:_global/conventions`, `default:_global/docs`, `default:_global/testing`
- **Overall Verdict:** **COMPLIANT** (0 code bugs, 0 spec-drift defects, 3 minor non-blocking observations)

---

## Summary Counts

| Category                                                        | Audited | Passed | Failed (Code Bug) | Failed (Spec Drift) | Minor Observations |
| --------------------------------------------------------------- | :-----: | :----: | :---------------: | :-----------------: | :----------------: |
| `sdk:build-implementation-review` requirements                  |    6    |   6    |         0         |          0          |         1          |
| `cli:change-implementation` requirements                        |   10    |   10   |         0         |          0          |         1          |
| Global specs (`architecture`, `conventions`, `docs`, `testing`) |    4    |   4    |         0         |          0          |         1          |
| **Total**                                                       | **20**  | **20** |       **0**       |        **0**        |       **3**        |

### Fresh Test Execution Results

| Test Suite                                                            | Result             |
| --------------------------------------------------------------------- | ------------------ |
| `packages/sdk/test/orchestration/build-implementation-review.spec.ts` | 8 / 8 passed       |
| `packages/cli/test/commands/change-implementation-tracking.spec.ts`   | 3 / 3 passed       |
| `packages/cli/test/commands/change-implementation.spec.ts`            | 23 / 23 passed     |
| **Total**                                                             | **34 / 34 passed** |

---

## 1. Spec Audit: `sdk:build-implementation-review`

**Files Inspected:**

- `packages/sdk/src/core-reexports.ts` (L110: re-exports `type RemovedImplementationLink` from `@specd/core`; exposed at root via `packages/sdk/src/index.ts` L74)
- `packages/sdk/src/orchestration/build-implementation-review.ts` (L1–L138)
- `packages/sdk/test/orchestration/build-implementation-review.spec.ts` (L1–L331)

| Requirement                              | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | :----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Delivery-neutral orchestration           |  PASS  | `buildImplementationReview` reads raw tracking from `ctx.kernel.changes.getImplementationReview.execute` (L68–L70), opens graph via `withOpenGraphProvider` (L73), fetches `provider.getGraphHealth()` (L74), and calls `provider.resolveSymbolReferences` (L78–L81). No syntax parsing, symbol matching, or presenter formatting.                                                                                                                     |
| Stable review projection                 |  PASS  | Retains `specId`, `file`, `fileLinkExplicit`, and `symbols` unchanged (L100–L106). File-level links produce `symbolResolutions: []` and bypass resolution (L75–L77, L127–L137). Exposes `removedLinks: review.implementationTracking.removedLinks` (`readonly RemovedImplementationLink[]`, L51, L113) unchanged and never passes `removedLinks` to `buildResolutionRequests` (L127 iterates only `tracking.links`). Read-only; performs no mutations. |
| One health snapshot and batch resolution |  PASS  | Evaluates `provider.getGraphHealth()` once (L74) and executes one `provider.resolveSymbolReferences` batch call (L78–L81) under one `withOpenGraphProvider` lifecycle.                                                                                                                                                                                                                                                                                 |
| Unparsed stored symbol text              |  PASS  | `buildResolutionRequests` forwards `requested: symbol` and `filePath: link.file` verbatim (L130–L136) without splitting owner-qualified names or selecting a language adapter; provider outcomes (`resolved`, `ambiguous`, `unresolved`, `missing`) are preserved unchanged.                                                                                                                                                                           |
| Graph availability behavior              |  PASS  | Non-current/partial graph state flows through per-link `unresolved` outcomes; provider open, health, and resolution errors propagate directly while `withOpenGraphProvider` handles cleanup (verified by `build-implementation-review.spec.ts` L189–L215, L295–L309).                                                                                                                                                                                  |
| Shared host behavior                     |  PASS  | `packages/cli/src/commands/change/_implementation-tracking.ts` (`enrichImplementationTracking`) is the single CLI adapter over `buildImplementationReview` and is shared by `implementation.ts` (`list`, `review`) and `status.ts`.                                                                                                                                                                                                                    |

### Minor Observation (`sdk:build-implementation-review`)

- **Test coverage nuance (non-blocking):** In `packages/sdk/test/orchestration/build-implementation-review.spec.ts` (L311–L330), `exposes deferred removedLinks unchanged without passing them to symbol resolution` sets `links: []`, so `resolveSymbolReferences` is not called at all. While `buildResolutionRequests` (L127) manifestly iterates only `tracking.links`, adding a case where both `links` (with symbols) and `removedLinks` (with symbols) are simultaneously present would explicitly assert that `resolveSymbolReferences` is called with only the confirmed link symbols and omits all `removedLinks` symbols.

---

## 2. Spec Audit: `cli:change-implementation`

**Files Inspected:**

- `packages/cli/src/commands/change/_implementation-tracking.ts` (L1–L78)
- `packages/cli/src/commands/change/implementation.ts` (L1–L408)
- `packages/cli/src/helpers/collect.ts` (L1–L10)
- `packages/cli/test/commands/change-implementation-tracking.spec.ts` (L1–L157)
- `packages/cli/test/commands/change-implementation.spec.ts` (L1–L692)
- `docs/cli/changes.md` (L271–L284)
- `docs/cli/cli-reference.md` (L357–L417)

| Requirement                                                 | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | :----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command signature                                           |  PASS  | Exposes all 8 subcommands (`list`, `review`, `start`, `add`, `remove`, `ignore`, `resolve`, `unresolve`) in `implementation.ts` (L37–L193). Uses shared `collect` helper for repeatable `--symbol` (L6, L84, L111) and variadic `<paths...>` for `--file` on `ignore`/`resolve`/`unresolve` without comma-splitting or trimming.                                                                                                                                                                                                                                                                                                          |
| List subcommand                                             |  PASS  | Calls `enrichImplementationTracking(host, name)` -> `buildImplementationReview` (L210–L211). Renders `trackedFiles` grouped by `open`/`resolved`/`ignored`/`removed` (L228–L238), `outOfScopeSpecIds` combining both `enriched.links` and `removedLinks` against `enriched.specIds` (L213–L218), `links` with SDK `symbolResolutions` (L249–L284), and `removedLinks` (L286–L301). Structured output (`json`/`toon`) emits `{ name, trackedFiles, links, removedLinks, graphHealth, graphHint, outOfScopeSpecIds }` (L306–L317). `reviewOutputSchema` help text updated (L10–L19). No fallback matching or direct `spec-lock.json` reads. |
| Add subcommand                                              |  PASS  | Forwards raw `specId`, `[opts.file]`, and `symbols` to `kernel.changes.updateImplementationTracking.execute` with `action: 'add'` (L93–L100, L363–L372). File existence validation delegated to Core.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Resolve subcommand                                          |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'resolve'` (L152–L171, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unresolve subcommand                                        |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'unresolve'` (L173–L192, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Ignore subcommand                                           |  PASS  | Accepts variadic/repeated `--file <paths...>`, forwards `files` raw to `updateImplementationTracking` with `action: 'ignore'` (L131–L150, L363–L372).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Remove subcommand                                           |  PASS  | Command description documents deferred removal scheduling (L106–L108). Forwards `action: 'remove'`, raw `specId`, `[opts.file]`, and optional `symbols` directly to `kernel.changes.updateImplementationTracking.execute` (L120–L127, L363–L372) without requiring file existence on disk or reading `spec-lock.json`. Returns `implementationTracking` (including `removedLinks`) in JSON/TOON output (L390–L404).                                                                                                                                                                                                                       |
| Review subcommand                                           |  PASS  | Shares `renderImplementationState` with `list` (L62), consuming the single SDK projection, rendering `removedLinks` and `outOfScopeSpecIds` across `text`, `json`, and `toon`, and performing no mutations.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Start subcommand                                            |  PASS  | Delegates exclusively to `UpdateImplementationTracking` with `action: 'start'` (L72–L76, L354–L358), supports `--format` and `--config`, and outputs `trackingActive: true` + `startedAt`.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Shared path semantics & Raw values and unambiguous listings |  PASS  | Raw project-relative paths throughout; no trimming, splitting, or spec-ID normalization in CLI; text output prints one file/symbol name per line (L234–L236, L257–L259, L294–L296); JSON/TOON preserves arrays.                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Minor Observation (`cli:change-implementation`)

- **Test coverage nuance (non-blocking):** `packages/cli/test/commands/change-implementation.spec.ts` (L589–L644) verifies `removedLinks` and `outOfScopeSpecIds` on `list` in `text` format and `review` in `json` format. Although `list` and `review` share `renderImplementationState` and the shared `output(..., fmt)` formatter, there is no explicit test asserting `--format toon` output for `removedLinks` as mentioned in `verify.md` (`text, json, or toon format` / `text, json, and toon output`).

---

## 3. Global Specs Compliance

| Global Spec                    | Status | Findings                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------ | :----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default:_global/architecture` |  PASS  | SDK composes Core and Code Graph via public APIs only, re-exports `RemovedImplementationLink` at `@specd/sdk` root, and never sends deferred removals to Code Graph symbol resolution. CLI imports exclusively from `@specd/sdk`, performs no direct `spec-lock.json` reads, and implements no symbol-resolution fallbacks.                                                                                                  |
| `default:_global/conventions`  |  PASS  | ESM-only with `.js` extensions, named exports only, no `any`, explicit return types on all exported functions, `readonly` arrays/fields on interfaces.                                                                                                                                                                                                                                                                       |
| `default:_global/docs`         |  PASS  | JSDoc present on all exported and internal symbols in the audited files. Both `docs/cli/changes.md` (L283) and `docs/cli/cli-reference.md` (L368–L371, L405) accurately document `remove` deferred-removal scheduling (no on-disk file requirement), `list`/`review` rendering of `removedLinks`, and `outOfScopeSpecIds` coverage of removal targets.                                                                       |
| `default:_global/testing`      |  PASS  | Vitest only, tests located in `test/` with `.spec.ts` suffix, no snapshot tests, no filesystem access in unit tests, cross-platform safe. _(Pre-existing minor observation, not introduced by this change: `build-implementation-review.spec.ts` L19/L109/L114 and `change-implementation-tracking.spec.ts` L36 use `as unknown as ...` partial mocks for `GetGraphHealthResult` / `CodeGraphProvider` / `SdkHostContext`.)_ |

---

## Discrepancies

None. No code bugs and no spec-drift defects were found in the `sdk-cli` batch.
