# Resolve Symbol Reference

## Purpose

Stored implementation links and graph selectors need one conservative way to identify
symbols through declarations, aliases, public bindings, and type hierarchies. This
spec defines the language-neutral resolution contract, its evidence requirements, and
the outcomes consumers may rely on.

## Requirements

### Requirement: Structured reference input

`ResolveSymbolReference` SHALL accept a workspace, requested symbol text, and optional file, public surface, symbol-space, broad kind, member-semantics, owner, and build-context constraints. Structured identity fields SHALL be authoritative. Rendered canonical references MUST round-trip with escaping and MUST NOT be interpreted by ad hoc delimiter splitting.

A request whose text is `Tipo.miembro` or `Tipo::miembro` SHALL resolve by equality on stored `qualified_name`. It MUST NOT require a file, public surface, or language, and the resolver MUST NOT run every adapter or pick a default language for that lookup. `::` MUST compare as the stored dotted spelling. One match resolves that member. Every match MUST be returned. A supplied file or public surface SHALL filter those matches to symbols visible there. No remaining match is unresolved. The comparison uses only the `qualified_name` value stored in the graph: neither the resolver nor any persisted or session-backed store implementation answering the qualified-name query may derive a qualified name from an owner, a member, or other symbol fields to extend that equality. A logical symbol without stored `qualified_name` MUST NOT match an owner-qualified text query. Session-backed and persisted stores MUST therefore return the same candidates for equivalent facts.

Other human owner-qualified text SHALL be parsed by the language adapter selected from proven context, in this order: an explicit language, the language inferred from the file extension of an anchored file path, or the language inferred from the file extension of an anchored public-surface path. When none of those identifies an adapter, the selected adapter does not provide the `symbolReferenceSyntax` facet, or the facet returns no candidates for non-simple text, that other text MUST resolve as unresolved (`REFERENCE_UNPROVEN`). The resolver MUST NOT fall back to a generic dotted or delimiter parser, to another language's adapter, or to a default language for that text; an anchor without an adapter providing `symbolReferenceSyntax` (for example a Go package surface or a `.go` file) leaves such text unresolved.

Identifier case and normalization SHALL follow the source language. Path and workspace normalization SHALL remain separate from symbol normalization. `MemberForm` MUST NOT remain an input field.

### Requirement: Logical canonical targets

The resolver SHALL return a logical symbol as the canonical target and SHALL retain every declaration occurrence contributing to it. Language-defined overload sets, declaration merging, and equivalent constructs SHALL resolve as one logical target rather than false ambiguity.

When graph selector resolution produces multiple candidate declarations that all belong to the same logical symbol or overload set, the selector resolution SHALL return `status: 'resolved'`. Only declarations belonging to genuinely competing, distinct logical symbols SHALL be treated as ambiguous candidates.

The target SHALL expose workspace, module or package, declaring owner, symbol space, simple name, member form, contributing declaration locations, and a stable canonical reference independent of line or column movement.

### Requirement: Resolution target kind and declaration evidence

A resolved result SHALL discriminate between a canonical logical target and an exact physical declaration occurrence. A logical-target result MUST include the canonical `LogicalSymbol`, the complete deterministic set of contributing declaration occurrences, and the ordered evidence that selected or unified them. An exact-declaration result MUST identify the selected `SymbolNode` and its logical target when one exists.

Canonical IDs, owner-qualified names, and public semantic selectors SHALL resolve at the logical layer. File, line, column, or exact occurrence identifiers MAY select one physical declaration. A consumer MUST NOT infer target kind from a legacy `symbolId` field or reduce a logical result to an arbitrary first declaration.

Ambiguity SHALL be evaluated at the target layer selected by the request. Multiple declarations of one logical overload or merge target are one semantic candidate, while multiple competing logical targets are ambiguous. An exact physical request MAY remain declaration-ambiguous even when the involved declarations share a logical target.

Every selector-level resolution entry point (bare name, file-qualified name, location-backed symbol ID, canonical logical ID, owner-qualified member, and public export) SHALL return the discriminated typed target described above. A selector that matches several declarations of one logical overload or merge target MUST return one logical-target result carrying every contributing declaration, not one arbitrary physical match. A legacy physical `match` field MAY accompany the typed target only as a derived compatibility projection and MUST NOT be the only resolution output.

Public compatibility changes to resolver result types MUST use an explicit discriminant and migration path. Existing fields MUST NOT silently change from physical to logical identity or vice versa.

### Requirement: Public and local binding identity

A public export slot SHALL be selected by public surface, exported name, and symbol
space. Every proven route occupying that slot SHALL have an independently addressable
binding identity that also distinguishes its canonical target or ordered re-export
provenance. Distinct aliases, duplicate re-export routes, and competing targets exposed
through the same slot SHALL remain distinct so resolution can report ambiguity.

