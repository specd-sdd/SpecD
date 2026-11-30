# Tasks: code-graph-symbol-contracts

## 1. Domain value objects & shared relation vocabularies

- [x] 1.1 Update `FileNode` with `description` and remove `embedding`
      `packages/code-graph/src/domain/value-objects/file-node.ts`: `FileNode`, `FileNodeInput`, `createFileNode` — add optional `readonly description?: string | undefined`, remove `embedding?: Float32Array | undefined`, keep equality `path`-only
      Approach: update interfaces, constructor/factory, and JSDoc (`exactOptionalPropertyTypes`-safe)
      (Req: File node)
- [x] 1.2 Add seven optional contract fields and cleaned-comment JSDoc to `SymbolNode`
      `packages/code-graph/src/domain/value-objects/symbol-node.ts`: `SymbolNode`, `SymbolNodeInput`, `createSymbolNode` — add `declarationText`, `returnTypeText`, `returnTypeSupplement`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`
      Approach: all 7 fields additive and optional (`readonly ...?: ... | undefined`); preserve existing `id` computation and ranges
      (Req: Symbol node)
- [x] 1.3 Add `RETURNS` and `THROWS` to `RelationType` and export shared relation sets
      `packages/code-graph/src/domain/value-objects/relation-type.ts`: `RelationType`, `SYMBOL_DEPENDENCY_RELATION_TYPES`, `SYMBOL_TRAVERSAL_RELATION_TYPES` — add `Returns = 'RETURNS'` and `Throws = 'THROWS'` and export frozen arrays
      Approach: `SYMBOL_DEPENDENCY_RELATION_TYPES = [Calls, Constructs, UsesType, Returns, Throws]`; `SYMBOL_TRAVERSAL_RELATION_TYPES` appends `[Extends, Implements, Overrides]`
      (Req: Relation types)
- [x] 1.4 Extend `CallFact`, `BindingSourceKind`, and add contract inference fact value objects
      `packages/code-graph/src/domain/value-objects/call-fact.ts`: `BindingSourceKind`, `CallFact`, `ResolvedDependency`, `ReturnPrincipalReferenceFact`, `ThrowTypeFact`, `RETURN_INFERENCE_REASONS`
      Approach: add `CallInitialized = 'call-initialized'`, `unwrappedAtCallSite`, `isDirectThrowOperand`, `assignedBindingId`, extend `ResolvedDependency.relationType` with `Returns | Throws`, export frozen `RETURN_INFERENCE_REASONS`
      (Req: Scoped binding model, Scoped binding relation output)
- [x] 1.5 Extend `FileAnalysisDraft` and `FileAnalysis` with contract fact collections
      `packages/code-graph/src/domain/value-objects/file-analysis.ts`: `FileAnalysisDraft`, `FileAnalysis` — add optional `fileDescription`, `returnPrincipalFacts`, `throwFacts`
      Approach: plain readonly data structures only (no AST nodes)
      (Req: File analysis model)

## 2. GraphStore port & SQLite v17 storage

- [x] 2.1 Update `GraphStore` port contract and replace `getSymbolCallers`
      `packages/code-graph/src/domain/ports/graph-store.ts`: `GraphStore`, `IncomingSymbolDependency` — replace `getSymbolCallers()` with `getIncomingSymbolDependencies()`, document `findSymbols({ filePath })` deterministic order (`line ASC, column ASC, id ASC`) and contract persistence
      Approach: export `IncomingSymbolDependency` (`symbol`, `dependentSymbolId`, `dependentLogicalId`, `dependentFilePath`)
      (Req: Symbol contract and file description persistence, Incoming symbol dependencies query)
- [x] 2.2 Bump SQLite schema to v17 and update DDL
      `packages/code-graph/src/infrastructure/sqlite/schema.ts`: `SQLITE_SCHEMA_VERSION`, `SQLITE_SCHEMA_DDL` — set version `17`, add `files.description`, drop `files.embedding`, add 7 nullable contract columns on `symbols`, extend `symbol_fts` to `(id UNINDEXED, search_text, declaration_text, comment, return_type_supplement, throws_supplement, tokenize = 'porter')`
      Approach: keep `REQUIRED_COLUMNS` auto-derived from `SQLITE_SCHEMA_DDL`; no new tables
      (Req: Symbol contract schema v17 and weighted FTS)
- [x] 2.3 Update `SQLiteGraphDatabase` persistence, reads, ordering, FTS, and shared relation sets
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts`: import `SYMBOL_DEPENDENCY_RELATION_TYPES` from `relation-type.ts`, update `relationEndpointsExist` and `findDirectlyAffectedFiles`, remove `serializeEmbedding`/`deserializeEmbedding`, persist/hydrate `files.description` and 7 `symbols` columns, add `ORDER BY line ASC, column ASC, id ASC` in `findSymbols` when `filePath` is filtered, implement `getIncomingSymbolDependencies()` with `LEFT JOIN declaration_occurrences`, update `rebuildFtsIndexesInTransaction` and weighted `bm25(symbol_fts, 10.0, 5.0, 2.0, 2.0, 2.0)`
      Approach: ensure `FileNode.description` is not indexed in `symbol_fts` and semantic tiers remain ahead of textual `bm25`
      (Req: Symbol contract schema v17 and weighted FTS, Contract-aware symbol search)
