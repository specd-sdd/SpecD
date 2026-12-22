# Design: graph-flows-03b-php-unqualified-hierarchy

## Non-goals

- Cross-workspace implicit hierarchy. A class-like declaration in another workspace never matches on namespace string plus simple name.
- Framework-specific hierarchy recognizers.
- Changing the qualified-name lookup algorithm for relative names such as `Other\Base` or nested leading-backslash names such as `\A\Base`. Those stay on `session.findSymbolByQualifiedName`. This follow-up documents and tests the existing current-namespace prefix; it does not rewrite that lookup.
- Filling the session qualified-name map with namespace-less simple names such as `Parent`.
- Rebuilding Pass 2 relations for unchanged child files during an incremental run. Those children show the new edges after they are reanalyzed or the graph is fully reindexed.
- Changing `deriveCrossFileOverrideRelations`. Once the new `EXTENDS` and `IMPLEMENTS` edges exist, that method already derives cross-file `OVERRIDES`.
- Same-file `addPhpOverrideRelationsFromState` for a cross-file parent. That helper stays limited to a same-file `localTarget`.
- Treating `\Parent` as an any-workspace qualified-name identity.
- Changing `code-graph:workspace-integration`. `\Parent` remains a same-workspace global simple name, not an any-workspace FQN.
- Pre-existing Composer prepare-once I/O counts, PSR-4 `path.resolve` handling, and the non-workspace-keyed qualified-name map.
- Rewriting Pass 1 hierarchy descriptors. Cross-file imported and fallback parents are completed in Pass 2 through `session.addRelations`.
- Changing trait `USES_TYPE` mapping. Trait composition stays `USES_TYPE` with `hierarchyKind: 'trait'`.
- Adding a new `ImportDeclarationKind` or a new field on `ImportDeclaration`.
- Changing `createImportedHierarchyMetadata` in `reference-fact-helpers.ts`. That helper stays reserved for a proven class-like `use` import.
- Rewriting older non-GWT titles in touched test files, except new cases added by this follow-up.
- Remaining Pass 1 symbol walk after the AST index, and compact `HierarchyFact` omission versus `language-adapter`.

## Affected areas

### `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`

Production hierarchy resolution is already implemented. This follow-up leaves adapter production code unchanged unless a strengthened test fails.

**`PhpLanguageAdapter.extractNamespaceUse`** (line 3643)

Current signature, which this follow-up keeps:

```ts
private extractNamespaceUse(astIndex: AstKindIndex, imports: ImportDeclaration[]): void
```

Current behaviour: records simple, qualified, aliased, and grouped class-like `use` forms as `ImportDeclarationKind.Named`. Omits `use function` and `use const`, so those declarations do not occupy class-hierarchy step 1. Helpers `isPhpFunctionOrConstUse`, `collectPhpClassLikeUseClauses`, `phpNamespaceUseGroupPrefix`, `parsePhpClassLikeUseClause`, and `phpClassLikeUseSpecifier` already implement that extraction.

Follow-up: leave extraction unchanged unless a new occupancy test fails.

Callers and risk: `specd graph impact --symbol extractNamespaceUse --direction dependents` reports **HIGH**. The direct caller is `analyzeFile`. Wider files are the code-graph barrel, `pass1-worker-child.ts`, and SDK index/search orchestration. Those wider files do not need edits. The public adapter API stays unchanged.

**`PhpLanguageAdapter.resolveWrittenType`** (line 2812)

Current signature, which this follow-up keeps:

```ts
private resolveWrittenType(
  written: string,
  analysis: FileAnalysis,
  context: RelationBuildContext,
  infos: readonly SerializedPhpTypeInfo[],
  infoByName: ReadonlyMap<string, SerializedPhpTypeInfo>,
): {
  importedId: string | undefined
  qualifiedId: string | undefined
  localTarget: SerializedPhpTypeInfo | undefined
  fallbackId: string | undefined
  fallbackReason: 'php-same-namespace' | 'php-global-namespace' | undefined
}
```

Current behaviour:

- A leading-backslash simple name such as `\Parent` uses the global surface, does not consult a `use` alias of the short name, and looks up same-file types only when the caller has no namespace. It returns `importedId: undefined` and `qualifiedId: undefined`.
- An unqualified name looks for `analysis.imports` where `kind === ImportDeclarationKind.Named && localName === written`. If that matching `use` exists and `importMap` has a target, the imported id wins. If that matching `use` exists and the import is unresolved, resolution stops with no imported id, no same-file target, and no fallback. Only when no matching named `use` exists does it keep same-file then unique surface candidate.
- A name that contains `\` and is not a leading-backslash simple name stays on `session.findSymbolByQualifiedName`. A leading `\` is stripped. Otherwise the first segment is rewritten through `analysis.imports.find((declaration) => declaration.localName === first)`. When no alias matches and the caller declares a namespace, the relative name is prefixed with that namespace: `class Child extends Other\Base` in `namespace App\Demo` looks up `App\Demo\Other\Base`. A namespace-less caller looks up `Other\Base`. The hit is stored in `qualifiedId`. `importedId` is `undefined` on that branch.

Follow-up: keep this algorithm. Strengthen tests so a namespaced caller is proven to look up the current-namespace prefix and not to fall back to unqualified `Base`. Change production code only if that assertion fails.

Callers and risk: `specd graph impact --symbol resolveWrittenType --direction dependents` reports **HIGH**. The direct caller is `extractHierarchyRelationsFromState`. Wider files are the code-graph barrel, `pass1-worker-child.ts`, and SDK index/search orchestration. Those wider files do not need edits. The public adapter API stays unchanged.

If a test fails and JSDoc is updated, it MUST state that a relative qualified name inside a declared namespace is looked up with the current-namespace prefix, that a namespaced caller MUST NOT treat `Other\Base` as unqualified `Base`, that a qualified-name identity hit is returned as `qualifiedId`, and that a no-`use` qualified-name hit is not an import.

**`PhpLanguageAdapter.extractHierarchyRelationsFromState`** (line 2605)

Keep the current loops over `extendsNames`, `implementsNames`, and `traitNames`. Target selection stays:

```ts
const { importedId, qualifiedId, localTarget, fallbackId, fallbackReason } =
  this.resolveWrittenType(...)
const targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId
```

Keep `addPhpOverrideRelationsFromState` limited to a present `localTarget`.

**`PhpLanguageAdapter.hierarchyClauseMetadata`** (line 2735)

Current signature, which this follow-up keeps:

```ts
private hierarchyClauseMetadata(input: {
  readonly importedId: string | undefined
  readonly qualifiedId: string | undefined
  readonly fallbackId: string | undefined
  readonly fallbackReason: 'php-same-namespace' | 'php-global-namespace' | undefined
  readonly targetId: string
  readonly precedence: number
  readonly clauseRange: SourceRange | undefined
  readonly requestedName: string
  readonly trait: boolean
}): Readonly<Record<string, unknown>>
```

Current metadata rules, in this order:

1. If `importedId === targetId` and `clauseRange` exists, call `createImportedHierarchyMetadata`. Trait use still adds `hierarchyKind: 'trait'`.
2. Else if `fallbackId === targetId`, write fallback metadata with `precedence`, optional `reason`, optional `sourceRange`, and no `importProvenance`.
3. Else if `qualifiedId === targetId`, write `{ precedence, sourceRange?, hierarchyKind? }` with no `importProvenance` and no fallback `reason`.
4. Else keep `{ precedence }`, or `{ precedence, hierarchyKind: 'trait' }` for trait use.

Follow-up: leave metadata unchanged. Non-compact tests MUST prove that an emitted no-`use` qualified-name edge has matching shared hierarchy evidence.

Callers and risk: `specd graph impact --symbol hierarchyClauseMetadata --direction dependents` reports **HIGH**. The direct caller is `extractHierarchyRelationsFromState`. Wider files again are the code-graph barrel, `pass1-worker-child.ts`, and SDK orchestration. Those wider files do not need edits.

**`PhpLanguageAdapter.getOrBuildHierarchyCandidateGroups`** (line 2423)

Current signature, which this follow-up keeps:

```ts
private getOrBuildHierarchyCandidateGroups(
  session: IndexSession,
): PhpHierarchyCandidateGroups
```

Current behaviour: returns cached `session.getAdapterState('php-hierarchy-candidate-groups')` when present. Otherwise it iterates `session.getAllFilePaths()` once, reads `session.getAnalysis(filePath)` and session symbols, skips non-PHP and test-category files, groups top-level class-like symbols by workspace, namespace surface, and simple name, and stores the groups on the session. It does not read the filesystem.

Follow-up: leave the builder unchanged unless the new Pass 2 I/O assertion fails. The new test MUST enter this builder through a hierarchy clause and MUST spy filesystem APIs around `buildRelations`.

Callers and risk: `specd graph impact --symbol getOrBuildHierarchyCandidateGroups --direction dependents` reports **HIGH**. The direct caller is `lookupUniqueHierarchyCandidate`. Wider files are the code-graph barrel, `pass1-worker-child.ts`, and SDK orchestration. Those wider files do not need edits.

**`PhpLanguageAdapter.getOrBuildNamespaceSymbolGroups`**

Leave this cache unchanged. It still skips empty namespaces and still serves same-namespace calls. Hierarchy uses a separate cache.

**`PhpLanguageAdapter.buildRelations`** (line 2302)

No signature change. It already calls `extractHierarchyRelationsFromState` and `session.addRelations` for `EXTENDS`, `IMPLEMENTS`, and trait `USES_TYPE`. Compact `addRelations` still records a hierarchy step from child, parent, kind, and `precedence`.

**`PhpLanguageAdapter.resolveImports`**

Leave import resolution unchanged. `importMap` still stores only resolved targets. Hierarchy resolution reads the written `analysis.imports` list to detect an unresolved matching class-like `use`.

**Existing private helpers on `PhpLanguageAdapter`**

See New constructs. This follow-up adds no new exported symbols.

### `packages/code-graph/src/application/use-cases/in-memory-index-session.ts`

**`InMemoryIndexSession.hydratePersistedFile`** (line 278)

Keep the implemented behaviour: always register the file and symbols, and always store compact analysis after hydration, including when `file.namespace` is absent or empty. Qualified-name map fill stays behind `if (file.namespace)`. Simple names such as `Parent` are not inserted into that map. After hydration, `getAnalysis` returns that compact analysis, with no namespace when the persisted file has none.

Impact: `hydratePersistedFile` is **MEDIUM**. Direct dependents are `index-code-graph.ts` hydration sites. Signature stays the same. Callers remain compatible. This follow-up does not change hydration.

**`registerAnalysis`** already stores compact analysis for a freshly registered namespace-less file. Leave that path unchanged. Leave the qualified-name fill rule unchanged.

**`getHierarchyFacts`** (line 601) returns the non-compact hierarchy facts used by the new qualified-name assertions. Leave that method unchanged.

### Tests and docs

- `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts` — keep the `unqualified and global hierarchy resolution` describe block. Keep existing occupancy, function/const, imported-`use`, incremental, and compact cases. Strengthen `extends Other\Base` so a namespaced caller in `App\Demo` looks up `App\Demo\Other\Base`, does not target `Other\Base` or a same-surface decoy `Base`, and a global caller still targets `Other\Base` with precedence, source range, no import provenance, and matching non-compact hierarchy facts. Strengthen `extends \A\Base` with the same non-compact fact assertions. Add a Pass 2 filesystem spy around `buildRelations` for a PHP file that writes an unqualified or qualified hierarchy clause. Keep the resolved `use Other\Ns\Parent;` case asserting `importProvenance.kind === 'import'`.
- `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts` — keep the hydrated namespace-less analysis assertions and the given/when/then title.
- `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts` — keep the PHP indexer case. Assert fallback `EXTENDS` through `store.getExtendedTargets(childClass.id)` and `OVERRIDES` through `getOverriddenTargets`.
- `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts` — keep both incremental PHP cases: namespace-less `extends Parent` and namespaced `extends \Parent` after hydrating a namespace-less parent.
- `packages/code-graph/test/helpers/make-mock-spec-repository.ts` — keep the complete `SpecRepository` mock with bound methods.
- `docs/code-graph/index.md` — keep the imported-hierarchy occupancy sentences. Restrict the closing “not import provenance” sentence to fallback and no-`use` qualified-name edges so a resolved matching class-like `use` still keeps import provenance. State that a namespaced relative name such as `Other\Base` is looked up with the current-namespace prefix.
- `docs/code-graph/language-adapters.md` — keep the PHP / hierarchy pointer that names the unqualified and `\Parent` same-workspace rule and links to the `index.md` section. The pointer already says the fallback is not import provenance; leave that sentence.

`packages/code-graph/src/application/use-cases/index-code-graph.ts` still collects this run's Pass 2 `EXTENDS` and `IMPLEMENTS` into `hierarchyTargetsByType` and calls `deriveCrossFileOverrideRelations`. No edit is required there unless a test shows the new edges never reach that map.

File-level `specd graph impact --file code-graph:src/infrastructure/tree-sitter/php-language-adapter.ts --direction dependents` reports **CRITICAL** because the adapter file is a composition and SDK entry. Planned edits stay inside tests and docs unless a strengthened assertion fails. Public adapter signatures stay unchanged.

`specd graph impact --file code-graph:test/infrastructure/tree-sitter/php-language-adapter.spec.ts --direction dependents` reports **HIGH**. Direct dependents are isolated-index-worker classification and composition files. Those files do not need edits.

Hotspots at HIGH and above remain core and CLI ports, plus PHP `nodeKind`. They are outside this edit.

## New constructs

All hierarchy cache constructs already live in `packages/code-graph/src/infrastructure/tree-sitter/php-language-adapter.ts`. None are exported. This follow-up adds no new files and no new exported symbols.

Existing cache constructs, kept as-is:

```ts
/** Session state key caching class-like hierarchy candidates for Pass 2. */
const PHP_HIERARCHY_CANDIDATE_GROUPS_KEY = 'php-hierarchy-candidate-groups'

