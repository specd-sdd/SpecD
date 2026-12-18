# TypeScript Language Adapter

## Purpose

The TypeScript language adapter translates TypeScript, TSX, JavaScript, and JSX syntax into the shared code-graph analysis, binding, reference, and relation models. This spec owns the complete built-in behavior of that adapter; the general language-adapter spec owns only the common port and cross-language invariants.

## Requirements

### Requirement: Supported languages and deterministic analysis

`TypeScriptLanguageAdapter` SHALL handle `.ts`, `.tsx`, `.js`, and `.jsx` as `typescript`, `tsx`, `javascript`, and `jsx` respectively. It SHALL parse the supplied content once through the registered Tree-sitter/ast-grep grammar and SHALL return one complete `FileAnalysisDraft` without reading source files or retaining AST nodes in persisted analysis state.

The draft SHALL contain symbols, imports, scoped binding facts, call facts, reference facts, and compact serializable parser state sufficient for Pass 2 import, export, hierarchy, and relation construction. The adapter SHALL register the parse result in the parser-resource scope of the `IndexSession` (`session.parserResources`), as defined by Requirement: Parser-owned resource registration of `code-graph:language-adapter`. The registration SHALL happen inside `analyzeFile`, immediately after the content is parsed and before any traversal of the parse result, so that the resource is released at the end of the file's epoch even when the analysis throws. The adapter MUST NOT keep parser objects in adapter-private session state, in adapter-instance fields, or in the returned draft.

### Requirement: Declaration extraction and ranges

Each symbol SHALL use the complete parser node as its construct range and the declared identifier node as its `selectionRange`, following the shared half-open range convention. Immediately preceding JSDoc, block, or contiguous line comments attached to the declaration SHALL be extracted and then cleaned per the file-description and comment-cleaning rules in `code-graph:language-adapter` (and the TypeScript contracts requirement below) — delimiters MUST NOT be retained verbatim on `SymbolNode.comment`. Invalid or range-less candidates SHALL be omitted rather than approximated.

### Requirement: Object properties in array data records

The adapter SHALL omit a non-callable object property from symbol extraction when the property's enclosing object is anonymous and an array boundary is encountered before a supported named declaration while traversing the property's enclosing expression path. The classification SHALL apply to direct array elements and to objects nested beneath an array element.

The adapter SHALL preserve scalar properties belonging to named object declarations, including declarations wrapped in supported transparent expressions such as parentheses, type assertions, `as const`, and `satisfies`. It SHALL preserve callable property values and object methods regardless of array ancestry.

Filtering these property symbols MUST NOT remove or alter the file's indexed source content. Every preserved property symbol SHALL retain its parser-derived construct range and declared-name selection range, and equivalent analysis SHALL remain deterministic.

### Requirement: Logical identity and declaring owners

The adapter SHALL create logical declarations in the type or value space proven by the supported declaration kind. Supported class and interface method-like declarations and property declarations SHALL carry the logical identity of their syntactically declaring class or interface; they MUST NOT use a raw parser-node ID or an optional `SymbolNode.parentId` as the canonical owner.

The owner SHALL be derived from parser construct containment and mapped to the owner's logical symbol before the member logical ID is created. Same-name members declared by different owners MUST remain distinct, including compact same-line declarations. Top-level declarations SHALL have no declaring owner. Multiple overload signatures of the same member name within a declaring owner SHALL be retained as an overload set rather than overwriting prior signatures. Static, instance, constructor, getter, setter, interface-signature, and supported field-method forms SHALL remain distinguishable whenever syntax proves the form.

Object-literal, prototype-assignment, namespace, or other method-like symbols for which the current parser state does not retain one supported logical owner SHALL remain location-backed discovery symbols and MUST be omitted from logical member facts rather than represented as ownerless members. TypeScript declaration merging and dual type/value identities beyond the supported broad-kind projection remain unsupported.

### Requirement: TypeScript overload and declaration-group identity

Overload signatures and their implementation SHALL contribute declaration occurrences to one logical function or method target when TypeScript syntax proves that they form one overload group. Adding, removing, or reordering overload signatures MUST NOT change the logical target's canonical identity while its semantic owner, name, space, dispatch, and member kind remain unchanged.

