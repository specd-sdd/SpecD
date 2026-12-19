# Verification: Resolve Symbol Reference

## Requirements

### Requirement: Structured reference input

#### Scenario: Structured fields disambiguate a member

- **GIVEN** the same member text exists in different owners and symbol spaces
- **WHEN** resolution includes workspace, owner, symbol space, and member semantics
- **THEN** only the matching structured target is considered
- **AND** its rendered reference round-trips to the same fields

#### Scenario: Language case rules are preserved

- **WHEN** two identifiers differ only by case
- **THEN** resolution follows the addressed language's comparison rules
- **AND** no global lowercase normalization is applied

#### Scenario: Unanchored dotted spelling matches qualified_name

- **GIVEN** `EditChange.execute` is stored as `qualified_name` and the request has no file, public surface, or language
- **WHEN** it is resolved
- **THEN** the outcome is that member
- **AND** no adapter is selected

#### Scenario: Double-colon spelling matches the same qualified name

- **GIVEN** `qualified_name` is `ArchiveChange.execute`
- **WHEN** the request text is `ArchiveChange::execute` with no file or language
- **THEN** the outcome is that member
- **AND** the PHP adapter is not required

#### Scenario: Several equal qualified names are all returned

- **GIVEN** two logical symbols store `GetStatus.execute`
- **WHEN** the request text is `GetStatus.execute` with no file
- **THEN** both are returned
- **AND** neither is dropped

#### Scenario: Anchored file filters the equal names

- **GIVEN** two logical symbols store `EditChange.execute`
- **AND** the request file declares only one of them
- **WHEN** the text is `EditChange.execute`
- **THEN** only the member visible in that file is returned

#### Scenario: Anchor without an adapter leaves human text unresolved

- **GIVEN** a request anchored to a Go package surface whose language has no `symbolReferenceSyntax` facet
- **AND** the text is an owner-qualified spelling that is not a stored `qualified_name`
- **WHEN** the reference is resolved
- **THEN** the result is `unresolved`
- **AND** no generic dotted or delimiter parser runs and no other adapter is consulted

#### Scenario: Qualified name is not derived from owner and member

- **GIVEN** a member whose stored `qualified_name` differs from the spelling `Owner.member` that could be derived from its owner and name
- **WHEN** the unanchored text `Owner.member` is resolved
- **THEN** the lookup compares only the stored `qualified_name`
- **AND** the member is not matched through a derived name

#### Scenario: Session and persisted lookup reject an unstored qualified spelling equally

- **GIVEN** a logical member has an owner and name but no stored `qualified_name`
- **WHEN** the same owner-qualified text is resolved once from the run session and once from the persisted store
- **THEN** both lookups return the same candidate set
- **AND** neither lookup derives a qualified spelling from the owner and member

### Requirement: Logical canonical targets

#### Scenario: Overloads form one logical symbol

- **GIVEN** a language-defined overload set has multiple declaration locations
- **WHEN** its reference is resolved
- **THEN** the result is one logical target containing every declaration occurrence
- **AND** it is not marked ambiguous

#### Scenario: Competing declarations remain ambiguous

- **GIVEN** two declarations do not form one language-defined symbol
- **WHEN** both satisfy the request
- **THEN** the result is ambiguous with both candidates

#### Scenario: Selector candidate declarations of same logical symbol resolve without ambiguity

- **GIVEN** selector resolution evaluates candidate declarations that all belong to the same logical symbol or overload set
- **WHEN** selector candidates are checked
- **THEN** status is `resolved` rather than `ambiguous`
- **AND** all declaration occurrences are retained on the resolved logical symbol

### Requirement: Resolution target kind and declaration evidence

#### Scenario: Logical selector returns every contributing declaration

- **GIVEN** several declarations form one canonical overload or merge target
- **WHEN** an owner-qualified or canonical selector is resolved
- **THEN** the result is discriminated as a logical target
- **AND** it contains every contributing declaration in deterministic order

