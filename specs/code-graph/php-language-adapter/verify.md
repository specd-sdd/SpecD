# Verification: PHP Language Adapter

## Requirements

### Requirement: Supported files and deterministic analysis

#### Scenario: PHP analysis is static and reusable

- **WHEN** identical `.php` content is analyzed in equivalent sessions
- **THEN** namespace and complete draft facts are deterministic
- **AND** Pass 2 neither executes PHP nor invokes an autoloader

#### Scenario: The PHP parse result is registered right after parsing

- **GIVEN** a PHP file analysed by the adapter in an indexing session whose parser-resource scope is observed
- **WHEN** `analyzeFile` runs
- **THEN** exactly the parse result is registered in `session.parserResources`
- **AND** the registration happens before the adapter traverses the parse result

#### Scenario: A failure during traversal still releases the parse result

- **GIVEN** a PHP file whose analysis throws after parsing
- **WHEN** the indexer closes the epoch of that file
- **THEN** the registered parse result is released and no parser object remains reachable from the session

#### Scenario: Nothing outlives the file's analysis

- **GIVEN** the epoch of the analysed PHP file has been closed
- **WHEN** the adapter instance, the session adapter state, and the returned draft are inspected
- **THEN** none of them refers to the parsed resource and the draft is plain serializable data

#### Scenario: No run-wide keepalive state exists

- **GIVEN** an indexing run over several PHP files
- **WHEN** the run ends
- **THEN** the session holds no adapter-state entry that collects parser objects

### Requirement: PHP parser-authoritative structural extraction

#### Scenario: Framework call requires a proven PHP call node

- **GIVEN** comments, strings, and heredocs contain text matching registered CakePHP, CodeIgniter, Yii, Laravel, Zend, or Drupal loader patterns
- **AND** one real registered loader invocation has parser-proven callee and literal arguments
- **WHEN** framework dependency facts are extracted
- **THEN** only the real call node may produce loader, binding, import, or call facts
- **AND** the textual lookalikes produce none

#### Scenario: PHP bodies and hierarchy do not use brace scans

- **GIVEN** compact and multiline PHP declarations contain nested braces, traits, adaptations, types, calls, and hierarchy clauses
- **WHEN** the adapter analyzes them
- **THEN** bodies, owners, scopes, types, calls, and hierarchy evidence follow parser nodes and ancestry
- **AND** raw brace counts do not define declaration ranges

#### Scenario: Composer metadata remains separate

- **GIVEN** package and PSR-4 metadata is read from `composer.json`
- **WHEN** PHP source facts are extracted
- **THEN** the metadata may qualify deterministic resolution
- **AND** source declarations and dependencies still require PHP AST evidence

#### Scenario: Pass 2 uses AST facts and performs no filesystem I/O

- **GIVEN** aliases, constructions, and member calls appear in real PHP nodes and as lookalike text in strings or heredocs
- **AND** PSR-4 maps were prepared in run-scoped session state
- **WHEN** Pass 2 relation extraction runs
- **THEN** only parser-proven constructs emit relations
- **AND** no callable-body regex scan or filesystem metadata read occurs
- **AND** a second session cannot observe mutable cache state from the first

#### Scenario: Unresolved PHP loader emits no guessed relation

- **GIVEN** a parser-proven loader call has candidate targets but none resolves
- **WHEN** loader and import relations are emitted
- **THEN** no relation targets the first candidate
- **AND** unresolved evidence remains non-relational

#### Scenario: Imported PHP hierarchy retains provenance

- **GIVEN** an imported parent, interface, or trait resolves deterministically
- **WHEN** hierarchy evidence is emitted
- **THEN** the physical hierarchy relation and shared hierarchy reference fact identify the same target
- **AND** the fact retains the written clause-name range and resolution provenance

### Requirement: Declaration extraction and ranges

#### Scenario: Class-like and member declarations retain parser ranges

- **GIVEN** functions, classes, interfaces, traits, enums, methods, properties, and top-level constants
- **WHEN** symbols are extracted
- **THEN** supported declarations have their expected broad kinds
- **AND** exact name selections are contained by complete parser construct ranges

#### Scenario: Properties, class constants, and enum cases extract as Property kind

- **GIVEN** a PHP class declaring properties and class constants, and a PHP enum declaring enum cases
- **WHEN** symbols are extracted
- **THEN** each property, class constant, and enum case is assigned `SymbolKind.Property`
- **AND** its `parentId` is set to the enclosing class or enum symbol ID

### Requirement: PHP logical identity and declaring owners

#### Scenario: Namespace and class owners prevent member collapse

- **GIVEN** two namespaced classes each declare `save`, including static and instance forms
- **WHEN** logical declarations are built
- **THEN** each member uses its class logical owner rather than a syntax parent ID
- **AND** member form preserves distinct case-preserving identities
- **AND** the adapter does not claim language-complete case-insensitive lookup

#### Scenario: Properties and class constants have container logical owner and parentId

- **GIVEN** a PHP class declaring properties and class constants
- **WHEN** logical member declarations are built
- **THEN** each property and class constant has the enclosing class as its logical owner and `parentId`

### Requirement: Namespaces, use aliases, and Composer resolution

#### Scenario: Namespace alias is local, not public or hierarchical

- **GIVEN** PSR-4 resolves `App\Service` and source declares `use App\Service as Svc`
- **WHEN** reference facts are built
- **THEN** `Svc` is a namespace-scoped local binding to the canonical target
- **AND** no public binding or hierarchy edge is created by the import

#### Scenario: Unindexed qualified name records the PSR-4 file dependency

