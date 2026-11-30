# Partial compliance audit — store / indexer

| Field          | Value                                                                           |
| -------------- | ------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                   |
| State          | verifying                                                                       |
| Assigned specs | `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer` |
| Graph          | fresh (`stale: false`, indexed `70f4976c9`)                                     |
| Mode           | read-only; delta-first; graph-first                                             |
| Overall        | **PASS** (implementation satisfies focused contracts; exceptions below)         |

## Focus verdicts

| #   | Focus                                                                                               | Verdict                                |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | Schema v17: `SQLITE_SCHEMA_VERSION=17`; contract columns; no `files.embedding`; reject v16          | **PASS**                               |
| 2   | Round-trip file `description` + seven symbol contract fields                                        | **PASS**                               |
| 3   | `RETURNS`/`THROWS` endpoint validation; `getIncomingSymbolDependencies` all five types              | **PASS** (impl); partial test coverage |
| 4   | FTS: declaration > supplement; exact name > signature; file description excluded from symbol search | **PASS**                               |
| 5   | Incremental reindex after return-contract change == clean rebuild; Pass 2 order independence        | **PASS**                               |

## Scope (changed contracts)

From `changes spec-preview` deltas:

- **graph-store**: persist/round-trip `FileNode.description` + seven `SymbolNode` contract fields; no embedding; `RETURNS`/`THROWS` in callers/callees + endpoint rules; `getIncomingSymbolDependencies`; contract-aware FTS ranking; deterministic `findSymbols({ filePath })` order.
- **sqlite-graph-store**: schema **17**; DDL for description / seven contract columns / no embedding; shared `SYMBOL_DEPENDENCY_RELATION_TYPES`; weighted `symbol_fts`; reject ≠17 via `GRAPH_STORAGE_RECOVERY_REQUIRED`.
- **indexer**: language-neutral Pass 1 hydrate + Pass 2 principal resolution before chunked relations; incremental closure via `SYMBOL_DEPENDENCY_RELATION_TYPES` + `resolution_steps` ≡ clean rebuild.

## Implementation mapping

| Surface                 | Location                                                                                            | Role                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Schema constant + DDL   | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1–195`                                     | `SQLITE_SCHEMA_VERSION = 17`; `files.description`; seven `symbols` contract cols; no `embedding`; `symbol_fts` columns   |
| Shared dependency vocab | `packages/code-graph/src/domain/value-objects/relation-type.ts:27–33`                               | `CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS`                                                                          |
| Endpoint validation     | `packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:4890–4905`                  | `RETURNS`/`THROWS` same as `CALLS`/`CONSTRUCTS`/`USES_TYPE` (symbol → symbol\|public_bindings)                           |
| Incoming deps query     | `…/sqlite-graph-database.ts:1109–1161`; port `…/graph-store.ts:886–893`                             | Join over `SYMBOL_DEPENDENCY_RELATION_TYPES`; row shape matches spec                                                     |
| Persist / hydrate       | `…/sqlite-graph-database.ts:2869–2924` (files), `3037–3097` (symbols), `3984–4038` (`mapSymbolRow`) | All seven fields + description                                                                                           |
| `findSymbols` order     | `…/sqlite-graph-database.ts:~1496`                                                                  | `ORDER BY line ASC, column_number ASC, id ASC` when file-filtered                                                        |
| Weighted FTS + tiers    | `…/sqlite-graph-database.ts:1594–1666`, `3692–3769`                                                 | `bm25(..., 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)`; `ORDER BY identity_tier …, text_score`; file description not in `symbol_fts` |
| Affected-file closure   | `…/sqlite-graph-database.ts:975–1008`; indexer `index-code-graph.ts:2555–2621`                      | Dependency types include `RETURNS`/`THROWS`; resolution_steps reverse walk                                               |
| Pass 2 principals       | `index-code-graph.ts:1607–1799`                                                                     | Imports across chunks → principal pass → then chunked relations                                                          |

## Test evidence

| Scenario intent                                     | Test                                                                                                          | Coverage                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Schema v17 + no embedding + reject v16              | `sqlite-graph-store.spec.ts` (`declares sqlite schema…`, `rejects schema version %s`, `persists schema v17…`) | covered                                                                                      |
| Round-trip description + 7 fields; order            | `graph-store.contract.ts` (`round-trips…`, `orders findSymbols…`)                                             | covered (via `getFile`/`getSymbol`/`bulkLoad`; batch APIs share mapper)                      |
| Incoming deps + RETURNS/THROWS                      | `graph-store.contract.ts` (`includes RETURNS and THROWS dependents…`)                                         | **partial** — RETURNS/THROWS + logical/physical; not CALLS/CONSTRUCTS/USES_TYPE in same case |
| Weighted FTS + name tier + no description pollution | `sqlite-graph-store.spec.ts` (`ranks declarationText above supplements…`)                                     | covered                                                                                      |
| Cross-chunk principals; incremental ≡ rebuild       | `index-code-graph-incremental.spec.ts` (`resolves cross-chunk…`, `Given a return-contract change…`)           | covered                                                                                      |

## Findings

### 1. `spec-ambiguity` — medium

**issue-key:** `specs/code-graph/sqlite-graph-store/verify.md#version-15-rejected:stale-recreate-as-16`

