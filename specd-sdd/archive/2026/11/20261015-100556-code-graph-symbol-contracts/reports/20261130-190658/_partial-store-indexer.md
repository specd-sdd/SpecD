# Partial compliance recheck — store / indexer / symbol-model

| Field          | Value                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Change         | `code-graph-symbol-contracts`                                                                              |
| Report         | `reports/20261130-190658`                                                                                  |
| Mode           | read-only recheck of residual Medium from `reports/20261130-171727`                                        |
| Assigned specs | `code-graph:sqlite-graph-store`, `code-graph:graph-store`, `code-graph:indexer`, `code-graph:symbol-model` |
| Method         | `changes spec-preview … --artifact verify` + implementation/test evidence; no code/spec edits              |
| Overall        | **PASS** — prior residual Medium cleared; no new Critical/High/Medium/Low findings                         |

## Prior residual — remediation status

| Prior (`171727`)                                                                                                        | Severity                | Status       | Evidence                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Historical sqlite verify scenarios treating schema **15** as openable / rebuild target (`stale-v15-openable-scenarios`) | Medium `spec-ambiguity` | **RESOLVED** | Merged verify no longer contains contradictory openable-v15 scenarios; rejection + recreate narrative is authoritative at **17** |

## Focus confirmations (`code-graph:sqlite-graph-store` merged verify)

Source: `node packages/cli/dist/index.js changes spec-preview code-graph-symbol-contracts code-graph:sqlite-graph-store --artifact verify --format text`

| #   | Claim                                                                                                                  | Result   | Evidence                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | NO scenario titled **“Version 15 opens without rebuild”**                                                              | **PASS** | Zero matches for `opens without rebuild` / `rebuilds safely as 15` / `newer than 15` in merged verify                                                                                    |
| 2   | **“Unsupported schema versions are incompatible”** = any value other than **17** → `GraphStorageRecoveryRequiredError` | **PASS** | GIVEN `meta.schemaVersion` is any value other than 17; THEN public error `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; no rows read; no `ALTER TABLE`                     |
| 3   | **“SQLite schema 14 rebuilds safely as 17”**                                                                           | **PASS** | GIVEN schema 14 / expect 17; read → recovery error without empty recreation; index rotates epoch and opens schema **17**; no in-place `ALTER TABLE`                                      |
| 4   | Missing-column v15 → public recovery + recreate as **17**                                                              | **PASS** | Scenario **“Version 15 database missing a required column is recreated”**: open → `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; `graph index` recreates as version **17** |
| 5   | Tests reject 10–16; recreate 14/15/16 → **17** with `GRAPH_STORAGE_RECOVERY_REQUIRED`                                  | **PASS** | See test matrix below                                                                                                                                                                    |

### Related scenarios still present (not contradictory)

These keep “schema 15” in titles but describe **column/payload shape**, not openable-as-current behaviour. They do **not** revive the prior Medium:

- “Version 15 persists occurrence form and project-relative paths”
- “Worker row uses schema 15 declaration columns”
- “Version 15 persists local binding source ranges”
- “SQLite batches reverse coverage…” (WHEN bulk schema 15 generation…)
- “Version 15 database is rejected after the bump” → recreate as **17** (aligned)

Also present: “Schema v17 persists contract columns… and rejects v16 stores” under “Symbol contract schema v17 and weighted FTS”.

## Implementation + test matrix

| Claim                              | Evidence                                                                                                                                                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current schema constant            | `packages/code-graph/src/infrastructure/sqlite/schema.ts:1` — `SQLITE_SCHEMA_VERSION = 17`; test asserts `toBe(17)` at `sqlite-graph-store.spec.ts:1690`                                                                                 |
| Reject ≠17 without mutate          | `sqlite-graph-store.spec.ts:1752–1789` — `it.each(['10'..'16'])` open → `GraphStorageRecoveryRequiredError` / `GRAPH_STORAGE_RECOVERY_REQUIRED` / `SCHEMA_INCOMPATIBLE`; table shape + meta version unchanged                            |
| Recreate 14/15/16 → 17             | `sqlite-graph-store.spec.ts:1896–1961` — `it.each(['14','15','16'])` reject with recovery code; `recreate()` + open → meta `17`, `files.description` present, no `embedding`, seven symbol contract columns; storage epoch rotated       |
| Missing required column → recovery | `sqlite-graph-store.spec.ts:1584–1607` — same-version DB with dropped required column → `GraphStorageRecoveryRequiredError` / `SCHEMA_INCOMPATIBLE`; `recreate()` then open succeeds (covers public recovery path paired with verify #4) |
| Current 17 reopen                  | `sqlite-graph-store.spec.ts:1792+` — reopens schema 17 without rebuilding stored member rows                                                                                                                                             |

## Spot-check — `code-graph:graph-store` (prior Low §8)

| Claim                                     | Spec (merged verify)                                                                                                                                              | Test                                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Five-type `getIncomingSymbolDependencies` | Scenario **“getIncomingSymbolDependencies returns dependent identity across all five dependency relation types”** — CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS | `packages/code-graph/test/domain/ports/graph-store.contract.ts:1554` — asserts length 5 across all five types |
| RETURNS/THROWS → `public_bindings`        | Scenario **“RETURNS and THROWS follow symbol-dependency endpoint validation”** — targets indexed symbol or `public_bindings` entry                                | `graph-store.contract.ts:1617` — `persists RETURNS and THROWS relations targeting a public_bindings entry`    |

## Assigned-spec note (indexer / symbol-model)

No new deltas re-audited beyond the residual Medium scope and the graph-store spot-check. Prior `171727` pass for indexer/symbol-model remediations was not reopened; nothing in the corrected sqlite verify history contradicts those contracts.

## Findings

**None.** Prior Medium `spec-ambiguity` (`stale-v15-openable-scenarios`) is cleared. No change-violation, coverage-gap, possible-regression, baseline-debt, or scope-unknown recorded for this partial.

## Counts

| Severity | Count                             |
| -------- | --------------------------------- |
| Critical | 0                                 |
| High     | 0                                 |
| Medium   | 0 (prior residual → **RESOLVED**) |
| Low      | 0                                 |

| Category            | Count |
| ------------------- | ----- |
| change-violation    | 0     |
| coverage-gap        | 0     |
| spec-ambiguity      | 0     |
| possible-regression | 0     |
| baseline-debt       | 0     |
| scope-unknown       | 0     |

## Result

Store/indexer partial recheck **PASS**. Historical sqlite verify no longer treats schema 15 as openable or as the rebuild target; unsupported versions are ≠17; schema 14 rebuilds as 17; missing-column recovery is public + recreate-as-17; tests reject 10–16 and recreate 14/15/16 → 17 with `GRAPH_STORAGE_RECOVERY_REQUIRED`. Graph-store five-type getIncoming + RETURNS/THROWS→`public_bindings` remain present.
