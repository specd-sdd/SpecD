# Verification: Symbol Model

## Requirements

### Requirement: File node

#### Scenario: FileNode equality still uses canonical path

- **GIVEN** two `FileNode` values with the same canonical `path` but different `contentHash` and `projectRelativePath`
- **WHEN** equality is checked
- **THEN** they are considered equal because `path` remains the canonical graph identity

#### Scenario: FileNode path normalization

- **GIVEN** a file discovered under workspace `core` at OS path `src\\domain\\entities\\change.ts`
- **WHEN** a `FileNode` is created
- **THEN** `path` is stored as `core:src/domain/entities/change.ts`

#### Scenario: FileNode projectRelativePath is repository-style

- **GIVEN** the active `specd.yaml` lives at `/project/specd.yaml`
- **AND** workspace `core` has codeRoot `/project/packages/core`
- **AND** the discovered file is `/project/packages/core/src/index.ts`
- **WHEN** a `FileNode` is created
- **THEN** `path` is `core:src/index.ts`
- **AND** `projectRelativePath` is `packages/core/src/index.ts`
- **AND** `workspace` is `core`

#### Scenario: FileNode projectRelativePath may include parent segments

- **GIVEN** the active `specd.yaml` lives at `/project/apps/web/specd.yaml`
- **AND** workspace `core` has codeRoot `/project/packages/core`
- **AND** the discovered file is `/project/packages/core/src/index.ts`
- **WHEN** a `FileNode` is created
- **THEN** `projectRelativePath` is `../../packages/core/src/index.ts`
- **AND** it does not replace the canonical `path`

#### Scenario: File namespace is optional and paired

