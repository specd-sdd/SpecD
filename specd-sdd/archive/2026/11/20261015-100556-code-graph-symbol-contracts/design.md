# Design: code-graph-symbol-contracts

## Overview

This design establishes persisted, language-neutral **symbol contracts** (`declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`), cleaned `SymbolNode.comment`, and `FileNode.description` across `@specd/code-graph`, `@specd/sdk`, and `@specd/cli`.

**Core architectural invariant (language-agnostic indexer):** Language adapters are the **sole** producers of all language-dependent semantics behind a common, closed-vocabulary `LanguageAdapter` contract. The indexer, symbol resolver, graph store, traversal services, and hotspot scorer NEVER branch on language identifiers, file extensions, or source syntax, and NEVER parse `declarationText`.

---

## Affected areas

**Blast radius (`graph impact` on `symbol-node.ts`, `file-node.ts`, `relation-type.ts`, `graph-store.ts`):** `CRITICAL` — 293 direct, 245 indirect, 214 transitive dependents across 146 production files (448 test files omitted) spanning `packages/code-graph`, `packages/sdk`, and `packages/cli`. All new `SymbolNode` and `FileNode` properties are additive and optional (`?: ... | undefined` compatible with `exactOptionalPropertyTypes`), keeping backwards compatibility for non-contract consumers while explicit SDK symbol summaries prevent contract fields from leaking into `hotspots` and `impact` outputs.

### `@specd/code-graph` — Domain (`packages/code-graph/src/domain/`)

