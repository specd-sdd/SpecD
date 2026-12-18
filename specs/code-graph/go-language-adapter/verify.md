# Verification: Go Language Adapter

## Requirements

### Requirement: Supported files and deterministic analysis

#### Scenario: Go analysis does not depend on the toolchain

- **WHEN** the same `.go` content is analyzed in equivalent sessions
- **THEN** the package and complete draft are deterministic
- **AND** no Go compiler or package command is invoked

#### Scenario: The Go parse result is registered right after parsing

- **GIVEN** a Go file analysed by the adapter in an indexing session whose parser-resource scope is observed
- **WHEN** `analyzeFile` runs
- **THEN** exactly the parse result is registered in `session.parserResources`
- **AND** the registration happens before the adapter traverses the parse result

#### Scenario: A failure during traversal still releases the parse result

- **GIVEN** a Go file whose analysis throws after parsing
- **WHEN** the indexer closes the epoch of that file
- **THEN** the registered parse result is released and no parser object remains reachable from the session

#### Scenario: Nothing outlives the file's analysis

- **GIVEN** the epoch of the analysed Go file has been closed
- **WHEN** the adapter instance, the session adapter state, and the returned draft are inspected
- **THEN** none of them refers to the parsed resource and the draft is plain serializable data

#### Scenario: No run-wide keepalive state exists

- **GIVEN** an indexing run over several Go files
- **WHEN** the run ends
- **THEN** the session holds no adapter-state entry that collects parser objects

### Requirement: Go parser-authoritative structural extraction

#### Scenario: Braces and call-like text do not reconstruct Go structure

- **GIVEN** Go strings and comments contain braces, selector calls, imports, and composite-literal-like text
- **AND** real interfaces, grouped imports, calls, and composite literals span multiple lines
- **WHEN** the adapter analyzes the file
- **THEN** bodies, methods, imports, calls, literals, and ranges follow Go parser nodes
- **AND** raw brace counts and textual lookalikes add no facts

#### Scenario: Go module metadata remains separate

- **GIVEN** module identity is parsed textually from `go.mod`
- **WHEN** Go source facts are extracted
- **THEN** the module identity may qualify package resolution
- **AND** source declarations and dependencies still require Go AST evidence

#### Scenario: Unresolved Go import is not a resolved target

- **GIVEN** an import spec contains a raw package path that cannot be resolved under the configured module and workspace maps
- **WHEN** dependency relations are emitted
- **THEN** no relation uses the raw specifier as its resolved target
- **AND** unresolved diagnostic evidence may retain the original specifier

### Requirement: Declaration extraction and ranges

#### Scenario: Receiver and type declarations retain authoritative ranges

- **GIVEN** functions, receiver methods, structs, interfaces, aliases, vars, and consts
- **WHEN** symbols are extracted
- **THEN** each supported construct has its expected broad kind
- **AND** its exact name selection is contained by the parser construct range

#### Scenario: Struct fields extract as Property kind

- **GIVEN** a Go struct definition containing named fields
- **WHEN** symbols are extracted
- **THEN** each struct field is assigned `SymbolKind.Property`
- **AND** its `parentId` is set to the enclosing struct's symbol ID

### Requirement: Package identity, exports, and imports

#### Scenario: Import forms and package exports remain distinct

- **GIVEN** uppercase and lowercase declarations plus alias, dot, and blank imports
- **WHEN** bindings are built
- **THEN** only exported package names create public bindings
- **AND** blank and dot imports retain their distinct dependency and binding semantics

#### Scenario: Import path resolves to the package directory

- **GIVEN** workspace `auth` has `go.mod` module `github.com/acme/auth` and indexes `models/user.go` declaring exported `User`
- **AND** workspace `app` imports `github.com/acme/auth/models`
- **WHEN** imports are resolved
- **THEN** the entry is the Go package of `auth:models`
- **AND** the file depends on the indexed non-test files of that package

#### Scenario: Test files are not entries

- **GIVEN** the package directory contains `user_test.go`
- **WHEN** `entrySurface` runs
- **THEN** `user_test.go` is not in the entry

#### Scenario: Module root import

- **GIVEN** an import path equal to the module path
- **WHEN** `entrySurface` runs
- **THEN** the entry is the package at the module root

#### Scenario: Longest module prefix wins