- [x] 2.4 Update SQLite worker protocol and `SQLiteGraphStore` delegation
      `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-store.ts`, `sqlite-worker.ts`, `sqlite-worker-protocol.ts`: rename `getSymbolCallers` → `getIncomingSymbolDependencies` and preserve new optional fields across worker boundary
      Approach: update request/response discriminated unions cleanly without `any`
      (Req: Incoming symbol dependencies query)
- [x] 2.5 Update `InMemoryGraphStore` test helper
      `packages/code-graph/test/helpers/in-memory-graph-store.ts`: `InMemoryGraphStore` — persist/return `FileNode.description` and 7 `SymbolNode` contract fields, enforce deterministic `findSymbols({ filePath })` ordering, implement `getIncomingSymbolDependencies()`, remove `embedding`
      Approach: mirror `SQLiteGraphStore` semantics so contract tests pass identically on both
      (Req: Symbol contract and file description persistence, Incoming symbol dependencies query)

## 3. Shared comment/doc helper & language adapters

- [x] 3.1 Create shared comment cleaning and file-description helper
      `packages/code-graph/src/infrastructure/tree-sitter/comment-and-doc-helpers.ts`: `cleanCommentText`, `extractFileDescription`, `normalizeContractText`
      Approach: LF-normalize input; strip `//`/`#` (+1 space), dedent Python docstrings, strip `/*`/`/**`/`*/` and shared leading `*` column preserving markdown lists; implement 6-step file-description precedence (module doc > tagged `@fileoverview`/`@file`/`@module`/`@package` excluding license lines > untagged license-free block separated by blank line > `undefined`)
      (Req: File description and comment cleaning)
- [x] 3.2 Implement symbol contracts, file descriptions, and `abstract_method_signature` in TypeScript adapter
      `packages/code-graph/src/infrastructure/tree-sitter/typescript-language-adapter.ts`: emit `fileDescription`, cleaned `comment`, native `declarationText` for all TS/JS forms, `abstract_method_signature` as `SymbolKind.Method` (`DeclarationOccurrenceForm.Signature`), JSDoc `@returns`/`@throws` supplements, `Promise<T>` (`requiresUnwrap = true`) + `await` call-site flag, nullable stripping (`requiresUnwrap = false`), `throw new X`/`throw factory()` facts, and `let`/`var` reassignment checks; keep literal `surface: filePath`
      Approach: Tree-sitter AST extraction only (no regex re-scanning of parser-visible syntax); omit principal for `void`/`never`/`any`/`unknown`/primitives; omit throw facts for rethrown catch vars
      (Req: TypeScript and JavaScript symbol contracts and file descriptions)
