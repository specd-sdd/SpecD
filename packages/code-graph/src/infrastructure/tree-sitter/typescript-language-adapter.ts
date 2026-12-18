import { isAbsolute, relative } from 'node:path'
import { parse, Lang } from '@ast-grep/napi'
import { type SgNode } from '@ast-grep/napi'
import {
  type LanguageAdapter,
  type AdapterAnalyzeContext,
  type AdapterDeclarationPolicy,
  type ImportResolutionContext,
  type ResolvedImports,
  type RelationBuildContext,
} from '../../domain/value-objects/language-adapter.js'
import { type ImportDeclaration } from '../../domain/value-objects/import-declaration.js'
import { ImportDeclarationKind } from '../../domain/value-objects/import-declaration-kind.js'
import { BindingSourceKind, type BindingFact } from '../../domain/value-objects/binding-fact.js'
import {
  CallForm,
  type CallFact,
  type ReturnPrincipalReferenceFact,
  type ThrowTypeFact,
} from '../../domain/value-objects/call-fact.js'
import { type SourceLocation } from '../../domain/value-objects/source-location.js'
import {
  type SymbolNode,
  type SourceRange,
  createSymbolNode,
} from '../../domain/value-objects/symbol-node.js'
import { type Relation, createRelation } from '../../domain/value-objects/relation.js'
import { SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { RelationType } from '../../domain/value-objects/relation-type.js'
import {
  type ImportDiagnostic,
  type PackageIdentityClaim,
  type PackageResolutionFacet,
  type ReExportLinkContext,
  type RelativeImportResolutionFacet,
  type SymbolReferenceSyntaxFacet,
  type ReExportLinkingFacet,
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
import {
  type FileAnalysisDraft,
  type FileAnalysis,
} from '../../domain/value-objects/file-analysis.js'
import { type IndexSession } from '../../domain/value-objects/index-session.js'
import {
  DeclarationOccurrenceForm,
  MemberAccessor,
  MemberDispatch,
  MemberKind,
  type MemberSemantics,
  SymbolSpace,
  createLocalBinding,
  createPublicBinding,
  type AdapterCapabilities,
  type LogicalSymbol,
  type ParsedSymbolReference,
  type PublicBinding,
  type ReferenceFacts,
  type ResolutionStep,
} from '../../domain/value-objects/symbol-reference.js'
import { buildAstKindIndex, hasDescendantOfKind, type AstKindIndex } from './ast-index.js'
import {
  cleanCommentText,
  extractFileDescription,
  formatCanonicalThrows,
  normalizeContractText,
  type HeaderCommentBlock,
} from './comment-and-doc-helpers.js'
import {
  buildHierarchyReferenceFacts,
  buildLogicalDeclarationFacts,
  createAdapterDeclarationDescriptor,
  createCallableContainmentIndex,
  createDeclarationSymbolIndex,
  createImportedHierarchyMetadata,
  createPhysicalOnlyDeclarationDescriptor,
  type AdapterHierarchyDescriptor,
  type CallableContainmentIndex,
  type DeclarationSymbolIndex,
  getStructuralWorkObserver,
  type StructuralWorkObserver,
  withEnclosingTypeParents,
  WHOLE_FILE_START,
} from './reference-fact-helpers.js'

/**
 * Determines whether an import declaration is file-only/side-effect only.
 * @param declaration - The import declaration to test.
 * @returns True if the import is file-only.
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
 * Determines the tree-sitter language enum for a given file path based on its extension.
 * @param filePath - Absolute or relative path to the source file.
 * @returns The corresponding tree-sitter {@link Lang} value.
 */
function langForFile(filePath: string): Lang {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
    return Lang.Tsx
  }
  if (filePath.endsWith('.ts')) {
    return Lang.TypeScript
  }
  return Lang.JavaScript
}

/**
 * Extracts the name field text from an AST node.
 * @param node - The AST node to inspect.
 * @returns The name text, or undefined if the node has no name field.
 */
function getName(node: SgNode): string | undefined {
  return node.field('name')?.text()
}

/**
 * Returns the syntactic kind of an AST node as a string.
 * @param node - The AST node to inspect.
 * @returns The node kind string.
 */
function nodeKind(node: SgNode): string {
  return String(node.kind())
}

const CALLABLE_BOUNDARY_KINDS: ReadonlySet<string> = new Set([
  'arrow_function',
  'function',
  'function_expression',
  'generator_function',
  'generator_function_declaration',
  'method_definition',
])

/**
 * Determines whether an object-literal pair is non-callable data below an array boundary.
 * Traversal stops at a named variable declaration or an enclosing callable boundary.
 * @param node - The pair or property-definition node to classify.
 * @returns True when an array ancestor is reached before a preserving boundary.
 */
function isArrayDataRecordProperty(node: SgNode): boolean {
  let current = node.parent()
  while (current) {
    const kind = nodeKind(current)
    if (kind === 'array') return true
    if (kind === 'variable_declarator' || CALLABLE_BOUNDARY_KINDS.has(kind)) return false
    current = current.parent()
  }
  return false
}

/**
 * Extracts leading header comment blocks before the first declaration in a TypeScript/JavaScript
 * file, skipping shebang (`#!...`) lines, and derives `FileAnalysisDraft.fileDescription`.
 * @param root - Parsed program root node.
 * @returns Cleaned file description, or undefined when none applies.
 */
function extractTsFileDescription(root: SgNode): string | undefined {
  const headerBlocks: HeaderCommentBlock[] = []
  let firstDeclarationLine: number | undefined

  for (const child of root.children()) {
    const kind = nodeKind(child)
    if (kind === 'hash_bang_line') continue
    if (kind === 'comment') {
      const r = child.range()
      const startLine = r.start.line + 1
      const endLine = r.end.line + 1
      const text = child.text()
      const isLineComment = text.trimStart().startsWith('//')
      const last = headerBlocks[headerBlocks.length - 1]
      if (
        isLineComment &&
        last !== undefined &&
        last.text.trimStart().startsWith('//') &&
        startLine === last.endLine + 1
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
      firstDeclarationLine = child.range().start.line + 1
      break
    }
  }

  return extractFileDescription({ headerBlocks, firstDeclarationLine })
}

/**
 * Extracts the cleaned documentation comment immediately preceding a declaration node.
 * Handles export statements, ambient declarations, variable declarations, and preceding
 * decorators before checking adjacent comment siblings.
 * @param node - The AST node representing the declaration.
 * @returns Cleaned comment text, or undefined if no comment is attached to the node.
 */
function extractComment(node: SgNode): string | undefined {
  let target: SgNode = node
  let parent = target.parent()

  if (parent && nodeKind(target) === 'variable_declarator') {
    const declParentKind = nodeKind(parent)
    if (declParentKind === 'lexical_declaration' || declParentKind === 'variable_declaration') {
      target = parent
      parent = target.parent()
    }
  }

  if (parent && nodeKind(parent) === 'ambient_declaration') {
    target = parent
    parent = target.parent()
  }

  if (parent && nodeKind(parent) === 'export_statement') {
    target = parent
  }

  let anchorStartLine = target.range().start.line
  let prev = target.prev()
  while (prev && nodeKind(prev) === 'decorator') {
    anchorStartLine = prev.range().start.line
    prev = prev.prev()
  }

  if (!prev || nodeKind(prev) !== 'comment') {
    return undefined
  }

  // A comment separated by a blank line is detached (e.g. a file-level header comment).
  const prevRange = prev.range()
  if (prevRange.end.line + 1 < anchorStartLine) {
    return undefined
  }

  const prevText = prev.text()
  if (!prevText.trimStart().startsWith('//')) {
    return cleanCommentText(prevText)
  }

  const lines: string[] = [prevText]
  let currentStartLine = prevRange.start.line
  let cursor = prev.prev()
  while (cursor && nodeKind(cursor) === 'comment') {
    const cursorText = cursor.text()
    if (!cursorText.trimStart().startsWith('//')) break
    const cursorRange = cursor.range()
    if (cursorRange.end.line + 1 !== currentStartLine) break
    lines.unshift(cursorText)
    currentStartLine = cursorRange.start.line
    cursor = cursor.prev()
  }

  return cleanCommentText(lines.join('\n'))
}

const TS_CALLABLE_VALUE_KINDS: ReadonlySet<string> = new Set([
  'arrow_function',
  'function',
  'function_expression',
  'generator_function',
])

const TS_CALLABLE_DECL_KINDS: ReadonlySet<string> = new Set([
  'function_declaration',
  'generator_function_declaration',
  'function_signature',
  'method_definition',
  'method_signature',
  'abstract_method_signature',
  ...TS_CALLABLE_VALUE_KINDS,
])

const TS_OWN_BODY_STOP_KINDS: ReadonlySet<string> = new Set([
  ...TS_CALLABLE_DECL_KINDS,
  'class_declaration',
  'abstract_class_declaration',
  'class',
])

const TS_NON_PRINCIPAL_TYPES: ReadonlySet<string> = new Set([
  'void',
  'never',
  'any',
  'unknown',
  'string',
  'number',
  'boolean',
  'bigint',
  'symbol',
  'object',
  'null',
  'undefined',
  'true',
  'false',
])

/**
 * Returns the start index of a declaration excluding any leading decorator children.
 * @param node - AST declaration node.
 * @returns UTF-16 start index of the first non-decorator token.
 */
function declarationStartIndex(node: SgNode): number {
  for (const child of node.children()) {
    if (nodeKind(child) !== 'decorator') {
      return child.range().start.index
    }
  }
  return node.range().start.index
}

/**
 * Extracts the header text of a function or arrow expression without its body or trailing `=>`.
 * @param callableNode - Arrow function or function expression node.
 * @param content - Full source file text.
 * @returns Raw header slice before body.
 */
function extractCallableExpressionHeader(callableNode: SgNode, content: string): string {
  const start = declarationStartIndex(callableNode)
  if (nodeKind(callableNode) === 'arrow_function') {
    const arrowToken = callableNode.children().find((c) => nodeKind(c) === '=>')
    if (arrowToken) {
      return content.slice(start, arrowToken.range().start.index)
    }
  }
  const body = callableNode.field('body')
  const end = body ? body.range().start.index : callableNode.range().end.index
  return content.slice(start, end)
}

/**
 * Extracts the normalized native declaration header (`declarationText`) from a TypeScript/JavaScript
 * AST node, excluding decorators, bodies, trailing semicolons, and variable/property initializers.
 * @param node - AST node representing the symbol.
 * @param _kind - Extracted symbol kind.
 * @param content - Full source file text.
 * @param name - Symbol name.
 * @returns Normalized single-line declaration header, or undefined when empty.
 */
function extractDeclarationText(
  node: SgNode,
  _kind: SymbolKind,
  content: string,
  name: string,
): string | undefined {
  const k = nodeKind(node)
  const parent = node.parent()
  const isAmbient = parent !== null && nodeKind(parent) === 'ambient_declaration'
  const ambientPrefix = isAmbient ? 'declare ' : ''

  if (
    k === 'function_declaration' ||
    k === 'generator_function_declaration' ||
    k === 'function_signature' ||
    k === 'method_definition' ||
    k === 'method_signature' ||
    k === 'abstract_method_signature'
  ) {
    const start = declarationStartIndex(node)
    const body = node.field('body')
    const end = body ? body.range().start.index : node.range().end.index
    const slice = content.slice(start, end)
    const raw =
      ambientPrefix.length > 0 && !slice.trimStart().startsWith('declare ')
        ? `${ambientPrefix}${slice}`
        : slice
    return normalizeContractText(raw)
  }

  if (
    k === 'class_declaration' ||
    k === 'abstract_class_declaration' ||
    k === 'interface_declaration' ||
    k === 'enum_declaration'
  ) {
    const start = declarationStartIndex(node)
    const body =
      node.field('body') ??
      node
        .children()
        .find(
          (c) =>
            nodeKind(c) === 'class_body' ||
            nodeKind(c) === 'interface_body' ||
            nodeKind(c) === 'enum_body',
        )
    const end = body ? body.range().start.index : node.range().end.index
    const slice = content.slice(start, end)
    const raw =
      ambientPrefix.length > 0 && !slice.trimStart().startsWith('declare ')
        ? `${ambientPrefix}${slice}`
        : slice
    return normalizeContractText(raw)
  }

  if (k === 'type_alias_declaration') {
    const start = declarationStartIndex(node)
    const slice = content.slice(start, node.range().end.index)
    const raw =
      ambientPrefix.length > 0 && !slice.trimStart().startsWith('declare ')
        ? `${ambientPrefix}${slice}`
        : slice
    return normalizeContractText(raw)
  }

  if (k === 'property_signature') {
    const start = declarationStartIndex(node)
    return normalizeContractText(content.slice(start, node.range().end.index))
  }

  if (k === 'field_definition' || k === 'public_field_definition') {
    const start = declarationStartIndex(node)
    const valueNode = node.field('value')
    if (valueNode && TS_CALLABLE_VALUE_KINDS.has(nodeKind(valueNode))) {
      const eqToken = node.children().find((c) => nodeKind(c) === '=')
      const lhsEnd = eqToken ? eqToken.range().start.index : valueNode.range().start.index
      const lhs = content.slice(start, lhsEnd).replace(/=\s*$/, '').trim()
      const rhs = extractCallableExpressionHeader(valueNode, content).trim()
      return normalizeContractText(`${lhs} = ${rhs}`)
    }
    if (valueNode) {
      const eqToken = node.children().find((c) => nodeKind(c) === '=')
      const end = eqToken ? eqToken.range().start.index : valueNode.range().start.index
      return normalizeContractText(content.slice(start, end).replace(/=\s*$/, ''))
    }
    return normalizeContractText(content.slice(start, node.range().end.index))
  }

  if (k === 'variable_declarator') {
    const declParent = node.parent()
    const declParentKind = declParent ? nodeKind(declParent) : ''
    const kw =
      declParent &&
      (declParentKind === 'lexical_declaration' || declParentKind === 'variable_declaration')
        ? (declParent.children()[0]?.text().trim() ?? 'const')
        : 'const'
    const declGrandParent = declParent?.parent()
    const isDeclAmbient =
      declGrandParent !== null &&
      declGrandParent !== undefined &&
      nodeKind(declGrandParent) === 'ambient_declaration'
    const prefix = `${isDeclAmbient ? 'declare ' : ''}${kw} `

    const nameNode = node.field('name')
    if (nameNode && nodeKind(nameNode) !== 'identifier') {
      return normalizeContractText(`${prefix}${name}`)
    }

    const start = node.range().start.index
    const valueNode = node.field('value')
    if (valueNode && TS_CALLABLE_VALUE_KINDS.has(nodeKind(valueNode))) {
      const eqToken = node.children().find((c) => nodeKind(c) === '=')
      const lhsEnd = eqToken ? eqToken.range().start.index : valueNode.range().start.index
      const lhs = content.slice(start, lhsEnd).replace(/=\s*$/, '').trim()
      const rhs = extractCallableExpressionHeader(valueNode, content).trim()
      return normalizeContractText(`${prefix}${lhs} = ${rhs}`)
    }
    if (valueNode) {
      const eqToken = node.children().find((c) => nodeKind(c) === '=')
      const end = eqToken ? eqToken.range().start.index : valueNode.range().start.index
      const lhs = content.slice(start, end).replace(/=\s*$/, '').trim()
      return normalizeContractText(`${prefix}${lhs}`)
    }
    return normalizeContractText(`${prefix}${content.slice(start, node.range().end.index)}`)
  }

  if (k === 'enum_assignment') {
    const nameNode = node.field('name')
    return normalizeContractText(nameNode ? nameNode.text() : name)
  }

  if (k === 'property_identifier') {
    return normalizeContractText(node.text())
  }

  if (k === 'pair' || k === 'property_definition') {
    const keyNode = node.field('key')
    const valueNode = node.field('value')
    const keyText = keyNode ? keyNode.text().trim() : name
    if (valueNode && TS_CALLABLE_VALUE_KINDS.has(nodeKind(valueNode))) {
      const rhs = extractCallableExpressionHeader(valueNode, content).trim()
      return normalizeContractText(`${keyText}: ${rhs}`)
    }
    return normalizeContractText(keyText)
  }

  if (k === 'assignment_expression') {
    const left = node.field('left')
    const right = node.field('right')
    const leftText = left ? left.text().trim() : name
    if (right && TS_CALLABLE_VALUE_KINDS.has(nodeKind(right))) {
      const rhs = extractCallableExpressionHeader(right, content).trim()
      return normalizeContractText(`${leftText} = ${rhs}`)
    }
    return normalizeContractText(leftText)
  }

  if (TS_CALLABLE_VALUE_KINDS.has(k)) {
    return normalizeContractText(extractCallableExpressionHeader(node, content))
  }

  return undefined
}

/**
 * Resolves the underlying callable AST node for a declaration node, if it represents a callable.
 * @param node - Declaration AST node.
 * @returns The callable node, or undefined when the symbol is not callable.
 */
function resolveCallableNode(node: SgNode): SgNode | undefined {
  const k = nodeKind(node)
  if (TS_CALLABLE_DECL_KINDS.has(k)) return node
  if (
    k === 'variable_declarator' ||
    k === 'field_definition' ||
    k === 'public_field_definition' ||
    k === 'pair' ||
    k === 'property_definition'
  ) {
    const value = node.field('value')
    if (value && TS_CALLABLE_VALUE_KINDS.has(nodeKind(value))) return value
  }
  if (k === 'assignment_expression') {
    const right = node.field('right')
    if (right && TS_CALLABLE_VALUE_KINDS.has(nodeKind(right))) return right
  }
  return undefined
}

/**
 * Extracts balanced `{...}` content starting at `openBraceIndex`.
 * @param text - Line or string containing `{...}`.
 * @param openBraceIndex - Index of the opening `{`.
 * @returns Inner substring, or undefined if braces are unbalanced.
 */
function extractBalancedBraceContent(text: string, openBraceIndex: number): string | undefined {
  if (text[openBraceIndex] !== '{') return undefined
  let depth = 0
  for (let i = openBraceIndex; i < text.length; i++) {
    const ch = text[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        return text.slice(openBraceIndex + 1, i)
      }
    }
  }
  return undefined
}

/**
 * Splits a TypeScript type expression by a single-character top-level delimiter,
 * respecting nested `<...>`, `(...)`, `{...}`, `[...]`, and `=>` arrows.
 * @param text - Type expression text.
 * @param delimiter - Single-character delimiter (e.g. `'|'`).
 * @returns Trimmed non-empty segments.
 */
function splitTopLevelType(text: string, delimiter: string): string[] {
  const parts: string[] = []
  let angle = 0
  let paren = 0
  let brace = 0
  let bracket = 0
  let start = 0

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '=' && text[i + 1] === '>') {
      i++
      continue
    }
    if (ch === '<') angle++
    else if (ch === '>' && angle > 0) angle--
    else if (ch === '(') paren++
    else if (ch === ')' && paren > 0) paren--
    else if (ch === '{') brace++
    else if (ch === '}' && brace > 0) brace--
    else if (ch === '[') bracket++
    else if (ch === ']' && bracket > 0) bracket--
    else if (ch === delimiter && angle === 0 && paren === 0 && brace === 0 && bracket === 0) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(text.slice(start).trim())
  return parts.filter((part) => part.length > 0)
}

