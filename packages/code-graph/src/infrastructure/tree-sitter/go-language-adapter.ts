import { isAbsolute, relative } from 'node:path'
import { parse } from '@ast-grep/napi'
import { type SgNode } from '@ast-grep/napi'
import {
  type LanguageAdapter,
  type AdapterAnalyzeContext,
  type AdapterDeclarationPolicy,
  type ImportResolutionContext,
  type ResolvedImports,
  type RelationBuildContext,
} from '../../domain/value-objects/language-adapter.js'
import { type SymbolNode, createSymbolNode } from '../../domain/value-objects/symbol-node.js'
import { type Relation, createRelation } from '../../domain/value-objects/relation.js'
import { SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { RelationType } from '../../domain/value-objects/relation-type.js'
import {
  type ImportDiagnostic,
  type PackageEntry,
  type PackageIdentityClaim,
  type PackageResolutionFacet,
  type SymbolReferenceSyntaxFacet,
} from '../../domain/value-objects/language-adapter-facets.js'
import { canonical, findPackageManifest } from './find-manifest-field.js'
import {
  splitWorkspaceIdentity,
  toPortableGraphPath,
} from '../../domain/services/split-workspace-identity.js'
import {
  parseDottedMemberReference,
  renderDottedMemberReference,
} from '../../domain/services/parse-member-reference.js'
import { type IndexSession } from '../../domain/value-objects/index-session.js'
import { type ImportDeclaration } from '../../domain/value-objects/import-declaration.js'
import { ImportDeclarationKind } from '../../domain/value-objects/import-declaration-kind.js'
import { BindingSourceKind, type BindingFact } from '../../domain/value-objects/binding-fact.js'
import { CallForm, type CallFact } from '../../domain/value-objects/call-fact.js'
import {
  QualifiedReferenceKind,
  type QualifiedReferenceFact,
  qualifiedReferenceKey,
} from '../../domain/value-objects/qualified-reference-fact.js'
import { type SourceLocation } from '../../domain/value-objects/source-location.js'
import { ensureLanguagesRegistered } from './register-languages.js'
import {
  type FileAnalysisDraft,
  type FileAnalysis,
} from '../../domain/value-objects/file-analysis.js'
import {
  MemberDispatch,
  MemberKind,
  SymbolSpace,
  createLocalBinding,
  createPublicBinding,
  type AdapterCapabilities,
  type LogicalSymbol,
  type ParsedSymbolReference,
  type ReferenceFacts,
  type ResolutionStep,
} from '../../domain/value-objects/symbol-reference.js'
import {
  buildHierarchyReferenceFacts,
  buildLogicalDeclarationFacts,
  containsSymbolRange,
  createAdapterDeclarationDescriptor,
  createCallableContainmentIndex,
  createDeclarationSymbolIndex,
  createPhysicalOnlyDeclarationDescriptor,
  type AdapterHierarchyDescriptor,
  type CallableContainmentIndex,
  type DeclarationSymbolIndex,
  getStructuralWorkObserver,
  type StructuralWorkObserver,
  withOwnerParents,
  withEnclosingTypeParents,
  WHOLE_FILE_START,
} from './reference-fact-helpers.js'

const GO_CALLABLE_KINDS = new Set<SymbolKind>([SymbolKind.Function, SymbolKind.Method])

/** Scope node kinds in Go that define lexical routines. */
export const GO_ROUTINE_SCOPE_KINDS: ReadonlySet<string> = new Set([
  'function_declaration',
  'method_declaration',
  'func_literal',
])

/**
 * Determines whether an import declaration is file-only/side-effect only.
 * @param declaration - The import declaration to test.
 * @returns True if the import has no bound local name/is side-effect only.
 */
function isFileOnlyImport(declaration: ImportDeclaration): boolean {
  return (
    declaration.kind === ImportDeclarationKind.SideEffect ||
    declaration.kind === ImportDeclarationKind.Dynamic ||
    declaration.kind === ImportDeclarationKind.Require ||
    declaration.kind === ImportDeclarationKind.Blank
  )
}

/**
 * Collects identifiers bound by a Go parameter list or declaration left-hand side.
 * @param node - Parameter list, expression list, or var spec subtree.
 * @param names - Accumulator of bound names.
 */
export function collectGoBoundNames(node: SgNode, names: Set<string>): void {
  const kind = nodeKind(node)
  if (kind === 'identifier') {
    names.add(node.text().trim())
    return
  }
  if (kind === 'type_identifier' || kind === 'qualified_type') return
  if (kind === 'parameter_declaration' || kind === 'variadic_parameter_declaration') {
    for (const child of node.children()) {
      if (nodeKind(child) === 'identifier') names.add(child.text().trim())
    }
    return
  }
  for (const child of node.children()) collectGoBoundNames(child, names)
}

/**
 * Reusable lexical binding lookup for Go enclosing scopes.
 */
export interface GoLexicalBindingIndex {
  isBound(node: SgNode, name: string): boolean
}

/** A name introduced by one declaration, visible only after `endIndex`. */
interface GoOrderedBinding {
  readonly name: string
  readonly endIndex: number
}

/** Bindings of one Go scope. Routine names apply to the body; ordered names are position-aware. */
interface GoScopeBindings {
  readonly bodyNames: ReadonlySet<string>
  readonly ordered: readonly GoOrderedBinding[]
}

/** Statements whose initializer or clause introduces names for the whole statement. */
const GO_STATEMENT_SCOPE_KINDS: ReadonlySet<string> = new Set([
  'block',
  'if_statement',
  'for_statement',
  'expression_switch_statement',
  'type_switch_statement',
])

/**
 * Creates one lazy lexical binding index.
 * Parameter, result, and receiver names apply only inside the routine body, so a signature
 * type still names the package. Every other binding is visible only after its declaration
 * ends, and only inside the block or statement that contains it.
 * @param observer - Optional observer recording structural work.
 * @returns Lexical binding index.
 */
export function createGoLexicalBindingIndex(
  observer?: StructuralWorkObserver,
): GoLexicalBindingIndex {
  const scopeCache = new Map<string, GoScopeBindings>()

  const getScopeBindings = (scopeNode: SgNode): GoScopeBindings => {
    const r = scopeNode.range()
    const key = `${nodeKind(scopeNode)}:${r.start.index}:${r.end.index}`
    const cached = scopeCache.get(key)
    if (cached !== undefined) return cached

    observer?.record('lexical-scope-node-visited')
    const kind = nodeKind(scopeNode)
    const bodyNames = new Set<string>()
    const ordered: GoOrderedBinding[] = []

    if (GO_ROUTINE_SCOPE_KINDS.has(kind)) {
      const parameters = scopeNode.field('parameters')
      if (parameters !== null) collectGoBoundNames(parameters, bodyNames)
      const result = scopeNode.field('result')
      if (result !== null) collectGoBoundNames(result, bodyNames)
      const receiver = scopeNode.field('receiver')
      if (receiver !== null) collectGoBoundNames(receiver, bodyNames)
      bodyNames.delete('_')
    } else if (kind === 'block') {
      collectGoBlockBindings(scopeNode, ordered)
    } else if (kind === 'if_statement' || kind === 'expression_switch_statement') {
      collectGoInitializerBinding(scopeNode, ordered)
    } else if (kind === 'for_statement') {
      collectGoForBindings(scopeNode, ordered)
    } else if (kind === 'type_switch_statement') {
      collectGoTypeSwitchBinding(scopeNode, ordered)
    }

    const bindings = { bodyNames, ordered }
    scopeCache.set(key, bindings)
    return bindings
  }

  return {
    isBound(node: SgNode, name: string): boolean {
      if (name.length === 0 || name === '_') return false
      const start = node.range().start.index
      let current = node.parent()
      while (current !== null) {
        const kind = nodeKind(current)
        if (GO_ROUTINE_SCOPE_KINDS.has(kind)) {
          const body = current.field('body')
          if (body !== null) {
            const bodyRange = body.range()
            if (start >= bodyRange.start.index && start < bodyRange.end.index) {
              if (getScopeBindings(current).bodyNames.has(name)) return true
            }
          }
        } else if (GO_STATEMENT_SCOPE_KINDS.has(kind)) {
          for (const binding of getScopeBindings(current).ordered) {
            if (binding.name === name && binding.endIndex <= start) return true
          }
        }
        current = current.parent()
      }
      return false
    },
  }
}

/**
 * Returns whether a qualifier is rebound by an enclosing Go declaration, so it cannot name an imported package.
 * Parameter, result, and receiver names shadow only the routine body. Other bindings shadow only
 * uses that begin after the declaration, inside the same block or `if`/`for`/`switch`.
 * @param node - Reference node.
 * @param name - Qualifier identifier.
 * @param bindings - Optional reusable Go lexical binding index.
 * @returns True when an enclosing declaration binds the name at this position.
 */
export function isGoShadowedByEnclosingScope(
  node: SgNode,
  name: string,
  bindings?: GoLexicalBindingIndex,
): boolean {
  if (bindings) {
    return bindings.isBound(node, name)
  }
  return createGoLexicalBindingIndex().isBound(node, name)
}

/**
 * Returns the string kind of an AST node.
 * @param node - The AST node.
 * @returns The node kind string.
 */
function nodeKind(node: SgNode): string {
  return String(node.kind())
}

/**
 * Reads identifier names written directly on a node, skipping `_`.
 * @param node - Node whose direct children may be identifiers.
 * @returns Declared names.
 */
function goDirectIdentifiers(node: SgNode): string[] {
  const names: string[] = []
  for (const child of node.children()) {
    if (nodeKind(child) !== 'identifier') continue
    const text = child.text().trim()
    if (text.length === 0 || text === '_') continue
    names.push(text)
  }
  return names
}

/**
 * Records names that become visible at `endIndex`.
 * @param names - Declared names.
 * @param endIndex - Exclusive end of the declaration.
 * @param ordered - Binding list to append to.
 */
function bindGoNames(
  names: readonly string[],
  endIndex: number,
  ordered: GoOrderedBinding[],
): void {
  for (const name of names) ordered.push({ name, endIndex })
}

/**
 * Records a short-variable initializer when the statement has one.
 * @param statement - `if` or expression `switch`.
 * @param ordered - Binding list to append to.
 */
function collectGoInitializerBinding(statement: SgNode, ordered: GoOrderedBinding[]): void {
  const initializer = statement.field('initializer')
  if (initializer === null || nodeKind(initializer) !== 'short_var_declaration') return
  const left = initializer.field('left')
  if (left === null) return
  bindGoNames(goDirectIdentifiers(left), initializer.range().end.index, ordered)
}

/**
 * Records names declared by a `for` initializer or a `:=` range clause.
 * @param statement - For statement.
 * @param ordered - Binding list to append to.
 */
function collectGoForBindings(statement: SgNode, ordered: GoOrderedBinding[]): void {
  for (const child of statement.children()) {
    const kind = nodeKind(child)
    if (kind === 'for_clause') {
      collectGoInitializerBinding(child, ordered)
      continue
    }
    if (kind !== 'range_clause') continue
    const declares = child.children().some((item) => !item.isNamed() && item.text() === ':=')
    if (!declares) continue
    const left = child.field('left')
    if (left === null) continue
    bindGoNames(goDirectIdentifiers(left), child.range().end.index, ordered)
  }
}

/**
 * Records a type-switch alias, visible from the switch body onward.
 * @param statement - Type switch.
 * @param ordered - Binding list to append to.
 */
function collectGoTypeSwitchBinding(statement: SgNode, ordered: GoOrderedBinding[]): void {
  const alias = statement.field('alias')
  if (alias === null) return
  const brace = statement.children().find((child) => !child.isNamed() && child.text() === '{')
  const endIndex = brace?.range().start.index ?? statement.range().end.index
  bindGoNames(goDirectIdentifiers(alias), endIndex, ordered)
}

/**
 * Records block-local declarations in source order, each visible after its own spec.
 * @param block - Block node.
 * @param ordered - Binding list to append to.
 */
function collectGoBlockBindings(block: SgNode, ordered: GoOrderedBinding[]): void {
  const statements = block
    .children()
    .flatMap((child) => (nodeKind(child) === 'statement_list' ? child.children() : [child]))
  for (const statement of statements) {
    const kind = nodeKind(statement)
    if (kind === 'short_var_declaration') {
      const left = statement.field('left')
      if (left !== null)
        bindGoNames(goDirectIdentifiers(left), statement.range().end.index, ordered)
      continue
    }
    if (kind === 'var_declaration') {
      for (const spec of goVarSpecs(statement)) {
        bindGoNames(goDirectIdentifiers(spec), spec.range().end.index, ordered)
      }
      continue
    }
    if (kind === 'const_declaration') {
      for (const spec of statement.children()) {
        if (nodeKind(spec) !== 'const_spec') continue
        bindGoNames(goDirectIdentifiers(spec), spec.range().end.index, ordered)
      }
      continue
    }
    if (kind === 'type_declaration') {
      for (const spec of statement.children()) {
        if (nodeKind(spec) !== 'type_spec') continue
        const name = spec.field('name')
        const text = name?.text().trim() ?? ''
        if (text.length === 0 || text === '_') continue
        bindGoNames([text], spec.range().end.index, ordered)
      }
    }
  }
}

/**
 * Returns every `var_spec`, including specs nested in a grouped `var_spec_list`.
 * @param declaration - Var declaration.
 * @returns Specs in source order.
 */
function goVarSpecs(declaration: SgNode): SgNode[] {
  const specs: SgNode[] = []
  const visit = (node: SgNode): void => {
    for (const child of node.children()) {
      const kind = nodeKind(child)
      if (kind === 'var_spec') specs.push(child)
      else if (kind === 'var_spec_list') visit(child)
    }
  }
  visit(declaration)
  return specs
}

/**
 * Converts an AST node range into a source location.
 * @param node - AST node to locate.
 * @param filePath - Workspace-prefixed source path.
 * @returns Source location for the node.
 */
function locationOf(node: SgNode, filePath: string): SourceLocation {
  const range = node.range()
  return {
    filePath,
    line: range.start.line + 1,
    column: range.start.column,
    endLine: range.end.line + 1,
    endColumn: range.end.column,
  }
}

/**
 * Extracts the preceding comment text for a node, if any.
 * @param node - The AST node.
 * @returns The comment text, or undefined.
 */
function extractComment(node: SgNode): string | undefined {
  const prev = node.prev()
  if (prev && nodeKind(prev) === 'comment') {
    return prev.text()
  }
  return undefined
}

/**
 * Computes a source location from a string offset.
 * @param filePath - Workspace-prefixed file path.
 * @param content - Source content.
 * @param index - Zero-based string offset.
 * @returns Source location for the offset.
 */
function locationFromIndex(filePath: string, content: string, index: number): SourceLocation {
  const prefix = content.slice(0, Math.max(index, 0))
  const lines = prefix.split('\n')
  return {
    filePath,
    line: lines.length,
    column: lines.at(-1)?.length ?? 0,
    endLine: undefined,
    endColumn: undefined,
  }
}

/**
 * Represents a local Go type declaration relevant to hierarchy extraction.
 */
export interface GoTypeInfo {
  readonly name: string
  readonly symbolId: string
  readonly kind: 'class' | 'interface'
  readonly line: number
  readonly interfaceEmbeds: readonly string[]
  readonly interfaceMethodIds: Readonly<Record<string, string>>
}

/**
 * Cache of expanded method sets for Go interfaces.
 * Key: interface name.
 * Value: sorted array of method names if fully known; null if unprovable / unknown / cycle.
 */
export type GoMethodSetCache = Map<string, readonly string[] | null>

/**
 * Expands and memoizes the complete method set of a Go interface, including embedded interfaces.
 * Returns null if the method set cannot be fully determined (e.g., embedded type is external, missing, non-interface, or cyclical).
 *
 * @param interfaceName - Name of the interface to expand.
 * @param typeByName - Map of local type declarations.
 * @param interfaceMethods - Map of direct interface method names.
 * @param cache - Cache of previously computed method sets.
 * @param visiting - Set of interface names currently in the recursion stack to detect cycles.
 * @param observer - Optional test observer recording work.
 * @returns Sorted array of method names, or null if unknown/unprovable.
 */
export function completeGoInterfaceMethodSet(
  interfaceName: string,
  typeByName: ReadonlyMap<string, GoTypeInfo>,
  interfaceMethods: Readonly<Record<string, readonly string[]>>,
  cache: GoMethodSetCache,
  visiting: Set<string> = new Set<string>(),
  observer?: StructuralWorkObserver,
): readonly string[] | null {
  if (cache.has(interfaceName)) {
    return cache.get(interfaceName)!
  }

  if (visiting.has(interfaceName)) {
    cache.set(interfaceName, null)
    return null
  }

  const info = typeByName.get(interfaceName)
  if (info === undefined || info.kind !== SymbolKind.Interface) {
    cache.set(interfaceName, null)
    return null
  }

  observer?.record('interface-method-set-expanded')
  visiting.add(interfaceName)

  const directMethods = interfaceMethods[interfaceName] ?? []
  const accumulated = new Set<string>(directMethods)
  let failed = false

  for (const embedded of info.interfaceEmbeds) {
    const embeddedMethods = completeGoInterfaceMethodSet(
      embedded,
      typeByName,
      interfaceMethods,
      cache,
      visiting,
      observer,
    )
    if (embeddedMethods === null) {
      failed = true
      break
    }
    for (const m of embeddedMethods) {
      accumulated.add(m)
    }
  }

  visiting.delete(interfaceName)

  if (failed) {
    cache.set(interfaceName, null)
    return null
  }

  const sortedMethods = [...accumulated].sort((a, b) => a.localeCompare(b))
  cache.set(interfaceName, sortedMethods)
  return sortedMethods
}

/** Session state key for the directory index of indexed Go files. */
const GO_PACKAGE_DIRECTORIES_KEY = 'go:package-directories'

/** Session state key for workspace-to-module directory offsets. */
export const GO_MODULE_OFFSETS_KEY = 'go:module-offsets'

/**
 * Extracts the module path from a `go.mod` file content.
 * Matches `module <path>` where `<path>` may be unquoted, double-quoted, or backtick-quoted.
 * @param content - Text content of `go.mod`.
 * @returns Unquoted module path, or undefined if not found.
 */
export function readGoModulePath(content: string): string | undefined {
  const match = content.match(/^module\s+(?:"([^"]+)"|`([^`]+)`|(\S+))/m)
  return match?.[1] ?? match?.[2] ?? match?.[3]
}

/**
 * Lists the non-test Go files that make up one package directory of a workspace.
 * The directory index is built once per run from the files already registered in the session.
 * @param session - Session that holds every analyzed file of the run.
 * @param workspace - Workspace that owns the module.
 * @param relativeDir - Package directory relative to the workspace root; empty for the root.
 * @returns Workspace-prefixed paths of the package files, in deterministic order.
 */
function goPackageFiles(
  session: IndexSession,
  workspace: string,
  relativeDir: string,
): readonly string[] {
  let directories = session.getAdapterState<Map<string, string[]>>(GO_PACKAGE_DIRECTORIES_KEY)
  if (directories === undefined) {
    directories = new Map<string, string[]>()
    for (const filePath of [...session.getAllFilePaths()].sort()) {
      const portable = toPortableGraphPath(filePath)
      if (!portable.endsWith('.go') || portable.endsWith('_test.go')) continue
      const separator = portable.lastIndexOf('/')
      const directory =
        separator === -1
          ? portable.slice(0, portable.indexOf(':') + 1)
          : portable.slice(0, separator)
      const files = directories.get(directory) ?? []
      files.push(portable)
      directories.set(directory, files)
    }
    session.setAdapterState(GO_PACKAGE_DIRECTORIES_KEY, directories)
  }
  const key = relativeDir === '' ? `${workspace}:` : `${workspace}:${relativeDir}`
  return directories.get(key) ?? []
}

/**
 * Internal parser state for Go.
 */
interface GoParserState {
  readonly kind: 'go'
  readonly typeInfos: readonly GoTypeInfo[]
  readonly methodReceivers: Record<string, Record<string, string>>
  readonly pointerReceiverMethodIds: readonly string[]
  readonly interfaceMethods: Record<string, string[]>
  /** Text of the file's `package` clause, when the clause is present. */
  readonly packageName?: string
  /** Import specs that wrote an alias other than `_` or `.`. */
  readonly explicitAliases?: readonly { readonly specifier: string; readonly alias: string }[]
}

/** Namespace name bound by one resolved Go package import. */
interface GoNamespaceBinding {
  /** Namespace name used in selectors. */
  readonly name: string
  /** Import path as written. */
  readonly specifier: string
  /** Id of the file-scope Namespace local binding, or empty when none exists. */
  readonly localBindingId: string
}

/** Symbol kinds that can own a qualified type reference. */
const GO_TYPE_CONTAINER_KINDS = new Set<SymbolKind>([
  SymbolKind.Function,
  SymbolKind.Method,
  SymbolKind.Class,
  SymbolKind.Interface,
  SymbolKind.Type,
  SymbolKind.Variable,
  SymbolKind.Property,
])

/** Receiver method mappings with pointer/value evidence retained separately. */
interface GoReceiverFacts {
  readonly methods: ReadonlyMap<string, ReadonlyMap<string, string>>
  readonly pointerMethodIds: ReadonlySet<string>
}

/**
 * Returns the canonical graph directory that owns a Go package declaration.
 * @param filePath - Canonical graph file path.
 * @returns Directory surface, including a workspace-root surface when needed.
 */
function goPackageSurface(filePath: string): string {
  const portable = toPortableGraphPath(filePath)
  const slash = portable.lastIndexOf('/')
  if (slash >= 0) return portable.slice(0, slash)
  const identity = splitWorkspaceIdentity(portable)
  return identity === null ? '.' : `${identity.workspace}:`
}

/**
 * Language adapter for Go files using tree-sitter via ast-grep.
 * Extracts functions, methods, structs, interfaces, type aliases, vars, and consts.
 */
export class GoLanguageAdapter implements LanguageAdapter {
  private readonly packageResolutionFacet: PackageResolutionFacet = {
    ecosystem: 'go',
    identity: (codeRoot, repoRoot, report) => this.getPackageIdentity(codeRoot, repoRoot, report),
    prepare: (context) => {
      // Builds the per-run directory index of indexed Go files once, after every workspace has
      // been analyzed or hydrated, so entry lookups never depend on resolution order.
      goPackageFiles(context.session, '', '')
      const offsets = new Map<string, string | undefined>()
      const canonicalRoots = new Map<string, string>()
      for (const workspace of context.workspaces) {
        const canonicalRoot = canonical(workspace.codeRoot)
        canonicalRoots.set(workspace.name, canonicalRoot)
        const result = findPackageManifest<string>(
          workspace.codeRoot,
          'go.mod',
          (c) => {
            const mod = readGoModulePath(c)
            return mod !== undefined ? { kind: 'match', value: mod } : { kind: 'skip' }
          },
          workspace.repoRoot,
        )
        const offset =
          result.match === undefined
            ? undefined
            : relative(canonical(result.match.packageRoot), canonicalRoot).replaceAll('\\', '/')
        offsets.set(workspace.name, offset)
      }
      context.session.setAdapterState(GO_MODULE_OFFSETS_KEY, offsets)
      context.session.setAdapterState('go:canonical-code-roots', canonicalRoots)
    },
    matchSpecifier: (specifier, knownPackages) =>
      this.resolvePackageFromSpecifier(specifier, [...knownPackages]),
    entrySurface: (request) => {
      const moduleRelativeDir =
        request.specifier === request.packageName
          ? ''
          : request.specifier.slice(request.packageName.length + 1)
      const offsets =
        request.session.getAdapterState<Map<string, string | undefined>>(GO_MODULE_OFFSETS_KEY)
      const canonicalRoots =
        request.session.getAdapterState<Map<string, string>>('go:canonical-code-roots')
      if (offsets === undefined && canonicalRoots === undefined) return []
      const entries: Array<{ readonly filePath: string; readonly surface: string }> = []
      const seen = new Set<string>()
      for (const workspace of request.workspaces) {
        let offset: string | undefined
        const canonicalRoot = canonicalRoots?.get(workspace)
        if (request.packageRoot !== '' && canonicalRoot !== undefined) {
          const rel = relative(request.packageRoot, canonicalRoot).replaceAll('\\', '/')
          if (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) {
            offset = rel
          }
        }
        if (offset === undefined) {
          offset = offsets?.get(workspace)
        }
        if (offset === undefined) continue
        let codeRootRelativeDir: string
        if (offset === '') {
          codeRootRelativeDir = moduleRelativeDir
        } else if (moduleRelativeDir === offset) {
          codeRootRelativeDir = ''
        } else if (moduleRelativeDir.startsWith(offset + '/')) {
          codeRootRelativeDir = moduleRelativeDir.slice(offset.length + 1)
        } else {
          continue
        }
        for (const filePath of goPackageFiles(request.session, workspace, codeRootRelativeDir)) {
          if (seen.has(filePath)) continue
          seen.add(filePath)
          entries.push({
            filePath,
            surface: goPackageSurface(filePath),
          })
        }
      }
      return entries
    },
  }

  /**
   * Package identity, specifier matching, directory preparation, and the package entry surface.
   * @returns The facet this adapter provides.
   */
  get packageResolution(): PackageResolutionFacet {
    return this.packageResolutionFacet
  }

  private readonly symbolReferenceSyntaxFacet: SymbolReferenceSyntaxFacet = {
    parse: (text) => this.parseSymbolReference(text),
    render: (symbol, ownerPath) => this.renderSymbolReference(symbol, ownerPath),
  }

  /**
   * Member reference syntax.
   * @returns The facet this adapter provides.
   */
  get symbolReferenceSyntax(): SymbolReferenceSyntaxFacet {
    return this.symbolReferenceSyntaxFacet
  }

  /**
   * Declares deterministic Go reference semantics.
   * @returns Supported reference capabilities.
   */
  capabilities(): AdapterCapabilities {
    return {
      declarations: true,
      members: true,
      publicBindings: true,
      localBindings: true,
      hierarchy: true,
      buildContext: false,
    }
  }

  /**
   * Declares deterministic Go declaration and containment semantics.
   * @returns Declaration classification and parser-authoritative policy.
   */
  declarationPolicy(): AdapterDeclarationPolicy {
    return {
      languageIds: ['go'],
      supportsLogicalDeclarationGroups: false,
      supportsPhysicalOnlyDeclarations: true,
      callableContainerKinds: GO_CALLABLE_KINDS,
      structuralFactsAreParserAuthoritative: true,
    }
  }
  /**
   * Returns the language identifiers this adapter handles.
   * @returns An array containing 'go'.
   */
  languages(): string[] {
    return ['go']
  }

  /**
   * Parses one Go dotted member spelling.
   * @param text - Human reference text.
   * @returns One owner-then-member candidate, or none.
   */
  private parseSymbolReference(text: string): ParsedSymbolReference {
    return parseDottedMemberReference(text)
  }

  /**
   * Renders a Go member with the generic dotted spelling.
   * @param symbol - Logical symbol.
   * @param ownerPath - Owner simple names.
   * @returns Generic dotted spelling.
   */
  private renderSymbolReference(
    symbol: LogicalSymbol,
    ownerPath: readonly string[],
  ): { readonly generic: string } {
    return renderDottedMemberReference(symbol, ownerPath)
  }

  /**
   * Returns the file extension to language ID mapping for Go.
   * @returns Extension-to-language map.
   */
  extensions(): Record<string, string> {
    return { '.go': 'go' }
  }

  /**
   * Analyzes a single file and extracts its symbols, imports, binding/call facts,
   * namespace, and any optional parser-specific state.
   * @param filePath - The path of the file to analyze.
   * @param content - The content of the file.
   * @param context - The adapter analyze context.
   * @returns The extracted file analysis draft.
   */
  analyzeFile(
    filePath: string,
    content: string,
    context: AdapterAnalyzeContext,
  ): FileAnalysisDraft {
    ensureLanguagesRegistered()
    const sgRoot = parse('go', content)
    // Register the parsed root in the session's parser resource scope for epoch lifecycle management.
    context.session.parserResources.register(sgRoot)
    const root = sgRoot.root()
    const symbols: SymbolNode[] = []
    const seenSymbol = new Set<string>()

    const addSymbol = (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ): void => {
      if (!selectionNode) return
      const line = node.range().start.line + 1
      const col = node.range().start.column
      const key = `${kind}:${name}:${line}:${col}`
      if (seenSymbol.has(key)) return
      try {
        const symbol = createSymbolNode({
          name,
          kind,
          filePath,
          line,
          column: node.range().start.column,
          endLine: node.range().end.line + 1,
          endColumn: node.range().end.column,
          selectionRange: {
            startLine: selectionNode.range().start.line + 1,
            startColumn: selectionNode.range().start.column,
            endLine: selectionNode.range().end.line + 1,
            endColumn: selectionNode.range().end.column,
          },
          comment,
        })
        seenSymbol.add(key)
        symbols.push(symbol)
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
      }
    }

    for (const child of root.children()) {
      const kind = nodeKind(child)

      switch (kind) {
        case 'function_declaration': {
          const name = child.field('name')?.text()
          if (name)
            addSymbol(name, SymbolKind.Function, child, child.field('name'), extractComment(child))
          break
        }
        case 'method_declaration': {
          const name = child.field('name')?.text()
          if (name)
            addSymbol(name, SymbolKind.Method, child, child.field('name'), extractComment(child))
          break
        }
        case 'type_declaration': {
          this.extractTypeDeclaration(child, filePath, addSymbol)
          break
        }
        case 'var_declaration': {
          this.extractVarOrConst(child, filePath, SymbolKind.Variable, addSymbol)
          break
        }
        case 'const_declaration': {
          this.extractVarOrConst(child, filePath, SymbolKind.Variable, addSymbol)
          break
        }
      }
    }

    const observer = getStructuralWorkObserver(this)
    const declarationIndex = createDeclarationSymbolIndex(symbols, observer)
    const callableIndex = createCallableContainmentIndex(
      symbols,
      { callableKinds: GO_CALLABLE_KINDS },
      observer,
    )
    const lexicalIndex = createGoLexicalBindingIndex(observer)

    let packageName: string | undefined
    for (const child of root.children()) {
      if (nodeKind(child) !== 'package_clause') continue
      packageName = child
        .children()
        .find((item) => nodeKind(item) === 'package_identifier')
        ?.text()
      break
    }

    const { imports, explicitAliases } = this.extractImportedNamesFromData(content, root)
    const bindingFacts = this.extractBindingFactsFromData(root, filePath, content, symbols, imports)
    const callFacts = this.extractCallFactsFromData(
      root,
      filePath,
      content,
      symbols,
      callableIndex,
      lexicalIndex,
    )
    const typeContainment = createCallableContainmentIndex(
      symbols,
      { callableKinds: GO_TYPE_CONTAINER_KINDS },
      observer,
    )
    const qualifiedReferenceFacts = this.extractQualifiedReferences(
      root,
      filePath,
      symbols,
      lexicalIndex,
      typeContainment,
    )

    const typeInfos = this.collectTypeInfo(root, filePath, symbols, declarationIndex, observer)
    const receiverFacts = this.collectMethodReceivers(
      root,
      content,
      filePath,
      symbols,
      declarationIndex,
      observer,
    )
    const methodReceivers = receiverFacts.methods
    const serializedMethodReceivers: Record<string, Record<string, string>> = {}
    for (const [receiver, methods] of methodReceivers.entries()) {
      serializedMethodReceivers[receiver] = {}
      for (const [mName, mId] of methods.entries()) {
        serializedMethodReceivers[receiver][mName] = mId
      }
    }
    const interfaceMethods: Record<string, string[]> = {}
    for (const info of typeInfos) {
      if (info.kind === 'interface') {
        interfaceMethods[info.name] = Object.keys(info.interfaceMethodIds)
      }
    }

    const referenceFacts = this.buildReferenceFacts(
      context.workspaceName,
      filePath,
      symbols,
      imports,
      typeInfos,
      methodReceivers,
      interfaceMethods,
    )
    const ownerByMemberId = new Map<string, string>()
    const typeByName = new Map(typeInfos.map((item) => [item.name, item]))
    for (const [receiver, methods] of methodReceivers) {
      const owner = typeByName.get(receiver)
      if (owner === undefined) continue
      for (const methodId of methods.values()) ownerByMemberId.set(methodId, owner.symbolId)
    }
    const interfaceSignatureIds = new Set<string>()
    for (const info of typeInfos) {
      for (const methodId of Object.values(info.interfaceMethodIds)) {
        ownerByMemberId.set(methodId, info.symbolId)
        interfaceSignatureIds.add(methodId)
      }
    }
    return {
      language: 'go',
      symbols: withEnclosingTypeParents(withOwnerParents(symbols, ownerByMemberId)),
      imports,
      bindingFacts,
      callFacts,
      qualifiedReferenceFacts,
      referenceFacts,
      parserState: {
        kind: 'go',
        typeInfos,
        methodReceivers: serializedMethodReceivers,
        pointerReceiverMethodIds: [...receiverFacts.pointerMethodIds].sort(),
        interfaceMethods,
        ...(packageName !== undefined ? { packageName } : {}),
        explicitAliases,
      },
    }
  }

  /**
   * Builds conservative Go package declaration and import facts.
   * @param workspace - Owning workspace.
   * @param filePath - Analyzed source path.
   * @param symbols - Extracted declarations.
   * @param imports - Extracted static imports.
   * @param typeInfos - Syntax-proven local named types and embeddings.
   * @param methodReceivers - Receiver type to declared-method mappings.
   * @param interfaceMethods - Interface names to required method names.
   * @returns Additive reference facts.
   */
  private buildReferenceFacts(
    workspace: string,
    filePath: string,
    symbols: readonly SymbolNode[],
    imports: readonly ImportDeclaration[],
    typeInfos: readonly GoTypeInfo[],
    methodReceivers: ReadonlyMap<string, ReadonlyMap<string, string>>,
    interfaceMethods: Readonly<Record<string, readonly string[]>>,
  ): ReferenceFacts {
    const surface = goPackageSurface(filePath)
    const typeByName = new Map(typeInfos.map((item) => [item.name, item]))
    const ownerByMemberId = new Map<string, string>()
    for (const [receiver, methods] of methodReceivers) {
      const owner = typeByName.get(receiver)
      if (!owner) continue
      for (const methodId of methods.values()) ownerByMemberId.set(methodId, owner.symbolId)
    }
    const interfaceSignatureIds = new Set<string>()
    for (const info of typeInfos) {
      for (const methodId of Object.values(info.interfaceMethodIds)) {
        ownerByMemberId.set(methodId, info.symbolId)
        interfaceSignatureIds.add(methodId)
      }
    }

    // Struct fields are identified through their declaring struct, so equal field names in
    // different structs remain distinct logical members.
    for (const symbol of withEnclosingTypeParents(symbols)) {
      if (symbol.kind === SymbolKind.Property && symbol.parentId !== undefined) {
        ownerByMemberId.set(symbol.id, symbol.parentId)
      }
    }

    const symbolCountByKey = new Map<string, number>()
    for (const symbol of symbols) {
      const ownerId = ownerByMemberId.get(symbol.id)
      const space =
        symbol.kind === SymbolKind.Class ||
        symbol.kind === SymbolKind.Interface ||
        symbol.kind === SymbolKind.Type
          ? SymbolSpace.Type
          : SymbolSpace.Value
      const key = `${surface}:${ownerId ?? ''}:${space}:${symbol.name}`
      symbolCountByKey.set(key, (symbolCountByKey.get(key) ?? 0) + 1)
    }

    const logicalFacts = buildLogicalDeclarationFacts({
      workspace,
      declarations: symbols.map((symbol) => {
        const ownerId = ownerByMemberId.get(symbol.id)
        const space =
          symbol.kind === SymbolKind.Class ||
          symbol.kind === SymbolKind.Interface ||
          symbol.kind === SymbolKind.Type
            ? SymbolSpace.Type
            : SymbolSpace.Value
        if (
          symbol.kind === SymbolKind.Variable &&
          ownerId === undefined &&
          !/^\p{Lu}/u.test(symbol.name)
        ) {
          // Unexported package-level state is not part of the package's logical surface.
          return createPhysicalOnlyDeclarationDescriptor({ symbol, reason: 'module-state' })
        }
        const key = `${surface}:${ownerId ?? ''}:${space}:${symbol.name}`
        if ((symbolCountByKey.get(key) ?? 0) > 1) {
          return createPhysicalOnlyDeclarationDescriptor({
            symbol,
            reason: 'conflicting-declaration',
          })
        }
        return createAdapterDeclarationDescriptor({
          symbol,
          surface,
          space,
          ownerSymbolId: ownerId,
          requiresOwner: symbol.kind === SymbolKind.Method || symbol.kind === SymbolKind.Property,
          groupKey: symbol.id,
          memberSemantics:
            symbol.kind === SymbolKind.Method
              ? interfaceSignatureIds.has(symbol.id)
                ? { kind: MemberKind.Signature }
                : { kind: MemberKind.Method, dispatch: MemberDispatch.Instance }
              : symbol.kind === SymbolKind.Property
                ? { kind: MemberKind.Field, dispatch: MemberDispatch.Instance }
                : undefined,
        })
      }),
    })
    const hierarchyDescriptors: AdapterHierarchyDescriptor[] = []
    for (const child of typeInfos) {
      child.interfaceEmbeds.forEach((name, precedence) => {
        const parent = typeByName.get(name)
        if (parent?.kind === SymbolKind.Interface) {
          hierarchyDescriptors.push({
            childSymbolId: child.symbolId,
            parentSymbolId: parent.symbolId,
            kind: 'extends',
            precedence,
          })
        }
      })
      if (child.kind !== SymbolKind.Class) continue
      const methods = methodReceivers.get(child.name)
      if (!methods) continue
      for (const contract of typeInfos) {
        if (contract.kind !== SymbolKind.Interface) continue
        const required = interfaceMethods[contract.name] ?? []
        if (required.length === 0 || !required.every((name) => methods.has(name))) continue
        hierarchyDescriptors.push({
          childSymbolId: child.symbolId,
          parentSymbolId: contract.symbolId,
          kind: 'implements',
          precedence: 0,
        })
      }
    }
    const hierarchyFacts = buildHierarchyReferenceFacts({
      hierarchy: hierarchyDescriptors,
      logicalBySymbolId: logicalFacts.logicalBySymbolId,
    })
    const publicBindings = symbols
      .filter((symbol) => !ownerByMemberId.has(symbol.id) && /^\p{Lu}/u.test(symbol.name))
      .map((symbol) =>
        createPublicBinding({
          surface,
          exportedName: symbol.name,
          space:
            symbol.kind === SymbolKind.Class ||
            symbol.kind === SymbolKind.Interface ||
            symbol.kind === SymbolKind.Type
              ? SymbolSpace.Type
              : SymbolSpace.Value,
          targetId: logicalFacts.logicalBySymbolId.get(symbol.id)?.id,
        }),
      )
    const localBindings = imports
      .filter((item) => item.localName.length > 0 && item.kind !== ImportDeclarationKind.Blank)
      .map((item) =>
        createLocalBinding({
          filePath,
          scopeId: 'file',
          localName: item.localName,
          space: SymbolSpace.Namespace,
          targetId: undefined,
          range: item.range ?? WHOLE_FILE_START,
        }),
      )
    return {
      declarations: logicalFacts.declarations,
      logicalSymbols: logicalFacts.retainedLogicalSymbols,
      diagnostics: logicalFacts.diagnostics,
      publicBindings,
      localBindings,
      hierarchy: hierarchyFacts.hierarchy,
      steps: hierarchyFacts.steps,
      capabilities: this.capabilities(),
    }
  }

  /**
   * Resolves raw imports extracted in Pass 1 into symbol mappings and file dependencies.
   * @param analysis - The file analysis.
   * @param context - The import resolution context.
   * @returns The resolved imports.
   */
  resolveImports(analysis: FileAnalysis, context: ImportResolutionContext): ResolvedImports {
    const importMap = new Map<string, string>()
    const fileImports: string[] = []
    const diagnostics: ImportDiagnostic[] = []
    const { qualifiedNames } = context

    for (const imp of analysis.imports) {
      // Blank and side-effect imports bind no name but still depend on the package.
      if (
        imp.kind === ImportDeclarationKind.Dynamic ||
        imp.kind === ImportDeclarationKind.Require
      ) {
        continue
      }

      const qualifiedId = isFileOnlyImport(imp) ? undefined : qualifiedNames.get(imp.specifier)
      if (qualifiedId) {
        importMap.set(imp.localName, qualifiedId)
        continue
      }

      // A Go import names a package directory, not a symbol. It depends on the non-test files of
      // that directory inside the workspace whose `go.mod` module owns the specifier.
      const entries = context.packageEntryFiles(imp.specifier)
      if (entries.status === 'unresolved') {
        diagnostics.push({
          filePath: analysis.filePath,
          specifier: imp.specifier,
          reason: entries.reason,
        })
        continue
      }
      for (const entry of entries.entries) fileImports.push(entry.filePath)
    }

    const steps: ResolutionStep[] = []
    const seenSteps = new Set<string>()
    const qualifiedTargets = new Map<string, string>()
    const namespaces = this.goNamespaceBindings(analysis, context)
    for (const fact of analysis.qualifiedReferenceFacts ?? []) {
      const namespace = namespaces.get(fact.qualifier)
      if (namespace === undefined) continue
      if (!/^\p{Lu}/u.test(fact.name)) continue
      const resolved = context.resolvePackageExport({
        specifier: namespace.specifier,
        exportedName: fact.name,
        spaces:
          fact.kind === QualifiedReferenceKind.Call ? [SymbolSpace.Value] : [SymbolSpace.Type],
        fromFile: analysis.filePath,
        localBindingId: namespace.localBindingId,
      })
      if (resolved.status !== 'resolved') continue
      qualifiedTargets.set(qualifiedReferenceKey(fact), resolved.targetSymbolId)
      if (namespace.localBindingId === '') continue
      const stepKey = `${resolved.step.fromId}|${resolved.step.toId}|${resolved.step.kind}`
      if (seenSteps.has(stepKey)) continue
      seenSteps.add(stepKey)
      steps.push(resolved.step)
    }

    return {
      importMap,
      fileImports: [...new Set(fileImports)],
      steps,
      diagnostics,
      qualifiedTargets,
    }
  }

  /**
   * Builds relations between symbols or files from the analyzed facts and resolved imports.
   * @param analysis - The file analysis.
   * @param context - The relation build context.
   * @returns The build relations.
   */
  buildRelations(analysis: FileAnalysis, context: RelationBuildContext): Relation[] {
    const observer = getStructuralWorkObserver(this)
    const relations: Relation[] = []

    for (const symbol of analysis.symbols) {
      relations.push(
        createRelation({
          source: analysis.filePath,
          target: symbol.id,
          type: RelationType.Defines,
        }),
      )
    }

    const seen = new Set<string>()
    const hierarchy = analysis.parserState as GoParserState | undefined
    if (!hierarchy) {
      this.appendQualifiedRelations(analysis, context, relations, seen)
      return relations
    }

    const typeInfos = hierarchy.typeInfos ?? []
    const typeByName = new Map<string, GoTypeInfo>(typeInfos.map((info) => [info.name, info]))
    const methodReceivers = hierarchy.methodReceivers ?? {}
    const interfaceMethods = hierarchy.interfaceMethods ?? {}

    for (const info of typeInfos) {
      if (info.kind === SymbolKind.Interface) {
        for (const [precedence, embedded] of info.interfaceEmbeds.entries()) {
          const target = typeByName.get(embedded)
          if (!target || target.kind !== SymbolKind.Interface) continue
          const key = `${info.symbolId}:${RelationType.Extends}:${target.symbolId}`
          if (seen.has(key)) continue
          seen.add(key)
          relations.push(
            createRelation({
              source: info.symbolId,
              target: target.symbolId,
              type: RelationType.Extends,
              metadata: { precedence },
            }),
          )
        }
      }
    }

    const interfaces = typeInfos.filter((info) => info.kind === SymbolKind.Interface)
    const structs = typeInfos.filter((info) => info.kind === SymbolKind.Class)

    const methodSetCache: GoMethodSetCache = new Map()

    for (const structInfo of structs) {
      const receiverMethods = methodReceivers[structInfo.name] ?? {}
      for (const iface of interfaces) {
        const ifaceMethods = completeGoInterfaceMethodSet(
          iface.name,
          typeByName,
          interfaceMethods,
          methodSetCache,
          new Set(),
          observer,
        )
        if (ifaceMethods === null || ifaceMethods.length === 0) continue
        const implementsAll = ifaceMethods.every((methodName) => methodName in receiverMethods)
        if (!implementsAll) continue

        const implementsKey = `${structInfo.symbolId}:${RelationType.Implements}:${iface.symbolId}`
        if (!seen.has(implementsKey)) {
          seen.add(implementsKey)
          relations.push(
            createRelation({
              source: structInfo.symbolId,
              target: iface.symbolId,
              type: RelationType.Implements,
              metadata: { precedence: 0 },
            }),
          )
        }
      }
    }

    // Only a bare call can reach a package-level callable by name. A selector call
    // (`value.Name()`) has a receiver whose static type is unknown here, so it is never
    // matched to a same-named method or function.
    const packageCallablesByName = new Map<string, string>()
    for (const s of analysis.symbols) {
      if (
        s.parentId === undefined &&
        (s.kind === SymbolKind.Function ||
          s.kind === SymbolKind.Variable ||
          s.kind === SymbolKind.Class)
      ) {
        packageCallablesByName.set(s.name, s.id)
      }
    }

    for (const call of analysis.callFacts) {
      if (call.callerSymbolId) {
        const calleeId =
          context?.resolvedImports?.importMap?.get(call.name) ??
          (call.form === CallForm.Free ? packageCallablesByName.get(call.name) : undefined)
        if (calleeId) {
          const key = `${call.callerSymbolId}:${RelationType.Calls}:${calleeId}`
          if (!seen.has(key)) {
            seen.add(key)
            relations.push(
              createRelation({
                source: call.callerSymbolId,
                target: calleeId,
                type: RelationType.Calls,
              }),
            )
          }
        }
      }
    }

    this.appendQualifiedRelations(analysis, context, relations, seen)
    return relations
  }

  /**
   * Adds CALLS, CONSTRUCTS, and USES_TYPE relations for resolved qualified references.
   * @param analysis - File analysis that emitted the facts.
   * @param context - Relation build context carrying resolved targets.
   * @param relations - Relation list to append to.
   * @param seen - Dedup keys already emitted for this file.
   */
  private appendQualifiedRelations(
    analysis: FileAnalysis,
    context: RelationBuildContext,
    relations: Relation[],
    seen: Set<string>,
  ): void {
    for (const fact of analysis.qualifiedReferenceFacts ?? []) {
      const target = context.resolvedImports.qualifiedTargets?.get(qualifiedReferenceKey(fact))
      if (target === undefined || fact.sourceSymbolId === undefined) continue
      const type =
        fact.kind === QualifiedReferenceKind.Call
          ? RelationType.Calls
          : fact.kind === QualifiedReferenceKind.Construct
            ? RelationType.Constructs
            : RelationType.UsesType
      const key = `${fact.sourceSymbolId}:${type}:${target}`
      if (seen.has(key)) continue
      seen.add(key)
      relations.push(createRelation({ source: fact.sourceSymbolId, target, type }))
    }
  }

  /**
   * Binds each resolved package import to the namespace name selectors use.
   * The step anchor is the file-scope Namespace binding of this import (its alias or last
   * path segment), not a binding that merely shares the chosen namespace name.
   * @param analysis - File whose imports are bound.
   * @param context - Import resolution context.
   * @returns Namespace name to binding. A name produced by two imports is omitted.
   */
  private goNamespaceBindings(
    analysis: FileAnalysis,
    context: ImportResolutionContext,
  ): ReadonlyMap<string, GoNamespaceBinding> {
    const state = analysis.parserState
    const aliases =
      state?.kind === 'go' ? ((state as unknown as GoParserState).explicitAliases ?? []) : []
    const produced = new Map<string, GoNamespaceBinding>()
    const ambiguous = new Set<string>()
    for (const imp of analysis.imports) {
      if (
        imp.kind === ImportDeclarationKind.Blank ||
        imp.kind === ImportDeclarationKind.Namespace ||
        imp.kind === ImportDeclarationKind.SideEffect ||
        imp.kind === ImportDeclarationKind.Dynamic ||
        imp.kind === ImportDeclarationKind.Require
      ) {
        continue
      }
      const entries = context.packageEntryFiles(imp.specifier)
      if (entries.status !== 'resolved') continue
      const explicit = aliases.some(
        (alias) => alias.specifier === imp.specifier && alias.alias === imp.localName,
      )
      const name = explicit
        ? imp.localName
        : (this.declaredPackageName(entries.entries, context.session) ?? imp.originalName)
      if (ambiguous.has(name) || produced.has(name)) {
        produced.delete(name)
        ambiguous.add(name)
        continue
      }
      const local = analysis.referenceFacts?.localBindings.find(
        (binding) =>
          binding.localName === imp.localName &&
          binding.space === SymbolSpace.Namespace &&
          binding.scopeId === 'file' &&
          (imp.range === undefined ||
            (binding.range.startLine === imp.range.startLine &&
              binding.range.startColumn === imp.range.startColumn)),
      )
      produced.set(name, {
        name,
        specifier: imp.specifier,
        localBindingId: local?.id ?? '',
      })
    }
    return produced
  }

  /**
   * Reads the package clause recorded for every entry, when they all agree.
   * @param entries - Indexed files of the imported package.
   * @param session - Session holding Pass 1 analyses.
   * @returns The shared declared package name, or undefined when it cannot be proven.
   */
  private declaredPackageName(
    entries: readonly PackageEntry[],
    session: IndexSession,
  ): string | undefined {
    if (entries.length === 0) return undefined
    let agreed: string | undefined
    for (const entry of entries) {
      const state = session.getAnalysis(entry.filePath)?.parserState
      if (state?.kind !== 'go') return undefined
      const packageName = (state as unknown as GoParserState).packageName
      if (packageName === undefined) return undefined
      if (agreed === undefined) agreed = packageName
      else if (agreed !== packageName) return undefined
    }
    return agreed
  }

  /**
   * Records `qualifier.name` references that may name an imported package.
   * Every kind uses the widened declaration index, so a package-level initializer
   * names its variable. A shadowed qualifier emits no fact.
   * @param root - Parsed file root.
   * @param filePath - Workspace-prefixed file path.
   * @param _symbols - Declarations extracted from the file.
   * @param lexicals - Lexical binding index for shadow checks.
   * @param typeContainers - Innermost declaration containment for every qualified fact.
   * @returns Facts ordered by source position.
   */
  private extractQualifiedReferences(
    root: SgNode,
    filePath: string,
    _symbols: readonly SymbolNode[],
    lexicals: GoLexicalBindingIndex,
    typeContainers: CallableContainmentIndex,
  ): QualifiedReferenceFact[] {
    const facts: QualifiedReferenceFact[] = []
    const consumed = new Set<number>()
    const visit = (node: SgNode): void => {
      const kind = nodeKind(node)
      if (kind === 'call_expression') {
        const selector = this.callSelector(node.field('function'))
        if (selector) {
          const operand = selector.field('operand')
          const field = selector.field('field')
          if (operand && nodeKind(operand) === 'identifier' && field) {
            const qualifier = operand.text()
            const name = field.text()
            if (
              qualifier.length > 0 &&
              name.length > 0 &&
              !isGoShadowedByEnclosingScope(node, qualifier, lexicals)
            ) {
              facts.push(
                this.qualifiedFact(
                  filePath,
                  qualifier,
                  name,
                  QualifiedReferenceKind.Call,
                  node,
                  typeContainers,
                ),
              )
            }
          }
        }
      } else if (kind === 'composite_literal') {
        const typeNode = node.field('type')
        const qualified = typeNode ? this.qualifiedTypeNode(typeNode) : undefined
        if (qualified) {
          const qualifier = qualified.field('package')?.text() ?? ''
          const name = qualified.field('name')?.text() ?? ''
          consumed.add(qualified.range().start.index)
          if (
            qualifier.length > 0 &&
            name.length > 0 &&
            !isGoShadowedByEnclosingScope(node, qualifier, lexicals)
          ) {
            facts.push(
              this.qualifiedFact(
                filePath,
                qualifier,
                name,
                QualifiedReferenceKind.Construct,
                node,
                typeContainers,
              ),
            )
          }
        }
      } else if (kind === 'qualified_type' && !consumed.has(node.range().start.index)) {
        const qualifier = node.field('package')?.text() ?? ''
        const name = node.field('name')?.text() ?? ''
        if (
          qualifier.length > 0 &&
          name.length > 0 &&
          !isGoShadowedByEnclosingScope(node, qualifier, lexicals)
        ) {
          facts.push(
            this.qualifiedFact(
              filePath,
              qualifier,
              name,
              QualifiedReferenceKind.Type,
              node,
              typeContainers,
            ),
          )
        }
      }
      for (const child of node.children()) visit(child)
    }
    visit(root)
    facts.sort(
      (left, right) =>
        left.location.line - right.location.line || left.location.column - right.location.column,
    )
    return facts
  }

  /**
   * Returns the package selector a call invokes, unwrapping one instantiation.
   * Tree-sitter-go parses `pkg.Fn[T]()` as a call whose function is an `index_expression`.
   * @param functionNode - Function operand of a call, when present.
   * @returns The selector, or undefined when the callee is not `qualifier.name`.
   */
  private callSelector(functionNode: SgNode | null): SgNode | undefined {
    if (!functionNode) return undefined
    if (nodeKind(functionNode) === 'selector_expression') return functionNode
    if (nodeKind(functionNode) === 'index_expression') {
      const operand = functionNode.field('operand')
      if (operand && nodeKind(operand) === 'selector_expression') return operand
    }
    return undefined
  }

  /**
   * Returns the qualified type a composite literal constructs, when it has one.
   * @param typeNode - Type field of a composite literal.
   * @returns The qualified type node, or undefined.
   */
  private qualifiedTypeNode(typeNode: SgNode): SgNode | undefined {
    if (nodeKind(typeNode) === 'qualified_type') return typeNode
    if (nodeKind(typeNode) === 'generic_type') {
      const inner = typeNode.field('type')
      if (inner && nodeKind(inner) === 'qualified_type') return inner
    }
    return undefined
  }

  /**
   * Builds one qualified reference fact.
   * @param filePath - Workspace-prefixed file path.
   * @param qualifier - Identifier before the dot.
   * @param name - Identifier after the dot.
   * @param kind - Position of the reference.
   * @param node - Node whose range locates the reference and its source symbol.
   * @param containers - Containment index used for `sourceSymbolId`.
   * @returns The fact.
   */
  private qualifiedFact(
    filePath: string,
    qualifier: string,
    name: string,
    kind: QualifiedReferenceKind,
    node: SgNode,
    containers: CallableContainmentIndex,
  ): QualifiedReferenceFact {
    const location = locationOf(node, filePath)
    return {
      filePath,
      qualifier,
      name,
      kind,
      sourceSymbolId: containers.find({ line: location.line, column: location.column })?.id,
      location,
    }
  }

  /**
   * Collects Go type declarations from AST.
   * @param root - The root SgNode of the parsed Go AST.
   * @param filePath - The path of the Go file.
   * @param symbols - Extracted symbol nodes.
   * @param declarationIndex - Optional declaration index for exact symbol lookup.
   * @param observer - Optional test observer recording structural work.
   * @returns Array of type info objects.
   */
  private collectTypeInfo(
    root: SgNode,
    filePath: string,
    symbols: readonly SymbolNode[],
    declarationIndex?: DeclarationSymbolIndex,
    observer?: StructuralWorkObserver,
  ): GoTypeInfo[] {
    const infos: GoTypeInfo[] = []

    for (const child of root.children()) {
      if (nodeKind(child) !== 'type_declaration') continue
      for (const spec of child.children()) {
        if (nodeKind(spec) !== 'type_spec') continue
        const nameNode = spec.field('name')
        const name = nameNode?.text()
        const typeNode = spec.field('type')
        if (!name || !typeNode) continue
        const typeKind = nodeKind(typeNode)
        const line = spec.range().start.line + 1
        const column = spec.range().start.column

        if (typeKind === 'struct_type') {
          const ownerSymbol = declarationIndex
            ? declarationIndex.find(SymbolKind.Class, name, line, column)
            : symbols.find(
                (symbol) =>
                  symbol.filePath === filePath &&
                  symbol.kind === SymbolKind.Class &&
                  symbol.name === name &&
                  symbol.line === line,
              )
          if (ownerSymbol) {
            infos.push({
              name,
              symbolId: ownerSymbol.id,
              kind: 'class',
              line,
              interfaceEmbeds: [],
              interfaceMethodIds: {},
            })
          }
        } else if (typeKind === 'interface_type') {
          const ownerSymbol = declarationIndex
            ? declarationIndex.find(SymbolKind.Interface, name, line, column)
            : symbols.find(
                (symbol) =>
                  symbol.filePath === filePath &&
                  symbol.kind === SymbolKind.Interface &&
                  symbol.name === name &&
                  symbol.line === line,
              )
          if (ownerSymbol) {
            const interfaceEmbeds: string[] = []
            const interfaceMethodIds: Record<string, string> = {}

            for (const elem of typeNode.children()) {
              const elemKind = nodeKind(elem)
              if (elemKind === 'type_elem' || elemKind === 'method_elem') {
                observer?.record('owner-member-node-visited')
              }
              if (elemKind === 'type_elem') {
                const typeIdent =
                  elem
                    .children()
                    .find((sub) => nodeKind(sub) === 'type_identifier')
                    ?.text() ?? elem.text().trim()
                // A package-qualified embed is kept: its methods are unknown, so it blocks IMPLEMENTS.
                if (/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(typeIdent)) {
                  interfaceEmbeds.push(typeIdent)
                }
              } else if (elemKind === 'method_elem') {
                const methodName = elem.field('name')?.text()
                if (methodName) {
                  const mLine = elem.range().start.line + 1
                  const mCol = elem.range().start.column
                  const methodSymbol = declarationIndex
                    ? declarationIndex.find(SymbolKind.Method, methodName, mLine, mCol)
                    : symbols.find(
                        (s) =>
                          s.kind === SymbolKind.Method &&
                          s.name === methodName &&
                          containsSymbolRange(ownerSymbol, s),
                      )
                  if (methodSymbol) {
                    interfaceMethodIds[methodName] = methodSymbol.id
                  }
                }
              }
            }

            infos.push({
              name,
              symbolId: ownerSymbol.id,
              kind: 'interface',
              line,
              interfaceEmbeds,
              interfaceMethodIds,
            })
          }
        }
      }
    }

    return infos
  }

  /**
   * Collects method receiver mappings from AST nodes.
   * @param root - The root SgNode of the parsed Go AST.
   * @param content - Source file content.
   * @param filePath - The path of the Go file.
   * @param symbols - Extracted symbol nodes.
   * @param declarationIndex - Optional declaration index for exact symbol lookup.
   * @param observer - Optional test observer recording structural work.
   * @returns Receiver mappings and pointer receiver method identities.
   */
  private collectMethodReceivers(
    root: SgNode,
    content: string,
    filePath: string,
    symbols: SymbolNode[],
    declarationIndex?: DeclarationSymbolIndex,
    observer?: StructuralWorkObserver,
  ): GoReceiverFacts {
    const methods = new Map<string, Map<string, string>>()
    const pointerMethodIds = new Set<string>()

    for (const child of root.children()) {
      if (nodeKind(child) !== 'method_declaration') continue
      observer?.record('owner-member-node-visited')
      const nameNode = child.field('name')
      const methodName = nameNode?.text()
      const receiverList = child.field('receiver')
      if (!methodName || !receiverList) continue

      let receiverName: string | undefined
      let isPointer = false

      for (const param of receiverList.children()) {
        if (nodeKind(param) === 'parameter_declaration') {
          const typeNode = param.field('type')
          if (typeNode) {
            const rawText = typeNode.text().trim()
            if (rawText.startsWith('*')) {
              isPointer = true
              receiverName = rawText.slice(1).trim()
            } else if (nodeKind(typeNode) === 'pointer_type') {
              isPointer = true
              receiverName = typeNode.text().replace(/^\*/, '').trim()
            } else {
              receiverName = rawText
            }
          }
        }
      }

      if (!receiverName) continue
      const line = child.range().start.line + 1
      const column = child.range().start.column
      const methodSymbol = declarationIndex
        ? declarationIndex.find(SymbolKind.Method, methodName, line, column)
        : symbols.find(
            (symbol) =>
              symbol.filePath === filePath &&
              symbol.kind === SymbolKind.Method &&
              symbol.name === methodName &&
              symbol.line === line,
          )
      const methodId = methodSymbol?.id
      if (!methodId) continue
      if (isPointer) pointerMethodIds.add(methodId)
      const receiverMethods = methods.get(receiverName) ?? new Map<string, string>()
      receiverMethods.set(methodName, methodId)
      methods.set(receiverName, receiverMethods)
    }

    return { methods, pointerMethodIds }
  }

  /**
   * Extracts imported package names from AST.
   * @param _content - Source file content.
   * @param root - AST grep root node.
   * @returns Import declarations and explicit aliases.
   */
  private extractImportedNamesFromData(
    _content: string,
    root: SgNode,
  ): {
    readonly imports: ImportDeclaration[]
    readonly explicitAliases: { readonly specifier: string; readonly alias: string }[]
  } {
    const results: ImportDeclaration[] = []
    const explicitAliases: { readonly specifier: string; readonly alias: string }[] = []

    for (const child of root.children()) {
      if (nodeKind(child) !== 'import_declaration') continue

      for (const specListChild of child.children()) {
        if (nodeKind(specListChild) === 'import_spec_list') {
          for (const spec of specListChild.children()) {
            if (nodeKind(spec) === 'import_spec') {
              this.extractGoImportSpec(spec, results, explicitAliases)
            }
          }
        } else if (nodeKind(specListChild) === 'import_spec') {
          this.extractGoImportSpec(specListChild, results, explicitAliases)
        }
      }
    }

    return { imports: results, explicitAliases }
  }

  /**
   * Extracts details from a single Go import spec node.
   * @param spec - The import spec AST node.
   * @param results - Array to accumulate import declarations.
   * @param explicitAliases - Aliases other than `_` and `.`.
   */
  private extractGoImportSpec(
    spec: SgNode,
    results: ImportDeclaration[],
    explicitAliases: { readonly specifier: string; readonly alias: string }[],
  ): void {
    let alias: string | undefined
    let pathLiteral: string | undefined

    for (const specChild of spec.children()) {
      const specChildKind = nodeKind(specChild)
      if (specChildKind === 'package_identifier') {
        alias = specChild.text()
      } else if (specChildKind === 'dot') {
        alias = '.'
      } else if (specChildKind === 'blank_identifier') {
        alias = '_'
      } else if (specChildKind === 'interpreted_string_literal') {
        pathLiteral = specChild.text().replace(/^"|"$/g, '')
      } else if (specChildKind === 'raw_string_literal') {
        pathLiteral = specChild.text().replace(/^`|`$/g, '')
      }
    }

    if (!pathLiteral) return

    if (alias !== undefined && alias !== '_' && alias !== '.') {
      explicitAliases.push({ specifier: pathLiteral, alias })
    }

    const lastSegment = pathLiteral.split('/').pop() ?? pathLiteral
    const isBlank = alias === '_'
    const isDot = alias === '.'
    results.push({
      originalName: lastSegment,
      localName: isBlank ? '' : (alias ?? lastSegment),
      specifier: pathLiteral,
      isRelative: false,
      kind: isBlank
        ? ImportDeclarationKind.Blank
        : isDot
          ? ImportDeclarationKind.Namespace
          : ImportDeclarationKind.Named,
    })
  }

  /**
   * Extracts binding facts from Go AST.
   * @param root - The root SgNode of the parsed Go AST.
   * @param filePath - The path of the Go file.
   * @param content - Source file content.
   * @param _symbols - Extracted symbol nodes.
   * @param imports - Extracted import declarations.
   * @returns Array of binding facts.
   */
  private extractBindingFactsFromData(
    root: SgNode,
    filePath: string,
    content: string,
    _symbols: SymbolNode[],
    imports: ImportDeclaration[],
  ): BindingFact[] {
    const facts: BindingFact[] = []
    const seen = new Set<string>()

    const addFact = (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      index: number,
    ): void => {
      const location = locationFromIndex(filePath, content, index)
      const key = `${name}:${sourceKind}:${targetName ?? ''}:${location.line}:${location.column}`
      if (seen.has(key)) return
      seen.add(key)
      facts.push({
        name,
        filePath,
        scopeId: filePath,
        sourceKind,
        location,
        targetName,
        targetSymbolId: undefined,
        targetFilePath: undefined,
        metadata: undefined,
      })
    }

    for (const declaration of imports) {
      if (declaration.localName.length === 0) continue
      addFact(declaration.localName, BindingSourceKind.ImportedType, declaration.originalName, 0)
    }

    const findTypeIdentifiers = (node: SgNode): SgNode[] => {
      const result: SgNode[] = []
      const walk = (n: SgNode): void => {
        if (nodeKind(n) === 'type_identifier') {
          result.push(n)
        }
        for (const child of n.children()) {
          walk(child)
        }
      }
      walk(node)
      return result
    }

    const walkBindings = (node: SgNode): void => {
      const kind = nodeKind(node)
      if (kind === 'parameter_declaration') {
        const typeNode = node.field('type')
        if (typeNode) {
          for (const typeId of findTypeIdentifiers(typeNode)) {
            const targetName = typeId.text()
            if (/^[A-Z][A-Za-z0-9_]*$/.test(targetName)) {
              addFact(
                targetName,
                BindingSourceKind.Parameter,
                targetName,
                typeId.range().start.index,
              )
            }
          }
        }
      } else if (kind === 'field_declaration') {
        const typeNode = node.field('type')
        if (typeNode) {
          for (const typeId of findTypeIdentifiers(typeNode)) {
            const targetName = typeId.text()
            if (/^[A-Z][A-Za-z0-9_]*$/.test(targetName)) {
              addFact(
                targetName,
                BindingSourceKind.Property,
                targetName,
                typeId.range().start.index,
              )
            }
          }
        }
      } else if (kind === 'type_alias' || kind === 'type_spec') {
        const aliasName = node.field('name')?.text()
        const typeNode = node.field('type')
        if (aliasName && typeNode) {
          const typeNodeKind = nodeKind(typeNode)
          if (typeNodeKind !== 'struct_type' && typeNodeKind !== 'interface_type') {
            for (const typeId of findTypeIdentifiers(typeNode)) {
              const targetName = typeId.text()
              if (targetName !== aliasName && /^[A-Z][A-Za-z0-9_]*$/.test(targetName)) {
                addFact(
                  aliasName,
                  BindingSourceKind.ImportedType,
                  targetName,
                  typeId.range().start.index,
                )
              }
            }
          }
        }
      }

      for (const child of node.children()) {
        walkBindings(child)
      }
    }

    walkBindings(root)
    return facts
  }

  /**
   * Extracts call facts from Go AST.
   * @param root - The root SgNode of the parsed Go AST.
   * @param filePath - The path of the Go file.
   * @param content - Source file content.
   * @param symbols - Extracted symbol nodes.
   * @param callables - Optional callable containment index for fast caller lookup.
   * @param lexicalIndex - Optional lexical binding index for fast scope lookup.
   * @returns Array of call facts.
   */
  private extractCallFactsFromData(
    root: SgNode,
    filePath: string,
    content: string,
    symbols: SymbolNode[],
    callables?: CallableContainmentIndex,
    lexicalIndex?: GoLexicalBindingIndex,
  ): CallFact[] {
    const facts: CallFact[] = []
    const seen = new Set<string>()
    const observer = getStructuralWorkObserver(this)
    const callableIndex =
      callables ??
      createCallableContainmentIndex(symbols, { callableKinds: GO_CALLABLE_KINDS }, observer)
    const lexicals = lexicalIndex ?? createGoLexicalBindingIndex(observer)

    const addFact = (
      form: CallForm,
      name: string,
      receiverName: string | undefined,
      index: number,
    ): void => {
      const location = locationFromIndex(filePath, content, index)
      const key = `${form}:${receiverName ?? ''}:${name}:${location.line}:${location.column}`
      if (seen.has(key)) return
      seen.add(key)
      const caller = callableIndex.find({ line: location.line, column: location.column })
      facts.push({
        filePath,
        scopeId: filePath,
        callerSymbolId: caller?.id,
        form,
        name,
        receiverName,
        targetName: name,
        arity: undefined,
        location,
        metadata: undefined,
      })
    }

    const walkCalls = (node: SgNode): void => {
      const kind = nodeKind(node)
      if (kind === 'call_expression') {
        const fn = node.field('function')
        if (fn) {
          const fnKind = nodeKind(fn)
          if (fnKind === 'selector_expression') {
            const receiverNode = fn.field('operand')
            const fieldNode = fn.field('field')
            const receiver = receiverNode?.text()
            const name = fieldNode?.text()
            if (name) {
              addFact(CallForm.Static, name, receiver, node.range().start.index)
            }
          } else if (fnKind === 'identifier') {
            const name = fn.text()
            if (
              !this.isExcludedFreeCall(name) &&
              !isGoShadowedByEnclosingScope(node, name, lexicals)
            ) {
              addFact(CallForm.Free, name, undefined, node.range().start.index)
            }
          }
        }
      } else if (kind === 'composite_literal') {
        const typeNode = node.field('type')
        if (typeNode) {
          const rawName = typeNode.text()
          const name = rawName.split('.').pop() ?? rawName
          if (/^[A-Z][A-Za-z0-9_]*$/.test(name)) {
            addFact(CallForm.Constructor, name, undefined, node.range().start.index)
          }
        }
      }

      for (const child of node.children()) {
        walkCalls(child)
      }
    }

    walkCalls(root)
    return facts
  }

  /**
   * Tests whether a free call candidate is actually a built-in function or keyword.
   * @param name - Call target name.
   * @returns Whether to exclude the candidate.
   */
  private isExcludedFreeCall(name: string): boolean {
    return [
      'func',
      'var',
      'const',
      'type',
      'import',
      'package',
      'if',
      'for',
      'switch',
      'case',
      'select',
      'return',
      'make',
      'new',
      'len',
      'cap',
      'append',
      'copy',
      'delete',
      'panic',
      'recover',
      'close',
      'complex',
      'real',
      'imag',
      'print',
      'println',
      'string',
      'int',
      'int8',
      'int16',
      'int32',
      'int64',
      'uint',
      'uint8',
      'uint16',
      'uint32',
      'uint64',
      'uintptr',
      'float32',
      'float64',
      'complex64',
      'complex128',
      'byte',
      'rune',
      'bool',
      'error',
      'any',
    ].includes(name)
  }

  /**
   * Extracts type declarations from Go AST node.
   * @param node - The AST node to extract from.
   * @param filePath - The path of the Go file.
   * @param addSymbol - Callback to register a symbol.
   */
  private extractTypeDeclaration(
    node: SgNode,
    filePath: string,
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ) => void,
  ): void {
    for (const child of node.children()) {
      const childKind = nodeKind(child)

      if (childKind === 'type_spec') {
        const nameNode = child.field('name')
        const name = nameNode?.text()
        if (!name) continue
        const typeNode = child.field('type')
        if (!typeNode) continue
        const typeKind = nodeKind(typeNode)

        if (typeKind === 'struct_type') {
          addSymbol(name, SymbolKind.Class, child, nameNode, extractComment(node))
          for (const member of typeNode.children()) {
            if (nodeKind(member) === 'field_declaration_list') {
              for (const field of member.children()) {
                if (nodeKind(field) !== 'field_declaration') continue
                for (const fieldChild of field.children()) {
                  if (nodeKind(fieldChild) === 'field_identifier') {
                    const fieldName = fieldChild.text()
                    if (fieldName) {
                      addSymbol(
                        fieldName,
                        SymbolKind.Property,
                        field,
                        fieldChild,
                        extractComment(field),
                      )
                    }
                  }
                }
              }
            } else if (nodeKind(member) === 'field_declaration') {
              for (const fieldChild of member.children()) {
                if (nodeKind(fieldChild) === 'field_identifier') {
                  const fieldName = fieldChild.text()
                  if (fieldName) {
                    addSymbol(
                      fieldName,
                      SymbolKind.Property,
                      member,
                      fieldChild,
                      extractComment(member),
                    )
                  }
                }
              }
            }
          }
        } else if (typeKind === 'interface_type') {
          addSymbol(name, SymbolKind.Interface, child, nameNode, extractComment(node))
          for (const member of typeNode.children()) {
            if (nodeKind(member) !== 'method_elem') continue
            const memberNameNode = member.field('name')
            const memberName = memberNameNode?.text()
            if (memberName) {
              addSymbol(
                memberName,
                SymbolKind.Method,
                member,
                memberNameNode,
                extractComment(member),
              )
            }
          }
        } else {
          addSymbol(name, SymbolKind.Type, child, nameNode, extractComment(node))
        }
      } else if (childKind === 'type_alias') {
        const nameNode = child.field('name')
        const name = nameNode?.text()
        if (name) addSymbol(name, SymbolKind.Type, child, nameNode, extractComment(node))
      }
    }
  }

  /**
   * Extracts variables or constants from Go AST node.
   * @param node - The AST node to extract from.
   * @param filePath - The path of the Go file.
   * @param kind - The symbol kind (Variable or Constant).
   * @param addSymbol - Callback to register a symbol.
   */
  private extractVarOrConst(
    node: SgNode,
    filePath: string,
    kind: SymbolKind,
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ) => void,
  ): void {
    for (const child of node.children()) {
      const childKind = nodeKind(child)
      if (childKind === 'var_spec' || childKind === 'const_spec') {
        const nameNode = child.field('name')
        const name = nameNode?.text()
        if (name) addSymbol(name, kind, child, nameNode, extractComment(node))
      }
    }
  }

  /**
   * Resolves a Go import specifier to a known package by longest prefix match.
   * @param specifier - The Go import path (e.g. `github.com/acme/auth/models`).
   * @param knownPackages - Known module paths from `go.mod`.
   * @returns The matching module path, or undefined.
   */
  private resolvePackageFromSpecifier(
    specifier: string,
    knownPackages: string[],
  ): string | undefined {
    let best: string | undefined
    for (const pkg of knownPackages) {
      if (specifier === pkg || specifier.startsWith(pkg + '/')) {
        if (!best || pkg.length > best.length) {
          best = pkg
        }
      }
    }
    return best
  }

  /**
   * Declares the resolution manifests this adapter reads.
   * @returns Exact basenames used for package identity.
   */
  resolutionManifests(): readonly string[] {
    return ['go.mod']
  }

  /**
   * Reads the module identity by searching for `go.mod` at or above
   * the given directory, bounded by the repository root.
   * @param codeRoot - Absolute path to the workspace's code root.
   * @param repoRoot - Optional repository root to bound the search.
   * @param report - Optional callback to report skipped manifests.
   * @returns The module path from the nearest `go.mod`, or undefined.
   */
  private getPackageIdentity(
    codeRoot: string,
    repoRoot?: string,
    report?: (message: string) => void,
  ): PackageIdentityClaim | undefined {
    const result = findPackageManifest<string>(
      codeRoot,
      'go.mod',
      (content) => {
        const mod = readGoModulePath(content)
        return mod !== undefined ? { kind: 'match', value: mod } : { kind: 'skip' }
      },
      repoRoot,
    )
    for (const skipped of result.skipped) {
      report?.(`Package manifest skipped (no identity): ${skipped}`)
    }
    return result.match === undefined
      ? undefined
      : {
          name: result.match.value,
          packageRoot: result.match.packageRoot,
          manifestPath: result.match.manifestPath,
        }
  }
}