A local binding SHALL retain lexical scope and source-range provenance so shadowed
aliases cannot merge. Resolving a local alias SHALL NOT classify it as a public export.
Anonymous and default exports SHALL remain addressable through public binding identity
even when their target declaration has no user-written name.

### Requirement: Deterministic resolution precedence

Resolution SHALL apply this precedence:

1. an exact current canonical logical id;
2. equality on stored `qualified_name` for a dotted or `::` spelling, returning every equal logical symbol;
3. an exact declaration in the explicitly addressed file or owner;
4. an exact public binding in the explicitly addressed public surface;
5. a statically proven scoped import or alias;
6. a statically proven hierarchy path using the source language's precedence rules.

An owner-qualified reference SHALL resolve the owner path first and the member second. The resolver MUST NOT search the graph for only the terminal member name and infer its owner from text rank. A unique same-name symbol without a proven path SHALL NOT resolve the request. Conditional or platform alternatives SHALL remain separate unless the supplied build context deterministically selects one. Cyclic binding or hierarchy paths MUST terminate without duplicate candidates.

A public binding matches on public surface, exported name, and symbol space. File path alone MUST NOT select it. The binding's logical target MAY live in another workspace.

### Requirement: Package import bindings

A local binding created by a package-specifier import SHALL resolve as a statically proven scoped import (precedence rule 5) when its target is persisted. The target MAY live in another workspace. The resolver SHALL report the ordered provenance path from the local binding through the `import:package` step to the public binding and the logical target.

A package import that is not persisted as resolved SHALL leave its local binding without a target, and the resolver SHALL report the reference as unresolved. It MUST NOT search the graph for a same-name symbol in the package's workspace, and a unique same-name symbol SHALL NOT resolve the request.

The resolver MUST NOT depend on a language to follow an `import:package` step; the step is part of the shared provenance vocabulary.

### Requirement: Resolution outcomes

Every result SHALL have exactly one status:

- `resolved` when exactly one logical target is statically proven;
- `ambiguous` when multiple valid targets remain and none is selected;
- `unresolved` when proof is unsafe or unavailable; or
- `missing` only when a current and complete index proves the addressed target absent.

Non-resolved results SHALL include a stable machine-readable reason code and
deterministically ordered candidate summaries when candidates exist. Results SHALL
also expose the ordered, typed evidence path for every proven step.

### Requirement: Freshness and coverage gate

VCS ref equality alone SHALL NOT prove index freshness. Resolution SHALL consume a
batch `AssessIndexedResourceFreshness` capability for every explicitly addressed
resource and every declaration file whose evidence contributes to a candidate. An
addressed source file SHALL be assessed as a file resource. When no source file is
supplied but a public surface is addressed, the public surface SHALL be assessed as
the addressed resource so export presence or absence can be proven. One batch MUST
deduplicate shared inputs, and the resolver MUST NOT embed filesystem, repository,
hashing, or persistence logic.

An exact file-anchored resolution MAY use current targeted evidence despite unrelated
global staleness. A workspace-wide fallback, absence, uniqueness, or ambiguity
decision that requires corpus completeness SHALL remain `unresolved` whenever global
health is stale or unknown.

Unknown, dirty, stale, incompatible, excluded, unsupported, parse-failed, or partial
required evidence SHALL produce `unresolved` with a specific reason and MUST NOT
produce `missing`. Transient inability to assess freshness SHALL use
`freshness-unknown`. A current and completely indexed addressed file that proves a
requested declaration absent, or a current and completely indexed addressed public
surface that proves a requested export slot absent, SHALL produce `missing` without
persisting symbol staleness. Provider availability or generation failures that
prevent safe reads SHALL remain infrastructure errors.

### Requirement: Hierarchy-aware members

Declared or overriding members SHALL take precedence over inherited members.
Contract-qualified references SHALL resolve to the contract member, while impact may
follow implementations and overrides. Inherited, trait, mixin, embedded, promoted,
abstract, and default members SHALL follow deterministic language precedence.

When hierarchy traversal reaches an ancestor owner, the resolver SHALL query the
requested member under that owner; reaching the owner itself MUST NOT be treated as
reaching the requested member. Candidate evidence SHALL retain the owner-to-ancestor
path and the selected ancestor-member declaration.

Competing inherited members SHALL be `ambiguous`. Getter/setter or other same-name
forms SHALL require a member-form constraint when language rules do not select one.
Implicit interface satisfaction SHALL be used only when method sets prove it.
Malformed hierarchy cycles SHALL terminate safely.

### Requirement: Batch and backend-independent resolution

The capability SHALL provide batch resolution for multiple references under one
health snapshot and provider lifecycle. Implementations SHALL use indexed lookups and
cycle-safe bounded traversal rather than scan the complete graph once per reference.