#### Scenario: Exact location retains physical identity

- **GIVEN** one declaration occurrence is selected by file and position
- **WHEN** the reference is resolved
- **THEN** the result is discriminated as an exact declaration
- **AND** it also identifies the logical target when one exists

#### Scenario: Competing logical targets remain ambiguous

- **GIVEN** multiple declarations belong to one logical target and another competing logical target also matches
- **WHEN** ambiguity is evaluated
- **THEN** the declarations of the first target count as one semantic candidate
- **AND** the competing logical targets produce an ambiguous result without arbitrary selection

#### Scenario: Overload selector returns one typed logical target

- **GIVEN** a bare-name selector matching three declarations of one overloaded method
- **WHEN** the selector-level resolver runs
- **THEN** it returns one logical-target result carrying all three declarations
- **AND** it does not return a single arbitrary physical match as the only output

### Requirement: Public and local binding identity

#### Scenario: Parallel reexports do not collapse

- **GIVEN** two exported names on one surface reach the same target
- **WHEN** bindings are indexed and resolved
- **THEN** each exported name has a distinct binding identity and provenance path

#### Scenario: Competing routes in one export slot are ambiguous

- **GIVEN** one barrel exposes the same name and symbol space from two modules with different canonical targets
- **WHEN** that public export slot is resolved
- **THEN** both routes remain candidates
- **AND** status is `ambiguous` rather than selecting the last indexed route

#### Scenario: Shadowed local alias uses lexical scope

- **GIVEN** nested scopes bind the same alias to different targets
- **WHEN** a use inside the inner scope is resolved
- **THEN** the inner binding wins and both bindings remain distinct

### Requirement: Deterministic resolution precedence

#### Scenario: Same-name candidate is not proof

- **GIVEN** no declaration, binding, or hierarchy path connects the request
- **WHEN** exactly one same-name workspace symbol exists
- **THEN** resolution is unresolved rather than resolved

#### Scenario: Conditional candidates require context

- **GIVEN** two package conditions expose different targets
- **WHEN** no selecting build context is supplied
- **THEN** no incidental host condition is chosen

#### Scenario: Owner is resolved before the member

- **GIVEN** `EditChange.execute` and another type also declares `execute`
- **WHEN** the anchored TypeScript file requests `EditChange.execute`
- **THEN** the owner path is resolved first
- **AND** only `EditChange`'s `execute` member is eligible

#### Scenario: Public binding matches surface and exported name

- **GIVEN** `runIsolatedGraphIndex` is published on `sdk:src/index.ts` and declared in code-graph
- **WHEN** resolution addresses that public surface and exported name
- **THEN** the logical target is the code-graph symbol
- **AND** a different file that merely contains the same simple name is not selected

#### Scenario: File path alone does not select a binding

- **GIVEN** a public binding's surface differs from the request file
- **AND** the request does not set that public surface
- **WHEN** resolution runs
- **THEN** that binding is not a match

#### Scenario: Value and type pair stays ambiguous

- **GIVEN** the anchored file declares `MemberForm` as both a value and a type
- **WHEN** resolution requests the simple name `MemberForm` with no symbol space
- **THEN** the outcome is ambiguous
- **AND** neither candidate is chosen

#### Scenario: Missing member of a known owner is unresolved

- **GIVEN** `EditChange` exists and does not declare `missing`
- **WHEN** resolution requests `EditChange.missing`
- **THEN** the outcome is unresolved
- **AND** another type's `missing` member is not selected

#### Scenario: Legacy occurrence id still resolves

- **GIVEN** a location-backed symbol id is stored
- **WHEN** resolution receives that id
- **THEN** the current logical symbol for that declaration is returned
- **AND** the id is not parsed as owner-qualified text

#### Scenario: Current canonical id skips human parsing

