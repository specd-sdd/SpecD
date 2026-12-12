# Symbol Model

## Purpose

A code graph needs a unified, language-agnostic representation of source code structure before any persistence, traversal, or impact analysis can operate on it. The symbol model defines the domain entities and value objects that represent files, symbols, and the relationships between them — the foundational vocabulary for the entire `@specd/code-graph` package.

## Requirements

### Requirement: File node

A `FileNode` SHALL represent a single source file in the workspace. It contains:

- **`path`** (`string`) — globally unique path in format `{workspaceName}:{relativeToCodeRoot}` (e.g. `core:src/index.ts`). Forward-slash-normalized. This is the node's canonical identity.
- **`projectRelativePath`** (`string`) — forward-slash-normalized path from the project root containing the active `specd.yaml` to the file on disk (e.g. `packages/core/src/index.ts`). This path is not the node identity and MAY include `..` segments when the file lives outside the project root.
- **`language`** (`string`) — language identifier (e.g. `typescript`, `python`). Determined by the language adapter at index time.
- **`contentHash`** (`string`) — hash of the file's content at last index. Used for incremental diffing.
- **`workspace`** (`string`) — the workspace name this file belongs to (e.g. `core`, `cli`, `default`).
- **`description`** (`string | undefined`) — optional cleaned file-level documentation extracted by the language adapter (e.g. module docstring, `@fileoverview` block, package doc). Absent when the file has no file-level documentation.

Two `FileNode` values are equal if and only if their `path` fields match (since `path` includes the workspace name prefix and remains the canonical graph identity). `projectRelativePath` exists for user-facing lookup and diagnostics; it MUST NOT replace the canonical workspace-prefixed path in persisted relations or symbol identifiers.