- **GIVEN** a PHP file that declares `namespace App\Models;` and a Go file that declares no namespace
- **WHEN** their file nodes are built
- **THEN** the PHP node has `namespace` `App\Models` and `namespaceSeparator` `\`
- **AND** the Go node has neither field
- **AND** namespace data does not change `FileNode` equality

#### Scenario: FileNode carries optional description without embedding

- **GIVEN** a `FileNode` created with `description: "Domain model"`
- **WHEN** the file node is inspected and compared against another `FileNode` with the same `path` and a different `description`
- **THEN** equality still holds based solely on `path`
- **AND** `FileNode` exposes no `embedding` property

### Requirement: Spec node

#### Scenario: SpecNode equality by specId

- **GIVEN** two `SpecNode` values with the same `specId` but different `title`
- **WHEN** equality is checked
- **THEN** they are considered equal

#### Scenario: dependsOn extracted from metadata

- **GIVEN** a spec directory with `.specd-metadata.yaml` containing `dependsOn: [core:config, core:storage]`
- **WHEN** a `SpecNode` is created
- **THEN** `dependsOn` is `['core:config', 'core:storage']`

#### Scenario: SpecNode includes workspace field

- **GIVEN** a spec discovered in workspace `core`
- **WHEN** a `SpecNode` is created
- **THEN** `workspace` is `'core'`

#### Scenario: SpecNode dependsOn defaults to empty

- **GIVEN** a spec with no dependencies
- **WHEN** a `SpecNode` is created without `dependsOn`
- **THEN** `dependsOn` defaults to `[]`

### Requirement: Symbol node

#### Scenario: Deterministic id generation

- **GIVEN** a symbol with `filePath: 'core/src/utils.ts'`, `kind: function`, `name: 'hash'`, `line: 10`, `column: 0`
- **WHEN** the id is computed
- **THEN** it produces `'core/src/utils.ts:function:hash:10:0'` every time for these inputs

#### Scenario: Different line produces different id

- **GIVEN** two symbols with the same `filePath`, `kind`, and `name` but different `line` values
- **WHEN** their ids are computed
- **THEN** the ids are different

#### Scenario: Id includes workspace-prefixed path

- **GIVEN** a symbol in file `core:src/index.ts` (workspace-prefixed path)
- **WHEN** the id is computed
- **THEN** the id starts with `core:src/index.ts:`
- **AND** the id is globally unique across workspaces

#### Scenario: Comment extracted from JSDoc

- **GIVEN** a TypeScript file with `/** Computes the hash. */` immediately before `function computeHash()`
- **WHEN** the symbol is extracted
- **THEN** `comment` is `'Computes the hash.'`

#### Scenario: Symbol without comment

- **GIVEN** a function declaration with no preceding comment
- **WHEN** the symbol is extracted
- **THEN** `comment` is `undefined`

#### Scenario: Construct and selection ranges round-trip

- **GIVEN** a multi-line named declaration whose name is not at the construct start
- **WHEN** the symbol is extracted, persisted, and read
- **THEN** its half-open complete construct range contains its declared-name `selectionRange`
- **AND** slicing indexed content by the complete range returns the whole declaration
- **AND** slicing by `selectionRange` returns only the declared name

#### Scenario: Range enrichment preserves symbol identity

- **GIVEN** an existing symbol identified by file, kind, name, line, and column
- **WHEN** end coordinates and `selectionRange` are added
- **THEN** its symbol id is unchanged
- **AND** `line` and `column` equal the complete construct start

#### Scenario: SymbolNode carries denormalized projectRelativePath

- **GIVEN** a symbol extracted from a file with `projectRelativePath` `packages/core/src/index.ts`
- **WHEN** the `SymbolNode` is created
- **THEN** its `projectRelativePath` equals `packages/core/src/index.ts`

#### Scenario: SymbolNode stores optional contract fields and cleaned comment

- **GIVEN** a `SymbolNode` with `declarationText`, `returnTypeText`, `throwsText`, `throwsSupplement`, `returnPrincipalLogicalId`, `returnPrincipalRequiresUnwrap`, and cleaned `comment`
- **WHEN** `returnTypeText` is already present in `declarationText`
- **THEN** `returnTypeSupplement` is `undefined` while `throwsSupplement` carries only thrown types not shown in `declarationText`

### Requirement: File analysis model

#### Scenario: Registered file analysis retains compact normalized facts

- **GIVEN** an adapter has analyzed a file containing symbols, imports, binding facts, and call facts
- **WHEN** the indexer registers the result as `FileAnalysis`
- **THEN** the runtime model records the file ID, workspace-prefixed path, language, content hash, and those compact facts together
- **AND** optional namespace or parser state is retained only when present

#### Scenario: File analysis remains separate from persisted graph entities

- **GIVEN** a `FileAnalysis` has been registered in memory
- **WHEN** the graph store is bulk-loaded
- **THEN** persisted graph symbols and relations are derived from that analysis
- **AND** the runtime analysis object itself is not persisted as a graph-store entity

### Requirement: Shared indexing lookups

#### Scenario: Relation resolution uses bounded common lookups

- **GIVEN** the session has registered files and symbols from multiple workspaces
- **WHEN** Pass 2 resolves a name, qualified name, or file target
- **THEN** it uses the common lookup structures for file, symbol, and qualified-name access
- **AND** it does not require a full scan of all registered symbols for every lookup

#### Scenario: Cross-entity lookups include specs and covered symbols

- **GIVEN** the session has registered specs and their covered symbols during the same indexing run
- **WHEN** a later phase asks for symbols covered by a spec or specs covering a symbol
- **THEN** the runtime lookup model answers through the shared cross-entity indexes
- **AND** it does not recompute the mapping from persisted relations on demand

#### Scenario: Relation deduplication happens before persistence

- **GIVEN** multiple deterministic resolution paths derive the same relation
- **WHEN** those relations are added to the run-scoped lookup model
- **THEN** they collapse to one deduplicated relation before bulk loading

### Requirement: Compact retained analysis state

#### Scenario: Parser-specific retained state excludes heavyweight parser objects

- **GIVEN** an adapter stores optional parser-specific state for later deterministic resolution
- **WHEN** retained runtime analysis state is inspected after Pass 1
- **THEN** that state uses plain compact data structures
- **AND** it excludes AST nodes, parser trees, parser cursors, and equivalent heavyweight parser artifacts

#### Scenario: Run-scoped adapter cache state also excludes heavyweight parser objects

- **GIVEN** an adapter stores optional run-scoped cache state shared across multiple files
- **WHEN** that retained state is inspected after Pass 1
- **THEN** it uses plain compact data structures
- **AND** it excludes AST nodes, parser trees, parser cursors, and equivalent heavyweight parser artifacts

### Requirement: SymbolKind enum

#### Scenario: Invalid kind rejected

- **WHEN** a `SymbolNode` is created with `kind: 'module'` (not in the enum)
- **THEN** `InvalidSymbolKindError` is thrown

#### Scenario: Property kind is valid

- **WHEN** a `SymbolNode` is created with `kind: 'property'`
- **THEN** it is accepted without error as a valid member of the closed `SymbolKind` enum

#### Scenario: State declaration normalization across scopes

- **GIVEN** a state declaration at module/file scope, a state declaration local to a function body, and a state declaration inside a class/struct container
- **WHEN** symbols are extracted
- **THEN** the module-level declaration is assigned `SymbolKind.Variable` with `parentId` undefined
- **AND** the function-local declaration is assigned `SymbolKind.Variable` with `parentId` set to the enclosing function's symbol id
- **AND** the container declaration is assigned `SymbolKind.Property` with `parentId` set to the enclosing container's symbol id

### Requirement: Relation types

#### Scenario: Relation direction matters

- **GIVEN** a `CALLS` relation from symbol A to symbol B
- **WHEN** callers of symbol B are queried
- **THEN** symbol A appears in the results
- **AND** querying callers of symbol A does not return symbol B

#### Scenario: DEPENDS_ON relation connects specs

- **GIVEN** spec A has `dependsOn: ['core:config']`
- **WHEN** relations are built from the `SpecNode`
- **THEN** a `DEPENDS_ON` relation exists from spec A's `specId` to `core:config`

#### Scenario: Hierarchy relation types are part of the closed set

- **WHEN** the relation type set is inspected
- **THEN** it includes `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`
- **AND** adding any additional hierarchy relation type still requires a spec change

#### Scenario: Scoped binding relation types are part of the closed set

- **WHEN** the relation type set is inspected
- **THEN** it includes `USES_TYPE` and `CONSTRUCTS`
- **AND** adding any additional scoped binding relation type still requires a spec change

#### Scenario: File-level implementation link becomes COVERS_FILE relation

- **GIVEN** a spec has a file-level archived implementation link to `core:src/index.ts`
- **WHEN** graph relations are built from archived traceability
- **THEN** a `COVERS_FILE` relation connects the spec node to that file node

#### Scenario: Symbol-level implementation link becomes COVERS_SYMBOL relation

- **GIVEN** a symbol-level archived implementation link exists for a symbol and spec
- **WHEN** graph relations are built from archived traceability
- **THEN** a `COVERS_SYMBOL` relation connects the spec node to that symbol node

#### Scenario: Shared relation sets include RETURNS and THROWS

- **WHEN** `SYMBOL_DEPENDENCY_RELATION_TYPES` and `SYMBOL_TRAVERSAL_RELATION_TYPES` are inspected
- **THEN** `SYMBOL_DEPENDENCY_RELATION_TYPES` contains exactly `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, and `THROWS`
- **AND** `SYMBOL_TRAVERSAL_RELATION_TYPES` contains those five plus `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES`

