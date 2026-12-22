# Partial audit: code-graph dependency specs

**Change:** `graph-flows-03b-php-unqualified-hierarchy`  
**Mode:** change audit of dependency specs (not in the change)  
**Specs audited:** `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, `code-graph:graph-path-identity`  
**Change spec checked for contradiction:** merged `code-graph:php-language-adapter` via `changes spec-preview`  
**CLI:** `node packages/cli/dist/index.js`  
**Graph:** `graph stats` reported `contentFresh: false`, `reasonCodes: CONTENT_KNOWN_STALE` (core workspace `CONTENT_KNOWN_STALE`; other workspaces `NOT_ASSESSED`). Re-index was not run: this audit is read-only and may write only this report. Graph search/impact still resolved the PHP hierarchy, hydration, and path-identity symbols used below.

Neither spec nor code is treated as source of truth. Each discrepancy lists both interpretations.

Focus: whether the change’s PHP hierarchy fallback (unqualified names, `\Parent`, same-workspace uniqueness, hydration of namespace-less files, fallback not treated as import provenance) conforms to or contradicts these dependency specs.

---

## 1. `code-graph:language-adapter`

### Requirements Summary

40 requirements. Shared adapter port, facets, full-file analysis, import/qualified-name resolution, hierarchy extraction, hierarchy evidence, capability truthfulness, and built-in adapter specialization.

Change-relevant contracts:

- **Hierarchy extraction:** emit `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` when the target is resolvable; unresolvable targets are dropped; inheritance-adjacent constructs MAY normalize into those three types, otherwise MUST be dropped rather than adding a new relation type.
- **Hierarchy evidence consistency:** `hierarchy: true` requires shared hierarchy facts and ordered provenance steps consistent with persisted `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`. Empty output for supported resolvable hierarchy is a capability violation.
- **Import specifier resolution:** Pass 2 uses shared session lookups; PHP MUST use common file/symbol lookups; Pass 2 MUST NOT probe the filesystem.
- **Qualified-name resolution facet:** `build` / `resolveToPath` from prepared metadata.
- **Built-in adapter specialization:** a specific adapter spec MAY be stricter than this general contract and MUST NOT weaken shared safety or determinism.
- **Call resolution:** multi-file namespace free calls MAY use a unique package-level candidate; zero or many candidates yield no edge.

### Implementation Status

| Requirement                                                 | Status      | Notes                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LanguageAdapter interface                                   | implemented | `PhpLanguageAdapter` implements the required core.                                                                                                                                                                                                                                         |
| Adapter facet model                                         | implemented | PHP exposes package and qualified-name facets.                                                                                                                                                                                                                                             |
| Package resolution facet                                    | implemented | Composer `packageResolution` present.                                                                                                                                                                                                                                                      |
| Relative import resolution facet                            | implemented | PHP relative/require path uses session lookups.                                                                                                                                                                                                                                            |
| Qualified-name resolution facet                             | implemented | PHP `qualifiedNameResolution.build` / `resolveToPath`.                                                                                                                                                                                                                                     |
| Symbol reference syntax facet                               | implemented | Present on built-in adapters.                                                                                                                                                                                                                                                              |
| Re-export linking facet                                     | implemented | PHP publishes no public re-export bindings, matching the PHP spec.                                                                                                                                                                                                                         |
| Package import resolution context                           | implemented | Shared helpers used by `resolveImports`.                                                                                                                                                                                                                                                   |
| Full-file analysis contract                                 | implemented | `analyzeFile` returns one draft.                                                                                                                                                                                                                                                           |
| Parser-owned resource registration                          | implemented | Parse result registered in session parser scope.                                                                                                                                                                                                                                           |
| Parser-authoritative structural fact extraction             | implemented | Tree-sitter/ast-grep extraction.                                                                                                                                                                                                                                                           |
| Unified built-in adapter migration                          | implemented | Built-in adapters share the port.                                                                                                                                                                                                                                                          |
| Language detection                                          | implemented | Extension map via adapter registry.                                                                                                                                                                                                                                                        |
| Import declaration extraction                               | implemented | PHP `use` / file-only imports extracted.                                                                                                                                                                                                                                                   |
| Call resolution                                             | implemented | Deterministic call facts; unresolved dropped.                                                                                                                                                                                                                                              |
| Qualified reference resolution                              | implemented | Shared helper path; PHP uses namespace facts separately.                                                                                                                                                                                                                                   |
| Semantic caller containment                                 | implemented | Innermost caller rules.                                                                                                                                                                                                                                                                    |
| Scoped binding fact extraction                              | implemented | Binding facts emitted in Pass 1.                                                                                                                                                                                                                                                           |
| Built-in multi-language dependency coverage                 | implemented | TS/JS/Python/Go/PHP adapters registered.                                                                                                                                                                                                                                                   |
| Detectable dependency boundary                              | implemented | No project-code execution.                                                                                                                                                                                                                                                                 |
| Hierarchy extraction                                        | partial     | `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` emitted when resolvable. Trait use is persisted as `USES_TYPE` with `hierarchyKind: 'trait'`. This change extends that mapping to unqualified/global fallback. See D4.                                                                                  |
| Package identity extraction                                 | implemented | Composer identity.                                                                                                                                                                                                                                                                         |
| Import specifier resolution                                 | partial     | Session lookups used. PHP PSR-4 prepare still calls `path.resolve` then `toPortableGraphPath` (`php-language-adapter.ts` ~1572, ~1584). Pre-existing; change design lists it out of scope. See D7.                                                                                         |
| Tree-sitter query patterns                                  | implemented | Adapter-owned queries.                                                                                                                                                                                                                                                                     |
| Adapter registry                                            | implemented | Registry resolves adapters by extension.                                                                                                                                                                                                                                                   |
| Resolver capability declaration                             | implemented | PHP advertises `hierarchy: true`.                                                                                                                                                                                                                                                          |
| Built-in adapter specialization                             | implemented | PHP spec is the language-specific contract. Merged PHP fallback is stricter (same-workspace) than any-workspace FQN import lookup.                                                                                                                                                         |
| Logical declaring-owner facts                               | implemented | PHP logical owners emitted.                                                                                                                                                                                                                                                                |
| Member semantics and declaration parent                     | implemented | Adapter emits `parentId`.                                                                                                                                                                                                                                                                  |
| Human reference parse and render                            | implemented | Adapter syntax facet.                                                                                                                                                                                                                                                                      |
| Re-export public bindings                                   | implemented | PHP does not invent module re-exports.                                                                                                                                                                                                                                                     |
| Hierarchy evidence consistency                              | partial     | Non-compact sessions record facts/steps from Pass 2 `addRelations`, including fallback `EXTENDS`. Production indexer uses `compactMemory: true` (`index-code-graph.ts` ~1103), which omits in-memory `HierarchyFact` objects and still records steps. Pre-existing compact design. See D5. |
| Complete symbol source ranges                               | implemented | Ranges on extracted symbols.                                                                                                                                                                                                                                                               |
| Declaration classification policy                           | implemented | Adapter declaration policy.                                                                                                                                                                                                                                                                |
| Cross-language semantic conformance suite                   | implemented | `language-adapter-conformance.spec.ts` exists.                                                                                                                                                                                                                                             |
| Adding a language adapter                                   | implemented | New language still adapter-only in the general rule. This change also edits `InMemoryIndexSession.hydratePersistedFile`; that is a follow-up to an existing language, not a new adapter. See D8.                                                                                           |
| Bounded per-file structural analysis                        | implemented | PHP member classification is bounded.                                                                                                                                                                                                                                                      |
| File description and comment cleaning                       | implemented | PHPDoc cleaning.                                                                                                                                                                                                                                                                           |
| Symbol contract extraction                                  | implemented | PHP contracts.                                                                                                                                                                                                                                                                             |
| Return principal, throw, and call-initialized binding facts | implemented | PHP return/throw facts.                                                                                                                                                                                                                                                                    |

**Change conformance (hierarchy fallback):**

- Unqualified `Parent`: `resolveWrittenType` uses import map, then same-file `infoByName`, then unique same-workspace surface candidate (`php-language-adapter.ts` 2744–2773). Matches language-adapter “resolvable type → emit; otherwise drop”.
- `\Parent`: leading-backslash simple name uses global surface, skips `use` alias, same-file only if caller is global (`2724–2741`). Not sent through `findSymbolByQualifiedName`.
- Relative `Other\Base` and nested `\A\Base` stay on the qualified path (`2776–2794`). Existing test at `php-language-adapter.spec.ts` 3768–3780 covers `\A\Base`.
- Fallback metadata from `hierarchyClauseMetadata` does not call `createImportedHierarchyMetadata` (`2671–2686`). Import provenance remains reserved for proven imports.
- Candidate cache iterates `session.getAllFilePaths()`, skips tests, keys by workspace (`2332–2376`). One build per session.
- Zero or many candidates: `lookupUniqueHierarchyCandidate` returns undefined (`2398`).

### Discrepancies

**D4. Trait use persisted as `USES_TYPE` vs hierarchy extraction vocabulary**

- **Origin:** pre-existing mapping; **introduced-by-this-change** extension of that mapping to unqualified and `\Parent` fallback.
- **Spec (language-adapter Hierarchy extraction):** MAY normalize inheritance-adjacent constructs into `EXTENDS`, `IMPLEMENTS`, or `OVERRIDES`; constructs that cannot be normalized without distortion MUST be dropped rather than introducing a new base relation type. Hierarchy evidence consistency names `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`.
- **Spec (merged PHP):** trait-use composition SHALL be extracted; fallback `implements` / trait use emit `IMPLEMENTS` and trait `USES_TYPE`.
- **Code:** `extractHierarchyRelationsFromState` emits `RelationType.UsesType` for traits (`2601–2629`). `addRelations` treats `USES_TYPE` + `hierarchyKind: 'trait'` as hierarchy kind `trait` (`in-memory-index-session.ts` 722–728). `HierarchyFact.kind` is an open `string`. `SYMBOL_TRAVERSAL_RELATION_TYPES` includes `USES_TYPE` as a dependency type, not as a hierarchy type (`relation-type.ts` 39–44). Cross-file `OVERRIDES` collect only `EXTENDS` and `IMPLEMENTS` (`index-code-graph.ts` 2426–2429).
- **Interpretation A (spec drift / PHP specialization):** trait use is composition, not classical inheritance. Mapping it to existing `USES_TYPE` avoids a new relation type and keeps impact traversal, because `USES_TYPE` is already in dependency/traversal sets. PHP spec is allowed to be stricter/more specific.
- **Interpretation B (implementation / PHP-spec bug):** language-adapter required normalization into the three hierarchy types or omission. Trait `USES_TYPE` is a hierarchy-adjacent edge outside that vocabulary, and this change adds more such edges via fallback. Hierarchy evidence consistency still talks only about `EXTENDS`/`IMPLEMENTS`/`OVERRIDES`.

**D5. Compact sessions omit shared hierarchy facts**

- **Origin:** pre-existing compact-memory design; this change’s PHP spec now states compact indexing still records the hierarchy resolution step.
- **Spec (language-adapter):** adapter advertising `hierarchy: true` SHALL emit shared hierarchy facts **and** ordered provenance steps. Empty hierarchy/provenance output for supported resolvable hierarchy is a capability violation.
- **Code:** production `IndexCodeGraph` constructs `new InMemoryIndexSession({ compactMemory: true })`. `addRelations` stores `HierarchyFact` only when `compactMemory` is false (`713–752`) and still records a resolution step. Pass 1 PHP hierarchy descriptors only bind same-file unqualified names (`2006–2044`); cross-file imported and fallback parents are completed in Pass 2.
- **Interpretation A:** language-adapter requires in-memory facts for the generic resolver during indexing; compact production violates that for every PHP hierarchy edge, including the new fallback edges.
- **Interpretation B:** persisted relations plus resolution steps are the durable evidence; compact omission is a memory optimization. The merged PHP spec explicitly allows compact proof via steps, which is a language-specific tightening of verification, not a silent drop of persisted `EXTENDS`.

**D7. PHP PSR-4 `path.resolve` vs “Pass 2 MUST NOT probe the filesystem” / portable resolve**

- **Origin:** pre-existing. Change design lists Composer prepare-once I/O and PSR-4 `path.resolve` as out of scope.
- **Spec:** Pass 2 metadata MUST come from prepared compact state; PHP MUST use shared lookups. `graph-path-identity` requires filesystem resolves that become graph keys to go through `resolveGraphPath`.
- **Code:** prepare path uses `path.resolve(manifestDir, relDir)` then `toPortableGraphPath`. Hierarchy fallback itself does not resolve filesystem paths.
- **Interpretation A:** prepare-time `path.resolve` is I/O-adjacent path canonicalization, not a Pass 2 per-import probe; portable normalization still happens.
- **Interpretation B:** any filesystem resolve that later becomes a graph/index key MUST use `resolveGraphPath`; current prepare path does not.

**D8. Shared session hydration change vs “adding a language MUST NOT change the index session”**

- **Origin:** introduced-by-this-change (`hydratePersistedFile` always stores compact analysis).
- **Spec:** adding a **new** language MUST NOT require indexer/session changes.
- **Code:** hydration now always `analyses.set(...)`, including namespace-less files (`in-memory-index-session.ts` 308–323). Qualified-name fill remains behind `if (file.namespace)` (`325–334`).
- **Interpretation A:** the rule applies to adding a language, not to fixing PHP incremental hierarchy. The session change is language-agnostic and keeps the qualified-name map unchanged.
- **Interpretation B:** observable session behaviour changed for every hydrated file, including non-PHP files; a general session contract moved to serve one adapter.

### Test Coverage

- Hierarchy extraction scenarios (class `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`, unresolvable drop) are covered by adapter tests, including the new `unqualified and global hierarchy resolution` block.
- Fallback `EXTENDS` asserts non-import metadata, `precedence`, `sourceRange`, and non-compact `getHierarchyFacts()` (`php-language-adapter.spec.ts` 2842–2881).
- Compact fallback records `getResolutionSteps()` for same-namespace `extends Parent` (`3252–3276`).
- Qualified-name facet scenarios are covered by PHP adapter tests (`qualifiedNameResolution.build` / PSR-4 `resolveToPath`).
- Import specifier “session lookups, no full symbol scan” is covered by existing PHP import tests.
- Conformance suite file exists.

### Missing Tests

- Language-adapter verify has no scenario for PHP unqualified / `\Parent` hierarchy fallback; coverage lives only in the PHP adapter tests.
- Compact `\Parent` fallback is asserted as an edge (`3223–3249`) but that test does not assert a hierarchy resolution step. The dedicated compact-step test covers only same-namespace `extends Parent`.
- No language-adapter test asserts that compact production indexing still satisfies “emit shared hierarchy facts” for fallback edges.
- Trait fallback tests assert `USES_TYPE` + `hierarchyKind: 'trait'` (`2883–2954`) and do not assert matching non-compact hierarchy facts of kind `trait`.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model` (`SymbolNode`, `Relation`, `RelationType`, hierarchy edge semantics).
- Depended on by: `code-graph:php-language-adapter` (merged preview lists this spec).
- This change does not modify `code-graph:language-adapter`.