- **GIVEN** a versioned canonical logical id
- **WHEN** resolution receives it
- **THEN** the matching logical symbol is returned
- **AND** no language adapter parses the id as human text

### Requirement: Resolution outcomes

#### Scenario: Ambiguity never selects a winner

- **WHEN** multiple valid candidates remain after precedence
- **THEN** status is `ambiguous`
- **AND** no canonical target is selected
- **AND** candidates and reason code are deterministic

#### Scenario: Complete fresh absence is missing

- **GIVEN** the addressed target has current complete supported coverage
- **WHEN** no compatible declaration or binding exists
- **THEN** status is `missing`

### Requirement: Freshness and coverage gate

#### Scenario: Dirty addressed file is inconclusive

- **GIVEN** the indexed ref matches but the addressed file content hash differs from disk
- **WHEN** its missing symbol is resolved
- **THEN** status is `unresolved` with a dirty-content reason

#### Scenario: Coverage failure is not stale

- **GIVEN** the target was excluded, unsupported, parse-failed, or partially indexed
- **WHEN** its symbol is absent
- **THEN** status is `unresolved` with the corresponding coverage reason

#### Scenario: Current public surface can prove a missing export

- **GIVEN** a request addresses a public surface without a source-file selector
- **AND** that surface is current, completely indexed, and contains no compatible export slot
- **WHEN** the export reference is resolved
- **THEN** freshness assessment addresses the public surface
- **AND** status is `missing` rather than `unresolved` with `REFERENCE_UNPROVEN`

### Requirement: Hierarchy-aware members

#### Scenario: Local override wins inherited member

- **GIVEN** a derived owner declares a deterministic override
- **WHEN** `Derived.member` is resolved
- **THEN** the override is selected and the hierarchy path is returned

#### Scenario: Competing inherited members are ambiguous

- **GIVEN** language precedence cannot select between inherited candidates
- **WHEN** the derived member is resolved
- **THEN** status is `ambiguous`

#### Scenario: Ancestor owner contributes its requested member

- **GIVEN** hierarchy facts connect a derived owner to a base owner
- **AND** the requested member is declared under the base owner rather than represented by an owner-to-member edge
- **WHEN** the member is resolved through the derived owner
- **THEN** the resolver queries and selects the requested member under the reached base owner
- **AND** evidence retains both the owner hierarchy path and the ancestor-member declaration

### Requirement: Batch and backend-independent resolution

#### Scenario: Batch shares one indexed query context

- **WHEN** multiple review links are resolved as one batch
- **THEN** health is evaluated once
- **AND** the implementation does not scan the complete graph per link

#### Scenario: Supplied batch health still assesses exact resources

- **GIVEN** a caller supplies one shared graph-health snapshot for a batch
- **AND** one candidate declaration's source file changed after indexing
- **WHEN** the batch resolves references that could use that declaration
- **THEN** the resolver performs the targeted freshness assessment for that exact file
- **AND** it does not resolve from the stale declaration merely because global health was supplied

#### Scenario: Backends return identical ordered evidence

- **GIVEN** equivalent SQLite and supported alternative-backend contents
- **WHEN** the same references are resolved
- **THEN** statuses, reason codes, candidates, and provenance ordering match

#### Scenario: Mixed batches agree with isolated requests

- **GIVEN** a graph containing local imports, public bindings, shadowing, overloaded logical targets, qualified members, hierarchy paths and exact physical declarations
- **WHEN** requests are resolved individually, in a mixed batch, with unrelated requests, duplicates, reordered or split into bounded chunks under the same evidence
- **THEN** each result has the same ordered candidates, target, declaration evidence, path, status and reason
- **AND** full physical selectors preserve their existing declaration result DTO backed by complete SymbolNode lookup evidence

#### Scenario: Large batches prepare candidate and path indexes once