- [x] 3.3 Implement symbol contracts and file descriptions in Python adapter
      `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts`: emit module docstring (skipping shebang/PEP 263), cleaned comments, `def`/`async def`/class/attribute native `declarationText` (no decorators/colon/initializers), docstring `Returns:`/`Raises:` supplements, `Coroutine`/`Awaitable`/`async def` (`requiresUnwrap = true`) + `await` flag, `Optional[T]`/`T | None` (`requiresUnwrap = false`), `raise X`/`raise X(...)`/`raise factory()` facts, reassignment checks
      Approach: keep `.pyi` sharing extensionless `surface`; omit principal for `None`/`Any`/`object`/primitives; omit throw facts for bare `raise` and rethrown `except` vars
      (Req: Python symbol contracts and file descriptions)
- [x] 3.4 Implement symbol contracts, `ReturnType` migration, and first non-error principal in Go adapter
      `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`: emit `// Package` doc, cleaned comments, native `declarationText` (receivers + multi/named results), migrate return types to `BindingSourceKind.ReturnType` via shared pipeline, emit first non-`error` principal (`requiresUnwrap = false`), emit call-initialized binding for `x, err := f()`, leave `throwsText`/`throwsSupplement` `undefined`
      Approach: ignore `panic`; omit principal when all results are `error`/`any`/`interface{}`/primitives/void
      (Req: Go symbol contracts and file descriptions)
- [x] 3.5 Implement symbol contracts and file descriptions in PHP adapter
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: emit header PHPDoc after `<?php`/`declare(...)`, cleaned comments, native `declarationText` (no attributes/bodies/initializers), PHPDoc `@return`/`@throws` supplements, namespace/import-qualified throws deduplication, `?T`/`T|null` (`requiresUnwrap = false`), `throw new X`/`throw $factory()` facts, `$var` reassignment checks
      Approach: omit principal for `void`/`never`/`mixed`/`object`/primitives; omit throw facts for rethrown catch vars
      (Req: PHP symbol contracts and file descriptions)

## 4. Shared resolution, return-driven typing & indexer pipeline

- [x] 4.1 Update `scoped-binding-environment.ts` for `RETURNS`, `THROWS`, and owner-based member lookup
      `packages/code-graph/src/domain/services/scoped-binding-environment.ts`: emit `RelationType.Returns` for `BindingSourceKind.ReturnType` (replacing `UsesType`), emit `RelationType.Throws` for `ThrowTypeFact` and `isDirectThrowOperand` constructions/factory calls (replacing `Constructs`), resolve member calls on return-typed receivers via `membersByOwnerLogicalId`
      Approach: drop self-relations (`source === target`); keep all logic 100% language-agnostic
      (Req: Scoped binding relation output, Return principal resolution and return-driven binding typing)
- [x] 4.2 Implement logical return-principal derivation and bounded depth-3 return-driven typing
      `packages/code-graph/src/application/use-cases/resolve-symbol-reference.ts`, `in-memory-index-session.ts`: resolve `ReturnPrincipalReferenceFact` → `returnPrincipalLogicalId`, derive logical principal using `DeclarationOccurrence.form` (`signature` precedence + unanimity), run bounded depth-3 intra-routine typing with unwrap check (`!requiresUnwrap || unwrappedAtCallSite`), record named `RETURN_INFERENCE_REASONS` in `resolution_steps`
      Approach: index `membersByOwnerLogicalId` in `InMemoryIndexSession`; anchor `resolution_steps` to file-mappable `fromId` (`local_binding` ID)
      (Req: Return principal resolution and return-driven binding typing)
- [x] 4.3 Add cross-file principal resolution pass and incremental closure support in `IndexCodeGraph`
      `packages/code-graph/src/application/use-cases/index-code-graph.ts`: hydrate persisted contracts/principals for unchanged files in Pass 1; run cross-file principal resolution pass before chunked relation building in Pass 2; update `collectAffectedFileClosure` to map symbol/local-binding `resolution_steps` back to caller files
      Approach: zero language branching or stub-specific logic in indexer; verify incremental indexing equals clean full rebuild
      (Req: Symbol contract indexing and cross-file principal resolution)

## 5. Traversal, hotspots, SDK summaries & CLI search

