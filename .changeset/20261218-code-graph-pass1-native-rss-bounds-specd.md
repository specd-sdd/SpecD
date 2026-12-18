---
'@specd/specd': patch
---

20261218 - code-graph-pass1-native-rss-bounds: Bound native @ast-grep/napi RSS during Pass 1 via per-file event-loop yields and recyclable per-chunk parser child processes.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:indexer`
- `code-graph:composition`
