# Partial Audit: Full-verify recheck after Both remediation

**Change:** `code-graph-symbol-contracts`  
**Mode:** change compliance (recheck after design+implement §8)  
**Date:** 2026-11-30  
**Prior report:** `reports/20261130-162242`

## Prior Medium findings

| Finding                                              | Status       | Evidence                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sqlite verify “Version 15 rejected…” recreate as v16 | **RESOLVED** | Merged THEN: recreates as version **17**. Impl: `SQLITE_SCHEMA_VERSION = 17`; test rejects 16 and recreates as 17.                                                                                                                                                            |
| traversal sibling enumerations omit RETURNS/THROWS   | **RESOLVED** | Merged Static type dependency impact lists CALLS/CONSTRUCTS/USES_TYPE/**RETURNS**/**THROWS**; Logical-target aggregation cites `SYMBOL_TRAVERSAL_RELATION_TYPES` including RETURNS/THROWS. Impl: `analyze-impact` / `get-upstream` / `get-downstream` import shared constant. |

## Prior Low findings (Both implement pass)

| Finding                                   | Status       | Evidence                                                                                              |
| ----------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------- |
| getIncoming five-type coverage            | **RESOLVED** | `graph-store.contract.ts` — `returns dependent identity across all five dependency relation types`    |
| RETURNS/THROWS → public_bindings endpoint | **RESOLVED** | `graph-store.contract.ts` — `persists RETURNS and THROWS relations targeting a public_bindings entry` |
| export default declarationText            | **RESOLVED** | TS adapter test — omits `export default`                                                              |
| Go `interface{}` top-type omit            | **RESOLVED** | conformance top-type test includes Go                                                                 |
| CLI help enumerates declarationText       | **RESOLVED** | `graph-search.spec.ts` help schema assertion + search.ts help text                                    |

## Remaining Low / info (non-blocking)

Maintainability/terminology items from prior audit intentionally skipped per tasks §8.5 (unused helper, “caller” field naming soft-drift). No Critical/High/Medium open.

## Counts

- Critical/High: 0
- Medium: 0 (2 prior → resolved)
- Low open: 0 in-scope; soft maintainability left dismissed
