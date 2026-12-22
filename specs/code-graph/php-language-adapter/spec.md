# PHP Language Adapter

## Purpose

The PHP language adapter translates PHP namespaces, declarations, Composer mappings, static dependencies, and supported framework loader conventions into shared code-graph facts and relations. This spec owns the complete behavior of the built-in PHP adapter.

## Requirements

### Requirement: Supported files and deterministic analysis

`PhpLanguageAdapter` SHALL handle `.php` files as `php`. It SHALL parse supplied content once through the registered Tree-sitter/ast-grep grammar and return one complete `FileAnalysisDraft` containing namespace, symbols, imports, binding and call facts, reference facts, and compact serializable parser state required for Pass 2 relations.

The adapter MUST NOT execute PHP, autoload project code, or retain parser AST nodes in persisted analysis state. Registered loader rules MAY be used only within the indexing session. The adapter SHALL register the parse result in the parser-resource scope of the `IndexSession` (`session.parserResources`), as defined by Requirement: Parser-owned resource registration of `code-graph:language-adapter`. The registration SHALL happen inside `analyzeFile`, immediately after the content is parsed and before any traversal of the parse result, so that the resource is released at the end of the file's epoch even when the analysis throws. The adapter MUST NOT keep parser objects in adapter-private session state, in adapter-instance fields, or in the returned draft.

### Requirement: PHP parser-authoritative structural extraction

The adapter SHALL derive type declarations, traits and adaptations, parameters and return types, namespace uses, require/include expressions, calls, construction, hierarchy clauses, and literal loader invocations from PHP parser nodes whenever the grammar represents them. Brace counting or whole-source regular expressions MUST NOT determine a declaration body, scope, call, construction, or dependency.

CakePHP, CodeIgniter, Yii, Laravel, Zend, Drupal, and other registered framework rules MAY interpret known callee names and literal argument conventions only after the adapter has established the call expression, receiver or static target, arguments, and containing scope from parser nodes. A matching string in a comment, literal, heredoc, or unrelated expression MUST NOT emit a loader, binding, import, or call fact.

Pass 2 alias, construction, member-call, require/include, and loader relation extraction SHALL consume the immutable parser-derived facts produced during the file's analysis. It MUST NOT depend on a parsed syntax tree remaining available after the file's analysis has finished, and it MUST NOT scan callable body text with regular expressions to rediscover those constructs.

Parsing `composer.json` and bounded PSR-4 metadata MAY remain non-AST metadata processing, but that metadata SHALL be prepared once in run-scoped adapter session state before per-file Pass 2 analysis. Pass 2 MUST NOT read the filesystem or consult mutable adapter-instance caches whose contents can leak between indexing sessions. Token extraction MAY operate inside a parser-proven type or literal node, but neither exception permits unbounded reconstruction of PHP source structure.

Namespace uses, require/include expressions, and registered loader calls SHALL emit dependency relations only when resolution evidence identifies a target. The adapter MUST NOT fall back to the first loader candidate when no candidate resolves.

An imported `extends`, `implements`, or trait target SHALL emit its physical hierarchy relation together with exactly one matching shared hierarchy reference fact carrying the parser-derived range of the written `extends`, `implements`, or trait-use name, resolution provenance, and resolved target.

### Requirement: Declaration extraction and ranges

The adapter SHALL extract functions, classes, interfaces, traits, enums, class/interface/trait methods and properties, top-level constant declarations, class constants, and enum cases.

Properties, class constants, and enum cases SHALL be extracted as `SymbolKind.Property`. It SHALL retain the declared namespace separately from the simple symbol name and SHALL map declarations to shared broad kinds without collapsing supported language-specific symbol spaces or member forms.

Each symbol SHALL use the complete parser construct range and exact declared-name `selectionRange` under the shared half-open convention. Attached preceding comments SHALL be retained verbatim. A declaration lacking an authoritative construct or selection range SHALL be omitted rather than approximated.

### Requirement: PHP logical identity and declaring owners