/** Empty string is the global-namespace surface. */
type PhpHierarchySurface = string

interface PhpHierarchyCandidateGroups {
  readonly byWorkspace: ReadonlyMap<
    string,
    ReadonlyMap<PhpHierarchySurface, ReadonlyMap<string, readonly SymbolNode[]>>
  >
}
```

```ts
/**
 * Returns whether a written hierarchy name is a leading-backslash global simple name.
 * @param written - Clause spelling.
 * @returns True for names such as `\Parent`. False for `\A\Base` and `Other\Base`.
 */
function isPhpLeadingBackslashSimpleName(written: string): boolean

/**
 * Returns the simple name of a leading-backslash global spelling.
 * @param written - Spelling that starts with `\` and contains no further `\`.
 * @returns The remainder after the leading `\`.
 */
function phpLeadingBackslashSimpleName(written: string): string
```

```ts
/**
 * Builds or returns the session-cached class-like hierarchy candidate groups.
 * Includes the global-namespace surface and hydrated files whose analysis has no namespace.
 * Uses session files, compact analysis, and session symbols only. Does not read the filesystem.
 * @param session - Current indexing session.
 * @returns Workspace-keyed candidate groups.
 */
private getOrBuildHierarchyCandidateGroups(
  session: IndexSession,
): PhpHierarchyCandidateGroups

/**
 * Looks up exactly one class-like candidate on one workspace surface.
 * @param session - Current indexing session.
 * @param workspace - Caller workspace.
 * @param surface - Declared namespace, or `''` for the global surface.
 * @param simpleName - Unqualified type name.
 * @returns The unique candidate id, or undefined when the count is not one.
 */