**Target:** sqlite-graph-store — Requirement “Reference schema upgrade” / Scenario “Version 15 database is rejected after the bump” (merged preview still asserts recreate as **version 16**), while Requirement “Symbol contract schema v17…” and `SQLITE_SCHEMA_VERSION` require **17**.

**Reason:** This change’s delta bumped the live schema to 17 and added a v17 verify scenario, but left the adjacent v15-rejection scenario’s recreate target at 16. Implementation correctly opens as 17 / recreates as 17. Specs conflict; not an implementation defect.

**Evidence:**

- `spec::code-graph:sqlite-graph-store/verify (merged)::Version 15… recreates … as version 16`
- `spec::code-graph:sqlite-graph-store/spec (merged)::reference schema MUST be 17`
- `implementation::packages/code-graph/src/infrastructure/sqlite/schema.ts:1::SQLITE_SCHEMA_VERSION = 17`
- `test::packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts:1690,1752–1770::expects 17; rejects 16`

**Recommendation:** Update the stale verify scenario’s recreate clause to version **17** (and optionally refresh older 14→15 narratives in a follow-up).

### 2. `coverage-gap` — low

**issue-key:** `coverage:code-graph:graph-store:getIncomingSymbolDependencies:all-five-types`

**Target:** graph-store — Scenario “getIncomingSymbolDependencies returns dependent identity across all five dependency relation types”.

**Reason:** Implementation queries `SYMBOL_DEPENDENCY_RELATION_TYPES` (all five). Contract test only inserts/asserts `RETURNS`/`THROWS` (plus logical vs physical-only). `CALLS`/`CONSTRUCTS`/`USES_TYPE` are not asserted on this API in the changed scenario suite.

**Evidence:**

- `implementation::packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:1109–1147`
- `test::packages/code-graph/test/domain/ports/graph-store.contract.ts:1422–1551`
- `spec::code-graph:graph-store/verify::all five dependency relation types`

**Recommendation:** Extend the contract test with one incoming relation of each of the five types.

### 3. `coverage-gap` — low

**issue-key:** `coverage:code-graph:graph-store:RETURNS-THROWS:public-bindings-endpoint`

**Target:** graph-store — Scenario “RETURNS and THROWS follow symbol-dependency endpoint validation”.

**Reason:** `relationEndpointsExist` accepts symbol or `public_bindings` targets for `RETURNS`/`THROWS`. Observed tests persist symbol→symbol `RETURNS`/`THROWS`; no dedicated case targets a `public_bindings` id for those types.

**Evidence:**

- `implementation::packages/code-graph/src/infrastructure/sqlite/sqlite-graph-database.ts:4897–4905`
- `test::packages/code-graph/test/domain/ports/graph-store.contract.ts:1478–1494`
- `spec::code-graph:graph-store/verify::indexed symbol or public_bindings entry`

**Recommendation:** Add one `RETURNS`/`THROWS` insert whose target is a `public_bindings` id.

## Coherence notes (no extra findings)

- Indexer Pass 2 resolves principals before chunked relation building; `chunkBytes: 1` test confirms order independence.
- `findDirectlyAffectedFiles` and FTS rebuild stay aligned with shared dependency vocab and contract columns.
- No residual `getSymbolCallers` or `FileNode.embedding` in store/domain sources.
- Tasks.md bm25 weight list omits the leading `0.0` for UNINDEXED `id`; runtime `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)` matches the weighted-column requirement (`search_text` > `declaration_text` > comment/supplements).

## Checked-without-exception (summary)

Schema v17 DDL/open/reject-v16; description + seven-field persist/hydrate; deterministic filePath symbol order; shared dependency endpoint rules for `RETURNS`/`THROWS`; identity-before-bm25 FTS ranking and description isolation; Pass 2 principal-before-relations; incremental return-contract reindex ≡ clean rebuild.

## Counts

| Metric              | Value |
| ------------------- | ----- |
| Specs audited       | 3     |
| Focus areas         | 5     |
| change-violation    | 0     |
| coverage-gap        | 2     |
| spec-ambiguity      | 1     |
| possible-regression | 0     |
| baseline-debt       | 0     |
| scope-unknown       | 0     |

## Result

**PASS** — store/indexer implementation matches the change’s focused contracts. Ship blockers: none for implementation. Follow-ups: fix stale “recreate as 16” verify clause; tighten getIncoming / public_bindings endpoint tests.
