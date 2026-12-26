---
'@specd/specd': patch
---

20261226 - code-graph-bounded-resolution-normalization: Bounded file-selector normalization concurrency in CodeGraphProviderImpl.normalizeResolutionInputs using mapWithConcurrency (RESOLUTION_NORMALIZATION_CONCURRENCY = 16) over deduplicated unique filePath values. Previously, batches spanning 128 or more unique project-relative files (such as changes implementation list with 209+ linked symbols) fanned out 256+ simultaneous SQLite worker RPCs and failed with StoreOverloadError. Peak in-flight store operations are now capped at 32 while preserving input ordering, selector deduplication, and workspace disambiguation semantics, covered by unit and default SQLite integration tests.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:composition`