### Requirement: Relation value object

#### Scenario: Relation equality by source, target, and type

- **GIVEN** two `Relation` values with the same `source`, `target`, and `type` but different `metadata`
- **WHEN** equality is checked
- **THEN** they are considered equal

### Requirement: Hierarchy relation semantics

#### Scenario: Base type inheritance uses EXTENDS

- **GIVEN** a source type inherits from a resolvable base type
- **WHEN** hierarchy relations are built
- **THEN** an `EXTENDS` relation connects the source type symbol to the base type symbol

#### Scenario: Contract fulfillment uses IMPLEMENTS

- **GIVEN** a source type fulfills a resolvable contract-like declaration
- **WHEN** hierarchy relations are built
- **THEN** an `IMPLEMENTS` relation connects the source type symbol to the contract symbol

#### Scenario: Method replacement uses OVERRIDES

- **GIVEN** a method deterministically replaces or fulfills a resolvable inherited or contract method
- **WHEN** hierarchy relations are built
- **THEN** an `OVERRIDES` relation connects the source method symbol to the target method symbol

#### Scenario: Inheritance-adjacent construct that maps cleanly is normalized

- **GIVEN** a supported language exposes an inheritance-adjacent construct that preserves useful impact and hotspot semantics when normalized
- **WHEN** the adapter emits hierarchy relations
- **THEN** the construct is represented as one of `EXTENDS`, `IMPLEMENTS`, or `OVERRIDES`