- **GIVEN** workspace `billing` has `composer.json` PSR-4 `Acme\\Billing\\` mapped to `src/` and indexes `src/Invoice.php`
- **AND** workspace `app` contains `use Acme\Billing\Invoice;` and no class with that exact qualified name is registered
- **WHEN** imports are resolved
- **THEN** the file imports `billing:src/Invoice.php`
- **AND** no symbol target and no `import:package` step is produced

#### Scenario: Longest prefix across workspaces wins

- **GIVEN** `Acme\\` maps to workspace `shared` and `Acme\\Billing\\` maps to workspace `billing`
- **WHEN** `Acme\Billing\Invoice` is resolved
- **THEN** the owning workspace is `billing`

#### Scenario: Exact qualified name identity wins

- **GIVEN** a class declared with the qualified name `Acme\Billing\Invoice` in any workspace
- **WHEN** `use Acme\Billing\Invoice;` is resolved
- **THEN** the import targets that class through the exact qualified-name map

#### Scenario: Same short class name in another workspace is not used

- **GIVEN** workspace `legacy` declares a class `Invoice` in a different namespace
- **WHEN** `use Acme\Billing\Invoice;` is resolved
- **THEN** the import never targets `legacy`'s `Invoice`

#### Scenario: Qualified name with no matching prefix stays unresolved

- **GIVEN** `use Vendor\Lib\Foo;` and no workspace maps `Vendor\\Lib\\`
- **WHEN** imports are resolved
- **THEN** nothing is persisted and the import is counted in `importDiagnostics.externalPackageImports`, not reported as a failure

#### Scenario: Pass 2 performs no filesystem read

- **GIVEN** a run with several PHP workspaces whose `composer.json` files are deleted after `prepare` ran
- **WHEN** Pass 2 resolves `use` imports and `resolveToPath` is called
- **THEN** resolution still succeeds from the prepared PSR-4 maps
- **AND** an unindexed file is never targeted

#### Scenario: Prepare parses composer.json once

- **GIVEN** a workspace whose selected `composer.json` is named
- **WHEN** `prepare` runs
- **THEN** the selected file is read exactly once and parsed exactly once
- **AND** package-name selection and PSR-4 extraction reuse that parsed value

#### Scenario: Nameless Composer fallback is also read and parsed once

- **GIVEN** a workspace whose bounded search selects a nameless `composer.json` for its own PSR-4 fallback
- **WHEN** `prepare` runs
- **THEN** the selected file is read exactly once and parsed exactly once
- **AND** the fallback map is extracted from that same parsed value

#### Scenario: autoload and autoload-dev share a prefix

- **GIVEN** `autoload` maps `App\` to `src/` and `autoload-dev` maps `App\` to `tests/`
- **WHEN** the PSR-4 map is prepared
- **THEN** the prefix `App\` keeps `src/` then `tests/`
- **AND** no directory is lost

#### Scenario: Candidates follow the longest prefix first

- **GIVEN** prefixes `App\` and `App\Http\` and the name `App\Http\Kernel`
- **WHEN** `entrySurface` runs
- **THEN** the candidate for `App\Http\` comes before the one for `App\`
- **AND** the import depends only on the first candidate that is an indexed file

#### Scenario: Own PSR-4 fallback without a Composer name

- **GIVEN** a workspace whose `composer.json` has no `name` and maps `App\` to `src/`
- **WHEN** a file in that workspace imports `App\Models\User`
- **THEN** the import resolves through the workspace's own PSR-4 map to an indexed file

#### Scenario: Own PSR-4 fallback never returns a test file for production code

- **GIVEN** an `autoload-dev` directory containing the imported class and a production importer
- **WHEN** the own fallback runs
- **THEN** the test file is not the target

#### Scenario: Own PSR-4 fallback never uses an absolute path

- **GIVEN** a qualified name whose mapped file is not an indexed file
- **WHEN** the own fallback runs
- **THEN** the import stays unresolved and no absolute-path lookup occurs

#### Scenario: Prepare prefers named composer.json over nearest nameless composer.json

- **GIVEN** a workspace whose code root contains a nameless `composer.json` and whose parent inside the repository contains a named `composer.json`
- **WHEN** `identity` and `prepare` run for that workspace
- **THEN** both select the named `composer.json` in the parent directory

#### Scenario: entrySurface performs no filesystem access during Pass 2

- **GIVEN** prepared PSR-4 maps with canonicalized paths
- **WHEN** `entrySurface` or `resolveToPath` runs in Pass 2
- **THEN** no filesystem calls (including `realpathSync`) are performed

#### Scenario: Composer root manifest spanning nested workspaces resolves PSR-4 file to owning child workspace

- **GIVEN** nested workspaces `root`, `app`, and `app-web` sharing one root `composer.json` whose PSR-4 prefix `App\\` maps to `app/src/`
- **WHEN** `entrySurface` runs for `App\\Service\\Mailer` with `packageRoot` and all claiming workspaces
- **THEN** the candidate class file is projected onto the most specific claiming workspace (`app:src/Service/Mailer.php`) without collision

#### Scenario: PHP use import reports ambiguous-package on unresolvable collision

- **GIVEN** two distinct `composer.json` manifests claiming the same package name and PSR-4 prefix, and a third workspace importing a class under that prefix
- **WHEN** `resolveImports` runs
- **THEN** no file dependency is emitted and a diagnostic with reason `ambiguous-package` is returned

### Requirement: Resolution manifests

#### Scenario: PHP declares only composer.json

- **WHEN** the PHP adapter reports `resolutionManifests()`
- **THEN** the result is exactly `['composer.json']`

### Requirement: Static and framework dependency facts

#### Scenario: Literal loader stays scoped while dynamic loader is dropped

- **GIVEN** a registered literal framework loader and a variable-argument lookalike
- **WHEN** dependency and alias facts are built
- **THEN** only the literal resolved target produces imports and scoped aliases
- **AND** aliases do not leak into another method

#### Scenario: Relative require against an absolute Windows importer emits portable IMPORTS

- **GIVEN** an absolute Windows drive importer and an indexed target under a relative `require_once`
- **WHEN** relations are built
- **THEN** exactly one `IMPORTS` relation targets the portable `/` path of the indexed file
- **AND** a backslash-only resolved path MUST NOT miss `getFileId`

#### Scenario: Relative require against a UNC importer emits portable IMPORTS

- **GIVEN** a UNC absolute importer and an indexed target under a relative `require_once`
- **WHEN** relations are built
- **THEN** exactly one `IMPORTS` relation targets the portable `//server/share/...` path

