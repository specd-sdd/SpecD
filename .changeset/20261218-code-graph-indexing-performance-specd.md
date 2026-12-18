---
'@specd/specd': patch
---

20261218 - code-graph-indexing-performance: Accelerate code graph indexing via single-pass AST traversal across all language adapters, O(N^2) elimination, parallel Pass 1 chunk workers, and adaptive worker GC.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:indexer`
- `code-graph:typescript-language-adapter`
- `code-graph:php-language-adapter`
- `code-graph:python-language-adapter`
- `code-graph:go-language-adapter`