#### Scenario: Inheritance-adjacent construct that does not map cleanly is omitted

- **GIVEN** a supported language exposes a construct whose semantics would be materially distorted by normalization
- **WHEN** hierarchy relations are built
- **THEN** no hierarchy relation is emitted for that construct in this iteration

### Requirement: Import declaration

#### Scenario: Side-effect import has no local symbol

- **GIVEN** a TypeScript file containing `import './polyfill.js'`
- **WHEN** import declarations are extracted
- **THEN** the declaration has `specifier: './polyfill.js'`
- **AND** `kind` is `side-effect`
- **AND** `localName` and `originalName` are empty strings

#### Scenario: Existing named import remains compatible

- **GIVEN** a TypeScript file containing `import { createUser as makeUser } from './user.js'`
- **WHEN** import declarations are extracted
- **THEN** the declaration has `localName: 'makeUser'`
- **AND** `originalName: 'createUser'`
- **AND** missing `kind` is treated as `named`

### Requirement: Scoped binding model

#### Scenario: Binding facts are immutable analysis inputs

- **GIVEN** a binding fact for a constructor parameter typed as `TemplateExpander`
- **WHEN** the binding fact is created
- **THEN** it records the workspace-prefixed file path, source location, binding source kind, visible name, and target type candidate
- **AND** its properties are readonly

#### Scenario: Runtime-only binding is outside the model

- **GIVEN** a service lookup identified only by a runtime container string
- **WHEN** binding facts are modeled
- **THEN** no deterministic binding fact is created for that runtime-only lookup

#### Scenario: Cycle detection breaks infinite parent traversal

- **GIVEN** a malformed scope structure where scope A's parent is B and scope B's parent is A
- **WHEN** shared binding lookup traverses parent links from scope A
- **THEN** the traversal detects the cycle
- **AND** it terminates without entering an infinite loop
- **AND** it returns no resolution result for that lookup

### Requirement: Scoped binding relation output

#### Scenario: Constructor call uses CONSTRUCTS relation

- **GIVEN** a function contains `new TemplateExpander(builtins)`
- **AND** `TemplateExpander` resolves to a class symbol
- **WHEN** scoped call resolution emits graph output
- **THEN** a `CONSTRUCTS` relation connects the enclosing function symbol to the `TemplateExpander` class target

#### Scenario: Constructor injection uses USES_TYPE relation

- **GIVEN** a constructor parameter is typed as `TemplateExpander`
- **AND** `TemplateExpander` resolves to a class symbol
- **WHEN** scoped binding resolution emits graph output
- **THEN** a `USES_TYPE` relation connects the constructor or owning class symbol to the `TemplateExpander` class target

#### Scenario: Self-relation is not persisted

- **GIVEN** a binding or call fact resolves to the same source and target symbol id
- **WHEN** scoped binding resolution emits graph output
- **THEN** no persisted `CALLS`, `CONSTRUCTS`, or `USES_TYPE` relation is emitted for that self-edge
- **AND** impact analysis does not report the target symbol as its own dependent