---

## 2. `code-graph:symbol-model`

### Requirements Summary

24 requirements. File/symbol/relation model, analysis drafts, lookups, hierarchy semantics, qualified reference facts, logical identity, bindings, coverage facts.

Change-relevant contracts:

- **File node:** optional `namespace` / `namespaceSeparator`; both absent when the file declares no namespace; namespace is stored so a file hydrated without re-analysis still contributes its qualified names; namespace fields do not affect equality.
- **File analysis model:** draft/analysis include namespace or equivalent qualified-name context when the language supports it.
- **Shared indexing lookups:** symbol lookup by file, simple name, and qualified name; Pass 2 uses bounded lookups.
- **Relation types:** closed set including `USES_TYPE`, `EXTENDS`, `IMPLEMENTS`, `OVERRIDES`. Shared sets: `SYMBOL_DEPENDENCY_RELATION_TYPES` and `SYMBOL_TRAVERSAL_RELATION_TYPES`.
- **Hierarchy relation semantics:** `EXTENDS` / `IMPLEMENTS` / `OVERRIDES`; adapters MAY normalize inheritance-adjacent constructs into these relations.
- **Qualified reference facts:** syntax only; resolution decided by language-adapter.
- **Logical qualified_name:** stored exact-match spelling for owned members; a symbol with no owner MUST NOT expose a qualified name. This is distinct from the session namespace-qualified map.