/**
 * Strips matching outer parentheses from a type expression.
 * @param text - Trimmed type expression.
 * @returns Unwrapped expression.
 */
function stripOuterParens(text: string): string {
  let current = text.trim()
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0
    let wrapsEntire = true
    for (let i = 0; i < current.length; i++) {
      const ch = current[i]
      if (ch === '(') depth++
      else if (ch === ')') {
        depth--
        if (depth === 0 && i < current.length - 1) {
          wrapsEntire = false
          break
        }
      }
    }
    if (!wrapsEntire || depth !== 0) break
    current = current.slice(1, -1).trim()
  }
  return current
}

/**
 * Extracts the inner type argument of `Promise<Inner>` when `text` is a top-level `Promise<...>`.
 * @param text - Trimmed type expression.
 * @returns Inner type expression, or undefined when not a top-level `Promise<...>`.
 */
function unwrapPromiseType(text: string): string | undefined {
  if (!text.startsWith('Promise<') || !text.endsWith('>')) return undefined
  let depth = 0
  for (let i = 'Promise'.length; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '=' && text[i + 1] === '>') {
      i++
      continue
    }
    if (ch === '<') depth++
    else if (ch === '>') {
      depth--
      if (depth === 0) {
        return i === text.length - 1 ? text.slice('Promise<'.length, i).trim() : undefined
      }
    }
  }
  return undefined
}

/**
 * Strips trailing generic type arguments `<...>` from a simple or qualified type reference.
 * @param text - Trimmed single type expression.
 * @returns Base type name without generic arguments, or undefined if malformed.
 */
function stripTrailingTypeArgs(text: string): string | undefined {
  const ltIdx = text.indexOf('<')
  if (ltIdx === -1) return text
  if (!text.endsWith('>')) return undefined
  let depth = 0
  for (let i = ltIdx; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '=' && text[i + 1] === '>') {
      i++
      continue
    }
    if (ch === '<') depth++
    else if (ch === '>') {
      depth--
      if (depth === 0 && i < text.length - 1) return undefined
    }
  }
  return depth === 0 ? text.slice(0, ltIdx).trim() : undefined
}

/**
 * Extracts the unwrapped principal return type from a TypeScript type expression.
 * Unwraps `Promise<T>` (`requiresUnwrap: true`), strips `| null` / `| undefined`
 * (`requiresUnwrap: false`), and omits non-principal types (void, never, any, unknown,
 * primitives, multi-branch unions, arrays/tuples/objects/functions).
 * @param rawTypeText - Normalized return type expression text.
 * @returns Principal type reference metadata, or undefined when no single principal exists.
 */
function extractTsReturnPrincipal(
  rawTypeText: string,
):
  | { readonly typeName: string; readonly qualifier?: string; readonly requiresUnwrap: boolean }
  | undefined {
  let current = rawTypeText.trim()
  let requiresUnwrap = false

  for (let guard = 0; guard < 8; guard++) {
    current = stripOuterParens(current)
    if (current.length === 0) return undefined

    const unionParts = splitTopLevelType(current, '|')
    if (unionParts.length > 1) {
      const nonNullable = unionParts.filter((part) => {
        const cleaned = stripOuterParens(part)
        return cleaned !== 'null' && cleaned !== 'undefined'
      })
      if (nonNullable.length !== 1) return undefined
      current = nonNullable[0]!
      continue
    }

    const promiseInner = unwrapPromiseType(current)
    if (promiseInner !== undefined) {
      requiresUnwrap = true
      current = promiseInner
      continue
    }

    break
  }

  current = stripOuterParens(current)
  if (current.length === 0) return undefined
  // Reject arrays, tuples, object types, function types, intersections, literals, type operators
  if (
    current.endsWith('[]') ||
    current.startsWith('[') ||
    current.startsWith('{') ||
    current.includes('=>') ||
    splitTopLevelType(current, '&').length > 1
  ) {
    return undefined
  }

  const base = stripTrailingTypeArgs(current)
  if (base === undefined || base.length === 0) return undefined

  const segments = base.split('.')
  const typeName = segments[segments.length - 1]!
  if (!/^[A-Za-z_$][\w$]*$/.test(typeName)) return undefined
  if (TS_NON_PRINCIPAL_TYPES.has(typeName)) return undefined

  if (segments.length > 1) {
    const qualifierParts = segments.slice(0, -1)
    if (!qualifierParts.every((seg) => /^[A-Za-z_$][\w$]*$/.test(seg))) return undefined
    return {
      typeName,
      qualifier: qualifierParts.join('.'),
      requiresUnwrap,
    }
  }

  return { typeName, requiresUnwrap }
}

/**
 * Extracts a JSDoc `@returns` / `@return` type expression from cleaned comment text.
 * @param cleanedComment - Cleaned symbol comment text.
 * @returns Normalized return type text, or undefined if absent.
 */