#### Scenario: Ambiguous typed dependency emits no speculative edge

- **GIVEN** a parameter type annotation cannot be resolved to a known symbol
- **WHEN** scoped binding resolution runs
- **THEN** no persisted relation is emitted for that unresolved type

#### Scenario: Return position emits RETURNS and direct throw construction emits THROWS without duplicates

- **GIVEN** a resolved return-position type reference to `Change` and a resolved direct throw operand `new InvalidChangeError()`
- **WHEN** scoped binding and call resolution emits relations
- **THEN** a `RETURNS` relation (and no `USES_TYPE` relation for that return position) is emitted to `Change`
- **AND** a `THROWS` relation (and no `CONSTRUCTS` relation for that throw operand) is emitted to `InvalidChangeError`

### Requirement: Owner-aware member and static call resolution

#### Scenario: Same-file homonymous methods resolve by receiver owner

- **GIVEN** one source file declares two types `A` and `B`, each with a method named `run`
- **AND** a call site whose receiver resolves uniquely to type `A`
- **WHEN** scoped binding resolves the Member call for persisted `CALLS` emission
- **THEN** the candidate set includes only the method whose `parentId` is `A`
- **AND** a `CALLS` edge is emitted to `A.run`
- **AND** no `CALLS` edge is emitted to `B.run`

#### Scenario: Interface and implementation methods in one file do not cancel each other

- **GIVEN** one source file declares an interface method `execute` and a class method `execute` with distinct `parentId` values
- **AND** a call site whose receiver resolves uniquely to the class
- **WHEN** scoped binding resolves the Member call
- **THEN** exactly one candidate remains after owner filtering
- **AND** a `CALLS` edge is emitted to the class method

#### Scenario: File co-location alone does not select member candidates

- **GIVEN** a Member call whose receiver resolves to a unique symbol
- **AND** another same-named method exists in the same file under a different `parentId`
- **WHEN** candidate collection runs
- **THEN** the other file-local method is excluded because its `parentId` does not match the receiver
- **AND** the resolver does not use the receiver file path as the sole membership filter

#### Scenario: Ambiguous owner-filtered candidates emit no CALLS edge

- **GIVEN** a Member call whose receiver resolves uniquely
- **AND** after filtering by `parentId` and call name, more than one distinct symbol id remains
- **WHEN** scoped binding resolves the call
- **THEN** no `CALLS` edge is emitted
- **AND** the resolver does not pick an arbitrary candidate

#### Scenario: Unresolved receiver emits no speculative CALLS edge

- **GIVEN** a Member call whose receiver does not resolve to a unique symbol
- **WHEN** scoped binding resolves the call
- **THEN** no speculative `CALLS` edge is emitted for that call

### Requirement: Qualified reference facts

#### Scenario: Absent collection equals empty

- **GIVEN** an adapter that emits no `qualifiedReferenceFacts`
- **WHEN** its draft is registered
- **THEN** the analysis is valid and behaves as if the collection were empty

#### Scenario: Fact carries syntax only

- **GIVEN** `models.User` appears in a type position
- **WHEN** the fact is emitted
- **THEN** it carries qualifier, name, kind `type`, source symbol, and location
- **AND** it names no target and creates no relation

#### Scenario: Fact is plain data

- **GIVEN** a registered analysis with qualified reference facts
- **WHEN** it is serialized
- **THEN** it contains no parser objects and persisted IDs and schemas are unchanged

### Requirement: Immutability

#### Scenario: FileNode properties are readonly

- **GIVEN** a `FileNode` instance
- **WHEN** an attempt is made to reassign `contentHash`
- **THEN** the TypeScript compiler rejects the assignment (compile-time enforcement)

### Requirement: Error types

#### Scenario: SpecdCodeGraphError extends SpecdError

- **WHEN** `SpecdCodeGraphError` is instantiated
- **THEN** it extends `SpecdError` from `@specd/core`
- **AND** it includes the `specd: true` discriminator