### Requirement: Scoped bindings, calls, types, and construction

#### Scenario: Explicit instance call is proven without container guessing

- **GIVEN** an explicit `new` alias and a runtime service-container lookup
- **WHEN** calls and type relations are built
- **THEN** the explicit instance can produce construction, type, and call evidence
- **AND** the runtime service lookup produces no guessed relation

### Requirement: PHP enclosing this, promoted properties, and same-namespace calls

#### Scenario: Instance calls on the enclosing class resolve without a visibility modifier

- **GIVEN** a synthetic class `Widget` with no namespace and no `use` imports
- **AND** `Widget` declares `function _helper($x)` and `private function build($x)` with no other members of those names
- **AND** `first` and `second` call `$this->_helper(...)` and `third` calls `$this->build(...)`
- **AND** `fourth` calls `$this->missing(...)` and no `missing` member is declared
- **WHEN** the file is analyzed
- **THEN** `_helper` has `CALLS` dependents `first` and `second`
- **AND** `build` has `CALLS` dependent `third`
- **AND** no `CALLS` edge is emitted for `fourth`
- **AND** no symbol `Widget::missing` is created

#### Scenario: The same enclosing-class calls resolve inside a declared namespace

- **GIVEN** the same `Widget` declarations and `$this` calls as the no-namespace fixture
- **AND** the file declares `namespace App\Demo`
- **WHEN** the file is analyzed
- **THEN** `_helper` has `CALLS` dependents `first` and `second`
- **AND** `build` has `CALLS` dependent `third`
- **AND** no `CALLS` edge is emitted for `fourth`
- **AND** no symbol `missing` is created on `Widget`

#### Scenario: An inherited member is not required and is not invented

- **GIVEN** `Widget extends BaseWidget`
- **AND** `inherited` is declared only on `BaseWidget`
- **AND** `fifth` calls `$this->inherited(...)`
- **WHEN** the file is analyzed
- **THEN** this requirement does not require a `CALLS` edge from `fifth` to `inherited`
- **AND** no symbol for `inherited` is created on `Widget`

#### Scenario: A promoted constructor property types the following member call

- **GIVEN** an indexed class `Repo` with exactly one method `find`
- **AND** `Widget` declares `__construct(private Repo $repo)` and a method that calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** a `CALLS` edge is emitted from that method to `Repo::find`
- **AND** the property binding named `repo` has no target symbol

#### Scenario: Two indexed promoted types emit the binding and no edge

- **GIVEN** two indexed classes named `Repo` in the same workspace, one of them declared in the same file as `Widget`
- **AND** `Widget` declares `__construct(private Repo $repo)` and calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** a property binding named `repo` is emitted
- **AND** that binding has no target symbol
- **AND** no `CALLS` edge is emitted for `find`

#### Scenario: A unique promoted type in another file types the member call

- **GIVEN** an indexed class `Repo` with exactly one method `find` in a different file of the same workspace
- **AND** `Widget` does not declare `Repo`
- **AND** `Widget` declares `__construct(private Repo $repo)` and calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** a `CALLS` edge is emitted from that method to `Repo::find`
- **AND** the property binding named `repo` has no target symbol

#### Scenario: A trait and an enum bind this and an interface does not

- **GIVEN** a trait `Widget` with method `_helper` and a method that calls `$this->_helper()`
- **AND** an enum `Widget` with method `_helper` and a method that calls `$this->_helper()`
- **AND** an interface `Widget` that declares no body
- **WHEN** each file is analyzed
- **THEN** the trait and the enum each emit `CALLS` from the caller to `_helper`
- **AND** the interface has no receiver binding named `this`

#### Scenario: A non-method or a homonym on this emits no call

- **GIVEN** a class whose only member named `label` is a property and a method calls `$this->label()`
- **AND** another class declares both a property and a method named `run` and a method calls `$this->run()`
- **WHEN** each file is analyzed
- **THEN** neither call emits a `CALLS` edge

#### Scenario: A same-namespace method that shares its name emits nothing

- **GIVEN** namespace `App\Demo` contains exactly one class `Helper` with both a class constant `run` and a method `run`
- **AND** another file in that namespace and workspace calls `Helper::run()` with no `use`
- **WHEN** the calling file is analyzed
- **THEN** no `CALLS` edge is emitted for that call

#### Scenario: A qualified reference records the qualifier flag

- **GIVEN** a caller writes `\Other\Ns\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()`
- **WHEN** the file is analyzed
- **THEN** `\Other\Ns\Helper::run()` stores receiver `Helper` and name `run`
- **AND** `new \Other\Ns\Helper()` stores name `Helper`
- **AND** `\helper()` stores name `helper`
- **AND** each of those three facts has metadata `phpQualifiedName`
- **AND** an unqualified `Helper::run()` stores receiver `Helper` and name `run` and does not have that metadata

