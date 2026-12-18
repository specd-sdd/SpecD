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
import {
  CallForm,
  type CallFact,
  type ReturnPrincipalReferenceFact,
} from '../../domain/value-objects/call-fact.js'
import {
  cleanCommentText,
  extractFileDescription,
  normalizeContractText,
  type HeaderCommentBlock,
} from './comment-and-doc-helpers.js'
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
import { buildAstKindIndex, type AstKindIndex } from './ast-index.js'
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

/** AST node kinds required by Go binding fact extraction. */
const GO_BINDING_FACT_KINDS: ReadonlySet<string> = new Set([
  'function_declaration',
  'method_declaration',
  'method_elem',
  'func_type',
  'func_literal',
  'parameter_declaration',
  'field_declaration',
  'var_spec',
  'const_spec',
  'type_alias',
  'type_spec',
  'call_expression',
])

/** AST node kinds required by Go call fact extraction. */
const GO_CALL_FACT_KINDS: ReadonlySet<string> = new Set(['call_expression', 'composite_literal'])

/** AST node kinds required by Go qualified reference extraction. */
const GO_QUALIFIED_REF_KINDS: ReadonlySet<string> = new Set([
  'call_expression',
  'composite_literal',
  'qualified_type',
])

/** Complete set of Go AST node kinds indexed in a single pre-order pass per file. */
const GO_INDEXED_KINDS: ReadonlySet<string> = new Set([
  ...GO_BINDING_FACT_KINDS,
  ...GO_CALL_FACT_KINDS,
  ...GO_QUALIFIED_REF_KINDS,
])