Top-level declarations SHALL use their namespace-qualified module surface. Supported methods, properties, class constants, and enum cases SHALL use the logical identity of the syntactically declaring class, interface, trait, or enum as owner, and their `parentId` SHALL be set to that enclosing container's symbol ID. Owner identities SHALL be derived from parser construct containment and mapped before member logical IDs are created; raw parser IDs and optional `SymbolNode.parentId` MUST NOT be used as canonical owners. Any extracted method whose owner cannot be proven SHALL be omitted from logical member facts rather than represented as ownerless.

Same-name methods declared by different owners MUST remain distinct, including compact same-line declarations. Static and instance methods, constructors, properties, and contract signatures SHALL retain distinct member-form or symbol-space evidence whenever the current syntax projection represents it. Logical identities SHALL remain case-preserving; language-complete case-insensitive lookup and magic property semantics remain unsupported rather than globally lowercased or guessed.

### Requirement: Namespaces, use aliases, and Composer resolution

The adapter SHALL extract namespace declarations and supported class-like `use X as Y` imports. A `use` alias SHALL create a namespace-scoped local binding to its canonical qualified target; it SHALL NOT create a public export or hierarchy edge by itself.

The adapter SHALL provide the `packageResolution` facet with `ecosystem: 'composer'` and the `qualifiedNameResolution` facet. `identity` SHALL read the Composer `name` from the nearest `composer.json` found by the package-root search defined in "Package resolution facet" of `code-graph:language-adapter` and return `{ name, packageRoot, manifestPath }`; the search is bounded by the repository root of the code root, and a `composer.json` without `name` is skipped with a diagnostic for identity purposes while the walk continues within that bound. `prepare` SHALL use the same named-manifest search first (falling back to the nearest nameless `composer.json` only when no named manifest exists within the repository bound), read the workspace's chosen `composer.json` exactly once per call from a single JSON parse (`identity` MAY read the same manifest separately), and store its package name, canonical package root, canonical code root, and canonicalized PSR-4 prefix map as compact immutable data. Selection of the named manifest and extraction of its prepared fields MUST reuse that single parsed value; a predicate or fallback search MUST NOT parse or read the chosen file a second time. The same single-read/single-parse rule applies when the chosen manifest is the nameless fallback. The PSR-4 map SHALL merge `autoload` and `autoload-dev`: when both declare the same prefix, the map keeps every directory of both, with the `autoload` directories before the `autoload-dev` directories, and no directory is lost. `matchSpecifier` SHALL resolve a qualified name to the known `'composer'` package whose PSR-4 prefix is the longest match among the prepared maps of active workspaces (honoring any workspace `graph.package` override or opt-out when effective package ownership is supplied). `entrySurface` SHALL map the qualified name through the matching prefixes of the claiming `request.workspaces` that share `request.packageRoot`, longest prefix first and the directories of one prefix in map order, projecting each candidate file onto every claiming workspace whose `codeRoot` contains it (most specific `codeRoot` first when workspaces are nested) using only the prepared canonical paths and shared indexed-file lookups with no filesystem access (including no `realpathSync`). The first returned candidate that is an indexed file is the file the import depends on, as Composer's autoloader selects the first file that exists; later candidates are fallbacks and do not add dependencies.

A `use` import SHALL first resolve through the exact fully qualified name map: a qualified name is the language's symbol identity, so an exact match in any workspace is the target. When the map has no exact match, the import SHALL call the shared `packageEntryFiles` helper and record the PSR-4 class file of the imported qualified name, in the workspace that owns the resolved candidate, as a file dependency. The adapter publishes no public bindings, so it MUST NOT resolve a symbol target through `resolvePackageExport`. A short class name MUST NOT be matched across workspaces without the qualified name. Repeated Pass 2 resolution SHALL use the prepared compact metadata and perform no filesystem I/O. `qualifiedNameResolution.resolveToPath(qualifiedName, codeRoot, session)` SHALL read the PSR-4 map prepared in the session, not the filesystem, and MUST NOT fall back to an absolute-path lookup of an unindexed file.

