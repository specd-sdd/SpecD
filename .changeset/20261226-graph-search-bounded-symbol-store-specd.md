---
'@specd/specd': minor
---

20261226 - graph-search-bounded-symbol-store: Bounds symbol, spec and document search: filters and limit are applied in SQL, and content and snippets are read only for retained rows. Symbol snippets and preview line ranges are now independent, opt-in options (includeSnippet, includePreviewRange), and omitted when not requested. Adds getFileSummariesByPaths and exports the SymbolSearchHit type.

Modified packages:

- @specd/code-graph
- @specd/cli
- @specd/sdk

Specs affected:

- `code-graph:graph-store`
- `code-graph:sqlite-graph-store`
- `cli:graph-search`
- `sdk:run-graph-search`
- `code-graph:composition`