| File                                     | Symbols / Changes                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value-objects/file-node.ts`             | Add `readonly description?: string \| undefined` to `FileNode` and `FileNodeInput`; **remove** `embedding?: Float32Array \| undefined`. `FileNode` equality remains `path`-only.                                                                                                                                                                                                                                                                  |
| `value-objects/symbol-node.ts`           | Add optional `readonly declarationText?: string \| undefined`, `readonly returnTypeText?: string \| undefined`, `readonly returnTypeSupplement?: string \| undefined`, `readonly throwsText?: string \| undefined`, `readonly throwsSupplement?: string \| undefined`, `readonly returnPrincipalLogicalId?: string \| undefined`, `readonly returnPrincipalRequiresUnwrap?: boolean \| undefined`. Document cleaned `comment` semantics in JSDoc. |
| `value-objects/relation-type.ts`         | Add `Returns = 'RETURNS'` and `Throws = 'THROWS'` to `RelationType`. Export immutable `SYMBOL_DEPENDENCY_RELATION_TYPES` (`[Calls, Constructs, UsesType, Returns, Throws]`) and `SYMBOL_TRAVERSAL_RELATION_TYPES` (`[Calls, Constructs, UsesType, Returns, Throws, Extends, Implements, Overrides]`).                                                                                                                                             |
| `value-objects/call-fact.ts`             | Extend `BindingSourceKind` with `CallInitialized = 'call-initialized'`; extend `CallFact` with `readonly unwrappedAtCallSite?: boolean \| undefined`, `readonly isDirectThrowOperand?: boolean \| undefined`, and `readonly assignedBindingId?: string \| undefined`; extend `ResolvedDependency.relationType` to `Calls \| Constructs \| UsesType \| Returns \| Throws`.                                                                         |
| `value-objects/file-analysis.ts`         | Extend `FileAnalysisDraft` and `FileAnalysis` with optional `readonly fileDescription?: string \| undefined`, `readonly returnPrincipalFacts?: readonly ReturnPrincipalReferenceFact[] \| undefined`, and `readonly throwFacts?: readonly ThrowTypeFact[] \| undefined`. All plain immutable data (no AST nodes).                                                                                                                                 |
| `ports/graph-store.ts`                   | Replace `abstract getSymbolCallers(): Promise<readonly SymbolCallerRow[]>` with `abstract getIncomingSymbolDependencies(): Promise<readonly IncomingSymbolDependency[]>`. Document deterministic `findSymbols({ filePath })` ordering (`line ASC, column ASC, id ASC`) and contract field persistence on existing reads/writes.                                                                                                                   |
| `services/scoped-binding-environment.ts` | Emit `RelationType.Returns` (instead of `RelationType.UsesType`) when resolving `BindingSourceKind.ReturnType`; emit `RelationType.Throws` (instead of `RelationType.Constructs`) when resolving `ThrowTypeFact` or a `CallFact` with `isDirectThrowOperand === true`; support return-driven binding typing and owner-based member lookup via `returnPrincipalLogicalId`.                                                                         |
| `services/get-upstream.ts`               | Replace hardcoded `TRAVERSAL_RELATION_TYPES` with `SYMBOL_TRAVERSAL_RELATION_TYPES` from `relation-type.ts`.                                                                                                                                                                                                                                                                                                                                      |
| `services/get-downstream.ts`             | Replace hardcoded `TRAVERSAL_RELATION_TYPES` with `SYMBOL_TRAVERSAL_RELATION_TYPES` from `relation-type.ts`.                                                                                                                                                                                                                                                                                                                                      |
| `services/analyze-impact.ts`             | Replace hardcoded `SYMBOL_IMPACT_RELATION_TYPES` with `SYMBOL_TRAVERSAL_RELATION_TYPES`. Add shape-member-to-container propagation (physical `parentId` + logical container sibling declarations via `LogicalSymbol.ownerId`) inside `analyzeResolvedSymbolImpact` and `analyzeFilteredTraversalTargets` in the `dependents` direction.                                                                                                           |
| `services/compute-hotspots.ts`           | Switch from `store.getSymbolCallers()` to `store.getIncomingSymbolDependencies()`. Deduplicate dependents per target using risk-unit key `row.dependentLogicalId ?? row.dependentSymbolId`; mark a risk unit cross-workspace if any of its linking rows comes from another workspace, counted once.                                                                                                                                               |

### `@specd/code-graph` — Application (`packages/code-graph/src/application/`)

| File                                    | Symbols / Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `use-cases/index-code-graph.ts`         | Pass 1: persist `fileDescription` onto `FileNode`, contract fields onto `SymbolNode`, and hydrate persisted contract/principal facts for unchanged files. Pass 2: run a cross-file return-principal resolution pass across all files before chunked relation building; resolve call-initialized bindings and depth-3 chains before emitting member `CALLS` and `throw factory()` `THROWS` via the shared resolution pipeline. Update `collectAffectedFileClosure` to use `SYMBOL_DEPENDENCY_RELATION_TYPES` and map inference `resolution_steps` back to caller files. |
| `use-cases/in-memory-index-session.ts`  | Store and index per-declaration `returnPrincipalFacts`, `throwFacts`, resolved `returnPrincipalLogicalId` / `returnPrincipalRequiresUnwrap`, and `membersByOwnerLogicalId` lookup for owner-based member resolution.                                                                                                                                                                                                                                                                                                                                                   |
| `use-cases/resolve-symbol-reference.ts` | Add conservative logical return-principal derivation (filtering `DeclarationOccurrence.form === 'signature'` when present, requiring unanimity) and bounded depth-3 return-driven typing with named `resolution_steps` reason codes.                                                                                                                                                                                                                                                                                                                                   |
| `use-cases/search-code-graph.ts`        | Pass through contract-aware FTS hits while preserving existing semantic match tiers ahead of textual `bm25` scores.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### `@specd/code-graph` — Infrastructure (`packages/code-graph/src/infrastructure/`)

| File                                                                            | Symbols / Changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sqlite/schema.ts`                                                              | Bump `SQLITE_SCHEMA_VERSION` from `16` to `17`. `files`: add `description TEXT`, drop `embedding BLOB`. `symbols`: add 7 nullable columns (`declaration_text TEXT`, `return_type_text TEXT`, `return_type_supplement TEXT`, `throws_text TEXT`, `throws_supplement TEXT`, `return_principal_logical_id TEXT`, `return_principal_requires_unwrap INTEGER`). `symbol_fts`: `(id UNINDEXED, search_text, declaration_text, comment, return_type_supplement, throws_supplement, tokenize = 'porter')`.                                                                                                                                                                                                                        |
| `sqlite/sqlite-graph-database.ts`                                               | Remove hardcoded `SYMBOL_DEPENDENCY_RELATION_TYPES` and import from `relation-type.ts`; update `relationEndpointsExist` and `findDirectlyAffectedFiles` to use `SYMBOL_DEPENDENCY_RELATION_TYPES`; remove `serializeEmbedding`/`deserializeEmbedding`; persist/read `files.description` and 7 `symbols` columns; add `ORDER BY line ASC, column ASC, id ASC` to `findSymbols` when `filePath` is filtered; replace `getSymbolCallers` with `getIncomingSymbolDependencies` (LEFT JOIN `declaration_occurrences` for `dependentLogicalId`); update `rebuildFtsIndexesInTransaction` and weighted `bm25(symbol_fts, 10.0, 5.0, 2.0, 2.0, 2.0)`.                                                                             |
| `sqlite/sqlite-graph-store.ts`, `sqlite-worker.ts`, `sqlite-worker-protocol.ts` | Rename RPC/method `getSymbolCallers` → `getIncomingSymbolDependencies`; ensure worker serialization preserves all new optional fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tree-sitter/comment-and-doc-helpers.ts` (new)                                  | Shared pure helper implementing column-aware comment delimiter stripping and the 6-step language-agnostic file-description precedence rule (tagged `@fileoverview`/`@file`/`@module`/`@package`, license marker detection, blank-line separation from first declaration).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `tree-sitter/typescript-language-adapter.ts`                                    | Extract `fileDescription`, cleaned `comment`, native `declarationText` for all TS/JS forms, `abstract_method_signature` as `SymbolKind.Method` (`DeclarationOccurrenceForm.Signature`), JSDoc `@returns`/`@throws` supplements, `Promise<T>` unwrap (`requiresUnwrap = true`) + `await` call-site flag, nullable stripping (`requiresUnwrap = false`), `throw new X` / `throw factory()` facts, and `let`/`var` reassignment checks. Keep literal `surface: filePath`.                                                                                                                                                                                                                                                    |
| `tree-sitter/python-language-adapter.ts`                                        | Extract module docstring (skipping shebang/PEP 263), cleaned comments, `def`/`async def`/class/attribute native `declarationText` (no decorators/colon/initializers), docstring `Returns:`/`Raises:` supplements, `Coroutine`/`Awaitable`/`async def` unwrap (`requiresUnwrap = true`) + `await` flag, `Optional[T]`/`T \| None` (`requiresUnwrap = false`), `raise X`/`raise X(...)`/`raise factory()` facts, reassignment checks. `.pyi` continues sharing extensionless `surface`. **`BindingSourceKind.ReturnType` MUST walk terminal type identifiers** inside generics/unions/optionals (same resolvable names as principals) — never emit the whole annotation string (e.g. `"Optional[Change]"`) as `targetName`. |
| `tree-sitter/go-language-adapter.ts`                                            | Extract `// Package` doc, cleaned comments, native `declarationText` (receivers + multi/named results), migrate return types to `BindingSourceKind.ReturnType` via shared pipeline, select first non-`error` result as principal (`requiresUnwrap = false`), emit call-initialized binding for `x, err := f()`, leave `throwsText`/`throwsSupplement` `undefined` (ignore `panic`).                                                                                                                                                                                                                                                                                                                                       |
| `tree-sitter/php-language-adapter.ts`                                           | Extract header PHPDoc after `<?php`/`declare(...)`, cleaned comments, native `declarationText` (no attributes/bodies/initializers), PHPDoc `@return`/`@throws` supplements, namespace/import-qualified throws deduplication, `?T`/`T\|null` (`requiresUnwrap = false`), `throw new X`/`throw $factory()` facts, `$var` reassignment checks. **`BindingSourceKind.ReturnType` MUST emit terminal identifiers for `?T` and union arms** (same as principals) — never skip nullable prefixes or emit a non-resolvable whole-union string.                                                                                                                                                                                    |