- [x] 5.1 Dedupe traversal relation sets and add shape-member-to-container propagation
      `packages/code-graph/src/domain/services/get-upstream.ts`, `get-downstream.ts`, `analyze-impact.ts`: import `SYMBOL_TRAVERSAL_RELATION_TYPES`; inside `dependents` BFS of `analyzeResolvedSymbolImpact` / `analyzeFilteredTraversalTargets`, climb from shape members (`SymbolKind.Property` under type containers; `SymbolKind.Method` with `DeclarationOccurrenceForm.Signature`) via `parentId` + sibling declarations of the container's `LogicalSymbol` (`ownerId`) at `depth + 1`
      Approach: exclude implemented methods and `SymbolKind.Variable` locals; batch symbol and declaration lookups per frontier
      (Req: Shared relation vocabulary and shape-member-to-container impact propagation)
- [x] 5.2 Update `computeHotspots` to count distinct risk-unit dependents
      `packages/code-graph/src/domain/services/compute-hotspots.ts`: call `store.getIncomingSymbolDependencies()`, deduplicate per target by `dependentLogicalId ?? dependentSymbolId`, mark cross-workspace if any row for that key is cross-workspace, count once
      Approach: keep existing scoring weights, hierarchy contributions, and output contract unchanged
      (Req: Distinct-dependent scoring across symbol-dependency relations)
- [x] 5.3 Introduce explicit SDK symbol summaries in `run-graph-search`, `run-graph-hotspots`, and `run-graph-impact`
      `packages/sdk/src/orchestration/_shared/graph-symbol-summary.ts` (new), `run-graph-search.ts`, `run-graph-hotspots.ts`, `run-graph-impact.ts`: add flat `declarationText?: string` to `runGraphSearch` summary; replace embedded `SymbolNode` in `runGraphHotspots` and all 3 symbol slots in `runGraphImpact` with `GraphSymbolSummary`
      Approach: keep summaries flat and TOON-friendly; never leak the other 6 contract fields
      (Req: Explicit symbol summary with declarationText, Explicit stable symbol summary)
- [x] 5.4 Surface `declarationText` in CLI `graph search`
      `packages/cli/src/commands/graph/search.ts`: display/serialize flat `declarationText` in `text`, `json`, and `toon` formats and update the CLI output schema documentation
      Approach: omit `declarationText` when `undefined`; keep existing filters and match tiers intact
      (Req: Declaration text in search output)

## 6. Automated tests, documentation & E2E verification

- [x] 6.1 Add unit tests for domain value objects, shared relation sets, and comment/doc helpers
      `packages/code-graph/test/domain/value-objects/{file-node,symbol-node,relation-type}.spec.ts`, `packages/code-graph/test/infrastructure/tree-sitter/comment-and-doc-helpers.spec.ts`
      Approach: cover `FileNode.description` (no `embedding`), `SymbolNode` contract fields, shared relation sets, 6-step file-description precedence, and column-aware cleaning preserving markdown lists (LF + CRLF)
- [x] 6.2 Add adapter contract tests for TypeScript, Python, Go, PHP, and cross-language conformance
      `packages/code-graph/test/infrastructure/tree-sitter/{typescript,python,go,php}-language-adapter.spec.ts`, `language-adapter-conformance.spec.ts`
      Approach: cover all language-specific scenarios in `verify.md` (`abstract_method_signature`, `.d.ts` literal surface, `.pyi` grouped surface, Go `ReturnType` + `x, err := f()` + `panic` ignored, PHP namespace throws dedup, reassignment, top-type omission, rethrown catch vars)
- [x] 6.3 Add store, SQLite v17, FTS, resolver, and incremental indexer tests
      `packages/code-graph/test/domain/ports/graph-store.contract.ts`, `packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts`, `packages/code-graph/test/application/use-cases/{resolve-symbol-reference,index-code-graph-incremental}.spec.ts`
      Approach: cover schema v17 + v16 recovery, deterministic `findSymbols` ordering, `getIncomingSymbolDependencies`, weighted `symbol_fts`, depth 1–3 vs depth 4, unwrap gating, overload mismatch, `throw factory()`, cross-chunk principals, and incremental == clean rebuild