function extractJsDocReturnType(cleanedComment: string | undefined): string | undefined {
  if (cleanedComment === undefined) return undefined
  for (const line of cleanedComment.split('\n')) {
    const match = /^\s*@returns?\s+\{/.exec(line)
    if (!match) continue
    const openIdx = line.indexOf('{', match.index)
    const inner = extractBalancedBraceContent(line, openIdx)
    const normalized = normalizeContractText(inner)
    if (normalized !== undefined) return normalized
  }
  return undefined
}

/**
 * Extracts JSDoc `@throws` / `@throw` / `@exception` type expressions from cleaned comment text.
 * @param cleanedComment - Cleaned symbol comment text.
 * @returns Ordered list of raw thrown type names.
 */
function extractJsDocThrowTypes(cleanedComment: string | undefined): string[] {
  if (cleanedComment === undefined) return []
  const results: string[] = []
  for (const line of cleanedComment.split('\n')) {
    const match = /^\s*@(?:throws?|exception)\s+\{/.exec(line)
    if (!match) continue
    const openIdx = line.indexOf('{', match.index)
    const inner = extractBalancedBraceContent(line, openIdx)
    if (inner === undefined) continue
    for (const part of splitTopLevelType(inner, '|')) {
      const cleaned = normalizeContractText(part)
      if (cleaned !== undefined) results.push(cleaned)
    }
  }
  return results
}

/**
 * Splits a simple or qualified error type reference (`Error` or `ns.Error`) into name and qualifier.
 * @param rawType - Raw type expression.
 * @returns Parsed `typeName` and optional `qualifier`, or undefined when not a named type.
 */
function parseNamedTypeRef(
  rawType: string,
):
  | { readonly typeName: string; readonly qualifier?: string; readonly displayName: string }
  | undefined {
  const base = stripTrailingTypeArgs(rawType.trim())
  if (base === undefined || base.length === 0) return undefined
  const segments = base.split('.')
  const typeName = segments[segments.length - 1]!
  if (!/^[A-Za-z_$][\w$]*$/.test(typeName)) return undefined
  if (segments.length > 1) {
    const qualifierParts = segments.slice(0, -1)
    if (!qualifierParts.every((seg) => /^[A-Za-z_$][\w$]*$/.test(seg))) return undefined
    const qualifier = qualifierParts.join('.')
    return { typeName, qualifier, displayName: `${qualifier}.${typeName}` }
  }
  return { typeName, displayName: typeName }
}

/**
 * Collects own-body `throw_statement` nodes inside a callable body without crossing into
 * nested functions, methods, or classes.
 * @param node - Current AST node inside the callable body.
 * @param results - Accumulator of own-body `throw_statement` nodes.
 */
function collectOwnBodyThrows(node: SgNode, results: SgNode[]): void {
  const k = nodeKind(node)
  if (k === 'throw_statement') {
    results.push(node)
    return
  }
  for (const child of node.children()) {
    if (TS_OWN_BODY_STOP_KINDS.has(nodeKind(child))) continue
    collectOwnBodyThrows(child, results)
  }
}

/**
 * Unwraps outer `parenthesized_expression` nodes around an expression.
 * @param node - Expression AST node.
 * @returns Unwrapped expression node.
 */
function unwrapParensNode(node: SgNode): SgNode {
  let current = node
  while (nodeKind(current) === 'parenthesized_expression') {
    const inner = current.children().find((c) => c.isNamed())
    if (!inner) break
    current = inner
  }
  return current
}

/**
 * Extracts return contract fields and optional `ReturnPrincipalReferenceFact` for a callable node.
 * Prefers native header return type over JSDoc `@returns`/`@return`.
 * @param node - Symbol AST node.
 * @param cleanedComment - Cleaned symbol comment.
 * @param filePath - Workspace-prefixed file path.
 * @returns Return contract fields and principal fact candidate (without `symbolId`).
 */
function extractReturnContract(
  node: SgNode,
  cleanedComment: string | undefined,
  filePath: string,
): {
  readonly returnTypeText?: string | undefined
  readonly returnTypeSupplement?: string | undefined
  readonly principal?: Omit<ReturnPrincipalReferenceFact, 'symbolId'> | undefined
} {
  const callableNode = resolveCallableNode(node)
  if (!callableNode) return {}

  const returnTypeNode = callableNode.field('return_type')
  if (returnTypeNode) {
    const rawText = returnTypeNode.text().replace(/^\s*:\s*/, '')
    const returnTypeText = normalizeContractText(rawText)
    if (returnTypeText === undefined) return {}
    const parsed = extractTsReturnPrincipal(returnTypeText)
    return {
      returnTypeText,
      returnTypeSupplement: undefined,
      ...(parsed !== undefined
        ? {
            principal: {
              filePath,
              typeName: parsed.typeName,
              ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
              requiresUnwrap: parsed.requiresUnwrap,
              location: locationOf(returnTypeNode, filePath),
            },
          }
        : {}),
    }
  }

  const jsDocReturn = extractJsDocReturnType(cleanedComment)
  if (jsDocReturn !== undefined) {
    const parsed = extractTsReturnPrincipal(jsDocReturn)
    return {
      returnTypeText: jsDocReturn,
      returnTypeSupplement: jsDocReturn,
      ...(parsed !== undefined
        ? {
            principal: {
              filePath,
              typeName: parsed.typeName,
              ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
              requiresUnwrap: parsed.requiresUnwrap,
              location: locationOf(node, filePath),
            },
          }
        : {}),
    }
  }

  return {}
}

/**
 * Extracts throws contract fields and `ThrowTypeFact` candidates for a callable node.
 * Combines own-body `throw new X(...)` and JSDoc `@throws` in canonical order (`body > documentation`),
 * deduplicated, while ignoring rethrown `catch` variables.
 * @param node - Symbol AST node.
 * @param cleanedComment - Cleaned symbol comment.
 * @param filePath - Workspace-prefixed file path.
 * @returns Throws contract fields and throw fact candidates (without `sourceSymbolId`).
 */
function extractThrowsContract(
  node: SgNode,
  cleanedComment: string | undefined,
  filePath: string,
): {
  readonly throwsText?: string | undefined
  readonly throwsSupplement?: string | undefined
  readonly throwFacts: readonly Omit<ThrowTypeFact, 'sourceSymbolId'>[]
} {
  const callableNode = resolveCallableNode(node)
  if (!callableNode) return { throwFacts: [] }

  const entries: Array<{ readonly displayName: string; readonly normalizedKey: string }> = []
  const throwFacts: Array<Omit<ThrowTypeFact, 'sourceSymbolId'>> = []
  const seenFactKey = new Set<string>()

  const body = callableNode.field('body')
  if (body) {
    const throwStatements: SgNode[] = []
    collectOwnBodyThrows(body, throwStatements)
    for (const stmt of throwStatements) {
      const rawOperand = stmt.children().find((c) => c.isNamed())
      if (!rawOperand) continue
      const operand = unwrapParensNode(rawOperand)
      if (nodeKind(operand) === 'new_expression') {
        const ctor = operand.field('constructor')
        if (!ctor) continue
        const parsed = parseNamedTypeRef(ctor.text())
        if (!parsed) continue
        entries.push({ displayName: parsed.displayName, normalizedKey: parsed.displayName })
        const factKey = `body:${parsed.displayName}`
        if (!seenFactKey.has(factKey)) {
          seenFactKey.add(factKey)
          throwFacts.push({
            filePath,
            typeName: parsed.typeName,
            ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
            source: 'body',
            location: locationOf(operand, filePath),
          })
        }
      }
    }
  }

  for (const docType of extractJsDocThrowTypes(cleanedComment)) {
    const parsed = parseNamedTypeRef(docType)
    if (!parsed) continue
    entries.push({ displayName: parsed.displayName, normalizedKey: parsed.displayName })
    const factKey = `doc:${parsed.displayName}`
    if (!seenFactKey.has(factKey)) {
      seenFactKey.add(factKey)
      throwFacts.push({
        filePath,
        typeName: parsed.typeName,
        ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
        source: 'documentation',
        location: locationOf(node, filePath),
      })
    }
  }

  const throwsText = formatCanonicalThrows(entries)
  return {
    ...(throwsText !== undefined ? { throwsText, throwsSupplement: throwsText } : {}),
    throwFacts,
  }
}

/**
 * Checks whether a call expression is directly awaited (`await call()` or `await (call())`).
 * @param node - Call expression node.
 * @returns True when the call site applies `await`.
 */
function isAwaitedCall(node: SgNode): boolean {
  let parent = node.parent()
  while (parent && nodeKind(parent) === 'parenthesized_expression') {
    parent = parent.parent()
  }
  return parent !== null && nodeKind(parent) === 'await_expression'
}

/**
 * Checks whether a call or `new` expression is the direct operand of a `throw` statement
 * (including `throw new X(...)`, `throw factory()`, and `throw await factory()`).
 * @param node - Call or construction expression node.
 * @returns True when the node is the direct operand of a `throw_statement`.
 */
function isDirectThrowOperandCall(node: SgNode): boolean {
  let parent = node.parent()
  while (
    parent &&
    (nodeKind(parent) === 'parenthesized_expression' || nodeKind(parent) === 'await_expression')
  ) {
    parent = parent.parent()
  }
  return parent !== null && nodeKind(parent) === 'throw_statement'
}

/**
 * Determines whether a `let` or `var` binding declared by `declaratorNode` is reassigned
 * anywhere within its lexical/function scope.
 * @param declaratorNode - The `variable_declarator` node.
 * @param bindingName - Bound identifier name.
 * @param declKeyword - Declaration keyword (`const`, `let`, or `var`).
 * @returns True when the binding is reassigned (or mutated via `++`/`--`/for-in).
 */
function isBindingReassignedInScope(
  declaratorNode: SgNode,
  bindingName: string,
  declKeyword: string,
): boolean {
  if (declKeyword === 'const') return false

  const declNode = declaratorNode.parent()
  let scopeNode = declNode?.parent() ?? null
  while (scopeNode !== null) {
    const k = nodeKind(scopeNode)
    if (declKeyword === 'var') {
      if (FUNCTION_SCOPE_KINDS.has(k) || k === 'program') break
    } else {
      if (
        k === 'statement_block' ||
        k === 'for_statement' ||
        k === 'for_in_statement' ||
        k === 'switch_body' ||
        k === 'program'
      ) {
        break
      }
    }
    scopeNode = scopeNode.parent()
  }
  if (scopeNode === null) return true

  const declRange = declaratorNode.range()
  const isSameNode = (n: SgNode): boolean => {
    const nr = n.range()
    return nr.start.index === declRange.start.index && nr.end.index === declRange.end.index
  }

  const walk = (current: SgNode): boolean => {
    if (isSameNode(current)) return false
    const k = nodeKind(current)
    if (k === 'assignment_expression' || k === 'augmented_assignment_expression') {
      const left = current.field('left')
      if (left) {
        const lk = nodeKind(left)
        if (lk === 'identifier' && left.text().trim() === bindingName) return true
        if (lk === 'object_pattern' || lk === 'array_pattern') {
          const names = new Set<string>()
          collectBoundNames(left, names)
          if (names.has(bindingName)) return true
        }
      }
    } else if (k === 'update_expression') {
      const arg = current.field('argument')
      if (arg && nodeKind(arg) === 'identifier' && arg.text().trim() === bindingName) {
        return true
      }
    } else if (k === 'for_in_statement') {
      const left = current.field('left')
      if (left && nodeKind(left) === 'identifier' && left.text().trim() === bindingName) {
        return true
      }
    }

    for (const child of current.children()) {
      if (walk(child)) return true
    }
    return false
  }

  return walk(scopeNode)
}

/**
 * Computes the bound local identifier name when `callNode` directly initializes a
 * single-identifier `const`, or never-reassigned `let`/`var`, binding (excluding destructuring).
 * @param callNode - Call expression AST node.
 * @returns Binding name when proven never reassigned, or undefined.
 */
function computeAssignedBindingName(callNode: SgNode): string | undefined {
  let expr: SgNode = callNode
  let parent = expr.parent()
  while (
    parent &&
    (nodeKind(parent) === 'parenthesized_expression' || nodeKind(parent) === 'await_expression')
  ) {
    expr = parent
    parent = expr.parent()
  }
  if (!parent || nodeKind(parent) !== 'variable_declarator') return undefined

  const valueNode = parent.field('value')
  if (!valueNode) return undefined
  const valueRange = valueNode.range()
  const exprRange = expr.range()
  if (
    valueRange.start.index !== exprRange.start.index ||
    valueRange.end.index !== exprRange.end.index
  ) {
    return undefined
  }

  const nameNode = parent.field('name')
  if (!nameNode || nodeKind(nameNode) !== 'identifier') return undefined

  const bindingName = nameNode.text().trim()
  if (bindingName.length === 0) return undefined

  const declParent = parent.parent()
  if (!declParent) return undefined
  const declParentKind = nodeKind(declParent)
  if (declParentKind !== 'lexical_declaration' && declParentKind !== 'variable_declaration') {
    return undefined
  }

  const declKeyword = declParent.children()[0]?.text().trim() ?? ''
  if (declKeyword !== 'const' && declKeyword !== 'let' && declKeyword !== 'var') {
    return undefined
  }

  if (isBindingReassignedInScope(parent, bindingName, declKeyword)) {
    return undefined
  }

  return bindingName
}

/**
 * Returns the bound local identifier name if a call expression directly initializes a
 * single-identifier `const`, or never-reassigned `let`/`var`, binding (excluding destructuring).
 * When `cache` is provided, results are memoized by `${start.index}:${end.index}` so
 * scope reassignment analysis runs at most once per call expression.
 * @param callNode - Call expression AST node.
 * @param cache - Optional per-file memoization map keyed by node index range.
 * @returns Binding name when proven never reassigned, or undefined.
 */
function extractAssignedBindingName(
  callNode: SgNode,
  cache?: Map<string, string | null>,
): string | undefined {
  let cacheKey: string | undefined
  if (cache !== undefined) {
    const r = callNode.range()
    cacheKey = `${r.start.index}:${r.end.index}`
    const cached = cache.get(cacheKey)
    if (cached !== undefined) {
      return cached ?? undefined
    }
  }
  const result = computeAssignedBindingName(callNode)
  if (cache !== undefined && cacheKey !== undefined) {
    cache.set(cacheKey, result ?? null)
  }
  return result
}

const FUNCTION_SCOPE_KINDS = new Set([
  'function_declaration',
  'function_expression',
  'function',
  'generator_function',
  'generator_function_declaration',
  'arrow_function',
  'method_definition',
])

/**
 * Collects binding identifiers introduced by a parameter list or declaration pattern.
 * Type annotations and default values are skipped because they do not bind names.
 * @param node - Pattern or parameter subtree.
 * @param names - Accumulator of bound names.
 */
function collectBoundNames(node: SgNode, names: Set<string>): void {
  const kind = nodeKind(node)
  if (kind === 'type_annotation' || kind === 'type_parameters') return
  if (kind === 'identifier' || kind === 'shorthand_property_identifier_pattern') {
    names.add(node.text().trim())
    return
  }
  if (kind === 'required_parameter' || kind === 'optional_parameter') {
    const pattern = node.field('pattern')
    if (pattern !== null) collectBoundNames(pattern, names)
    return
  }
  if (kind === 'assignment_pattern' || kind === 'object_assignment_pattern') {
    const left = node.field('left')
    if (left !== null) collectBoundNames(left, names)
    return
  }
  if (kind === 'pair_pattern') {
    const value = node.field('value')
    if (value !== null) collectBoundNames(value, names)
    return
  }
  for (const child of node.children()) collectBoundNames(child, names)
}

/**
 * Reusable lexical binding lookup for TypeScript and JavaScript enclosing scopes.
 */
export interface TsLexicalBindingIndex {
  isBound(node: SgNode, name: string): boolean
}

/**
 * Creates one lazy lexical binding index caching bound names per function, block, or catch scope.
 * @param observer - Optional observer recording structural work.
 * @returns Lexical binding index.
 */
export function createTsLexicalBindingIndex(
  observer?: StructuralWorkObserver,
): TsLexicalBindingIndex {
  const scopeCache = new Map<string, ReadonlySet<string>>()

  const getScopeBoundNames = (scopeNode: SgNode): ReadonlySet<string> => {
    const r = scopeNode.range()
    const key = `${nodeKind(scopeNode)}:${r.start.index}:${r.end.index}`
    const cached = scopeCache.get(key)
    if (cached !== undefined) return cached

    observer?.record('lexical-scope-node-visited')
    const names = new Set<string>()
    const kind = nodeKind(scopeNode)

    if (FUNCTION_SCOPE_KINDS.has(kind)) {
      const params = scopeNode.field('parameters') ?? scopeNode.field('parameter')
      if (params !== null) collectBoundNames(params, names)
    } else if (kind === 'statement_block') {
      for (const statement of scopeNode.children()) {
        const statementKind = nodeKind(statement)
        if (statementKind === 'lexical_declaration' || statementKind === 'variable_declaration') {
          for (const declarator of statement.children()) {
            if (nodeKind(declarator) !== 'variable_declarator') continue
            const target = declarator.field('name')
            if (target !== null) collectBoundNames(target, names)
          }
        }
      }
    } else if (kind === 'catch_clause') {
      const parameter = scopeNode.field('parameter')
      if (parameter !== null) collectBoundNames(parameter, names)
    }

    scopeCache.set(key, names)
    return names
  }

  return {
    isBound(node: SgNode, name: string): boolean {
      let current = node.parent()
      while (current !== null) {
        const kind = nodeKind(current)
        if (
          FUNCTION_SCOPE_KINDS.has(kind) ||
          kind === 'statement_block' ||
          kind === 'catch_clause'
        ) {
          const bound = getScopeBoundNames(current)
          if (bound.has(name)) return true
        }
        current = current.parent()
      }
      return false
    },
  }
}

/**
 * Returns whether a call target name is rebound by a parameter or block-local declaration
 * that encloses the call, so the call cannot refer to an imported or outer declaration.
 * Module-level declarations never shadow, they are ordinary same-file targets.
 * @param node - Call or construction node.
 * @param name - Callee identifier.
 * @param bindings - Reusable lexical binding index for enclosing scopes.
 * @returns True when an enclosing function parameter or local declaration binds the name.
 */
function isShadowedByEnclosingScope(
  node: SgNode,
  name: string,
  bindings: TsLexicalBindingIndex,
): boolean {
  return bindings.isBound(node, name)
}

/**
 * Removes generic arguments and namespace qualifiers from a type reference.
 * @param reference - Raw type reference text.
 * @returns The normalized type name.
 */
function normalizeTypeReference(reference: string): string {
  // The written spelling is kept: `ns.Base` must not collapse into an unrelated `Base`.
  return reference
    .replace(/<[^>]+>/g, '')
    .trim()
    .replace(/\[\]$/g, '')
    .trim()
}

/**
 * Returns the parser range of each written type expression in a heritage clause.
 * Keywords, commas and type arguments are skipped; the ranges follow source order, the
 * same order as the parsed names. A clause whose expressions cannot be told apart yields
 * the whole clause range for every entry.
 * @param clause - `extends_clause`, `extends_type_clause` or `implements_clause` node.
 * @param count - Number of names parsed from the clause.
 * @returns One range per parsed name.
 */
function heritageExpressionRanges(clause: SgNode, count: number): SourceRange[] {
  const expressions = clause
    .children()
    .filter((child) => child.isNamed() && nodeKind(child) !== 'type_arguments')
  if (expressions.length >= count) return expressions.slice(0, count).map(rangeOf)
  const clauseRange = rangeOf(clause)
  return Array.from({ length: count }, () => clauseRange)
}

/**
 * Parses a comma-separated list of type references from a heritage clause.
 * @param clauseText - Clause text following `extends` or `implements`.
 * @returns Normalized type names.
 */
function parseTypeNames(clauseText: string | undefined): string[] {
  if (!clauseText) return []
  return clauseText
    .split(',')
    .map((entry) => normalizeTypeReference(entry))
    .filter((entry) => entry.length > 0)
}

const BUILTIN_TYPE_NAMES = new Set([
  'Array',
  'BigInt',
  'Boolean',
  'Date',
  'Error',
  'Map',
  'Number',
  'Object',
  'Promise',
  'Record',
  'Set',
  'String',
  'boolean',
  'number',
  'string',
  'symbol',
  'unknown',
  'void',
])

/**
 * Converts an AST node range into a source location.
 * @param node - AST node to locate.
 * @param filePath - Workspace-prefixed source path.
 * @returns Source location for the node.
 */
function locationOf(node: SgNode, filePath: string): SourceLocation {
  const r = node.range()
  return {
    filePath,
    line: r.start.line + 1,
    column: r.start.column,
    endLine: r.end.line + 1,
    endColumn: r.end.column,
  }
}

/**
 * Converts an AST node range into a source range.
 * @param node - AST node to locate.
 * @returns Source range for the node.
 */
function rangeOf(node: SgNode): SourceRange {
  const r = node.range()
  return {
    startLine: r.start.line + 1,
    startColumn: r.start.column,
    endLine: r.end.line + 1,
    endColumn: r.end.column,
  }
}

const TS_CALL_OR_NEW_KINDS: ReadonlySet<string> = new Set(['call_expression', 'new_expression'])

/**
 * Tests whether a subtree contains a call or construction expression.
 * @param node - Subtree root.
 * @returns Whether a call-like expression is present.
 */
function containsCallExpression(node: SgNode): boolean {
  return hasDescendantOfKind(node, TS_CALL_OR_NEW_KINDS)
}

/**
 * Extracts project type names from a TypeScript type expression.
 * @param typeText - Raw type expression.
 * @returns Unique non-built-in candidate type names.
 */
function extractTypeReferenceNames(typeText: string): string[] {
  const names = new Set<string>()
  const matches = typeText.matchAll(/[A-Za-z_$][\w$]*/g)
  for (const match of matches) {
    const name = match[0]
    if (!BUILTIN_TYPE_NAMES.has(name)) {
      names.add(name)
    }
  }
  return [...names]
}

const TS_CALLABLE_KINDS = new Set<SymbolKind>([SymbolKind.Function, SymbolKind.Method])

/**
 * Counts arguments in an AST arguments node, excluding punctuation and comments.
 * @param argsNode - Arguments node to inspect.
 * @returns Number of semantic arguments.
 */
function countAstArguments(argsNode: SgNode): number {
  let count = 0
  for (const child of argsNode.children()) {
    const k = nodeKind(child)
    if (k !== '(' && k !== ')' && k !== ',' && k !== 'comment') {
      count++
    }
  }
  return count
}

/**
 * Determines whether a pair/property-definition belongs to a supported named object declaration.
 * A property under an anonymous object used as an expression, return value, or argument is unsupported.
 * @param node - Pair or property-definition node.
 * @returns Whether the property has a supported named object owner.
 */
function isNamedObjectProperty(node: SgNode): boolean {
  let current = node.parent()
  while (current) {
    const kind = nodeKind(current)
    if (
      kind === 'arguments' ||
      kind === 'call_expression' ||
      kind === 'new_expression' ||
      kind === 'return_statement' ||
      kind === 'array' ||
      kind === 'binary_expression' ||
      kind === 'unary_expression' ||
      kind === 'await_expression'
    ) {
      return false
    }
    if (kind === 'variable_declarator') {
      const nameNode = current.field('name')
      return nameNode ? nodeKind(nameNode) === 'identifier' : false
    }
    if (kind === 'export_statement') {
      return true
    }
    current = current.parent()
  }
  return false
}

/**
 * Checks whether an arrow function or function expression is anonymous.
 * @param node - Callable node to inspect.
 * @returns Whether the callable lacks a stable declared owner.
 */
function isAnonymousCallable(node: SgNode): boolean {
  const parent = node.parent()
  if (!parent) return true
  const parentKind = nodeKind(parent)
  if (parentKind === 'variable_declarator') return false
  if (parentKind === 'assignment_expression') return false
  if (parentKind === 'public_field_definition' || parentKind === 'field_definition') return false
  if (parentKind === 'pair') return false
  return true
}

/**
 * Determines whether a call expression is a higher-order function invocation wrapping a function.
 * @param node - Call expression to inspect.
 * @returns Whether an argument contains a callable expression.
 */
function isHofCall(node: SgNode): boolean {
  if (nodeKind(node) !== 'call_expression') return false
  const args = node.field('arguments')
  if (!args) return false
  for (const child of args.children()) {
    const k = nodeKind(child)
    if (
      k === 'function' ||
      k === 'arrow_function' ||
      k === 'function_expression' ||
      k === 'generator_function'
    ) {
      return true
    }
    if (k === 'call_expression' && isHofCall(child)) {
      return true
    }
  }
  return false
}

/**
 * Represents a local class or interface declaration and the methods it owns.
 */
interface TsTypeDeclarationInfo {
  readonly name: string
  readonly symbolId: string
  readonly memberIdsByName: Record<string, string[]>
  readonly memberSymbolIds: readonly string[]
  readonly memberSemanticsById: Readonly<Record<string, MemberSemantics>>
  readonly extendsNames: readonly string[]
  readonly implementsNames: readonly string[]
  /** Parser range of each written `extends` type expression, aligned with `extendsNames`. */
  readonly extendsRanges: readonly SourceRange[]
  /** Parser range of each written `implements` type expression, aligned with `implementsNames`. */
  readonly implementsRanges: readonly SourceRange[]
}

/**
 * Supported TypeScript and JavaScript member node kinds inside classes and interfaces.
 */
export const TS_MEMBER_NODE_KINDS: ReadonlySet<string> = new Set([
  'method_definition',
  'method_signature',
  'abstract_method_signature',
  'property_signature',
  'field_definition',
  'public_field_definition',
  'property_definition',
])

const TS_SYMBOL_TARGET_KINDS: ReadonlySet<string> = new Set([
  'function_declaration',
  'generator_function_declaration',
  'function_signature',
  'class_declaration',
  'abstract_class_declaration',
  'type_alias_declaration',
  'interface_declaration',
  'enum_declaration',
  'lexical_declaration',
  'variable_declaration',
  'export_statement',
  'assignment_expression',
  'pair',
  'arrow_function',
  'function_expression',
  ...TS_MEMBER_NODE_KINDS,
])

const TS_CLASS_DECL_KINDS: ReadonlySet<string> = new Set([
  'class_declaration',
  'abstract_class_declaration',
])

const TS_TYPE_DECL_KINDS: ReadonlySet<string> = new Set([
  'class_declaration',
  'abstract_class_declaration',
  'interface_declaration',
])

const TS_PARAMETER_KINDS: ReadonlySet<string> = new Set([
  'required_parameter',
  'optional_parameter',
])

const TS_RETURN_TYPE_CALLABLE_KINDS: ReadonlySet<string> = new Set([
  'function_declaration',
  'generator_function_declaration',
  'function_signature',
  'method_definition',
  'method_signature',
  'abstract_method_signature',
  'arrow_function',
  'function_expression',
])

const TS_PROPERTY_TYPE_KINDS: ReadonlySet<string> = new Set([
  'property_signature',
  'field_definition',
  'public_field_definition',
])

const TS_INDEXED_KINDS: ReadonlySet<string> = new Set([
  ...TS_SYMBOL_TARGET_KINDS,
  ...TS_CALL_OR_NEW_KINDS,
  ...TS_CLASS_DECL_KINDS,
  ...TS_TYPE_DECL_KINDS,
  ...TS_PARAMETER_KINDS,
  ...TS_RETURN_TYPE_CALLABLE_KINDS,
  ...TS_PROPERTY_TYPE_KINDS,
  'variable_declarator',
  'type_alias_declaration',
])

/**
 * Direct member evidence associated with its declaring type owner.
 */
export interface TsDirectMemberEvidence {
  readonly ownerSymbolId: string
  readonly symbol: SymbolNode
  readonly node: SgNode
  readonly semantics: MemberSemantics
}

/**
 * Classifies a TypeScript member form from its declaring syntax.
 * @param node - Method definition, property signature, or field definition node.
 * @param name - Declared member name.
 * @returns Proven shared member form.
 */
export function typeScriptMemberSemantics(node: SgNode, name: string): MemberSemantics {
  if (name === 'constructor') return { kind: MemberKind.Constructor }
  const k = nodeKind(node)
  if (k === 'method_signature' || k === 'abstract_method_signature') {
    return { kind: MemberKind.Signature }
  }
  // Modifier keywords are parser tokens that precede the member name. A member merely named
  // `get`, `set`, or `static` has the name node first and no such token.
  const nameStart = node.field('name')?.range().start.index ?? Number.POSITIVE_INFINITY
  const leadingTokens = new Set<string>()
  for (const child of node.children()) {
    if (child.range().start.index >= nameStart) break
    leadingTokens.add(nodeKind(child))
  }
  const dispatch = leadingTokens.has('static') ? MemberDispatch.Static : MemberDispatch.Instance
  if (leadingTokens.has('get')) {
    return { kind: MemberKind.Property, dispatch, accessor: MemberAccessor.Get }
  }
  if (leadingTokens.has('set')) {
    return { kind: MemberKind.Property, dispatch, accessor: MemberAccessor.Set }
  }
  if (
    k === 'property_signature' ||
    k === 'field_definition' ||
    k === 'public_field_definition' ||
    k === 'property_definition'
  ) {
    const valueNode = node.field('value')
    if (valueNode && TS_CALLABLE_VALUE_KINDS.has(nodeKind(valueNode))) {
      return { kind: MemberKind.Method, dispatch }
    }
    return { kind: MemberKind.Property, dispatch }
  }
  return { kind: MemberKind.Method, dispatch }
}

/**
 * Collects direct member evidence for a TypeScript class or interface owner.
 * @param ownerNode - Class or interface AST node.
 * @param ownerSymbol - Extracted symbol for the owner.
 * @param declIndex - Declaration symbol index.
 * @param observer - Optional test observer recording structural work.
 * @returns Sorted array of direct member evidence.
 */
export function collectTsDirectMemberEvidence(
  ownerNode: SgNode,
  ownerSymbol: SymbolNode,
  declIndex: DeclarationSymbolIndex,
  observer?: StructuralWorkObserver,
): readonly TsDirectMemberEvidence[] {
  const body =
    ownerNode.field('body') ??
    ownerNode
      .children()
      .find(
        (c) =>
          nodeKind(c) === 'class_body' ||
          nodeKind(c) === 'interface_body' ||
          nodeKind(c) === 'object_type',
      )
  if (!body) return []

  const results: TsDirectMemberEvidence[] = []
  for (const child of body.children()) {
    observer?.record('owner-member-node-visited')
    const mk = nodeKind(child)
    if (!TS_MEMBER_NODE_KINDS.has(mk)) continue

    const nameNode = child.field('name')
    const name = nameNode ? nameNode.text().trim() : getName(child)
    if (!name) continue

    const start = child.range().start
    const line = start.line + 1
    const column = start.column

    let symbol = declIndex.find(SymbolKind.Method, name, line, column)
    if (!symbol) {
      symbol = declIndex.find(SymbolKind.Property, name, line, column)
    }
    if (!symbol) continue

    const semantics = typeScriptMemberSemantics(child, name)
    results.push({
      ownerSymbolId: ownerSymbol.id,
      symbol,
      node: child,
      semantics,
    })
  }

  results.sort((a, b) => {
    const lineDiff = a.symbol.line - b.symbol.line
    if (lineDiff !== 0) return lineDiff
    const colDiff = a.symbol.column - b.symbol.column
    if (colDiff !== 0) return colDiff
    return a.symbol.id.localeCompare(b.symbol.id)
  })

  return results
}

/** Session state key holding workspace code roots for the current indexing run. */
const WORKSPACE_CODE_ROOTS_KEY = 'typescript:workspace-code-roots'

/** Session state key holding canonical workspace code roots for deterministic nesting order. */
const WORKSPACE_CANONICAL_CODE_ROOTS_KEY = 'typescript:workspace-canonical-code-roots'

/** Session state key holding package manifests already read in the current indexing run. */
const PACKAGE_MANIFESTS_KEY = 'typescript:package-manifests'

/** Fields of a package manifest that decide its published entry. */
export interface PackageEntryManifest {
  readonly name: string
  readonly main?: string
  readonly exports?: unknown
  /** Canonical directory path of the matched `package.json`. */
  readonly packageRoot: string
  /** `codeRoot` relative to the manifest directory, forward slashes, '' when equal. */
  readonly codeRootOffset: string
}

/**
 * Returns run-scoped state kept on the index session rather than on the adapter instance.
 * @param session - Session owned by one indexing run.
 * @param key - State key.
 * @param create - Factory used the first time the key is requested.
 * @returns The session-scoped state value.
 */
function sessionScopedState<T>(session: IndexSession, key: string, create: () => T): T {
  const existing = session.getAdapterState<T>(key)
  if (existing !== undefined) return existing
  const created = create()
  session.setAdapterState(key, created)
  return created
}

/**
 * Reads a workspace package manifest once per run, before pass 2, and stores compact data on the session.
 * @param session - Session owned by one indexing run.
 * @param workspace - Workspace to prepare.
 * @param workspace.codeRoot - Workspace code root.
 * @param workspace.repoRoot - Optional repository root bounding the search.
 */
function prepareWorkspaceManifest(
  session: IndexSession,
  workspace: { readonly codeRoot: string; readonly repoRoot?: string },
): void {
  const manifests = sessionScopedState(
    session,
    PACKAGE_MANIFESTS_KEY,
    () => new Map<string, PackageEntryManifest | null>(),
  )
  if (manifests.has(workspace.codeRoot)) return
  const result = findPackageManifest<{
    readonly name: string
    readonly main?: string
    readonly exports?: unknown
  }>(
    workspace.codeRoot,
    'package.json',
    (content) => {
      try {
        const raw = JSON.parse(content) as {
          name?: unknown
          main?: unknown
          exports?: unknown
        }
        if (typeof raw.name === 'string' && raw.name.trim() !== '') {
          return {
            kind: 'match',
            value: {
              name: raw.name,
              ...(typeof raw.main === 'string' ? { main: raw.main } : {}),
              ...(raw.exports !== undefined && raw.exports !== null
                ? { exports: raw.exports }
                : {}),
            },
          }
        }
        return { kind: 'skip' }
      } catch {
        return { kind: 'skip' }
      }
    },
    workspace.repoRoot,
  )
  if (!result.match) {
    manifests.set(workspace.codeRoot, null)
    return
  }
  const canonicalPackageRoot = canonical(result.match.packageRoot)
  const codeRootOffset = relative(canonicalPackageRoot, canonical(workspace.codeRoot)).replaceAll(
    '\\',
    '/',
  )
  const compact: PackageEntryManifest = {
    name: result.match.value.name,
    ...(result.match.value.main !== undefined ? { main: result.match.value.main } : {}),
    ...(result.match.value.exports !== undefined ? { exports: result.match.value.exports } : {}),
    packageRoot: canonicalPackageRoot,
    codeRootOffset,
  }
  manifests.set(workspace.codeRoot, compact)
}

/** A local declaration published under an exported name (alias, default, or same name). */
interface TsExportBinding {
  readonly exportedName: string
  readonly localName: string
}

/** A statically named or star re-export retained for pass-2 target linking. */
interface TsReExportInfo {
  readonly specifier: string
  readonly importedName: string
  readonly exportedName: string
}

/**
 * Parser state representation for TypeScript.
 */
interface TypeScriptParserState {
  readonly kind: 'typescript'
  readonly exportedNames: readonly string[]
  readonly declarations: readonly TsTypeDeclarationInfo[]
  readonly reExports: readonly TsReExportInfo[]
}

/**
 * Language adapter for TypeScript, TSX, JavaScript, and JSX files.
 * Uses tree-sitter via ast-grep to extract symbols and relations from source code.
 */
export class TypeScriptLanguageAdapter implements LanguageAdapter {
  private readonly packageResolutionFacet: PackageResolutionFacet = {
    ecosystem: 'npm',
    identity: (codeRoot, repoRoot, report) => this.getPackageIdentity(codeRoot, repoRoot, report),
    prepare: (context) => {
      // Every workspace is prepared, including workspaces that were only hydrated in an
      // incremental run, so entry surfaces never depend on which files were analyzed.
      const roots = sessionScopedState(
        context.session,
        WORKSPACE_CODE_ROOTS_KEY,
        () => new Map<string, string>(),
      )
      const canonicalRoots = sessionScopedState(
        context.session,
        WORKSPACE_CANONICAL_CODE_ROOTS_KEY,
        () => new Map<string, string>(),
      )
      for (const workspace of context.workspaces) {
        roots.set(workspace.name, workspace.codeRoot)
        canonicalRoots.set(workspace.name, canonical(workspace.codeRoot))
        prepareWorkspaceManifest(context.session, workspace)
      }
    },
    matchSpecifier: (specifier, knownPackages) =>
      this.resolvePackageFromSpecifier(specifier, [...knownPackages]),
    entrySurface: (request) =>
      this.entryCandidatePaths(
        request.specifier,
        request.packageName,
        request.packageRoot,
        request.workspaces,
        request.session,
      ).map((filePath) => ({ filePath, surface: filePath })),
  }

  /**
   * Package identity, specifier matching, manifest preparation, and the published entry surface.
   * @returns The facet this adapter provides.
   */
  get packageResolution(): PackageResolutionFacet {
    return this.packageResolutionFacet
  }

  private readonly relativeImportResolutionFacet: RelativeImportResolutionFacet = {
    resolve: (fromFile, specifier) => this.resolveRelativeImportPath(fromFile, specifier),
  }

  /**
   * Relative module specifier to candidate files.
   * @returns The facet this adapter provides.
   */
  get relativeImportResolution(): RelativeImportResolutionFacet {
    return this.relativeImportResolutionFacet
  }

  private readonly symbolReferenceSyntaxFacet: SymbolReferenceSyntaxFacet = {
    parse: (text) => this.parseSymbolReference(text),
    render: (symbol, ownerPath) => this.renderSymbolReference(symbol, ownerPath),
  }

  /**
   * Dotted member reference syntax.
   * @returns The facet this adapter provides.
   */
  get symbolReferenceSyntax(): SymbolReferenceSyntaxFacet {
    return this.symbolReferenceSyntaxFacet
  }

  private readonly reExportLinkingFacet: ReExportLinkingFacet = {
    link: (context) => this.linkReExports(context),
  }

  /**
   * Named and star re-export linking.
   * @returns The facet this adapter provides.
   */
  get reExportLinking(): ReExportLinkingFacet {
    return this.reExportLinkingFacet
  }

  /**
   * Declares deterministic TypeScript and JavaScript reference semantics.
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
   * Declares parser authority and callable container policy for TypeScript/JavaScript.
   * @returns TypeScript and JavaScript declaration policy.
   */
  declarationPolicy(): AdapterDeclarationPolicy {
    return {
      languageIds: this.languages(),
      callableContainerKinds: TS_CALLABLE_KINDS,
      supportsLogicalDeclarationGroups: true,
      supportsPhysicalOnlyDeclarations: true,
      structuralFactsAreParserAuthoritative: true,
    }
  }
  /**
   * Returns the language identifiers this adapter handles.
   * @returns An array of supported language strings.
   */
  languages(): string[] {
    return ['typescript', 'tsx', 'javascript', 'jsx']
  }

  /**
   * Parses one TypeScript dotted member spelling.
   * @param text - Human reference text.
   * @returns One owner-then-member candidate, or none for dynamic text and canonical ids.
   */
  private parseSymbolReference(text: string): ParsedSymbolReference {
    return parseDottedMemberReference(text)
  }

  /**
   * Renders a TypeScript member with the generic dotted spelling.
   * @param symbol - Logical symbol.
   * @param ownerPath - Owner simple names.
   * @returns Generic and identical native spelling.
   */
  private renderSymbolReference(
    symbol: LogicalSymbol,
    ownerPath: readonly string[],
  ): { readonly generic: string; readonly native: string } {
    const generic = renderDottedMemberReference(symbol, ownerPath).generic
    return { generic, native: generic }
  }

  /**
   * Returns the file extension to language ID mapping for TypeScript/JavaScript.
   * @returns Extension-to-language map.
   */
  extensions(): Record<string, string> {
    return { '.ts': 'typescript', '.tsx': 'tsx', '.js': 'javascript', '.jsx': 'jsx' }
  }

  /**
   * Analyzes a TypeScript file.
   * @param filePath - File path.
   * @param content - File content.
   * @param context - The adapter analyze context.
   * @returns Extracted file analysis draft.
   */
  analyzeFile(
    filePath: string,
    content: string,
    context: AdapterAnalyzeContext,
  ): FileAnalysisDraft {
    const lang = langForFile(filePath)
    const sgRoot = parse(lang, content)
    // Register the parsed root in the session's parser resource scope for epoch lifecycle management.
    context.session.parserResources.register(sgRoot)
    if (context.codeRoot !== undefined) {
      sessionScopedState(
        context.session,
        WORKSPACE_CODE_ROOTS_KEY,
        () => new Map<string, string>(),
      ).set(context.workspaceName, context.codeRoot)
      prepareWorkspaceManifest(context.session, {
        codeRoot: context.codeRoot,
        ...(context.repoRoot !== undefined ? { repoRoot: context.repoRoot } : {}),
      })
    }
    const root = sgRoot.root()
    const astIndex = buildAstKindIndex(root, TS_INDEXED_KINDS)
    const fileDescription = extractTsFileDescription(root)
    const symbols: SymbolNode[] = []
    const returnPrincipalFacts: ReturnPrincipalReferenceFact[] = []
    const throwFacts: ThrowTypeFact[] = []
    const seenSymbol = new Set<string>()
    const exportedNames = new Set<string>()
    const exportBindings: TsExportBinding[] = []
    const reExports: TsReExportInfo[] = []
    const signatureSymbolIds = new Set<string>()

    const addSymbol = (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ): SymbolNode | undefined => {
      if (!selectionNode) return undefined
      const nr = node.range()
      const line = nr.start.line + 1
      const col = nr.start.column
      const key = `${kind}:${name}:${line}:${col}`
      if (seenSymbol.has(key)) return undefined
      const declarationText = extractDeclarationText(node, kind, content, name)
      const returnContract = extractReturnContract(node, comment, filePath)
      const throwsContract = extractThrowsContract(node, comment, filePath)
      const sr = selectionNode.range()
      try {
        const symbol = createSymbolNode({
          name,
          kind,
          filePath,
          line,
          column: col,
          endLine: nr.end.line + 1,
          endColumn: nr.end.column,
          selectionRange: {
            startLine: sr.start.line + 1,
            startColumn: sr.start.column,
            endLine: sr.end.line + 1,
            endColumn: sr.end.column,
          },
          comment,
          ...(declarationText !== undefined ? { declarationText } : {}),
          ...(returnContract.returnTypeText !== undefined
            ? { returnTypeText: returnContract.returnTypeText }
            : {}),
          ...(returnContract.returnTypeSupplement !== undefined
            ? { returnTypeSupplement: returnContract.returnTypeSupplement }
            : {}),
          ...(throwsContract.throwsText !== undefined
            ? { throwsText: throwsContract.throwsText }
            : {}),
          ...(throwsContract.throwsSupplement !== undefined
            ? { throwsSupplement: throwsContract.throwsSupplement }
            : {}),
        })
        seenSymbol.add(key)
        symbols.push(symbol)
        if (returnContract.principal !== undefined) {
          returnPrincipalFacts.push({
            symbolId: symbol.id,
            ...returnContract.principal,
          })
        }
        for (const throwFact of throwsContract.throwFacts) {
          throwFacts.push({
            sourceSymbolId: symbol.id,
            ...throwFact,
          })
        }
        return symbol
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
        return undefined
      }
    }

    const allNodes = astIndex.getMany(TS_SYMBOL_TARGET_KINDS)

    for (const node of allNodes) {
      switch (nodeKind(node)) {
        case 'function_declaration':
        case 'generator_function_declaration': {
          const name = getName(node)
          if (name) {
            const sym = addSymbol(
              name,
              SymbolKind.Function,
              node,
              node.field('name'),
              extractComment(node),
            )
            if (sym && node.field('body') === null) {
              signatureSymbolIds.add(sym.id)
            }
          }
          break
        }
        case 'function_signature': {
          const name = getName(node)
          if (name) {
            const sym = addSymbol(
              name,
              SymbolKind.Function,
              node,
              node.field('name'),
              extractComment(node),
            )
            if (sym) {
              signatureSymbolIds.add(sym.id)
            }
          }
          break
        }
        case 'class_declaration':
        case 'abstract_class_declaration': {
          const name = getName(node)
          if (name)
            addSymbol(name, SymbolKind.Class, node, node.field('name'), extractComment(node))
          break
        }
        case 'method_definition': {
          const name = getName(node)
          if (name) {
            const sym = addSymbol(
              name,
              SymbolKind.Method,
              node,
              node.field('name'),
              extractComment(node),
            )
            if (sym && node.field('body') === null) {
              signatureSymbolIds.add(sym.id)
            }
          }
          break
        }
        case 'method_signature':
        case 'abstract_method_signature': {
          const name = getName(node)
          if (name) {
            const sym = addSymbol(
              name,
              SymbolKind.Method,
              node,
              node.field('name'),
              extractComment(node),
            )
            if (sym) {
              signatureSymbolIds.add(sym.id)
            }
          }
          break
        }
        case 'property_signature': {
          const nameNode = node.field('name')
          const name = nameNode ? nameNode.text().trim() : getName(node)
          if (name) {
            addSymbol(name, SymbolKind.Property, node, nameNode, extractComment(node))
          }
          break
        }
        case 'type_alias_declaration': {
          const name = getName(node)
          if (name) addSymbol(name, SymbolKind.Type, node, node.field('name'), extractComment(node))
          break
        }
        case 'interface_declaration': {
          const name = getName(node)
          if (name)
            addSymbol(name, SymbolKind.Interface, node, node.field('name'), extractComment(node))
          break
        }
        case 'enum_declaration': {
          const name = getName(node)
          if (name) addSymbol(name, SymbolKind.Enum, node, node.field('name'), extractComment(node))
          const body = node.field('body')
          if (body) {
            for (const member of body.children()) {
              if (nodeKind(member) === 'enum_assignment') {
                const nameNode = member.field('name')
                const memberName = nameNode?.text().trim()
                if (memberName) {
                  addSymbol(
                    memberName,
                    SymbolKind.Property,
                    member,
                    nameNode,
                    extractComment(member),
                  )
                }
              } else if (nodeKind(member) === 'property_identifier') {
                const memberName = member.text().trim()
                if (memberName) {
                  addSymbol(memberName, SymbolKind.Property, member, member, extractComment(member))
                }
              }
            }
          }
          break
        }
        case 'lexical_declaration':
        case 'variable_declaration': {
          this.processVariableDeclaration(node, filePath, addSymbol)
          break
        }
        case 'export_statement': {
          const rawDecl = node.field('declaration')
          const decl =
            rawDecl && nodeKind(rawDecl) === 'ambient_declaration'
              ? (rawDecl.children().find((c) => c.isNamed()) ?? rawDecl)
              : rawDecl
          if (
            decl &&
            (nodeKind(decl) === 'lexical_declaration' || nodeKind(decl) === 'variable_declaration')
          ) {
            this.processExportedVariableDeclaration(decl, filePath, addSymbol)
          }
          break
        }
        case 'assignment_expression': {
          this.processAssignmentExpression(node, filePath, addSymbol, exportedNames)
          break
        }
        case 'field_definition':
        case 'public_field_definition': {
          this.processFieldDefinition(node, filePath, addSymbol)
          break
        }
        case 'pair':
        case 'property_definition': {
          this.processPairNode(node, filePath, addSymbol)
          break
        }
        case 'arrow_function':
        case 'function_expression': {
          if (isAnonymousCallable(node) && containsCallExpression(node)) {
            addSymbol('<anonymous>', SymbolKind.Function, node, node, extractComment(node))
          }
          break
        }
      }
    }

    const observer = getStructuralWorkObserver(this)
    const declarationIndex = createDeclarationSymbolIndex(symbols, observer)
    const callableIndex = createCallableContainmentIndex(
      symbols,
      { callableKinds: TS_CALLABLE_KINDS },
      observer,
    )
    const lexicalIndex = createTsLexicalBindingIndex(observer)

    const assignedBindingCache = new Map<string, string | null>()
    const imports = this.extractImportedNamesFromData(content, root, astIndex)
    const bindingFacts = this.extractBindingFactsFromData(
      filePath,
      content,
      symbols,
      imports,
      astIndex,
      assignedBindingCache,
    )
    const callFacts = this.extractCallFactsFromData(
      filePath,
      symbols,
      astIndex,
      callableIndex,
      lexicalIndex,
      assignedBindingCache,
    )

    const declarations = this.collectTypeDeclarations(astIndex, symbols, declarationIndex, observer)

    for (const child of root.children()) {
      if (nodeKind(child) !== 'export_statement') continue

      const isDefaultExport = child
        .children()
        .some((candidate) => nodeKind(candidate) === 'default')
      const rawDecl = child.field('declaration')
      const decl =
        rawDecl && nodeKind(rawDecl) === 'ambient_declaration'
          ? (rawDecl.children().find((c) => c.isNamed()) ?? rawDecl)
          : rawDecl
      if (decl) {
        const name = getName(decl)
        if (isDefaultExport) {
          // `export default function foo() {}` publishes `default`, not `foo`.
          if (name) exportBindings.push({ exportedName: 'default', localName: name })
        } else if (name) {
          exportedNames.add(name)
        }

        if (nodeKind(decl) === 'lexical_declaration' || nodeKind(decl) === 'variable_declaration') {
          for (const declarator of decl.children()) {
            if (nodeKind(declarator) === 'variable_declarator') {
              const varName = declarator.field('name')?.text()
              if (varName) exportedNames.add(varName)
            }
          }
        }
      } else if (isDefaultExport) {
        const value = child.field('value')
        if (value !== null && nodeKind(value) === 'identifier') {
          exportBindings.push({ exportedName: 'default', localName: value.text() })
        }
      }

      if (child.field('source') === null) {
        for (const specChild of child.children()) {
          if (nodeKind(specChild) !== 'export_clause') continue
          for (const specifier of specChild.children()) {
            if (nodeKind(specifier) !== 'export_specifier') continue
            const localName = specifier.field('name')?.text()
            const exportedName = specifier.field('alias')?.text() ?? localName
            if (localName !== undefined && exportedName !== undefined) {
              exportBindings.push({ exportedName, localName })
            }
          }
        }
      }

      const sourceNode = child.field('source')
      const source = sourceNode?.text().replace(/^['"]|['"]$/g, '')
      if (source) {
        const exportClause = child
          .children()
          .find((candidate) => nodeKind(candidate) === 'export_clause')
        if (exportClause) {
          for (const specifier of exportClause.children()) {
            if (nodeKind(specifier) !== 'export_specifier') continue
            const importedName = specifier.field('name')?.text()
            const exportedName = specifier.field('alias')?.text() ?? importedName
            if (importedName && exportedName) {
              reExports.push({ specifier: source, importedName, exportedName })
            }
          }
        } else if (child.text().trimStart().startsWith('export *')) {
          reExports.push({ specifier: source, importedName: '*', exportedName: '*' })
        }
      }
    }

    const symbolsWithParents = withEnclosingTypeParents(symbols)
    const referenceFacts = this.buildReferenceFacts(
      context.workspaceName,
      filePath,
      symbols,
      imports,
      exportedNames,
      exportBindings,
      reExports,
      declarations,
      signatureSymbolIds,
      symbolsWithParents,
    )

    return {
      language: filePath.endsWith('.jsx')
        ? 'jsx'
        : lang === Lang.TypeScript
          ? 'typescript'
          : lang === Lang.Tsx
            ? 'tsx'
            : 'javascript',
      ...(fileDescription !== undefined ? { fileDescription } : {}),
      symbols: symbolsWithParents,
      imports,
      bindingFacts,
      callFacts,
      ...(returnPrincipalFacts.length > 0 ? { returnPrincipalFacts } : {}),
      ...(throwFacts.length > 0 ? { throwFacts } : {}),
      referenceFacts,
      parserState: {
        kind: 'typescript',
        declarations,
        exportedNames: [...exportedNames],
        reExports,
      },
    }
  }

  /**
   * Builds conservative semantic facts from syntax already proven by this adapter.
   * @param workspace - Owning workspace.
   * @param filePath - Analyzed source path.
   * @param symbols - Extracted declarations.
   * @param imports - Extracted static imports.
   * @param exportedNames - Names proven to be exported by this module.
   * @param exportBindings - Local declarations published under an alias or `default`.
   * @param _reExports - Re-exports are linked later from parser state, not stored unresolved.
   * @param typeDeclarations - Syntax-proven local type owners and base clauses.
   * @param signatureSymbolIds - Symbol IDs that represent signatures rather than definitions.
   * @param symbolsWithParents - Precomputed `withEnclosingTypeParents(symbols)` result.
   * @returns Additive reference facts.
   */
  private buildReferenceFacts(
    workspace: string,
    filePath: string,
    symbols: readonly SymbolNode[],
    imports: readonly ImportDeclaration[],
    exportedNames: ReadonlySet<string>,
    exportBindings: readonly TsExportBinding[],
    _reExports: readonly TsReExportInfo[],
    typeDeclarations: readonly TsTypeDeclarationInfo[],
    signatureSymbolIds: ReadonlySet<string> = new Set(),
    symbolsWithParents: readonly SymbolNode[] = withEnclosingTypeParents(symbols),
  ): ReferenceFacts {
    const ownerByMemberId = new Map<string, string>()
    const semanticsByMemberId = new Map<string, MemberSemantics>()
    for (const declaration of typeDeclarations) {
      for (const methodId of declaration.memberSymbolIds) {
        ownerByMemberId.set(methodId, declaration.symbolId)
      }
      for (const [methodId, semantics] of Object.entries(declaration.memberSemanticsById)) {
        semanticsByMemberId.set(methodId, semantics)
      }
    }
    const implementedMethodKeys = new Set<string>()
    for (const declaration of typeDeclarations) {
      const memberIdSet = new Set(declaration.memberSymbolIds)
      for (const [memberName, memberIds] of Object.entries(declaration.memberIdsByName)) {
        for (const id of memberIds) {
          if (
            memberIdSet.has(id) &&
            !signatureSymbolIds.has(id) &&
            semanticsByMemberId.get(id)?.kind === MemberKind.Method
          ) {
            implementedMethodKeys.add(`${declaration.symbolId}\u0000${memberName}`)
            break
          }
        }
      }
    }
    const lexicalParentById = new Map(
      symbolsWithParents.map((symbol) => [symbol.id, symbol.parentId]),
    )
    const symbolKindById = new Map<string, SymbolKind>()
    const functionCountByName = new Map<string, number>()
    const topLevelSymbolsByName = new Map<string, SymbolNode[]>()
    for (const symbol of symbols) {
      symbolKindById.set(symbol.id, symbol.kind)
      if (symbol.kind === SymbolKind.Function && symbol.name !== '<anonymous>') {
        functionCountByName.set(symbol.name, (functionCountByName.get(symbol.name) ?? 0) + 1)
      }
      if (!ownerByMemberId.has(symbol.id)) {
        const list = topLevelSymbolsByName.get(symbol.name)
        if (list !== undefined) {
          list.push(symbol)
        } else {
          topLevelSymbolsByName.set(symbol.name, [symbol])
        }
      }
    }
    const descriptors = symbols.map((symbol) => {
      if (symbol.name === '<anonymous>') {
        return createPhysicalOnlyDeclarationDescriptor({
          symbol,
          reason: 'anonymous-callable',
        })
      }

      // A callable declared inside another routine is lexically scoped: equal names in sibling
      // routines or blocks are different functions, so no stable logical target exists for them.
      const lexicalParentId = lexicalParentById.get(symbol.id)
      const lexicalParentKind =
        lexicalParentId === undefined ? undefined : symbolKindById.get(lexicalParentId)
      if (
        symbol.kind === SymbolKind.Function &&
        (lexicalParentKind === SymbolKind.Function || lexicalParentKind === SymbolKind.Method)
      ) {
        return createPhysicalOnlyDeclarationDescriptor({
          symbol,
          reason: 'routine-local-callable',
        })
      }

      const isSignature =
        signatureSymbolIds.has(symbol.id) || symbol.comment?.includes('@signature')

      if (symbol.kind === SymbolKind.Method) {
        const ownerId = ownerByMemberId.get(symbol.id)
        let sem = semanticsByMemberId.get(symbol.id) ?? this.memberSemantics(symbol)

        // Check if this owner has an implementation for this method name
        const hasImplementation =
          ownerId !== undefined && implementedMethodKeys.has(`${ownerId}\u0000${symbol.name}`)

        // Normalize overload member semantics if there's an implementation in the class
        if (hasImplementation && sem?.kind === MemberKind.Signature) {
          sem = { kind: MemberKind.Method, dispatch: MemberDispatch.Instance }
        }

        const occurrenceForm = isSignature
          ? DeclarationOccurrenceForm.Signature
          : DeclarationOccurrenceForm.Definition
        const groupKey = ownerId ? `method:${ownerId}:${symbol.name}` : undefined

        return createAdapterDeclarationDescriptor({
          symbol,
          surface: filePath,
          space: this.symbolSpace(symbol.kind),
          ownerSymbolId: ownerId,
          requiresOwner: true,
          memberSemantics: sem,
          occurrenceForm,
          ...(groupKey === undefined ? {} : { groupKey }),
        })
      }

      if (symbol.kind === SymbolKind.Function) {
        const occurrenceForm = isSignature
          ? DeclarationOccurrenceForm.Signature
          : DeclarationOccurrenceForm.Definition
        const groupKey =
          (functionCountByName.get(symbol.name) ?? 0) > 1
            ? `function:${filePath}:${symbol.name}`
            : undefined

        return createAdapterDeclarationDescriptor({
          symbol,
          surface: filePath,
          space: this.symbolSpace(symbol.kind),
          ownerSymbolId: undefined,
          requiresOwner: false,
          memberSemantics: undefined,
          occurrenceForm,
          ...(groupKey === undefined ? {} : { groupKey }),
        })
      }

      if (symbol.kind === SymbolKind.Property) {
        // Fields, interface properties, and enum members are identified through their declaring
        // owner, so equal names in different owners never share a logical target.
        return createAdapterDeclarationDescriptor({
          symbol,
          surface: filePath,
          space: this.symbolSpace(symbol.kind),
          ownerSymbolId: ownerByMemberId.get(symbol.id) ?? lexicalParentId,
          requiresOwner: true,
          memberSemantics: semanticsByMemberId.get(symbol.id) ?? {
            kind: MemberKind.Property,
            dispatch: MemberDispatch.Instance,
          },
          occurrenceForm: DeclarationOccurrenceForm.Definition,
        })
      }

      return createAdapterDeclarationDescriptor({
        symbol,
        surface: filePath,
        space: this.symbolSpace(symbol.kind),
        ownerSymbolId: ownerByMemberId.get(symbol.id),
        requiresOwner: false,
        memberSemantics: semanticsByMemberId.get(symbol.id) ?? this.memberSemantics(symbol),
        occurrenceForm: DeclarationOccurrenceForm.Definition,
      })
    })

    const logicalFacts = buildLogicalDeclarationFacts({
      workspace,
      declarations: descriptors,
    })
    const localTypeByName = new Map(typeDeclarations.map((item) => [item.name, item]))
    const hierarchyDescriptors: AdapterHierarchyDescriptor[] = []
    for (const child of typeDeclarations) {
      child.extendsNames.forEach((name, precedence) => {
        const parent = name.includes('.') ? undefined : localTypeByName.get(name)
        if (parent) {
          hierarchyDescriptors.push({
            childSymbolId: child.symbolId,
            parentSymbolId: parent.symbolId,
            kind: 'extends',
            precedence,
          })
        }
      })
      child.implementsNames.forEach((name, precedence) => {
        const parent = name.includes('.') ? undefined : localTypeByName.get(name)
        if (parent) {
          hierarchyDescriptors.push({
            childSymbolId: child.symbolId,
            parentSymbolId: parent.symbolId,
            kind: 'implements',
            precedence,
          })
        }
      })
    }
    const hierarchyFacts = buildHierarchyReferenceFacts({
      hierarchy: hierarchyDescriptors,
      logicalBySymbolId: logicalFacts.logicalBySymbolId,
    })
    const routes: readonly TsExportBinding[] = [
      ...[...exportedNames].map((name) => ({ exportedName: name, localName: name })),
      ...exportBindings,
    ]
    const publicBindings = routes.flatMap((route) =>
      (topLevelSymbolsByName.get(route.localName) ?? []).map((symbol) =>
        createPublicBinding({
          surface: filePath,
          exportedName: route.exportedName,
          space: this.symbolSpace(symbol.kind),
          targetId: logicalFacts.logicalBySymbolId.get(symbol.id)?.id,
        }),
      ),
    )
    const localBindings = imports
      .filter((item) => item.localName.length > 0)
      .map((item) =>
        createLocalBinding({
          filePath,
          scopeId: 'module',
          localName: item.localName,
          // ImportDeclarationKind intentionally preserves syntax form, not TS's
          // separate type/value namespace. Unresolved imports therefore stay in
          // the value space until a later, proven binding fact selects otherwise.
          space: SymbolSpace.Value,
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
   * Maps a legacy symbol kind to a conservative namespace.
   * @param kind - Legacy symbol kind.
   * @returns Its conservative namespace.
   */
  private symbolSpace(kind: SymbolKind): SymbolSpace {
    if (kind === SymbolKind.Type || kind === SymbolKind.Interface || kind === SymbolKind.Class) {
      return SymbolSpace.Type
    }
    return SymbolSpace.Value
  }

  /**
   * Determines a proven member form from an extracted symbol.
   * @param symbol - Extracted symbol.
   * @returns Proven member form, if any.
   */
  private memberSemantics(symbol: SymbolNode): MemberSemantics | undefined {
    if (symbol.kind === SymbolKind.Method) {
      return { kind: MemberKind.Method, dispatch: MemberDispatch.Instance }
    }
    return undefined
  }

  /**
   * Resolves raw imports extracted in Pass 1 into symbol mappings and file dependencies.
   */
  /**
   * Resolves TypeScript imports.
   * @param analysis - File analysis.
   * @param context - Import resolution context.
   * @returns Resolved imports.
   */
  resolveImports(analysis: FileAnalysis, context: ImportResolutionContext): ResolvedImports {
    const importMap = new Map<string, string>()
    const fileImports: string[] = []
    const steps: ResolutionStep[] = []
    const diagnostics: ImportDiagnostic[] = []
    const { session, qualifiedNames } = context

    for (const imp of analysis.imports) {
      if (isFileOnlyImport(imp)) {
        if (imp.isRelative) {
          const resolved = this.resolveFileImport(imp, analysis.filePath, session)
          if (resolved !== undefined) fileImports.push(resolved)
        } else {
          this.resolvePackageFileImport(imp, analysis.filePath, context, fileImports, diagnostics)
        }
        continue
      }

      if (imp.isRelative) {
        const resolved = this.resolveRelativeImportPath(analysis.filePath, imp.specifier)
        const candidates = Array.isArray(resolved) ? resolved : [resolved]
        if (
          imp.kind === ImportDeclarationKind.Namespace ||
          imp.kind === ImportDeclarationKind.Default
        ) {
          const moduleFiles = candidates.filter(
            (candidate) => session.getFileId(candidate) !== undefined,
          )
          if (moduleFiles.length !== 1) continue
          const moduleFile = moduleFiles[0]!
          // A namespace or default import depends on the module itself.
          fileImports.push(moduleFile)
          if (imp.kind === ImportDeclarationKind.Default) {
            const allowedSpaces =
              imp.typeOnly === true ? [SymbolSpace.Type] : [SymbolSpace.Value, SymbolSpace.Type]
            const target = this.findDefaultExportDeclaration(session, moduleFile, allowedSpaces)
            if (target !== undefined) importMap.set(imp.localName, target)
          }
          continue
        }
        for (const candidatePath of candidates) {
          const target =
            session.findSymbolsByFile(candidatePath).find((s) => s.name === imp.originalName) ??
            this.resolveReExportedSymbol(session, candidatePath, imp.originalName, new Set())
          if (target) {
            importMap.set(imp.localName, target.id)
            fileImports.push(target.filePath)
            break
          }
        }
      } else {
        const qualifiedId = qualifiedNames.get(imp.specifier)
        if (qualifiedId) {
          importMap.set(imp.localName, qualifiedId)
          continue
        }

        this.resolvePackageImport(
          imp,
          analysis,
          context,
          importMap,
          fileImports,
          steps,
          diagnostics,
        )
      }
    }

    // A re-export is a file dependency: when the source module changes, the barrel that
    // republishes it must be re-linked, which the incremental closure learns from this edge.
    const state = analysis.parserState as TypeScriptParserState | undefined
    for (const reExport of state?.kind === 'typescript' ? state.reExports : []) {
      if (reExport.specifier.startsWith('.')) {
        const indexed = this.relativeCandidates(analysis.filePath, reExport.specifier).filter(
          (candidate) => session.getFileId(candidate) !== undefined,
        )
        if (indexed.length === 1) fileImports.push(indexed[0]!)
      } else {
        const entries = context.packageEntryFiles(reExport.specifier)
        if (entries.status === 'resolved') {
          for (const entry of entries.entries) fileImports.push(entry.filePath)
        }
      }
    }

    return { importMap, fileImports: [...new Set(fileImports)], steps, diagnostics }
  }

  /**
   * Records the file dependency of a side-effect, dynamic, or `require` package import.
   * @param imp - Import declaration with a non-relative specifier.
   * @param filePath - Importing file id.
   * @param context - Import resolution context.
   * @param fileImports - Receives the entry files the import depends on.
   * @param diagnostics - Receives the reason when the package cannot be resolved.
   */
  private resolvePackageFileImport(
    imp: ImportDeclaration,
    filePath: string,
    context: ImportResolutionContext,
    fileImports: string[],
    diagnostics: ImportDiagnostic[],
  ): void {
    const entries = context.packageEntryFiles(imp.specifier)
    if (entries.status === 'unresolved') {
      diagnostics.push({ filePath, specifier: imp.specifier, reason: entries.reason })
      return
    }
    for (const entry of entries.entries) fileImports.push(entry.filePath)
  }

  /**
   * Resolves one named, default, or namespace import of a package through its entry surface.
   *
   * A named import resolves only to a name that an entry file publishes; the imported name is
   * never searched among the target workspace's symbols.
   * @param imp - Import declaration with a non-relative specifier.
   * @param analysis - Analysis of the importing file.
   * @param context - Import resolution context.
   * @param importMap - Receives the local name to declaration mapping.
   * @param fileImports - Receives the entry files the import depends on.
   * @param steps - Receives the `import:package` provenance step.
   * @param diagnostics - Receives the reason when the import stays unresolved.
   */
  private resolvePackageImport(
    imp: ImportDeclaration,
    analysis: FileAnalysis,
    context: ImportResolutionContext,
    importMap: Map<string, string>,
    fileImports: string[],
    steps: ResolutionStep[],
    diagnostics: ImportDiagnostic[],
  ): void {
    if (
      imp.kind === ImportDeclarationKind.Namespace ||
      imp.kind === ImportDeclarationKind.Default
    ) {
      const entries = context.packageEntryFiles(imp.specifier)
      if (entries.status === 'unresolved') {
        diagnostics.push({
          filePath: analysis.filePath,
          specifier: imp.specifier,
          reason: entries.reason,
        })
        return
      }
      for (const entry of entries.entries) fileImports.push(entry.filePath)
      if (imp.kind === ImportDeclarationKind.Default) {
        // Bind only when the entry files declare exactly one default export.
        const allowedSpaces =
          imp.typeOnly === true ? [SymbolSpace.Type] : [SymbolSpace.Value, SymbolSpace.Type]
        const targets = new Set<string>()
        for (const entry of entries.entries) {
          const target = this.findDefaultExportDeclaration(
            context.session,
            entry.filePath,
            allowedSpaces,
          )
          if (target !== undefined) targets.add(target)
        }
        const [only] = [...targets]
        if (targets.size === 1 && only !== undefined) importMap.set(imp.localName, only)
      }
      return
    }
    // A local binding is created for every import in `analyzeFile`. Without it the import can
    // still resolve, but no provenance step can be linked to it.
    const localBinding = analysis.referenceFacts?.localBindings.find(
      (binding) => binding.scopeId === 'module' && binding.localName === imp.localName,
    )
    const result = context.resolvePackageExport({
      specifier: imp.specifier,
      exportedName: imp.originalName,
      spaces: imp.typeOnly === true ? [SymbolSpace.Type] : [SymbolSpace.Value, SymbolSpace.Type],
      fromFile: analysis.filePath,
      localBindingId: localBinding?.id ?? '',
    })
    if (result.status === 'unresolved') {
      diagnostics.push({
        filePath: analysis.filePath,
        specifier: imp.specifier,
        exportedName: imp.originalName,
        reason: result.reason,
      })
      return
    }
    importMap.set(imp.localName, result.targetSymbolId)
    fileImports.push(result.entryFile)
    if (localBinding !== undefined) steps.push(result.step)
  }

  /**
   * Resolves a heritage type name through imports using its written spelling.
   * An unqualified name uses the import map. `ns.Type` resolves only through a namespace
   * import of an indexed relative module, never through an unrelated simple name.
   * @param written - Type name as written in the `extends`/`implements` clause.
   * @param analysis - Analyzed file carrying its import declarations.
   * @param context - Relation build context holding resolved imports and the session.
   * @returns The imported declaration id, or undefined when no import proves it.
   */
  private resolveImportedTypeName(
    written: string,
    analysis: FileAnalysis,
    context: RelationBuildContext,
  ): string | undefined {
    if (!written.includes('.')) return context.resolvedImports.importMap.get(written)
    const [namespaceName, ...rest] = written.split('.')
    if (rest.length !== 1 || namespaceName === undefined) return undefined
    const typeName = rest[0]!
    const namespaceImport = analysis.imports.find(
      (declaration) =>
        declaration.kind === ImportDeclarationKind.Namespace &&
        declaration.localName === namespaceName &&
        declaration.isRelative,
    )
    if (namespaceImport === undefined) return undefined
    const resolved = this.resolveRelativeImportPath(analysis.filePath, namespaceImport.specifier)
    const candidates = (Array.isArray(resolved) ? resolved : [resolved]).filter(
      (candidate) => context.session.getFileId(candidate) !== undefined,
    )
    if (candidates.length !== 1) return undefined
    const file = candidates[0]!
    return (
      context.session.findSymbolsByFile(file).find((symbol) => symbol.name === typeName)?.id ??
      this.resolveReExportedSymbol(context.session, file, typeName, new Set())?.id
    )
  }

  /**
   * Finds the declaration published under `default` by one module.
   * @param session - Index session holding public bindings and declarations.
   * @param moduleFile - Indexed module file id.
   * @param allowedSpaces - Optional symbol spaces allowed for the default export.
   * @returns The default export's declaration id, or undefined for anonymous or absent defaults.
   */
  private findDefaultExportDeclaration(
    session: IndexSession,
    moduleFile: string,
    allowedSpaces?: readonly SymbolSpace[],
  ): string | undefined {
    const binding = session
      .getPublicBindings()
      .find((item) => item.surface === moduleFile && item.exportedName === 'default')
    if (binding?.targetId === undefined) return undefined
    if (allowedSpaces !== undefined && !allowedSpaces.includes(binding.space)) {
      return undefined
    }
    const fileSymbolIds = new Set(session.findSymbolsByFile(moduleFile).map((symbol) => symbol.id))
    return session
      .getDeclarationsByLogicalId()
      .get(binding.targetId)
      ?.find((declaration) => fileSymbolIds.has(declaration.symbolId))?.symbolId
  }

  /**
   * Follows statically declared TypeScript re-export routes to a source declaration.
   * @param session - Shared indexing session.
   * @param filePath - Public surface being imported.
   * @param exportedName - Name requested from that surface.
   * @param visited - Cycle guard for malformed re-export graphs.
   * @returns Proven source symbol, when one unique route is available.
   */
  private resolveReExportedSymbol(
    session: IndexSession,
    filePath: string,
    exportedName: string,
    visited: Set<string>,
  ): SymbolNode | undefined {
    const visitKey = JSON.stringify([filePath, exportedName])
    if (visited.has(visitKey)) return undefined
    visited.add(visitKey)

    const analysis = session.getAnalysis(filePath)
    const state = analysis?.parserState as TypeScriptParserState | undefined
    if (state?.kind !== 'typescript') return undefined
    const matches = (state.reExports ?? []).filter(
      (route) => route.exportedName === exportedName || route.exportedName === '*',
    )
    const targets: SymbolNode[] = []
    for (const route of matches) {
      const sourceName = route.importedName === '*' ? exportedName : route.importedName
      const resolved = this.resolveRelativeImportPath(filePath, route.specifier)
      const candidates = Array.isArray(resolved) ? resolved : [resolved]
      for (const candidatePath of candidates) {
        const target =
          session.findSymbolsByFile(candidatePath).find((symbol) => symbol.name === sourceName) ??
          this.resolveReExportedSymbol(session, candidatePath, sourceName, visited)
        if (target && !targets.some((candidate) => candidate.id === target.id)) targets.push(target)
      }
    }
    return targets.length === 1 ? targets[0] : undefined
  }

  /**
   * Resolves a file import.
   * @param imp - Import declaration.
   * @param filePath - Path of the file.
   * @param session - Index session.
   * @returns Resolved path, or undefined.
   */
  private resolveFileImport(
    imp: ImportDeclaration,
    filePath: string,
    session: IndexSession,
  ): string | undefined {
    if (imp.isRelative) {
      const resolved = this.resolveRelativeImportPath(filePath, imp.specifier)
      const candidates = Array.isArray(resolved) ? resolved : [resolved]
      return candidates.find((candidatePath) => session.findSymbolsByFile(candidatePath).length > 0)
    }

    return undefined
  }

  /**
   * Builds TypeScript relations.
   * @param analysis - File analysis.
   * @param context - Relation build context.
   * @returns Array of relations.
   */
  buildRelations(analysis: FileAnalysis, context: RelationBuildContext): Relation[] {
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

    const tsState = analysis.parserState as TypeScriptParserState | undefined
    const exportedNames = new Set(tsState?.exportedNames ?? [])
    for (const symbol of analysis.symbols) {
      if (exportedNames.has(symbol.name)) {
        relations.push(
          createRelation({
            source: analysis.filePath,
            target: symbol.id,
            type: RelationType.Exports,
          }),
        )
      }
    }

    const declarations = tsState?.declarations ?? []
    const declarationsByName = new Map<string, TsTypeDeclarationInfo>(
      declarations.map((declaration) => [declaration.name, declaration]),
    )
    const seen = new Set<string>()

    for (const declaration of declarations) {
      for (const [precedence, parentName] of declaration.extendsNames.entries()) {
        const importedId = this.resolveImportedTypeName(parentName, analysis, context)
        const targetId = importedId ?? declarationsByName.get(parentName)?.symbolId
        if (!targetId) continue

        const key = `${declaration.symbolId}:${RelationType.Extends}:${targetId}`
        if (!seen.has(key)) {
          seen.add(key)
          relations.push(
            createRelation({
              source: declaration.symbolId,
              target: targetId,
              type: RelationType.Extends,
              metadata:
                importedId === targetId && declaration.extendsRanges[precedence] !== undefined
                  ? createImportedHierarchyMetadata({
                      clauseRange: declaration.extendsRanges[precedence],
                      precedence,
                      requestedName: parentName,
                      resolvedTargetSymbolId: targetId,
                    })
                  : { precedence },
            }),
          )
        }

        const localTarget = declarationsByName.get(parentName)
        if (localTarget) {
          this.addOverrideRelations(
            declaration,
            localTarget,
            RelationType.Overrides,
            relations,
            seen,
          )
        }
      }

      for (const [precedence, contractName] of declaration.implementsNames.entries()) {
        const importedId = this.resolveImportedTypeName(contractName, analysis, context)
        const targetId = importedId ?? declarationsByName.get(contractName)?.symbolId
        if (!targetId) continue

        const key = `${declaration.symbolId}:${RelationType.Implements}:${targetId}`
        if (!seen.has(key)) {
          seen.add(key)
          relations.push(
            createRelation({
              source: declaration.symbolId,
              target: targetId,
              type: RelationType.Implements,
              metadata:
                importedId === targetId && declaration.implementsRanges[precedence] !== undefined
                  ? createImportedHierarchyMetadata({
                      clauseRange: declaration.implementsRanges[precedence],
                      precedence,
                      requestedName: contractName,
                      resolvedTargetSymbolId: targetId,
                    })
                  : { precedence },
            }),
          )
        }

        const localTarget = declarationsByName.get(contractName)
        if (localTarget) {
          this.addOverrideRelations(
            declaration,
            localTarget,
            RelationType.Overrides,
            relations,
            seen,
          )
        }
      }
    }

    for (const call of analysis.callFacts) {
      if (call.form === CallForm.Free && call.callerSymbolId) {
        const calleeId =
          context.resolvedImports.importMap.get(call.name) ??
          this.resolveVisibleFreeCallee(analysis.symbols, call.callerSymbolId, call.name)
        if (calleeId) {
          const key = `${call.callerSymbolId}->${calleeId}`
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

    context.session.addRelations(
      relations.filter(
        (relation) =>
          relation.type === RelationType.Extends || relation.type === RelationType.Implements,
      ),
    )
    return relations
  }

  /**
   * Resolves a bare-name call to a declaration that is lexically visible to its caller.
   *
   * Only a module-level callable, or a callable declared inside the caller or one of its
   * enclosing routines, can be the target of a free call. Members of classes and interfaces
   * are reached through a receiver, never by a bare name, and are never candidates.
   * @param symbols - Symbols declared in the file.
   * @param callerSymbolId - Routine that contains the call.
   * @param name - Called identifier.
   * @returns The visible callee symbol ID, or undefined when none is provable.
   */
  private resolveVisibleFreeCallee(
    symbols: readonly SymbolNode[],
    callerSymbolId: string,
    name: string,
  ): string | undefined {
    const byId = new Map(symbols.map((symbol) => [symbol.id, symbol]))
    const enclosingRoutines = new Set<string | undefined>([undefined])
    for (
      let current = byId.get(callerSymbolId);
      current !== undefined;
      current = current.parentId === undefined ? undefined : byId.get(current.parentId)
    ) {
      if (current.kind === SymbolKind.Function || current.kind === SymbolKind.Method) {
        enclosingRoutines.add(current.id)
      }
    }
    const visible = symbols.filter(
      (symbol) =>
        symbol.name === name &&
        (symbol.kind === SymbolKind.Function ||
          symbol.kind === SymbolKind.Variable ||
          symbol.kind === SymbolKind.Class) &&
        enclosingRoutines.has(symbol.parentId),
    )
    return visible.at(-1)?.id
  }

  /**
   * Processes a variable declaration node to extract function-assigned variables as symbols.
   * @param node - The variable declaration AST node.
   * @param filePath - Path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   */
  /**
   * Processes a variable declarator, extracting plain identifiers, destructuring patterns, or HOFs.
   * @param child - The variable declarator AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   * @param isExported - Whether the parent declaration is exported.
   */
  private processVariableDeclarator(
    child: SgNode,
    filePath: string,
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ) => void,
    isExported: boolean,
  ): void {
    const nameNode = child.field('name')
    if (!nameNode) return
    const kind = nodeKind(nameNode)

    if (kind === 'object_pattern' || kind === 'array_pattern') {
      const collectIdentifiers = (n: SgNode): void => {
        const nKind = nodeKind(n)
        if (
          nKind === 'shorthand_property_identifier_pattern' ||
          nKind === 'shorthand_property_identifier' ||
          nKind === 'identifier'
        ) {
          const idName = n.text().trim()
          if (idName) {
            addSymbol(idName, SymbolKind.Variable, child, n, extractComment(child))
          }
        }
        for (const c of n.children()) {
          collectIdentifiers(c)
        }
      }
      collectIdentifiers(nameNode)
      return
    }

    if (kind === 'identifier') {
      const name = nameNode.text().trim()
      const valueNode = child.field('value')
      if (valueNode) {
        const valKind = nodeKind(valueNode)
        if (
          valKind === 'arrow_function' ||
          valKind === 'function' ||
          valKind === 'function_expression' ||
          valKind === 'generator_function' ||
          (valKind === 'call_expression' && isHofCall(valueNode))
        ) {
          addSymbol(name, SymbolKind.Function, child, nameNode, extractComment(child))
        } else {
          if (isExported) {
            addSymbol(name, SymbolKind.Variable, child, nameNode, extractComment(child))
          }
        }
      } else {
        if (isExported) {
          addSymbol(name, SymbolKind.Variable, child, nameNode, extractComment(child))
        }
      }
    }
  }

  /**
   * Processes a variable declaration to extract function-assigned or plain variables.
   * @param node - The variable declaration AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   */
  private processVariableDeclaration(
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
      if (nodeKind(child) !== 'variable_declarator') continue
      this.processVariableDeclarator(child, filePath, addSymbol, false)
    }
  }

  /**
   * Processes an exported variable declaration to extract function-assigned or plain variables.
   * @param node - The variable declaration AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   */
  private processExportedVariableDeclaration(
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
      if (nodeKind(child) !== 'variable_declarator') continue
      this.processVariableDeclarator(child, filePath, addSymbol, true)
    }
  }

  /**
   * Processes assignment expressions (e.g. member assignments, prototype methods, CommonJS exports).
   * @param node - The assignment expression AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   * @param exportedNames - Set of exported symbol names for the file.
   */
  private processAssignmentExpression(
    node: SgNode,
    filePath: string,
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
    ) => void,
    exportedNames: Set<string>,
  ): void {
    const left = node.field('left')
    const right = node.field('right')
    if (!left || !right) return

    const rawLeftText = left.text().trim()
    if (!rawLeftText) return
    const selectionNode = left.field('property') ?? left

    if (
      rawLeftText === 'module.exports' ||
      rawLeftText.startsWith('module.exports.') ||
      rawLeftText.startsWith('exports.')
    ) {
      const parts = rawLeftText.split('.')
      const exportName = parts.pop()!
      if (exportName && exportName !== 'exports' && exportName !== 'module') {
        exportedNames.add(exportName)
        const rightKind = nodeKind(right)
        if (
          rightKind === 'function' ||
          rightKind === 'arrow_function' ||
          rightKind === 'function_expression' ||
          rightKind === 'generator_function'
        ) {
          addSymbol(exportName, SymbolKind.Function, node, selectionNode, extractComment(node))
        } else {
          addSymbol(exportName, SymbolKind.Variable, node, selectionNode, extractComment(node))
        }
      }
      return
    }

    if (nodeKind(left) === 'member_expression') {
      const rightKind = nodeKind(right)
      if (
        rightKind === 'function' ||
        rightKind === 'arrow_function' ||
        rightKind === 'function_expression' ||
        rightKind === 'generator_function'
      ) {
        addSymbol(rawLeftText, SymbolKind.Method, node, selectionNode, extractComment(node))
      } else if (rightKind === 'call_expression' || rightKind === 'object') {
        addSymbol(rawLeftText, SymbolKind.Variable, node, selectionNode, extractComment(node))
      }
    }
  }

  /**
   * Processes key-value pair nodes inside object literals.
   * @param node - The pair or property definition AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   */
  private processPairNode(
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
    const keyNode = node.field('key')
    const valueNode = node.field('value')
    if (!keyNode || !valueNode) return

    const keyName = keyNode.text().trim()
    if (!keyName) return

    const valKind = nodeKind(valueNode)
    if (
      valKind === 'function' ||
      valKind === 'arrow_function' ||
      valKind === 'function_expression' ||
      valKind === 'generator_function'
    ) {
      addSymbol(keyName, SymbolKind.Method, node, keyNode, extractComment(node))
      return
    }

    if (
      valKind === 'object' ||
      valKind === 'string' ||
      valKind === 'number' ||
      valKind === 'boolean_literal'
    ) {
      if (isArrayDataRecordProperty(node)) return
      if (!isNamedObjectProperty(node)) return
      addSymbol(keyName, SymbolKind.Variable, node, keyNode, extractComment(node))
    }
  }

  /**
   * Processes class field definitions (e.g. class properties assigned to arrow functions).
   * @param node - The field definition AST node.
   * @param filePath - The path to the source file.
   * @param addSymbol - Callback to register a discovered symbol.
   */
  private processFieldDefinition(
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
    const nameNode = node.field('name')
    const valueNode = node.field('value')
    if (!nameNode) return

    const fieldName = nameNode.text().trim()
    if (!fieldName) return

    if (valueNode && TS_CALLABLE_VALUE_KINDS.has(nodeKind(valueNode))) {
      addSymbol(fieldName, SymbolKind.Method, node, nameNode, extractComment(node))
    } else {
      addSymbol(fieldName, SymbolKind.Property, node, nameNode, extractComment(node))
    }
  }

  /**
   * Extracts imported names from TS AST.
   * @param content - TS content.
   * @param root - SgNode root.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @returns Array of import declarations.
   */
  private extractImportedNamesFromData(
    content: string,
    root: SgNode,
    astIndex: AstKindIndex,
  ): ImportDeclaration[] {
    const results: ImportDeclaration[] = []
    const seen = new Set<string>()

    const addImport = (declaration: ImportDeclaration): void => {
      const key = `${declaration.kind ?? ImportDeclarationKind.Named}:${declaration.localName}:${declaration.originalName}:${declaration.specifier}`
      if (seen.has(key)) return
      seen.add(key)
      results.push(declaration)
    }

    for (const child of root.children()) {
      if (nodeKind(child) !== 'import_statement') continue

      const sourceNode = child.field('source')
      if (!sourceNode) continue
      const specifier = sourceNode.text().replace(/['"]/g, '')
      const isRelative = specifier.startsWith('.')
      const statementTypeOnly = /(?:^|\s)import\s+type(?:\s+(?!from\b)|\s*\{)/.test(child.text())
      let hasClause = false

      for (const importChild of child.children()) {
        if (nodeKind(importChild) === 'import_clause') {
          hasClause = true
          for (const clauseChild of importChild.children()) {
            const clauseKind = nodeKind(clauseChild)
            if (clauseKind === 'named_imports') {
              for (const spec of clauseChild.children()) {
                if (nodeKind(spec) === 'import_specifier') {
                  const nameNode = spec.field('name')
                  const aliasNode = spec.field('alias')
                  if (nameNode) {
                    const typeOnly = statementTypeOnly || /^type\s/.test(spec.text())
                    addImport({
                      originalName: nameNode.text(),
                      localName: aliasNode ? aliasNode.text() : nameNode.text(),
                      specifier,
                      isRelative,
                      kind: ImportDeclarationKind.Named,
                      ...(typeOnly ? { typeOnly: true } : {}),
                    })
                  }
                }
              }
            } else if (clauseKind === 'identifier') {
              // Default import: import Foo from '...'
              addImport({
                originalName: 'default',
                localName: clauseChild.text(),
                specifier,
                isRelative,
                kind: ImportDeclarationKind.Default,
                ...(statementTypeOnly ? { typeOnly: true } : {}),
              })
            } else if (clauseKind === 'namespace_import') {
              // Namespace import: import * as Foo from '...'
              for (const nsChild of clauseChild.children()) {
                if (nodeKind(nsChild) === 'identifier') {
                  addImport({
                    originalName: '*',
                    localName: nsChild.text(),
                    specifier,
                    isRelative,
                    kind: ImportDeclarationKind.Namespace,
                  })
                  break
                }
              }
            }
          }
        }
      }

      if (!hasClause) {
        addImport({
          originalName: '',
          localName: '',
          specifier,
          isRelative,
          kind: ImportDeclarationKind.SideEffect,
        })
      }
    }

    const callNodes = astIndex.get('call_expression')
    for (const callNode of callNodes) {
      const fn = callNode.field('function')
      if (!fn) continue
      const fnKind = nodeKind(fn)
      const fnText = fn.text().trim()
      const isDynamic = fnKind === 'import' || fnText === 'import'
      const isRequire = fnKind === 'identifier' && fnText === 'require'
      if (!isDynamic && !isRequire) continue

      const args = callNode.field('arguments')
      if (!args) continue
      for (const arg of args.children()) {
        const ak = nodeKind(arg)
        if (ak === 'string' || ak === 'template_string' || ak === 'string_fragment') {
          const specifier = arg
            .text()
            .replace(/^[`'"]|[`'"]$/g, '')
            .trim()
          if (specifier) {
            addImport({
              originalName: '',
              localName: '',
              specifier,
              isRelative: specifier.startsWith('.'),
              kind: isDynamic ? ImportDeclarationKind.Dynamic : ImportDeclarationKind.Require,
            })
          }
          break
        }
      }
    }

    return results
  }

  /**
   * Extracts binding facts from TS AST.
   * @param filePath - Path of the file.
   * @param content - TS content.
   * @param symbols - SymbolNode array.
   * @param imports - ImportDeclaration array.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param assignedBindingCache - Per-file memoization map for call-assigned binding names.
   * @returns Array of binding facts.
   */
  private extractBindingFactsFromData(
    filePath: string,
    content: string,
    symbols: SymbolNode[],
    imports: ImportDeclaration[],
    astIndex: AstKindIndex,
    assignedBindingCache: Map<string, string | null>,
  ): BindingFact[] {
    const facts: BindingFact[] = []
    const seen = new Set<string>()

    const addFact = (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ): void => {
      if (targetName !== undefined && BUILTIN_TYPE_NAMES.has(targetName)) return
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
        metadata,
      })
    }

    for (const declaration of imports) {
      if (declaration.localName.length === 0) continue
      const targetName =
        declaration.originalName === '*' || declaration.originalName === 'default'
          ? declaration.localName
          : declaration.originalName
      addFact(
        declaration.localName,
        BindingSourceKind.ImportedType,
        targetName,
        {
          filePath,
          line: 1,
          column: 0,
          endLine: undefined,
          endColumn: undefined,
        },
        {
          specifier: declaration.specifier,
          kind: declaration.kind ?? ImportDeclarationKind.Named,
        },
      )
    }

    this.extractClassReceiverFacts(filePath, astIndex, addFact)
    this.extractTypedParameterFacts(filePath, astIndex, addFact)
    this.extractReturnTypeFacts(filePath, astIndex, addFact)
    this.extractPropertyTypeFacts(filePath, astIndex, addFact)
    this.extractConstructionAliasFacts(filePath, astIndex, addFact)
    this.extractCallInitializedBindingFacts(filePath, astIndex, addFact, assignedBindingCache)
    this.extractTypeAliasRhsFacts(filePath, astIndex, addFact)

    return facts
  }

  /**
   * Extracts call facts from TS AST.
   * @param filePath - Path of the file.
   * @param symbols - SymbolNode array.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param callableIndex - Optional callable containment index.
   * @param lexicalIndex - Optional lexical binding index.
   * @param assignedBindingCache - Optional per-file memoization map for call-assigned binding names.
   * @returns Array of call facts.
   */
  private extractCallFactsFromData(
    filePath: string,
    symbols: SymbolNode[],
    astIndex: AstKindIndex,
    callableIndex?: CallableContainmentIndex,
    lexicalIndex?: TsLexicalBindingIndex,
    assignedBindingCache?: Map<string, string | null>,
  ): CallFact[] {
    const facts: CallFact[] = []
    const seen = new Set<string>()

    const callables =
      callableIndex ?? createCallableContainmentIndex(symbols, { callableKinds: TS_CALLABLE_KINDS })
    const lexicals = lexicalIndex ?? createTsLexicalBindingIndex()

    const staticReceiverNames = new Set(
      symbols
        .filter((s) => s.kind === SymbolKind.Class || s.kind === SymbolKind.Enum)
        .map((s) => s.name),
    )

    const callNodes = astIndex.getMany(TS_CALL_OR_NEW_KINDS)

    for (const node of callNodes) {
      const k = nodeKind(node)
      const range = rangeOf(node)
      const caller = callables.find({ line: range.startLine, column: range.startColumn })
      const callerSymbolId = caller?.id
      const argsNode = node.field('arguments')
      const arity = argsNode ? countAstArguments(argsNode) : 0
      const location: SourceLocation = {
        filePath,
        line: range.startLine,
        column: range.startColumn,
        endLine: range.endLine,
        endColumn: range.endColumn,
      }

      if (k === 'new_expression') {
        const ctor = node.field('constructor')
        if (!ctor) continue
        let name: string
        let receiverName: string | undefined
        const ctorKind = nodeKind(ctor)
        if (ctorKind === 'identifier') {
          name = ctor.text().trim()
          if (isShadowedByEnclosingScope(node, name, lexicals)) continue
        } else if (ctorKind === 'member_expression') {
          name = ctor.field('property')?.text().trim() ?? ctor.text().trim()
          const obj = ctor.field('object')
          receiverName = obj?.field('property')?.text().trim() ?? obj?.text().trim()
        } else {
          name = ctor.text().trim()
        }
        if (!name) continue
        const key = `${CallForm.Constructor}:${receiverName ?? ''}:${name}:${location.line}:${location.column}`
        if (seen.has(key)) continue
        seen.add(key)
        const isDirectThrowOperand = isDirectThrowOperandCall(node)
        facts.push({
          filePath,
          scopeId: filePath,
          callerSymbolId,
          form: CallForm.Constructor,
          name,
          receiverName,
          targetName: name,
          arity,
          location,
          ...(isDirectThrowOperand ? { isDirectThrowOperand: true } : {}),
          metadata: undefined,
        })
      } else if (k === 'call_expression') {
        const fn = node.field('function')
        if (!fn) continue
        const fnKind = nodeKind(fn)

        // Skip dynamic imports and literal require calls — handled as import declarations
        if (fnKind === 'import') continue
        const fnText = fn.text().trim()
        if (fnText === 'import') continue
        if (fnKind === 'identifier' && fnText === 'require') continue

        let name: string | undefined
        let receiverName: string | undefined
        let form: CallForm

        if (fnKind === 'identifier') {
          name = fnText
          if (isShadowedByEnclosingScope(node, name, lexicals)) continue
          form = CallForm.Free
        } else if (fnKind === 'member_expression') {
          const prop = fn.field('property')
          name = prop?.text().trim()
          if (!name) continue
          const obj = fn.field('object')
          if (obj) {
            const objKind = nodeKind(obj)
            if (objKind === 'identifier' || objKind === 'this') {
              receiverName = obj.text().trim()
            } else if (objKind === 'member_expression') {
              receiverName = obj.field('property')?.text().trim() ?? obj.text().trim()
            }
          }
          const isStatic = receiverName !== undefined && staticReceiverNames.has(receiverName)
          form = isStatic ? CallForm.Static : CallForm.Member
        } else if (fnKind === 'super' || fnText === 'super') {
          name = 'super'
          form = CallForm.Free
        } else {
          name = fn.field('property')?.text().trim() ?? fnText
          form = CallForm.Free
        }

        if (!name) continue
        const key = `${form}:${receiverName ?? ''}:${name}:${location.line}:${location.column}`
        if (seen.has(key)) continue
        seen.add(key)
        const unwrappedAtCallSite = isAwaitedCall(node)
        const isDirectThrowOperand = isDirectThrowOperandCall(node)
        const assignedBindingName = extractAssignedBindingName(node, assignedBindingCache)
        facts.push({
          filePath,
          scopeId: filePath,
          callerSymbolId,
          form,
          name,
          receiverName,
          targetName: name,
          arity,
          location,
          ...(unwrappedAtCallSite ? { unwrappedAtCallSite: true } : {}),
          ...(isDirectThrowOperand ? { isDirectThrowOperand: true } : {}),
          ...(assignedBindingName !== undefined ? { assignedBindingName } : {}),
          metadata: undefined,
        })
      }
    }

    return facts
  }

  /**
   * Extracts class receiver facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractClassReceiverFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const classNodes = astIndex.getMany(TS_CLASS_DECL_KINDS)
    for (const node of classNodes) {
      const className = getName(node)
      if (!className) continue
      addFact('this', BindingSourceKind.Receiver, className, locationOf(node, filePath), {
        filePath,
      })
    }
  }

  /**
   * Extracts typed parameter facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractTypedParameterFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const paramNodes = astIndex.getMany(TS_PARAMETER_KINDS)
    for (const node of paramNodes) {
      const patternNode = node.field('pattern') ?? node.field('name')
      const name = patternNode?.text().trim()
      const typeNode = node.field('type')
      if (!name || !typeNode) continue
      for (const targetName of extractTypeReferenceNames(typeNode.text())) {
        addFact(name, BindingSourceKind.Parameter, targetName, locationOf(node, filePath))
      }
    }
  }

  /**
   * Extracts return type facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractReturnTypeFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const fnNodes = astIndex.getMany(TS_RETURN_TYPE_CALLABLE_KINDS)
    for (const node of fnNodes) {
      const returnTypeNode = node.field('return_type')
      if (!returnTypeNode) continue
      for (const targetName of extractTypeReferenceNames(returnTypeNode.text())) {
        addFact(
          targetName,
          BindingSourceKind.ReturnType,
          targetName,
          locationOf(returnTypeNode, filePath),
        )
      }
    }
  }

  /**
   * Extracts property type facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractPropertyTypeFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const propNodes = astIndex.getMany(TS_PROPERTY_TYPE_KINDS)
    for (const node of propNodes) {
      const nameNode = node.field('name')
      const typeNode = node.field('type')
      if (!nameNode || !typeNode) continue
      const name = nameNode.text().trim()
      for (const targetName of extractTypeReferenceNames(typeNode.text())) {
        addFact(name, BindingSourceKind.Property, targetName, locationOf(node, filePath))
      }
    }
  }

  /**
   * Extracts construction alias facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractConstructionAliasFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const declNodes = astIndex.get('variable_declarator')
    for (const node of declNodes) {
      const nameNode = node.field('name')
      const valueNode = node.field('value')
      if (!nameNode || !valueNode) continue
      if (nodeKind(nameNode) !== 'identifier' || nodeKind(valueNode) !== 'new_expression') continue
      const ctorNode = valueNode.field('constructor')
      if (!ctorNode) continue
      let targetName: string | undefined
      const ctorKind = nodeKind(ctorNode)
      if (ctorKind === 'identifier') {
        targetName = ctorNode.text().trim()
      } else if (ctorKind === 'member_expression') {
        targetName = ctorNode.field('property')?.text().trim() ?? ctorNode.text().trim()
      } else {
        targetName = ctorNode.text().trim()
      }
      if (!targetName) continue
      addFact(
        nameNode.text().trim(),
        BindingSourceKind.ConstructorCall,
        targetName,
        locationOf(node, filePath),
      )
    }
  }

  /**
   * Extracts call-initialized binding facts for single-identifier `const` or never-reassigned
   * `let`/`var` bindings initialized by a call expression (excluding destructuring).
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   * @param assignedBindingCache - Per-file memoization map for call-assigned binding names.
   */
  private extractCallInitializedBindingFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
    assignedBindingCache: Map<string, string | null>,
  ): void {
    const callNodes = astIndex.get('call_expression')
    for (const callNode of callNodes) {
      const bindingName = extractAssignedBindingName(callNode, assignedBindingCache)
      if (bindingName === undefined) continue
      addFact(
        bindingName,
        BindingSourceKind.CallInitialized,
        undefined,
        locationOf(callNode, filePath),
      )
    }
  }

  /**
   * Extracts type alias RHS facts using the pre-built AST kind index.
   * @param filePath - Path of the file.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param addFact - Callback to add fact.
   */
  private extractTypeAliasRhsFacts(
    filePath: string,
    astIndex: AstKindIndex,
    addFact: (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      location: SourceLocation,
      metadata?: Readonly<Record<string, unknown>>,
    ) => void,
  ): void {
    const aliasNodes = astIndex.get('type_alias_declaration')
    for (const node of aliasNodes) {
      const name = getName(node)
      const valueNode = node.field('value')
      if (!name || !valueNode) continue
      for (const targetName of extractTypeReferenceNames(valueNode.text())) {
        if (targetName === name) continue
        addFact(name, BindingSourceKind.ImportedType, targetName, locationOf(node, filePath))
      }
    }
  }

  /**
   * Collects type declarations using the pre-built AST kind index.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param symbols - SymbolNode array.
   * @param declarationIndex - Optional declaration symbol index.
   * @param observer - Optional test observer recording structural work.
   * @returns Array of type declarations.
   */
  private collectTypeDeclarations(
    astIndex: AstKindIndex,
    symbols: SymbolNode[],
    declarationIndex?: DeclarationSymbolIndex,
    observer?: StructuralWorkObserver,
  ): TsTypeDeclarationInfo[] {
    const declIndex = declarationIndex ?? createDeclarationSymbolIndex(symbols, observer)
    const declarations: TsTypeDeclarationInfo[] = []
    const nodes = astIndex.getMany(TS_TYPE_DECL_KINDS)

    for (const node of nodes) {
      const name = getName(node)
      if (!name) continue

      const start = node.range().start
      const lineStart = start.line + 1
      const colStart = start.column
      const k = nodeKind(node)
      const expectedKind = k === 'interface_declaration' ? SymbolKind.Interface : SymbolKind.Class
      const ownerSymbol = declIndex.find(expectedKind, name, lineStart, colStart)
      if (!ownerSymbol) continue
      const symbolId = ownerSymbol.id

      let extendsNames: string[] = []
      let implementsNames: string[] = []
      let extendsRanges: SourceRange[] = []
      let implementsRanges: SourceRange[] = []

      if (k === 'interface_declaration') {
        const extendsClause = node.children().find((c) => nodeKind(c) === 'extends_type_clause')
        if (extendsClause) {
          extendsNames = parseTypeNames(extendsClause.text().replace(/^extends\s+/, ''))
          extendsRanges = heritageExpressionRanges(extendsClause, extendsNames.length)
        }
      } else {
        const heritage = node.children().find((c) => nodeKind(c) === 'class_heritage')
        if (heritage) {
          const extendsClause = heritage.children().find((c) => nodeKind(c) === 'extends_clause')
          if (extendsClause) {
            extendsNames = parseTypeNames(extendsClause.text().replace(/^extends\s+/, '')).slice(
              0,
              1,
            )
            extendsRanges = heritageExpressionRanges(extendsClause, extendsNames.length)
          }
          const implementsClause = heritage
            .children()
            .find((c) => nodeKind(c) === 'implements_clause')
          if (implementsClause) {
            implementsNames = parseTypeNames(implementsClause.text().replace(/^implements\s+/, ''))
            implementsRanges = heritageExpressionRanges(implementsClause, implementsNames.length)
          }
        }
      }

      const directMembers = collectTsDirectMemberEvidence(node, ownerSymbol, declIndex, observer)

      const memberIdsByName: Record<string, string[]> = Object.create(null) as Record<
        string,
        string[]
      >
      const memberSymbolIds: string[] = []
      const memberSemanticsById: Record<string, MemberSemantics> = {}

      for (const member of directMembers) {
        memberSymbolIds.push(member.symbol.id)
        const existing = memberIdsByName[member.symbol.name]
        if (Array.isArray(existing)) {
          existing.push(member.symbol.id)
        } else {
          memberIdsByName[member.symbol.name] = [member.symbol.id]
        }
        memberSemanticsById[member.symbol.id] = member.semantics
      }

      declarations.push({
        name,
        symbolId,
        memberIdsByName,
        memberSymbolIds,
        memberSemanticsById,
        extendsNames,
        implementsNames,
        extendsRanges,
        implementsRanges,
      })
    }

    return declarations
  }

  /**
   * Adds override relations.
   * @param source - Source type info.
   * @param target - Target type info.
   * @param relationType - Relation type.
   * @param relations - Relations array.
   * @param seen - Seen relations set.
   */
  private addOverrideRelations(
    source: TsTypeDeclarationInfo,
    target: TsTypeDeclarationInfo,
    relationType: RelationType,
    relations: Relation[],
    seen: Set<string>,
  ): void {
    if (!source.memberIdsByName || !target.memberIdsByName) return
    for (const [methodName, sourceMethodIds] of Object.entries(source.memberIdsByName)) {
      if (methodName === 'constructor') continue
      if (!Array.isArray(sourceMethodIds)) continue
      const targetMethodIds = target.memberIdsByName[methodName]
      if (!Array.isArray(targetMethodIds) || targetMethodIds.length === 0) continue
      for (const sourceId of sourceMethodIds) {
        for (const targetId of targetMethodIds) {
          const key = `${sourceId}:${relationType}:${targetId}`
          if (seen.has(key)) continue
          seen.add(key)
          relations.push(
            createRelation({
              source: sourceId,
              target: targetId,
              type: relationType,
            }),
          )
        }
      }
    }
  }

  /**
   * Copies proven public bindings from a relative or package entry file onto re-exporting files.
   * @param context - Re-export linking context with session and ecosystem-scoped package entry resolver.
   * @returns Bindings and steps added by this linking pass.
   */
  private linkReExports(context: ReExportLinkContext): {
    readonly publicBindings: readonly PublicBinding[]
    readonly steps: readonly ResolutionStep[]
  } {
    const { session, resolvePackageEntries } = context
    const logicalById = new Map(session.getLogicalSymbols().map((symbol) => [symbol.id, symbol]))
    const logicalIdByDeclaration = new Map<string, string>()
    for (const [logicalId, declarations] of session.getDeclarationsByLogicalId()) {
      for (const declaration of declarations)
        logicalIdByDeclaration.set(declaration.symbolId, logicalId)
    }
    const bindingsById = new Map(
      session.getPublicBindings().map((binding) => [binding.id, binding]),
    )
    const originalTargets = new Map(
      [...bindingsById].map(([id, binding]) => [id, binding.targetId]),
    )
    const bindingsBySurface = new Map<string, Map<string, PublicBinding>>()
    const bindingsByRoute = new Map<string, Map<string, PublicBinding>>()
    const routeKey = (surface: string, exportedName: string): string =>
      `${surface}\u0000${exportedName}`
    const indexBinding = (binding: PublicBinding): void => {
      bindingsById.set(binding.id, binding)
      const surfaceBindings =
        bindingsBySurface.get(binding.surface) ?? new Map<string, PublicBinding>()
      surfaceBindings.set(binding.id, binding)
      bindingsBySurface.set(binding.surface, surfaceBindings)
      const routeBindings =
        bindingsByRoute.get(routeKey(binding.surface, binding.exportedName)) ??
        new Map<string, PublicBinding>()
      routeBindings.set(binding.id, binding)
      bindingsByRoute.set(routeKey(binding.surface, binding.exportedName), routeBindings)
    }
    for (const binding of bindingsById.values()) indexBinding(binding)
    const steps: ResolutionStep[] = []
    const maxPasses = Math.max(session.getAllFilePaths().size, 1)
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false
      for (const filePath of session.getAllFilePaths()) {
        const state = session.getAnalysis(filePath)?.parserState as
          | TypeScriptParserState
          | undefined
        if (state?.kind !== 'typescript' || state.reExports.length === 0) continue
        for (const reExport of state.reExports) {
          const sourcePath = this.resolveReExportSource(
            filePath,
            reExport.specifier,
            session,
            resolvePackageEntries,
          )
          if (sourcePath === undefined) continue
          const sourceBindings = [...(bindingsBySurface.get(sourcePath)?.values() ?? [])].filter(
            (binding) => binding.targetId !== undefined && logicalById.has(binding.targetId),
          )
          const routes =
            reExport.importedName === '*'
              ? sourceBindings.filter((binding) => binding.exportedName !== 'default')
              : [
                  ...(bindingsByRoute.get(routeKey(sourcePath, reExport.importedName))?.values() ??
                    []),
                ].filter(
                  (binding) => binding.targetId !== undefined && logicalById.has(binding.targetId),
                )
          const emit = (
            exportedName: string,
            space: PublicBinding['space'],
            targetId: string,
            kind: string,
          ): void => {
            const binding = createPublicBinding({
              surface: filePath,
              exportedName,
              space,
              targetId,
            })
            if (bindingsById.get(binding.id)?.targetId !== binding.targetId) changed = true
            indexBinding(binding)
            steps.push({ fromId: binding.id, toId: targetId, kind })
          }
          for (const route of routes) {
            if (route.targetId === undefined) continue
            emit(
              reExport.exportedName === '*' ? route.exportedName : reExport.exportedName,
              route.space,
              route.targetId,
              reExport.importedName === '*' ? 're-export:star' : 're-export:named',
            )
          }
          if (reExport.importedName !== '*' && routes.length === 0) {
            const matches = session
              .findSymbolsByFile(sourcePath)
              .filter((symbol) => symbol.name === reExport.importedName)
            if (matches.length !== 1) continue
            const logicalId = logicalIdByDeclaration.get(matches[0]!.id)
            const logical = logicalId === undefined ? undefined : logicalById.get(logicalId)
            if (logical === undefined) continue
            emit(reExport.exportedName, logical.space, logical.id, 're-export:named')
          }
        }
      }
      if (!changed) break
    }
    return {
      publicBindings: [...bindingsById.values()].filter(
        (binding) => originalTargets.get(binding.id) !== binding.targetId,
      ),
      steps,
    }
  }

  /**
   * Resolves one re-export specifier to exactly one indexed source file.
   * @param fromFile - Re-exporting file id.
   * @param specifier - Module specifier.
   * @param session - Session used to test indexed candidates.
   * @param resolvePackageEntries - Ecosystem-scoped package entry resolver.
   * @returns The single indexed file, or undefined.
   */
  private resolveReExportSource(
    fromFile: string,
    specifier: string,
    session: IndexSession,
    resolvePackageEntries: ReExportLinkContext['resolvePackageEntries'],
  ): string | undefined {
    let candidates: readonly string[]
    if (specifier.startsWith('.')) {
      candidates = this.relativeCandidates(fromFile, specifier)
    } else {
      const importerWorkspace = splitWorkspaceIdentity(fromFile)?.workspace ?? ''
      const resolution = resolvePackageEntries(importerWorkspace, specifier)
      candidates =
        resolution.status === 'resolved' ? resolution.entries.map((entry) => entry.filePath) : []
    }
    const indexed = candidates.filter(
      (candidate) =>
        session.getFileId(candidate) !== undefined && session.getFileCategory(candidate) !== 'test',
    )
    return indexed.length === 1 ? indexed[0] : undefined
  }

  /**
   * Lists relative import candidates without choosing among them.
   * @param fromFile - Importing file id.
   * @param specifier - Relative specifier.
   * @returns Candidate file ids.
   */
  private relativeCandidates(fromFile: string, specifier: string): readonly string[] {
    const resolved = this.resolveRelativeImportPath(fromFile, specifier)
    return Array.isArray(resolved) ? resolved : [resolved]
  }

  /**
   * Maps a package specifier to the indexed source files its manifest publishes across all claiming workspaces.
   *
   * Reads only manifests already prepared on the session; it performs no filesystem access.
   * Runtime targets (`import`/`default` conditions, plain strings, `main`) are used first; the
   * `types` targets are used only when no runtime target maps to an indexed source file.
   * @param specifier - Full specifier as written, including any subpath.
   * @param packageName - Package identity the specifier was matched to.
   * @param packageRoot - Canonical directory path of the resolved package manifest.
   * @param workspaces - Claiming workspaces sharing this manifest.
   * @param session - Session holding the prepared manifests and the indexed files.
   * @returns Indexed source file ids in manifest order, without duplicates. Empty when nothing is published.
   */
  private entryCandidatePaths(
    specifier: string,
    packageName: string,
    packageRoot: string,
    workspaces: readonly string[],
    session: IndexSession,
  ): readonly string[] {
    const codeRoots = sessionScopedState(
      session,
      WORKSPACE_CODE_ROOTS_KEY,
      () => new Map<string, string>(),
    )
    const canonicalCodeRoots = sessionScopedState(
      session,
      WORKSPACE_CANONICAL_CODE_ROOTS_KEY,
      () => new Map<string, string>(),
    )
    const manifests = sessionScopedState(
      session,
      PACKAGE_MANIFESTS_KEY,
      () => new Map<string, PackageEntryManifest | null>(),
    )
    const claimants: Array<{
      readonly workspace: string
      readonly canonicalRootLength: number
      readonly codeRootOffset: string
      readonly manifest: PackageEntryManifest
    }> = []
    for (const workspace of workspaces) {
      const codeRoot = codeRoots.get(workspace)
      if (codeRoot === undefined) continue
      const manifest = manifests.get(codeRoot)
      if (manifest === undefined || manifest === null) continue
      const canonicalRoot = canonicalCodeRoots.get(workspace) ?? codeRoot
      let codeRootOffset = manifest.codeRootOffset
      if (packageRoot !== '') {
        const rel = relative(packageRoot, canonicalRoot).replaceAll('\\', '/')
        if (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) {
          codeRootOffset = rel
        }
      }
      claimants.push({
        workspace,
        canonicalRootLength: canonicalRoot.length,
        codeRootOffset,
        manifest,
      })
    }
    if (claimants.length === 0) return []
    claimants.sort(
      (left, right) =>
        right.canonicalRootLength - left.canonicalRootLength ||
        left.workspace.localeCompare(right.workspace),
    )
    const subpath = specifier === packageName ? '.' : `./${specifier.slice(packageName.length + 1)}`
    const indexed = (kind: 'runtime' | 'types'): string[] => {
      const seen = new Set<string>()
      const out: string[] = []
      for (const claimant of claimants) {
        const targets = publishedTargets(claimant.manifest, subpath)
        const paths = kind === 'runtime' ? targets.runtime : targets.types
        for (const published of paths) {
          for (const candidate of sourceCandidates(
            claimant.workspace,
            published,
            claimant.codeRootOffset,
          )) {
            if (!seen.has(candidate) && session.getFileId(candidate) !== undefined) {
              seen.add(candidate)
              out.push(candidate)
            }
          }
        }
      }
      return out
    }
    const runtime = indexed('runtime')
    return runtime.length > 0 ? runtime : indexed('types')
  }

  /**
   * Resolves a relative specifier from a workspace file id.
   * @param fromFile - Importing file id.
   * @param specifier - Relative module specifier.
   * @returns One resolved file id, or several candidates when the extension is absent.
   */
  private resolveRelativeImportPath(fromFile: string, specifier: string): string | string[] {
    const identity = splitWorkspaceIdentity(fromFile)
    const wsPrefix = identity === null ? '' : `${identity.workspace}:`
    const relFile = toPortableGraphPath(identity === null ? fromFile : identity.relativePath)
    const portableSpecifier = toPortableGraphPath(specifier)

    const relDir = relFile.substring(0, relFile.lastIndexOf('/'))
    const parts = portableSpecifier.split('/')
    const segments = relDir ? relDir.split('/') : []

    for (const part of parts) {
      if (part === '.') continue
      if (part === '..') {
        if (segments.length > 0) segments.pop()
      } else {
        segments.push(part)
      }
    }

    let resolved = wsPrefix + segments.join('/')

    // Map JS extensions to TS equivalents (ESM convention)
    if (resolved.endsWith('.js')) {
      resolved = resolved.slice(0, -3) + '.ts'
    } else if (resolved.endsWith('.jsx')) {
      resolved = resolved.slice(0, -4) + '.tsx'
    } else if (resolved.endsWith('.ts') || resolved.endsWith('.tsx')) {
      // Already a TS extension — keep as-is
    } else if (!resolved.includes('.', resolved.lastIndexOf('/') + 1)) {
      // Extensionless — could be a file or a directory with index.ts
      return [resolved + '.ts', resolved + '/index.ts']
    }

    return resolved
  }

  /**
   * Extracts the package name from a non-relative import specifier.
   * Scoped packages: first two segments (`@scope/name`).
   * Bare packages: first segment.
   * @param specifier - The import specifier.
   * @param knownPackages - Known package identities.
   * @returns The matching package name, or undefined.
   */
  private resolvePackageFromSpecifier(
    specifier: string,
    knownPackages: string[],
  ): string | undefined {
    const pkgName = specifier.startsWith('@')
      ? specifier.split('/').slice(0, 2).join('/')
      : specifier.split('/')[0]!
    return knownPackages.includes(pkgName) ? pkgName : undefined
  }

  /**
   * Declares the resolution manifests this adapter reads.
   * @returns Exact basenames used for package identity.
   */
  resolutionManifests(): readonly string[] {
    return ['package.json']
  }

  /**
   * Reads the package identity by searching for `package.json` at or above
   * the given directory, bounded by the repository root.
   * @param codeRoot - Absolute path to the workspace's code root.
   * @param repoRoot - Optional repository root to bound the search.
   * @param report - Optional diagnostic report callback.
   * @returns The `name` field from the nearest `package.json`, or undefined.
   */
  private getPackageIdentity(
    codeRoot: string,
    repoRoot?: string,
    report?: (message: string) => void,
  ): PackageIdentityClaim | undefined {
    const result = findPackageManifest<{ readonly name: string }>(
      codeRoot,
      'package.json',
      (content) => {
        try {
          const pkg = JSON.parse(content) as { name?: unknown }
          if (typeof pkg.name === 'string' && pkg.name.trim() !== '') {
            return { kind: 'match', value: { name: pkg.name } }
          }
          return { kind: 'skip' }
        } catch {
          return { kind: 'skip' }
        }
      },
      repoRoot,
    )
    if (report && result.skipped.length > 0) {
      for (const skippedPath of result.skipped) {
        report(`Package manifest skipped (no identity): ${skippedPath}`)
      }
    }
    return result.match === undefined
      ? undefined
      : {
          name: result.match.value.name,
          packageRoot: result.match.packageRoot,
          manifestPath: result.match.manifestPath,
        }
  }
}

/** Published targets of one package entry, split by how a consumer reaches them. */
interface PublishedTargets {
  /** Runtime targets (`import` and `default` conditions, plain strings, `main`). */
  readonly runtime: readonly string[]
  /** Type-declaration targets (`types` condition), used only when no runtime target is indexed. */
  readonly types: readonly string[]
}

/**
 * Collects the targets named by one `exports` value.
 *
 * Plain strings and arrays are read as is. Condition objects are read through their `import`
 * then `default` alternatives, with `types` kept apart. Every other condition (`require`,
 * `node`, `browser`, ...) depends on the consumer's platform, which this adapter cannot prove,
 * so it selects nothing.
 * @param node - Value of an `exports` entry.
 * @param runtime - Receives runtime targets.
 * @param types - Receives type-declaration targets.
 * @param underTypes - True when `node` was reached through a `types` condition.
 */
function collectPublishedTargets(
  node: unknown,
  runtime: string[],
  types: string[],
  underTypes: boolean,
): void {
  if (typeof node === 'string') {
    ;(underTypes ? types : runtime).push(node)
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) collectPublishedTargets(item, runtime, types, underTypes)
    return
  }
  if (node === null || typeof node !== 'object') return
  const record = node as Record<string, unknown>
  collectPublishedTargets(record['import'], runtime, types, underTypes)
  collectPublishedTargets(record['default'], runtime, types, underTypes)
  collectPublishedTargets(record['types'], runtime, types, true)
}

/**
 * Reads the targets a package manifest publishes for one subpath.
 *
 * With `exports` defined, only the subpaths it lists are published. Without `exports`, the
 * package root is published through `main`. `main` is never a fallback when `exports` is
 * defined, even if `exports` offers no usable target.
 * @param manifest - Prepared package manifest.
 * @param subpath - `.` for the package root, otherwise `./<subpath>`.
 * @returns The published runtime and type targets, empty when nothing is published.
 */
function publishedTargets(manifest: PackageEntryManifest, subpath: string): PublishedTargets {
  const runtime: string[] = []
  const types: string[] = []
  const field = manifest.exports
  if (field !== undefined && field !== null) {
    let entry: unknown
    if (typeof field === 'string' || Array.isArray(field)) {
      entry = subpath === '.' ? field : undefined
    } else if (typeof field === 'object') {
      const record = field as Record<string, unknown>
      const isSubpathMap = Object.keys(record).some((key) => key.startsWith('.'))
      entry = isSubpathMap ? record[subpath] : subpath === '.' ? record : undefined
    }
    collectPublishedTargets(entry, runtime, types, false)
  }
  const hasExports = field !== undefined && field !== null
  if (!hasExports && subpath === '.' && manifest.main !== undefined) {
    runtime.push(manifest.main)
  }
  return { runtime, types }
}

/**
 * Maps a published package path onto indexed source file ids.
 * @param workspace - Workspace that owns the package.
 * @param published - Relative path from package exports or main.
 * @param codeRootOffset - Offset of workspace code root relative to package root.
 * @returns Candidate source file ids. The caller keeps the candidates that are indexed files.
 */
function sourceCandidates(
  workspace: string,
  published: string,
  codeRootOffset: string,
): readonly string[] {
  let relative = published.replace(/^\.\//, '')
  relative = relative.replace(/\.d\.(?:ts|mts|cts)$/, '')
  relative = relative.replace(/\.(?:js|jsx|mjs|cjs)$/, '')
  if (relative === 'dist') {
    relative = 'src'
  } else if (relative.startsWith('dist/')) {
    relative = `src/${relative.slice('dist/'.length)}`
  }
  relative = relative.replace(/\.(?:ts|tsx)$/, '')

  if (codeRootOffset !== '') {
    if (relative === codeRootOffset) {
      relative = ''
    } else if (relative.startsWith(`${codeRootOffset}/`)) {
      relative = relative.slice(codeRootOffset.length + 1)
    } else {
      return []
    }
  }

  if (relative === '') {
    return [
      `${workspace}:index.ts`,
      `${workspace}:index.tsx`,
      `${workspace}:index.js`,
      `${workspace}:index.jsx`,
    ]
  }

  // TypeScript sources first, then JavaScript sources for packages written in JavaScript.
  return [
    `${workspace}:${relative}.ts`,
    `${workspace}:${relative}.tsx`,
    `${workspace}:${relative}/index.ts`,
    `${workspace}:${relative}/index.tsx`,
    `${workspace}:${relative}.js`,
    `${workspace}:${relative}.jsx`,
    `${workspace}:${relative}.mjs`,
    `${workspace}:${relative}.cjs`,
    `${workspace}:${relative}/index.js`,
    `${workspace}:${relative}/index.jsx`,
  ]
}