- **GIVEN** known modules `github.com/acme/auth` and `github.com/acme/auth/v2`
- **WHEN** the path `github.com/acme/auth/v2/models` is matched
- **THEN** the package is `github.com/acme/auth/v2`

#### Scenario: Unknown module is not guessed

- **GIVEN** an import path that no workspace module prefixes
- **WHEN** imports are resolved
- **THEN** nothing is persisted and the import is counted in `importDiagnostics.externalPackageImports`, not reported as a failure

#### Scenario: go.mod above the code root

- **GIVEN** `go.mod` at the module directory and a workspace code root `<module>/internal`
- **AND** an import path `example.com/mod/internal/util`
- **WHEN** `entrySurface` runs
- **THEN** the package directory is computed relative to the module directory and expressed relative to the code root
- **AND** the indexed `.go` files in `util` are returned

#### Scenario: Package directory outside the code root yields no entries

- **GIVEN** a code root `<module>/internal` and an import path `example.com/mod/cmd/tool`
- **WHEN** `entrySurface` runs
- **THEN** no entry is returned

#### Scenario: Quoted module path is unquoted

- **GIVEN** a `go.mod` line `module "example.com/mod"`
- **WHEN** `identity` runs
- **THEN** the identity is `example.com/mod` without quotes

#### Scenario: Module directory is located once in prepare

- **GIVEN** several workspaces
- **WHEN** `prepare` runs
- **THEN** the `go.mod` of each workspace is located once
- **AND** `entrySurface` performs no filesystem read

#### Scenario: Explicit alias is the namespace name

- **GIVEN** `app` imports `m "github.com/acme/auth/models"` and the package declares `package models`
- **WHEN** imports are resolved
- **THEN** the namespace name `m` is bound for the file
- **AND** the name `models` is not bound by that import

#### Scenario: Declared package name wins over the path segment

- **GIVEN** `app` imports `github.com/acme/go-auth` and the indexed non-test files of that package all declare `package auth`
- **WHEN** imports are resolved
- **THEN** the namespace name is `auth`

#### Scenario: Versioned module path uses the declared name

- **GIVEN** an import path ending in `/v2` whose indexed package files declare `package models`
- **WHEN** imports are resolved
- **THEN** the namespace name is `models`

#### Scenario: Last path segment is the fallback

- **GIVEN** the target package entries are not indexed or declare different package names
- **WHEN** the namespace name is chosen
- **THEN** the last segment of the import path is used
- **AND** no filesystem read happens

#### Scenario: Blank and dot imports bind no namespace name

- **GIVEN** a blank import and a dot import of indexed packages
- **WHEN** imports are resolved
- **THEN** neither binds a namespace name for qualified selectors

#### Scenario: Qualified selector across packages resolves

- **GIVEN** workspace `auth` exports `User` from `models/user.go` and `app` imports that package
- **WHEN** `app` uses `models.User` in a type position
- **THEN** the selector resolves through `resolvePackageExport` to `auth`'s `User`
- **AND** the file-level dependency on the package files remains

#### Scenario: Unexported name stays unresolved

- **GIVEN** the package declares lowercase `helper`
- **WHEN** `app` uses `models.helper`
- **THEN** no relation is produced and the symbol is not searched by name

#### Scenario: Shadowed namespace name is not the package

- **GIVEN** a function parameter named `models` while the file also imports a package named `models`
- **WHEN** the body uses `models.User`
- **THEN** the selector is not resolved as the package

#### Scenario: Unresolved package leaves the selector unresolved

- **GIVEN** the import path is not under any known module
- **WHEN** `pkg.Name` is used
- **THEN** no relation is produced
- **AND** the import is counted as external, not as a failure

#### Scenario: Shadowing by every Go binding form

- **GIVEN** a namespace name `auth` and, in separate functions, a named result, a grouped `var ( auth int )`, a `range` variable, an `if` initializer variable, a type-switch binding, and a local `type auth struct{}`
- **WHEN** the body uses `auth.A()` or `auth.T{}`
- **THEN** no qualified reference relation is produced in any of them

#### Scenario: Shadowing starts where the binding is visible

- **GIVEN** a body with `auth.A()` followed later in the same block by `auth := 1`
- **WHEN** facts are extracted and relations are built
- **THEN** the call before the declaration still resolves the package

#### Scenario: Parameter name does not shadow the signature types

