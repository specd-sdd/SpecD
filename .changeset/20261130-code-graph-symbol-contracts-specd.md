---
'@specd/specd': minor
---

20261130 - code-graph-symbol-contracts: Persist adapter-produced symbol and file contracts in the code graph (declarator-only declarationText, return/throws text + supplements, return principals, cleaned comments, file descriptions, shape members) with SQLite schema v17, RETURNS/THROWS relations, return-driven binding typing, member-to-container impact, distinct-dependent hotspots, and contract-aware search. Language adapters alone interpret source; store/traversal/SDK/CLI consume the closed vocabulary without re-parsing.

Modified packages:

- @specd/code-graph
- @specd/sdk
- @specd/cli

Specs affected:

- `code-graph:symbol-model`
- `code-graph:language-adapter`
- `code-graph:typescript-language-adapter`
- `code-graph:python-language-adapter`
- `code-graph:go-language-adapter`
- `code-graph:php-language-adapter`
- `code-graph:graph-store`
- `code-graph:sqlite-graph-store`
- `code-graph:indexer`
- `code-graph:traversal`
- `code-graph:hotspots`
- `code-graph:resolve-symbol-reference`
- `sdk:run-graph-search`
- `sdk:run-graph-hotspots`
- `sdk:run-graph-impact`
- `cli:graph-search`