### Implementation Status

| Requirement                                       | Status      | Notes                                                                                                                                                                             |
| ------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File node                                         | implemented | `FileNode` has workspace path, `projectRelativePath`, optional namespace pair. Hydration stores analysis even when namespace is absent. See D3 for wording vs qualified-name map. |
| Spec node                                         | implemented | Spec identity and metadata fields.                                                                                                                                                |
| Symbol node                                       | implemented | Location id, ranges, contract fields.                                                                                                                                             |
| File analysis model                               | implemented | Draft/analysis/session state distinct from persisted entities.                                                                                                                    |
| Shared indexing lookups                           | implemented | File/symbol/qualified-name maps on `InMemoryIndexSession`. Hierarchy fallback uses a session-cached grouped lookup, not a full scan per clause.                                   |
| Compact retained analysis state                   | implemented | Compact analysis drops parser-heavy state.                                                                                                                                        |
| Document category                                 | implemented | Document identities workspace-prefixed.                                                                                                                                           |
| SymbolKind enum                                   | implemented | Closed 8-kind enum. PHP traits map to `SymbolKind.Type`; `isPhpClassLikeKind` includes Class/Interface/Enum/Type (`204–210`).                                                     |
| Relation types                                    | implemented | Closed set and shared frozen arrays match the spec.                                                                                                                               |
| Relation value object                             | implemented | Equality by source/target/type.                                                                                                                                                   |
| Hierarchy relation semantics                      | partial     | `EXTENDS`/`IMPLEMENTS`/`OVERRIDES` used for class/interface hierarchy. Trait use remains `USES_TYPE`. See D4.                                                                     |
| Import declaration                                | implemented | Pure syntactic import records.                                                                                                                                                    |
| Scoped binding model                              | implemented | Immutable binding/call facts.                                                                                                                                                     |
| Scoped binding relation output                    | implemented | Deterministic relation emission; unresolved dropped.                                                                                                                              |
| Owner-aware member and static call resolution     | implemented | Owner `parentId` filter.                                                                                                                                                          |
| Qualified reference facts                         | implemented | Optional collection; absent equals empty.                                                                                                                                         |
| Immutability                                      | implemented | Readonly value objects.                                                                                                                                                           |
| Error types                                       | implemented | `SpecdCodeGraphError` hierarchy.                                                                                                                                                  |
| Logical symbol and canonical reference model      | implemented | Logical ids independent of line movement.                                                                                                                                         |
| Declaration, binding, and logical identity layers | implemented | Three layers kept distinct.                                                                                                                                                       |
| Member semantics and symbol spaces                | implemented | kind/dispatch/accessor/nativeKind.                                                                                                                                                |
| First-class binding model                         | implemented | Public/local binding identities.                                                                                                                                                  |
| Evidence-preserving semantic projection           | implemented | Physical relations remain authoritative.                                                                                                                                          |
| Index coverage facts                              | implemented | Per-file coverage states.                                                                                                                                                         |