A workspace whose `composer.json` has no `name` has no package identity, but it SHALL still resolve qualified names of its own namespaces through its own prepared PSR-4 map (own-PSR-4 fallback) when `packageEntryFiles` did not report `ambiguous-package`. The fallback applies only inside that nameless workspace, resolves only to indexed files by workspace-relative id and never to an absolute path, and a file in an `autoload-dev` directory or classified as a test is a target only when the importing file is itself a test file.

Composer classmap/files, runtime autoloader mutation, and ambiguous case-sensitive filesystem alternatives SHALL remain unsupported until explicitly modeled.

Unresolved imports SHALL return a diagnostic with the reason reported by the helper (including `ambiguous-package`, or `not-exported` when resolved candidates are excluded for a non-test importer). The adapter returns no `import:package` step, because its symbol targets come from the exact qualified-name map rather than from public bindings.

### Requirement: Resolution manifests

`resolutionManifests()` SHALL return exactly `['composer.json']`.

That basename covers both the Composer package `name` and the PSR-4 map the adapter reads in `packageResolution.prepare`. The adapter MUST NOT declare any other resolution manifest.

### Requirement: Static and framework dependency facts

The adapter SHALL extract literal `require`, `require_once`, `include`, and `include_once` dependencies and SHALL drop variable or concatenated expressions unless a registered deterministic rule proves a concrete path. It SHALL retain the current registry-based framework loader support, including the statically recognized CakePHP, CodeIgniter, Yii, Laravel, Symfony, Zend, and equivalent configured class-literal or loader patterns.

Resolved require/include targets and absolute filesystem CakePHP/CodeIgniter candidate paths SHALL be produced through `resolveGraphPath` (or an equivalent that satisfies `code-graph:graph-path-identity`) so that relation targets use portable `/` separators and match indexed file identities from `createSymbolNode` / session `getFileId` on every host, including Windows drive and UNC absolute importers.

Absolute directories prepared from Composer PSR-4 manifests and used for qualified-name candidate construction or indexed-file lookup SHALL be stored and compared in portable `/` form.

Loader facts SHALL produce `IMPORTS` and receiver bindings only when their literal value and indexed candidate paths prove a target. Loaded-instance aliases, explicit constructed instances, and method-local assignments MAY produce `CALLS` within the proven lexical scope. Aliases MUST NOT leak across methods. Runtime service identifiers, arbitrary container lookups, variable loader arguments, and unrelated same-shaped calls SHALL be dropped.

### Requirement: Scoped bindings, calls, types, and construction

The adapter SHALL emit deterministic facts for namespace aliases, callable scopes, typed parameters and returns, typed properties, `new` expressions, `$this`, `self`, `static`, and `parent` receiver forms, explicit instance aliases, and supported framework-managed bindings. It SHALL build `IMPORTS`, `CALLS`, `CONSTRUCTS`, and `USES_TYPE` only when the target is proven by these facts or resolved imports.

The caller SHALL be the innermost enclosing function or method. Reflection, variable class names, dynamic properties, container values, and interprocedural aliases SHALL not produce guessed relations.

### Requirement: PHP enclosing this, promoted properties, and same-namespace calls

The adapter SHALL bind the receiver name `this` to the syntactically enclosing class, trait, or enum for a member call whose object is the variable `$this`, including a method declared with no visibility modifier. It MUST NOT bind `this` on an interface. Existing `self` and `static` receiver bindings SHALL remain. That call SHALL produce a `CALLS` edge only when the enclosing owner has exactly one child symbol whose simple name matches the callee and that child is a method or a function. A property, class constant, or enum case MUST NOT be that target. When more than one child symbol id shares the name, the adapter MUST NOT emit the edge and MUST NOT prefer the method over the other child. The adapter MUST NOT create a symbol when no such member is declared on the enclosing owner.

