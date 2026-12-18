---
'@specd/specd': patch
---

20261218 - code-graph-indexing-memory-bounds: Bound memory usage during code graph indexing via streaming SQLite bulk writes, SQL-side FTS rebuilds, metadata-only store reads, and slimmed disk-staged index session state.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:indexer`
- `code-graph:graph-store`
- `code-graph:sqlite-graph-store`