**Hydration vs qualified-name map (current code):**

```308:334:packages/code-graph/src/application/use-cases/in-memory-index-session.ts
    this.analyses.set(file.path, {
      fileId,
      filePath: file.path,
      contentHash: file.contentHash,
      workspace: file.workspace,
      projectRelativePath: file.projectRelativePath,
      language: file.language,
      ...(file.namespace ? { namespace: file.namespace } : {}),
      ...(file.namespace && file.namespaceSeparator !== undefined
        ? { namespaceSeparator: file.namespaceSeparator }
        : {}),
      symbols: lightweightSymbols,
      imports: [],
      bindingFacts: [],
      callFacts: [],
    })

    if (file.namespace) {
      const targetMap =
        file.category === 'test' ? this.testQualifiedNameSymbolMap : this.qualifiedNameSymbolMap
      const separator = file.namespaceSeparator ?? '.'
      for (const symbol of lightweightSymbols) {
        const qualifiedName = `${file.namespace}${separator}${symbol.name}`
        targetMap.set(qualifiedName, symbol.id)
      }
```

`registerAnalysis` uses the same fill rule (`465–473`). `findSymbolByQualifiedName('Parent')` therefore misses a namespace-less `Parent`. Hierarchy candidate groups read hydrated analysis language/namespace/symbols (`2332–2371`), so a hydrated global parent remains a candidate.

### Discrepancies

**D3. File-node hydration wording vs not filling the qualified-name map for namespace-less files**