#### Scenario: A test-category declaration is not a same-namespace target

- **GIVEN** the only indexed `Helper` in namespace `App\Demo` is registered with file category `test`
- **AND** a source file in that namespace and workspace calls `Helper::run()` with no `use`
- **WHEN** the source file is analyzed
- **THEN** no `CALLS` edge is emitted to that test declaration

#### Scenario: A non-type symbol does not disturb a unique promoted type

- **GIVEN** the caller's workspace contains exactly one class `Repo` with method `find`
- **AND** the same workspace also contains a function named `Repo`
- **AND** another workspace contains a class named `Repo`
- **AND** `Widget` declares `__construct(private Repo $repo)` and calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** a `CALLS` edge is emitted from that method to the caller-workspace `Repo::find`
- **AND** the property binding named `repo` has no target symbol

#### Scenario: A member with the type name does not count

- **GIVEN** the caller's workspace contains exactly one class `Repo` with method `find`
- **AND** the same workspace also contains a method, a property, and a class constant named `Repo`
- **AND** `Widget` declares `__construct(private Repo $repo)` and calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** a `CALLS` edge is emitted to that class `Repo::find`
- **AND** the property binding named `repo` has no target symbol

#### Scenario: A second interface, trait, or enum suppresses the promoted edge

- **GIVEN** the caller's workspace contains class `Repo` with method `find` and also an interface named `Repo`
- **AND** a second workspace pair contains class `Repo` and a trait named `Repo`
- **AND** a third workspace pair contains class `Repo` and an enum named `Repo`
- **AND** each `Widget` declares `__construct(private Repo $repo)` and calls `$this->repo->find()`
- **WHEN** each calling file is analyzed
- **THEN** each file emits a property binding named `repo` with no target
- **AND** none of them emits a `CALLS` edge for `find`

#### Scenario: A class and a function with the same simple name stay independent

- **GIVEN** namespace `App\Demo` contains one class `Helper` with method `run` and one function `Helper`
- **AND** another file in that namespace and workspace calls `Helper::run()` and `Helper()` with no `use`
- **WHEN** the calling file is analyzed
- **THEN** `Helper::run()` emits `CALLS` to the method
- **AND** `Helper()` emits `CALLS` to the function

#### Scenario: A class constant or enum case is not a this call

- **GIVEN** a class whose only member named `run` is a class constant and a method calls `$this->run()`
- **AND** an enum whose only member named `A` is an enum case and a method calls `$this->A()`
- **WHEN** each file is analyzed
- **THEN** neither call emits a `CALLS` edge

#### Scenario: A same-namespace property homonym emits nothing

- **GIVEN** namespace `App\Demo` contains exactly one class `Helper` with both a property `run` and a method `run`
- **AND** another file in that namespace and workspace calls `Helper::run()` with no `use`
- **WHEN** the calling file is analyzed
- **THEN** no `CALLS` edge is emitted for that call

#### Scenario: A namespaced same-file call keeps one file-global edge

- **GIVEN** one file declares `namespace App\Demo`, class `Helper` with method `run`, and a method that calls `Helper::run()`
- **WHEN** the file is analyzed
- **THEN** exactly one `CALLS` edge is emitted from that method to `run`
- **AND** that edge is not a same-namespace relation

#### Scenario: A promoted parameter without one class-like type emits nothing

- **GIVEN** a constructor parameter promoted as `$repo` with no type
- **AND** a method calls `$this->repo->find()`
- **WHEN** the file is analyzed
- **THEN** no typed binding is emitted for `repo`
- **AND** no `CALLS` edge is emitted for `find`
- **AND** the same absence holds when the promoted type is a primitive, a union, an intersection, or a nullable spelling

#### Scenario: An unqualified name resolves once inside the same namespace

- **GIVEN** two indexed files that both declare `namespace App\Demo`
- **AND** one file declares class `Helper` with method `run` and function `helper`
- **AND** the other file has no `use` import and contains `Helper::run()`, `new Helper()`, and `helper()`
- **AND** no other indexed declaration in `App\Demo` has those simple names
- **WHEN** the calling file is analyzed
- **THEN** each of those three references emits a `CALLS` or `CONSTRUCTS` edge to the single matching declaration

#### Scenario: Ambiguous or foreign short names stay unresolved

- **GIVEN** two indexed classes named `Helper` in namespace `App\Demo`
- **AND** a third file in `App\Demo` calls `Helper::run()` with no `use`
- **WHEN** the calling file is analyzed
- **THEN** no `CALLS` edge is emitted for that call
- **AND** a short name `Helper` in namespace `App\Other` does not resolve to either `App\Demo` class
- **AND** a file that already imports a different `Helper` through `use` keeps that import target

#### Scenario: A unique same-namespace class loses to an existing use import

- **GIVEN** exactly one indexed class `Helper` in namespace `App\Demo`
- **AND** a second indexed class `Helper` in namespace `Other\Ns`
- **AND** a file in `App\Demo` imports `Other\Ns\Helper` with `use` and calls `Helper::run()`
- **WHEN** the calling file is analyzed
- **THEN** the call emits `CALLS` to `Other\Ns\Helper::run`
- **AND** no same-namespace edge is emitted to `App\Demo\Helper`

#### Scenario: A qualified name is not reduced to the caller namespace

- **GIVEN** exactly one indexed class `Helper` with method `run` and one function `helper` in namespace `App\Demo`
- **AND** a caller in `App\Demo` writes `\Other\Ns\Helper::run()`, `Other\Helper::run()`, `new \Other\Ns\Helper()`, and `\helper()`
- **WHEN** the calling file is analyzed
- **THEN** none of those four references emits a same-namespace `CALLS` or `CONSTRUCTS` edge to the `App\Demo` declarations

