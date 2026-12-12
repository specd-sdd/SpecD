---
'@specd/code-graph': patch
---

20261212 - graph-flows-01-owner-aware-call-resolution: Resolve member calls by owner type instead of by file so same-named methods in one file are not dropped

Specs affected:

- `code-graph:resolve-symbol-reference`
- `code-graph:symbol-model`