- **GIVEN** `func F(auth int, v auth.T)` where `auth` is also a namespace name
- **WHEN** relations are built
- **THEN** the type `auth.T` in the signature resolves the package
- **AND** a use of `auth.X` inside the body does not

#### Scenario: Declared-name and versioned imports contribute their step

- **GIVEN** imports of `.../go-auth` (declared `package auth`) and `.../auth/v2` (declared `package auth`) whose qualified selectors resolve
- **WHEN** imports are resolved
- **THEN** each returns the helper step anchored on that import's own file-scope Namespace binding

#### Scenario: Two imports binding the same name bind neither

- **GIVEN** two imports of the same file that both yield the namespace name `models`
- **WHEN** `models.User` is used
- **THEN** the selector is not resolved

#### Scenario: Instantiated generic composite literal keeps its qualifier

- **GIVEN** `models.Box[int]{}` in a function
- **WHEN** facts are extracted
- **THEN** a `construct` fact has qualifier `models` and name `Box`

#### Scenario: Go module spanning nested workspaces resolves package files to their owning workspace

- **GIVEN** a root `go.mod` declaring `example.com/mono` shared by a root workspace and a nested workspace `pkg-auth` at `auth/`
- **WHEN** `entrySurface` runs for `example.com/mono/auth` with `packageRoot` and both claiming workspaces
- **THEN** the returned entries are the indexed non-test `.go` files prefixed with `pkg-auth:`

#### Scenario: Go import reports ambiguous-package on unresolvable collision

- **GIVEN** two distinct `go.mod` manifests declaring the same module path and a third workspace importing it
- **WHEN** `resolveImports` runs
- **THEN** no file dependency is emitted and a diagnostic with reason `ambiguous-package` is returned

### Requirement: Resolution manifests

#### Scenario: Go declares only go.mod

- **WHEN** the Go adapter reports `resolutionManifests()`
- **THEN** the result is exactly `['go.mod']`
- **AND** `go.work` is not included

### Requirement: Go logical identity and declaring owners

#### Scenario: Receiver types own methods

- **GIVEN** two receiver types declare `Read` and one uses a pointer receiver
- **WHEN** logical declarations are built
- **THEN** each method uses its receiver type's logical identity as owner
- **AND** no syntax `parentId` collapses the methods or pointer/value evidence

#### Scenario: Method receiver parsed from AST receiver parameter node

- **GIVEN** a receiver method `func (s *Service) Execute()`
- **WHEN** the method declaration is analyzed
- **THEN** receiver type `Service` and pointer semantics are derived directly from the AST receiver parameter node rather than regular expressions

#### Scenario: Struct fields own struct as logical owner and parentId

- **GIVEN** a Go struct declaring fields
- **WHEN** logical member declarations are built
- **THEN** each struct field has the struct type as its declaring owner and `parentId`

#### Scenario: Non-struct named receiver methods have parentId

- **GIVEN** `type MyInt int` and `func (m MyInt) Mm()` in the same package
- **WHEN** symbols are extracted
- **THEN** method `Mm` has `parentId` equal to the `MyInt` type symbol id

### Requirement: Scoped bindings, selectors, construction, and types

#### Scenario: Proven package selector differs from interface dispatch

- **GIVEN** one selector uses a resolved package alias and another uses an interface value with unknown concrete type
- **WHEN** relations are built
- **THEN** the package selector may produce deterministic call/type evidence
- **AND** the unknown dispatch produces no guessed concrete call

#### Scenario: Go resolves imports and buildRelations emits free CALLS relations

- **GIVEN** a Go file importing a known indexed package and calling a free function with a proven unique target
- **WHEN** `resolveImports()` and `buildRelations()` execute
- **THEN** the resolved import is returned so the indexer can derive the file-level `IMPORTS` relation
- **AND** a free-call `CALLS` relation connects the caller to the resolved package-level target when uniqueness is proven

#### Scenario: Qualified call produces CALLS

- **GIVEN** `app` imports `models` and calls `models.NewUser()` inside `func Handle()`
- **WHEN** facts are extracted and relations are built
- **THEN** a `call` qualified reference fact has qualifier `models`, name `NewUser`, and source `Handle`
- **AND** a `CALLS` relation connects `Handle` to `NewUser` of the imported package

#### Scenario: Qualified composite literal keeps its qualifier