private lookupUniqueHierarchyCandidate(
  session: IndexSession,
  workspace: string,
  surface: PhpHierarchySurface,
  simpleName: string,
): string | undefined
```

Invariants for the cache:

- Built once per indexing session via `session.getAdapterState` / `session.setAdapterState`.
- Iterates `session.getAllFilePaths()` once.
- Reads symbols from `session.getAnalysis(filePath)?.symbols ?? session.findSymbolsByFile(filePath)`.
- Includes a file only when its language is `php`. Language comes from `getAnalysis(filePath)?.language`. After hydration, every hydrated file has analysis, so language is available.
- Skips `session.getFileCategory(filePath) === 'test'`.
- Keeps only symbols with `parentId === undefined` and `isPhpClassLikeKind(symbol.kind)`. Class-like means `SymbolKind.Class`, `Interface`, `Enum`, and `Type`. PHP traits are projected as `SymbolKind.Type`.
- Surface is `analysis.namespace` when that string is non-empty; otherwise `''`.
- Workspace comes from `splitWorkspaceIdentity(filePath)?.workspace`. Skip a file whose workspace cannot be determined.
- Does not read another file's `parserState` or `typeInfos`.
- Does not call `findSymbolsByName` without a workspace filter. Prefer the grouped cache over `findSymbolsByName`.
- Does not read the filesystem.

## Data models & Contracts

`ImportDeclaration` stays unchanged:

| Field          | Meaning for a class-like PHP `use`                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| `localName`    | Alias after `as`, otherwise the imported simple name. Occupancy matches this against the unqualified hierarchy name. |
| `originalName` | Last segment of `specifier`.                                                                                         |
| `specifier`    | Fully written imported name, including the group prefix for grouped uses.                                            |
| `isRelative`   | Always `false` for namespace `use`.                                                                                  |
| `kind`         | `ImportDeclarationKind.Named`.                                                                                       |

Function and const uses are omitted from `analysis.imports`. They are not recorded under another kind.

Resolution result:

| Field            | Meaning                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `importedId`     | Target proven by a resolved class-like `use` import of an unqualified written name.                                                                                                     |
| `qualifiedId`    | Target proven by `session.findSymbolByQualifiedName` for a relative or nested leading-backslash name.                                                                                   |
| `localTarget`    | Same-file type info when the same-file map proves the target and no matching class-like `use` occupies the unqualified name, or when a qualified-name hit is the same-file declaration. |
| `fallbackId`     | Unique same-workspace class-like id from the hierarchy cache.                                                                                                                           |
| `fallbackReason` | `php-same-namespace` or `php-global-namespace`.                                                                                                                                         |

Import provenance kind `import` is set only when `importedId === targetId` and a clause range exists. A `qualifiedId` hit MUST NOT set `metadata.importProvenance`. A fallback edge MUST NOT set `metadata.importProvenance`. `createImportedHierarchyMetadata` remains reserved for a proven class-like `use` import.

On a non-compact session, an emitted fallback edge and an emitted no-`use` qualified-name edge MUST have a matching `HierarchyFact` with the same child, parent, kind, precedence, and recorded source range, and with `importProvenance` absent.

Clause spellings:

| Written name | Path                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Parent`     | Unqualified: written matching class-like `use`, same-file, then unique surface candidate. An unresolved matching class-like `use` stops with no edge. Simple, aliased, qualified, and grouped class-like uses occupy step 1. `use function` / `use const` do not. A resolved matching `use` sets import provenance. |
| `\Parent`    | Leading-backslash global simple name: do not consult a `use` alias of `Parent`; same-file only if the caller is global; then unique same-workspace global candidate. Not an any-workspace qualified-name lookup. Not import provenance.                                                                             |
| `\A\Base`    | Existing qualified path after stripping the leading `\`. Hit stored in `qualifiedId`. Not import provenance.                                                                                                                                                                                                        |
| `Other\Base` | Existing qualified path. No simple-name fallback. If the caller declares namespace `App\Demo` and no alias rewrites the first segment, look up `App\Demo\Other\Base`. If the caller has no namespace, look up `Other\Base`. Hit stored in `qualifiedId`. Not import provenance.                                     |

Namespace surface:

- Caller namespace non-empty, unqualified name: that namespace.
- Caller has no namespace, unqualified name: global surface `''`.
- Leading-backslash simple name: always global surface `''`.

## Approach & Execution flow

Pass 1, for each PHP file:

1. `analyzeFile` parses the file and builds `astIndex`.
2. `extractNamespaceUse` records every class-like `use` and omits function/const uses.
3. The rest of Pass 1 stays unchanged.

Pass 2:

1. `buildRelations` reads `typeInfos` from the staged analysis of the current file. Compact session copies of other files do not keep PHP `typeInfos`.
2. For each hierarchy clause, `extractHierarchyRelationsFromState` calls `resolveWrittenType`.
3. `resolveWrittenType` classifies `written`:
   1. If `written` is a leading-backslash simple name, set `simpleName` to the remainder and `surface` to `''`. Do not treat a `use` alias of the short name as a match for `\Parent`. Look up same-file `infoByName.get(simpleName)` only when the calling file has no namespace. If that misses, look up the unique global candidate. Return `importedId: undefined` and `qualifiedId: undefined`.
   2. If `written` contains no `\`:
      1. Detect a matching class-like named `use` with `analysis.imports.find((declaration) => declaration.kind === ImportDeclarationKind.Named && declaration.localName === written)`.
      2. `importedId = context.resolvedImports.importMap.get(written)`.
      3. If a matching named `use` exists and `importedId` is defined, return that imported id, `qualifiedId: undefined`, and the same-file `localTarget` if present. Leave fallback empty.
      4. If a matching named `use` exists and `importedId` is undefined, return no target and no fallback.
      5. If no matching named `use` exists, `localTarget = infoByName.get(written)`. If that is present, return it and leave fallback empty.
      6. Otherwise determine the surface from `analysis.namespace`. Look up the unique candidate in the caller's workspace. Set `fallbackReason` to `php-same-namespace` or `php-global-namespace`. Return `qualifiedId: undefined`.
   3. If `written` contains `\` and is not a leading-backslash simple name, keep the current qualified algorithm:
      1. If `written` starts with `\`, look up `written.slice(1)`.
      2. Else rewrite the first segment through a matching `analysis.imports` alias when present.
      3. Else if `analysis.namespace` is non-empty, look up `${analysis.namespace}\\${written}`.
      4. Else look up `written`.
      5. Store the session hit in `qualifiedId`, set `importedId: undefined`, and return `fallbackId: undefined`.
4. `getOrBuildHierarchyCandidateGroups` builds the cache on first use in the session, from session files, compact analysis, and session symbols only.
5. If `lookupUniqueHierarchyCandidate` finds zero or more than one candidate, `fallbackId` stays undefined and no edge is emitted.
6. `extractHierarchyRelationsFromState` sets `targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId` and emits the edge with the metadata rules above.
7. `buildRelations` still passes hierarchy relations to `session.addRelations`.
8. The indexer still derives cross-file `OVERRIDES` from this run's `EXTENDS` and `IMPLEMENTS`.

Hydration, executed before Pass 2 of an incremental run:

1. `hydratePersistedFile` registers the file and lightweight symbols as today.
2. Always `this.analyses.set(file.path, compactAnalysis)`.
3. Compact analysis includes `namespace` and `namespaceSeparator` only when `file.namespace` is present.
4. Qualified-name map fill remains inside `if (file.namespace)`.

This follow-up changes tests and docs. Production JSDoc on `getOrBuildHierarchyCandidateGroups` MAY add that the builder does not read the filesystem if a production edit is otherwise required. Do not change production resolution unless a strengthened test fails.

## Error handling & Edge cases

This change emits no new thrown errors. Unresolved hierarchy stays a missing edge.

- Zero candidates: no edge.
- Two or more class-like candidates on the same surface and workspace: no edge.
- Function homonym: ignored; a unique class-like candidate still resolves.
- Enum candidate: a unique enum is a class-like hierarchy target.
- `implements` of a unique class, or trait use of a unique class: allowed. No extra kind filter.
- Test-category file: excluded from the candidate set. A test file may still be the caller and may resolve to a unique non-test candidate.
- Other workspace with the same namespace and simple name: ignored.
- Same-file declaration plus another same-surface declaration: same-file wins; exactly one edge.
- Namespace-less same-file `Parent` plus another global `Parent`: `extends \Parent` targets the same-file `Parent`; exactly one edge.
- Namespaced same-file `Parent` plus a unique global `Parent`: `extends \Parent` targets the global `Parent`, not the namespaced same-file declaration.
- Resolved class-like `use` import of a different `Parent`: import wins; no fallback edge; import provenance is set.
- Unresolved matching class-like `use` of local name `Parent`, including `use Other\Ns\Missing as Parent;`, `use Parent;`, `use Other\Ns\Parent;`, and `use Other\Ns\{Missing as Parent};`: no edge, even when exactly one same-surface `Parent` exists.
- `use function Other\Ns\Parent;` or `use const Other\Ns\Parent;` with no matching class-like `use`: unique same-surface class `Parent` still resolves.
- Relative `Other\Base` from namespace `App\Demo` with only `Other\Base` indexed: look up `App\Demo\Other\Base`; emit no edge to `Other\Base` and no edge to a same-surface decoy `Base`.
- Relative `Other\Base` from namespace `App\Demo` when `App\Demo\Other\Base` is indexed: emit `EXTENDS` to `App\Demo\Other\Base`, not to `Other\Base`.
- Relative `Other\Base` from a namespace-less caller: look up `Other\Base`; emit that edge with precedence, recorded source range, no import provenance, and matching non-compact hierarchy facts.
- Nested `\A\Base` with a unique `A\Base`: qualified path; not import provenance; matching non-compact hierarchy facts.
- Hydrated global parent: hydration stores compact analysis with no namespace, `getAnalysis` returns that analysis, and the cache includes the parent.
- Compact session: parent `typeInfos` are absent; lookup uses session symbols only. Compact `\Parent` still records a hierarchy resolution step.
- Incremental run that does not reanalyze the child: old edges remain until the child is reanalyzed or the graph is fully reindexed.
- Incremental run that hydrates a namespace-less parent and reanalyzes a child that writes `extends Parent` or `extends \Parent`: the fallback edge is present.
- Missing caller workspace identity: emit no fallback edge.
- Grouped clause whose imported spelling cannot be read: skip that clause; do not invent a local name.
- Qualified-name miss: no edge. Do not fall back to simple-name matching.
- Pass 2 hierarchy candidate groups: no filesystem read. A spy on `fs.readFileSync`, `fs.existsSync`, and `fs.realpathSync` around `buildRelations` for a hierarchy clause MUST remain uncalled.

## Key decisions

- **Separate hierarchy cache.** Reusing `getOrBuildNamespaceSymbolGroups` is rejected because that cache skips empty namespaces, includes functions, and reads namespace only from `getAnalysis`.
- **Always store hydrated analysis.** Treating `getAnalysis === undefined` as global is rejected because it cannot distinguish a hydrated global file from a file that was never analysed. Storing analysis without filling the qualified-name map keeps `\Parent` off that map.
- **Do not fill the qualified-name map with global simple names.** That would change `findSymbolByQualifiedName('Parent')` for every consumer.
- **`\Parent` is a global-surface lookup, not a qualified-map lookup.** PHP treats `\Parent` as global even when a `use Parent` exists. It stays inside the caller's workspace and is not an any-workspace FQN.
- **A matching `use` is the written class-like import.** Detecting occupancy only through resolved `importMap` is rejected because an unresolved import would fall through to same-surface lookup.
- **Extract simple and grouped class-like uses.** Occupancy reads `analysis.imports`. Those written forms are already recorded there.
- **Omit `use function` and `use const` from `analysis.imports`.** PHP keeps those imports out of the class namespace.
- **Split `importedId` from `qualifiedId`.** Reusing `importedId` for a qualified-name hit is rejected because `hierarchyClauseMetadata` treats `importedId === targetId` as a proven import.
- **Keep PHP relative-name prefixing.** Looking up namespaced `Other\Base` as the unprefixed identity `Other\Base` is rejected because existing PHP relative-name resolution prefixes the current namespace. Falling back to unqualified `Base` is also rejected.
- **Prove the namespaced relative lookup with both a miss and a prefixed hit.** Asserting only that a namespaced child does not target a decoy `Base` is rejected because it does not show that the adapter looked up `App\Demo\Other\Base`.
- **Do not label fallback edges or no-`use` qualified-name hits as imports.** `createImportedHierarchyMetadata` writes `importProvenance.kind: 'import'`. Docs MUST keep that provenance on a resolved matching class-like `use`.
- **Prove no-`use` qualified-name evidence on a non-compact session.** Relation metadata alone is rejected because the requirement also needs matching shared hierarchy facts.
- **Spy Pass 2 filesystem APIs on a hierarchy clause.** Reusing the existing Composer I/O tests is rejected because those fixtures have no `extends`, `implements`, or trait-use clause and never enter `getOrBuildHierarchyCandidateGroups`.
- **Do not filter by clause kind.** Matches the agreed PHP class-like set. Verification uses a mismatched class-like kind so a hidden kind filter would fail.
- **Same workspace only.** Matches the same-namespace call contract.
- **Prove fallback evidence in tests.** Non-compact sessions assert `getHierarchyFacts()`. Compact sessions assert `getResolutionSteps()`. Fallback metadata asserts `precedence` and recorded `sourceRange`.

## Trade-offs

- Unchanged child files keep old missing edges after an incremental index → Document that a full reindex, or reanalysis of the child, is required. Do not rebuild every unchanged PHP file in this change.
- Compact `addRelations` drops hierarchy facts from memory → Keep `precedence` on the relation so the hierarchy step is still recorded. Tests that inspect `getHierarchyFacts()` must use a non-compact session, matching the existing imported-hierarchy provenance test.
- HIGH blast radius on `resolveWrittenType`, `hierarchyClauseMetadata`, and `getOrBuildHierarchyCandidateGroups`, CRITICAL file-level impact on the adapter file → Keep the public adapter API unchanged and confine this follow-up to tests and docs unless a strengthened assertion fails.
- Namespaced `extends Other\Base` may emit no edge when only `Other\Base` exists → Accept that. PHP relative lookup prefixes the current namespace. The global caller still proves the unprefixed qualified hit.
- Hydration stores analysis objects for namespace-less files → Store the same compact shape `registerAnalysis` already uses under `compactMemory`, without parser state.
- `workspace-integration` any-workspace FQN identity remains readable as applying to every qualified name → Keep `\Parent` as a same-workspace global simple name in the PHP adapter. Do not change `workspace-integration` in this change.

## Spec impact

`specd graph impact --spec code-graph:php-language-adapter --direction dependents` reports **LOW** and no dependent specs. Direct spec dependencies remain `code-graph:language-adapter`, `code-graph:symbol-model`, `code-graph:workspace-integration`, and `code-graph:graph-path-identity`. Those specs do not need requirement changes: this work stays inside PHP adapter hierarchy resolution, class-like `use` extraction, and session hydration of namespace-less files.

The imported-hierarchy provenance rule remains in force for real resolved class-like `use` imports. Fallback edges and no-`use` qualified-name hits are hierarchy paths that are not imports. An unresolved matching class-like `use` occupies the import step and emits no hierarchy edge.

## Dependency map

```mermaid
graph LR
  analyzeFile --> extractNamespaceUse
  extractNamespaceUse --> analysisImports[analysis.imports]
  buildRelations --> extractHierarchyRelationsFromState
  extractHierarchyRelationsFromState --> resolveWrittenType
  analysisImports --> resolveWrittenType
  resolveWrittenType --> getOrBuildHierarchyCandidateGroups
  resolveWrittenType --> findSymbolByQualifiedName
  getOrBuildHierarchyCandidateGroups --> hydratePersistedFile
  getOrBuildHierarchyCandidateGroups --> findSymbolsByFile
  extractHierarchyRelationsFromState --> hierarchyClauseMetadata
  hierarchyClauseMetadata --> createImportedHierarchyMetadata
  extractHierarchyRelationsFromState --> addRelations
  addRelations --> deriveCrossFileOverrideRelations
