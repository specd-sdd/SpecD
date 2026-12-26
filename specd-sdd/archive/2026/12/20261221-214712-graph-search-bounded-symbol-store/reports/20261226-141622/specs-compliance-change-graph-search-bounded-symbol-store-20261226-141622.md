# Spec compliance: graph-search-bounded-symbol-store (20261226-141622)

**Result:** conforms. Findings: 0 high, 0 medium, 1 low, 3 info (plus F6 carried over).

## Detailed findings

# Partial: search (delta since audit 20261226-134003)

Mode: full verification; compliance audit is a delta on top of audit 20261226-134003, done inline without subagents. Scope: the five change specs.

## Implementation status (added or rewritten since 134003)

| Requirement                                                                                                                        | Evidence                                                                                                             | Status   |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| graph-store: no content read or snippet built for discarded rows                                                                   | `searchSpecs`/`searchDocuments` rank on ids, `hydrateSearchRows` reads retained rows only                            | conforms |
| sqlite-graph-store: ranking statement selects no `content`, calls no `snippet()`                                                   | ranking SQL; `sqlite-search-bounds.spec.ts`                                                                          | conforms |
| sqlite-graph-store: chunked follow-up reads with same `MATCH`; empty snippet for identity-only; no follow-up when nothing retained | `hydrateSearchRows`; bounds tests                                                                                    | conforms |
| graph-store: ties ordered by unique key                                                                                            | `s.id` / `s.spec_id` / `d.path` final keys; symbol tie covered by `graph-store.contract.ts` (limit 1 and sorted ids) | conforms |
| composition: `SymbolSearchHit` public                                                                                              | `public.ts`, `index.ts`, `dist/public.d.ts`                                                                          | conforms |
| composition: preview preferences independent                                                                                       | `sqlite-search-preview-options.spec.ts`                                                                              | conforms |

`searchSpecs` and `searchDocuments` were rewritten after 134003. Their unchanged scenarios (ranking, filters, snippets) rely on the passing suites, not on scenario-by-scenario tracing. Other unchanged scenarios likewise were not traced one by one.

## Previous findings

- F1 closed. F2 closed. F3 closed. F5 closed (spec wording `kinds`).
- F4 (lone CR exception scoped to cli:graph-search): kept by decision.
- F6 (CLI CRLF/toon coverage): info, unchanged.

## Open findings

- N1 low, test gap: no tie-break test for specs (`specId`) or documents (path). Reported open by audit 094430, not listed by 134003.
- N2 info: spec/document ranking and follow-up reads are separate autocommit statements. A write from another connection between them could drop a row or leave an empty snippet. Not reproduced; index locking not analysed.
- N3 info: follow-up chunking above the SQLite parameter limit has no spec/document test.
- N4 info: new test names do not use the Given/When/Then form of default:\_global/testing.

## Checks

- The verifying post-hook had nothing to run.
- Implementing post-hooks on the current source tree: tests (25 turbo tasks, code-graph 2155/2155), lint and typecheck (26/26) passed.
- Real-graph comparison: `graph search SearchCodeGraph --symbols --limit 2` returned the same spec and document rows, order and lines before and after the change. Scores and snippets were not compared.

## Limits

- Change-spec merged diffs (spec and verify) were read. In the recompiled context, project directives, global contracts and the dependency catalogue were read; full change-spec bodies were not re-read.
- Dependency specs were seen only as summaries.