A constructor `property_promotion_parameter` that has exactly one class-like type spelling SHALL produce a typed property binding for the property name without `$`, equivalent to a typed declared property of that type. The adapter MUST NOT set that binding's target during file analysis. A member call written `$this->property->method()` SHALL use that binding as the receiver type and SHALL produce a `CALLS` edge only when exactly one top-level class, interface, trait, or enum of that simple name exists in the caller's workspace and that type has exactly one method or function child with the callee's simple name. A function, method, property, or constant with the same simple name MUST NOT count as that type, and a class-like symbol in another workspace MUST NOT count. The same-file declaration is not exempt from the workspace count. The adapter MUST NOT emit the binding or the edge when the promoted parameter has no type, a primitive type, or a union, intersection, or nullable spelling that is not one class-like type, including `Repo|Other`, `Repo&Other`, `?Repo`, and `Repo|null`. When more than one top-level class, interface, trait, or enum with that simple name exists in the caller's workspace, the adapter SHALL still emit the property binding and MUST NOT emit the `CALLS` edge.

An unqualified class, constructor, or function reference whose written text contains no `\` and no matching `use` import SHALL resolve within the file's declared namespace and the file's workspace when exactly one indexed non-test declaration of that simple name exists in the matching candidate set on that namespace surface in that workspace. Class-like names and function names are separate candidate sets. A class and a function that share a simple name MUST NOT suppress each other. Files registered with category `test` MUST NOT enter that candidate set. This includes `Helper::run()`, `new Helper()`, and `helper()`. The static form SHALL emit `CALLS` only when exactly one child of that name exists and that child is a method. A method that shares its name with a property or class constant MUST NOT receive that edge. A same-file declaration SHALL keep resolving through its existing file-global binding, and this requirement MUST NOT add a second edge for that call. A name that already resolves through a `use` import MUST keep that import target even when exactly one same-namespace declaration of the short name also exists. A reference whose written constructor name, free-function name, or static receiver contains `\` — including a leading `\`, a relative qualifier such as `Other\Helper`, and a global function such as `\helper()` — MUST NOT be resolved through this same-namespace short-name rule. The adapter SHALL record that qualifier on the existing call-fact metadata as `phpQualifiedName` while the stored name remains the simple tail. The adapter MUST NOT match the short name against a different namespace, a different workspace, a test-category file, or more than one indexed declaration.

This requirement does not require a `CALLS` edge for a member declared only on an ancestor, for a receiver whose type is not an indexed symbol, or for a registered framework loader. Those cases MUST NOT cause the adapter to invent a member symbol or to replace an existing loader fact.

### Requirement: PHP caller containment and declaration classification

The adapter SHALL select a call's caller as the innermost supported function, method, or explicitly modeled closure whose complete parser range contains the call. Namespace declarations, classes, traits, interfaces, enums, properties, local variables, or unrelated declarations that only precede the call MUST NOT be selected as callers.

Parameters, namespace aliases, `$this`, local assignments, loaded-instance aliases, and framework-managed names SHALL be lexical bindings. They MAY support deterministic receiver resolution but MUST NOT become independent logical targets unless a PHP declaration rule proves an addressable semantic declaration.

Top-level functions and type declarations SHALL use their namespace-qualified surface; members SHALL use their canonical declaring type owner. Closures or callable variables that receive physical declaration evidence SHALL remain lexical or physical-only unless the adapter defines a deterministic scope-qualified semantic identity. Same-name declarations in distinct namespaces, owners, or lexical scopes MUST remain distinct, and PHP declarations MUST NOT be grouped merely because their simple names match.

### Requirement: PHP hierarchy and provenance evidence

The adapter SHALL extract class and interface `extends` clauses, class `implements` clauses, and trait-use composition when it can preserve PHP semantics. Proven inheritance SHALL emit `EXTENDS`, contract conformance SHALL emit `IMPLEMENTS`, and matching child/contract or child/ancestor members SHALL emit `OVERRIDES` only when both logical owners and member forms are known.

Reference facts SHALL identify child and ancestor, contract, or trait logical owners; the hierarchy/composition kind; applicable source ordering; and ordered provenance steps. They SHALL let the resolver traverse to an owner and then query the requested member under that owner. The reached owner itself MUST NOT be treated as the requested member. Cycles SHALL terminate deterministically.

Trait aliases and `insteadof` conflict adaptation SHALL affect member identity and precedence only when fully parsed and represented. Until then, a trait conflict or adaptation-dependent lookup SHALL remain ambiguous or unresolved and MUST NOT select an arbitrary trait member. A `use` namespace import MUST NOT be confused with trait use.

### Requirement: PHP unqualified and global hierarchy resolution

The adapter SHALL resolve an `extends`, `implements`, or trait-use name that contains no `\` and has no matching class-like `use` import, and a leading-backslash global name such as `\Parent`, to a physical hierarchy target when PHP semantics identify exactly one declaration.

An unqualified name SHALL resolve in this order:

1. A matching class-like `use` import.
2. A same-file class-like declaration of that simple name.
3. Exactly one indexed top-level class, interface, trait, or enum of that simple name on the applicable namespace surface, in the caller's workspace.

A matching class-like `use` import is the written class-like import of that local name. That includes a simple `use Parent;`, a qualified `use Other\Ns\Parent;`, an aliased `use Other\Ns\Missing as Parent;`, and a grouped `use Other\Ns\{Missing as Parent};`. The adapter MUST extract those written class-like `use` forms so they occupy step 1. The adapter MUST treat that import as occupying step 1 even when the import target is unresolved. An unresolved matching class-like `use` MUST NOT fall through to unique same-surface lookup.

`use function` and `use const` import the function or constant namespace. They MUST NOT occupy class-hierarchy step 1 and MUST NOT suppress a unique class-like candidate of the same local name.

A leading-backslash simple name such as `\Parent` SHALL use the global-namespace surface even when the calling file declares a namespace. That lookup MUST NOT consult a `use` alias of the short name. Same-file lookup for `\Parent` SHALL apply only when the calling file has no namespace. Otherwise the adapter SHALL look up exactly one indexed top-level class-like declaration of that simple name on the global-namespace surface of the caller's workspace. `\Parent` is a same-workspace global simple name. It MUST NOT be resolved as an any-workspace qualified-name identity, and the session qualified-name map MUST NOT store a namespace-less simple name such as `Parent`.

The namespace surface SHALL be the file's declared namespace when that namespace is non-empty. When the file has no namespace, the surface SHALL be the global namespace: indexed files in the same workspace that also have no namespace.

Class-like candidates SHALL be top-level symbols of kind class, interface, enum, or trait. PHP traits are class-like candidates; this adapter projects them as `SymbolKind.Type`. A function with the same simple name MUST NOT enter that candidate set and MUST NOT suppress a unique class-like candidate. The adapter MUST NOT apply a further kind filter by clause: `implements` MUST NOT require an interface candidate, and trait use MUST NOT require a trait candidate, beyond the class-like set.

Files registered with category `test` MUST NOT enter the candidate set. A test-category file MAY still be the caller, and MAY resolve to a unique non-test candidate.

The adapter MUST emit the hierarchy edge only when exactly one candidate remains. Zero candidates or more than one candidate MUST emit no edge. A class-like symbol in another workspace MUST NOT count, even when the namespace string and simple name are unique in that other workspace.

A class-like `use` import MUST keep its import target even when exactly one same-namespace or global declaration of the short name also exists. When that import is unresolved, the adapter MUST emit no hierarchy edge for that unqualified clause. A same-file declaration MUST keep resolving through the existing same-file type map, and this requirement MUST NOT add a second edge for that clause.

A relative qualified name that contains `\` and does not start with `\`, such as `Other\Base`, MUST stay on the existing qualified-name path and MUST NOT fall back to unqualified simple-name matching. When the calling file declares a namespace, that relative name SHALL be looked up with the current-namespace prefix, matching existing PHP relative-name resolution. A namespaced caller MUST NOT treat `Other\Base` as an unqualified `Base` on its own surface. A nested leading-backslash name such as `\A\Base` MUST also stay on that qualified-name path.

Import provenance kind `import` SHALL be set only when a matching class-like `use` resolved to that hierarchy target. A qualified-name identity hit with no matching class-like `use` MUST NOT set import provenance kind `import`. When that no-`use` qualified-name lookup emits a hierarchy edge, the edge SHALL carry hierarchy precedence and, when the parser recorded the clause range, that source range. On a non-compact session that emitted edge SHALL have matching shared hierarchy evidence with that range and resolved target.

A fallback edge MUST NOT be recorded as an import. Its metadata MUST NOT set import provenance kind `import`. The edge SHALL carry hierarchy precedence and, when the parser recorded the clause range, that source range. On a non-compact session the fallback edge SHALL have matching shared hierarchy evidence with that range and resolved target. Compact indexing SHALL still record the hierarchy resolution step from child, parent, kind, and precedence. Cross-file `OVERRIDES` derived from the resulting `EXTENDS` and `IMPLEMENTS` edges SHALL follow the existing hierarchy override rules.

This resolution SHALL hold on a full index and on an incremental index in which the parent file was not reanalyzed and is visible through hydrated session symbols and the compact analysis stored for that hydrated file. Hydration SHALL store that compact analysis even when the parent has no namespace, so language and symbols remain available. The adapter MUST NOT require another file's Pass 1 parser state to remain in the compact session.

Pass 2 construction of the class-like hierarchy candidate groups SHALL use session files, compact analysis, and session symbols only. It MUST NOT read the filesystem.

### Requirement: Public surface and capability truthfulness

Namespace declarations SHALL be addressable through their namespace-qualified logical surfaces. The adapter SHALL not invent module-style public re-export bindings for namespace `use` aliases. It SHALL advertise `hierarchy: true` only while the hierarchy and ordered provenance facts defined here are emitted for supported syntax.

Build-context support SHALL remain false while Composer classmap/files, runtime configuration, and conditional autoload behavior are unsupported. Parse failures, partial framework resolution, and unsupported semantics SHALL be represented through shared coverage rather than name-only inference. Outputs SHALL be deterministic for identical content and context.

### Requirement: Bounded PHP member classification and compact state

The adapter SHALL inspect each class, interface, enum, or trait body at most once to associate its direct member declarations with extracted symbols and to derive constructor, static, instance, property, and method semantics. Resolving one direct member MUST NOT recursively traverse the complete owner or descend into function or method bodies.

Direct member association SHALL use parser-backed declaration identity including owner containment, declared name, kind, and source position. A method of a nested or unrelated class-like declaration MUST NOT be classified as a member of the outer owner, including when names or source lines coincide.

`__construct` SHALL remain a constructor. Static dispatch SHALL be proven by the direct method declaration's `static_modifier`; absence of that parser evidence SHALL retain instance dispatch. Existing class-like ownership, trait-use, extends, implements, property, range, and hierarchy semantics SHALL remain unchanged.

Parser-specific state returned from analysis SHALL contain only compact facts consumed by later phases. The adapter MUST NOT retain full function or method source text, or an unconsumed scope collection containing that text, in `FileAnalysis.parserState`.

### Requirement: PHP symbol contracts and file descriptions

The PHP language adapter SHALL implement the language-agnostic file-description, comment-cleaning, and symbol-contract rules defined in `code-graph:language-adapter` for `.php` files:

- **File description**: extract a file-header PHPDoc block following `<?php` (and optional `declare(strict_types=1);`) per the standard precedence rule (tagged `@fileoverview`/`@file`/`@module`/`@package` or untagged license-free block separated from the first declaration); strip PHPDoc/comment delimiters column-aware for `FileNode.description` and `SymbolNode.comment`.
- **`declarationText`**: extract normalized native headers for functions, methods, constructors, abstract/interface method signatures, classes/interfaces/traits/enums (with heritage, excluding bodies), and properties/constants/enum cases (excluding attributes/annotations, bodies, trailing `;`, and initializers).
- **Shape members**: continue emitting class/interface/trait properties, constants, and `enum_case` declarations as `SymbolKind.Property`, and interface/abstract method signatures as `SymbolKind.Method` (`DeclarationOccurrenceForm.Signature`) under container `parentId`.
- **Return contracts and principal**: prefer native PHP return type declarations over PHPDoc `@return`; populate `returnTypeSupplement` only when no native return type is present and `@return` supplies it. Emit `BindingSourceKind.ReturnType` for return-position type references by walking **terminal type identifiers** (including nullable `?T` and union arms such as `T|null`) — MUST NOT skip `?T` and MUST NOT emit a non-resolvable whole-union string as the sole target; targets MUST match the identifiers used for return principals. Strip nullable `?T` / `T|null` with `requiresUnwrap = false`; omit the principal reference for `void`, `never`, `mixed`, `object`, primitives, or unresolvable unions.
- **Throws contracts and facts**: collect error types from own-body `throw new X(...)`, `throw $factory()`, and PHPDoc `@throws`, canonicalized (`own-body > PHPDoc`) and deduplicated by namespace/import-qualified type name (so `\App\Foo` and imported `Foo` do not duplicate); populate `throwsText` and `throwsSupplement`. Mark `throw new X(...)` as a direct throw operand so `THROWS` replaces `CONSTRUCTS`, and `throw factory()` as a direct throw call. Do NOT emit throw facts for rethrown `catch` variables.
- **Call-initialized bindings**: emit call-initialized binding facts only for `$var` local bindings with a single call initializer that are never reassigned within their scope, excluding array destructuring (`[$a, $b] = ...` / `list(...)`).

### Requirement: Single-pass AST traversal and cached namespace resolution

`PhpLanguageAdapter` SHALL eliminate redundant full-AST passes in Pass 1 and quadratic workspace scans in Pass 2 while preserving identical extracted symbols, imports, bindings, calls, and relations:

- **Consolidated Pass 1 AST traversal**: `analyzeFile` MUST collect per-file AST buckets in a single DFS pass rather than running separate full-AST walks across namespace, use, require, symbol, binding, call, and type extractors. `collectPhpScopeVariableWriteCounts` and require extraction MUST each execute at most once per file.
- **O(1) symbol lookup and cached node reads**: `extractBindingFactsFromData` MUST look up class/promoted-property symbols via indexed maps rather than linear `symbols.find(...)` scans, and `addSymbol`/extractors MUST cache `node.range()` calls.
- **Session-cached `sameNamespaceRelations` (Pass 2)**: Workspace namespace symbol groups used by `sameNamespaceRelations` MUST be computed once per indexing session and cached via `session.setAdapterState(...)` rather than scanning `session.getAllFilePaths()` for every PHP file.
- **Session-cached hierarchy candidate groups (Pass 2)**: Class-like candidate groups used to resolve unqualified and leading-backslash hierarchy names MUST be computed once per indexing session and cached on the session rather than scanning every indexed file once per hierarchy clause. Those groups MUST include the global-namespace surface and MUST remain usable when a hydrated parent file has session symbols and compact analysis, including a hydrated file whose compact analysis has no namespace. Building or reusing those groups MUST NOT read the filesystem.

## Constraints

- The adapter MUST NOT execute PHP, instantiate framework containers, or invoke Composer autoloaders.
- Runtime service lookup, reflection, variable class names, and speculative trait precedence remain unsupported.
- PHP-specific namespace, loader, ownership, and trait semantics MUST remain inside this adapter.

## Spec Dependencies

- `code-graph:language-adapter` — common adapter port, phases, and capability contract
- `code-graph:symbol-model` — logical symbols, owners, bindings, ranges, and hierarchy evidence
- `code-graph:workspace-integration` — workspace, Composer package, and path boundaries
- [`code-graph:graph-path-identity`](../graph-path-identity/spec.md) — portable resolve for require/include and absolute loader candidates