```

```
┌──────────────────────────┐
│ analyzeFile              │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ extractNamespaceUse      │
│  [HIGH]                  │
│  class-like use only     │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ analysis.imports         │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ extractHierarchy         │
│ RelationsFromState       │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐     ┌─────────────────────────────┐
│ resolveWrittenType       │────▶│ hierarchy candidate cache   │
│  [HIGH]                  │     │  [HIGH] no filesystem I/O   │
│  namespace-prefixed      │     └──────────────┬──────────────┘
│  relative names          │                    │
└────────────┬─────────────┘                    ▼
             ▼                   ┌─────────────────────────────┐
┌──────────────────────────┐     │ hydratePersistedFile        │
│ hierarchyClauseMetadata  │     │  [MEDIUM]                   │
│  [HIGH]                  │     └─────────────────────────────┘
│  import only for use     │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ addRelations             │
│ EXTENDS/IMPLEMENTS/      │
│ trait USES_TYPE          │
└────────────┬─────────────┘
             ▼
┌──────────────────────────┐
│ deriveCrossFile          │
│ OverrideRelations        │
│  no edit                 │
└──────────────────────────┘
```

## Migration / Rollback

No persisted schema change. After implementation, a full `graph index` is optional confirmation. This follow-up does not change persisted hierarchy metadata unless a strengthened test forces a production fix. Rollback is a revert of the tests and docs.

## Testing

Automated tests use Vitest, synthetic PHP fixtures, and no private project names.

### `packages/code-graph/test/infrastructure/tree-sitter/php-language-adapter.spec.ts`

Keep `describe('unqualified and global hierarchy resolution')`. Reuse the existing multi-file session pattern from same-namespace call tests: `registerFile`, `analyzeFile`, `registerAnalysis`, then `buildRelations` with an empty `importMap` unless the case needs a resolved `use` import.

Map each verification scenario to a test:

| Scenario                                                    | Assertion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unique same-namespace parent without `use`                  | `EXTENDS` from `Child` to `Parent`; metadata has no `importProvenance.kind === 'import'`; reason `php-same-namespace`; `precedence` is present; recorded clause `sourceRange` is present; on a non-compact session `getHierarchyFacts()` contains a matching fact for that target.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Unique same-namespace `implements` and trait use            | `IMPLEMENTS` to `Contract`; trait `USES_TYPE` to `Loggable` with `hierarchyKind: 'trait'`; both edges have `precedence`, recorded `sourceRange`, and no `importProvenance`; on a non-compact session `getHierarchyFacts()` contains matching facts.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Implements and trait use of another class-like kind         | `IMPLEMENTS` to a unique class named `Contract`; trait `USES_TYPE` to a unique class named `Loggable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Unique enum candidate                                       | `class Child extends Status` emits `EXTENDS` to the unique enum `Status`; the edge is not an import.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Unique global parent, both files without namespace          | `EXTENDS` to global `Parent`; reason `php-global-namespace`; `precedence` and recorded `sourceRange` are present; no `importProvenance`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `extends \Parent` from a namespaced caller                  | `EXTENDS` to the global `Parent`; reason `php-global-namespace`; `precedence` and recorded `sourceRange` are present; no `importProvenance`; `findSymbolByQualifiedName('Parent')` is not required for the assertion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `\Parent` ignores a `use Parent` alias                      | Namespaced child writes `use Other\Ns\Parent` and `extends \Parent`; `EXTENDS` targets the global `Parent`, not `Other\Ns\Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Namespace-less same-file `\Parent`                          | File with no namespace declares `Parent` and `Child extends \Parent`; another global `Parent` exists; exactly one `EXTENDS` targets the same-file `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Namespaced same-file `Parent` does not satisfy `\Parent`    | Namespaced file declares `Parent` and `Child extends \Parent`; unique global `Parent` exists; `EXTENDS` targets the global `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Ambiguous same-surface names                                | No `EXTENDS` for namespaced `Parent`, global `Parent`, and `\Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Zero candidates                                             | No `EXTENDS` for `Missing`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Class-like `use` import wins                                | `EXTENDS` targets the imported `Other\Ns\Parent`; no fallback edge; `importProvenance.kind === 'import'`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Unresolved matching qualified `use` suppresses fallback     | File writes `use Other\Ns\Missing as Parent;` and `class Child extends Parent`; unique same-namespace `Parent` exists; no `EXTENDS` is emitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Unresolved simple `use` suppresses fallback                 | File writes `use Parent;` and `class Child extends Parent`; unique same-namespace `Parent` exists; no `EXTENDS` is emitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unresolved grouped `use` suppresses fallback                | File writes `use Other\Ns\{Missing as Parent};` and `class Child extends Parent`; unique same-namespace `Parent` exists; no `EXTENDS` is emitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Unresolved qualified `use` suppresses fallback              | File writes `use Other\Ns\Parent;` and `class Child extends Parent`; unique same-namespace `Parent` exists; `Other\Ns\Parent` is not indexed; no `EXTENDS` is emitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Function or const `use` does not occupy step 1              | File writes `use function Other\Ns\Parent;` or `use const Other\Ns\Parent;` and `class Child extends Parent` with no matching class-like `use`; unique same-namespace class `Parent` exists; `EXTENDS` is emitted to `App\Demo\Parent`. Cover both function and const forms.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Same-file declaration                                       | Exactly one `EXTENDS` to the same-file `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Relative `Other\Base`                                       | Namespaced child in `App\Demo` and a global child write `extends Other\Base` with no `use`. Index `Other\Base` and a decoy `App\Demo\Base`. The namespaced child emits no `EXTENDS` to `Other\Base` and no `EXTENDS` to the decoy. Add a second fixture that also indexes `namespace App\Demo\Other; class Base {}` and assert the namespaced child then targets `App\Demo\Other\Base`, not `Other\Base`. The global child targets `Other\Base`. That emitted global edge has `precedence`, recorded `sourceRange`, and no `importProvenance.kind === 'import'`. On a non-compact session `getHierarchyFacts()` contains a matching fact for that global target with the same range and no `importProvenance`. |
| Nested `\A\Base`                                            | Child writes `extends \A\Base` with no `use`. The edge targets `A\Base`. Metadata has `precedence` and recorded `sourceRange`. Metadata does not set `importProvenance.kind === 'import'`. On a non-compact session `getHierarchyFacts()` contains a matching fact for that target with the same range and no `importProvenance`.                                                                                                                                                                                                                                                                                                                                                                              |
| Resolved matching `use` still sets import provenance        | File writes `use Other\Ns\Parent;` and `class Child extends Parent`; the import resolves; `EXTENDS` targets `Other\Ns\Parent` and sets `importProvenance.kind === 'import'`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Function homonym                                            | `EXTENDS` to class `Helper`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Test-category exclusion                                     | Production caller does not target a test `Parent`. A test caller may target a unique non-test `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Other workspace                                             | `ws-b` child does not target `ws-a` `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `\Parent` in another workspace                              | `ws-b` namespaced child writing `extends \Parent` does not target a `ws-a` global `Parent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Fallback hierarchy still derives overrides                  | Adapter test asserts the fallback `EXTENDS`. Indexer test below asserts `OVERRIDES`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Hydrated parent with compact analysis                       | Parent registered in a first session, then hydrated into a compact session with symbols, compact analysis, and the persisted namespace marker when present; child reanalyzed; edge emitted. Also cover a hydrated global parent whose compact analysis has no namespace.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Compact session                                             | Repeat the unique same-namespace and `\Parent` cases with `new InMemoryIndexSession({ compactMemory: true })`. Assert `getResolutionSteps()` records the fallback hierarchy step for both. Compact sessions do not retain `getHierarchyFacts()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Hierarchy candidate groups cached once                      | Second `buildRelations` in the same session reuses adapter state key `php-hierarchy-candidate-groups`. Groups include a global parent and a hydrated parent with compact analysis and no reanalysis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Pass 2 hierarchy candidate groups perform no filesystem I/O | After files are registered and analysed in memory, spy `fs.readFileSync`, `fs.existsSync`, and `fs.realpathSync`. Call `buildRelations` for a PHP file that writes `class Child extends Parent` or `class Child extends Other\Base`. Assert those spies were not called. Assert the hierarchy edge is emitted and adapter state key `php-hierarchy-candidate-groups` exists. Restore the spies in `finally`.                                                                                                                                                                                                                                                                                                   |

Keep the existing imported-hierarchy provenance test. It must still see `importProvenance.kind: 'import'`. The imported-range fixture continues to use qualified class-like `use Iface\I` / `use Traits\T`.

Keep the existing single-pass / namespace-group test. Keep the cache assertion above for hierarchy groups. Keep the existing Composer Pass 2 I/O tests; they do not replace the hierarchy-clause spy.

### `packages/code-graph/test/application/use-cases/in-memory-index-session.spec.ts`

Keep the case `given a hydrated namespace-less PHP file, when analysis is restored, then compact analysis is stored without filling the qualified-name map`. Assert `session.getAnalysis(path)` is defined and has no namespace. Assert `findSymbolsByFile` still returns `Parent`. Assert `findSymbolByQualifiedName('Parent')` is `undefined`.

### `packages/code-graph/test/application/use-cases/index-code-graph.spec.ts`

Keep the PHP case with `PhpLanguageAdapter`: two namespaced files, parent `save`, child `extends Parent` with no `use` and its own `save`. After index, assert `EXTENDS` through `store.getExtendedTargets(childClass.id)` and `OVERRIDES` through `store.getOverriddenTargets(childSave.id)`. Do not read store internals.

### `packages/code-graph/test/application/use-cases/index-code-graph-incremental.spec.ts`

Keep the PHP case: first index a namespace-less parent `Parent` and a child that writes `class Child extends Parent`. Change only the child file. Run an incremental index. Assert the hierarchy edge from the child to the hydrated global `Parent` through `store.getExtendedTargets`. Keep coverage that a namespaced child writing `class Child extends \Parent` also keeps that edge after an incremental index in which the namespace-less parent is hydrated and not reanalyzed. Write paths with `node:path`.

### `packages/code-graph/test/helpers/make-mock-spec-repository.ts`

Keep the complete mock so every `SpecRepository` method exists. Unused methods throw. Methods stay bound on the instance.

### Manual / E2E

```bash
pnpm --filter @specd/code-graph exec vitest run test/infrastructure/tree-sitter/php-language-adapter.spec.ts test/application/use-cases/in-memory-index-session.spec.ts test/application/use-cases/index-code-graph.spec.ts test/application/use-cases/index-code-graph-incremental.spec.ts
```

Expected: all listed tests pass. Failure indicators: a namespaced `extends Other\Base` targeting `Other\Base` or a same-surface decoy `Base`; a namespaced child failing to target indexed `App\Demo\Other\Base`; a no-`use` `extends Other\Base` or `extends \A\Base` edge containing `importProvenance.kind: 'import'`; missing non-compact hierarchy facts for those emitted edges; a Pass 2 hierarchy `buildRelations` call that reads the filesystem; missing `EXTENDS` for unique same-namespace or `\Parent` cases; fallback metadata containing `importProvenance.kind: 'import'`; an unresolved matching class-like `use`, including `use Other\Ns\Parent;`, still emitting a same-surface `EXTENDS`; `use function` / `use const` suppressing a unique same-surface class candidate; `getAnalysis` undefined after hydrating a namespace-less file; an incremental `\Parent` child losing the hydrated global parent edge.

After implementation, a full graph index of a synthetic PHP workspace is optional confirmation. The automated tests above are the gate.

## Documentation

Update `docs/code-graph/index.md`.

In the imported hierarchy evidence section, keep the current occupancy sentences and replace the closing blanket sentence with:

- A relative qualified name such as `Other\Base`, and a nested leading-backslash name such as `\A\Base`, stay on the qualified-name path.
- When the calling file declares a namespace, a relative name such as `Other\Base` is looked up with the current-namespace prefix. A namespaced caller does not treat `Other\Base` as an unqualified `Base`.
- A qualified-name hierarchy hit with no matching class-like `use` is unique identity resolution. It is not import provenance.
- Import provenance kind `import` is written only when a matching class-like `use` resolved to that hierarchy target.
- A fallback `EXTENDS`, `IMPLEMENTS`, or trait `USES_TYPE` edge is unique same-workspace resolution. It is not import provenance.
- A resolved matching class-like `use` still writes import provenance kind `import`.

Keep the schema / hydration sentence that hydration stores compact analysis even when the persisted file has no namespace, so language and symbols remain available for Pass 2.

Keep `docs/code-graph/language-adapters.md` pointing at the imported hierarchy evidence section.

No `docs/guide/` change is required. This is package-reference behaviour.

## Global constraints

- Adapter and session code stay in infrastructure/application of `@specd/code-graph`. No domain I/O.
- Named exports only. No `any`. Explicit return types on methods. JSDoc on new and changed symbols.
- Tests live under `packages/code-graph/test/`, use Vitest, follow given/when/then titles, mock complete ports, and build filesystem paths with `node:path` when they touch disk. Indexer assertions use `GraphStore` query methods.

## Open questions

None.
