# Partial audit: code-graph:php-language-adapter

Change: `graph-flows-03b-php-unqualified-hierarchy`
Mode: change
Merged spec source: `specd changes spec-preview`

## Requirements Summary

The change adds `Requirement: PHP unqualified and global hierarchy resolution` and extends `Requirement: Single-pass AST traversal and cached namespace resolution` with session-cached hierarchy candidate groups. Existing PHP adapter requirements remain in force.

## Implementation Status

| Requirement                                               | Status                      | Evidence                                                                                                                                                   |
| --------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PHP unqualified and global hierarchy resolution           | Implemented                 | `resolveWrittenType`, `extractHierarchyRelationsFromState`, `getOrBuildHierarchyCandidateGroups`, `lookupUniqueHierarchyCandidate`, `hydratePersistedFile` |
| Single-pass AST traversal and cached namespace resolution | Implemented                 | Separate `php-hierarchy-candidate-groups` cache; existing `php-namespace-symbol-groups` unchanged                                                          |
| PHP hierarchy and provenance evidence                     | Unchanged and still covered | Imported `extends` still records import provenance; fallback edges do not                                                                                  |
| Remaining PHP adapter requirements                        | Unchanged                   | Full `@specd/code-graph` suite: 2046 tests passed                                                                                                          |

Resolution order in `resolveWrittenType`:

1. Unqualified name: `importMap`, then same-file `infoByName`, then unique same-workspace class-like candidate.
2. `\Parent`: no `use` alias match; same-file only when the caller is global; then unique global candidate.
3. Names containing `\` that are not leading-backslash simple names stay on `findSymbolByQualifiedName`.

Fallback metadata carries `precedence`, optional `sourceRange`, and reason `php-same-namespace` or `php-global-namespace`. It does not set `importProvenance`.

`hydratePersistedFile` always stores compact analysis. Namespace-less files still omit the qualified-name map fill.

The indexer still collects Pass 2 `EXTENDS`/`IMPLEMENTS` into `hierarchyTargetsByType` and derives cross-file `OVERRIDES`.

## Discrepancies

### Low: hydrated-parent wording still says "no compact analysis"

- Spec/verify: hydrated parent scenarios and the single-pass cache bullet still say the parent has session symbols and no compact analysis.
- Code: `hydratePersistedFile` now always stores compact analysis, including namespace-less files. The cache reads `getAnalysis()?.symbols ?? findSymbolsByFile`.
- Assessment: implementation matches the intended THEN (hydrated parent remains a usable candidate; Pass 1 parser state is not required). The GIVEN text describes the pre-fix session shape. This is spec wording lag, not a missing edge.

## Test Coverage

Covered by:

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` (`unqualified and global hierarchy resolution`)
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`
- `packages/code-graph/test/application/use-cases/index-performance.spec.ts` (namespace group cache)

Verification run: 192 targeted tests passed; full code-graph suite 2046 passed.

## Missing Tests

- Fallback edge tests assert target, reason, and absence of import provenance. They do not assert `precedence` or `sourceRange`, although the implementation writes both.
- The namespaced `extends Other\Base` case asserts no simple-name fallback. The global caller case asserts qualified-path resolution to `Other\Base`.

## Spec Dependency Chain

- `code-graph:language-adapter` — adapter remains a Pass 1/Pass 2 language adapter; no PHP execution.
- `code-graph:symbol-model` — uses existing `EXTENDS`, `IMPLEMENTS`, `USES_TYPE`, `OVERRIDES`; no new relation types.
- `code-graph:workspace-integration` — fallback stays inside the caller workspace identity.
- `code-graph:graph-path-identity` — this change does not add filesystem resolve paths.

## Global consistency

- Architecture: resolution stays in the PHP infrastructure adapter and session hydration.
- Conventions/ESLint: new helpers have JSDoc; no `any`; no new exports.
- Testing: Vitest `.spec.ts` files; indexer fixture uses `node:path` `join` and `os.tmpdir()`.
- Docs: `docs/code-graph/index.md` documents unique same-workspace fallback as non-import provenance.

## Summary counts

- Requirements audited: 16 PHP adapter requirements in the merged spec
- Implemented: 16
- Discrepancies: 1 low wording lag
- Missing tests: 0 blocking; 2 coverage notes