### `@specd/sdk` & `@specd/cli`

| File                                                        | Symbols / Changes                                                                                                                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/sdk/src/orchestration/run-graph-search.ts`        | Add `readonly declarationText?: string \| undefined` to `ProjectedSymbolHit['symbol']` projection (keep flat, omit other 6 contract fields).                                                                |
| `packages/sdk/src/orchestration/run-graph-hotspots.ts`      | Replace `symbol: SymbolNode` on `ProjectedHotspotEntry` with explicit `GraphSymbolSummary` (today's fields + cleaned `comment`, none of the 7 contract fields).                                             |
| `packages/sdk/src/orchestration/run-graph-impact.ts`        | Replace `SymbolNode` in `SymbolAmbiguousImpactResult.candidates[].symbol`, `ProjectedPhysicalOnlyAffectedTarget.declaration`, and deprecated `ResolvedSymbolImpactResult.symbol` with `GraphSymbolSummary`. |
| `packages/cli/src/commands/graph/search.ts`                 | Surface `declarationText` in `text`, `json`, and `toon` output; update CLI output schema help text from `SymbolNode` to the explicit summary with `declarationText`.                                        |
| `packages/code-graph/test/helpers/in-memory-graph-store.ts` | Update `InMemoryGraphStore` to persist/return new fields, enforce `findSymbols({ filePath })` deterministic order, and implement `getIncomingSymbolDependencies()`.                                         |

---

## New constructs

### Shared relation vocabularies (`packages/code-graph/src/domain/value-objects/relation-type.ts`)

```typescript
export enum RelationType {
  Imports = 'IMPORTS',
  Defines = 'DEFINES',
  Calls = 'CALLS',
  Constructs = 'CONSTRUCTS',
  UsesType = 'USES_TYPE',
  Returns = 'RETURNS',
  Throws = 'THROWS',
  Exports = 'EXPORTS',
  DependsOn = 'DEPENDS_ON',
  CoversFile = 'COVERS_FILE',
  CoversSymbol = 'COVERS_SYMBOL',
  Extends = 'EXTENDS',
  Implements = 'IMPLEMENTS',
  Overrides = 'OVERRIDES',
}

/** Symbol-to-symbol dependency relations used by hotspots, storage validation, and incremental closure. */
export const SYMBOL_DEPENDENCY_RELATION_TYPES: readonly RelationType[] = Object.freeze([
  RelationType.Calls,
  RelationType.Constructs,
  RelationType.UsesType,
  RelationType.Returns,
  RelationType.Throws,
])

/** Symbol dependency plus hierarchy relations used by upstream, downstream, and impact traversal. */
export const SYMBOL_TRAVERSAL_RELATION_TYPES: readonly RelationType[] = Object.freeze([
  ...SYMBOL_DEPENDENCY_RELATION_TYPES,
  RelationType.Extends,
  RelationType.Implements,
  RelationType.Overrides,
])
```

### Contract & inference fact value objects (`packages/code-graph/src/domain/value-objects/call-fact.ts`)

```typescript
/** Adapter-emitted reference to the unwrapped principal return type of a physical declaration. */
export interface ReturnPrincipalReferenceFact {
  readonly symbolId: string
  readonly filePath: string
  readonly typeName: string
  readonly qualifier?: string | undefined
  readonly requiresUnwrap: boolean
  readonly location: SourceRange
}

/** Adapter-emitted error type reference raised by a physical declaration. */
export interface ThrowTypeFact {
  readonly sourceSymbolId: string
  readonly filePath: string
  readonly typeName: string
  readonly qualifier?: string | undefined
  readonly source: 'header' | 'body' | 'annotation' | 'documentation'
  readonly location: SourceRange
}

/** Named deterministic reasons persisted in resolution_steps for return-driven typing. */
export const RETURN_INFERENCE_REASONS = {
  PrincipalResolved: 'return-principal-resolved',
  ReturnTypeMissing: 'return-type-missing',
  PrincipalAmbiguous: 'return-principal-ambiguous',
  OverloadReturnMismatch: 'overload-return-mismatch',
  CalleeUnresolved: 'callee-unresolved',
  UnwrapRequiredMissing: 'unwrap-required-missing',
  DepthExceeded: 'inference-depth-exceeded',
} as const
```

### GraphStore incoming dependency row (`packages/code-graph/src/domain/ports/graph-store.ts`)

```typescript
/** Incoming symbol-dependency row returned by GraphStore.getIncomingSymbolDependencies(). */
export interface IncomingSymbolDependency {
  readonly symbol: SymbolNode
  readonly dependentSymbolId: string
  readonly dependentLogicalId: string | undefined
  readonly dependentFilePath: string
}
```

### Explicit SDK symbol summaries (`packages/sdk/src/orchestration/_shared/graph-symbol-summary.ts`)

```typescript
/** Flat, TOON-friendly stable symbol summary for hotspots and impact outputs. */
export interface GraphSymbolSummary {
  readonly id: string
  readonly name: string
  readonly kind: SymbolKind
  readonly filePath: string
  readonly projectRelativePath: string
  readonly line: number
  readonly column: number
  readonly endLine: number
  readonly endColumn: number
  readonly selectionRange: SourceRange
  readonly parentId: string | undefined
  readonly comment: string | undefined
}

