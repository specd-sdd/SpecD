# Spec Compliance Audit Report — Change `code-graph-bounded-resolution-normalization`

- **Timestamp**: `20261226-151600`
- **Mode**: `--change code-graph-bounded-resolution-normalization`
- **Specs Audited**: `code-graph:composition` (plus 8 dependency & global specs)
- **Overall Verdict**: **COMPLIANT**

## Aggregated Summary

- **Requirements Audited**: 1 changed requirement (`code-graph:composition` — `Requirement: Symbol-reference provider surface`) + 8 dependency & global specs
- **Compliant**: 1/1 changed requirement, 8/8 dependency & global specs
- **Discrepancies**: 0 (0 Critical, 0 Major, 0 Minor)
- **Verification Scenarios Covered**: 1/1 (`Batch symbol resolution bounds file-selector normalization concurrency`)
- **Missing Tests (Non-Blocking)**: 3 (2 Low, 1 Info)

---

## Detailed Findings

# Partial Spec Compliance Audit: `code-graph:composition`

- **Change**: `code-graph-bounded-resolution-normalization`
- **Audited Spec**: `code-graph:composition` (merged preview via `changes spec-preview`)
- **Implementation**: [`code-graph-provider.ts`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts)
- **Tests**: [`code-graph-provider.spec.ts`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/composition/code-graph-provider.spec.ts)
- **Verification Executed**:
  - `pnpm --filter @specd/code-graph exec vitest run test/composition/code-graph-provider.spec.ts` — **37/37 passed**
  - `pnpm exec eslint packages/code-graph/src/composition/code-graph-provider.ts packages/code-graph/test/composition/code-graph-provider.spec.ts` — **0 issues**

---

## 1. Requirements Summary

Audited delta requirement in `code-graph:composition`:

| Requirement                                        | Changed Clause / Expectation                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Requirement: Symbol-reference provider surface** | When normalizing raw `filePath` selectors for batch symbol-reference resolution (`resolveSymbolReferences`), the provider SHALL deduplicate unique file selectors and bound concurrent file-selector store lookups so that large batches (including batches spanning more unique files than the store worker's pending-operation ceiling) MUST NOT exhaust the store operation queue or fail with `StoreOverloadError`, while preserving input ordering and selector disambiguation semantics. |

Audited verification scenario:

| Scenario                                                                   | Expectation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Batch symbol resolution bounds file-selector normalization concurrency** | Given an open `CodeGraphProvider` backed by a bounded-queue store (e.g., default SQLite worker queue) and a `resolveSymbolReferences` batch with >128 unique project-relative `filePath` values plus repeated `filePath` values, each unique `filePath` is normalized via `resolveFileSelector` at most once, concurrent file-selector store lookups remain bounded well below the worker queue ceiling without `StoreOverloadError`, and returned resolutions preserve exact input order and disambiguation semantics. |

---

## 2. Implementation Status

| Aspect                                             | Status        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deduplicate unique `filePath` selectors            | **COMPLIANT** | [`code-graph-provider.ts#L1135-L1143`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L1135-L1143) collects unique defined `filePath` strings in first-seen order via `seen: Set<string>` and short-circuits (`if (uniqueFilePaths.length === 0) return inputs`).                                                                                                                                                                                                                                                                                                                                                                                                     |
| Bound concurrent `resolveFileSelector` lookups     | **COMPLIANT** | [`code-graph-provider.ts#L99-L100`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L99-L100) defines `RESOLUTION_NORMALIZATION_CONCURRENCY = 16` and [`code-graph-provider.ts#L1145-L1153`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L1145-L1153) runs `resolveFileSelector` through `mapWithConcurrency`. Because `resolveFileSelector` issues at most 2 parallel store RPCs per phase (`getFile` + `getDocument`, then `findFilesByProjectRelativePath` + `findDocumentsByProjectRelativePath`), peak in-flight RPCs are capped at 32 — well below `SQLiteWorkerClient.maxPendingOperations` (256). |
| Preserve input ordering & disambiguation semantics | **COMPLIANT** | [`code-graph-provider.ts#L1155-L1180`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L1155-L1180) maps `uniqueFilePaths` results into `resolvedByPath`, then maps over original `inputs` in order, keeping `filePath === undefined` untouched, preferring a unique `entry.workspace === input.workspace` match, falling back to a unique overall match (`resolved.length === 1`), and leaving unmapped/ambiguous inputs unchanged.                                                                                                                                                                                                                                   |
| Single availability check per composite operation  | **COMPLIANT** | `resolveSymbolReferences` calls `await this.assertAvailable()` once ([`code-graph-provider.ts#L769`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L769)); `normalizeResolutionInputs` invokes the application service `resolveFileSelector` directly with `this.store` rather than re-entering `this.resolveFileSelector()`.                                                                                                                                                                                                                                                                                                                                        |
| Single-item `resolveSymbolReference` compatibility | **COMPLIANT** | `resolveSymbolReference` delegates to `this.normalizeResolutionInputs([input])` ([`code-graph-provider.ts#L728`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/src/composition/code-graph-provider.ts#L728)), preserving existing behavior.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

---

## 3. Discrepancies

**None (0 discrepancies).**

No spec-vs-code or code-vs-spec contradictions were found.

---

## 4. Test Coverage

| Scenario / Behavior                                                                                                                                                                                                                                        | Covered By                                                                                                                                                                                                                                                                       | Assessment  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Bounded concurrency (`<= 32` in-flight RPCs), per-path deduplication (`1` lookup per unique path across 150 unique + 59 duplicate + 1 unmapped = 210 inputs), input order preservation, and workspace disambiguation (`app` vs `other` sharing `mod-0.ts`) | `bounds file-selector normalization concurrency and deduplicates paths in resolveSymbolReferences` ([`code-graph-provider.spec.ts#L1191-L1308`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/composition/code-graph-provider.spec.ts#L1191-L1308))     | **Covered** |
| End-to-end default SQLite store (>128 unique files: 140 unique project-relative files, 210 total inputs) completing without `StoreOverloadError` and preserving order                                                                                      | `resolves large symbol batches (>128 unique files) on default SQLite store without StoreOverloadError` ([`code-graph-provider.spec.ts#L1310-L1371`](file:///Users/monki/Documents/Proyectos/specd/packages/code-graph/test/composition/code-graph-provider.spec.ts#L1310-L1371)) | **Covered** |

---

## 5. Missing Tests (Non-Blocking Minor Edge Cases)

1. **Mixed `filePath: undefined` and `filePath: string` inputs in a batch** (Low): Neither new batch test includes an entry with `filePath: undefined` interleaved among entries with `filePath` to explicitly verify pass-through and index alignment in mixed batches.
2. **Cross-workspace disambiguation on the same deduplicated path** (Low): The instrumented test registers `other:src/mod-0.ts` alongside `app:src/mod-0.ts` and verifies that `workspace: 'app'` selects `app:src/mod-0.ts`, but does not include a second input for `packages/app/src/mod-0.ts` with `workspace: 'other'` (or an unmatched workspace expecting ambiguous pass-through) to verify that one shared lookup serves distinct workspace outcomes.
3. **Spot-check assertions in SQLite integration test** (Info): The SQLite large-batch test checks indices `0`, `139`, and `209` out of `210` rather than asserting all 210 items resolved in order (though the instrumented test loops over all 210 indices).

---

## 6. Spec Dependency & Global Compliance

| Spec                                  | Status        | Notes                                                                                                                                                                                                                                              |
| ------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-graph:resolve-symbol-reference` | **COMPLIANT** | Preserves `ResolveSymbolReferenceInput` contract, batch result ordering, and separation between path/workspace normalization and symbol normalization.                                                                                             |
| `code-graph:graph-store`              | **COMPLIANT** | Respects `GraphStore` read contract and bounded worker queue ceiling (`SQLiteWorkerClient.maxPendingOperations = 256`); no store API changes.                                                                                                      |
| `default:_global/architecture`        | **COMPLIANT** | `composition/code-graph-provider.ts` imports pure stateless domain helper `mapWithConcurrency` from `domain/services/map-with-concurrency.js`; no layering violations; no domain logic added to facade; `src/public.ts` exports unchanged.         |
| `default:_global/conventions`         | **COMPLIANT** | Strict TypeScript (`noUncheckedIndexedAccess` handled cleanly), ESM `.js` specifiers, named exports, kebab-case filenames, no `any`, explicit return types, `readonly` arrays preserved.                                                           |
| `default:_global/testing`             | **COMPLIANT** | Vitest used, `.spec.ts` under `test/composition/`, `mkdtempSync(join(tmpdir(), ...))` cleaned up in `afterEach`, `provider.close()` in `finally`, no snapshot assertions, real `InMemoryGraphStore` wrapped without partial `as unknown as` casts. |
| `default:_global/docs`                | **COMPLIANT** | Internal concurrency bounding change with no CLI, MCP, SDK, or public API signature changes; no doc updates required.                                                                                                                              |
| `default:_global/cross-platform`      | **COMPLIANT** | Uses `node:path` (`join`) and `os.tmpdir()` for filesystem paths; no POSIX-only shell commands or hardcoded `/tmp`.                                                                                                                                |
| `default:_global/eslint`              | **COMPLIANT** | `eslint` passed with 0 errors/warnings on both modified files; JSDoc present on `RESOLUTION_NORMALIZATION_CONCURRENCY` and `normalizeResolutionInputs` (`@param`, `@returns`).                                                                     |

---

## 7. Summary Counts

- **Requirements Audited**: 1 (delta requirement in `code-graph:composition`) + 8 cross-cutting/dependency specs
- **Compliant**: 1 / 1 changed requirement; 8 / 8 dependency & global specs
- **Discrepancies**: **0** (0 Critical, 0 Major, 0 Minor)
- **Verification Scenarios Covered**: 1 / 1
- **Missing Tests (Non-Blocking)**: 3 (2 Low, 1 Info)
- **Overall Verdict**: **COMPLIANT**