- [x] 6.4 Add traversal, hotspots, SDK summary, and CLI search tests
      `packages/code-graph/test/domain/services/{traversal,compute-hotspots}.spec.ts`, `packages/sdk/test/orchestration/run-graph-{search,hotspots,impact}.spec.ts`, `packages/cli/test/commands/graph/search.spec.ts`
      Approach: cover `RETURNS`/`THROWS` impact recall, `SourceRange` → `SymbolNode` (including declaration-merged sibling) propagation, implemented method/local non-propagation, distinct-dependent hotspot counting, SDK summary isolation, and CLI `text`/`json`/`toon` output
- [x] 6.5 Update documentation pages and JSDoc
      `docs/code-graph/` (model, relations, `language-adapters.md`), `docs/cli/graph.md`, `docs/sdk/`
      Approach: document all new public fields, `RETURNS`/`THROWS`, shared relation sets, `declarationText` in `graph search`, and explicit SDK summaries per `default:_global/docs`
- [x] 6.6 Run full build, test suite, and E2E CLI verification
      Commands: `pnpm build`, `pnpm --filter @specd/code-graph --filter @specd/sdk --filter @specd/cli test`, `node packages/cli/dist/index.js graph index --force --format toon`, `graph search`, `graph impact --symbol SourceRange --direction dependents`, `graph hotspots`
      Approach: verify schema v17 indexing, `declarationText` in search, `SourceRange` reaching `SymbolNode`, and no contract field leakage in hotspots/impact

## 7. Post-verify compliance remediation (D1–D4)

- [x] 7.1 Fix Python `BindingSourceKind.ReturnType` to walk terminal type identifiers
      `packages/code-graph/src/infrastructure/tree-sitter/python-language-adapter.ts` (+ helpers if shared): for `Optional[Change]`, `Change | None`, generics — emit ReturnType facts targeting `Change` (same walk as return principals), never whole-annotation `targetName`
      Approach: mirror TS/Go identifier walk; add/adjust tests in `python-language-adapter.spec.ts`
      (Req: Python symbol contracts — ReturnType terminal walk; Scenario: Optional and union return annotations…)
- [x] 7.2 Fix PHP `BindingSourceKind.ReturnType` for `?T` and `T|null`
      `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`: emit ReturnType for terminal `Change` from `?Change` and `Change|null` (do not skip nullable; do not use whole-union string)
      Approach: align with principal unwrap path; tests in `php-language-adapter.spec.ts`
      (Req: PHP symbol contracts — ReturnType terminal walk; Scenario: Nullable and null-union…)
- [x] 7.3 Confirm `declarationText` never includes `export` / `export default` (TS + docs/examples already exclude)
      `typescript-language-adapter.ts` / existing tests: keep declarator-only extraction; no code change unless regression found
      Approach: tests already assert `export function helper()` → `function helper(): number`
      (Req: Symbol node declarationText excludes module export keywords)
- [x] 7.4 Close Medium coverage gaps from compliance report
      Add tests: `scoped-binding-environment.spec.ts` RETURNS/THROWS unit; `throw new` THROWS-replaces-CONSTRUCTS e2e; `getUpstream`/`getDownstream` RETURNS/THROWS recall; Python `await` unwrap + docstring-only supplement; Go CallInitialized suppressed on reassignment; TS `analyzeFile` `@fileoverview` → `fileDescription`
      Approach: Vitest Given/When/Then; reuse fixtures from contract suites
- [x] 7.5 Close Low coverage / evidence gaps from compliance report
      Adapter throws-dedup e2e; combined license-only header + first-decl doc; shebang/PEP263 skip; tuple-unpack CallInitialized negative; `Awaitable[Change]` / parameterized Coroutine principal; other Low items from `reports/20261130-140005`
      Approach: prefer extending existing `describe('symbol contracts')` blocks over new suites
- [x] 7.6 Re-run targeted tests + full verify readiness check
      Commands: `pnpm --filter @specd/code-graph test` (focused adapters + scoped-binding + traversal), then full package tests as in 6.6
      Approach: all High/Medium/Low remediation tasks green before `/specd-verify`

## 8. Full-verify compliance follow-up (report `reports/20261130-162242`)

- [x] 8.1 Align sqlite verify “Version 15 rejected after the bump” recreate target with schema 17
      `deltas/code-graph/sqlite-graph-store/verify.md.delta.yaml`: MODIFY scenario so `graph index` recreates as version **17** (not 16)
      Approach: design-pass only; impl already recreates at `SQLITE_SCHEMA_VERSION`
      (Req: Reference schema upgrade / Symbol contract schema v17)