- **GIVEN** `models.User{}` appears in a function
- **WHEN** facts are extracted
- **THEN** a `construct` fact keeps qualifier `models` and name `User`
- **AND** a `CONSTRUCTS` relation connects the function to the imported `User`

#### Scenario: Qualified types produce USES_TYPE

- **GIVEN** `var u models.User`, a parameter `u models.User`, a result type, and a struct field of type `models.User`
- **WHEN** facts are extracted and relations are built
- **THEN** each position emits a `type` fact
- **AND** each resolves to a `USES_TYPE` relation to the imported `User` from its enclosing declaration

#### Scenario: Value receiver selector is not a package selector

- **GIVEN** `u.Save()` where `u` is a local variable
- **WHEN** qualified reference facts and relations are built
- **THEN** no relation is produced from a qualified reference fact for that selector
- **AND** the call is represented as a Member call fact under package-scoped free calls and method call facts when bindings prove the type

#### Scenario: Unresolved qualified call is dropped silently

- **GIVEN** `models.Missing()` for a name the package does not export
- **WHEN** relations are built
- **THEN** no relation is produced and no error is raised

#### Scenario: Selectors resolve across workspaces

- **GIVEN** the imported package belongs to another workspace
- **WHEN** a qualified type use is resolved
- **THEN** the relation targets the symbol in the other workspace

#### Scenario: Package-level initializer is the source symbol

- **GIVEN** `var x = models.New()` and `var y = models.User{}` at package level
- **WHEN** facts are extracted and relations are built
- **THEN** the `call` and `construct` facts have the variable as `sourceSymbolId`
- **AND** `CALLS` and `CONSTRUCTS` relations connect the variables to the imported symbols

#### Scenario: Shadowing applies to every fact kind

- **GIVEN** a parameter, result, receiver, local variable, or local declaration named like a namespace name
- **WHEN** a `call`, `construct`, or `type` fact uses that name as qualifier inside its scope
- **THEN** the fact does not resolve as the package

#### Scenario: Instantiated generic call produces a fact

- **GIVEN** `models.Map[int](x)` inside a function
- **WHEN** facts are extracted
- **THEN** a `call` fact has qualifier `models` and name `Map`

#### Scenario: Type positions beyond parameters resolve

- **GIVEN** `models.User` as a result type, a constant type, a type declaration right-hand side, and a type argument
- **WHEN** facts are extracted and relations are built
- **THEN** each position produces a `USES_TYPE` relation from its enclosing declaration

### Requirement: Package-scoped free calls and method call facts

#### Scenario: Free call resolves across package files

- **GIVEN** `a.go` contains `func Run() { helper() }` and `b.go` in the same package contains `func helper() {}`
- **AND** neither file is a `_test.go`
- **WHEN** the package is indexed and relations are built
- **THEN** a `CALLS` relation connects `Run` to `helper`

#### Scenario: Ambiguous package-level free call emits nothing

- **GIVEN** two non-test package files each declare a package-level `helper` with distinct symbol ids
- **WHEN** `Run` calls `helper()` as a free call
- **THEN** no `CALLS` edge is emitted for that call

#### Scenario: Test files are excluded from free-call candidates

- **GIVEN** only `helper_test.go` declares package-level `helper`
- **AND** `a.go` calls `helper()` from `Run`
- **WHEN** relations are built
- **THEN** no `CALLS` edge connects `Run` to that test-only `helper`

#### Scenario: Typed receiver method call emits Member fact and CALLS

- **GIVEN** a struct or named type with method `Save` and a parameter or local `st` of that type calling `st.Save()`
- **WHEN** facts are extracted and the shared dependency-fact path runs
- **THEN** a `CallForm.Member` fact names receiver `st` and method `Save`
- **AND** a `CALLS` relation connects the caller to `Save` on that owner type

#### Scenario: Interface-typed receiver CALLS the interface method

- **GIVEN** an interface `Store` with method `Save` and a parameter `st Store` calling `st.Save()`
- **WHEN** relations are built through the shared path
- **THEN** a `CALLS` edge targets the interface method `Save`
- **AND** no guessed concrete implementation is chosen

#### Scenario: Field method call with proven declared type

- **GIVEN** a struct field `repo` with a declared type that owns method `Find`, and a call `s.repo.Find()`
- **WHEN** bindings prove the field type and Member resolution runs
- **THEN** a `CALLS` relation connects the caller to `Find` on that field type