/** Built-in Go functions, types, and keywords excluded from free-call facts. */
const GO_EXCLUDED_FREE_CALLS: ReadonlySet<string> = new Set([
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
 * Peels `parenthesized_expression` wrappers until a `call_expression` is found.
 * @param node - Expression node that may be parenthesized.
 * @returns The underlying call_expression, or undefined.
 */
function unwrapGoCallExpression(node: SgNode): SgNode | undefined {
  let current: SgNode = node
  for (;;) {
    const kind = nodeKind(current)
    if (kind === 'call_expression') return current
    if (kind !== 'parenthesized_expression') return undefined
    const inner = current.children().find((child) => child.isNamed())
    if (inner === undefined) return undefined
    current = inner
  }
}

/**
 * Returns the first non-blank direct identifier under an expression_list or var_spec.
 * @param node - Left-hand expression_list or var_spec.
 * @returns First eligible binding name, or undefined.
 */
function firstEligibleGoBindingName(node: SgNode): string | undefined {
  for (const child of node.children()) {
    if (nodeKind(child) !== 'identifier') continue
    const text = child.text().trim()
    if (text.length === 0 || text === '_') continue
    return text
  }
  return undefined
}

/**
 * Returns whether a node sits under a callable's `result` field (return position).
 * @param node - AST node that may appear in a return type.
 * @returns True when the node is in return position.
 */
function isUnderGoResultField(node: SgNode): boolean {
  let current: SgNode | null = node
  while (current !== null) {
    const parent: SgNode | null = current.parent()
    if (parent === null) return false
    const parentKind = nodeKind(parent)
    if (
      parentKind === 'function_declaration' ||
      parentKind === 'method_declaration' ||
      parentKind === 'method_elem' ||
      parentKind === 'func_type' ||
      parentKind === 'func_literal'
    ) {
      const resultField = parent.field('result')
      if (resultField === null) return false
      const resultRange = resultField.range()
      const nodeRange = node.range()
      return (
        nodeRange.start.index >= resultRange.start.index &&
        nodeRange.end.index <= resultRange.end.index
      )
    }
    if (parentKind === 'block') return false
    current = parent
  }
  return false
}

/**
 * Returns whether a `parameter_declaration` sits under a callable's `result` field.
 * @param node - parameter_declaration AST node.
 * @returns True when the node is in return position.
 */
function isGoResultParameter(node: SgNode): boolean {
  return isUnderGoResultField(node)
}

/**
 * Returns whether `name` is written again after `declNode` in the enclosing routine body or block.
 * @param declNode - short_var_declaration or var_spec that introduced the binding.
 * @param name - Binding name.
 * @returns True when a later assignment, redeclaration, or inc/dec targets `name`.
 */
function isGoBindingReassigned(declNode: SgNode, name: string): boolean {
  const declEnd = declNode.range().end.index
  let current: SgNode | null = declNode.parent()
  let searchRoot: SgNode | null = null
  while (current !== null) {
    const kind = nodeKind(current)
    if (GO_ROUTINE_SCOPE_KINDS.has(kind)) {
      searchRoot = current.field('body')
      break
    }
    if (kind === 'block') {
      searchRoot = current
      break
    }
    current = current.parent()
  }
  if (searchRoot === null) return true

  const leftMentionsName = (left: SgNode | null): boolean => {
    if (left === null) return false
    if (nodeKind(left) === 'identifier') return left.text().trim() === name
    for (const child of left.children()) {
      if (nodeKind(child) === 'identifier' && child.text().trim() === name) return true
    }
    return false
  }

  const walk = (node: SgNode): boolean => {
    if (node.id() === declNode.id()) return false
    const start = node.range().start.index
    if (start >= declEnd) {
      const kind = nodeKind(node)
      if (kind === 'assignment_statement' || kind === 'short_var_declaration') {
        if (leftMentionsName(node.field('left'))) return true
      } else if (kind === 'inc_statement' || kind === 'dec_statement') {
        const operand = node.children().find((child) => child.isNamed())
        if (
          operand !== undefined &&
          nodeKind(operand) === 'identifier' &&
          operand.text().trim() === name
        ) {
          return true
        }
      }
    }
    for (const child of node.children()) {
      if (walk(child)) return true
    }
    return false
  }

  return walk(searchRoot)
}

/**
 * Uncached implementation of {@link resolveGoAssignedBindingName}.
 * @param callNode - call_expression AST node.
 * @returns Binding name, or undefined when the call does not initialize a stable local.
 */
function resolveGoAssignedBindingNameUncached(callNode: SgNode): string | undefined {
  let expr: SgNode = callNode
  let parent = expr.parent()
  while (parent !== null && nodeKind(parent) === 'parenthesized_expression') {
    expr = parent
    parent = expr.parent()
  }
  if (parent === null || nodeKind(parent) !== 'expression_list') return undefined

  const namedRhs = parent.children().filter((child) => child.isNamed())
  if (namedRhs.length !== 1) return undefined
  const unwrapped = unwrapGoCallExpression(namedRhs[0]!)
  if (unwrapped === undefined || unwrapped.id() !== callNode.id()) return undefined
  if (namedRhs[0]!.id() !== expr.id()) return undefined

  const decl = parent.parent()
  if (decl === null) return undefined
  const declKind = nodeKind(decl)

  if (declKind === 'short_var_declaration') {
    const right = decl.field('right')
    if (right === null || right.id() !== parent.id()) return undefined
    const left = decl.field('left')
    if (left === null) return undefined
    const bindingName = firstEligibleGoBindingName(left)
    if (bindingName === undefined) return undefined
    if (isGoBindingReassigned(decl, bindingName)) return undefined
    return bindingName
  }

  if (declKind === 'var_spec') {
    const value = decl.field('value')
    if (value === null || value.id() !== parent.id()) return undefined
    const bindingName = firstEligibleGoBindingName(decl)
    if (bindingName === undefined) return undefined
    if (isGoBindingReassigned(decl, bindingName)) return undefined
    return bindingName
  }

  return undefined
}

/**
 * Resolves the local binding name initialized by a call when the call is the sole RHS of a
 * never-reassigned `:=` short declaration or `var` spec (first non-`_` left name; e.g. `x` in
 * `x, err := f()`).
 * @param callNode - call_expression AST node.
 * @param cache - Optional per-file cache keyed by `callNode.id()`.
 * @returns Binding name, or undefined when the call does not initialize a stable local.
 */
function resolveGoAssignedBindingName(
  callNode: SgNode,
  cache?: Map<number, string | undefined>,
): string | undefined {
  if (cache !== undefined) {
    const id = callNode.id()
    if (cache.has(id)) return cache.get(id)
    const resolved = resolveGoAssignedBindingNameUncached(callNode)
    cache.set(id, resolved)
    return resolved
  }
  return resolveGoAssignedBindingNameUncached(callNode)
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

/** Built-in Go types that are omitted as return principal types and return-type bindings. */
const GO_NON_PRINCIPAL_TYPES: ReadonlySet<string> = new Set([
  'error',
  'any',
  'comparable',
  'bool',
  'byte',
  'rune',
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
])

const GO_LICENSE_MARKER_PATTERN =
  /(?:SPDX-License-Identifier|^\s*Copyright\b|All rights reserved|Licensed under\b)/im

const GO_BUILD_DIRECTIVE_PATTERN = /^(?:go:build|\+build)\b/i

/**
 * Collects a contiguous comment block directly preceding a declaration node.
 * @param node - The AST node.
 * @returns Raw combined comment block and 1-based line range, or undefined.
 */
function collectPrecedingCommentBlock(node: SgNode): HeaderCommentBlock | undefined {
  const prev = node.prev()
  if (prev === null || nodeKind(prev) !== 'comment') return undefined
  const nodeStartLine = node.range().start.line
  const prevEndLine = prev.range().end.line
  if (prevEndLine + 1 < nodeStartLine) return undefined

  const prevText = prev.text()
  if (!prevText.trimStart().startsWith('//')) {
    return {
      text: prevText,
      startLine: prev.range().start.line + 1,
      endLine: prevEndLine + 1,
    }
  }

  const lines: string[] = [prevText]
  let current: SgNode = prev
  while (true) {
    const earlier = current.prev()
    if (earlier === null || nodeKind(earlier) !== 'comment') break
    const earlierText = earlier.text()
    if (!earlierText.trimStart().startsWith('//')) break
    if (earlier.range().end.line + 1 !== current.range().start.line) break
    lines.unshift(earlierText)
    current = earlier
  }

  return {
    text: lines.join('\n'),
    startLine: current.range().start.line + 1,
    endLine: prevEndLine + 1,
  }
}

/**
 * Extracts and cleans the preceding comment text for a node, if any.
 * @param node - The AST node.
 * @returns The cleaned comment text, or undefined.
 */
function extractComment(node: SgNode): string | undefined {
  return cleanCommentText(collectPrecedingCommentBlock(node)?.text)
}

/**
 * Extracts the file-level description for a Go source file from its package doc
 * and leading header comment blocks.
 * @param root - Parsed Go source_file root node.
 * @returns Cleaned file description, or undefined.
 */
function extractGoFileDescription(root: SgNode): string | undefined {
  const headerBlocks: HeaderCommentBlock[] = []
  let firstNonComment: SgNode | undefined

  for (const child of root.children()) {
    if (nodeKind(child) === 'comment') {
      const text = child.text()
      const startLine = child.range().start.line + 1
      const endLine = child.range().end.line + 1
      const isLineComment = text.trimStart().startsWith('//')
      const last = headerBlocks.at(-1)
      if (
        isLineComment &&
        last !== undefined &&
        last.text.trimStart().startsWith('//') &&
        last.endLine + 1 === startLine
      ) {
        headerBlocks[headerBlocks.length - 1] = {
          text: `${last.text}\n${text}`,
          startLine: last.startLine,
          endLine,
        }
      } else {
        headerBlocks.push({ text, startLine, endLine })
      }
      continue
    }
    if (child.isNamed()) {
      firstNonComment = child
      break
    }
  }

  const firstDeclarationLine =
    firstNonComment !== undefined ? firstNonComment.range().start.line + 1 : undefined

  let moduleDoc: string | undefined
  if (firstNonComment !== undefined && nodeKind(firstNonComment) === 'package_clause') {
    const lastBlock = headerBlocks.at(-1)
    if (
      lastBlock !== undefined &&
      firstDeclarationLine !== undefined &&
      lastBlock.endLine + 1 >= firstDeclarationLine
    ) {
      const cleaned = cleanCommentText(lastBlock.text)
      if (
        cleaned !== undefined &&
        !GO_LICENSE_MARKER_PATTERN.test(cleaned) &&
        !GO_BUILD_DIRECTIVE_PATTERN.test(cleaned)
      ) {
        moduleDoc = lastBlock.text
      }
    }
  }

  return extractFileDescription({
    moduleDoc,
    headerBlocks,
    firstDeclarationLine,
  })
}

/**
 * Extracts the normalized native header text for a Go function or method declaration
 * (excluding its `{ ... }` body).
 * @param node - Function or method declaration AST node.
 * @returns Normalized declaration header, or undefined.
 */
function extractGoCallableHeader(node: SgNode): string | undefined {
  const body = node.field('body')
  const raw =
    body !== null
      ? node.text().slice(0, Math.max(0, body.range().start.index - node.range().start.index))
      : node.text()
  return normalizeContractText(raw)
}

/**
 * Extracts the unwrapped principal return type from a Go callable's `result` AST node.
 * Selects the first non-`error` result, strips leading `*` pointer prefixes, and omits
 * `error`, `any`, `interface{}`, primitive types, and composite/container types.
 * @param resultNode - The `result` field AST node of a function, method, or interface method.
 * @returns Principal type name, optional package qualifier, and source AST node, or undefined.
 */
function extractGoReturnPrincipal(resultNode: SgNode | null):
  | {
      readonly typeName: string
      readonly qualifier?: string
      readonly node: SgNode
    }
  | undefined {
  if (resultNode === null) return undefined

  let candidateType: SgNode | undefined
  if (nodeKind(resultNode) === 'parameter_list') {
    for (const child of resultNode.children()) {
      if (nodeKind(child) !== 'parameter_declaration') continue
      const typeNode = child.field('type')
      if (typeNode === null) continue
      if (typeNode.text().trim() === 'error') continue
      candidateType = typeNode
      break
    }
  } else if (resultNode.text().trim() !== 'error') {
    candidateType = resultNode
  }

  if (candidateType === undefined) return undefined

  let current: SgNode = candidateType
  while (nodeKind(current) === 'pointer_type' || nodeKind(current) === 'parenthesized_type') {
    const inner = current.children().find((child) => child.isNamed())
    if (inner === undefined) return undefined
    current = inner
  }

  if (nodeKind(current) === 'generic_type') {
    const base = current.field('type')
    if (base === null) return undefined
    current = base
  }

  const kind = nodeKind(current)
  if (kind === 'type_identifier') {
    const typeName = current.text().trim()
    if (typeName.length === 0 || GO_NON_PRINCIPAL_TYPES.has(typeName)) return undefined
    return { typeName, node: current }
  }
  if (kind === 'qualified_type') {
    const qualifier = current.field('package')?.text().trim()
    const typeName = current.field('name')?.text().trim()
    if (!qualifier || !typeName || GO_NON_PRINCIPAL_TYPES.has(typeName)) return undefined
    return { typeName, qualifier, node: current }
  }

  return undefined
}

/**
 * Converts an AST node's start position into a point source location without end coordinates.
 * @param node - AST node to locate.
 * @param filePath - Workspace-prefixed source path.
 * @returns Point source location for the node start.
 */
function startLocationOf(node: SgNode, filePath: string): SourceLocation {
  const { start } = node.range()
  return {
    filePath,
    line: start.line + 1,
    column: start.column,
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
      if (splitWorkspaceIdentity(portable) === null) continue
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

/** Sentinel stored when two or more distinct package-level callables share a name. */
const GO_FREE_CALL_AMBIGUOUS = 'ambiguous'

/**
 * Builds a deterministic map of package-level free-call callees for one Go package directory.
 * Ambiguous names (two or more distinct symbol ids) map to {@link GO_FREE_CALL_AMBIGUOUS}.
 * Current-file symbols are always included so same-file free calls work without peer registration.
 * @param session - Index session holding peer file analyses.
 * @param analysisFilePath - Workspace-prefixed path of the file being related.
 * @param currentSymbols - Symbols from the file under relation build.
 * @returns Name to unique symbol id, or the ambiguous sentinel when uniqueness fails.
 */
function goPackageFreeCallTargets(
  session: IndexSession,
  analysisFilePath: string,
  currentSymbols: readonly SymbolNode[],
): ReadonlyMap<string, string> {
  const map = new Map<string, string>()
  const addCallable = (symbol: SymbolNode): void => {
    if (
      symbol.parentId !== undefined ||
      (symbol.kind !== SymbolKind.Function &&
        symbol.kind !== SymbolKind.Variable &&
        symbol.kind !== SymbolKind.Class)
    ) {
      return
    }
    const existing = map.get(symbol.name)
    if (existing === undefined) {
      map.set(symbol.name, symbol.id)
    } else if (existing !== GO_FREE_CALL_AMBIGUOUS && existing !== symbol.id) {
      map.set(symbol.name, GO_FREE_CALL_AMBIGUOUS)
    }
  }

  for (const symbol of currentSymbols) addCallable(symbol)

  if (typeof analysisFilePath !== 'string' || analysisFilePath.length === 0) return map

  const portable = toPortableGraphPath(analysisFilePath)
  const identity = splitWorkspaceIdentity(portable)
  if (identity === null) return map
  const slash = identity.relativePath.lastIndexOf('/')
  const workspace = identity.workspace
  const relativeDir = slash === -1 ? '' : identity.relativePath.slice(0, slash)
  for (const peer of goPackageFiles(session, workspace, relativeDir)) {
    if (peer === portable) continue
    for (const symbol of session.findSymbolsByFile(peer)) addCallable(symbol)
  }
  return map
}

/**
 * Returns an unqualified Go named type spelling, stripping a leading pointer.
 * Package-qualified spellings, builtins, and non-identifier types yield undefined.
 * @param typeNode - Parser type expression node.
 * @returns Unqualified type name starting with an uppercase letter, or undefined.
 */
function goNamedTypeName(typeNode: SgNode): string | undefined {
  let raw = typeNode.text().trim()
  if (nodeKind(typeNode) === 'pointer_type' || raw.startsWith('*')) {
    raw = raw.replace(/^\*/, '').trim()
  }
  if (raw.includes('.')) return undefined
  return /^[A-Z][A-Za-z0-9_]*$/.test(raw) ? raw : undefined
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
  /** QualifiedReferenceFact keys in return positions, skipped for direct USES_TYPE emission. */
  readonly returnTypeQualifiedKeys?: readonly string[]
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
    const fileDescription = extractGoFileDescription(root)
    const symbols: SymbolNode[] = []
    const returnPrincipalFacts: ReturnPrincipalReferenceFact[] = []
    const seenSymbol = new Set<string>()

    const recordReturnPrincipal = (
      symbol: SymbolNode | undefined,
      resultNode: SgNode | null,
    ): void => {
      if (symbol === undefined) return
      const principal = extractGoReturnPrincipal(resultNode)
      if (principal === undefined) return
      returnPrincipalFacts.push({
        symbolId: symbol.id,
        filePath,
        typeName: principal.typeName,
        ...(principal.qualifier !== undefined ? { qualifier: principal.qualifier } : {}),
        requiresUnwrap: false,
        location: locationOf(principal.node, filePath),
      })
    }

    const addSymbol = (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
      declarationText?: string,
      returnTypeText?: string,
    ): SymbolNode | undefined => {
      if (!selectionNode) return undefined
      const nodeRange = node.range()
      const line = nodeRange.start.line + 1
      const col = nodeRange.start.column
      const key = `${kind}:${name}:${line}:${col}`
      if (seenSymbol.has(key)) return undefined
      const selectionRange = selectionNode.range()
      try {
        const symbol = createSymbolNode({
          name,
          kind,
          filePath,
          line,
          column: col,
          endLine: nodeRange.end.line + 1,
          endColumn: nodeRange.end.column,
          selectionRange: {
            startLine: selectionRange.start.line + 1,
            startColumn: selectionRange.start.column,
            endLine: selectionRange.end.line + 1,
            endColumn: selectionRange.end.column,
          },
          comment: cleanCommentText(comment),
          ...(declarationText !== undefined ? { declarationText } : {}),
          ...(returnTypeText !== undefined ? { returnTypeText } : {}),
        })
        seenSymbol.add(key)
        symbols.push(symbol)
        return symbol
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
        return undefined
      }
    }

    for (const child of root.children()) {
      const kind = nodeKind(child)

      switch (kind) {
        case 'function_declaration': {
          const name = child.field('name')?.text()
          if (name) {
            const resultNode = child.field('result')
            const symbol = addSymbol(
              name,
              SymbolKind.Function,
              child,
              child.field('name'),
              extractComment(child),
              extractGoCallableHeader(child),
              normalizeContractText(resultNode?.text()),
            )
            recordReturnPrincipal(symbol, resultNode)
          }
          break
        }
        case 'method_declaration': {
          const name = child.field('name')?.text()
          if (name) {
            const resultNode = child.field('result')
            const symbol = addSymbol(
              name,
              SymbolKind.Method,
              child,
              child.field('name'),
              extractComment(child),
              extractGoCallableHeader(child),
              normalizeContractText(resultNode?.text()),
            )
            recordReturnPrincipal(symbol, resultNode)
          }
          break
        }
        case 'type_declaration': {
          this.extractTypeDeclaration(child, filePath, addSymbol, recordReturnPrincipal)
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

    const astIndex = buildAstKindIndex(root, GO_INDEXED_KINDS)
    const assignedBindingCache = new Map<number, string | undefined>()

    const { imports, explicitAliases } = this.extractImportedNamesFromData(content, root)
    const bindingFacts = this.extractBindingFactsFromData(
      astIndex,
      filePath,
      symbols,
      imports,
      assignedBindingCache,
    )
    const callFacts = this.extractCallFactsFromData(
      astIndex,
      filePath,
      symbols,
      callableIndex,
      lexicalIndex,
      assignedBindingCache,
    )
    const typeContainment = createCallableContainmentIndex(
      symbols,
      { callableKinds: GO_TYPE_CONTAINER_KINDS },
      observer,
    )
    const { facts: qualifiedReferenceFacts, returnTypeQualifiedKeys } =
      this.extractQualifiedReferences(astIndex, filePath, symbols, lexicalIndex, typeContainment)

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

    const typeByName = new Map(typeInfos.map((item) => [item.name, item]))
    const ownerByMemberId = new Map<string, string>()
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

    const parentedSymbols = withEnclosingTypeParents(withOwnerParents(symbols, ownerByMemberId))
    // Struct fields are identified through their declaring struct, so equal field names in
    // different structs remain distinct logical members.
    for (const symbol of parentedSymbols) {
      if (symbol.kind === SymbolKind.Property && symbol.parentId !== undefined) {
        ownerByMemberId.set(symbol.id, symbol.parentId)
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
      typeByName,
      ownerByMemberId,
      interfaceSignatureIds,
    )
    return {
      language: 'go',
      ...(fileDescription !== undefined ? { fileDescription } : {}),
      symbols: parentedSymbols,
      imports,
      bindingFacts,
      callFacts,
      returnPrincipalFacts,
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
        ...(returnTypeQualifiedKeys.length > 0 ? { returnTypeQualifiedKeys } : {}),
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
   * @param typeByName - Precomputed local type lookup map by name.
   * @param ownerByMemberId - Precomputed member symbol id to owner symbol id map.
   * @param interfaceSignatureIds - Precomputed set of interface method signature symbol ids.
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
    typeByName: ReadonlyMap<string, GoTypeInfo>,
    ownerByMemberId: ReadonlyMap<string, string>,
    interfaceSignatureIds: ReadonlySet<string>,
  ): ReferenceFacts {
    const surface = goPackageSurface(filePath)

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
        if (parent?.kind === SymbolKind.Interface && parent.symbolId !== child.symbolId) {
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
          if (target.symbolId === info.symbolId) continue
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

    // Free CALLS: package-scoped unique callees (including other non-test files).
    // Member/selector CALLS are emitted by the shared resolveDependencyFacts path.
    const packageCallablesByName = goPackageFreeCallTargets(
      context.session,
      analysis.filePath,
      analysis.symbols,
    )

    for (const call of analysis.callFacts) {
      if (call.callerSymbolId === undefined || call.form !== CallForm.Free) continue
      const importedId = context.resolvedImports.importMap.get(call.name)
      const packageId = packageCallablesByName.get(call.name)
      const calleeId =
        importedId ??
        (packageId !== undefined && packageId !== GO_FREE_CALL_AMBIGUOUS ? packageId : undefined)
      if (calleeId === undefined || calleeId === call.callerSymbolId) continue
      const key = `${call.callerSymbolId}:${RelationType.Calls}:${calleeId}`
      if (seen.has(key)) continue
      seen.add(key)
      relations.push(
        createRelation({
          source: call.callerSymbolId,
          target: calleeId,
          type: RelationType.Calls,
        }),
      )
    }

    this.appendQualifiedRelations(analysis, context, relations, seen)
    return relations
  }

  /**
   * Adds CALLS, CONSTRUCTS, USES_TYPE, and RETURNS for resolved qualified references.
   * A fact whose source symbol id equals the resolved target is dropped.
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
    const state = analysis.parserState as GoParserState | undefined
    const returnTypeKeys = new Set(state?.returnTypeQualifiedKeys ?? [])
    for (const fact of analysis.qualifiedReferenceFacts ?? []) {
      const factKey = qualifiedReferenceKey(fact)
      const target = context.resolvedImports.qualifiedTargets?.get(factKey)
      if (target === undefined || fact.sourceSymbolId === undefined) continue
      if (fact.sourceSymbolId === target) continue
      const type =
        fact.kind === QualifiedReferenceKind.Call
          ? RelationType.Calls
          : fact.kind === QualifiedReferenceKind.Construct
            ? RelationType.Constructs
            : returnTypeKeys.has(factKey)
              ? RelationType.Returns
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
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - Workspace-prefixed file path.
   * @param _symbols - Declarations extracted from the file.
   * @param lexicals - Lexical binding index for shadow checks.
   * @param typeContainers - Innermost declaration containment for every qualified fact.
   * @returns Facts ordered by source position, plus keys of return-position type facts.
   */
  private extractQualifiedReferences(
    astIndex: AstKindIndex,
    filePath: string,
    _symbols: readonly SymbolNode[],
    lexicals: GoLexicalBindingIndex,
    typeContainers: CallableContainmentIndex,
  ): {
    readonly facts: QualifiedReferenceFact[]
    readonly returnTypeQualifiedKeys: readonly string[]
  } {
    const facts: QualifiedReferenceFact[] = []
    const returnTypeQualifiedKeys: string[] = []
    const consumed = new Set<number>()
    for (const node of astIndex.getMany(GO_QUALIFIED_REF_KINDS)) {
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
          const fact = this.qualifiedFact(
            filePath,
            qualifier,
            name,
            QualifiedReferenceKind.Type,
            node,
            typeContainers,
          )
          facts.push(fact)
          if (isUnderGoResultField(node)) {
            returnTypeQualifiedKeys.push(qualifiedReferenceKey(fact))
          }
        }
      }
    }
    facts.sort(
      (left, right) =>
        left.location.line - right.location.line || left.location.column - right.location.column,
    )
    return { facts, returnTypeQualifiedKeys }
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
        } else {
          // Named non-struct types (`type MyInt int`) own receiver methods and may satisfy interfaces.
          const ownerSymbol = declarationIndex
            ? declarationIndex.find(SymbolKind.Type, name, line, column)
            : symbols.find(
                (symbol) =>
                  symbol.filePath === filePath &&
                  symbol.kind === SymbolKind.Type &&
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
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - The path of the Go file.
   * @param _symbols - Extracted symbol nodes.
   * @param imports - Extracted import declarations.
   * @param assignedBindingCache - Optional per-file cache shared with call fact extraction.
   * @returns Array of binding facts.
   */
  private extractBindingFactsFromData(
    astIndex: AstKindIndex,
    filePath: string,
    _symbols: SymbolNode[],
    imports: ImportDeclaration[],
    assignedBindingCache?: Map<number, string | undefined>,
  ): BindingFact[] {
    const facts: BindingFact[] = []
    const seen = new Set<string>()
    const fileStartLocation: SourceLocation = {
      filePath,
      line: 1,
      column: 0,
      endLine: undefined,
      endColumn: undefined,
    }

    const addFact = (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
    ): void => {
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
      addFact(
        declaration.localName,
        BindingSourceKind.ImportedType,
        declaration.originalName,
        fileStartLocation,
      )
    }

    const findTypeIdentifiers = (node: SgNode): SgNode[] => {
      const result: SgNode[] = []
      const walk = (n: SgNode): void => {
        const kind = nodeKind(n)
        if (kind === 'qualified_type') return
        if (kind === 'type_identifier') {
          result.push(n)
        }
        for (const child of n.children()) {
          walk(child)
        }
      }
      walk(node)
      return result
    }

    const emitUppercaseTypeIds = (typeRoot: SgNode, sourceKind: BindingSourceKind): void => {
      for (const typeId of findTypeIdentifiers(typeRoot)) {
        const targetName = typeId.text()
        if (/^[A-Z][A-Za-z0-9_]*$/.test(targetName)) {
          addFact(targetName, sourceKind, targetName, startLocationOf(typeId, filePath))
        }
      }
    }

    const paramIdentifiers = (paramDecl: SgNode): string[] => {
      const names: string[] = []
      for (const child of paramDecl.children()) {
        if (nodeKind(child) === 'identifier') {
          const text = child.text().trim()
          if (text.length > 0 && text !== '_') names.push(text)
        }
      }
      return names
    }

    const emitNameToTypeBindings = (
      names: readonly string[],
      typeNode: SgNode,
      sourceKind: BindingSourceKind,
    ): void => {
      const targetName = goNamedTypeName(typeNode)
      if (targetName === undefined) return
      const location = startLocationOf(typeNode, filePath)
      for (const name of names) {
        addFact(name, sourceKind, targetName, location)
      }
    }

    const emitParameterListBindings = (paramsNode: SgNode): void => {
      const walkParams = (n: SgNode): void => {
        if (nodeKind(n) === 'parameter_declaration') {
          const typeNode = n.field('type')
          if (typeNode) {
            emitUppercaseTypeIds(typeNode, BindingSourceKind.Parameter)
            emitNameToTypeBindings(paramIdentifiers(n), typeNode, BindingSourceKind.Parameter)
          }
        }
        for (const child of n.children()) walkParams(child)
      }
      walkParams(paramsNode)
    }

    const emitReceiverBindings = (receiverNode: SgNode): void => {
      const walkReceiver = (n: SgNode): void => {
        if (nodeKind(n) === 'parameter_declaration') {
          const typeNode = n.field('type')
          if (typeNode) {
            emitNameToTypeBindings(paramIdentifiers(n), typeNode, BindingSourceKind.Receiver)
          }
        }
        for (const child of n.children()) walkReceiver(child)
      }
      walkReceiver(receiverNode)
    }

    const emitResultBindings = (resultNode: SgNode): void => {
      emitUppercaseTypeIds(resultNode, BindingSourceKind.ReturnType)
    }

    // Tracks source ranges of callable receiver/parameters/result subtrees already handled
    // by their owning callable so pre-order indexed nodes inside them are not re-processed.
    const skipRanges: Array<{ readonly start: number; readonly end: number }> = []

    const addSkipRange = (subtree: SgNode): void => {
      const range = subtree.range()
      skipRanges.push({ start: range.start.index, end: range.end.index })
    }

    const isInsideSkipRange = (node: SgNode): boolean => {
      if (skipRanges.length === 0) return false
      const range = node.range()
      const start = range.start.index
      const end = range.end.index
      let writeIdx = 0
      let skipped = false
      for (let i = 0; i < skipRanges.length; i++) {
        const entry = skipRanges[i]!
        // In pre-order DFS, start indices are monotonically non-decreasing, so ranges ending
        // at or before `start` can never match this or any subsequent node.
        if (entry.end <= start) continue
        skipRanges[writeIdx++] = entry
        if (start >= entry.start && end <= entry.end) {
          skipped = true
        }
      }
      skipRanges.length = writeIdx
      return skipped
    }

    for (const node of astIndex.getMany(GO_BINDING_FACT_KINDS)) {
      if (isInsideSkipRange(node)) continue
      const kind = nodeKind(node)
      if (
        kind === 'function_declaration' ||
        kind === 'method_declaration' ||
        kind === 'method_elem' ||
        kind === 'func_type' ||
        kind === 'func_literal'
      ) {
        if (kind === 'method_declaration') {
          const receiver = node.field('receiver')
          if (receiver !== null) {
            emitReceiverBindings(receiver)
            addSkipRange(receiver)
          }
        }
        const params = node.field('parameters')
        if (params !== null) {
          emitParameterListBindings(params)
          addSkipRange(params)
        }
        const result = node.field('result')
        if (result !== null) {
          emitResultBindings(result)
          addSkipRange(result)
        }
        continue
      }

      if (kind === 'parameter_declaration') {
        const typeNode = node.field('type')
        if (typeNode) {
          const sourceKind = isGoResultParameter(node)
            ? BindingSourceKind.ReturnType
            : BindingSourceKind.Parameter
          emitUppercaseTypeIds(typeNode, sourceKind)
          if (sourceKind === BindingSourceKind.Parameter) {
            emitNameToTypeBindings(paramIdentifiers(node), typeNode, BindingSourceKind.Parameter)
          }
        }
      } else if (kind === 'field_declaration') {
        const typeNode = node.field('type')
        if (typeNode) {
          emitUppercaseTypeIds(typeNode, BindingSourceKind.Property)
          const fieldNames: string[] = []
          for (const child of node.children()) {
            if (nodeKind(child) === 'field_identifier') {
              const text = child.text().trim()
              if (text.length > 0) fieldNames.push(text)
            }
          }
          emitNameToTypeBindings(fieldNames, typeNode, BindingSourceKind.Property)
        }
      } else if (kind === 'var_spec' || kind === 'const_spec') {
        const typeNode = node.field('type')
        if (typeNode) {
          const names: string[] = []
          for (const child of node.children()) {
            if (nodeKind(child) === 'identifier') {
              const text = child.text().trim()
              if (text.length > 0 && text !== '_') names.push(text)
            }
          }
          emitNameToTypeBindings(names, typeNode, BindingSourceKind.Local)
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
                  startLocationOf(typeId, filePath),
                )
              }
            }
          }
        }
      } else if (kind === 'call_expression') {
        const bindingName = resolveGoAssignedBindingName(node, assignedBindingCache)
        if (bindingName !== undefined) {
          addFact(
            bindingName,
            BindingSourceKind.CallInitialized,
            undefined,
            startLocationOf(node, filePath),
          )
        }
      }
    }

    return facts
  }

  /**
   * Extracts call facts from Go AST.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - The path of the Go file.
   * @param symbols - Extracted symbol nodes.
   * @param callables - Optional callable containment index for fast caller lookup.
   * @param lexicalIndex - Optional lexical binding index for fast scope lookup.
   * @param assignedBindingCache - Optional per-file cache shared with binding fact extraction.
   * @returns Array of call facts.
   */
  private extractCallFactsFromData(
    astIndex: AstKindIndex,
    filePath: string,
    symbols: SymbolNode[],
    callables?: CallableContainmentIndex,
    lexicalIndex?: GoLexicalBindingIndex,
    assignedBindingCache?: Map<number, string | undefined>,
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
      location: SourceLocation,
      assignedBindingName?: string,
    ): void => {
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
        ...(assignedBindingName !== undefined ? { assignedBindingName } : {}),
        metadata: undefined,
      })
    }

    for (const node of astIndex.getMany(GO_CALL_FACT_KINDS)) {
      const kind = nodeKind(node)
      if (kind === 'call_expression') {
        const assignedBindingName = resolveGoAssignedBindingName(node, assignedBindingCache)
        const fn = node.field('function')
        if (fn) {
          const fnKind = nodeKind(fn)
          if (fnKind === 'selector_expression') {
            const receiverNode = fn.field('operand')
            const fieldNode = fn.field('field')
            const name = fieldNode?.text()
            let receiverName: string | undefined
            if (receiverNode !== null && receiverNode !== undefined) {
              const receiverKind = nodeKind(receiverNode)
              if (receiverKind === 'identifier') {
                receiverName = receiverNode.text()
              } else if (receiverKind === 'selector_expression') {
                // s.repo.Find() → bind through field `repo`, not the full `s.repo` text.
                receiverName = receiverNode.field('field')?.text()
              } else {
                receiverName = receiverNode.text()
              }
            }
            const qualifiedSelector =
              receiverNode !== null &&
              receiverNode !== undefined &&
              nodeKind(receiverNode) === 'identifier' &&
              receiverName !== undefined &&
              receiverName.length > 0 &&
              !isGoShadowedByEnclosingScope(node, receiverName, lexicals)
            if (name && !qualifiedSelector) {
              addFact(
                CallForm.Member,
                name,
                receiverName,
                startLocationOf(node, filePath),
                assignedBindingName,
              )
            }
          } else if (fnKind === 'identifier') {
            const name = fn.text()
            if (
              !this.isExcludedFreeCall(name) &&
              !isGoShadowedByEnclosingScope(node, name, lexicals)
            ) {
              addFact(
                CallForm.Free,
                name,
                undefined,
                startLocationOf(node, filePath),
                assignedBindingName,
              )
            }
          }
        }
      } else if (kind === 'composite_literal') {
        const typeNode = node.field('type')
        if (typeNode) {
          const rawName = typeNode.text()
          if (!rawName.includes('.') && /^[A-Z][A-Za-z0-9_]*$/.test(rawName)) {
            addFact(CallForm.Constructor, rawName, undefined, startLocationOf(node, filePath))
          }
        }
      }
    }

    return facts
  }

  /**
   * Tests whether a free call candidate is actually a built-in function or keyword.
   * @param name - Call target name.
   * @returns Whether to exclude the candidate.
   */
  private isExcludedFreeCall(name: string): boolean {
    return GO_EXCLUDED_FREE_CALLS.has(name)
  }

  /**
   * Extracts type declarations from Go AST node.
   * @param node - The AST node to extract from.
   * @param filePath - The path of the Go file.
   * @param addSymbol - Callback to register a symbol.
   * @param recordReturnPrincipal - Optional callback to record return principals for interface methods.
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
      declarationText?: string,
      returnTypeText?: string,
    ) => SymbolNode | undefined,
    recordReturnPrincipal?: (symbol: SymbolNode | undefined, resultNode: SgNode | null) => void,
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
              const resultNode = member.field('result')
              const symbol = addSymbol(
                memberName,
                SymbolKind.Method,
                member,
                memberNameNode,
                extractComment(member),
                extractGoCallableHeader(member),
                normalizeContractText(resultNode?.text()),
              )
              recordReturnPrincipal?.(symbol, resultNode)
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