/** Flat, TOON-friendly symbol summary for graph search hits (adds declarationText only). */
export interface GraphSearchSymbolSummary extends GraphSymbolSummary {
  readonly declarationText?: string | undefined
}

export function projectGraphSymbolSummary(symbol: SymbolNode): GraphSymbolSummary
export function projectGraphSearchSymbolSummary(symbol: SymbolNode): GraphSearchSymbolSummary
```

---

## Data models & Contracts

### SQLite schema v17 (`packages/code-graph/src/infrastructure/sqlite/schema.ts`)

- `SQLITE_SCHEMA_VERSION = 17`
- `files` table:
  - **Add**: `description TEXT` (nullable)
  - **Remove**: `embedding BLOB`
- `symbols` table — add 7 nullable columns:
  - `declaration_text TEXT`
  - `return_type_text TEXT`
  - `return_type_supplement TEXT`
  - `throws_text TEXT`
  - `throws_supplement TEXT`
  - `return_principal_logical_id TEXT`
  - `return_principal_requires_unwrap INTEGER` (`0` / `1` / `NULL`)
- `symbol_fts` virtual table:
  ```sql
  CREATE VIRTUAL TABLE IF NOT EXISTS symbol_fts USING fts5(
    id UNINDEXED,
    search_text,
    declaration_text,
    comment,
    return_type_supplement,
    throws_supplement,
    tokenize = 'porter'
  );
  ```
- Weighted `bm25` in `searchSymbols`:
  - Column weights: `bm25(symbol_fts, 10.0, 5.0, 2.0, 2.0, 2.0)` → `search_text` (10.0) > `declaration_text` (5.0) > `comment` (2.0) = `return_type_supplement` (2.0) = `throws_supplement` (2.0).
  - Semantic tiers (exact logical ID, public binding, declaration name) remain ordered strictly ahead of the textual `bm25` tier.
- `getIncomingSymbolDependencies()` SQL query:
  ```sql
  SELECT
    t.*,
    r.source AS dependent_symbol_id,
    do_dep.logical_id AS dependent_logical_id,
    dep.file_path AS dependent_file_path
  FROM relations r
  INNER JOIN symbols t ON t.id = r.target
  INNER JOIN symbols dep ON dep.id = r.source
  LEFT JOIN declaration_occurrences do_dep ON do_dep.symbol_id = r.source
  WHERE r.type IN (?, ?, ?, ?, ?)
  ```
  bound to `SYMBOL_DEPENDENCY_RELATION_TYPES`.

---

## Approach & Execution flow

### 1. Pass 1 — Adapter extraction (per file, language-specific inside adapters only)

1. Adapter parses file via Tree-sitter and extracts:
   - `fileDescription` using `extractFileDescription(...)` from `comment-and-doc-helpers.ts` (precedence: module doc > tagged `@fileoverview`/`@file`/`@module`/`@package` excluding license lines > untagged license-free block separated by a blank line > `undefined`).
   - Cleaned `SymbolNode.comment` using column-aware delimiter stripping (preserving inner markdown lists).
   - Native normalized `declarationText` of the **declarator** only (collapsed whitespace, no body/trailing delimiter/decorators/initializers, **no** module `export` / `export default` wrapper keywords).
   - `returnTypeText` (`header > annotation > documentation` within own file) and `returnTypeSupplement` (`undefined` if shown in header).
   - `throwsText` (canonical order `header > own-body > annotation > documentation`, deduplicated by adapter-normalized name, `", "`-joined) and `throwsSupplement` (subset not in header).
   - Shape members: properties/fields/enum members as `SymbolKind.Property`, interface and abstract method signatures as `SymbolKind.Method` (`DeclarationOccurrenceForm.Signature`), all with container `parentId`.
   - `BindingSourceKind.ReturnType` for return-position references; `ReturnPrincipalReferenceFact` (unwrapped principal + `requiresUnwrap`; omitted for void/primitives/top types); `ThrowTypeFact` (omitting rethrown catch vars); `CallFact` with `unwrappedAtCallSite` and `isDirectThrowOperand`; `BindingSourceKind.CallInitialized` only for single-initializer never-reassigned bindings.
2. For unchanged files during incremental indexing, hydrate persisted `FileNode.description`, `SymbolNode` contract fields, and `returnPrincipalLogicalId`/`returnPrincipalRequiresUnwrap` from `GraphStore`.

### 2. Pass 2 — Ordered cross-file resolution (100% language-agnostic)

1. **Import & re-export linking** across all files (existing step).
2. **Cross-file principal resolution pass (NEW, runs before chunked relation building):**
   - For every `ReturnPrincipalReferenceFact` across all files, resolve `typeName` (and optional `qualifier`) conservatively through the file's local/public bindings to a single `LogicalSymbol.id`.
   - Record a `resolution_step` (`return-principal-resolved` or `return-principal-ambiguous`) with a file-mappable `fromId`.
   - Persist resolved `returnPrincipalLogicalId` onto the in-memory `SymbolNode` and index `logicalReturnPrincipalByLogicalId` using `DeclarationOccurrence.form` rules:
     - Collect all physical declarations of each `LogicalSymbol`.
     - If any occurrence has `form === 'signature'`, filter to `signature` occurrences only.
     - Discard occurrences with no `returnPrincipalLogicalId` (omitted by adapter for no-type/top-type).
     - If all remaining occurrences agree on one `LogicalSymbol.id`, that is the logical principal (and `requiresUnwrap` is true if any agreeing occurrence requires unwrap); otherwise mark ambiguous (`overload-return-mismatch`).
3. **Chunked relation building & bounded return-driven typing:**
   - Inside each file's `resolveDependencyFacts`:
     - Emit `RETURNS` for `BindingSourceKind.ReturnType` (instead of `USES_TYPE`).
     - Emit `THROWS` for `ThrowTypeFact` and for `CallFact` with `isDirectThrowOperand` on a construction (replacing `CONSTRUCTS`).
     - Run bounded depth-3 return-driven typing loop (depth `d = 1..3`) within each routine:
       - Resolve calls whose receiver is already typed; if a call initializes a `CallInitialized` binding, check callee's logical return principal and unwrap gate (`!requiresUnwrap || callFact.unwrappedAtCallSite`).
       - On success, assign `returnPrincipalLogicalId` to the local binding and record `resolution_step` with `fromId = localBinding.id`.
       - On failure (unresolved callee, missing return type, ambiguous/overload mismatch, missing unwrap, depth > 3), emit no edge and record the named rejection reason in `resolution_steps` with `fromId = localBinding.id` (or enclosing symbol/binding).
       - Resolve member calls on return-typed receivers directly via `session.getMembersByOwnerLogicalId(principalLogicalId, memberName)` (owner-based lookup, avoiding per-file bias).
       - For `isDirectThrowOperand` factory calls (`throw factory()`), emit `THROWS` to the resolved `returnPrincipalLogicalId` target.
   - Persist updated symbols (with `returnPrincipalLogicalId`), relations, and `resolution_steps` atomically.

### 3. Incremental affected-file closure

- `findDirectlyAffectedFiles` in `SQLiteGraphDatabase` uses `SYMBOL_DEPENDENCY_RELATION_TYPES` (now including `RETURNS` and `THROWS`).
- `collectAffectedFileClosure` in `index-code-graph.ts` maps reversed `resolution_steps` `fromId` via `localOwnerById`, `publicOwnerById`, and `symbolOwnerById` (fallback for symbol-anchored steps) so any file whose call-initialized binding or principal depended on a modified callee or type is re-analyzed.

### 4. Shape-member-to-container propagation in `analyzeResolvedSymbolImpact`

- Inside the `dependents`-direction BFS loop of `analyzeResolvedSymbolImpact` (and `analyzeFilteredTraversalTargets`), after expanding incoming edges for the current frontier at `depth`:
  - Fetch `SymbolNode` + `DeclarationOccurrence.form` for newly reached symbols in the frontier (batched via `getSymbolsByIds` / `getDeclarationsBySymbolIds`).
  - A reached symbol `s` is a **shape member** iff `s.parentId !== undefined` AND either:
    - `s.kind === SymbolKind.Property` and its parent's `kind` is in `{Class, Interface, Type, Enum}`, OR
    - `s.kind === SymbolKind.Method` and its `DeclarationOccurrence.form === DeclarationOccurrenceForm.Signature`.
  - For each shape member `s`:
    1. Enqueue physical container `s.parentId` at `depth + 1` (if not visited).
    2. Look up the container's `LogicalSymbol.id` (via batched declaration mapping); if present, fetch all sibling physical declarations of that `LogicalSymbol` and enqueue any unvisited siblings at `depth + 1` (covering declaration merging across files).
  - Implemented methods (`Definition`/`Implementation`) and `SymbolKind.Variable` locals never enqueue their `parentId`.

### 5. Distinct-dependent hotspots (`computeHotspots`)

- Call `store.getIncomingSymbolDependencies()`.
- Group rows by target `symbol.id`. For each target, build `Map<riskUnitKey, { isCrossWorkspace: boolean }>` where `riskUnitKey = row.dependentLogicalId ?? row.dependentSymbolId`.
- If any row for `riskUnitKey` has `extractWorkspace(row.dependentFilePath) !== targetWorkspace`, set `isCrossWorkspace = true`.
- Count `directCallers = map.size`, `crossWorkspaceCallers = count(isCrossWorkspace)`. Keep all existing weights, hierarchy counts, and risk thresholds unchanged.

---

## Error handling & Edge cases

- **Schema v16 → v17 mismatch:** opening an older SQLite DB throws the existing `GRAPH_STORAGE_RECOVERY_REQUIRED` error so CLI/SDK triggers the established recreate-and-reindex recovery flow.
- **Self-relations:** `RETURNS` and `THROWS` where `source === target` are dropped before persistence, matching `CALLS`/`USES_TYPE`/`CONSTRUCTS`.
- **Ambiguity & rejection:** ambiguous return principals, disagreeing overload signatures, reassigned bindings, missing `await`/`?` unwrap, depth > 3, destructuring, and rethrown `catch` variables NEVER emit speculative edges; accepted and rejected inference steps are recorded in `resolution_steps`.
- **Missing or empty contracts:** all 7 symbol contract columns and `files.description` are nullable; adapters or languages without throws (Go) or without docstrings simply leave them `undefined`.
- **Cross-platform:** LF-normalize comments and descriptions before cleaning/collapsing whitespace so CRLF and LF inputs produce identical `description`, `comment`, and `declarationText` across macOS, Linux, and Windows (`default:_global/cross-platform`).

---

## Key decisions

- **Language-agnostic indexer & resolver:** adapters alone interpret language syntax, top types, wrappers, reassignment, and Go multi-value bindings; shared code operates solely on closed-vocabulary neutral facts. _Rejected:_ language-specific branches in indexer/resolver.
- **Native `declarationText` + complete/supplement pairs:** preserves exact language syntax without inventing a synthetic cross-language grammar; adapters compute supplements so presenters never parse headers. _Rejected:_ unified cross-language grammar (`formatUnifiedDeclarationText`).
- **`declarationText` excludes module export keywords (post-verify D1, 2026-11-30):** extract the declarator header only (`function f…`, not `export function f…`). Exportability is marked at query time by consumers (notably `code-graph-file-outline`) via `PublicBinding` rows whose `surface` is the outlined file (`exportedName` + `targetId` → logical symbol). _Rejected:_ embedding `export`/`export default` in the persisted string (unstable across `export { f }` / barrels / re-exports).
- **Python/PHP ReturnType terminal walk (post-verify D2):** both adapters MUST emit `BindingSourceKind.ReturnType` facts for the same terminal type identifiers already used for return principals (generics, unions, `Optional[...]`, `?T`, `T|null`). _Rejected:_ whole-annotation `targetName` strings that cannot resolve to indexed symbols.
- **Post-verify compliance remediation (D3=A Medium, D4=B Low, report `reports/20261130-140005`):** align stale base/verify wording (cleaned comments, not verbatim JSDoc; sqlite reference version **17**; traversal/graph-store enumerations include `RETURNS`/`THROWS`); fix Py/PHP ReturnType bugs; add Medium/Low coverage tests (scoped-binding RETURNS/THROWS unit, `throw new` e2e, getUpstream/getDownstream recall, await unwrap, Go CallInitialized reassignment, throws-dedup/fileDescription analyzeFile, etc.). Do **not** revert cleaned comments to verbatim.
- **Full-verify compliance pass (Both, report `reports/20261130-162242`):** no Critical/High; Medium **spec drift only** — (1) MODIFY sqlite verify “Version 15 database is rejected after the bump” recreate target **16 → 17**; (2) MODIFY traversal sibling requirements “Static type dependency impact” and “Logical-target impact aggregation” so relation enumerations include `RETURNS`/`THROWS` / cite `SYMBOL_TRAVERSAL_RELATION_TYPES` (implementation already uses the shared constant). Low coverage-shape follow-ups (getIncoming five-type asserts, RETURNS/THROWS→`public_bindings` endpoint case, soft adapter/SDK/CLI evidence) are implement-pass tasks — no behaviour change.
- **Full-verify residual Medium (Both, report `reports/20261130-171727`):** after §8, scenarios PASS and prior Mediums/Lows closed. One residual Medium **spec-ambiguity**: historical sqlite verify scenarios still treat schema **15** as openable / rebuild target. Remediation (design-pass; impl already rejects ≠17): REMOVE “Version 15 opens without rebuild”; MODIFY “Unsupported schema versions…” to reject any `meta.schemaVersion` other than **17** via public `GraphStorageRecoveryRequiredError`; RENAME/MODIFY “SQLite schema 14 rebuilds safely as 15” → **as 17**; MODIFY “Version 15 database missing a required column is recreated” to the same public recovery + recreate-as-**17** narrative. Leave historical column-shape scenarios that do not claim live openability.
- **No new SQLite tables:** 7 nullable columns on `symbols` + `files.description` + generic `relations` table. _Rejected:_ separate `symbol_contracts` or structured `symbol_parameters` tables (no consumer).
- **Keep TS literal `surface: filePath`:** avoids changing all TS `logicalId`s and avoids stub-specific Pass 2 merging; Python `.pyi` already groups via extensionless `surface`. _Rejected:_ stripping extensions from TS `surface` or adding Pass 2 stub-merge heuristics.
- **Physical `parentId` + logical container sibling expansion:** fits directly into the physical BFS of `analyzeResolvedSymbolImpact` while still covering declaration-merged containers across files. _Rejected:_ physical-only `parentId` (misses merged declarations) or full logical-graph rewrite.
- **Shared resolution pipeline for `RETURNS`/`THROWS`:** avoids adding per-adapter `buildRelations` debt ahead of `graph-flows-05`.
- **Schema bump `16 → 17`:** aligns with `EXPLORATION_CODE_GRAPH_FLOWS.md` Pos. 1 (leaving `17 → 18` for `graph-flows-05`).

---

## Trade-offs

- **Untagged header block mixing license + description is skipped** → Mitigated by documenting `@fileoverview`/`@file`/`@module`/`@package` tagging; prevents license boilerplate from polluting descriptions and FTS.
- **Larger incremental closure from `RETURNS`/`THROWS` edges** → Mitigated by bounded depth-3 intra-routine typing and keeping `READS`/`ASSIGNS` out of scope; incremental indexing remains fast and exact.
- **TS `.d.ts` not logically merged with `.js`/`.ts`** → Mitigated by supporting standalone `.d.ts` contracts and keeping TS `logicalId` stability intact.

---

## Spec impact

- **Modified specs (16):** `code-graph:{symbol-model, language-adapter, typescript-language-adapter, python-language-adapter, go-language-adapter, php-language-adapter, graph-store, sqlite-graph-store, indexer, resolve-symbol-reference, traversal, hotspots}`, `sdk:{run-graph-search, run-graph-hotspots, run-graph-impact}`, `cli:graph-search`.
- **Direct/transitive dependent specs verified unchanged:** `code-graph:composition`, `code-graph:isolated-index-worker`, `sdk:run-graph-why`, `sdk:run-index-project-graph`, `cli:graph-hotspots`, `cli:graph-impact` — all remain compatible because new `SymbolNode`/`FileNode` fields are optional and SDK hotspots/impact summaries preserve exact existing fields.
- **Roadmap coherence:** Position 1 ahead of `graph-flows-01..15` (`graph-flows-05` bumps schema `17 → 18`; `graph-flows-06` adds `hasBody`/`isAbstract`/`isAsync`); `code-graph-file-outline` will be trimmed afterward to consume these persisted contracts without touching storage.

---

## Dependency map

```mermaid
graph LR
  Adapters["Language Adapters (TS/Py/Go/PHP)"] -->|"contracts, facts, shape members"| Indexer["IndexCodeGraph (Pass 1 + Cross-file Principal + Pass 2)"]
  Indexer -->|"principal & depth-3 typing"| Resolver["resolve-symbol-reference & scoped-binding-environment"]
  Indexer -->|"schema v17 upsert"| Store["GraphStore / SQLiteGraphStore"]
  Store -->|"SYMBOL_TRAVERSAL_RELATION_TYPES + parentId/ownerId"| Traversal["analyzeResolvedSymbolImpact"]
  Store -->|"getIncomingSymbolDependencies()"| Hotspots["computeHotspots (distinct risk units)"]
  Store -->|"weighted symbol_fts"| Search["searchCodeGraph"]
  Search -->|"GraphSearchSymbolSummary (+declarationText)"| SDKSearch["sdk:run-graph-search → cli:graph-search"]
  Hotspots -->|"GraphSymbolSummary"| SDKHotspots["sdk:run-graph-hotspots"]
  Traversal -->|"GraphSymbolSummary"| SDKImpact["sdk:run-graph-impact"]