Signature versus implementation form SHALL be retained as declaration-occurrence evidence and MUST NOT replace the logical member kind with a signature-only kind. Selectors and semantic impact SHALL receive the complete ordered declaration set for the overload group.

Same-name declarations that are not one TypeScript overload or merge group MUST remain competing logical targets, including declarations separated by distinct lexical owners or scopes. Missing group evidence MUST be represented as no group; it MUST NOT be normalized into a shared empty key that merges unrelated declarations.

### Requirement: Imports, exports, and public bindings

The adapter SHALL extract named, default, namespace, type-only, side-effect, and aliased static imports; literal `import()` and literal `require()` dependencies; ESM declarations and export clauses; CommonJS exports; named re-exports; and star re-exports. Non-literal dynamic imports and requires SHALL be dropped.

Public bindings SHALL preserve public surface, exported name, symbol space, canonical target when known, and each independent re-export route. A named or star barrel route SHALL be linked by the `reExportLinking` facet after Pass 1 and before imports are resolved, without collapsing competing routes that occupy the same public slot. Type-only syntax SHALL not be promoted to a value binding without evidence. Relative imports SHALL consider TypeScript/JavaScript extension and index-file candidates through the `relativeImportResolution` facet. Relative import path resolution SHALL portable-normalize the importing file path and the specifier (treat `\` as a separator) before segment walks, consistent with `code-graph:graph-path-identity`.

A non-relative import SHALL resolve through the shared package import helpers: the adapter calls `packageEntryFiles` for the specifier and `resolvePackageExport` for each imported name, and it sets the local binding from the result. A default package import adds a file dependency on the entry files and binds the local name to the entry file's default export declaration when exactly one exists; otherwise it stays a file dependency only. A namespace package import adds a file dependency on the entry files and binds no declaration (its local name already exists as an unresolved local binding). Neither calls `resolvePackageExport`, because they name no export. A side-effect package import depends on the entry file. The adapter MUST NOT search symbols by name in the target workspace, and a name not published by the entry surface stays unresolved.

Imports declared type-only (`import type { X }` and `import { type X }`) SHALL be marked type-only on the import declaration, and a type-only name SHALL be looked up only in the type space. Any other named import is looked up in the value space and the type space. A type-only default import (`import type X from`) SHALL bind the local name only to a default export in the type space and MUST NOT bind a value declaration.

A named or star re-export SHALL also be a file dependency of the re-exporting file on the module it re-exports: a relative re-export that resolves to exactly one indexed file depends on that file, and a package re-export depends on the entry files of that package. This lets the incremental closure re-link a barrel when a re-exported module changes. A relative re-export that resolves to several indexed files adds no dependency.

### Requirement: Scoped bindings, calls, types, and construction

The adapter SHALL emit deterministic facts for lexical scopes, imports and aliases, typed parameters, constructor parameter properties, fields/properties, return types, type-alias right-hand sides, `this`/class receiver bindings, and explicit construction expressions. It SHALL build `IMPORTS`, `CALLS`, `CONSTRUCTS`, and `USES_TYPE` only when local declarations, resolved imports, receiver bindings, or other indexed facts prove the target.

The adapter SHALL extract literal string dynamic `import(...)` expressions as file dependency import facts. It SHALL extract call expressions occurring in nested and chained expressions (such as `factory().method()` or callbacks).

The caller of a call relation SHALL be the innermost enclosing callable symbol. Calls at module scope, ambiguous receivers, unresolved globals, computed dynamic members, and runtime-only aliases SHALL not produce guessed relations.

### Requirement: TypeScript caller and local-binding semantics

The adapter SHALL select a call's caller by applying the common semantic-containment contract to complete parser ranges. Eligible callers SHALL be functions, methods, constructors, arrow functions, function expressions, or another TypeScript construct whose syntax proves that it is executable and contains the call.

A variable declarator initialized by an ordinary `call_expression` MUST NOT be classified as a callable function merely because its initializer is a call. Ordinary variables, parameters, aliases, and block-scoped bindings SHALL remain lexical bindings and MAY retain physical declaration evidence without receiving a logical target.

Nested named functions or callable variables that the adapter exposes as logical targets MUST include deterministic lexical ownership sufficient to distinguish equal names in different functions or blocks. Alternate branches and sibling lexical scopes MUST NOT collapse into one logical identity.

The key of an anonymous object literal used as an expression or call argument MUST NOT become a `SymbolNode` or `LocalBinding` merely because its value is a scalar or nested object. A property of an object literal owned by a supported named declaration MAY remain physical declaration evidence under that named owner according to the existing object-property policy.

An anonymous arrow function or function expression that contains calls MAY be represented as a deterministic, range-backed physical-only callable container. It MUST NOT receive a stable logical identity solely from its location, but it SHALL remain eligible as the physical caller of calls in its body. If the adapter does not represent that executable container, those calls SHALL remain caller-unresolved rather than being assigned to an argument key, local binding, or preceding declaration.

### Requirement: TypeScript hierarchy and provenance evidence

The adapter SHALL extract `extends` and `implements` clauses from classes and interfaces and SHALL resolve their targets through local declarations, imports, and proven public-binding routes. It SHALL emit consistent persisted hierarchy relations and reference facts for every proven edge: class inheritance and interface extension as `EXTENDS`, class-to-interface conformance as `IMPLEMENTS`, and same-form member replacement as `OVERRIDES` when both owner members are known.

Reference facts SHALL include the child owner, ancestor or contract owner, relation kind, deterministic language precedence, and ordered provenance steps needed by `ResolveSymbolReference` to traverse from a child owner to an ancestor owner and then query the requested member under that owner. Reaching an ancestor owner MUST NOT be encoded as reaching a member. Multiple valid base or barrel routes SHALL remain separate evidence paths, and cycles SHALL terminate deterministically.

The adapter SHALL advertise `hierarchy: true` only while this evidence is emitted for the supported syntax. Declaration merging, conditional exports, mixins, decorators, or build-dependent alternatives that cannot be proven from supplied context SHALL remain unsupported rather than guessed.

### Requirement: Package and build-context boundary

The adapter SHALL provide the `packageResolution` facet with `ecosystem: 'npm'`. `identity` SHALL derive the package identity from the `name` of the nearest `package.json` found by the package-root search defined in "Package resolution facet" of `code-graph:language-adapter` and return `{ name, packageRoot, manifestPath }`, and `prepare` SHALL use the same search and therefore the same `package.json`, so a workspace whose code root is below its manifest keeps both its identity and its entry surface. The search is bounded by the repository root of the code root; it MUST NOT walk past it, MUST NOT reach the filesystem root, and when no repository root is provided it inspects only the code root. A `package.json` without a `name` is skipped with a diagnostic and the walk continues. `matchSpecifier` SHALL resolve scoped and bare package specifiers by the known `'npm'` package names: a scoped specifier (`@scope/name[/sub]`) matches on its first two segments and a bare one on its first segment.

`prepare` SHALL read the `package.json` of every configured workspace once per run, including hydrated workspaces and workspaces that a partial run does not index, and store only compact data: the package `name`, `main`, `exports`, canonical `packageRoot`, and the location of each workspace's code root relative to the package root. It MUST NOT keep the whole parsed manifest. `entrySurface` SHALL use only that data and resolve candidates across all claiming `request.workspaces` that share `request.packageRoot`:

- A bare package specifier uses `exports["."]`, using `main` only when `exports` is absent (a defined `exports` without `"."` yields no candidates).
- A subpath specifier uses the matching `exports["./<subpath>"]` entry. A subpath with no matching `exports` entry yields no candidates when `exports` is defined.
- A published target that is a string maps to its source candidates. A published target that is a condition object uses its `import`, then `default`, alternatives; the `types` alternative is used only when no runtime alternative maps to an indexed source. Alternatives that map to different indexed sources are all returned, so the shared resolver reports an ambiguous name instead of choosing.
- Published paths are relative to `request.packageRoot`. Each candidate path is projected onto every claiming workspace whose `codeRoot` contains it (most specific `codeRoot` first when workspaces are nested) and expressed relative to that workspace's `codeRoot`; candidates outside all claiming workspaces are dropped.
- A published `.js`, `.mjs`, `.cjs`, or `.jsx` file, or a `.d.ts`, `.d.mts`, or `.d.cts` declaration file, maps to the indexed TypeScript or JavaScript source at the same location after the extension is replaced (TypeScript sources first, then JavaScript sources), or to its `index` file when the path names a directory. A published path whose first segment is `dist` is mapped to the same relative path under `src` (for example `dist/public.js` to `src/public.ts` or `src/public/index.ts`). No other build directory is mapped, and a published path never selects a source by symbol name.

`reExportLinking.link` SHALL resolve non-relative re-export specifiers through `context.resolvePackageEntries(importerWorkspace, specifier)` rather than a flat `packageToWorkspace` map, so cross-package re-exports obey `'npm'` ecosystem isolation, multi-workspace manifests, and collision disambiguation.

The facet declares `package.json` in `resolutionManifests()`. Other conditional resolution remains unsupported: `tsconfig` inheritance, references, `baseUrl`, `paths`, platform or condition selection beyond the rules above, and package `imports`. The adapter SHALL advertise `buildContext: false`, and unresolved conditional alternatives SHALL remain unresolved or ambiguous.

### Requirement: Capability truthfulness and failure behavior

The adapter SHALL advertise only capabilities backed by its emitted facts. Parse failure, unsupported syntax, or incomplete semantic coverage SHALL be surfaced through shared coverage and MUST NOT be replaced by name-only inference. Every output collection and provenance path SHALL be deterministic for identical content and context.

### Requirement: TypeScript parser-authoritative structural extraction

The adapter SHALL derive static and dynamic imports, CommonJS `require` calls, calls, construction, parameters, return and property types, type aliases, class receivers, and extends or implements clauses from TypeScript/TSX/JavaScript/JSX parser nodes whenever the grammar represents them. Optional chaining, computed members, nested and multiline expressions, generic call syntax, and template or comment lookalikes MUST be distinguished through node type and ancestry rather than whole-source regular expressions.

Text tokenization MAY be applied to the bounded text of a parser-proven type node when the grammar does not expose a finer named child required by the supported type-reference policy. It MUST remain within that node and MUST NOT infer a call, declaration, scope, owner, or hierarchy relation from unbounded source text.

Import resolution SHALL emit a dependency relation only when the configured workspace and module-resolution evidence identifies a target. The adapter MUST NOT persist a relation to the first syntactic candidate merely because no candidate resolves.

An imported `extends` or `implements` target SHALL emit its physical hierarchy relation together with exactly one matching shared hierarchy reference fact. That fact MUST retain the source range of the heritage-clause type expression, import-resolution provenance, and resolved target used by the relation.

### Requirement: Indexed TypeScript type-member association

The adapter SHALL associate classes and interfaces with their extracted owners and direct members through file-local parser-backed indexes. After index construction, resolving one owner or member MUST NOT linearly search the complete symbol collection or the complete collection of method nodes.

Association SHALL use declaration kind, declared name, exact parser start position, and nearest declaring-owner containment. Equal names, overloads, same-line declarations, and nested types MUST remain distinct unless the existing logical declaration contract explicitly groups them.

Indexed analysis SHALL preserve constructor, method, property, getter, setter, static, instance, abstract, and interface-signature semantics; declaration parents; overload order; heritage names and ranges; exact construct and selection ranges; and conservative unresolved behavior.

Index construction and consumption SHALL inspect each collected type, member node, and extracted symbol a bounded number of times, excluding separate hierarchy comparisons that are necessary to emit distinct semantic relations.

### Requirement: TypeScript and JavaScript symbol contracts and file descriptions

The TypeScript language adapter SHALL implement the language-agnostic file-description, comment-cleaning, and symbol-contract rules defined in `code-graph:language-adapter` for TypeScript, TSX, JavaScript, and JSX files:

- **File description**: extract header JSDoc (`@fileoverview`, `@file`, `@module`, `@package`) or an untagged license-free header block separated from the first declaration, skipping shebang lines (`#!...`) and license-only headers; clean delimiters column-aware for both `FileNode.description` and `SymbolNode.comment`.
- **`declarationText`**: extract normalized native headers for the **declarator** (not the surrounding `export` / `export default` wrapper) for functions, methods, constructors, getters/setters, arrow/function expressions bound to variable names, overload signatures, generics, ambient/abstract declarations, interface method and property signatures, classes/interfaces (with heritage, excluding bodies), enums (excluding members), and type aliases (including definition). Exclude module-export keywords, decorators, bodies, trailing semicolons, and variable/property initializers.
- **Shape members**: emit `abstract_method_signature` declarations as `SymbolKind.Method` with `parentId` set to the enclosing abstract class and `DeclarationOccurrenceForm.Signature`, alongside already-emitted class/interface/type properties, enum members (`SymbolKind.Property`), and interface method signatures (`SymbolKind.Method`).
- **Return contracts and principal**: prefer native header return annotations over JSDoc `@returns`/`@return`; emit `returnTypeSupplement` only when the return type comes from JSDoc (not shown in the native header). Emit `BindingSourceKind.ReturnType` for return-position types. Unwrap `Promise<T>` with `requiresUnwrap = true` and mark `await` call sites with `unwrappedAtCallSite = true`; strip `| undefined` / `| null` with `requiresUnwrap = false`; omit the principal reference for `void`, `never`, `any`, `unknown`, primitives, or unresolvable unions.
- **Throws contracts and facts**: collect error types from own-body `throw new X(...)`, `throw factory()`, and JSDoc `@throws`, canonicalized in source order (`own-body > JSDoc`) and deduplicated by normalized type name; populate `throwsText` and `throwsSupplement` (equal for TS/JS since headers have no throws clause). Mark `throw new X(...)` as a direct throw operand so `THROWS` replaces `CONSTRUCTS`, and `throw factory()` as a direct throw call so return-driven typing emits `THROWS`. Do NOT emit throw facts for rethrown `catch` variables.
- **Call-initialized bindings**: emit call-initialized binding facts only for `const` bindings or `let`/`var` bindings proven never reassigned within their scope, excluding object/array destructuring.
- **Stubs**: retain literal `surface: filePath` for `.d.ts` files (no `.d.ts`↔`.js`/`.ts` logical grouping); standalone `.d.ts` declarations participate as ordinary declarations with their own contracts.

### Requirement: Single-pass AST traversal and linear extraction

`TypeScriptLanguageAdapter.analyzeFile` SHALL minimize `@ast-grep/napi` N-API bridge crossings and avoid quadratic rescans while preserving identical extracted symbols, imports, binding facts, call facts, and reference facts:

- **Single-pass AST index**: Per-file AST nodes needed across symbol, import, binding, call, and type extractors MUST be bucketed by syntax `kind` in a single DFS traversal over `root` rather than issuing repeated full-AST `collectByKind(root, ...)` passes.
- **Short-circuit callback detection**: `containsCallExpression` MUST short-circuit on the first `call_expression` or `new_expression` rather than collecting all nested calls across the entire subtree.
- **Deduplicated call-initialized binding and scope analysis**: `extractAssignedBindingName` and `isBindingReassignedInScope` MUST NOT be recomputed redundantly across `extractCallInitializedBindingFacts` and `extractCallFactsFromData` for the same call node.
- **Linear reference-fact construction and cached node reads**: `buildReferenceFacts` MUST use pre-indexed symbol maps rather than nested `symbols.filter(...)` scans, compute `withEnclosingTypeParents(symbols)` at most once per file, cache `node.range()`/`parent()`/`text()` reads in hot helpers, and hoist constant kind `Set`s to module scope.

## Constraints

- The adapter MUST NOT execute project code or invoke the TypeScript compiler as an implicit fallback.
- Runtime reflection, computed exports, monkey patching, and unproven interprocedural value flow remain unsupported.
- TypeScript-specific syntax handling MUST remain inside this adapter; generic resolution MUST consume only shared facts.

## Spec Dependencies

- `code-graph:language-adapter` — common adapter port, analysis phases, and capability contract
- `code-graph:symbol-model` — logical symbols, owners, bindings, ranges, and provenance vocabulary
- `code-graph:workspace-integration` — workspace, package, and path boundaries
- [`code-graph:graph-path-identity`](../graph-path-identity/spec.md) — portable normalize for relative import path walks