#### Scenario: The same namespace in another workspace stays unresolved

- **GIVEN** workspace `ws-a` indexes class `Helper` in namespace `App\Demo`
- **AND** workspace `ws-b` has no `Helper` declaration and a file in namespace `App\Demo` calls `Helper::run()` with no `use`
- **WHEN** the `ws-b` file is analyzed
- **THEN** no `CALLS` edge is emitted to the `ws-a` class

#### Scenario: A same-namespace static call does not target a non-method

- **GIVEN** namespace `App\Demo` contains exactly one class `Helper` whose only member named `run` is a class constant
- **AND** another file in that namespace and workspace calls `Helper::run()` with no `use`
- **WHEN** the calling file is analyzed
- **THEN** no `CALLS` edge is emitted for that call

#### Scenario: A framework loader fact is left in place

- **GIVEN** a method calls `$this->loadModel('User')` and the existing loader rule proves an indexed target
- **AND** the enclosing class does not declare `loadModel`
- **WHEN** the file is analyzed
- **THEN** the existing loader `IMPORTS` fact is still emitted
- **AND** that fact is not replaced by an enclosing-class member edge

### Requirement: PHP caller containment and declaration classification

#### Scenario: Method-local binding is not the caller

- **GIVEN** a PHP method contains an assignment or framework alias followed by a call
- **WHEN** caller identity is extracted
- **THEN** the containing method is the caller
- **AND** the assignment or alias remains lexical evidence rather than a callable declaration

#### Scenario: Compact declarations retain distinct owners

- **GIVEN** multiple PHP methods or classes share a source line
- **WHEN** containment and ownership are evaluated
- **THEN** exact parser ranges and columns select the enclosing callable
- **AND** declarations with distinct owners remain distinct

#### Scenario: Closures require proven semantic identity

- **GIVEN** a closure or local callable is observed without a stable language-level declaration identity
- **WHEN** logical identity is constructed
- **THEN** its physical and lexical evidence is preserved
- **AND** no stable semantic declaration identity is invented

### Requirement: PHP hierarchy and provenance evidence

#### Scenario: Inheritance and contract members retain owner paths

- **GIVEN** a class extends a resolved base, implements an interface, and overrides `save`
- **WHEN** hierarchy facts and relations are built
- **THEN** `EXTENDS`, `IMPLEMENTS`, and `OVERRIDES` agree with ordered owner provenance
- **AND** resolution queries `save` under reached owners rather than treating owners as members

#### Scenario: Trait adaptation gap remains inconclusive

- **GIVEN** two traits compete and selection depends on unsupported `insteadof` or alias adaptation
- **WHEN** the composed member is resolved
- **THEN** no arbitrary trait member is selected

### Requirement: PHP unqualified and global hierarchy resolution

#### Scenario: A unique same-namespace parent resolves without a use import

- **GIVEN** two indexed files in the same workspace both declare `namespace App\Demo`
- **AND** one file declares class `Parent`
- **AND** the other file has no `use` import and writes `class Child extends Parent`
- **AND** no other indexed class-like declaration of `Parent` exists on that namespace surface
- **WHEN** the calling file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to `Parent`
- **AND** that edge is not recorded as an import
- **AND** its metadata does not set import provenance kind `import`
- **AND** its metadata carries hierarchy precedence and, when the parser recorded the clause range, that source range
- **AND** on a non-compact session the edge has matching shared hierarchy evidence with that resolved target

#### Scenario: Unique same-namespace implements and trait use resolve the same way

- **GIVEN** namespace `App\Demo` contains exactly one interface `Contract` and exactly one trait `Loggable` in other files of the same workspace
- **AND** a third file in `App\Demo` writes `class Impl implements Contract` and `class UsesTrait { use Loggable; }` with no matching `use` import
- **WHEN** the calling file is analyzed
- **THEN** an `IMPLEMENTS` edge is emitted from `Impl` to `Contract`
- **AND** a trait `USES_TYPE` edge is emitted from `UsesTrait` to `Loggable`
- **AND** neither edge requires the candidate to match the clause kind beyond the class-like set
- **AND** both edges carry hierarchy precedence and, when the parser recorded the clause range, that source range
- **AND** neither edge sets import provenance kind `import`
- **AND** on a non-compact session each edge has matching shared hierarchy evidence with its resolved target

#### Scenario: Implements and trait use resolve a unique class-like candidate of another kind

- **GIVEN** namespace `App\Demo` contains exactly one class `Contract` and exactly one class `Loggable` in other files of the same workspace
- **AND** a third file in `App\Demo` writes `class Impl implements Contract` and `class UsesTrait { use Loggable; }` with no matching `use` import
- **WHEN** the calling file is analyzed
- **THEN** an `IMPLEMENTS` edge is emitted from `Impl` to the class `Contract`
- **AND** a trait `USES_TYPE` edge is emitted from `UsesTrait` to the class `Loggable`

#### Scenario: A unique enum candidate resolves as a class-like hierarchy target

- **GIVEN** namespace `App\Demo` contains exactly one enum `Status` in another file of the same workspace
- **AND** a second file in `App\Demo` writes `class Child extends Status` with no `use` import
- **WHEN** the calling file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to the enum `Status`
- **AND** that edge is not recorded as an import

#### Scenario: A unique global parent resolves when both files have no namespace

