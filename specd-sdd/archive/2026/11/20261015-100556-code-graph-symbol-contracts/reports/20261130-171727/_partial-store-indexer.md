# Partial compliance re-audit — store / indexer / symbol-model

| Field          | Value                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                                               |
| Report         | `reports/20261130-171727`                                                                                   |
| Mode           | read-only re-audit after Medium remediation + Low §8 test gaps                                              |
| Assigned specs | `code-graph:graph-store`, `code-graph:sqlite-graph-store`, `code-graph:indexer`, `code-graph:symbol-model`  |
| Method         | `changes spec-preview` (merged) + graph/file evidence; no code/spec edits                                   |
| Overall        | **PASS** for remediations under test; one residual Medium `spec-ambiguity` remains in sqlite verify history |

## Prior findings — remediation status

| Prior                                                | Severity | Status       | Evidence                                                                                                     |
| ---------------------------------------------------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| sqlite verify “Version 15 rejected…” recreate as v16 | Medium   | **RESOLVED** | Merged THEN: recreates as version **17**. `SQLITE_SCHEMA_VERSION = 17`. Test rejects 16 and recreates as 17. |
| getIncoming five-type coverage                       | Low (§8) | **RESOLVED** | `graph-store.contract.ts` — `returns dependent identity across all five dependency relation types`           |
| RETURNS/THROWS → `public_bindings` endpoint          | Low (§8) | **RESOLVED** | `graph-store.contract.ts` — `persists RETURNS and THROWS relations targeting a public_bindings entry`        |

## Focus checks

### 1. Schema v17 + reject 16→17 — PASS

| Claim                         | Evidence                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merged verify recreate target | `code-graph:sqlite-graph-store` verify — Scenario “Version 15 database is rejected after the bump” → `graph index` recreates as version **17**             |
| Requirement                   | Reference schema upgrade: MUST be **17**; opening v16+ older → `GRAPH_STORAGE_RECOVERY_REQUIRED`; inserts use version **17** columns                       |
| Constant                      | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1` — `SQLITE_SCHEMA_VERSION = 17`                                                                 |
| Reject matrix                 | `sqlite-graph-store.spec.ts:1752–1785` — `it.each(['10'..'16'])` rejects without altering tables                                                           |
| 16→17 recreate                | `sqlite-graph-store.spec.ts:1892–1955` — rejects schema 16; `recreate()` + open → meta `17`, `description` present, no `embedding`, seven contract columns |

### 2. graph-store getIncoming + RETURNS/THROWS endpoints — PASS

| Claim            | Evidence                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spec             | Merged graph-store: five-type `getIncomingSymbolDependencies`; RETURNS/THROWS share endpoint rules with symbol or `public_bindings` target                                |
| Impl             | `sqlite-graph-database.ts:1109+` (`getIncomingSymbolDependencies`); `relationEndpointsExist` folds `Returns`/`Throws` with `Calls`/`Constructs`/`UsesType` (`:4897–4905`) |
| Five types       | `graph-store.contract.ts:1554–1615` — CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS → length 5                                                                            |
| public_bindings  | `graph-store.contract.ts:1617–1728` — `addRelations` RETURNS/THROWS with `target: binding.id`; outgoing + stats assert persist                                            |
| Logical/physical | `graph-store.contract.ts:1422–1552` — RETURNS/THROWS with `dependentLogicalId` when declared; physical-only undefined                                                     |

### 3. Round-trip / FTS / indexer / symbol-model — PASS (no new gaps)

| Area             | Evidence                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract persist | Domain: `file-node.ts` `description` (no embedding); `symbol-node.ts` seven contract fields. Tests: `file-node.spec.ts:31+`, `symbol-node.spec.ts` contract fields; store contract round-trip + `sqlite-graph-store.spec.ts` DDL assertions |
| Weighted FTS     | `sqlite-graph-database.ts:1616` — `bm25(symbol_fts, 0.0, 10.0, 5.0, 2.0, 2.0, 2.0)`; verify scenarios for declaration > supplement + description isolation covered in sqlite tests                                                          |
| Shared vocab     | `relation-type.ts:27+` — `SYMBOL_DEPENDENCY_RELATION_TYPES` = five types; `relation-type.spec.ts` frozen equality                                                                                                                           |
| Indexer          | Merged “Symbol contract indexing…”; tests `index-code-graph-incremental.spec.ts:425` cross-chunk principals, `:486` return-contract incremental ≡ rebuild                                                                                   |
| getCallers prose | Merged graph-store now lists RETURNS/THROWS on getCallers/getCallees (prior Medium prose understatement remediated)                                                                                                                         |

## Findings

### 1. `spec-ambiguity` — medium (residual)

**issue-key:** `specs/code-graph/sqlite-graph-store/verify.md#reference-schema-upgrade:stale-v15-openable-scenarios`