```

```
┌────────────────────────────┐      ┌──────────────────────────┐
│ Adapters (TS, Py, Go, PHP) │─────▶│ IndexCodeGraph           │
│ [sole language producers]  │      │ Pass1 → Principals → P2  │
└────────────────────────────┘      └────────────┬─────────────┘
                                                 ▼
                                    ┌──────────────────────────┐
                                    │ GraphStore / SQLite v17  │
                                    │ [CRITICAL blast radius]  │
                                    └──┬─────────┬──────────┬──┘
                                       │         │          │
                        ┌──────────────┘         │          └──────────────┐
                        ▼                        ▼                         ▼
             ┌────────────────────┐   ┌────────────────────┐    ┌────────────────────┐
             │ analyzeImpact      │   │ computeHotspots    │    │ searchCodeGraph    │
             │ (+member→container)│   │ (distinct units)   │    │ (weighted FTS)     │
             └─────────┬──────────┘   └─────────┬──────────┘    └─────────┬──────────┘
                       ▼                        ▼                         ▼
             ┌────────────────────┐   ┌────────────────────┐    ┌────────────────────┐
             │ sdk:run-graph-     │   │ sdk:run-graph-     │    │ sdk:run-graph-     │
             │ impact (summary)   │   │ hotspots (summary) │    │ search (+declText) │
             └────────────────────┘   └────────────────────┘    └─────────┬──────────┘
                                                                          ▼
                                                                ┌────────────────────┐
                                                                │ cli:graph-search   │
                                                                └────────────────────┘