- **GIVEN** two indexed files in the same workspace declare no namespace
- **AND** one file declares class `Parent`
- **AND** the other file writes `class Child extends Parent` with no `use` import
- **AND** no other non-test top-level class-like `Parent` exists in that workspace with no namespace
- **WHEN** the calling file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to `Parent`
- **AND** its metadata does not set import provenance kind `import`
- **AND** its metadata carries hierarchy precedence and, when the parser recorded the clause range, that source range

#### Scenario: A leading-backslash global name resolves from a namespaced caller

- **GIVEN** one indexed file in the workspace declares no namespace and class `Parent`
- **AND** a second file in the same workspace declares `namespace App\Demo` and writes `class Child extends \Parent`
- **AND** exactly one non-test top-level class-like `Parent` exists on the global-namespace surface
- **WHEN** the namespaced file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to the global `Parent`
- **AND** that lookup does not depend on a qualified-name map that omits namespace-less files
- **AND** its metadata does not set import provenance kind `import`
- **AND** its metadata carries reason `php-global-namespace`, hierarchy precedence, and, when the parser recorded the clause range, that source range

#### Scenario: A leading-backslash global name ignores a use alias of the short name

- **GIVEN** one indexed file in the workspace declares no namespace and class `Parent`
- **AND** a second indexed class `Parent` exists in namespace `Other\Ns` of the same workspace
- **AND** a namespaced file writes `use Other\Ns\Parent;` and `class Child extends \Parent`
- **WHEN** the namespaced file is analyzed
- **THEN** the `EXTENDS` edge targets the global `Parent`
- **AND** no edge is emitted to `Other\Ns\Parent`

#### Scenario: A namespace-less caller resolves same-file leading-backslash Parent

- **GIVEN** one indexed file declares no namespace
- **AND** that file declares class `Parent` and class `Child extends \Parent`
- **AND** another file in the same workspace also declares a global class `Parent`
- **WHEN** the first file is analyzed
- **THEN** exactly one `EXTENDS` edge is emitted from `Child` to the same-file `Parent`
- **AND** this requirement does not add a second hierarchy edge for that clause

#### Scenario: A namespaced same-file Parent does not satisfy a leading-backslash Parent clause

- **GIVEN** one indexed file declares `namespace App\Demo` and class `Parent`
- **AND** that same file writes `class Child extends \Parent`
- **AND** exactly one non-test top-level class-like `Parent` exists on the global-namespace surface of the same workspace
- **WHEN** the namespaced file is analyzed
- **THEN** the `EXTENDS` edge targets the global `Parent`
- **AND** no edge is emitted to the namespaced same-file `Parent`

#### Scenario: Ambiguous same-surface names emit no hierarchy edge

- **GIVEN** two indexed class-like declarations named `Parent` on the same namespace surface in the caller's workspace
- **AND** a third file on that surface writes `class Child extends Parent` with no `use` import
- **WHEN** the calling file is analyzed
- **THEN** no `EXTENDS` edge is emitted for that clause
- **AND** the same absence holds when the two candidates are on the global-namespace surface and the clause is `extends Parent` or `extends \Parent`

#### Scenario: Zero candidates emit no hierarchy edge

- **GIVEN** a file writes `class Child extends Missing` with no `use` import
- **AND** no indexed class-like declaration named `Missing` exists on the applicable namespace surface
- **WHEN** the file is analyzed
- **THEN** no `EXTENDS` edge is emitted for that clause

#### Scenario: A use import wins over a unique same-surface declaration

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a second indexed class `Parent` in namespace `Other\Ns`
- **AND** a file in `App\Demo` imports `Other\Ns\Parent` with a class-like `use` and writes `class Child extends Parent`
- **WHEN** the calling file is analyzed
- **THEN** the `EXTENDS` edge targets `Other\Ns\Parent`
- **AND** no fallback edge is emitted to `App\Demo\Parent`

#### Scenario: An unresolved matching use suppresses unqualified fallback

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a file in `App\Demo` writes `use Other\Ns\Missing as Parent;`
- **AND** that file writes `class Child extends Parent`
- **WHEN** the calling file is analyzed
- **THEN** no `EXTENDS` edge is emitted to `App\Demo\Parent`
- **AND** the adapter does not fall through to unique same-surface lookup for that clause

#### Scenario: An unresolved simple use suppresses unqualified fallback

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a file in `App\Demo` writes `use Parent;`
- **AND** that written class-like `use` has an unresolved import target
- **AND** that file writes `class Child extends Parent`
- **WHEN** the calling file is analyzed
- **THEN** no `EXTENDS` edge is emitted to `App\Demo\Parent`
- **AND** the adapter does not fall through to unique same-surface lookup for that clause

#### Scenario: An unresolved grouped use suppresses unqualified fallback

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a file in `App\Demo` writes `use Other\Ns\{Missing as Parent};`
- **AND** that written class-like `use` has an unresolved import target
- **AND** that file writes `class Child extends Parent`
- **WHEN** the calling file is analyzed
- **THEN** no `EXTENDS` edge is emitted to `App\Demo\Parent`
- **AND** the adapter does not fall through to unique same-surface lookup for that clause

#### Scenario: An unresolved qualified use suppresses unqualified fallback

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a file in `App\Demo` writes `use Other\Ns\Parent;`
- **AND** that written class-like `use` has an unresolved import target
- **AND** that file writes `class Child extends Parent`
- **WHEN** the calling file is analyzed
- **THEN** no `EXTENDS` edge is emitted to `App\Demo\Parent`
- **AND** the adapter does not fall through to unique same-surface lookup for that clause

#### Scenario: A function or const use does not occupy class-hierarchy step 1