#### Scenario: Value-receiver selector is not left as unresolved-only Static

- **GIVEN** a value-receiver selector call such as `s.B()` inside a method
- **WHEN** call facts are extracted
- **THEN** the fact uses `CallForm.Member` rather than an unresolved-only `CallForm.Static` form that never participates in Member resolution

#### Scenario: Package selector is not a Member fact

- **GIVEN** `import "github.com/acme/auth"` and a call `auth.NewUser()`
- **AND** the importing workspace also declares a type whose name is the import's last segment and that type owns a method `NewUser`
- **WHEN** call facts are extracted and the shared dependency-fact path runs
- **THEN** `auth.NewUser()` is not a `CallForm.Member` fact
- **AND** no `CALLS` edge targets that local method
- **AND** a qualified-reference `CALLS` edge may still target the imported function when that export is proven

#### Scenario: Qualified type spelling is not resolved by simple name

- **GIVEN** `func Run(u models.User) { u.Save() }`
- **AND** the workspace contains exactly one declaration named `User` that owns `Save`
- **WHEN** bindings and Member resolution run
- **THEN** no binding publishes `User` as the simple name or target name of that parameter
- **AND** no `USES_TYPE` edge is created from that simple name
- **AND** no `CALLS` edge connects `Run` to that `User.Save`

#### Scenario: Qualified composite literal is not an unqualified constructor

- **GIVEN** a composite literal `models.User{}`
- **WHEN** call facts are extracted
- **THEN** the literal remains a qualified construct fact
- **AND** it is not also an unqualified constructor fact named `User`

#### Scenario: Drive-letter path is not a workspace name for free calls

- **GIVEN** workspace `C` contains `C:run.go` with `func Run() { helper() }`
- **AND** the same session contains `C:/helper.go` with `func helper() {}`
- **WHEN** free-call candidates are collected for `C:run.go`
- **THEN** `C:/helper.go` is not in workspace `C`'s package candidate set
- **AND** no `CALLS` edge connects `Run` to that `helper`

#### Scenario: Declared package name is not a Member receiver

- **GIVEN** an import whose path ends in `go-auth` and whose indexed package clause is `auth`
- **AND** the file calls `auth.NewUser()`
- **WHEN** call facts are extracted
- **THEN** `auth.NewUser()` is not a `CallForm.Member` fact
- **AND** it remains a qualified call fact

#### Scenario: Recursive free call does not emit a self edge

- **GIVEN** a package-level `func helper() { helper() }`
- **WHEN** `buildRelations()` resolves the free call
- **THEN** no `CALLS` edge has that function as both source and target

#### Scenario: Qualified self call does not emit a self edge

- **GIVEN** a function whose body calls that same function through a qualified selector that resolves to it
- **WHEN** qualified relations are built
- **THEN** no `CALLS` edge has that function as both source and target

#### Scenario: Interface self-embed does not emit EXTENDS

- **GIVEN** an interface whose embed name is that interface's own name
- **WHEN** hierarchy facts and relations are built
- **THEN** no `EXTENDS` relation has that interface as both source and target
- **AND** no extends hierarchy descriptor has that interface as both child and parent

### Requirement: Go caller containment and declaration classification

#### Scenario: Short variable before a call is not the caller

- **GIVEN** a Go function contains a short-variable declaration followed by a package function call
- **WHEN** caller identity is extracted
- **THEN** the containing Go function is the caller
- **AND** the short-variable name remains a lexical binding

#### Scenario: Receiver method owns calls in its body

- **GIVEN** a receiver method and a package function occur on adjacent lines
- **AND** the method body contains a call
- **WHEN** containment is evaluated
- **THEN** the receiver method is selected from its complete range
- **AND** the adjacent package function is not selected by line order

#### Scenario: Equal package names are not overloads

- **GIVEN** competing same-name declarations cannot form a valid Go package binding
- **WHEN** logical identity is constructed
- **THEN** they are not grouped as an overload set
- **AND** the conflict remains distinct or unsupported

### Requirement: Go embedding and hierarchy provenance

#### Scenario: Embedded interface member follows owner path

- **GIVEN** a local interface directly embeds another local interface that declares the requested signature
- **WHEN** hierarchy facts are built and the member is resolved
- **THEN** provenance retains the embedding path and queries the member under the embedded owner
- **AND** the reached interface owner is not treated as the requested member