A `FileNode` additionally carries two optional fields reported by the language adapter in the file analysis. **`namespace`** (`string | undefined`) is the namespace the file declares (for example a PHP namespace); it is stored so that a file hydrated from the store without re-analysis still contributes its qualified names. **`namespaceSeparator`** (`string | undefined`) is the separator that joins `namespace` and a symbol name into a qualified name (for example `\` for PHP, `.` for Python). Both are absent when the file declares no namespace, and `namespaceSeparator` is present if and only if `namespace` is present. Neither `description` nor namespace fields take part in `FileNode` equality.

### Requirement: Spec node

A `SpecNode` SHALL represent a spec directory in the workspace. It contains:

- **`specId`** (`string`) — the spec identifier in `workspace:package/topic` format (e.g. `core:change`, `_global:_global/architecture`). This is the node's identity.
- **`path`** (`string`) — workspace-relative path to the spec directory (e.g. `specs/core/change`).
- **`title`** (`string`) — from `.specd-metadata.yaml` `title` field. Defaults to the `specId` if metadata is absent.
- **`description`** (`string`) — from `.specd-metadata.yaml` `description` field. Empty string if absent.
- **`contentHash`** (`string`) — hash of concatenated spec artifacts, excluding `.specd-metadata.yaml`. `spec.md` first if present, then remaining artifacts in alphabetical order. Used for incremental diffing.
- **`content`** (`string`) — concatenated artifact text for full-text search. Same ordering as `contentHash`: `spec.md` first if present, then remaining artifacts alphabetically. Excludes `.specd-metadata.yaml`.
- **`dependsOn`** (`string[]`) — ordered list of spec IDs this spec depends on, extracted from `.specd-metadata.yaml`. Defaults to `[]` if metadata is absent.
- **`workspace`** (`string`) — the workspace name this spec belongs to (e.g. `core`, `_global`).

Two `SpecNode` values are equal if their `specId` fields match.

### Requirement: Symbol node

A `SymbolNode` SHALL represent a named code construct extracted from a file. It contains:

- **`id`** (`string`) — deterministic identifier computed from `filePath + kind + name + line + column`; the existing start-location identity remains unchanged.
- **`name`** (`string`) — the symbol's declared name.
- **`kind`** (`SymbolKind`) — the category of this symbol.
- **`filePath`** (`string`) — workspace-prefixed path of the file containing this symbol.
- **`projectRelativePath`** (`string`) — forward-slash-normalized path from the project root to the file containing this symbol (e.g. `packages/core/src/index.ts`), denormalized from the owning file node at index time.
- **`line`** (`number`) — 1-based start line of the complete syntactic construct.
- **`column`** (`number`) — 0-based start column of the complete syntactic construct.
- **`endLine`** (`number`) — 1-based end line of the complete syntactic construct.
- **`endColumn`** (`number`) — 0-based exclusive end column of the complete syntactic construct.
- **`selectionRange`** (`SourceRange`) — exact range of the declared name or equivalent addressable selection.
- **`parentId`** (`string | undefined`) — optional physical symbol ID of the enclosing container or routine.
- **`comment`** (`string | undefined`) — optional cleaned documentation comment text with language comment delimiters stripped column-aware while preserving internal formatting such as markdown lists.
- **`declarationText`** (`string | undefined`) — optional normalized declaration header of the **declarator** in the language's native syntax (whitespace and newlines collapsed to single spaces, no body, no trailing delimiter, no annotations/decorators, no initializer values for variables or properties). Module-visibility keywords such as `export` / `export default` (and language equivalents that wrap the declarator) MUST NOT appear in `declarationText`; exportability is a separate public-binding / consumer concern (e.g. file-outline), not part of the signature string.
- **`returnTypeText`** (`string | undefined`) — optional complete return type text from the highest-precedence source within the declaration's own file (`header > annotation > documentation`), normalized as written.
- **`returnTypeSupplement`** (`string | undefined`) — optional return type text populated if and only if `returnTypeText` is present and not already shown in `declarationText`. MUST NOT duplicate text already present in `declarationText`.
- **`throwsText`** (`string | undefined`) — optional canonical comma-space-joined (`", "`) list of exceptional error types the symbol can raise (header clause, own-body `throw`/`raise`, annotations, documentation), deduplicated by adapter-normalized type name. Errors-as-values belong to `returnTypeText`, never `throwsText`.
- **`throwsSupplement`** (`string | undefined`) — optional subset of `throwsText` not already shown in `declarationText`, preserving canonical order. MUST NOT duplicate entries already present in `declarationText`.
- **`returnPrincipalLogicalId`** (`string | undefined`) — optional `LogicalSymbol.id` of the single indexed type obtained by a caller on the success path after the language's standard unwrapping; absent when unresolved, built-in, top-type, void, or ambiguous.
- **`returnPrincipalRequiresUnwrap`** (`boolean | undefined`) — optional flag indicating whether obtaining the return principal requires an explicit unwrap operator at the call site (e.g. `await`, `?`); nullable unions do not require explicit unwrapping.

All new contract fields are additive and optional. Contract fields describe the physical declaration from sources in its own file only; consumers MUST NOT parse `declarationText` to recover structured contract information.

`SourceRange` SHALL contain 1-based `startLine`/`endLine` and 0-based `startColumn`/exclusive `endColumn`. The complete construct range SHALL be non-empty, SHALL contain `selectionRange`, and SHALL be suitable for extracting the whole declaration or body from the indexed content. `line` and `column` remain aliases of the construct range start for compatibility and symbol-id construction.

All node families (Specs, Files, Symbols, Documents) SHALL use workspace-qualified canonical identities as their unique primary keys.

### Requirement: File analysis model

The code graph SHALL define immutable runtime analysis value objects that capture the complete compact result of analyzing a source file before relation resolution.

The shared runtime model MUST include:

- **`FileAnalysisDraft`** — adapter-emitted file analysis before the indexer assigns run-local file identity
- **`FileAnalysis`** — registered file analysis that includes the file's run-local ID, workspace-prefixed path, language, content hash, compact facts, and optional per-file parser state
- **`ParserState`** — optional compact parser-specific state retained only when it avoids repeated deterministic work later in the same indexing run
- **`AdapterSessionState`** — optional compact run-scoped adapter state retained only when it provides deterministic shared caches across multiple files in the same indexing run

`FileAnalysisDraft` and `FileAnalysis` MUST represent, at minimum:

- symbols emitted for the file
- import declarations emitted for the file
- deterministic binding facts emitted for the file
- deterministic call facts emitted for the file
- namespace or equivalent qualified-name context when the language supports it
- optional file/document node metadata already normalized for indexing

These runtime analysis value objects SHALL remain distinct from persisted graph-store entities. They exist to support in-memory indexing passes and MUST NOT require changes to persisted symbol IDs, relation IDs, or graph-store schemas.

### Requirement: Shared indexing lookups

The symbol model SHALL support run-scoped lookup structures that make deterministic relation resolution bounded by relevant matches rather than full symbol scans.

The shared runtime lookup model MUST support:

- file lookup by workspace-prefixed path and run-local file ID
- symbol lookup by file, simple name, and qualified name
- traversal from file to symbols and symbol back to file
- lookup of specs and documents that participate in cross-entity relations during the same indexing run
- traversal between specs and covered symbols when that relationship is needed by later phases
- relation deduplication keys before final persistence

These lookups MAY be implemented by `IndexSession` and `SymbolIndex` collaborating internally, but the externally visible runtime model MUST preserve a common lookup contract across all built-in adapters and indexer phases.

### Requirement: Compact retained analysis state

The retained runtime analysis model MUST prioritize compact, immutable data over heavyweight parser artifacts to reduce garbage-collection pressure during large indexing runs.

Retained `ParserState`, `AdapterSessionState`, binding facts, call facts, imports, and lookup indexes MUST use plain data structures and MUST NOT retain AST nodes, parser trees, parser cursors, or equivalent heavyweight objects once per-file analysis completes.

### Requirement: Document category

The graph SHALL support a `document` category for textual non-code nodes.

- **`DocumentNode`** represents a file that does not map to symbol semantics but is searchable via full-text content and identifiable by path.
- Identities for documents follow the same format as `FileNode` (`workspace:path`), including the reserved `root:` namespace.

### Requirement: SymbolKind enum

`SymbolKind` SHALL be a closed string enum with the following 8 members:

- `function`
- `class`
- `method`
- `variable`
- `type`
- `interface`
- `enum`
- `property`

No other values are permitted. Language adapters MUST map language-specific constructs to one of these kinds or skip the construct entirely.

The semantic contract for state and shape-member declarations SHALL be normalized across all supported languages as follows:

- State declared at file or module scope SHALL be assigned `SymbolKind.Variable` with `parentId` undefined.
- State declared local to a routine (function or method body) SHALL be assigned `SymbolKind.Variable` with `parentId` set to the enclosing routine's symbol ID.
- State encapsulated within a type or container construct (class, interface, struct, type alias, protocol, or enum — including interface property signatures and enum members) SHALL be assigned `SymbolKind.Property` with `parentId` set to the enclosing container's symbol ID.
- Interface method signatures and abstract method signatures SHALL be assigned `SymbolKind.Method` with `parentId` set to the enclosing container's symbol ID and `DeclarationOccurrenceForm.Signature`.

### Requirement: Relation types

Relations between nodes SHALL be represented as typed edges. Each relation has a `source`, `target`, and `type`. The following relation types are defined:

| Type            | Source | Target | Meaning                                                               | Phase |
| --------------- | ------ | ------ | --------------------------------------------------------------------- | ----- |
| `IMPORTS`       | File   | File   | Source file imports from target file                                  | v1.5  |
| `DEFINES`       | File   | Symbol | File contains the symbol's declaration                                | v2    |
| `CALLS`         | Symbol | Symbol | Source symbol invokes target symbol                                   | v2    |
| `CONSTRUCTS`    | Symbol | Symbol | Source symbol constructs or instantiates target type                  | v2    |
| `USES_TYPE`     | Symbol | Symbol | Source symbol references target type in a non-return static position  | v2    |
| `RETURNS`       | Symbol | Symbol | Source symbol references target type in its return contract           | v2    |
| `THROWS`        | Symbol | Symbol | Source symbol can raise target error type as exceptional control flow | v2    |
| `EXPORTS`       | File   | Symbol | File exports the symbol as public API                                 | v2    |
| `DEPENDS_ON`    | Spec   | Spec   | Spec depends on target spec                                           | v1.5  |
| `COVERS_FILE`   | Spec   | File   | Spec has a file-level implementation link to the target file          | v2+   |
| `COVERS_SYMBOL` | Spec   | Symbol | Spec has a symbol-level implementation link to the target symbol      | v2+   |
| `EXTENDS`       | Symbol | Symbol | Source type extends or inherits from target type                      | v2    |
| `IMPLEMENTS`    | Symbol | Symbol | Source type fulfills or implements target contract/type               | v2    |
| `OVERRIDES`     | Symbol | Symbol | Source method overrides or concretely fulfills target one             | v2    |

The symbol model SHALL export two canonical, immutable shared relation-type sets so traversal, hotspots, storage, and incremental closure never duplicate hardcoded lists:

- **`SYMBOL_DEPENDENCY_RELATION_TYPES`**: `[CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS]`.
- **`SYMBOL_TRAVERSAL_RELATION_TYPES`** (symbol dependencies plus hierarchy): `[CALLS, CONSTRUCTS, USES_TYPE, RETURNS, THROWS, EXTENDS, IMPLEMENTS, OVERRIDES]`.

### Requirement: Relation value object

A `Relation` SHALL be a value object containing:

- **`source`** (`string`) — the id or path of the source node.
- **`target`** (`string`) — the id or path of the target node.
- **`type`** (`RelationType`) — one of the relation types defined above.
- **`metadata`** (`Record<string, unknown> | undefined`) — optional adapter-specific metadata (e.g. import specifier, call site line number).

Two `Relation` values are equal if `source`, `target`, and `type` all match.

### Requirement: Hierarchy relation semantics

Hierarchy relations SHALL use the following normalization rules:

- `EXTENDS` connects one type symbol to another type symbol when the source inherits behavior or structure from the target.
- `IMPLEMENTS` connects one type symbol to another contract-bearing symbol when the source fulfills the target's required shape or behavior.
- `OVERRIDES` connects one method symbol to another method symbol when the source method replaces, concretizes, or fulfills the target method through inheritance or contract implementation.

`OVERRIDES` is a first-class persisted relation in this model; it is not deferred to derived traversal logic.

Adapters MAY normalize inheritance-adjacent constructs from supported languages into these relations when the normalized edge remains useful for code understanding, impact discovery, hotspot analysis, and affected-spec discovery.

### Requirement: Import declaration

An `ImportDeclaration` SHALL represent a parsed import statement or deterministic import expression extracted from source code. It contains:

- **`localName`** (`string`) — the identifier used locally in the importing file. File-only import forms use an empty string.
- **`originalName`** (`string`) — the identifier as declared in the source module. File-only import forms use an empty string.
- **`specifier`** (`string`) — the raw import specifier string.
- **`isRelative`** (`boolean`) — true if the specifier is a relative path.
- **`kind`** (`'named' | 'namespace' | 'default' | 'side-effect' | 'dynamic' | 'require' | 'blank' | undefined`) — optional import form metadata. `undefined` is equivalent to `named` for backwards compatibility.

`ImportDeclaration` is a pure syntactic representation — it contains no resolution information. The indexer resolves specifiers to files and symbol ids using the adapter registry and monorepo package map.

Side-effect imports, string-literal dynamic imports, CommonJS `require()` calls, and Go blank imports MUST be representable as file-only import declarations without creating fake local symbols.

### Requirement: Scoped binding model

The symbol model SHALL define immutable, language-agnostic value objects for deterministic scoped binding and call resolution. These value objects are analysis inputs and intermediate results that normalize source-language facts before they are converted into persisted graph relations.

The shared model SHALL represent:

- **Scope ownership**: file, class/type, method, function, and block scopes when the adapter can identify them deterministically.
- **Binding facts**: source-location-aware facts that bind a visible name or receiver to a declared, constructed, imported, inherited, framework-managed, call-initialized (for never-reassigned single-initializer bindings), or otherwise deterministic target type or symbol candidate.
- **Binding source kind**: local, parameter, property/field, return type, class-managed, inherited, file/global, imported type, framework-managed, constructor call, call-initialized, and alias-from-known-binding.
- **Call facts**: source-location-aware facts for free calls, member calls, static calls, and constructor calls, including the enclosing caller symbol when known, an optional `unwrappedAtCallSite` boolean indicating whether the call site applies the language's explicit unwrap operator, and an optional direct-throw indicator when the call or construction is the direct operand of a throw/raise statement.
- **Return principal reference facts**: optional adapter-emitted, language-neutral reference to the unwrapped principal return type of a declaration together with `requiresUnwrap: boolean`, without requiring the resolver to know language wrapper syntax or top-type names.
- **Throw type facts**: source-location-aware facts recording error type references raised from header clauses, own-body throw/raise statements, annotations, or documentation.
- **Resolution metadata**: deterministic reason strings and optional confidence or diagnostic metadata that explain why a binding, principal, or call candidate was accepted or dropped.

Binding facts, call facts, return principal reference facts, and throw type facts MUST be immutable value objects with `readonly` properties. They MUST use workspace-prefixed file paths and symbol IDs when they reference graph entities.

**Cycle Detection**: The scoped binding environment resolution SHALL implement cycle detection when traversing the scope hierarchy (e.g., following `parentId` links). If a circular reference is detected, the traversal MUST be aborted to prevent infinite loops, and no resolution result SHALL be returned for that lookup.

Resolution SHALL remain conservative. It MUST NOT model arbitrary runtime state, reflection, runtime container identifiers, body-inferred return types, or whole-program data flow; return-driven local binding typing is bounded to declared or documented callee principals within a single routine up to depth 3.

### Requirement: Scoped binding relation output

Scoped binding and call resolution SHALL emit deterministic graph relations using the persisted relation vocabulary:

- `IMPORTS` for file-level dependencies that resolve to files.
- `CALLS` for deterministic invocations from one symbol to another callable symbol, including Member and Static calls resolved under owner-aware candidate selection (see Requirement: Owner-aware member and static call resolution).
- `CONSTRUCTS` for deterministic constructor or constructor-like instantiation from an enclosing symbol to the constructed class/type symbol when NOT the direct operand of a throw/raise expression.
- `USES_TYPE` for deterministic non-return type references from an enclosing symbol to a referenced type, interface, enum, or class symbol (parameters, properties/fields, constructor injection, imported type annotations).
- `RETURNS` for deterministic return-position type references from a symbol to a referenced type symbol; `RETURNS` replaces `USES_TYPE` for return positions so no duplicate `USES_TYPE` edge is emitted for the same return reference.
- `THROWS` for deterministic error-type references from a symbol to an error type raised by its header clause, own-body throw/raise, annotations, or documentation; when a construction expression is the direct operand of a throw/raise, `THROWS` replaces `CONSTRUCTS` so no duplicate `CONSTRUCTS` edge is emitted for that throw operand.
- `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` for deterministic hierarchy and method-fulfillment relationships.

Constructor calls such as `new ClassName()` and language-equivalent constructor-like expressions outside a direct throw operand SHALL emit `CONSTRUCTS` when the constructed target resolves deterministically.

Scoped binding and call resolution SHALL NOT persist symbol-to-symbol dependency relations where the source symbol id and target symbol id are identical. Self-relations do not represent external blast radius and MUST be dropped before graph persistence.

Unresolved binding facts, return principal facts, throw facts, and call facts SHALL NOT create speculative graph edges. They MAY be preserved as non-persisted diagnostics or persisted resolution steps with rejection reasons.

### Requirement: Owner-aware member and static call resolution

When scoped binding resolves a `Member` or `Static` call fact to a callable target for persisted `CALLS` emission, and the call's receiver resolves to exactly one target symbol, candidate members SHALL be restricted to symbols whose physical `parentId` equals that receiver symbol's `id` and whose simple name matches the call name.

Candidate collection MUST NOT use the receiver's file path as the sole membership filter when a unique receiver symbol is known. Same-named methods that share a file but have different `parentId` values MUST NOT compete as if they were co-owners of the call.

If zero candidates remain, or more than one distinct symbol id remains after owner filtering, the call MUST NOT emit a `CALLS` edge. The resolver MUST NOT guess, score, or arbitrarily pick among homonyms. When the receiver itself does not resolve to a unique symbol, the existing conservative unresolved behaviour SHALL apply (no speculative edge).

### Requirement: Qualified reference facts

`FileAnalysisDraft` and `FileAnalysis` SHALL accept an optional `qualifiedReferenceFacts` collection. An absent collection is equivalent to an empty one, and an adapter that does not emit qualified references remains valid and MUST NOT be required to change.

A qualified reference fact records a name written as `qualifier.name` in source, where the qualifier is a single identifier. It MUST carry:

- **`qualifier`** — the identifier before the dot, exactly as written
- **`name`** — the identifier after the dot, exactly as written
- **`kind`** — one of `call`, `construct`, or `type`, naming the position where the reference occurs
- **`sourceSymbolId`** — the innermost declaration whose complete parser-derived range contains the reference, when one exists
- **`location`** — the parser-derived source location of the reference

A qualified reference fact is evidence of syntax only. It MUST NOT by itself imply a relation or a target; whether `qualifier` names an imported namespace, and what `name` resolves to, is decided by the resolution defined in `code-graph:language-adapter`.

Qualified reference facts SHALL be plain immutable data, MUST NOT retain AST nodes or parser objects, and MUST NOT require changes to persisted symbol IDs, relation IDs, or graph-store schemas.

### Requirement: Immutability

All model types — `FileNode`, `SymbolNode`, `Relation`, and any aggregate containing them — SHALL be immutable value objects. Properties MUST be `readonly`. Mutations to the graph happen exclusively through the `GraphStore` port's atomic upsert operations, which replace entire file-scoped slices. There is no in-place mutation API.

### Requirement: Error types

`@specd/code-graph` SHALL define its own `SpecdCodeGraphError` base class which MUST extend `SpecdError` from `@specd/core`. All package-specific errors MUST extend `SpecdCodeGraphError`.

By extending `SpecdError`, all code-graph errors automatically follow the "Specd Error Contract" defined in [`default:_global/error-handling-conventions`](../../_global/error-handling-conventions/spec.md), including the `specd: true` discriminator and machine-readable `code` requirement.

- `InvalidSymbolKindError` — when a symbol kind value is not in the `SymbolKind` enum
- `InvalidRelationTypeError` — when a relation type value is not in the defined set
- `DuplicateSymbolIdError` — defined for unexpected symbol identity collision conditions during model validation
- `StoreNotOpenError` — when an operation is attempted on a closed or uninitialized store

### Requirement: Logical symbol and canonical reference model

The graph SHALL distinguish syntax-level declaration occurrences from logical symbols. A logical symbol MAY contain multiple declarations when the source language defines an overload set, declaration merge, augmentation, or equivalent single semantic identity. Competing declarations that do not form one language-defined symbol MUST remain distinct.

Every logical symbol SHALL expose structured workspace, declaring surface, declaring owner, symbol space, simple name, and member semantics, plus one versioned canonical reference. Structured fields are authoritative and SHALL drive semantic lookup. The canonical reference MUST be delimiter-safe, MUST include the member-semantics axes, and MUST round-trip with escaping. It MUST remain stable across line and column movement. Human text presentations MUST NOT be the primary actionable location, and `.` or `::` MUST NOT be the canonical identity delimiter.

The canonical reference replaces the previous encoding that embedded a single member form. Readers MUST NOT accept that previous encoding as a current logical id. Derived storage is rebuilt; the model MUST NOT keep both encodings as canonical.

A logical symbol that has a declaring owner SHALL expose `qualified_name`: the generic dotted path rebuilt from the owner chain and the simple name, such as `GetStatus.execute`. A symbol with no owner MUST NOT expose a qualified name. `qualified_name` is a stored exact-match spelling. It MUST NOT be part of the canonical id, MUST NOT replace the simple name, and MUST NOT be stored as an alias row. `.` is the only stored separator. A `::` query compares as that same spelling. Generic and language-native spellings MAY still be rendered on demand. Full-text search text MUST NOT be the exact-match store for this spelling.

A logical symbol MUST NOT carry a package name. Workspace on the file id and the adapter's package-to-workspace map are the package identity.

The existing location-based `SymbolNode.id` and closed `SymbolKind` remain valid. Symbol space and member semantics are additive dimensions and MUST NOT overload `SymbolKind`. `SymbolKind` stays the closed broad enum (`function`, `class`, `method`, `variable`, `type`, `interface`, `enum`, `property`). Namespace or module is an owner-path role and a surface, not a new `SymbolKind`.

A logical member's `declaringOwner` SHALL be the canonical logical identity of the type, namespace, module, object, receiver type, trait, contract, or other language-defined owner that syntactically declares it. It MUST NOT contain a parser-node identifier, a location-based child or parent ID, or a display-only qualified name. Adapters SHALL create or locate the logical owner before constructing member identities. Only declarations that are top-level in their language surface MAY omit the owner.

`parentId` on a declaration occurrence SHALL be emitted by the language adapter that analyzed the file, establishing lexical hierarchy (container types owning methods and properties, routines owning local variables and nested functions). The shared model MUST NOT assign it from a hardcoded language list.

Same-name members under different declaring owners SHALL always have different logical identities. Moving a declaration within the same logical owner without changing its semantic identity MUST NOT change its canonical reference merely because its source line or parser node changes.

### Requirement: Declaration, binding, and logical identity layers

The graph SHALL distinguish three identity layers:

- a declaration occurrence represented by a location-backed `SymbolNode`, which is physical source evidence and MAY exist without a logical target;
- a `LocalBinding`, which identifies a visible name inside a lexical scope and MUST preserve its scope and source range; and
- a `LogicalSymbol`, which identifies one language-defined semantic target and MAY own one or more declaration occurrences.

These layers MUST NOT be treated as bijective. Parameters, receivers, aliases, ordinary local variables, and other scope-bound names SHALL remain local bindings unless the language adapter proves that the declaration is an addressable semantic target. A physical declaration that has no logical target MUST remain available for navigation and dependency evidence rather than being dropped.

Logical identity MUST be independent of ordinary line and column movement. It SHALL include the canonical logical owner whenever the language defines an owner, and declarations in competing lexical scopes MUST NOT collapse merely because their simple name, broad `SymbolKind`, file, or surface matches.

Multiple declarations SHALL share one logical identity only when the language adapter supplies positive, language-defined grouping evidence, such as a proven overload set or declaration merge. An absent, empty, or unknown grouping key is evidence of no group and MUST NOT cause equal-name declarations to merge. The logical target SHALL retain the complete deterministic declaration set. Declaration-level form, including signature versus implementation, MUST NOT change the logical member identity of a proven group.

### Requirement: Member semantics and symbol spaces

The common model SHALL represent a member with `MemberSemantics`: `kind`, `dispatch`, `accessor`, and optional `nativeKind`. These axes MUST be representable together. An instance getter is both an accessor and instance-dispatched. A static getter is static and an accessor. `nativeKind` MAY retain a proven language nuance. The shared model MUST NOT depend on a TypeScript, Python, Go, or PHP enum for that nuance.

`MemberForm` MUST NOT remain on `LogicalSymbol`, resolver inputs, store lookups, or persisted columns beside these axes.

The model SHALL preserve language-defined lookup spaces such as type, value, namespace or module, and property. Identifier normalization and case comparison SHALL be language-sensitive. No shared model operation may globally lowercase symbol identifiers.

The model SHALL NOT collapse distinct same-name forms that differ in kind, dispatch, accessor, or symbol space.

### Requirement: First-class binding model

A public export slot SHALL be looked up by public surface, exported name, and symbol space. Each proven route occupying that slot SHALL have an independently addressable binding identity that also distinguishes its canonical target or ordered re-export provenance, so competing routes cannot overwrite one another. Anonymous and default exports SHALL remain addressable through binding identity.

A public binding's `surface` is the file that exports the name. Its `targetId` is the logical symbol that name publishes. That logical symbol MAY be declared in another workspace. The binding MUST NOT be created by choosing the first same-named symbol in the target workspace.

A local binding SHALL preserve lexical scope and source range. Distinct aliases, shadowed bindings, multiple public routes between identical relation endpoints, and competing targets exposed through the same public slot MUST NOT collapse because ordinary `Relation` equality ignores metadata. Generic and native spellings MUST NOT be stored as alias rows.

### Requirement: Evidence-preserving semantic projection

Physical `CALLS`, `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, `THROWS`, `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` relations SHALL remain the authoritative dependency evidence. A semantic projection MAY aggregate or deduplicate results by logical identity, but it MUST retain every physical declaration, relation, and source location that justifies the projected result.

Physical declarations without a logical mapping SHALL remain representable in semantic query results as declaration-only evidence. Counts and risk summaries MUST identify whether their unit is physical occurrences, unique logical targets, or both; one field MUST NOT silently mix those units.

`COVERS_SYMBOL` SHALL target a `LogicalSymbol.id`. Physical declaration traversal MUST be projected to its logical identity before reverse symbol-coverage lookup, and returned coverage evidence SHALL retain contributing declaration locations when available.

### Requirement: Index coverage facts

The model SHALL represent persisted per-file/package indexing coverage and failure reasons, including indexed, excluded, unsupported adapter/capability, parse-failed, and partial states. Coverage facts SHALL include the indexed content hash needed to determine whether absence is trustworthy.

## Constraints

- All model types are value objects — no identity beyond structural equality (except `SymbolNode.id` which is deterministic)
- `SymbolKind` is a closed enum — adding a new kind requires a spec change
- `RelationType` is a closed set — adding a new type requires a spec change
- Depends on `@specd/core` as a runtime dependency
- `COVERS` relations are deferred to v2+ — the type exists in the model but is not populated by any v1.5/v2 process
- `DEPENDS_ON` relations are populated by the indexer in v1.5, reading from `.specd-metadata.yaml` or `spec.md`
- `CONSTRUCTS`, `USES_TYPE`, `RETURNS`, and `THROWS` are first-class persisted relations in v2 and are part of the base graph vocabulary for supported languages
- `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` are first-class persisted relations in v2 and are part of the base graph vocabulary for supported languages

## Examples

```typescript
// FileNode — path includes workspace prefix
const file: FileNode = {
  path: 'core:src/domain/entities/change.ts',
  projectRelativePath: 'packages/core/src/domain/entities/change.ts',
  language: 'typescript',
  contentHash: 'sha256:abc123...',
  workspace: 'core',
  description: 'Change domain entity and lifecycle transitions.',
}

// SymbolNode — id and filePath include workspace prefix
const symbol: SymbolNode = {
  id: 'core:src/domain/entities/change.ts:function:createChange:42:0',
  name: 'createChange',
  kind: SymbolKind.Function,
  filePath: 'core:src/domain/entities/change.ts',
  projectRelativePath: 'packages/core/src/domain/entities/change.ts',
  line: 42,
  column: 0,
  endLine: 58,
  endColumn: 1,
  selectionRange: { startLine: 42, startColumn: 16, endLine: 42, endColumn: 28 },
  parentId: undefined,
  comment: 'Creates a new Change entity from the given parameters.',
  declarationText: 'function createChange(input: CreateChangeInput): Change',
  returnTypeText: 'Change',
  returnTypeSupplement: undefined,
  throwsText: 'InvalidChangeError',
  throwsSupplement: 'InvalidChangeError',
  returnPrincipalLogicalId: 'logical|2|...',
  returnPrincipalRequiresUnwrap: false,
}
```

## Spec Dependencies

- [`default:_global/conventions`](../../../_global/conventions/spec.md) — shared type and naming conventions
- [`default:_global/error-handling-conventions`](../../../_global/error-handling-conventions/spec.md) — invariant and error-shape expectations
- [`code-graph:document-model`](../document-model/spec.md) — concrete document-node category layered onto the shared graph vocabulary

## ADRs

- [ADR-0024: Logical symbol resolution](../../../docs/adr/0024-logical-symbol-resolution.md)
- [ADR-0028: Denormalized Project-Relative Paths in Code Graph SQLite Store](../../../docs/adr/0028-denormalized-project-relative-paths-in-code-graph-sqlite-store.md)
