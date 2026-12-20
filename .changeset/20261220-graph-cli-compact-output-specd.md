---
'@specd/specd': patch
---

20261220 - graph-cli-compact-output: Compact, rg-style default output across text/json/toon for graph search, impact, and hotspots, with --detailed for full payloads, cross-category otherMatches (max 5), limit/truncation metadata, and unified ambiguity selectors

Modified packages:

- @specd/cli
- @specd/sdk

Specs affected:

- `cli:graph-search`
- `cli:graph-impact`
- `cli:graph-hotspots`
- `sdk:run-graph-search`
- `sdk:run-graph-impact`
- `sdk:run-graph-hotspots`
