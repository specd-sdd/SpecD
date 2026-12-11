---
'@specd/specd': minor
---

20261210 - cli-graph-index-import-diagnostics: Expose IndexResult.importDiagnostics in graph index text and structured output, including incremental-run scoping, and make worker-silent warnings phase-aware so file blame and exclude/size hints apply only during file-processing phases.

Modified packages:

- @specd/cli

Specs affected:

- `cli:graph-index`