```

---

## Migration / Rollback

- **Migration:** Schema version bumps from `16` to `17`. Opening an existing v16 `.specd/graph.db` raises `GRAPH_STORAGE_RECOVERY_REQUIRED`; running `specd graph index` recreates the database at v17 and performs a clean full rebuild automatically.
- **Rollback:** Reverting the code returns `SQLITE_SCHEMA_VERSION` to `16`; the same `GRAPH_STORAGE_RECOVERY_REQUIRED` path recreates a v16 database on next `specd graph index`. No user-authored source files or specs are mutated by storage migration.

---

## Documentation updates

Per `default:_global/docs`, update:

- JSDoc on every new public field/type/constant in `packages/code-graph` and `packages/sdk`.
- `docs/code-graph/` pages documenting `SymbolNode`, `FileNode`, `RelationType` (`RETURNS`, `THROWS`, shared sets), and the language adapter contract (`docs/code-graph/language-adapters.md`).
- `docs/cli/graph.md` documenting `declarationText` in `specd graph search` output (text, JSON, TOON).
- `docs/sdk/` pages documenting `GraphSymbolSummary` and `GraphSearchSymbolSummary`.

---

## Testing

### Automated tests (Vitest, mirrored under `test/`, POSIX + Windows compatible)

- **Domain value objects & helpers (`packages/code-graph/test/domain/`):**
  - `value-objects/symbol-node.spec.ts`, `file-node.spec.ts`, `relation-type.spec.ts`: verify new optional contract fields, `FileNode.description` (equality unaffected, no `embedding`), `SYMBOL_DEPENDENCY_RELATION_TYPES`, and `SYMBOL_TRAVERSAL_RELATION_TYPES`.
  - `infrastructure/tree-sitter/comment-and-doc-helpers.spec.ts`: verify 6-step file-description precedence (module doc, tagged `@fileoverview` with license lines, license-only skipped, blank-line separation, comment attached to first decl) and column-aware cleaning preserving markdown lists (LF + CRLF).
- **Language adapters (`packages/code-graph/test/infrastructure/tree-sitter/`):**
  - `typescript-language-adapter.spec.ts`: `abstract_method_signature`, native `declarationText` across forms, JSDoc `@returns`/`@throws` supplements, `Promise<T>` + `await` unwrap, `throw new X` / `throw factory()`, reassigned `let`/`var`, `.d.ts` literal `surface`.
  - `python-language-adapter.spec.ts`: module docstring, dedented `def`/`async def` headers without decorators, `Optional[T]` vs `Coroutine`/`async def`, `raise X`/`raise factory()`, `.pyi` shared `surface`; **ReturnType terminal targets** for `Optional[Change]` / `Change | None`; `await` → `unwrappedAtCallSite`; docstring-only return supplement.
  - `go-language-adapter.spec.ts`: `// Package` doc, multi/named return `declarationText`, `BindingSourceKind.ReturnType` migration, first non-`error` principal, `x, err := f()`, reassignment suppresses CallInitialized, `panic` ignored.
  - `php-language-adapter.spec.ts`: header PHPDoc, `@return`/`@throws` supplements, namespace/import-qualified throws deduplication, `throw new X`/`throw $factory()`, `$var` reassignment; **ReturnType** for `?Change` / `Change|null` terminal `Change`.
  - `scoped-binding-environment.spec.ts`: `ReturnType` → `RETURNS` (no `USES_TYPE`); direct throw construction → `THROWS` (no `CONSTRUCTS`); `throw new` e2e where applicable.
  - `language-adapter-conformance.spec.ts`: cross-language invariants (no regex re-scanning, supplement no-duplication, top-type principal omission, rethrown catch vars).