#### Scenario: Struct promotion remains unsupported

- **GIVEN** resolving a member depends on an embedded struct field or cross-file promotion depth
- **WHEN** hierarchy facts are built
- **THEN** no speculative hierarchy route or promoted member is emitted

### Requirement: Proven interface satisfaction

#### Scenario: Complete method set is required

- **GIVEN** one struct satisfies every method of a known interface and another misses one method
- **WHEN** implementation facts are built
- **THEN** only the complete same-file method set produces an owner-level `IMPLEMENTS` fact and ordered traversal evidence
- **AND** an empty or unknown interface set proves nothing
- **AND** no member-level `OVERRIDES` relation is invented

### Requirement: Build-context boundary

#### Scenario: Build alternatives remain unsupported

- **GIVEN** target selection depends on build tags, GOOS, `replace`, or `go.work`
- **WHEN** the adapter lacks that consumed context
- **THEN** `buildContext` is false
- **AND** no arbitrary file or package is selected

### Requirement: Capability truthfulness and failure behavior

#### Scenario: Embedding evidence backs hierarchy support

- **GIVEN** a resolvable embedded interface and member
- **WHEN** the adapter reports `hierarchy: true`
- **THEN** shared hierarchy and ordered provenance facts are emitted
- **AND** partial package coverage is not replaced by name-only inference

### Requirement: Indexed Go declarations and method sets

#### Scenario: Named and receiver declarations use direct indexes

- **GIVEN** a Go file contains many structs, interfaces, fields, value receivers, pointer receivers, and repeated method names
- **AND** deterministic instrumentation records complete-symbol searches after index construction
- **WHEN** type and receiver information is collected
- **THEN** each declaration is associated through the parser-backed index
- **AND** no declaration or receiver lookup scans the complete symbol collection
- **AND** owner IDs, pointer evidence, ranges, and package visibility remain unchanged

#### Scenario: Embedded interface closure is memoized

- **GIVEN** many concrete types are compared with interfaces that share local embedded-interface chains
- **WHEN** interface satisfaction is evaluated
- **THEN** each interface's complete local method set is expanded at most once
- **AND** every concrete-type comparison reuses the memoized result
- **AND** only types containing every required receiver method emit `IMPLEMENTS`

#### Scenario: Unknown method set remains unknown when cached

- **GIVEN** an interface embeds an unresolved package-qualified interface and another embedding path is cyclic
- **WHEN** their method sets are requested repeatedly for several concrete types
- **THEN** the unknown result is memoized without recursion failure
- **AND** no concrete type is claimed to implement either interface
- **AND** no member-level `OVERRIDES` relation is emitted

### Requirement: Go symbol contracts and file descriptions

#### Scenario: Go package comment, multiple return results, and no throws for panic

- **GIVEN** a Go file with a `// Package repo ...` doc comment and a method `func (r *Repo) Load(id string) (*Change, error)` whose body calls `panic("boom")`
- **WHEN** the Go language adapter analyzes the file
- **THEN** `FileNode.description` equals the cleaned package comment
- **AND** `declarationText` preserves the receiver and `(*Change, error)` verbatim with `returnTypeSupplement = undefined`
- **AND** return-position type references are emitted as `BindingSourceKind.ReturnType`
- **AND** the principal return-type reference selects `Change` (first non-`error` result) with `requiresUnwrap = false`
- **AND** `throwsText` and `throwsSupplement` remain `undefined`

#### Scenario: Go multi-value assignment types the non-error binding

- **GIVEN** a Go function executing `ch, err := repo.Load(id)` where `ch` is never reassigned
- **WHEN** the Go language adapter analyzes the file
- **THEN** a call-initialized binding fact is emitted for `ch` targeting `repo.Load`

### Requirement: Linear AST extraction and range-based coordinates

#### Scenario: GoLanguageAdapter derives binding and call locations from node.range() without string splitting

- **GIVEN** a Go source file with structs, methods, interfaces, bindings, free calls, and qualified references
- **WHEN** `GoLanguageAdapter.analyzeFile` executes
- **THEN** binding and call locations are derived directly from `node.range()` with 1-based line and 0-based column coordinates
- **AND** all extracted symbols, bindings, calls, qualified references, and reference facts remain identical