**Target:** `code-graph:sqlite-graph-store` — Requirement “Reference schema upgrade” verify scenarios that still describe schema **15** as the live openable revision.

**Reason:** Requirements and the remediations correctly require current schema **17** and reject ≠17 (including the fixed “Version 15 … rejected after the bump → recreate as 17”). Adjacent historical verify scenarios still assert current runtime behaviour that contradicts that contract:

- “Version 15 opens without rebuild” (open read must succeed / no recreate)
- “Unsupported schema versions are incompatible” (window framed as older than 14 or newer than **15**; “no rows beside schema 15”)
- “SQLite schema 14 rebuilds safely as **15**”

Implementation and the v17 scenarios follow the bumped contract. Merged verify still contains mutually exclusive expected outcomes for a v15 meta row. Incomplete delta cleanup of historical scenarios — not an implementation defect.

**Evidence:**

- `spec::code-graph:sqlite-graph-store/verify (merged)::Version 15 opens without rebuild`
- `spec::code-graph:sqlite-graph-store/verify (merged)::Unsupported schema versions… newer than 15`
- `spec::code-graph:sqlite-graph-store/verify (merged)::SQLite schema 14 rebuilds safely as 15`
- `spec::code-graph:sqlite-graph-store (merged)::reference schema MUST be 17; Version 15 rejected → recreate as 17`
- `implementation::packages/code-graph/src/infrastructure/sqlite/schema.ts:1::SQLITE_SCHEMA_VERSION = 17`
- `test::packages/code-graph/test/infrastructure/sqlite/sqlite-graph-store.spec.ts:1752,1892::rejects 15/16; recreates as 17`

**Recommendation:** MODIFY or REMOVE the stale “opens without rebuild” / “rebuilds as 15” / “newer than 15” scenarios so only the v17 rejection+recreate narrative remains authoritative (retain column-shape history only as non-behavioural notes if needed).

## Coherence (no extra findings)

- Endpoint validation, incoming-deps query, affected-file closure, and traversal share `SYMBOL_DEPENDENCY_RELATION_TYPES`.
- Indexer Pass 2 principal-before-relations remains covered by cross-chunk + incremental equivalence tests.
- No residual `FileNode.embedding` or `getSymbolCallers` in store/domain sources checked for this batch.

## Counts

| Metric              | Value                                      |
| ------------------- | ------------------------------------------ |
| Specs audited       | 4                                          |
| change-violation    | 0                                          |
| coverage-gap        | 0 (prior 2 Low → resolved)                 |
| spec-ambiguity      | 1 Medium (residual historical verify)      |
| possible-regression | 0                                          |
| baseline-debt       | 0                                          |
| scope-unknown       | 0                                          |
| Critical / High     | 0                                          |
| Medium open         | 1 (prior Medium recreate-as-16 → resolved) |
| Low open            | 0                                          |

## Result

Remediation of the prior Medium (recreate as **17**) and Low §8 tests (five-type getIncoming + RETURNS/THROWS→`public_bindings`) is **verified clean**. Implementation of assigned store/indexer/symbol-model contracts matches the change. One residual Medium `spec-ambiguity` remains: historical sqlite verify scenarios still claim schema 15 is openable / rebuild target.