- **GIVEN** exactly one indexed class `Parent` in namespace `App\Demo`
- **AND** a file in `App\Demo` writes `use function Other\Ns\Parent;` or `use const Other\Ns\Parent;`
- **AND** that file writes `class Child extends Parent` with no matching class-like `use` of `Parent`
- **WHEN** the calling file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to `App\Demo\Parent`
- **AND** the function or const `use` does not suppress that unique class-like candidate

#### Scenario: A same-file declaration keeps the existing type map and adds no second edge

- **GIVEN** one file declares class `Parent` and class `Child extends Parent`
- **AND** another file on the same namespace surface also declares class `Parent`
- **WHEN** the first file is analyzed
- **THEN** exactly one `EXTENDS` edge is emitted from `Child` to the same-file `Parent`
- **AND** this requirement does not add a second hierarchy edge for that clause

#### Scenario: A relative qualified name stays on the qualified path

- **GIVEN** exactly one indexed class `Base` in namespace `Other` of the same workspace
- **AND** a namespaced caller in `App\Demo` writes `class Child extends Other\Base` with no matching `use` import
- **AND** a unique class `Base` also exists on the `App\Demo` surface
- **AND** a namespace-less caller writes `class GlobalChild extends Other\Base` with no matching `use` import
- **WHEN** the calling files are analyzed
- **THEN** both clauses are resolved only through the existing qualified-name path
- **AND** the namespaced caller looks up `App\Demo\Other\Base`
- **AND** the adapter does not fall back to unqualified simple-name matching for `Base`
- **AND** the namespaced caller emits no `EXTENDS` edge to `Other\Base` or to the `App\Demo` `Base`
- **AND** the namespace-less caller emits an `EXTENDS` edge to `Other\Base`
- **AND** that emitted edge does not set import provenance kind `import`
- **AND** that edge carries hierarchy precedence and, when the parser recorded the clause range, that source range
- **AND** on a non-compact session that emitted edge has matching shared hierarchy evidence with that resolved target

#### Scenario: A nested leading-backslash qualified name does not set import provenance

- **GIVEN** exactly one indexed class `Base` in namespace `A` of the same workspace
- **AND** a caller writes `class Child extends \A\Base` with no matching `use` import
- **WHEN** the calling file is analyzed
- **THEN** the clause is resolved only through the existing qualified-name path
- **AND** the resulting hierarchy edge does not set import provenance kind `import`
- **AND** that edge carries hierarchy precedence and, when the parser recorded the clause range, that source range
- **AND** on a non-compact session that edge has matching shared hierarchy evidence with that resolved target

#### Scenario: A resolved matching use still sets import provenance

- **GIVEN** a file writes `use Other\Ns\Parent;` and `class Child extends Parent`
- **AND** that class-like `use` resolves to indexed `Other\Ns\Parent`
- **WHEN** the calling file is analyzed
- **THEN** the `EXTENDS` edge targets `Other\Ns\Parent`
- **AND** that edge sets import provenance kind `import`

#### Scenario: A function homonym does not suppress a unique class-like candidate

- **GIVEN** namespace `App\Demo` contains exactly one class `Helper` and a function `Helper`
- **AND** another file in that namespace writes `class Child extends Helper` with no `use` import
- **WHEN** the calling file is analyzed
- **THEN** an `EXTENDS` edge is emitted from `Child` to the class `Helper`
- **AND** the function is not treated as a hierarchy candidate

#### Scenario: Test-category files stay out of the candidate set

- **GIVEN** a production file writes `class Child extends Parent` with no `use` import
- **AND** the only other indexed class `Parent` on that surface is registered with category `test`
- **WHEN** the production file is analyzed
- **THEN** no `EXTENDS` edge is emitted to the test-category `Parent`
- **AND** a test-category caller may still resolve to a unique non-test candidate of the same name

#### Scenario: The same namespace in another workspace stays unresolved

- **GIVEN** workspace `ws-a` indexes class `Parent` in namespace `App\Demo`
- **AND** workspace `ws-b` has no `Parent` declaration and a file in namespace `App\Demo` writes `class Child extends Parent` with no `use` import
- **WHEN** the `ws-b` file is analyzed
- **THEN** no `EXTENDS` edge is emitted to the `ws-a` class

#### Scenario: A leading-backslash global name in another workspace stays unresolved

- **GIVEN** workspace `ws-a` indexes a namespace-less class `Parent`
- **AND** workspace `ws-b` has no global `Parent` and a namespaced file writes `class Child extends \Parent`
- **WHEN** the `ws-b` file is analyzed
- **THEN** no `EXTENDS` edge is emitted to the `ws-a` class

#### Scenario: Fallback hierarchy still derives cross-file overrides

- **GIVEN** a unique same-namespace `Parent` declares method `save`
- **AND** a child in another file of that namespace writes `class Child extends Parent` with no `use` import and also declares `save`
- **WHEN** hierarchy relations and derived overrides are built
- **THEN** the `EXTENDS` edge is present
- **AND** a cross-file `OVERRIDES` edge is derived from that `EXTENDS` edge under the existing hierarchy override rules

#### Scenario: A hydrated parent with compact analysis still resolves

- **GIVEN** a compact indexing session in which the parent file was not reanalyzed
- **AND** that parent is visible through hydrated session symbols and the compact analysis stored for that hydrated file
- **AND** hydration stored that compact analysis even when the parent has no namespace
- **AND** a reanalyzed child writes an unqualified or leading-backslash hierarchy name that uniquely matches that parent
- **WHEN** Pass 2 builds relations for the child
- **THEN** the hierarchy edge is emitted
- **AND** the adapter does not require the parent file's Pass 1 parser state to remain in the compact session

#### Scenario: An incremental index hydrates a namespace-less parent