- **GIVEN** high-cardinality shared candidate collections and repeated binding and owner starting points
- **WHEN** a bounded batch is resolved
- **THEN** instrumented lookup and traversal work grows with facts and matching candidates or reachable evidence
- **AND** exact, qualified, scope and hierarchy resolution do not rebuild or scan entire batch collections for each request

#### Scenario: Session and committed semantic reader resolve identical facts

- **GIVEN** normalized declaration defaults, qualified names, multiple Unicode spellings and actual coverage facts with identical health and freshness evidence
- **WHEN** both readers resolve the same semantic inputs
- **THEN** results and provenance ordering are deeply equal
- **AND** the semantic-only path does not request complete physical nodes

### Requirement: Package import bindings

#### Scenario: Cross-workspace import resolves with provenance

- **GIVEN** a local binding in `sdk` for `SymbolNode` with an `import:package` step to the public binding of `code-graph:src/public.ts`
- **WHEN** the reference is resolved from that `sdk` file
- **THEN** the target is the logical `SymbolNode` declared in `code-graph`
- **AND** the path lists the local binding, the `import:package` step, the public binding, and the logical target

#### Scenario: Unresolved package import does not guess

- **GIVEN** a local binding with no target for a name that exists once in the package's workspace
- **WHEN** the reference is resolved
- **THEN** the outcome is unresolved
- **AND** the same-name symbol is not chosen

#### Scenario: Step is language-independent

- **GIVEN** `import:package` steps from TypeScript, Python, Go, and PHP files
- **WHEN** each reference is resolved
- **THEN** the resolver follows each step without a language branch

### Requirement: Return principal resolution and return-driven binding typing

#### Scenario: Call chain within depth 3 resolves and depth 4 stops with reason

- **GIVEN** typed callees forming a 4-step chain `a().b().c().d()` inside one routine
- **WHEN** return-driven typing runs
- **THEN** steps 1 through 3 resolve their member calls deterministically
- **AND** step 4 emits no edge and records `inference-depth-exceeded` in `resolution_steps`

#### Scenario: Async callee requires call-site unwrap

- **GIVEN** an async callee whose `returnPrincipalRequiresUnwrap` is `true`
- **WHEN** one caller writes `const x = await repo.load(id); x.archive()` (`unwrappedAtCallSite = true`) and another omits `await` (`unwrappedAtCallSite = false`)
- **THEN** the awaited binding resolves `x.archive()`
- **AND** the non-awaited binding emits no `CALLS` edge and records `unwrap-required-missing`

#### Scenario: Overload signatures govern principal and disagreeing overloads stay ambiguous

- **GIVEN** an overloaded function whose `signature` occurrences disagree on their return principal (one returns `Alpha`, another returns `Beta`)
- **WHEN** return-driven typing inspects the callee's logical symbol
- **THEN** no binding type is inferred and `overload-return-mismatch` is recorded in `resolution_steps`

#### Scenario: Direct throw factory call emits THROWS via return-driven typing

- **GIVEN** a helper `createNotFound(): NotFoundError` and a caller executing `throw createNotFound()`
- **WHEN** return-driven typing resolves the direct throw call
- **THEN** a `THROWS` relation is emitted from the caller to `NotFoundError`

#### Scenario: Return-typed receiver resolves member by owner not by file

- **GIVEN** a local binding typed via return-driven typing to a unique `returnPrincipalLogicalId`
- **AND** the same file also declares another type with a same-named member
- **WHEN** a Member call is resolved on that binding
- **THEN** candidates are restricted to members owned by the resolved `returnPrincipalLogicalId`
- **AND** the file-local homonym under a different owner is not treated as a competing candidate

#### Scenario: Proven receiver without unique owner-filtered target emits no edge

- **GIVEN** a Member or Static call on a proven unique receiver
- **AND** owner-based filtering leaves zero matching members or more than one distinct symbol id
- **WHEN** call resolution completes
- **THEN** no speculative `CALLS` edge is emitted