Candidate ordering, provenance ordering, status, and reason codes SHALL be identical
across supported graph-store backends for equivalent graph contents.

The shared semantic resolution capability SHALL depend on `SymbolReferenceReader`, a backend-neutral semantic query contract. Committed and session-backed semantic readers SHALL expose equivalent normalized facts and canonical order. Exact physical-declaration selectors SHALL continue to use full physical-node lookup evidence backed by complete `SymbolNode` reads while preserving the established exact declaration result DTO. A semantic-only caller SHALL use the semantic entry point and MUST NOT synthesize partial physical nodes or use an unrelated generation to satisfy exact selectors.

Batch preparation SHALL index matching facts and provenance adjacency once per bounded batch and reuse evidence across requests. Candidate selection, qualified-member resolution, declaration/position matching, lexical/public lookup, freshness/coverage lookup, hierarchy walks and provenance paths MUST NOT scan whole batch collections for each request. Indexed operations may examine matching candidates and reachable evidence. Results SHALL equal individual requests over the same graph, health and freshness evidence, independent of unrelated requests, duplicates, request order and batch chunking. Preserve existing exact selector, adapter, precedence, member, freshness and ambiguity semantics.

Returned candidate and path ordering SHALL use shared deterministic, locale-independent comparisons, including numeric source coordinates and first-requested-ID order where specified by the port. Equivalent Unicode identifier and file path inputs SHALL produce equivalent evidence across supported readers.

### Requirement: Return principal resolution and return-driven binding typing

The symbol resolver SHALL resolve adapter-emitted principal return-type references and perform conservative return-driven local binding typing using only language-neutral facts from the shared model:

- **Logical return principal derivation**: for each declaration carrying an adapter-emitted principal return-type reference, resolve the reference conservatively to a single indexed `LogicalSymbol.id` (`returnPrincipalLogicalId`). When a callee `LogicalSymbol` has multiple declaration occurrences, inspect `DeclarationOccurrence.form`: if any `signature` occurrences exist, consider only `signature` occurrences; ignore occurrences with no principal reference (which includes language top types already omitted by the adapter); accept the principal if and only if all remaining occurrences agree on the same `LogicalSymbol.id`, otherwise treat as ambiguous and record the rejection reason.
- **Return-driven binding typing**: when a local binding carries a call-initialized binding fact (emitted by the adapter only for single-initializer never-reassigned bindings), resolve the callee and adopt its logical `returnPrincipalLogicalId` if and only if:
  1. the callee resolves deterministically to a single logical target with an unambiguous `returnPrincipalLogicalId`,
  2. if `returnPrincipalRequiresUnwrap` is `true`, the call fact has `unwrappedAtCallSite === true`, and
  3. the typing chain depth within the routine does not exceed **3** (covering direct call chains such as `repo.load(id).archive()` and bindings initialized from previously typed bindings).
- **Owner-based member resolution and `throw factory()`**: Member and Static call resolution on a proven unique receiver SHALL select callable candidates by that receiver's owner identity (physical declaration `parentId` for declaration-level targets, or members owned by the resolved `returnPrincipalLogicalId` for return-typed receivers). Candidate sets MUST NOT be built from same-file name matches alone when a unique receiver owner is known. A call marked as a direct throw operand (`throw factory()`) SHALL emit a `THROWS` relation to the callee's resolved `returnPrincipalLogicalId` target when unambiguous. Zero or multiple remaining candidates after owner filtering MUST NOT emit a speculative edge.
- **Resolution steps**: every accepted or rejected return-principal and return-driven typing step SHALL record a named deterministic reason in `resolution_steps` (e.g. `return-principal-resolved`, `return-type-missing`, `return-principal-ambiguous`, `overload-return-mismatch`, `callee-unresolved`, `unwrap-required-missing`, `inference-depth-exceeded`) anchored to a file-mappable `fromId` so incremental closure reaches dependents on subsequent contract edits.

## Constraints

- Resolution MUST NOT mutate stored implementation links or archived sidecars.
- Fuzzy matching, edit distance, and best-candidate guessing are prohibited.
- Runtime reflection, computed imports, monkey patching, and unproven interprocedural
  value flow remain unresolved.
- Adapter-specific syntax analysis belongs to language adapters, not this resolver.

## Spec Dependencies

- `code-graph:symbol-model` — logical symbols, declarations, bindings, and reference vocabulary
- `code-graph:graph-store` — indexed facts, coverage, and backend-neutral queries
- `code-graph:language-adapter` — language semantics and capability declarations
- `code-graph:workspace-integration` — workspace and package resolution boundaries

## ADRs

- [ADR-0024: Logical symbol resolution](../../../docs/adr/0024-logical-symbol-resolution.md)