- **GIVEN** a first full index of a PHP workspace whose parent file declares no namespace and class `Parent`
- **AND** a later incremental index in which that parent file is unchanged and is hydrated
- **AND** a changed child writes `class Child extends Parent` or `class Child extends \Parent` with no matching `use` import
- **WHEN** the incremental index completes
- **THEN** the hierarchy edge from the child to the hydrated global `Parent` is present
- **AND** the parent file did not need to be reanalyzed for that edge

#### Scenario: Compact indexing still records a fallback hierarchy resolution step

- **GIVEN** a compact indexing session and a unique same-namespace `Parent`
- **AND** a child writes `class Child extends Parent` with no `use` import
- **WHEN** Pass 2 builds relations for the child
- **THEN** the fallback `EXTENDS` edge is emitted
- **AND** a hierarchy resolution step is recorded from the child to that parent
- **AND** the same compact-session step is recorded when a namespaced child writes `class Child extends \Parent` against a unique global `Parent`

#### Scenario: Pass 2 hierarchy candidate groups perform no filesystem I/O

- **GIVEN** a PHP session whose files include an unqualified or leading-backslash hierarchy clause
- **AND** package metadata was already prepared
- **WHEN** Pass 2 `buildRelations` constructs or reuses the class-like hierarchy candidate groups
- **THEN** that Pass 2 work performs no filesystem read
- **AND** the hierarchy edge is resolved from session files, compact analysis, and session symbols

### Requirement: Public surface and capability truthfulness

#### Scenario: Hierarchy capability requires shared evidence

- **GIVEN** supported resolvable class inheritance
- **WHEN** the adapter reports `hierarchy: true`
- **THEN** non-empty hierarchy and provenance facts are emitted
- **AND** unsupported Composer or trait behavior remains explicit coverage

### Requirement: Bounded PHP member classification and compact state

#### Scenario: Large class body is not traversed per method

- **GIVEN** a generated PHP class contains hundreds of methods with large nested bodies
- **AND** deterministic instrumentation records visits used for owner-level member classification
- **WHEN** the adapter analyzes the file
- **THEN** the class declaration list is indexed once
- **AND** method bodies are not visited to determine constructor or static dispatch
- **AND** adding method-body statements without adding members does not multiply member-classification visits by the method count

#### Scenario: Direct and nested declarations retain their own semantics

- **GIVEN** an outer class, nested or anonymous class-like syntax, repeated method names, same-line declarations, a static method, and `__construct`
- **WHEN** members are associated with owners
- **THEN** only direct declarations belong to each owner
- **AND** the static method has static dispatch
- **AND** `__construct` remains a constructor
- **AND** equal names and lines do not cross owner boundaries

#### Scenario: Analysis retains no unconsumed routine source

- **GIVEN** PHP functions and methods contain large bodies
- **WHEN** `analyzeFile` returns its compact parser state
- **THEN** the state contains no `scopes` collection with full routine text
- **AND** import resolution and relation building produce the same facts without that state

### Requirement: PHP symbol contracts and file descriptions

#### Scenario: PHPDoc @return supplement and namespace-qualified @throws deduplication

- **GIVEN** a PHP file with a header PHPDoc block and a method without native return type annotated with `@return ?Change` and `@throws \App\Domain\NotFoundError` whose body executes `throw new NotFoundError()` where `NotFoundError` is imported from `App\Domain\NotFoundError`
- **WHEN** the PHP language adapter analyzes the file
- **THEN** `FileNode.description` equals the cleaned header PHPDoc
- **AND** `returnTypeText` and `returnTypeSupplement` both equal `"?Change"` with principal targeting `Change` and `requiresUnwrap = false`
- **AND** `throwsText` deduplicates `\App\Domain\NotFoundError` and `NotFoundError` into a single entry
- **AND** `throw new NotFoundError()` emits a direct throw fact so `THROWS` replaces `CONSTRUCTS`

#### Scenario: Nullable and null-union return types emit ReturnType for Change

- **GIVEN** declarations with native return types `?Change` and `Change|null`
- **WHEN** the PHP language adapter emits return-position binding facts
- **THEN** each `BindingSourceKind.ReturnType` fact targets the terminal identifier `Change`
- **AND** neither fact uses the whole annotation (`?Change` or `Change|null`) as its sole unresolved target

### Requirement: Single-pass AST traversal and cached namespace resolution

#### Scenario: PhpLanguageAdapter indexes AST in one pass and caches workspace namespace groups in Pass 2

- **GIVEN** a multi-file PHP workspace with namespaces, `use` imports, `require` calls, classes, and promoted properties
- **WHEN** Pass 1 `analyzeFile` and Pass 2 `buildRelations` execute
- **THEN** Pass 1 collects AST buckets without duplicate scope-write or require full-AST walks
- **AND** Pass 2 computes workspace namespace symbol groups once per session in adapter state
- **AND** all extracted symbols, bindings, calls, and relations remain identical

#### Scenario: Hierarchy candidate groups are cached once and include the global surface

- **GIVEN** a multi-file PHP workspace that mixes namespaced files, files with no namespace, and unqualified or leading-backslash hierarchy clauses
- **AND** at least one parent file is hydrated with session symbols and compact analysis, including a parent whose compact analysis has no namespace
- **WHEN** Pass 2 `buildRelations` executes for more than one PHP file
- **THEN** class-like hierarchy candidate groups are computed once per indexing session and reused
- **AND** those groups include the global-namespace surface
- **AND** a hydrated parent with compact analysis remains a usable candidate
- **AND** the adapter does not scan every indexed file once per hierarchy clause
- **AND** building or reusing those groups performs no filesystem read