- **Origin:** hydration analysis storage is **introduced-by-this-change**; the map-fill rule `if (file.namespace)` is **pre-existing** and intentionally kept.
- **Spec (symbol-model File node):** `namespace` is stored so that a file hydrated from the store without re-analysis still contributes its qualified names. Both fields are absent when the file declares no namespace. Qualified name construction uses namespace + separator + symbol name.
- **Spec (merged PHP):** hydration SHALL store compact analysis even when the parent has no namespace; the session qualified-name map MUST NOT store a namespace-less simple name such as `Parent`.
- **Code:** always stores compact analysis; fills the map only when `file.namespace` is truthy. Test: `in-memory-index-session.spec.ts` 76–97.
- **Interpretation A (tension):** “still contributes its qualified names” can be read as requiring hydrated files to remain lookup-able by name after incremental restore. A global PHP class `Parent` then has no map entry, so any consumer of `findSymbolByQualifiedName('Parent')` still misses it. The new hydration path makes analysis available without making the simple name a qualified identity.
- **Interpretation B (consistent):** a namespace-less file has no qualified names under the File-node construction rule (`namespace` + separator + name). Contributing qualified names applies only when `namespace` is present. Keeping `Parent` off the map preserves the pre-existing identity of the qualified-name map and matches the merged PHP requirement.

**D4 (symbol-model face).** Hierarchy relation semantics list `EXTENDS` / `IMPLEMENTS` / `OVERRIDES` and allow adapters to normalize inheritance-adjacent constructs into **these** relations. Trait `USES_TYPE` is a type-reference relation. Same two interpretations as D4 under language-adapter. `USES_TYPE` is already in the closed relation set, so this is not a new relation type. Traversal of trait composition depends on `USES_TYPE` being in `SYMBOL_TRAVERSAL_RELATION_TYPES` as a dependency edge, not as hierarchy.

**D9. Pass 1 hierarchy facts omit cross-file and `\Parent` parents**