- **Store & SQLite (`packages/code-graph/test/infrastructure/sqlite/` & `test/domain/ports/`):**
  - `sqlite-graph-store.spec.ts` & `graph-store.contract.ts`: schema v17 columns, `files.embedding` absent, v16 recovery error, lossless contract round-trip, `findSymbols({ filePath })` deterministic ordering, `RETURNS`/`THROWS` endpoint validation (including a `public_bindings` target case), `getIncomingSymbolDependencies()` covering all five `SYMBOL_DEPENDENCY_RELATION_TYPES` with logical + physical-only rows, weighted `symbol_fts` (`declarationText` > supplement, exact name > signature, file description excluded).
- **Indexer & Resolver (`packages/code-graph/test/application/use-cases/`):**
  - `resolve-symbol-reference.spec.ts`: depth 1–3 chain success + depth 4 `inference-depth-exceeded`, `await` vs missing unwrap (`unwrap-required-missing`), overload `signature` unanimity + `overload-return-mismatch`, `throw factory()` → `THROWS`, owner-based member lookup with same-file homonymous methods.
  - `index-code-graph-incremental.spec.ts`: cross-chunk principal resolution; incremental reindex after adding/changing/removing return contracts equals clean full rebuild; `.pyi` stub-typed callee used by return-driven typing.
