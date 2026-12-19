---
'@specd/specd': minor
---

20261219 - code-graph-coverage-resolution-optimization: Optimizes code-graph implementation coverage resolution by introducing a backend-neutral SymbolReferenceReader port with shared canonical fact normalization, indexed single-pass batch resolution in ResolveSymbolReference, and deduplicated bounded batches in projectSpecCoverage. Adds a committed-reader fast path for spec-only incremental indexing alongside atomic scoped coverage replacement in SQLite bulk sessions, eliminating full reference-fact hydration and redundant semantic writes while preserving deterministic cross-workspace coverage equivalence. Exposes dedicated Resolving spec coverage progress reporting, phase-aware worker silence attribution, and phaseMetrics.specCoverageResolution telemetry across @specd/code-graph, @specd/sdk, and specd graph index.

Modified packages:

- @specd/code-graph
- @specd/cli

Specs affected:

- `code-graph:indexer`
- `code-graph:resolve-symbol-reference`
- `code-graph:graph-store`
- `code-graph:sqlite-graph-store`
- `cli:graph-index`