#### Scenario: DuplicateSymbolIdError extends SpecdCodeGraphError

- **WHEN** `DuplicateSymbolIdError` is instantiated
- **THEN** it extends `SpecdCodeGraphError` with code `DUPLICATE_SYMBOL_ID`

### Requirement: Document category

#### Scenario: Document identities follow workspace prefixing

- **WHEN** a document `docs/intro.md` is indexed in workspace `core`
- **THEN** its identity is `core:docs/intro.md`

### Requirement: Logical symbol and canonical reference model

#### Scenario: Merged declarations share canonical identity

- **WHEN** language-defined overload declarations are modelled
- **THEN** one logical symbol retains every occurrence and a round-trippable location-independent reference

#### Scenario: Canonical identity is structured data, not display location

- **WHEN** a logical symbol is searched and rendered
- **THEN** structured fields drive lookup and the serialized canonical id remains available for round-trip identity
- **AND** human text uses the actionable declaration or matched-export location instead

#### Scenario: Declaring owner is a logical identity

- **GIVEN** two owners declare a same-name member and their syntax nodes have location-based IDs
- **WHEN** logical member identities are constructed
- **THEN** each member stores its owner's canonical logical identity
- **AND** line movement or parser-node replacement does not become part of the owner identity

#### Scenario: Previous member-form encoding is not current

- **GIVEN** a stored logical id that embeds the retired member form
- **WHEN** it is parsed as a current canonical reference
- **THEN** it is rejected
- **AND** the current id round-trips `kind`, `dispatch`, `accessor`, and `nativeKind` without using `.` or `::` as the identity delimiter

#### Scenario: Qualified name is stored beside the simple name

- **GIVEN** `EditChange` owns `execute`
- **WHEN** the logical member is stored
- **THEN** `qualified_name` is `EditChange.execute`
- **AND** the simple name remains `execute`
- **AND** the canonical id does not use `.` or `::`
- **AND** there is no alias row
- **AND** a symbol with no owner has no `qualified_name`

#### Scenario: Declaration parent comes from the adapter

- **GIVEN** a method is nested in a class
- **WHEN** the declaration occurrence is stored
- **THEN** `parentId` is the value emitted by the language adapter
- **AND** a shared language-name list is not what assigned it

#### Scenario: Value and type spellings stay distinct

- **GIVEN** one file declares a value and a type with the same simple name
- **WHEN** logical identities are built
- **THEN** they remain two logical symbols
- **AND** symbol space is what separates them

#### Scenario: Unproven native kind is omitted

- **GIVEN** a member whose grammar does not prove a language-native kind
- **WHEN** member semantics are stored
- **THEN** `nativeKind` is absent
- **AND** `kind`, `dispatch`, and `accessor` are still stored when the grammar proves them

#### Scenario: Line movement keeps the canonical id

- **GIVEN** a member is moved to another line inside the same owner
- **WHEN** the logical symbol is rebuilt
- **THEN** its canonical id is unchanged
- **AND** the declaration occurrence records the new line

### Requirement: Declaration, binding, and logical identity layers

#### Scenario: Equal local names in competing scopes remain distinct

- **GIVEN** two nested scopes each declare a local callable named `same`
- **WHEN** their declaration occurrences, bindings, and semantic identities are built
- **THEN** each physical declaration retains its own location identity
- **AND** the local bindings have different scope identities
- **AND** they do not collapse into one logical target

#### Scenario: Overload movement preserves one logical target

- **GIVEN** several declarations form one language-defined overload group
- **WHEN** an overload declaration moves to another line without changing the owner or semantic signature group
- **THEN** its physical declaration ID changes
- **AND** the logical target ID remains unchanged
- **AND** the target still retains every declaration occurrence

#### Scenario: Physical-only declaration remains navigable

- **GIVEN** an adapter classifies a routine-local declaration as physical-only
- **WHEN** graph identities are materialized
- **THEN** the declaration remains available by physical ID and range
- **AND** no logical symbol is fabricated for it