- **Origin:** pre-existing Pass 1 same-file descriptors; this change completes fallback in Pass 2.
- **Spec (File analysis / hierarchy):** analysis facts should be sufficient for later relation building; hierarchy facts describe proven parent owners.
- **Code:** Pass 1 skips any parent name containing `\` and only binds same-file simple names (`2006–2044`). Pass 2 `addRelations` rebuilds facts/steps from emitted relations on non-compact sessions.
- **Interpretation A:** Pass 1 empty hierarchy for resolvable cross-file/`\Parent` syntax is incomplete evidence until Pass 2.
- **Interpretation B:** Pass 1 cannot see other files’ declarations; Pass 2 is the correct completion point. Merged PHP spec and design keep this split.

### Test Coverage

- File namespace optional/paired: `file-node.spec.ts` 193–214.
- Hydrated namespace-less analysis without map fill: `in-memory-index-session.spec.ts` 76–97.
- Hierarchy `EXTENDS` fact pairing: imported-hierarchy provenance test and fallback same-namespace test.
- Relation type closed set / shared arrays: existing symbol-model tests (graph lists omitted tests on those symbols).
- Qualified-name lookup including tests: session spec around lines 70–73.

### Missing Tests

- Symbol-model verify “File namespace is optional and paired” does not assert hydration of a namespace-less file or that the qualified-name map stays empty for `Parent`. That assertion exists only in the session test.
- No symbol-model test that a hydrated namespaced PHP file still contributes `Namespace\Name` to the qualified-name map (the File-node sentence’s positive case).
- No symbol-model test that trait `USES_TYPE` is or is not a hierarchy relation for traversal/overrides.

### Spec Dependency Chain

- Depends on: `default:_global/conventions`, `default:_global/error-handling-conventions`, `code-graph:document-model`.
- Depended on by: `code-graph:language-adapter`, `code-graph:php-language-adapter`, `code-graph:graph-path-identity`.
- This change does not modify `code-graph:symbol-model`.

---

## 3. `code-graph:workspace-integration`

### Requirements Summary

13 requirements. Workspace-prefixed identities, discovery, spec resolution, cross-workspace import resolution, gitignore, canonical package identity.

Change-relevant contracts:

- **FileNode path and workspace semantics:** `{workspaceName}:{relativeToCodeRoot}`; `path` is canonical identity.
- **SymbolNode ID includes workspace.**
- **Cross-workspace import resolution:** relative imports stay in the same workspace; package imports use published entry surfaces; **qualified names** — “a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol in any workspace through the exact qualified-name map”. Exact qualified-name lookup used by an import MUST NOT resolve to a test-file symbol. `SymbolIndex` holds all workspaces before Pass 2.
- **Canonical module and package resolution identity:** MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from uniqueness of a name.

### Implementation Status

| Requirement                                       | Status      | Notes                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FileNode path and workspace semantics             | implemented | Workspace-prefixed paths. Hierarchy cache uses `splitWorkspaceIdentity(filePath)?.workspace`.                                                                                                                                                                                                    |
| Drive letters are not workspace names             | implemented | `splitWorkspaceIdentity` returns null for drive-letter paths.                                                                                                                                                                                                                                    |
| SymbolNode ID includes workspace                  | implemented | Ids start with workspace-prefixed `filePath`.                                                                                                                                                                                                                                                    |
| SpecNode workspace field                          | implemented | Spec workspace stored.                                                                                                                                                                                                                                                                           |
| File discovery from codeRoot                      | implemented | Per-workspace discovery.                                                                                                                                                                                                                                                                         |
| Project-relative file lookup                      | implemented | `projectRelativePath` denormalized.                                                                                                                                                                                                                                                              |
| Workspace ownership is decided by discovery rules | implemented | Candidate/owner discovery.                                                                                                                                                                                                                                                                       |
| Spec resolution via SpecRepository                | implemented | Indexer pulls from repository.                                                                                                                                                                                                                                                                   |
| Cross-workspace import resolution                 | partial     | Package/relative/FQN import paths exist. PHP hierarchy fallback is same-workspace and does not use the any-workspace qualified-name map. See D1. Qualified-name map is not workspace-keyed (`qualifiedNameSymbolMap` is `Map<string, string>`); last write wins across workspaces. Pre-existing. |
| WorkspaceIndexTarget                              | implemented | Project graph config shape.                                                                                                                                                                                                                                                                      |
| Per-workspace IndexResult breakdown               | implemented | Per-workspace counts.                                                                                                                                                                                                                                                                            |
| .gitignore handling for codeRoot                  | implemented | VCS-root hierarchical ignore.                                                                                                                                                                                                                                                                    |
| Canonical module and package resolution identity  | partial     | Package imports do not use workspace-wide name uniqueness. PHP hierarchy fallback **does** use uniqueness of a simple name, scoped to caller workspace + namespace surface. See D2.                                                                                                              |

**Current PHP hierarchy workspace behaviour:**

- `lookupUniqueHierarchyCandidate` reads only `byWorkspace.get(workspace)` (`2388–2398`).
- Tests: `ws-b` child does not target `ws-a` namespaced `Parent` (`3197–3209`); `ws-b` `extends \Parent` does not target `ws-a` global `Parent` (`3212–3220`).
- `\Parent` does not call `findSymbolByQualifiedName`. Test asserts `findSymbolByQualifiedName('Parent')` is undefined (`2983`).
- PHP `use` imports still resolve through `qualifiedNames.get(imp.specifier)` with no workspace filter (`2117–2118`). That import path is unchanged by this change.

### Discrepancies

**D1. Any-workspace fully qualified PHP class identity vs same-workspace `\Parent`**

- **Origin:** any-workspace FQN import rule is **pre-existing**. Same-workspace `\Parent` hierarchy rule is **introduced-by-this-change** (merged PHP spec now states it explicitly).
- **Spec (workspace-integration Cross-workspace import resolution):** a fully qualified name that a language declares as a symbol identity (for example a PHP class) resolves to that symbol **in any workspace** through the exact qualified-name map.
- **Spec (merged PHP Namespaces):** a `use` import SHALL first resolve through the exact fully qualified name map; a qualified name is the language’s symbol identity, so an exact match in any workspace is the target. A short class name MUST NOT be matched across workspaces without the qualified name.
- **Spec (merged PHP unqualified hierarchy):** `\Parent` is a same-workspace global simple name. It MUST NOT be resolved as an any-workspace qualified-name identity, and the session qualified-name map MUST NOT store `Parent`.
- **Code:** hierarchy `\Parent` uses global-surface uniqueness inside the caller workspace. Import resolution still uses the any-workspace map for `use` specifiers. The map never stores namespace-less `Parent`, so even an import of `Parent` would miss a global class unless some other path fills it.
- **Interpretation A (contradiction):** `\Parent` is PHP’s fully qualified global class name. Workspace-integration and the PHP import rule say a PHP class FQN resolves in any workspace. Restricting `\Parent` hierarchy to the caller workspace, and keeping `Parent` off the map, contradicts any-workspace FQN identity. A unique global `Parent` in another workspace would be a valid FQN target under that reading.
- **Interpretation B (no contradiction):** workspace-integration’s example is a namespaced PHP class identity such as `App\Models\User`, which the map stores as `namespace\name`. `\Parent` / `Parent` is a global simple name, not a namespaced FQN. Hierarchy fallback is not an import. Same-workspace isolation matches “short class name MUST NOT be matched across workspaces” and the design non-goal “cross-workspace implicit hierarchy”. Import FQN lookup remains any-workspace.

**D2. Uniqueness of a name forbidden vs unique same-workspace hierarchy candidate**

- **Origin:** uniqueness prohibition is **pre-existing** in Canonical module and package resolution identity. Same-workspace uniqueness for hierarchy is **introduced-by-this-change**.
- **Spec:** resolution MUST NOT infer cross-workspace targets from a global same-name match, from a same-name match within the target workspace, or from the uniqueness of a name. Scenario “Unique name inside the target workspace is not enough” is about package imports whose entry surface does not publish the name.
- **Code:** fallback emits an edge only when exactly one class-like candidate exists on the caller workspace surface. Ambiguous names emit nothing (`3019–3052`). Other workspaces are ignored.
- **Interpretation A:** the prohibition is general: uniqueness of a name is never sufficient identity. PHP hierarchy fallback is name-uniqueness resolution and conflicts with Canonical module identity.
- **Interpretation B:** the prohibition governs cross-workspace / package import resolution, where uniqueness is not proof of publication. Same-workspace PHP hierarchy uniqueness is a language name-resolution rule, already used by same-namespace free calls in language-adapter (“Zero or many remaining candidates MUST yield no edge”). The fallback never crosses workspaces, so it does not infer a cross-workspace target from uniqueness.

**D10. Qualified-name map is not workspace-keyed**

- **Origin:** pre-existing. Change design lists the non-workspace-keyed qualified-name map as out of scope.
- **Spec:** FQN resolves in any workspace through the exact map; file/symbol identities are workspace-prefixed.
- **Code:** one `Map<string, string>` for production qualified names. Two workspaces declaring `App\Demo\Parent` overwrite. Hierarchy fallback is workspace-keyed and would not collide the same way.
- **Interpretation A:** any-workspace FQN lookup is intentional; collision is last-write-wins and is a separate identity bug.
- **Interpretation B:** workspace-prefixed identity requires the map key to include workspace, otherwise “any workspace” is nondeterministic when two workspaces share an FQN.

### Test Coverage

- Workspace-prefixed file/symbol identity: existing workspace/indexer tests.
- Drive-letter identity: `split-workspace-identity.spec.ts`.
- PHP hierarchy workspace isolation: adapter tests 3197–3220.
- Package import cross-workspace scenarios: existing indexer/package tests (not re-executed in this read-only audit).
- Test-file exclusion for hierarchy candidates: adapter test 3165–3194. Workspace-integration’s “exact qualified name declared only in a test file is not used” remains an **import** scenario.

### Missing Tests

- Workspace-integration verify has no scenario that distinguishes any-workspace FQN **imports** from same-workspace PHP **hierarchy** `\Parent`.
- No workspace-integration test that two workspaces sharing `App\Demo\Parent` produce a deterministic qualified-name map winner.
- No indexer-level test that incremental hydration of a namespaced parent in workspace A cannot satisfy a workspace B unqualified child (adapter unit test covers the in-memory session only).

### Spec Dependency Chain

- Depends on: `core:config`.
- Depended on by: `code-graph:php-language-adapter` (“workspace, Composer package, and path boundaries”).
- This change does not modify `code-graph:workspace-integration`.

---

## 4. `code-graph:graph-path-identity`

### Requirements Summary

3 requirements.

- **Portable separator normalization:** `toPortableGraphPath` replaces `\` with `/` without collapsing `.` / `..`. Graph identities and relation targets derived from filesystem strings MUST be normalized.
- **Absolute and UNC detection:** drive-letter, UNC, absolute helpers. Workspace identities MUST NOT be treated as absolute filesystem paths. Drive-letter paths MUST NOT parse as `workspace:path`.
- **resolveGraphPath:** portable resolve; preserve workspace prefix; win32 rules for drive/UNC/backslash bases; empty target is importer directory. Any filesystem `path.resolve` whose result is a graph key MUST go through `resolveGraphPath` or equivalent.

Constraints: helpers are pure; no I/O.

### Implementation Status

| Requirement                      | Status      | Notes                                                                                                                                                                                                                                                             |
| -------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portable separator normalization | implemented | `toPortableGraphPath` in `split-workspace-identity.ts` 61–63. Test asserts `src\\..\\secret` → `src/../secret`.                                                                                                                                                   |
| Absolute and UNC detection       | implemented | `isDriveLetterPath`, `isUncPath`, `isAbsoluteGraphFilesystemPath`; `splitWorkspaceIdentity` rejects drive letters.                                                                                                                                                |
| resolveGraphPath                 | partial     | Helper implements the portable contract and is used by PHP require/relative resolution (`resolveGraphPath` callers at php-language-adapter 390, 421, 4314). PSR-4 prepare still uses `path.resolve` (D7). Hierarchy fallback does not construct filesystem paths. |

**Change interaction:** the PHP hierarchy fallback keys candidates by workspace-prefixed `filePath` already stored on symbols/analysis. It does not join relative hierarchy names onto the filesystem. `\Parent` is a name, not a path. No new `path.resolve` was added on the fallback path. Graph-path-identity is therefore largely orthogonal to this change, except for the pre-existing PSR-4 prepare path.

### Discrepities

**D7 (path-identity face).** Spec: any `path.resolve` result used as a graph key MUST go through `resolveGraphPath` or equivalent portable output. Code: PSR-4 directory canonicalization uses `path.resolve` then `toPortableGraphPath`. Hierarchy fallback does not use that path.

- **Interpretation A:** `toPortableGraphPath` after `path.resolve` is equivalent portable output on POSIX hosts; Windows/UNC risk remains if `path.resolve` follows host rules.
- **Interpretation B:** the spec requires `resolveGraphPath` specifically so Windows CI matches POSIX; prepare-time `path.resolve` is a remaining consumer gap.

No new contradiction was found between merged PHP hierarchy fallback and graph-path-identity. The fallback never treats `\Parent` as a filesystem path.

### Test Coverage

- `packages/code-graph/test/domain/services/split-workspace-identity.spec.ts` covers backslash normalization, drive letters, workspace-prefixed relatives, Windows/UNC absolutes, empty target, and portable results.
- SQLite split-identity tests cover drive-letter and portable path basics.
- PHP adapter tests use `toPortableGraphPath` when asserting require/include targets.

### Missing Tests

- No test that PHP PSR-4 prepare uses `resolveGraphPath` (or an equivalent that applies win32 rules on Windows). Pre-existing gap.
- Graph-path-identity verify does not mention PHP hierarchy; none is required if hierarchy names stay off the filesystem.

### Spec Dependency Chain

- Depends on: `code-graph:symbol-model` (forward-slash file and symbol path identities).
- Depended on by: `code-graph:php-language-adapter` (portable resolve for require/include and absolute loader candidates).
- This change does not modify `code-graph:graph-path-identity`.

---

## Merged PHP spec vs these dependencies

Merged preview adds **Requirement: PHP unqualified and global hierarchy resolution** and keeps dependencies on all four specs.

| PHP fallback rule                            | language-adapter                                                                  | symbol-model                                                                                                          | workspace-integration                                                                | graph-path-identity     |
| -------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------- |
| Unqualified unique same-workspace parent     | Conforms to “emit when resolvable; drop otherwise” and unique-candidate call rule | Conforms if uniqueness is a language lookup, not a new identity                                                       | Tension with “MUST NOT infer from uniqueness of a name” (D2)                         | No path involvement     |
| `\Parent` same-workspace global surface      | Stricter specialization allowed                                                   | Global simple name is not a namespaced qualified name                                                                 | Tension with any-workspace PHP FQN (D1)                                              | `\Parent` is not a path |
| Do not fill qualified-name map with `Parent` | Qualified-name facet builds `namespace\name`                                      | Tension with hydration “contributes qualified names” (D3); consistent if namespace-less files have no qualified names | Map is the any-workspace FQN store; omitting `Parent` keeps `\Parent` off that store | N/A                     |
| Hydrate namespace-less compact analysis      | Session lookup availability                                                       | File analysis can carry language/symbols without namespace                                                            | Workspace still comes from path prefix                                               | N/A                     |
| Fallback is not import provenance            | Hierarchy evidence MAY carry import provenance when the route is an import        | `HierarchyFact.importProvenance.kind` is `'import'` only                                                              | Import resolution remains a separate Pass 2 path                                     | N/A                     |
| Trait fallback `USES_TYPE`                   | Tension with hierarchy extraction vocabulary (D4)                                 | Tension with hierarchy relation semantics (D4)                                                                        | N/A                                                                                  | N/A                     |
| Compact step without facts                   | Tension with hierarchy evidence consistency (D5)                                  | Compact analysis model allows dropping heavy state                                                                    | N/A                                                                                  | N/A                     |

Built-in adapter specialization allows the PHP spec to be stricter than language-adapter. It does not authorize the PHP spec to contradict workspace-integration if `\Parent` is classified as an any-workspace FQN. That classification is the open D1 question.

---

## Summary counts

| Metric        | Count                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| Requirements  | 80 (language-adapter 40 + symbol-model 24 + workspace-integration 13 + graph-path-identity 3) |
| Implemented   | 72                                                                                            |
| Partial       | 8                                                                                             |
| Missing       | 0                                                                                             |
| Discrepancies | 9                                                                                             |
| Missing tests | 12                                                                                            |

**Partial requirements (8):** language-adapter Hierarchy extraction; language-adapter Hierarchy evidence consistency; language-adapter Import specifier resolution; symbol-model Hierarchy relation semantics; workspace-integration Cross-workspace import resolution; workspace-integration Canonical module and package resolution identity; graph-path-identity resolveGraphPath. Symbol-model File node is **implemented**; D3 is a wording tension, not a File-node implementation miss under the namespace-plus-name construction rule.

**Discrepancy tally (unique):** 9

1. D1 any-workspace FQN vs same-workspace `\Parent` (introduced PHP rule vs pre-existing workspace rule)
2. D2 uniqueness prohibition vs same-workspace hierarchy uniqueness (introduced fallback vs pre-existing canonical identity)
3. D3 hydration wording vs namespace-less map fill (introduced hydration store; pre-existing map rule)
4. D4 trait `USES_TYPE` vs hierarchy relation types (pre-existing; extended by this change)
5. D5 compact sessions omit hierarchy facts (pre-existing)
6. D7 PSR-4 `path.resolve` (pre-existing; out of change scope)
7. D8 session hydration edit vs new-language session rule (introduced)
8. D9 Pass 1 hierarchy facts omit cross-file/`\Parent` (pre-existing split; change completes Pass 2)
9. D10 qualified-name map not workspace-keyed (pre-existing; out of change scope)

**Missing tests (12):**

1. language-adapter verify lacks PHP unqualified/`\Parent` hierarchy scenarios
2. compact `\Parent` resolution step not asserted
3. compact production hierarchy facts vs language-adapter evidence requirement
4. trait fallback non-compact hierarchy facts of kind `trait`
5. symbol-model verify lacks namespace-less hydration / map-fill assertion
6. symbol-model lacks hydrated namespaced qualified-name contribution assertion
7. symbol-model lacks trait `USES_TYPE` traversal/override classification test
8. workspace-integration lacks FQN-import vs hierarchy-`\Parent` distinction
9. workspace-integration lacks dual-workspace FQN map collision test
10. indexer-level cross-workspace hydrated hierarchy isolation
11. PHP PSR-4 prepare `resolveGraphPath` / Windows portable resolve
12. implements/trait fallback tests do not assert absence of `importProvenance` (extends cases do)

**Introduced-by-this-change vs pre-existing**

- Introduced or newly explicit: D1 (PHP now states `\Parent` is not any-workspace FQN), D2 (hierarchy uniqueness fallback), D3 (always store hydrated analysis; map still unfilled), D4 extension to fallback trait edges, D8 (session hydration edit).
- Pre-existing: D5 compact facts, D7 PSR-4 `path.resolve`, D9 Pass 1 same-file descriptors, D10 non-workspace-keyed map, D4 original trait `USES_TYPE` mapping.

**Bottom line for the change vs dependencies:** current code matches the merged PHP fallback rules (unqualified order, `\Parent` global surface, same-workspace uniqueness, namespace-less hydration without map fill, fallback metadata without import provenance). Those rules sit cleanly on language-adapter “resolvable or drop” and symbol-model namespace pairing under interpretation B. They remain in tension with workspace-integration any-workspace PHP FQN identity and uniqueness prohibition, and with the shared hierarchy vocabulary’s treatment of trait `USES_TYPE`, unless those dependency sentences are read as import-only / namespaced-FQN-only / composition-as-`USES_TYPE`.
