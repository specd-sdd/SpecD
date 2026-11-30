# Partial Audit: Post-verify remediation recheck

**Change:** `code-graph-symbol-contracts`  
**Mode:** change compliance (focused recheck of prior audit findings D1–D4)  
**Date:** 2026-11-30

## Prior findings status

| ID  | Finding                                                                                  | Status       | Evidence                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `declarationText` must not include `export` / `export default`; export via PublicBinding | **RESOLVED** | Merged symbol-model + TS adapter specs require declarator-only. Impl: TS `extractDeclarationText` on declarator node. Tests: `native declarationText is emitted` → `function helper(): number` from `export function helper`. Outline exploration MUST DO documents PublicBinding consumer path. Zero `export function` leftovers in merged symbol-model spec. |
| D2  | Py/PHP ReturnType must walk to terminal type                                             | **RESOLVED** | `collectPythonTypeReferenceNames` + `collectPhpReturnTypeReferenceNames`. Tests: Optional/union → Change; `?Change`/`Change\|null` → Change.                                                                                                                                                                                                                   |
| D3  | Comment scenario cleaned (no `/** */`)                                                   | **RESOLVED** | Merged verify THEN = `'Computes the hash.'`. Adapter tests expect `'Greets.'`.                                                                                                                                                                                                                                                                                 |
| D4  | Schema v17 / no `files.embedding`                                                        | **RESOLVED** | `SQLITE_SCHEMA_VERSION = 17`; sqlite tests persist v17 columns, omit embedding, reject v16.                                                                                                                                                                                                                                                                    |

## Scenario verification (this cycle)

- code-graph suites covering change surface: **1316** + **448** + targeted adapter/sqlite tests — all green
- SDK orchestration: **34** passed
- CLI `graph-search.spec.ts`: **23** passed
- Explore mapping of all delta scenarios: **all PASS** (no FAILs)

## Discrepancies

None identified in remediation scope. VO unit test that stores a raw `/** Greets. */` string when provided is storage-layer fidelity (caller supplies cleaned text); not a contradiction with extraction cleaning.

## Counts

- Requirements rechecked: 4 prior High/Medium findings → 4 resolved
- New discrepancies: 0
- Warnings: 0