- **Traversal & Hotspots (`packages/code-graph/test/domain/services/`):**
  - `traversal.spec.ts`: impact recall preserved after `RETURNS`/`THROWS` split; shape-member-to-container propagation (`SourceRange` → `SymbolNode.selectionRange` → `SymbolNode` + declaration-merged sibling → dependents); implemented methods and routine locals do NOT propagate.
  - `compute-hotspots.spec.ts`: dependent linked by `CALLS` + `RETURNS` (and overload siblings) counted once; cross-workspace risk unit counted once.
- **SDK & CLI (`packages/sdk/test/orchestration/` & `packages/cli/test/commands/graph/`):**
  - `run-graph-search.spec.ts`: flat `declarationText` present, other 6 contract fields absent.
  - `run-graph-hotspots.spec.ts` & `run-graph-impact.spec.ts`: none of the 7 contract fields leak on any symbol slot; cleaned comments visible.
  - `cli/test/commands/graph/search.spec.ts`: `text`, `json`, and `toon` output include `declarationText`.

### Manual / E2E verification commands

```bash
pnpm build
pnpm --filter @specd/code-graph --filter @specd/sdk --filter @specd/cli test
node packages/cli/dist/index.js graph index --force --format toon
node packages/cli/dist/index.js graph search "createChange" --symbols --format toon
node packages/cli/dist/index.js graph impact --symbol SourceRange --direction dependents --format toon
node packages/cli/dist/index.js graph hotspots --format toon
```

Expected: `graph index` succeeds at schema v17; `graph search` includes `declarationText` without internal contract fields; `graph impact --symbol SourceRange` reaches `SymbolNode` and its dependents; `graph hotspots` exposes no contract fields and counts distinct dependents.

---

## Global constraints compliance

- `default:_global/architecture`: Hexagonal layers preserved (domain has zero I/O; `GraphStore` remains an abstract class; adapters in infrastructure implement the domain interface; SDK projects summaries without exposing infra).
- `default:_global/conventions`: Strict TS (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), ESM `.js` imports, named exports only, `readonly` properties, no `any`, explicit public return types, kebab-case filenames.
- `default:_global/cross-platform`: LF normalization of comments/descriptions before cleaning; no OS-specific path assumptions; Vitest tests POSIX + Windows compatible.
- `default:_global/testing`: Mirrored `test/` `.spec.ts`, Given/When/Then, complete port mocks without `as unknown as Port`.
- `default:_global/docs`: JSDoc on all new public fields/types plus updated `docs/code-graph`, `docs/cli/graph.md`, and `docs/sdk`.