- [x] 8.2 Align traversal sibling relation enumerations with `SYMBOL_TRAVERSAL_RELATION_TYPES`
      `deltas/code-graph/traversal/spec.md.delta.yaml`: MODIFY “Static type dependency impact” and “Logical-target impact aggregation” to include `RETURNS`/`THROWS` (or cite the shared constant)
      Approach: design-pass only; domain services already import the shared constant
      (Req: Shared relation vocabulary… / Static type dependency impact / Logical-target impact aggregation)
- [x] 8.3 Extend `getIncomingSymbolDependencies` contract coverage to all five dependency relation types
      `packages/code-graph/test/domain/ports/graph-store.contract.ts`: assert one incoming row each for `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS` with dependent identity fields
      Approach: extend existing RETURNS/THROWS case; keep logical + physical-only coverage
      (Scenario: getIncomingSymbolDependencies returns dependent identity across all five dependency relation types)
- [x] 8.4 Cover RETURNS/THROWS endpoint validation against a `public_bindings` target
      `packages/code-graph/test/domain/ports/graph-store.contract.ts` and/or `sqlite-graph-store.spec.ts`: persist `RETURNS`/`THROWS` to a public-binding endpoint and round-trip/read without rejection
      Approach: reuse existing public-binding fixtures; mirror CALLS endpoint rules
      (Req: RETURNS/THROWS follow symbol-dependency endpoint validation)
- [x] 8.5 Close remaining Low soft-coverage items from full-verify audit (optional but in-scope for Both)
      Soft items: explicit `export default` → declarator-only `declarationText`; Go `interface{}` top-type principal omit in conformance; CLI help enumerates `declarationText` if still missing
      Approach: prefer extending existing `symbol contracts` / CLI search tests; skip maintainability-only items (unused helper, terminology soft-drift)
- [x] 8.6 Re-run targeted store/contract tests + `/specd-verify` readiness
      Commands: `pnpm --filter @specd/code-graph exec vitest run test/domain/ports test/infrastructure/sqlite`, then `/specd-verify code-graph-symbol-contracts`
      Approach: 8.1–8.5 green before verify; Medium spec drift already closed in design

## 9. Full-verify residual Medium — stale schema-15 verify (report `reports/20261130-171727`)

- [x] 9.1 Remove contradictory “Version 15 opens without rebuild” scenario
      `deltas/code-graph/sqlite-graph-store/verify.md.delta.yaml`: `op: removed` for that scenario
      Approach: design-pass; contradicts ≠17 rejection + “Version 15 rejected after the bump”
      (Req: Reference schema upgrade)
- [x] 9.2 Align “Unsupported schema versions are incompatible” with live schema 17
      Same verify delta: MODIFY GIVEN/THEN so any `meta.schemaVersion` other than 17 fails with public `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE` (no rows read; no ALTER)
      Approach: design-pass; drop “older than 14 / newer than 15 / beside schema 15” framing
- [x] 9.3 Retarget “SQLite schema 14 rebuilds safely as 15” → as 17
      Same verify delta: `rename` + MODIFY so indexing opens schema **17** after public recovery rejection on read
      Approach: design-pass; mirror recreate-as-17 narrative
- [x] 9.4 Align “Version 15 database missing a required column is recreated” with public ≠17 recovery
      Same verify delta: MODIFY open failure to `GraphStorageRecoveryRequiredError` + recreate as version **17**
      Approach: design-pass; column-missing detail remains diagnostic context only
- [x] 9.5 Confirm sqlite reject/recreate tests still match merged verify; re-verify readiness
      Commands: `pnpm --filter @specd/code-graph exec vitest run test/infrastructure/sqlite/sqlite-graph-store.spec.ts -t "schema|rejects|recreates"`, then `/specd-verify code-graph-symbol-contracts`
      Approach: no behavioural code change expected; only assert test titles/assertions still align with public recovery + v17 recreate
      (Req: Reference schema upgrade / Symbol contract schema v17)
