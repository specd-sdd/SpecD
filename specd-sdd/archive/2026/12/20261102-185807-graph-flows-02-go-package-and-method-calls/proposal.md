# Proposal: graph-flows-02-go-package-and-method-calls

## Motivation

Go almost never produces useful `CALLS` edges: free calls resolve only within the same file, and method/selector calls are never matched. Without package-scoped free calls and typed method resolution there are no Go flows, and later dispatch-hop work has nothing to walk. This is the next change after archived `graph-flows-01-owner-aware-call-resolution`.

## Current behaviour

In `packages/code-graph/src/infrastructure/tree-sitter/go-language-adapter.ts`:

1. **Same-package free calls** — `buildRelations` builds `packageCallablesByName` only from `analysis.symbols` (one file). `goPackageFiles` already indexes every `.go` file in the package directory but is used for cross-package imports, not free-call candidates. Fixture shape `a.go` `run(){ helper() }` / `b.go` `helper()` yields a call fact and no `CALLS`.

2. **Method / selector calls** — `extractCallFactsFromData` emits every `selector_expression` call as `CallForm.Static` with a `receiverName`. `buildRelations` only matches `CallForm.Free` against `packageCallablesByName` and explicitly skips selectors (“static type unknown here”). The shared indexer path (`resolveDependencyFacts` → `resolveCallTarget`) can resolve Member/Static when receiver bindings exist, but Go does not emit the Member form or typed receiver/param/field bindings those steps need. Result: `s.B()`, typed `st.Save()`, `s.repo.Find()`, and interface-typed receivers produce no `CALLS`.

3. **Non-struct receivers** — methods on named non-struct types (e.g. `type MyInt int; func (m MyInt) Mm()`) still lack a reliable `parentId`, so even owner-aware Member resolution from graph-flows-01 cannot attach them.

Already done elsewhere and out of scope: cross-package `pkg.Name` selectors (`go-selectors-python-reexports`); owner-aware Member/Static filtering in the shared resolver (`graph-flows-01`).

## Proposed solution

Hybrid alignment with TypeScript (not a full dual-path unification):

1. **Same-package free `CALLS`** — keep emission in Go `buildRelations`. Expand free-call candidates to package-level callables from all non-test files in the package directory via `goPackageFiles`. The package directory uses the same workspace-identity split as package surfaces. A path that is not a workspace identity (a drive-letter path) is omitted from every workspace's package index, so it neither queries nor joins a workspace whose name is that letter. A free `CALLS` edge whose source and target are the same symbol is not emitted. Deterministic only: zero or many candidates → no edge; respect local shadowing and dot-import rules; never guess across build-tag forks.

