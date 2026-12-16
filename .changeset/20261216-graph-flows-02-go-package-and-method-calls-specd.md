---
'@specd/specd': minor
---

20261216 - graph-flows-02-go-package-and-method-calls: Go now emits package-scoped free CALLS across non-test files in the same package, and method CALLS through Member facts on the shared owner-aware path. Qualified self-relations and an interface that embeds itself are not persisted. Drive-letter paths stay out of the package index, and package-qualified types are not reduced to simple names.

Modified packages:

- @specd/code-graph

Specs affected:

- `code-graph:go-language-adapter`
- `code-graph:language-adapter`
