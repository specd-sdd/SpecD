---
    "@specd/cli": minor
    "@specd/sdk": patch
    "@specd/code-graph": minor
    "@specd/core": patch
---

20261225 - graph-search-file-source-perf: Speeds up source-content search in `specd graph search` and makes LF and CRLF files produce identical results. `--file` now treats every character except `*` literally, covers documents and project-relative paths, and is rejected for spec-only searches. Console logs move to stderr, stack traces require `-v` or `SPECD_LOG_LEVEL`, and CLI errors keep their typed codes in structured output.

Specs affected:

- `cli:graph-search`
- `sdk:run-graph-search`
- `code-graph:graph-store`
- `core:config`
- `code-graph:composition`
- `code-graph:document-model`
- `cli:graph-cli-context`
- `cli:entrypoint`
- `core:pino-logger`