2. **Method `CALLS`** — do **not** invent a parallel Go-only method resolver in `buildRelations`. Emit `CallForm.Member` only for value-receiver selector calls. A selector that is also a qualified call fact (an unshadowed identifier operand, including a declared package name that differs from the import path's last segment) stays a qualified reference and is not also Member. Binding facts prove an unqualified receiver / typed param / field name to its declared type. A package-qualified type spelling (`models.User`, `*models.User`) is not reduced to `User`: neither the name-to-type binding nor a nested type-identifier walk publishes that simple name for workspace lookup. Set `parentId` on methods of non-struct named types. Let the shared `resolveDependencyFacts` / `resolveCallTarget` path (already owner-aware after graph-flows-01) emit the `CALLS` edge.

3. **Unification of the two CALLS emitters** (`resolveDependencyFacts` vs adapter `buildRelations`) stays out of scope — owned by `graph-flows-05` (D6 / C3).

## Specs affected

### New specs

- none

### Modified specs

- `code-graph:go-language-adapter`: Require package-scoped free-call resolution across non-test package files, keyed by workspace identity rather than the first colon; require Member call facts only for value selectors and unqualified typed bindings; package selectors and package-qualified type spellings stay on the qualified-reference path; require `parentId` on methods of non-struct named types; keep “no unique proven target → no edge”. An interface embed that resolves to the embedding type itself does not emit `EXTENDS`.
  - Depends on (added): none
  - Depends on (removed): none

- `code-graph:language-adapter`: Narrow clarification that adapters MAY leave Member/Static `CALLS` to the shared dependency-fact path when they emit resolvable call facts and receiver bindings, and that multi-file package surfaces MAY resolve free calls in `buildRelations` with a deterministic package-level candidate set. Free and member call facts still drop a call that has no enclosing function, method, or arrow caller. Qualified-reference `CALLS` may name the innermost declaration, including a package-level variable, as `sourceSymbolId`. A qualified reference relation whose source and target ids are the same is not emitted. That sentence does not pull TypeScript or Python unqualified free-call writers into this change. Do not redesign the dual emission paths.
  - Depends on (added): none
  - Depends on (removed): none

## Impact

- **Primary file:** `code-graph:src/infrastructure/tree-sitter/go-language-adapter.ts` (`extractCallFactsFromData`, binding extraction, `buildRelations` free-call map, method `parentId`; dependents risk CRITICAL via composition/indexer registration).
- **Shared path (consume, do not rewrite):** `code-graph:src/domain/services/scoped-binding-environment.ts` (`resolveCallTarget` / `resolveDependencyFacts`) — already owner-aware; Go must feed it correct facts.
- **Tests:** permanent Go fixtures under `packages/code-graph/test/` (same-package free call; receiver / typed param / field / interface method; non-struct `parentId`; ambiguity / `_test.go` non-emission). Reindex and compare `CALLS` relation counts for Go.
- **Consumers:** more Go `CALLS` after reindex; no public CLI/SDK shape change.
- **Out of scope:** function-as-value / callback args (`graph-flows-08`); edge resolution provenance / dual-path unification (`graph-flows-05`); PHP/Python/TS recall (`graph-flows-03`/`04`); impact dispatch hop (`graph-flows-07`).

## Technical context

- Series order: after archived `graph-package-identity-ecosystem`, `code-graph-symbol-contracts`, and `graph-flows-01-owner-aware-call-resolution` (archived 2026-12-12). Next: `graph-flows-03-php-this-and-namespace-calls`.
- Agreed resolution-path decision (2026-12-12): hybrid like TS — package free calls in Go `buildRelations`; method calls via shared path; full emitter unification deferred to graph-flows-05.
- Safety (“do not emit”, not lower confidence): >1 package-level candidate (build tags / platform files) → nothing; exclude `_test.go`; local shadowing wins; dot-imports only when unique; no numeric confidence.
- Consumers must not branch on language; Go-specific package semantics stay inside the Go adapter.
- Parallel active changes also touch `go-language-adapter` / `language-adapter` (`code-graph-file-outline`, `code-graph-symbol-semantic-context`, later graph-flows-\*). Keep deltas narrow.
- Exploration line numbers for `packageCallablesByName` (~1314) are stale. Free calls already span package files; the 2026-12-16 audit follow-up closes the remaining holes: `goPackageFiles` still keys `C:/helper.go` as directory `C:`, `emitUppercaseTypeIds` still publishes the inner `User` of `models.User`, and Member exclusion uses the import's last segment rather than the qualifier of the qualified call fact.
- A recursive package-level `helper()` calling `helper()` must not persist a self `CALLS` edge. The same rule applies to qualified relations: `appendQualifiedRelations` must not emit `CALLS`, `CONSTRUCTS`, `USES_TYPE`, or `RETURNS` when the source symbol id equals the resolved target. The language-adapter wording of that rule is limited to qualified reference relations. Unqualified free-call self edges in TypeScript and Python stay with graph-flows-04 and graph-flows-05.
- An interface whose embed name is its own declared name must not emit `EXTENDS` or an extends hierarchy descriptor with that symbol id on both ends. The two writers are the embed loop in `buildRelations` and the hierarchy descriptors in `buildReferenceFacts`.

## Open questions

- none
