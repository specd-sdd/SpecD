# Partial audit: dependencies and global specs

Change: `graph-flows-03b-php-unqualified-hierarchy`

## Scope

- `code-graph:language-adapter`
- `code-graph:symbol-model`
- `code-graph:workspace-integration`
- `code-graph:graph-path-identity`
- Global specs included by project context: architecture, conventions, cross-platform, testing, continuous-integration, docs, error-handling-conventions, eslint, logging

## Consistency

The merged PHP adapter requirement does not contradict dependency specs:

- Hierarchy edges remain physical `EXTENDS` / `IMPLEMENTS` / trait `USES_TYPE` evidence.
- Workspace-prefixed file identities remain the isolation boundary.
- No new graph path resolve was introduced.
- Adapter code remains in `packages/code-graph/src/infrastructure/tree-sitter/`.

Global checks on the change surface:

- New tests live under `packages/code-graph/test/` with `.spec.ts`.
- Indexer PHP fixture builds paths with `join`.
- Documentation change is under `docs/code-graph/`, not `docs/guide/`.
- No new user-facing error types.

## Discrepancies

None against dependency or global specs.

## Summary counts

- Specs audited: 4 dependency + 9 global
- Contradictions: 0