#### Scenario: Missing group evidence does not create a group

- **GIVEN** two same-name declarations have no language grouping key
- **WHEN** logical identities are assembled
- **THEN** the absent keys are not treated as one shared group
- **AND** the declarations remain distinct semantic candidates

### Requirement: Member semantics and symbol spaces

#### Scenario: Same-name forms remain distinct

- **GIVEN** a type exposes a getter and setter with the same name in distinct spaces
- **WHEN** identities are built
- **THEN** neither symbol space nor language case semantics are collapsed

#### Scenario: Accessor and dispatch are stored together

- **GIVEN** an instance getter and a static getter share a simple name
- **WHEN** member semantics are stored
- **THEN** each record has both an accessor axis and a dispatch axis
- **AND** no `memberForm` field remains

#### Scenario: Constructor is not an instance method

- **GIVEN** a class declares a constructor and an instance method
- **WHEN** member semantics are stored
- **THEN** the constructor's kind is constructor
- **AND** the instance method's dispatch is instance

#### Scenario: Case is not folded globally

- **GIVEN** `Execute` and `execute` are members of the same owner in a case-sensitive language
- **WHEN** identities are built
- **THEN** they remain two logical symbols

### Requirement: First-class binding model

#### Scenario: Binding identity survives relation deduplication

- **GIVEN** two exports reach the same relation endpoints
- **WHEN** facts are deduplicated
- **THEN** both public binding identities and routes remain addressable

#### Scenario: Competing targets retain distinct route identities

- **GIVEN** one barrel exposes the same exported name and symbol space from two source modules
- **WHEN** both proven routes are indexed into the same public export slot
- **THEN** neither route overwrites the other
- **AND** their independently addressable binding identities preserve both canonical targets

#### Scenario: Package re-export keeps the publishing logical id

- **GIVEN** `sdk:src/index.ts` re-exports `runIsolatedGraphIndex` from the code-graph public entry
- **WHEN** the public binding is stored
- **THEN** its surface is `sdk:src/index.ts`
- **AND** its target is the logical id published by that entry file
- **AND** the target is not the first same-named symbol found anywhere in code-graph

#### Scenario: Export alias keeps the source target

- **GIVEN** a file exports `runIsolatedGraphIndex` as `runIndex`
- **WHEN** the public binding is stored
- **THEN** the exported name is `runIndex`
- **AND** the target is the logical id of `runIsolatedGraphIndex`

#### Scenario: Default export stays addressable

- **GIVEN** a module has a default export and a named export
- **WHEN** both bindings are stored
- **THEN** the default binding has its own identity
- **AND** a star re-export does not copy that default binding

#### Scenario: Same slot in two spaces stays two bindings

- **GIVEN** one surface exports the same name as a value and as a type
- **WHEN** both routes are stored
- **THEN** symbol space keeps them as two bindings

#### Scenario: Shadowed local bindings remain distinct

- **GIVEN** two local bindings with the same name and scope declared at different source ranges
- **WHEN** their identities are built
- **THEN** their identities differ
- **AND** each preserves its own source range

### Requirement: Evidence-preserving semantic projection

#### Scenario: Several physical routes aggregate to one semantic result

- **GIVEN** two declarations of one logical method have distinct incoming `CALLS` relations
- **WHEN** the relations are projected to semantic impact
- **THEN** the logical method appears once
- **AND** both physical relations and caller locations remain in its evidence

#### Scenario: Logical coverage is found from a reached declaration

- **GIVEN** a spec has `COVERS_SYMBOL` to a logical target
- **AND** impact traversal reaches one physical declaration of that target
- **WHEN** reverse coverage is projected
- **THEN** the spec is returned with the reached declaration as evidence
- **AND** the physical declaration ID is not used as the coverage endpoint

### Requirement: Index coverage facts

#### Scenario: Failed parse remains queryable

- **WHEN** a discovered file fails parsing
- **THEN** its persisted coverage records the failure and indexed content hash
