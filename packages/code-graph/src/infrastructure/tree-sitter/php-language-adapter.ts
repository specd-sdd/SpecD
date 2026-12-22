import path from 'node:path'
import {
  type ImportDiagnostic,
  type PackageEntry,
  type PackageEntryRequest,
  type PackageIdentityClaim,
  type PackagePreparationContext,
  type PackageResolutionFacet,
  type RelativeImportResolutionFacet,
  type QualifiedNameResolutionFacet,
  type SymbolReferenceSyntaxFacet,
} from '../../domain/value-objects/language-adapter-facets.js'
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
import {
  type SourceRange,
  type SymbolNode,
  createSymbolNode,
} from '../../domain/value-objects/symbol-node.js'
import { type Relation, createRelation } from '../../domain/value-objects/relation.js'
import { SymbolKind } from '../../domain/value-objects/symbol-kind.js'
import { RelationType } from '../../domain/value-objects/relation-type.js'
import { canonical, findPackageManifest, type ManifestInspection } from './find-manifest-field.js'
import {
  isAbsoluteGraphFilesystemPath,
  resolveGraphPath,
  splitWorkspaceIdentity,
  toPortableGraphPath,
} from '../../domain/services/split-workspace-identity.js'
import {
  parseDottedMemberReference,
  renderDottedMemberReference,
} from '../../domain/services/parse-member-reference.js'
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
  cleanCommentText,
  extractFileDescription,
  formatCanonicalThrows,
  normalizeContractText,
  type HeaderCommentBlock,
} from './comment-and-doc-helpers.js'
import { ensureLanguagesRegistered } from './register-languages.js'
import {
  type FileAnalysisDraft,
  type FileAnalysis,
} from '../../domain/value-objects/file-analysis.js'
import { type IndexSession } from '../../domain/value-objects/index-session.js'
import {
  MemberDispatch,
  MemberKind,
  type MemberSemantics,
  SymbolSpace,
  createLocalBinding,
  type AdapterCapabilities,
  type LogicalSymbol,
  type ParsedSymbolReference,
  type ReferenceFacts,
} from '../../domain/value-objects/symbol-reference.js'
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
import { buildAstKindIndex, type AstKindIndex } from './ast-index.js'

const PHP_CALLABLE_KINDS = new Set<SymbolKind>([SymbolKind.Function, SymbolKind.Method])

/** Syntax node kinds representing a simple or namespace-qualified PHP name. */
const PHP_NAME_OR_QUALIFIED_KINDS: ReadonlySet<string> = new Set(['name', 'qualified_name'])

/** Syntax node kinds representing a PHP string literal. */
const PHP_STRING_LITERAL_KINDS: ReadonlySet<string> = new Set(['string', 'encapsed_string'])

/** Static receiver keywords bound inside every PHP type declaration. */
const PHP_STATIC_RECEIVERS: readonly string[] = ['self', 'static']

/** Syntax node kinds representing PHP require/include expressions. */
const PHP_REQUIRE_KINDS: ReadonlySet<string> = new Set([
  'require_expression',
  'require_once_expression',
  'include_expression',
  'include_once_expression',
])

/** Syntax node kinds representing PHP class-like type declarations. */
const PHP_TYPE_DECLARATION_KINDS: ReadonlySet<string> = new Set([
  'class_declaration',
  'interface_declaration',
  'enum_declaration',
  'trait_declaration',
])

/** Syntax node kinds representing PHP call and object-creation expressions. */
const PHP_CALL_EXPRESSION_KINDS: ReadonlySet<string> = new Set([
  'object_creation_expression',
  'function_call_expression',
  'scoped_call_expression',
  'member_call_expression',
])

/** Syntax node kinds inspected when extracting PHP binding facts. */
const PHP_BINDING_NODE_KINDS: ReadonlySet<string> = new Set([
  'class_declaration',
  'trait_declaration',
  'interface_declaration',
  'enum_declaration',
  'simple_parameter',
  'property_promotion_parameter',
  'function_definition',
  'method_declaration',
  'property_declaration',
  'assignment_expression',
  'member_call_expression',
])

/** Syntax node kinds inspected when collecting PHP dynamic loader facts. */
const PHP_DYNAMIC_LOADER_KINDS: ReadonlySet<string> = new Set([
  'property_declaration',
  'member_call_expression',
  'scoped_call_expression',
  'function_call_expression',
])

/** Complete set of PHP syntax node kinds indexed in a single pass per file. */
const PHP_INDEXED_KINDS: ReadonlySet<string> = new Set([
  'namespace_definition',
  'namespace_use_declaration',
  ...PHP_REQUIRE_KINDS,
  ...PHP_TYPE_DECLARATION_KINDS,
  ...PHP_BINDING_NODE_KINDS,
  ...PHP_CALL_EXPRESSION_KINDS,
  ...PHP_DYNAMIC_LOADER_KINDS,
])

/** Session state key caching workspace-scoped namespace-to-symbols groups for Pass 2. */
const PHP_NAMESPACE_SYMBOL_GROUPS_KEY = 'php-namespace-symbol-groups'

/** Session state key caching class-like hierarchy candidates for Pass 2. */
const PHP_HIERARCHY_CANDIDATE_GROUPS_KEY = 'php-hierarchy-candidate-groups'

/** Empty string is the global-namespace surface. */
type PhpHierarchySurface = string

/** Workspace-keyed class-like hierarchy candidates grouped by namespace surface and simple name. */
interface PhpHierarchyCandidateGroups {
  readonly byWorkspace: ReadonlyMap<
    string,
    ReadonlyMap<PhpHierarchySurface, ReadonlyMap<string, readonly SymbolNode[]>>
  >
}

/**
 * Returns whether a written hierarchy name is a leading-backslash global simple name.
 * `\Parent` is a global-surface lookup. `\A\Base` and `Other\Base` are not.
 * @param written - Clause spelling.
 * @returns True for names such as `\Parent`. False for `\A\Base` and `Other\Base`.
 */
function isPhpLeadingBackslashSimpleName(written: string): boolean {
  return written.startsWith('\\') && !written.slice(1).includes('\\') && written.length > 1
}

/**
 * Returns the simple name of a leading-backslash global spelling.
 * @param written - Spelling that starts with `\` and contains no further `\`.
 * @returns The remainder after the leading `\`.
 */
function phpLeadingBackslashSimpleName(written: string): string {
  return written.slice(1)
}

/**
 * Returns whether a symbol kind represents a PHP class-like type declaration.
 * @param kind - Symbol kind to check.
 * @returns True for class, interface, enum, or trait (type) symbols.
 */
function isPhpClassLikeKind(kind: SymbolKind): boolean {
  return (
    kind === SymbolKind.Class ||
    kind === SymbolKind.Interface ||
    kind === SymbolKind.Enum ||
    kind === SymbolKind.Type
  )
}

/** PHP types that never become a promoted-property receiver binding. */
const PHP_PRIMITIVE_PROMOTION_TYPES = new Set([
  'string',
  'int',
  'float',
  'bool',
  'array',
  'iterable',
  'object',
  'mixed',
  'void',
  'never',
  'null',
  'false',
  'true',
  'callable',
])

/**
 * Walks parents to the nearest class, trait, or enum declaration.
 * @param node - AST node inside a type body.
 * @returns The enclosing type declaration, or undefined.
 */
function findEnclosingPhpTypeDeclaration(node: SgNode): SgNode | undefined {
  let current: SgNode | null = node.parent()
  while (current !== null) {
    const kind = nodeKind(current)
    if (
      kind === 'class_declaration' ||
      kind === 'trait_declaration' ||
      kind === 'enum_declaration'
    ) {
      return current
    }
    current = current.parent()
  }
  return undefined
}

/**
 * Represents a dynamic loader fact extracted from a PHP file.
 */
export interface DynamicLoaderFact {
  readonly via: string
  readonly value: string
  readonly candidates: readonly string[]
  readonly aliasNames: readonly string[]
  readonly scope: 'file' | 'class' | 'method'
}

/**
 * Serialized PHP type representation for the parser state.
 */
interface SerializedPhpTypeInfo {
  readonly name: string
  readonly symbolId: string
  readonly kind: 'class' | 'interface' | 'type' | 'enum'
  readonly extendsNames: readonly string[]
  readonly implementsNames: readonly string[]
  readonly traitNames: readonly string[]
  /** Parser range of each written name, aligned with `extendsNames`. */
  readonly extendsRanges: readonly SourceRange[]
  /** Parser range of each written name, aligned with `implementsNames`. */
  readonly implementsRanges: readonly SourceRange[]
  /** Parser range of each written name, aligned with `traitNames`. */
  readonly traitRanges: readonly SourceRange[]
  readonly methodsByName: Record<string, string>
  readonly memberSymbolIds: readonly string[]
  readonly memberFormsById: Readonly<Record<string, MemberSemantics>>
}

/**
 * Parser state representation for PHP.
 */
interface PhpParserState {
  readonly kind: 'php'
  readonly typeInfos: readonly SerializedPhpTypeInfo[]
  readonly requireRelations: readonly Relation[]
  readonly dynamicLoaders: readonly DynamicLoaderFact[]
}

/** Session state key holding the Composer package that owns each workspace. */
const PHP_PACKAGE_OWNERS_KEY = 'php-package-owners'

/** One workspace and the Composer package whose autoload prefixes it owns. */
interface PhpPackageOwner {
  readonly workspace: string
  readonly codeRoot: string
  readonly packageName: string
}

/** Parsed Composer manifest data cached per workspace code root. */
export interface ComposerManifestData {
  readonly packageRoot: string
  readonly canonicalCodeRoot: string
  readonly name?: string | undefined
  readonly psr4: Array<[string, string]>
  readonly autoloadDevDirs: ReadonlySet<string>
}

/** Immutable Composer metadata prepared once per workspace in an indexing session. */
interface PhpResolutionSessionState {
  readonly kind: 'php-resolution-metadata'
  readonly psr4ByCodeRoot: ReadonlyMap<string, readonly (readonly [string, string])[]>
  /** Workspace name by code root, for building workspace-prefixed file ids. */
  readonly workspaceByCodeRoot?: ReadonlyMap<string, string> | undefined
  readonly manifestByCodeRoot?: ReadonlyMap<string, ComposerManifestData | null> | undefined
}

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
 * Converts an AST node range into a 1-based-line source range.
 * @param node - AST node to locate.
 * @returns Source range of the node.
 */
function phpNodeRange(node: SgNode): SourceRange {
  const range = node.range()
  return {
    startLine: range.start.line + 1,
    startColumn: range.start.column,
    endLine: range.end.line + 1,
    endColumn: range.end.column,
  }
}

/**
 * Returns candidate paths for a CakePHP model, controller, or component.
 * @param filePath - The path of the PHP file.
 * @param value - The logical name of the entity.
 * @param kind - The kind of CakePHP target.
 * @returns Array of candidate path strings.
 */
function getCakeTargetCandidates(
  filePath: string,
  value: string,
  kind: 'model' | 'controller' | 'component',
): string[] {
  const { prefix, path: rawPath } = splitWorkspacePath(filePath)
  const isAppStyle = rawPath.startsWith('app/')
  const stem = toPhpFileStem(value)

  const relCandidates =
    kind === 'model'
      ? isAppStyle
        ? [`app/models/${stem}.php`, `app/models/default/${stem}.php`]
        : [`models/${stem}.php`, `src/Models/${value.replaceAll('\\', '/')}.php`]
      : kind === 'controller'
        ? isAppStyle
          ? [`app/controllers/${stem}_controller.php`, `app/controllers/${stem}.php`]
          : [
              `controllers/${stem}_controller.php`,
              `src/Controllers/${value.replaceAll('\\', '/')}.php`,
            ]
        : isAppStyle
          ? [
              `app/controllers/components/${stem}.php`,
              `app/controllers/components/${stem}_component.php`,
            ]
          : [
              `controllers/components/${stem}.php`,
              `controllers/components/${stem}_component.php`,
              `src/Controller/Component/${value.replaceAll('\\', '/')}.php`,
            ]

  return relCandidates.map((candidate) =>
    prefix
      ? `${prefix}${candidate}`
      : isAbsoluteGraphFilesystemPath(rawPath)
        ? resolveGraphPath(filePath, `../${candidate}`)
        : candidate,
  )
}

/**
 * Returns candidate paths for a CodeIgniter model, library, or helper.
 * @param filePath - The path of the PHP file.
 * @param value - The logical name of the entity.
 * @param kind - The kind of CodeIgniter target.
 * @returns Array of candidate path strings.
 */
function getCodeIgniterTargetCandidates(
  filePath: string,
  value: string,
  kind: 'model' | 'library' | 'helper',
): string[] {
  const { prefix, path: rawPath } = splitWorkspacePath(filePath)
  const root = rawPath.startsWith('application/') ? 'application' : 'app'
  const stem = toPhpFileStem(value)
  const relCandidates =
    kind === 'model'
      ? [`${root}/models/${stem}.php`]
      : kind === 'library'
        ? [`${root}/libraries/${stem}.php`]
        : [`${root}/helpers/${stem}_helper.php`, `${root}/helpers/${stem}.php`]

  return relCandidates.map((candidate) =>
    prefix
      ? `${prefix}${candidate}`
      : isAbsoluteGraphFilesystemPath(rawPath)
        ? resolveGraphPath(filePath, `../${candidate}`)
        : candidate,
  )
}

/**
 * Returns candidate paths for a Yii import.
 * @param filePath - The path of the PHP file.
 * @param value - The Yii import path.
 * @returns Array of candidate path strings.
 */
function getYiiImportTargetCandidates(filePath: string, value: string): string[] {
  const { prefix } = splitWorkspacePath(filePath)
  const rel = value.startsWith('application.')
    ? `protected/${value.slice('application.'.length).replaceAll('.', '/')}.php`
    : value.replaceAll('.', '/') + '.php'
  return prefix ? [`${prefix}${rel}`] : [rel]
}

/**
 * Returns candidate paths for a generic PHP class/type namespace.
 * @param filePath - The path of the PHP file.
 * @param value - The namespaced class/type name.
 * @returns Array of candidate path strings.
 */
function getGenericPhpTargetCandidates(filePath: string, value: string): string[] {
  const { prefix } = splitWorkspacePath(filePath)
  const namespaced = value.replaceAll('\\', '/')
  const relCandidates = [`src/${namespaced}.php`, `app/${namespaced}.php`, `lib/${namespaced}.php`]
  return relCandidates.map((candidate) => (prefix ? `${prefix}${candidate}` : candidate))
}

/**
 * Returns candidate paths for a class literal reference.
 * @param filePath - The path of the PHP file.
 * @param value - The class literal string.
 * @returns Array of candidate path strings.
 */
function getFrameworkClassLiteralTargetCandidates(filePath: string, value: string): string[] {
  const normalized = value
    .replace(/^\\+/, '')
    .replace(/::class$/, '')
    .trim()
  if (!normalized || !/[A-Z_\\]/.test(normalized)) return []
  return getGenericPhpTargetCandidates(filePath, normalized)
}

/**
 * Returns the string kind of an AST node.
 * @param node - The AST node.
 * @returns The node kind string.
 */
function nodeKind(node: SgNode): string {
  return String(node.kind())
}

const PHP_OMITTED_RETURN_TYPES = new Set<string>([
  'void',
  'never',
  'mixed',
  'object',
  'string',
  'int',
  'integer',
  'float',
  'double',
  'bool',
  'boolean',
  'array',
  'callable',
  'iterable',
  'null',
  'true',
  'false',
  'resource',
  'numeric',
  'scalar',
  'list',
  'class-string',
  'non-empty-string',
  'positive-int',
  'negative-int',
])

const PHP_RETURN_TYPE_NODE_KINDS = new Set<string>([
  'optional_type',
  'named_type',
  'primitive_type',
  'union_type',
  'intersection_type',
  'disjunctive_normal_form_type',
  'bottom_type',
  'return_type',
])

const PHP_NESTED_SCOPE_KINDS = new Set<string>([
  'function_definition',
  'method_declaration',
  'anonymous_function',
  'arrow_function',
  'class_declaration',
  'anonymous_class',
  'interface_declaration',
  'trait_declaration',
  'enum_declaration',
])

const PHP_TOP_LEVEL_DECLARATION_KINDS = new Set<string>([
  'function_definition',
  'class_declaration',
  'interface_declaration',
  'enum_declaration',
  'trait_declaration',
  'const_declaration',
])

/**
 * Converts an AST node into a 1-based SourceLocation.
 * @param node - AST node.
 * @param filePath - Workspace-prefixed file path.
 * @returns SourceLocation for the node.
 */
function phpNodeLocation(node: SgNode, filePath: string): SourceLocation {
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
 * Returns whether raw comment text is a single-line comment (`//` or `#`).
 * @param raw - Raw comment text.
 * @returns True if single-line comment.
 */
function isPhpLineComment(raw: string): boolean {
  const trimmed = raw.trimStart()
  return trimmed.startsWith('//') || trimmed.startsWith('#')
}

/**
 * Extracts the preceding raw comment text for a node, merging adjacent single-line comments.
 * @param node - The AST node.
 * @returns The raw comment text, or undefined.
 */
function extractRawComment(node: SgNode): string | undefined {
  const prev = node.prev()
  if (!prev || nodeKind(prev) !== 'comment') return undefined
  const prevText = prev.text()
  if (!isPhpLineComment(prevText)) {
    return prevText
  }
  const parts: string[] = [prevText]
  let cursor: SgNode = prev
  while (true) {
    const earlier = cursor.prev()
    if (!earlier || nodeKind(earlier) !== 'comment') break
    const earlierText = earlier.text()
    if (!isPhpLineComment(earlierText)) break
    if (earlier.range().end.line + 1 !== cursor.range().start.line) break
    parts.unshift(earlierText)
    cursor = earlier
  }
  return parts.join('\n')
}

/**
 * Extracts cleaned file-level description from leading PHP header comment blocks.
 * @param root - Parsed PHP program root node.
 * @param symbols - Extracted symbols in the file.
 * @returns Cleaned file description or undefined.
 */
function extractPhpFileDescription(
  root: SgNode,
  symbols: readonly SymbolNode[],
): string | undefined {
  const headerBlocks: HeaderCommentBlock[] = []
  let firstDeclarationLine: number | undefined

  const pushComment = (commentNode: SgNode): void => {
    const text = commentNode.text()
    const range = commentNode.range()
    const startLine = range.start.line + 1
    const endLine = range.end.line + 1
    const prevBlock = headerBlocks.at(-1)
    if (
      prevBlock !== undefined &&
      isPhpLineComment(prevBlock.text) &&
      isPhpLineComment(text) &&
      prevBlock.endLine + 1 === startLine
    ) {
      headerBlocks[headerBlocks.length - 1] = {
        text: `${prevBlock.text}\n${text}`,
        startLine: prevBlock.startLine,
        endLine,
      }
      return
    }
    headerBlocks.push({ text, startLine, endLine })
  }

  const collectFromContainer = (container: SgNode): boolean => {
    for (const child of container.children()) {
      const k = nodeKind(child)
      if (k === 'php_tag' || k === 'declare_statement' || k === 'namespace_use_declaration') {
        continue
      }
      if (k === 'comment') {
        pushComment(child)
        continue
      }
      if (k === 'namespace_definition') {
        const body = child.children().find((c) => nodeKind(c) === 'compound_statement')
        if (body !== undefined) {
          if (collectFromContainer(body)) return true
        }
        continue
      }
      if (PHP_TOP_LEVEL_DECLARATION_KINDS.has(k)) {
        firstDeclarationLine = child.range().start.line + 1
        return true
      }
      // Stop at any other executable statement before declarations
      if (child.isNamed()) {
        firstDeclarationLine = child.range().start.line + 1
        return true
      }
    }
    return false
  }

  collectFromContainer(root)

  if (firstDeclarationLine === undefined && symbols.length > 0) {
    let minLine = Number.POSITIVE_INFINITY
    for (const sym of symbols) {
      if (sym.line < minLine) minLine = sym.line
    }
    if (Number.isFinite(minLine)) firstDeclarationLine = minLine
  }

  return extractFileDescription({ headerBlocks, firstDeclarationLine })
}

/**
 * Finds the start index of the first child of `node` that is not an `attribute_list`.
 * @param node - Declaration AST node.
 * @returns Character start index in source content.
 */
function phpDeclarationStartWithoutAttributes(node: SgNode): number {
  for (const child of node.children()) {
    if (nodeKind(child) !== 'attribute_list') {
      return child.range().start.index
    }
  }
  return node.range().start.index
}

/**
 * Extracts normalized native declaration header for a function, method, class, interface, trait, or enum.
 * Excludes leading `#[...]` attributes, `{...}` bodies, and trailing `;`.
 * @param node - Declaration AST node.
 * @param content - Full source text.
 * @returns Normalized declaration text, or undefined.
 */
function extractPhpContainerOrCallableDeclarationText(
  node: SgNode,
  content: string,
): string | undefined {
  const startIndex = phpDeclarationStartWithoutAttributes(node)
  let endIndex = node.range().end.index
  for (const child of node.children()) {
    const k = nodeKind(child)
    if (k === 'compound_statement' || k === 'declaration_list' || k === 'enum_declaration_list') {
      endIndex = child.range().start.index
      break
    }
  }
  if (endIndex <= startIndex) return undefined
  return normalizeContractText(content.slice(startIndex, endIndex))
}

/**
 * Extracts normalized native declaration header for a PHP property element or const element.
 * Excludes leading `#[...]` attributes, initializers, and trailing `;`.
 * @param containerNode - Enclosing `property_declaration` or `const_declaration` node.
 * @param firstElementKind - Child kind (`property_element` or `const_element`).
 * @param memberNameText - Exact member spelling (e.g. `$foo` or `BAR`).
 * @param content - Full source text.
 * @returns Normalized declaration text, or undefined.
 */
function extractPhpFieldOrConstDeclarationText(
  containerNode: SgNode,
  firstElementKind: 'property_element' | 'const_element',
  memberNameText: string,
  content: string,
): string | undefined {
  const startIndex = phpDeclarationStartWithoutAttributes(containerNode)
  const firstElement = containerNode.children().find((c) => nodeKind(c) === firstElementKind)
  if (!firstElement) return undefined
  const prefix = content.slice(startIndex, firstElement.range().start.index)
  return normalizeContractText(`${prefix} ${memberNameText}`)
}

/**
 * Extracts normalized native declaration header for a PHP enum case (`case Name`).
 * Excludes leading `#[...]` attributes, backed value initializer, and trailing `;`.
 * @param enumCaseNode - `enum_case` AST node.
 * @param nameNode - Enum case name node.
 * @param content - Full source text.
 * @returns Normalized declaration text, or undefined.
 */
function extractPhpEnumCaseDeclarationText(
  enumCaseNode: SgNode,
  nameNode: SgNode,
  content: string,
): string | undefined {
  const startIndex = phpDeclarationStartWithoutAttributes(enumCaseNode)
  const endIndex = nameNode.range().end.index
  if (endIndex <= startIndex) return undefined
  return normalizeContractText(content.slice(startIndex, endIndex))
}

/**
 * Finds the native PHP return type AST node on a function or method declaration.
 * @param node - `function_definition` or `method_declaration` node.
 * @returns Return type node, or undefined when untyped.
 */
function findPhpReturnTypeNode(node: SgNode): SgNode | undefined {
  const fromField = node.field('return_type')
  if (fromField !== null) return fromField

  let seenParams = false
  for (const child of node.children()) {
    const k = nodeKind(child)
    if (k === 'formal_parameters') {
      seenParams = true
      continue
    }
    if (k === 'compound_statement') break
    if (seenParams && PHP_RETURN_TYPE_NODE_KINDS.has(k)) {
      return child
    }
  }
  return undefined
}

/**
 * Extracts the first balanced type expression token from a PHPDoc tag remainder.
 * @param rest - Text following `@return` or `@throws`.
 * @returns The extracted type expression, or undefined.
 */
function extractFirstPhpDocTypeToken(rest: string): string | undefined {
  const trimmed = rest.trim()
  if (trimmed.length === 0) return undefined
  let depth = 0
  let i = 0
  while (i < trimmed.length) {
    const ch = trimmed[i]
    if (ch === undefined) break
    if (ch === '<' || ch === '(' || ch === '{' || ch === '[') {
      depth++
    } else if (ch === '>' || ch === ')' || ch === '}' || ch === ']') {
      if (depth > 0) depth--
    } else if (depth === 0 && /\s/.test(ch)) {
      const after = trimmed.slice(i)
      const opMatch = /^\s*([|&])\s*/.exec(after)
      if (opMatch !== null) {
        i += opMatch[0].length
        continue
      }
      break
    }
    i++
  }
  const token = trimmed.slice(0, i).trim()
  return token.length > 0 ? token : undefined
}

/**
 * Splits a PHP type expression on top-level `|` union separators.
 * @param typeText - Type expression text.
 * @returns Array of trimmed union branches.
 */
function splitPhpTopLevelUnion(typeText: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < typeText.length; i++) {
    const ch = typeText[i]
    if (ch === undefined) break
    if (ch === '<' || ch === '(' || ch === '{' || ch === '[') {
      depth++
    } else if (ch === '>' || ch === ')' || ch === '}' || ch === ']') {
      if (depth > 0) depth--
    } else if (ch === '|' && depth === 0) {
      parts.push(typeText.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(typeText.slice(start).trim())
  return parts.filter((part) => part.length > 0)
}

/**
 * Extracts the normalized `@return` type from a cleaned PHPDoc comment.
 * @param cleanedComment - Cleaned PHPDoc comment text.
 * @returns Normalized return type string, or undefined.
 */
function extractPhpDocReturnType(cleanedComment: string | undefined): string | undefined {
  if (cleanedComment === undefined) return undefined
  for (const line of cleanedComment.split('\n')) {
    const match = /^\s*@return\s+(.+)$/i.exec(line)
    if (match === null) continue
    const token = extractFirstPhpDocTypeToken(match[1] ?? '')
    if (token !== undefined) {
      return normalizeContractText(token)
    }
  }
  return undefined
}

/**
 * Splits a written PHP type name into its simple type name and optional namespace qualifier.
 * @param written - Raw PHP type spelling (e.g. `\App\Domain\User` or `User`).
 * @returns Type name and optional qualifier, or undefined if not a valid PHP type identifier.
 */
function splitPhpTypeName(
  written: string,
): { readonly typeName: string; readonly qualifier?: string } | undefined {
  const trimmed = written.trim().replace(/^\\+/, '')
  if (trimmed.length === 0) return undefined
  const segments = trimmed.split('\\').filter(Boolean)
  if (segments.length === 0) return undefined
  for (const segment of segments) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(segment)) return undefined
  }
  const typeName = segments[segments.length - 1]
  if (typeName === undefined) return undefined
  if (segments.length === 1) {
    return { typeName }
  }
  return { typeName, qualifier: segments.slice(0, -1).join('\\') }
}

/**
 * Resolves a written PHP type name to a normalized namespace/import-qualified deduplication key.
 * @param written - Written PHP type spelling.
 * @param namespace - Current file namespace, if any.
 * @param imports - File `use` import declarations.
 * @returns Lowercased canonical qualified type key.
 */
function resolvePhpQualifiedTypeKey(
  written: string,
  namespace: string | undefined,
  imports: readonly ImportDeclaration[],
): string {
  const trimmed = written.trim()
  if (trimmed.startsWith('\\')) {
    return trimmed.replace(/^\\+/, '').toLowerCase()
  }
  const [first = '', ...rest] = trimmed.split('\\')
  const matchedImport = imports.find(
    (imp) => imp.kind === ImportDeclarationKind.Named && imp.localName === first,
  )
  if (matchedImport !== undefined) {
    const base = matchedImport.specifier.replace(/^\\+/, '')
    return [base, ...rest].join('\\').toLowerCase()
  }
  if (namespace !== undefined && namespace.length > 0) {
    return `${namespace}\\${trimmed}`.toLowerCase()
  }
  return trimmed.toLowerCase()
}

/**
 * Extracts a `ReturnPrincipalReferenceFact` from a PHP return type string when a single
 * non-primitive principal type can be determined.
 *
 * @param params - Symbol, return type text, enclosing class name, and location info.
 * @param params.symbolId - Id of the callable symbol that owns the return type.
 * @param params.filePath - Absolute path of the file containing the symbol.
 * @param params.returnTypeText - Canonical return type text to parse.
 * @param params.enclosingClassName - Enclosing class name for `self`/`static`/`$this` resolution.
 * @param params.location - Source location of the return type evidence.
 * @returns ReturnPrincipalReferenceFact or undefined.
 */
function extractPhpReturnPrincipal(params: {
  readonly symbolId: string
  readonly filePath: string
  readonly returnTypeText: string
  readonly enclosingClassName?: string | undefined
  readonly location: SourceLocation
}): ReturnPrincipalReferenceFact | undefined {
  let candidate = params.returnTypeText.trim()
  while (candidate.startsWith('(') && candidate.endsWith(')')) {
    candidate = candidate.slice(1, -1).trim()
  }
  if (candidate.startsWith('?')) {
    candidate = candidate.slice(1).trim()
  }

  const unionParts = splitPhpTopLevelUnion(candidate)
  const nonNullParts = unionParts.filter((part) => part.toLowerCase() !== 'null')
  if (nonNullParts.length !== 1) return undefined

  let principal = nonNullParts[0]
  if (principal === undefined) return undefined
  if (principal.startsWith('?')) {
    principal = principal.slice(1).trim()
  }

  // Omit intersections, generics, array shapes, array suffixes, and callables
  if (/[&<>\[\](){},\s]/.test(principal)) return undefined

  const lower = principal.toLowerCase()
  if (lower === 'self' || lower === 'static' || lower === '$this') {
    if (params.enclosingClassName === undefined) return undefined
    return {
      symbolId: params.symbolId,
      filePath: params.filePath,
      typeName: params.enclosingClassName,
      requiresUnwrap: false,
      location: params.location,
    }
  }

  if (PHP_OMITTED_RETURN_TYPES.has(lower)) return undefined

  const parsed = splitPhpTypeName(principal)
  if (parsed === undefined) return undefined

  return {
    symbolId: params.symbolId,
    filePath: params.filePath,
    typeName: parsed.typeName,
    ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
    requiresUnwrap: false,
    location: params.location,
  }
}

/**
 * Internal throw evidence entry before canonical formatting and ThrowTypeFact emission.
 */
interface PhpThrowEntry {
  readonly displayName: string
  readonly normalizedKey: string
  readonly typeName: string
  readonly qualifier?: string | undefined
  readonly source: 'body' | 'documentation'
  readonly location: SourceLocation
}

/**
 * Collects own-body `throw new X(...)` entries for a function or method without descending
 * into nested callables or classes. Rethrown variables (`throw $e`) are ignored.
 * @param callableNode - `function_definition` or `method_declaration` node.
 * @param filePath - Workspace-prefixed file path.
 * @param namespace - File namespace, if any.
 * @param imports - File `use` imports.
 * @returns Ordered own-body throw entries.
 */
function collectOwnBodyThrows(
  callableNode: SgNode,
  filePath: string,
  namespace: string | undefined,
  imports: readonly ImportDeclaration[],
): PhpThrowEntry[] {
  const body = callableNode.children().find((c) => nodeKind(c) === 'compound_statement')
  if (!body) return []

  const entries: PhpThrowEntry[] = []
  const walkBody = (node: SgNode): void => {
    const k = nodeKind(node)
    if (PHP_NESTED_SCOPE_KINDS.has(k)) return

    if (k === 'throw_expression') {
      let operand = node.children().find((c) => c.isNamed())
      while (operand !== undefined && nodeKind(operand) === 'parenthesized_expression') {
        operand = operand.children().find((c) => c.isNamed())
      }
      if (operand !== undefined && nodeKind(operand) === 'object_creation_expression') {
        const classNode =
          operand.field('class') ??
          operand.children().find((c) => {
            const ck = nodeKind(c)
            return ck === 'name' || ck === 'qualified_name'
          })
        const rawWritten = classNode?.text().trim()
        if (rawWritten !== undefined && rawWritten.length > 0) {
          const parsed = splitPhpTypeName(rawWritten)
          if (parsed !== undefined) {
            entries.push({
              displayName: rawWritten,
              normalizedKey: resolvePhpQualifiedTypeKey(rawWritten, namespace, imports),
              typeName: parsed.typeName,
              ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
              source: 'body',
              location: phpNodeLocation(operand, filePath),
            })
          }
        }
      }
      return
    }

    for (const child of node.children()) {
      walkBody(child)
    }
  }

  walkBody(body)
  return entries
}

/**
 * Extracts PHPDoc `@throws` entries from a cleaned comment.
 * @param cleanedComment - Cleaned PHPDoc comment text.
 * @param fallbackLocation - Source location to attribute doc throw facts to.
 * @param namespace - File namespace, if any.
 * @param imports - File `use` imports.
 * @returns Ordered PHPDoc throw entries.
 */
function extractPhpDocThrows(
  cleanedComment: string | undefined,
  fallbackLocation: SourceLocation,
  namespace: string | undefined,
  imports: readonly ImportDeclaration[],
): PhpThrowEntry[] {
  if (cleanedComment === undefined) return []
  const entries: PhpThrowEntry[] = []
  for (const line of cleanedComment.split('\n')) {
    const match = /^\s*@throws\s+(.+)$/i.exec(line)
    if (match === null) continue
    const token = extractFirstPhpDocTypeToken(match[1] ?? '')
    if (token === undefined) continue
    for (const part of splitPhpTopLevelUnion(token)) {
      const cleanedPart = part.replace(/^\?/, '').trim()
      const parsed = splitPhpTypeName(cleanedPart)
      if (parsed === undefined) continue
      entries.push({
        displayName: cleanedPart,
        normalizedKey: resolvePhpQualifiedTypeKey(cleanedPart, namespace, imports),
        typeName: parsed.typeName,
        ...(parsed.qualifier !== undefined ? { qualifier: parsed.qualifier } : {}),
        source: 'documentation',
        location: fallbackLocation,
      })
    }
  }
  return entries
}

/**
 * Checks whether a call or object-creation AST node is the direct operand of a `throw_expression`.
 * @param node - Call or object-creation AST node.
 * @returns True if directly thrown.
 */
function isDirectThrowOperandNode(node: SgNode): boolean {
  let parent = node.parent()
  while (parent !== null && nodeKind(parent) === 'parenthesized_expression') {
    parent = parent.parent()
  }
  return parent !== null && nodeKind(parent) === 'throw_expression'
}

/**
 * Records variable write counts per PHP lexical scope (file, function/method, closure, class).
 * @param root - Root AST node.
 * @param filePath - File path used as root scope key.
 * @returns Map from scope key to map of variable name (without `$`) to write count.
 */
function collectPhpScopeVariableWriteCounts(
  root: SgNode,
  filePath: string,
): Map<string, Map<string, number>> {
  const countsByScope = new Map<string, Map<string, number>>()

  const recordWrite = (scopeKey: string, varName: string): void => {
    const normalized = varName.replace(/^\$/, '')
    if (normalized.length === 0 || normalized === 'this') return
    let scopeCounts = countsByScope.get(scopeKey)
    if (scopeCounts === undefined) {
      scopeCounts = new Map<string, number>()
      countsByScope.set(scopeKey, scopeCounts)
    }
    scopeCounts.set(normalized, (scopeCounts.get(normalized) ?? 0) + 1)
  }

  const recordTargetWrites = (scopeKey: string, target: SgNode): void => {
    const tk = nodeKind(target)
    if (tk === 'variable_name') {
      recordWrite(scopeKey, target.text())
      return
    }
    if (tk === 'list_literal' || tk === 'pair' || tk === 'by_ref') {
      for (const child of target.children()) {
        recordTargetWrites(scopeKey, child)
      }
    }
  }

  const walk = (node: SgNode, scopeKey: string): void => {
    const k = nodeKind(node)
    if (PHP_NESTED_SCOPE_KINDS.has(k)) {
      const r = node.range()
      const innerScopeKey = `${k}:${r.start.line + 1}:${r.start.column}`
      for (const child of node.children()) {
        walk(child, innerScopeKey)
      }
      return
    }

    if (
      k === 'simple_parameter' ||
      k === 'variadic_parameter' ||
      k === 'property_promotion_parameter'
    ) {
      const varNode =
        node.field('name') ?? node.children().find((c) => nodeKind(c) === 'variable_name')
      if (varNode !== undefined && varNode !== null) {
        recordWrite(scopeKey, varNode.text())
      }
    } else if (
      k === 'assignment_expression' ||
      k === 'augmented_assignment_expression' ||
      k === 'reference_assignment_expression'
    ) {
      const left = node.field('left') ?? node.children().find((c) => c.isNamed())
      if (left !== undefined && left !== null) {
        recordTargetWrites(scopeKey, left)
      }
    } else if (k === 'update_expression') {
      const operand = node.children().find((c) => nodeKind(c) === 'variable_name')
      if (operand !== undefined) {
        recordWrite(scopeKey, operand.text())
      }
    } else if (k === 'catch_clause') {
      const varNode =
        node.field('name') ?? node.children().find((c) => nodeKind(c) === 'variable_name')
      if (varNode !== undefined && varNode !== null) {
        recordWrite(scopeKey, varNode.text())
      }
    } else if (k === 'foreach_statement') {
      let seenAs = false
      for (const child of node.children()) {
        if (!child.isNamed() && child.text() === 'as') {
          seenAs = true
          continue
        }
        if (seenAs && child.isNamed()) {
          recordTargetWrites(scopeKey, child)
          break
        }
      }
    }

    for (const child of node.children()) {
      walk(child, scopeKey)
    }
  }

  walk(root, filePath)
  return countsByScope
}

/**
 * Resolves the enclosing lexical scope key for a PHP AST node by walking ancestors
 * to the nearest nested scope boundary, falling back to `filePath`.
 * @param node - AST node whose enclosing scope key is needed.
 * @param filePath - File path used as the root scope key.
 * @returns Scope key matching keys produced by {@link collectPhpScopeVariableWriteCounts}.
 */
function findEnclosingPhpScopeKey(node: SgNode, filePath: string): string {
  let current: SgNode | null = node.parent()
  while (current !== null) {
    const kind = nodeKind(current)
    if (PHP_NESTED_SCOPE_KINDS.has(kind)) {
      const r = current.range()
      return `${kind}:${r.start.line + 1}:${r.start.column}`
    }
    current = current.parent()
  }
  return filePath
}

/**
 * Returns the assigned local binding name (without `$`) when `callNode` is the single
 * call initializer of a simple `$var = <call>` assignment that is never reassigned in its scope.
 * @param callNode - Call or object-creation AST node.
 * @param filePath - File path used as root scope key.
 * @param writeCounts - Precomputed per-scope variable write counts.
 * @returns Binding name without `$`, or undefined.
 */
function getAssignedBindingNameForCall(
  callNode: SgNode,
  filePath: string,
  writeCounts: ReadonlyMap<string, ReadonlyMap<string, number>>,
): string | undefined {
  let expr: SgNode = callNode
  let parent = expr.parent()
  while (parent !== null && nodeKind(parent) === 'parenthesized_expression') {
    expr = parent
    parent = expr.parent()
  }
  if (parent === null || nodeKind(parent) !== 'assignment_expression') return undefined

  const left = parent.field('left') ?? parent.children().find((c) => c.isNamed())
  const right =
    parent.field('right') ??
    parent
      .children()
      .filter((c) => c.isNamed())
      .at(-1)
  if (left === null || left === undefined || right === null || right === undefined) return undefined

  // Ensure `expr` is the exact right-hand side of the assignment (not a sub-expression)
  const exprRange = expr.range()
  const rightRange = right.range()
  if (
    exprRange.start.index !== rightRange.start.index ||
    exprRange.end.index !== rightRange.end.index
  ) {
    return undefined
  }

  // Only simple `$var = ...`, excluding destructuring `[$a, $b] = ...` / `list(...)`, properties, etc.
  if (nodeKind(left) !== 'variable_name') return undefined
  const varName = left.text().replace(/^\$/, '')
  if (varName.length === 0 || varName === 'this') return undefined

  const scopeKey = findEnclosingPhpScopeKey(parent, filePath)
  const writes = writeCounts.get(scopeKey)?.get(varName)
  return writes === 1 ? varName : undefined
}

/**
 * Splits a workspace-prefixed file path into prefix and relative/absolute path.
 * Absolute filesystem paths (POSIX, drive-letter, UNC) are returned without a workspace prefix.
 * @param filePath - The file path to split.
 * @returns Prefix and normalized path portion.
 */
function splitWorkspacePath(filePath: string): { prefix: string; path: string } {
  if (isAbsoluteGraphFilesystemPath(filePath)) return { prefix: '', path: filePath }
  const identity = splitWorkspaceIdentity(filePath)
  if (identity === null) return { prefix: '', path: filePath }
  return { prefix: `${identity.workspace}:`, path: identity.relativePath }
}

/**
 * Converts a PHP/Cake-style class or component name to snake_case file stem.
 * @param value - The logical class/component name.
 * @returns The normalized file stem.
 */
function toPhpFileStem(value: string): string {
  const tail =
    value.replaceAll('\\', '/').replaceAll('.', '/').split('/').filter(Boolean).at(-1) ?? value

  return tail
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replaceAll('-', '_')
    .toLowerCase()
}

/**
 * Returns the canonical class-like tail for a PHP dependency reference.
 * @param value - Raw loader or class-literal value.
 * @returns The normalized class tail.
 */
function getPhpClassTail(value: string): string {
  return (
    value
      .replace(/^\\+/, '')
      .replace(/::class$/, '')
      .replaceAll('/', '\\')
      .split('\\')
      .filter(Boolean)
      .at(-1) ?? value
  )
}

/**
 * Collects resolvable terminal class/interface names from a PHP return-type spelling
 * (`?Change`, `Change|null`, `\App\Foo|Bar`), excluding omitted builtins and `null`.
 * @param returnTypeText - Raw return-type text (may include a leading `:`).
 * @returns Unique simple type names suitable for BindingSourceKind.ReturnType targets.
 */
function collectPhpReturnTypeReferenceNames(returnTypeText: string): string[] {
  let candidate = returnTypeText.replace(/^:\s*/, '').trim()
  while (candidate.startsWith('(') && candidate.endsWith(')')) {
    candidate = candidate.slice(1, -1).trim()
  }
  const names = new Set<string>()
  for (let part of splitPhpTopLevelUnion(candidate)) {
    if (part.startsWith('?')) {
      part = part.slice(1).trim()
    }
    if (part.toLowerCase() === 'null') continue
    // Skip intersections, generics, arrays, callables
    if (/[&<>\[\](){},\s]/.test(part)) continue
    const lower = part.toLowerCase()
    if (PHP_OMITTED_RETURN_TYPES.has(lower)) continue
    if (lower === 'self' || lower === 'static' || lower === '$this') continue
    const parsed = splitPhpTypeName(part)
    if (parsed === undefined) continue
    if (!/^[A-Z]/.test(parsed.typeName)) continue
    names.add(parsed.typeName)
  }
  return [...names]
}

/**
 * Direct member evidence for an owner in PHP.
 */
export interface PhpDirectMemberEvidence {
  readonly ownerSymbolId: string
  readonly symbol: SymbolNode
  readonly node: SgNode
  readonly semantics: MemberSemantics
}

/**
 * Classifies a PHP method from its declaration name and the direct modifiers of its definition.
 * Modifiers are read directly from the parser node of the method itself, never by scanning the owner class.
 * @param symbol - Extracted method declaration symbol.
 * @param memberNode - AST node of the method declaration.
 * @returns Proven shared member form.
 */
function phpMemberSemantics(symbol: SymbolNode, memberNode: SgNode): MemberSemantics {
  if (symbol.name.toLowerCase() === '__construct') return { kind: MemberKind.Constructor }
  const isStatic = memberNode.children().some((child) => nodeKind(child) === 'static_modifier')
  return {
    kind: MemberKind.Method,
    dispatch: isStatic ? MemberDispatch.Static : MemberDispatch.Instance,
  }
}

/**
 * Collects direct-member evidence for a PHP class-like owner without descending into method bodies.
 * @param ownerNode - Class-like AST node (class, interface, enum, trait).
 * @param ownerSymbol - Symbol corresponding to the owner.
 * @param symbols - Declaration symbol index for exact symbol lookup.
 * @param observer - Optional observer recording structural work.
 * @returns Array of direct member evidence in source order.
 */
export function collectPhpDirectMemberEvidence(
  ownerNode: SgNode,
  ownerSymbol: SymbolNode,
  symbols: DeclarationSymbolIndex,
  observer?: StructuralWorkObserver,
): readonly PhpDirectMemberEvidence[] {
  let bodyNode: SgNode | undefined
  for (const child of ownerNode.children()) {
    const k = nodeKind(child)
    if (k === 'declaration_list' || k === 'enum_declaration_list') {
      bodyNode = child
      break
    }
  }
  if (!bodyNode) return []

  const results: PhpDirectMemberEvidence[] = []

  for (const member of bodyNode.children()) {
    observer?.record('owner-member-node-visited')
    const mk = nodeKind(member)

    if (mk === 'method_declaration') {
      const nameNode = member.field('name')
      const name = nameNode?.text()
      if (!name) continue
      const memberRange = member.range()
      const line = memberRange.start.line + 1
      const col = memberRange.start.column
      const symbol = symbols.find(SymbolKind.Method, name, line, col)
      if (!symbol) continue
      const semantics = phpMemberSemantics(symbol, member)
      results.push({
        ownerSymbolId: ownerSymbol.id,
        symbol,
        node: member,
        semantics,
      })
    } else if (mk === 'property_declaration') {
      const memberRange = member.range()
      const line = memberRange.start.line + 1
      const col = memberRange.start.column
      for (const propChild of member.children()) {
        if (nodeKind(propChild) !== 'property_element') continue
        const varName = propChild.field('name')
        if (!varName) continue
        const name = varName.text().replace(/^\$/, '')
        if (!name) continue
        const symbol = symbols.find(SymbolKind.Property, name, line, col)
        if (!symbol) continue
        results.push({
          ownerSymbolId: ownerSymbol.id,
          symbol,
          node: member,
          semantics: {
            kind: MemberKind.Property,
            dispatch: MemberDispatch.Instance,
          },
        })
      }
    } else if (mk === 'const_declaration') {
      for (const constChild of member.children()) {
        if (nodeKind(constChild) !== 'const_element') continue
        const nameNode = constChild.child(0)
        if (nameNode && nodeKind(nameNode) === 'name') {
          const name = nameNode.text()
          const constRange = constChild.range()
          const line = constRange.start.line + 1
          const col = constRange.start.column
          const symbol = symbols.find(SymbolKind.Property, name, line, col)
          if (!symbol) continue
          results.push({
            ownerSymbolId: ownerSymbol.id,
            symbol,
            node: constChild,
            semantics: {
              kind: MemberKind.Property,
              dispatch: MemberDispatch.Instance,
            },
          })
        }
      }
    } else if (mk === 'enum_case') {
      const nameNode = member.field('name') ?? member.children().find((c) => nodeKind(c) === 'name')
      const name = nameNode?.text()
      if (name) {
        const memberRange = member.range()
        const line = memberRange.start.line + 1
        const col = memberRange.start.column
        const symbol = symbols.find(SymbolKind.Property, name, line, col)
        if (symbol) {
          results.push({
            ownerSymbolId: ownerSymbol.id,
            symbol,
            node: member,
            semantics: {
              kind: MemberKind.Property,
              dispatch: MemberDispatch.Instance,
            },
          })
        }
      }
    }
  }

  return results
}

/**
 * Builds the unique alias names associated with a PHP dependency reference.
 * @param value - Raw loader or class-literal value.
 * @returns Unique alias names.
 */
function buildAliasNames(value: string): string[] {
  const base = getPhpClassTail(value)
  return Array.from(new Set([`$this->${base}`, `$${base}`]))
}

/**
 * Resolved dynamic-loader binding found in a PHP file.
 */
interface LoaderBinding {
  readonly via: string
  readonly value: string
  readonly targetPath: string | undefined
  readonly aliasNames: readonly string[]
  readonly scope: 'file' | 'class' | 'method'
}

/**
 * Represents a local PHP class-like declaration and the methods it owns.
 */
interface PhpTypeInfo {
  readonly name: string
  readonly symbolId: string
  readonly kind: 'class' | 'interface' | 'type' | 'enum'
  readonly extendsNames: readonly string[]
  readonly implementsNames: readonly string[]
  readonly traitNames: readonly string[]
  /** Parser range of each written name, aligned with `extendsNames`. */
  readonly extendsRanges: readonly SourceRange[]
  /** Parser range of each written name, aligned with `implementsNames`. */
  readonly implementsRanges: readonly SourceRange[]
  /** Parser range of each written name, aligned with `traitNames`. */
  readonly traitRanges: readonly SourceRange[]
  readonly methodsByName: ReadonlyMap<string, string>
  readonly memberSymbolIds: readonly string[]
  readonly memberFormsById: ReadonlyMap<string, MemberSemantics>
}

/**
 * Maps CakePHP loader package names to a concrete target kind when possible.
 * @param packageName - The package or directory argument passed to the loader.
 * @returns The inferred Cake target kind, or undefined when unsupported.
 */
function getCakePackageKind(packageName: string): 'model' | 'controller' | 'component' | undefined {
  const normalized = packageName.trim().toLowerCase()
  if (normalized === 'model' || normalized === 'models') return 'model'
  if (normalized === 'controller' || normalized === 'controllers') return 'controller'
  if (normalized === 'component' || normalized === 'components') return 'component'
  return undefined
}

/**
 * Parsed Composer manifest data extracted during single-pass inspection.
 */
interface ParsedComposerManifest {
  readonly name?: string | undefined
  readonly psr4: Array<[string, string]>
  readonly autoloadDevDirs: ReadonlySet<string>
}

/**
 * Inspects a candidate composer.json manifest.
 * @param content - Manifest content.
 * @param manifestPath - Absolute manifest path.
 * @returns Manifest inspection result.
 */
function inspectComposerManifest(
  content: string,
  manifestPath: string,
): ManifestInspection<ParsedComposerManifest> {
  try {
    const pkg = JSON.parse(content) as {
      name?: unknown
      autoload?: { 'psr-4'?: Record<string, string | string[]> }
      'autoload-dev'?: { 'psr-4'?: Record<string, string | string[]> }
    }
    const manifestDir = path.dirname(manifestPath)
    const prefixDirs = new Map<string, string[]>()
    const autoloadDevDirs = new Set<string>()

    for (const [prefix, relDirs] of Object.entries(pkg.autoload?.['psr-4'] ?? {})) {
      const dirs = (Array.isArray(relDirs) ? relDirs : [relDirs]).filter(
        (d): d is string => typeof d === 'string',
      )
      const existing = prefixDirs.get(prefix) ?? []
      for (const relDir of dirs) {
        const abs = toPortableGraphPath(canonical(path.resolve(manifestDir, relDir)))
        if (!existing.includes(abs)) existing.push(abs)
      }
      prefixDirs.set(prefix, existing)
    }

    for (const [prefix, relDirs] of Object.entries(pkg['autoload-dev']?.['psr-4'] ?? {})) {
      const dirs = (Array.isArray(relDirs) ? relDirs : [relDirs]).filter(
        (d): d is string => typeof d === 'string',
      )
      const existing = prefixDirs.get(prefix) ?? []
      for (const relDir of dirs) {
        const abs = toPortableGraphPath(canonical(path.resolve(manifestDir, relDir)))
        autoloadDevDirs.add(abs)
        if (!existing.includes(abs)) existing.push(abs)
      }
      prefixDirs.set(prefix, existing)
    }

    const psr4: Array<[string, string]> = []
    for (const [prefix, dirs] of prefixDirs) {
      for (const dir of dirs) {
        psr4.push([prefix, dir])
      }
    }
    psr4.sort((a, b) => b[0].length - a[0].length)

    const parsedName = typeof pkg.name === 'string' && pkg.name.trim() !== '' ? pkg.name : undefined
    const parsed: ParsedComposerManifest = {
      name: parsedName,
      psr4,
      autoloadDevDirs,
    }

    if (parsedName !== undefined) {
      return { kind: 'match', value: parsed }
    }
    return { kind: 'fallback', value: parsed }
  } catch {
    return { kind: 'skip' }
  }
}

/**
 * Returns whether a PHP `use` declaration or clause imports the function or constant namespace.
 * @param node - A `namespace_use_declaration` or `namespace_use_clause`.
 * @returns True when a direct child is `function` or `const`.
 */
function isPhpFunctionOrConstUse(node: SgNode): boolean {
  return node.children().some((child) => {
    const kind = nodeKind(child)
    return kind === 'function' || kind === 'const'
  })
}

/**
 * Collects class-like `namespace_use_clause` nodes from a `use` declaration.
 * Includes direct clauses and clauses nested under a `namespace_use_group`.
 * @param declaration - A `namespace_use_declaration`.
 * @returns Class-like use clauses in source order.
 */
function collectPhpClassLikeUseClauses(declaration: SgNode): SgNode[] {
  const clauses: SgNode[] = []
  for (const child of declaration.children()) {
    const kind = nodeKind(child)
    if (kind === 'namespace_use_clause') {
      clauses.push(child)
      continue
    }
    if (kind !== 'namespace_use_group') continue
    for (const groupChild of child.children()) {
      if (nodeKind(groupChild) === 'namespace_use_clause') clauses.push(groupChild)
    }
  }
  return clauses
}

/**
 * Reads the namespace prefix of a grouped PHP `use` declaration.
 * @param declaration - A `namespace_use_declaration`.
 * @returns The `namespace_name` text, or an empty string when the declaration is not grouped.
 */
function phpNamespaceUseGroupPrefix(declaration: SgNode): string {
  const hasGroup = declaration.children().some((child) => nodeKind(child) === 'namespace_use_group')
  if (!hasGroup) return ''
  const prefix = declaration.children().find((child) => nodeKind(child) === 'namespace_name')
  return prefix?.text() ?? ''
}

/**
 * Reads the imported spelling and optional alias from a class-like PHP `use` clause.
 * @param clause - A `namespace_use_clause`.
 * @returns The imported spelling and alias, or undefined when the spelling cannot be read.
 */
function parsePhpClassLikeUseClause(
  clause: SgNode,
): { importedSpelling: string; alias: string | undefined } | undefined {
  let importedSpelling: string | undefined
  let alias: string | undefined
  let seenAs = false
  for (const part of clause.children()) {
    const partKind = nodeKind(part)
    if (partKind === 'qualified_name') {
      importedSpelling = part.text()
    } else if (!part.isNamed() && part.text() === 'as') {
      seenAs = true
    } else if (seenAs && partKind === 'name') {
      alias = part.text()
    } else if (partKind === 'namespace_aliasing_clause') {
      for (const aliasChild of part.children()) {
        if (nodeKind(aliasChild) === 'name') alias = aliasChild.text()
      }
    } else if (partKind === 'name' && importedSpelling === undefined && !seenAs) {
      importedSpelling = part.text()
    }
  }
  if (importedSpelling === undefined) return undefined
  return { importedSpelling, alias }
}

/**
 * Builds the import specifier for a class-like PHP `use` clause.
 * @param importedSpelling - Clause spelling, which may already be qualified.
 * @param groupPrefix - Grouped-use namespace prefix, or empty for a non-grouped declaration.
 * @returns The specifier stored on the import declaration.
 */
function phpClassLikeUseSpecifier(importedSpelling: string, groupPrefix: string): string {
  if (groupPrefix.length === 0) return importedSpelling
  if (importedSpelling === groupPrefix || importedSpelling.startsWith(`${groupPrefix}\\`)) {
    return importedSpelling
  }
  return `${groupPrefix}\\${importedSpelling}`
}

/**
 * Language adapter for PHP files using tree-sitter via ast-grep.
 * Extracts functions, classes, methods, interfaces, enums, traits, and constants.
 */
export class PhpLanguageAdapter implements LanguageAdapter {
  private readonly packageResolutionFacet: PackageResolutionFacet = {
    ecosystem: 'composer',
    identity: (codeRoot, repoRoot, report) => this.getPackageIdentity(codeRoot, repoRoot, report),
    prepare: (context) => this.preparePackages(context),
    matchSpecifier: (specifier, knownPackages, session) =>
      this.matchQualifiedNameToPackage(specifier, knownPackages, session),
    entrySurface: (request) => this.qualifiedNameEntries(request),
  }

  /**
   * Package identity, autoload preparation, qualified-name matching, and the package entry surface.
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

  private readonly qualifiedNameResolutionFacet: QualifiedNameResolutionFacet = {
    build: (namespace, symbolName) => this.buildQualifiedName(namespace, symbolName),
    resolveToPath: (qualifiedName, codeRoot, session) =>
      this.resolveQualifiedNameFromSession(qualifiedName, codeRoot, session),
  }

  /**
   * Qualified-name construction and qualified-name to file mapping.
   * @returns The facet this adapter provides.
   */
  get qualifiedNameResolution(): QualifiedNameResolutionFacet {
    return this.qualifiedNameResolutionFacet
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
   * Declares deterministic PHP reference semantics.
   * @returns Supported reference capabilities.
   */
  capabilities(): AdapterCapabilities {
    return {
      declarations: true,
      members: true,
      publicBindings: false,
      localBindings: true,
      hierarchy: true,
      buildContext: false,
    }
  }

  /**
   * Declares deterministic PHP declaration and containment semantics.
   * @returns Declaration classification and parser-authoritative policy.
   */
  declarationPolicy(): AdapterDeclarationPolicy {
    return {
      languageIds: ['php'],
      supportsLogicalDeclarationGroups: false,
      supportsPhysicalOnlyDeclarations: true,
      callableContainerKinds: PHP_CALLABLE_KINDS,
      structuralFactsAreParserAuthoritative: true,
    }
  }

  /**
   * Returns the language identifiers handled by this adapter.
   * @returns Supported language ids.
   */
  languages(): string[] {
    return ['php']
  }

  /**
   * Parses PHP `::` and the generic dotted spelling into the same segments.
   * @param text - Human reference text.
   * @returns One owner-then-member candidate, or none.
   */
  private parseSymbolReference(text: string): ParsedSymbolReference {
    return parseDottedMemberReference(text)
  }

  /**
   * Renders a PHP member with a native `::` spelling.
   * @param symbol - Logical symbol.
   * @param ownerPath - Owner simple names.
   * @returns Generic dotted spelling and native `::` spelling.
   */
  private renderSymbolReference(
    symbol: LogicalSymbol,
    ownerPath: readonly string[],
  ): { readonly generic: string; readonly native: string } {
    const generic = renderDottedMemberReference(symbol, ownerPath).generic
    return { generic, native: [...ownerPath, symbol.name].join('::') }
  }

  /**
   * Returns the extension-to-language mapping for PHP files.
   * @returns The extension map for this adapter.
   */
  extensions(): Record<string, string> {
    return { '.php': 'php' }
  }

  /**
   * Analyzes a single file and extracts its symbols, imports, binding/call facts,
   * namespace, and any optional parser-specific state.
   * @param filePath - The path of the file to analyze.
   * @param content - The content of the file.
   * @param context - The analyzer context.
   * @returns The extracted file analysis draft.
   */
  analyzeFile(
    filePath: string,
    content: string,
    context: AdapterAnalyzeContext,
  ): FileAnalysisDraft {
    this.prepareResolutionMetadata(context)
    ensureLanguagesRegistered()
    const sgRoot = parse('php', content)
    // Register the parsed root in the session's parser resource scope for epoch lifecycle management.
    context.session.parserResources.register(sgRoot)
    const root = sgRoot.root()
    const astIndex = buildAstKindIndex(root, PHP_INDEXED_KINDS)
    const symbols: SymbolNode[] = []
    const seenSymbol = new Set<string>()
    const returnPrincipalFacts: ReturnPrincipalReferenceFact[] = []
    const throwFacts: ThrowTypeFact[] = []

    const namespace = this.findNamespace(astIndex)
    const imports: ImportDeclaration[] = []
    this.extractNamespaceUse(astIndex, imports)

    const addSymbol = (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
      contracts?: {
        readonly declarationText?: string | undefined
        readonly returnTypeText?: string | undefined
        readonly returnTypeSupplement?: string | undefined
        readonly throwsText?: string | undefined
        readonly throwsSupplement?: string | undefined
      },
    ): SymbolNode | undefined => {
      if (!selectionNode) return undefined
      const nodeRange = node.range()
      const line = nodeRange.start.line + 1
      const col = nodeRange.start.column
      const key = `${kind}:${name}:${line}:${col}`
      if (seenSymbol.has(key)) return undefined
      const selRange = selectionNode.range()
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
            startLine: selRange.start.line + 1,
            startColumn: selRange.start.column,
            endLine: selRange.end.line + 1,
            endColumn: selRange.end.column,
          },
          comment: cleanCommentText(comment),
          ...(contracts?.declarationText !== undefined
            ? { declarationText: contracts.declarationText }
            : {}),
          ...(contracts?.returnTypeText !== undefined
            ? { returnTypeText: contracts.returnTypeText }
            : {}),
          ...(contracts?.returnTypeSupplement !== undefined
            ? { returnTypeSupplement: contracts.returnTypeSupplement }
            : {}),
          ...(contracts?.throwsText !== undefined ? { throwsText: contracts.throwsText } : {}),
          ...(contracts?.throwsSupplement !== undefined
            ? { throwsSupplement: contracts.throwsSupplement }
            : {}),
        })
        seenSymbol.add(key)
        symbols.push(symbol)
        return symbol
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
        return undefined
      }
    }

    this.extractSymbolsFromNode(
      root,
      filePath,
      content,
      namespace,
      imports,
      addSymbol,
      returnPrincipalFacts,
      throwFacts,
    )
    const fileDescription = extractPhpFileDescription(root, symbols)
    const requireRelations = this.extractRequireImportsAndRelations(astIndex, filePath, imports)

    const observer = getStructuralWorkObserver(this)
    const declarationIndex = createDeclarationSymbolIndex(symbols, observer)
    const callableIndex = createCallableContainmentIndex(
      symbols,
      { callableKinds: PHP_CALLABLE_KINDS },
      observer,
    )
    const writeCounts = collectPhpScopeVariableWriteCounts(root, filePath)
    const bindingFacts = this.extractBindingFactsFromData(
      astIndex,
      filePath,
      content,
      symbols,
      imports,
      writeCounts,
      callableIndex,
    )
    const callFacts = this.extractCallFactsFromData(
      astIndex,
      filePath,
      content,
      symbols,
      writeCounts,
      callableIndex,
    )

    const typeInfos = this.collectPhpTypeInfo(
      astIndex,
      filePath,
      symbols,
      declarationIndex,
      observer,
    )
    const serializedInfos = typeInfos.map((info) => {
      const methodsByName: Record<string, string> = {}
      const memberFormsById: Record<string, MemberSemantics> = {}
      for (const [mName, mId] of info.methodsByName.entries()) {
        methodsByName[mName] = mId
      }
      for (const [memberId, form] of info.memberFormsById) memberFormsById[memberId] = form
      return {
        ...info,
        methodsByName,
        memberFormsById,
      }
    })

    const rawDynamicLoaders = this.collectRawDynamicLoaders(astIndex, filePath)

    const referenceFacts = this.buildReferenceFacts(
      context.workspaceName,
      filePath,
      namespace,
      symbols,
      imports,
      typeInfos,
    )
    return {
      language: 'php',
      ...(namespace ? { namespace, namespaceSeparator: '\\' } : {}),
      ...(fileDescription !== undefined ? { fileDescription } : {}),
      symbols: withEnclosingTypeParents(symbols),
      imports,
      bindingFacts,
      callFacts,
      returnPrincipalFacts,
      throwFacts,
      referenceFacts,
      parserState: {
        kind: 'php',
        typeInfos: serializedInfos,
        requireRelations,
        dynamicLoaders: rawDynamicLoaders,
      },
    }
  }

  /**
   * Builds conservative PHP namespace declarations and use-alias bindings.
   * @param workspace - Owning workspace.
   * @param filePath - Analyzed source path.
   * @param namespace - Declared PHP namespace, when present.
   * @param symbols - Extracted declarations.
   * @param imports - Extracted static use imports.
   * @param typeInfos - Syntax-proven class-like owners and hierarchy clauses.
   * @returns Additive reference facts.
   */
  private buildReferenceFacts(
    workspace: string,
    filePath: string,
    namespace: string | undefined,
    symbols: readonly SymbolNode[],
    imports: readonly ImportDeclaration[],
    typeInfos: readonly PhpTypeInfo[],
  ): ReferenceFacts {
    const surface = namespace ?? filePath
    const ownerByMemberSymbolId = new Map<string, string>()
    const formByMemberSymbolId = new Map<string, MemberSemantics>()
    const typeSymbolIdByName = new Map<string, string>()
    for (const info of typeInfos) {
      typeSymbolIdByName.set(info.name, info.symbolId)
      for (const methodId of info.memberSymbolIds) {
        ownerByMemberSymbolId.set(methodId, info.symbolId)
      }
      for (const [methodId, form] of info.memberFormsById) {
        formByMemberSymbolId.set(methodId, form)
      }
    }

    const symbolCountByKey = new Map<string, number>()
    for (const symbol of symbols) {
      const ownerId = ownerByMemberSymbolId.get(symbol.id)
      const space =
        symbol.kind === SymbolKind.Class ||
        symbol.kind === SymbolKind.Interface ||
        symbol.kind === SymbolKind.Enum ||
        symbol.kind === SymbolKind.Type
          ? SymbolSpace.Type
          : SymbolSpace.Value
      const key = `${surface}:${ownerId ?? ''}:${space}:${symbol.name}`
      symbolCountByKey.set(key, (symbolCountByKey.get(key) ?? 0) + 1)
    }

    const declarationDescriptors = symbols.map((symbol) => {
      const ownerId = ownerByMemberSymbolId.get(symbol.id)
      const space =
        symbol.kind === SymbolKind.Class ||
        symbol.kind === SymbolKind.Interface ||
        symbol.kind === SymbolKind.Enum ||
        symbol.kind === SymbolKind.Type
          ? SymbolSpace.Type
          : SymbolSpace.Value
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
          symbol.kind === SymbolKind.Method || symbol.kind === SymbolKind.Property
            ? (formByMemberSymbolId.get(symbol.id) ?? {
                kind: symbol.kind === SymbolKind.Property ? MemberKind.Property : MemberKind.Method,
                dispatch: MemberDispatch.Instance,
              })
            : undefined,
      })
    })
    const logicalFacts = buildLogicalDeclarationFacts({
      workspace,
      declarations: declarationDescriptors,
    })
    const hierarchyDescriptors: AdapterHierarchyDescriptor[] = []
    for (const info of typeInfos) {
      info.extendsNames.forEach((parentName, precedence) => {
        const parentSymbolId = parentName.includes('\\')
          ? undefined
          : typeSymbolIdByName.get(parentName)
        if (parentSymbolId) {
          hierarchyDescriptors.push({
            childSymbolId: info.symbolId,
            parentSymbolId,
            kind: 'extends',
            precedence,
          })
        }
      })
      info.implementsNames.forEach((parentName, precedence) => {
        const parentSymbolId = parentName.includes('\\')
          ? undefined
          : typeSymbolIdByName.get(parentName)
        if (parentSymbolId) {
          hierarchyDescriptors.push({
            childSymbolId: info.symbolId,
            parentSymbolId,
            kind: 'implements',
            precedence,
          })
        }
      })
      info.traitNames.forEach((parentName, precedence) => {
        const parentSymbolId = parentName.includes('\\')
          ? undefined
          : typeSymbolIdByName.get(parentName)
        if (parentSymbolId) {
          hierarchyDescriptors.push({
            childSymbolId: info.symbolId,
            parentSymbolId,
            kind: 'trait',
            precedence,
          })
        }
      })
    }
    const hierarchyFacts = buildHierarchyReferenceFacts({
      hierarchy: hierarchyDescriptors,
      logicalBySymbolId: logicalFacts.logicalBySymbolId,
    })
    const localBindings = imports
      .filter((item) => item.localName.length > 0)
      .map((item) =>
        createLocalBinding({
          filePath,
          scopeId: 'namespace',
          localName: item.localName,
          space: SymbolSpace.Type,
          targetId: undefined,
          range: item.range ?? WHOLE_FILE_START,
        }),
      )
    return {
      declarations: logicalFacts.declarations,
      logicalSymbols: logicalFacts.retainedLogicalSymbols,
      diagnostics: logicalFacts.diagnostics,
      publicBindings: [],
      localBindings,
      hierarchy: hierarchyFacts.hierarchy,
      steps: hierarchyFacts.steps,
      capabilities: this.capabilities(),
    }
  }

  /**
   * Resolves raw imports extracted in Pass 1 into symbol mappings and file dependencies.
   */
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
    const { session, qualifiedNames, codeRoot } = context

    for (const imp of analysis.imports) {
      if (isFileOnlyImport(imp)) {
        const resolved = this.resolveFileImport(imp, analysis.filePath, session, codeRoot)
        if (resolved !== undefined) {
          fileImports.push(resolved)
        }
        continue
      }

      if (imp.isRelative) {
        const resolved = this.resolveRelativeImportPath
          ? this.resolveRelativeImportPath(analysis.filePath, imp.specifier)
          : undefined
        if (resolved) {
          const candidates = Array.isArray(resolved) ? resolved : [resolved]
          for (const candidatePath of candidates) {
            const target = session
              .findSymbolsByFile(candidatePath)
              .find((s) => s.name === imp.originalName)
            if (target) {
              importMap.set(imp.localName, target.id)
              fileImports.push(target.filePath)
              break
            }
          }
        }
      } else {
        const qualifiedId = qualifiedNames.get(imp.specifier)
        if (qualifiedId) {
          importMap.set(imp.localName, qualifiedId)
          continue
        }

        // No class with this exact qualified name is indexed: the owning package's PSR-4
        // prefix still proves which file the import depends on.
        const entries = context.packageEntryFiles(imp.specifier)
        if (entries.status === 'resolved') {
          const first = entries.entries[0]
          if (first !== undefined) {
            const isImporterTest = session.getFileCategory(analysis.filePath) === 'test'
            const isTargetTest = session.getFileCategory(first.filePath) === 'test'
            if (isImporterTest || !isTargetTest) {
              fileImports.push(first.filePath)
              continue
            }
          }
        }
        // A workspace without a Composer `name` has no package identity, but its own PSR-4 map
        // still proves the file when package resolution did not report an unresolvable collision.
        const ownOut = { excludedForNonTest: false }
        const ownManifest =
          codeRoot === undefined
            ? undefined
            : session
                .getAdapterState<PhpResolutionSessionState>('php-resolution-metadata')
                ?.manifestByCodeRoot?.get(codeRoot)
        const allowOwnFallback =
          entries.status === 'unresolved' &&
          entries.reason !== 'ambiguous-package' &&
          ownManifest?.name === undefined
        const ownFile =
          !allowOwnFallback || codeRoot === undefined
            ? undefined
            : this.resolveQualifiedNameFromSession(
                imp.specifier,
                codeRoot,
                session,
                analysis.filePath,
                ownOut,
              )
        if (ownFile !== undefined) {
          fileImports.push(ownFile)
          continue
        }
        diagnostics.push({
          filePath: analysis.filePath,
          specifier: imp.specifier,
          reason:
            entries.status === 'resolved' || ownOut.excludedForNonTest
              ? 'not-exported'
              : entries.reason,
        })
      }
    }

    return { importMap, fileImports: [...new Set(fileImports)], steps: [], diagnostics }
  }

  /**
   * Resolves a file import path.
   * @param imp - Import declaration.
   * @param filePath - Importing file path.
   * @param session - Index session.
   * @param codeRoot - Workspace code root.
   * @returns Resolved file path, or undefined.
   */
  private resolveFileImport(
    imp: ImportDeclaration,
    filePath: string,
    session: IndexSession,
    codeRoot?: string,
  ): string | undefined {
    if (imp.isRelative && this.resolveRelativeImportPath) {
      const resolved = this.resolveRelativeImportPath(filePath, imp.specifier)
      const candidates = Array.isArray(resolved) ? resolved : [resolved]
      return candidates.find((candidatePath) => session.findSymbolsByFile(candidatePath).length > 0)
    }

    if (!imp.isRelative && codeRoot) {
      return this.resolveQualifiedNameFromSession(imp.specifier, codeRoot, session, filePath)
    }

    return undefined
  }

  /**
   * Builds relations between symbols or files from the analyzed facts and resolved imports.
   * @param analysis - The file analysis.
   * @param context - The relation build context.
   * @returns An array of built relations.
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

    for (const symbolId of context.resolvedImports.importMap.values()) {
      const marker = symbolId.match(/:(?:class|function|method|variable|type|interface|enum):/)
      if (!marker || marker.index === undefined) continue
      relations.push(
        createRelation({
          source: analysis.filePath,
          target: symbolId.slice(0, marker.index),
          type: RelationType.Imports,
        }),
      )
    }

    const phpState = analysis.parserState as PhpParserState | undefined
    if (!phpState) return relations

    const requireRelations = phpState.requireRelations ?? []
    const dynamicLoaders = phpState.dynamicLoaders ?? []

    relations.push(
      ...requireRelations.filter(
        (relation) => context.session.getFileId(relation.target) !== undefined,
      ),
    )

    const dynamicBindings: LoaderBinding[] = []
    for (const loader of dynamicLoaders) {
      const targetPath = loader.candidates.find(
        (candidate: string) => context.session.getFileId(candidate) !== undefined,
      )
      dynamicBindings.push({
        via: loader.via,
        value: loader.value,
        targetPath,
        aliasNames: loader.aliasNames,
        scope: loader.scope,
      })
    }

    relations.push(...this.extractDynamicLoaderRelations(analysis.filePath, dynamicBindings))
    relations.push(...this.extractHierarchyRelationsFromState(analysis, context))
    relations.push(...this.sameNamespaceRelations(analysis, context))

    context.session.addRelations(
      relations.filter(
        (relation) =>
          relation.type === RelationType.Extends ||
          relation.type === RelationType.Implements ||
          (relation.type === RelationType.UsesType &&
            relation.metadata?.['hierarchyKind'] === 'trait'),
      ),
    )
    return relations
  }

  /**
   * Returns the session-cached map of workspace name to namespace/name/kind symbol groups,
   * building it once across all indexed files in Pass 2.
   * @param session - Current indexing session.
   * @returns Workspace-keyed map of namespace symbol groups.
   */
  private getOrBuildNamespaceSymbolGroups(
    session: IndexSession,
  ): ReadonlyMap<string | undefined, ReadonlyMap<string, readonly SymbolNode[]>> {
    const cached = session.getAdapterState<
      ReadonlyMap<string | undefined, ReadonlyMap<string, readonly SymbolNode[]>>
    >(PHP_NAMESPACE_SYMBOL_GROUPS_KEY)
    if (cached !== undefined) return cached

    const groupsByWorkspace = new Map<string | undefined, Map<string, SymbolNode[]>>()
    for (const filePath of session.getAllFilePaths()) {
      const other = session.getAnalysis(filePath)
      if (other?.namespace === undefined || other.namespace.length === 0) continue
      if (session.getFileCategory(filePath) === 'test') continue
      const workspace = splitWorkspaceIdentity(filePath)?.workspace
      let wsGroups = groupsByWorkspace.get(workspace)
      if (wsGroups === undefined) {
        wsGroups = new Map<string, SymbolNode[]>()
        groupsByWorkspace.set(workspace, wsGroups)
      }
      for (const symbol of other.symbols) {
        if (symbol.parentId !== undefined) continue
        const kindGroup =
          symbol.kind === SymbolKind.Function
            ? 'function'
            : isPhpClassLikeKind(symbol.kind)
              ? 'type'
              : undefined
        if (kindGroup === undefined) continue
        const key = `${other.namespace}\\${symbol.name}\\${kindGroup}`
        let list = wsGroups.get(key)
        if (list === undefined) {
          list = []
          wsGroups.set(key, list)
        }
        list.push(symbol)
      }
    }
    session.setAdapterState(PHP_NAMESPACE_SYMBOL_GROUPS_KEY, groupsByWorkspace)
    return groupsByWorkspace
  }

  /**
   * Builds or returns the session-cached class-like hierarchy candidate groups.
   * Includes namespaced files, the global-namespace surface, and hydrated parents
   * whose analysis has no namespace. Does not read another file's parser state.
   * @param session - Current indexing session.
   * @returns Workspace-keyed candidate groups.
   */
  private getOrBuildHierarchyCandidateGroups(session: IndexSession): PhpHierarchyCandidateGroups {
    const cached = session.getAdapterState<PhpHierarchyCandidateGroups>(
      PHP_HIERARCHY_CANDIDATE_GROUPS_KEY,
    )
    if (cached !== undefined) return cached

    const byWorkspace = new Map<string, Map<PhpHierarchySurface, Map<string, SymbolNode[]>>>()
    for (const filePath of session.getAllFilePaths()) {
      const analysis = session.getAnalysis(filePath)
      if (analysis?.language !== 'php') continue
      if (session.getFileCategory(filePath) === 'test') continue
      const workspace = splitWorkspaceIdentity(filePath)?.workspace
      if (workspace === undefined) continue

      const surface: PhpHierarchySurface =
        analysis.namespace !== undefined && analysis.namespace.length > 0 ? analysis.namespace : ''
      const symbols = analysis.symbols ?? session.findSymbolsByFile(filePath)
      let surfaces = byWorkspace.get(workspace)
      if (surfaces === undefined) {
        surfaces = new Map<PhpHierarchySurface, Map<string, SymbolNode[]>>()
        byWorkspace.set(workspace, surfaces)
      }
      let names = surfaces.get(surface)
      if (names === undefined) {
        names = new Map<string, SymbolNode[]>()
        surfaces.set(surface, names)
      }
      for (const symbol of symbols) {
        if (symbol.parentId !== undefined) continue
        if (!isPhpClassLikeKind(symbol.kind)) continue
        let list = names.get(symbol.name)
        if (list === undefined) {
          list = []
          names.set(symbol.name, list)
        }
        list.push(symbol)
      }
    }

    const groups: PhpHierarchyCandidateGroups = { byWorkspace }
    session.setAdapterState(PHP_HIERARCHY_CANDIDATE_GROUPS_KEY, groups)
    return groups
  }

  /**
   * Looks up exactly one class-like candidate on one workspace surface.
   * Zero or more than one candidate yields no fallback target. Clause kind is not a filter.
   * @param session - Current indexing session.
   * @param workspace - Caller workspace.
   * @param surface - Declared namespace, or `''` for the global surface.
   * @param simpleName - Unqualified type name.
   * @returns The unique candidate id, or undefined when the count is not one.
   */
  private lookupUniqueHierarchyCandidate(
    session: IndexSession,
    workspace: string,
    surface: PhpHierarchySurface,
    simpleName: string,
  ): string | undefined {
    const candidates = this.getOrBuildHierarchyCandidateGroups(session)
      .byWorkspace.get(workspace)
      ?.get(surface)
      ?.get(simpleName)
    if (candidates === undefined || candidates.length !== 1) return undefined
    return candidates[0]?.id
  }

  /**
   * Appends CALLS or CONSTRUCTS for unqualified names that exist once in the file namespace.
   * Skips names already bound by a same-file declaration or a use import.
   * @param analysis - Analysis of the calling file.
   * @param context - Relation build context whose session contains every indexed file.
   * @returns Relations to append. Empty when the file has no namespace or every name is ambiguous.
   */
  private sameNamespaceRelations(
    analysis: FileAnalysis,
    context: RelationBuildContext,
  ): Relation[] {
    const namespace = analysis.namespace
    if (namespace === undefined || namespace.length === 0) return []

    const groupKey = (ns: string, name: string, kindGroup: 'type' | 'function'): string =>
      `${ns}\\${name}\\${kindGroup}`

    const callerWorkspace = splitWorkspaceIdentity(analysis.filePath)?.workspace
    const groups = this.getOrBuildNamespaceSymbolGroups(context.session).get(callerWorkspace)
    if (groups === undefined) return []

    const localTopLevel = new Set(
      analysis.symbols
        .filter((symbol) => symbol.parentId === undefined)
        .map((symbol) => symbol.name),
    )
    const boundNames = new Set(
      analysis.bindingFacts
        .filter(
          (fact) =>
            fact.sourceKind === BindingSourceKind.ImportedType ||
            fact.sourceKind === BindingSourceKind.FileGlobal ||
            fact.sourceKind === BindingSourceKind.Receiver,
        )
        .map((fact) => fact.name),
    )

    const relations: Relation[] = []
    const seen = new Set<string>()
    for (const call of analysis.callFacts) {
      if (call.callerSymbolId === undefined) continue
      if (call.form === CallForm.Member) continue
      if (call.metadata?.['phpQualifiedName'] === true) continue

      let simpleName: string | undefined
      let kindGroup: 'type' | 'function' | undefined
      if (call.form === CallForm.Static) {
        simpleName = call.receiverName
        kindGroup = 'type'
      } else if (call.form === CallForm.Constructor) {
        simpleName = call.name
        kindGroup = 'type'
      } else if (call.form === CallForm.Free) {
        simpleName = call.name
        kindGroup = 'function'
      }
      if (simpleName === undefined || kindGroup === undefined) continue
      if (simpleName.includes('\\')) continue
      if (call.receiverName !== undefined && call.receiverName.includes('\\')) continue
      if (boundNames.has(simpleName) || localTopLevel.has(simpleName)) continue

      const candidates = groups.get(groupKey(namespace, simpleName, kindGroup))
      if (candidates === undefined || candidates.length !== 1) continue
      const target = candidates[0]!

      let targetSymbolId: string | undefined
      let relationType: RelationType | undefined
      if (call.form === CallForm.Constructor) {
        targetSymbolId = target.id
        relationType = RelationType.Constructs
      } else if (call.form === CallForm.Free) {
        if (target.kind !== SymbolKind.Function) continue
        targetSymbolId = target.id
        relationType = RelationType.Calls
      } else if (call.form === CallForm.Static) {
        if (!isPhpClassLikeKind(target.kind)) continue
        const members = context.session
          .findSymbolsByFile(target.filePath)
          .filter((symbol) => symbol.parentId === target.id && symbol.name === call.name)
        if (members.length !== 1 || members[0]!.kind !== SymbolKind.Method) continue
        targetSymbolId = members[0]!.id
        relationType = RelationType.Calls
      }
      if (targetSymbolId === undefined || relationType === undefined) continue

      const key = `${call.callerSymbolId}:${targetSymbolId}:${relationType}:${call.location.line}:${call.location.column}`
      if (seen.has(key)) continue
      seen.add(key)
      relations.push(
        createRelation({
          source: call.callerSymbolId,
          target: targetSymbolId,
          type: relationType,
          metadata: {
            reason: 'php-same-namespace',
            line: call.location.line,
            column: call.location.column,
          },
        }),
      )
    }
    return relations
  }

  /**
   * Extracts hierarchy relations from state.
   * Target selection is `importedId ?? qualifiedId ?? localTarget ?? fallbackId`.
   * Import provenance is attached only when a resolved class-like `use` produced `importedId`.
   * @param analysis - File analysis.
   * @param context - Relation build context.
   * @returns Array of hierarchy relations.
   */
  private extractHierarchyRelationsFromState(
    analysis: FileAnalysis,
    context: RelationBuildContext,
  ): Relation[] {
    const phpState = analysis.parserState as PhpParserState | undefined
    const infos = phpState?.typeInfos ?? []
    const infoByName = new Map<string, SerializedPhpTypeInfo>(
      infos.map((info) => [info.name, info]),
    )
    const relations: Relation[] = []
    const seen = new Set<string>()

    for (const info of infos) {
      for (const [precedence, parentName] of info.extendsNames.entries()) {
        const { importedId, qualifiedId, localTarget, fallbackId, fallbackReason } =
          this.resolveWrittenType(parentName, analysis, context, infos, infoByName)
        const targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId
        if (!targetId) continue

        const key = `${info.symbolId}:${RelationType.Extends}:${targetId}`
        if (!seen.has(key)) {
          seen.add(key)
          relations.push(
            createRelation({
              source: info.symbolId,
              target: targetId,
              type: RelationType.Extends,
              metadata: this.hierarchyClauseMetadata({
                importedId,
                qualifiedId,
                fallbackId,
                fallbackReason,
                targetId,
                precedence,
                clauseRange: info.extendsRanges[precedence],
                requestedName: parentName,
                trait: false,
              }),
            }),
          )
        }

        if (localTarget) {
          this.addPhpOverrideRelationsFromState(info, localTarget, relations, seen)
        }
      }

      for (const [precedence, contractName] of info.implementsNames.entries()) {
        const { importedId, qualifiedId, localTarget, fallbackId, fallbackReason } =
          this.resolveWrittenType(contractName, analysis, context, infos, infoByName)
        const targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId
        if (!targetId) continue

        const key = `${info.symbolId}:${RelationType.Implements}:${targetId}`
        if (!seen.has(key)) {
          seen.add(key)
          relations.push(
            createRelation({
              source: info.symbolId,
              target: targetId,
              type: RelationType.Implements,
              metadata: this.hierarchyClauseMetadata({
                importedId,
                qualifiedId,
                fallbackId,
                fallbackReason,
                targetId,
                precedence,
                clauseRange: info.implementsRanges[precedence],
                requestedName: contractName,
                trait: false,
              }),
            }),
          )
        }

        if (localTarget) {
          this.addPhpOverrideRelationsFromState(info, localTarget, relations, seen)
        }
      }

      for (const [precedence, traitName] of info.traitNames.entries()) {
        const { importedId, qualifiedId, localTarget, fallbackId, fallbackReason } =
          this.resolveWrittenType(traitName, analysis, context, infos, infoByName)
        const targetId = importedId ?? qualifiedId ?? localTarget?.symbolId ?? fallbackId
        if (!targetId) continue
        const key = `${info.symbolId}:${RelationType.UsesType}:${targetId}:trait`
        if (seen.has(key)) continue
        seen.add(key)
        relations.push(
          createRelation({
            source: info.symbolId,
            target: targetId,
            type: RelationType.UsesType,
            metadata: this.hierarchyClauseMetadata({
              importedId,
              qualifiedId,
              fallbackId,
              fallbackReason,
              targetId,
              precedence,
              clauseRange: info.traitRanges[precedence],
              requestedName: traitName,
              trait: true,
            }),
          }),
        )
      }
    }

    return relations
  }

  /**
   * Builds hierarchy relation metadata for an import, a qualified-name hit, a fallback, or a same-file target.
   * Import provenance is written only for a resolved matching class-like `use`. A qualified-name hit
   * carries precedence and optional source range without import provenance. Fallback edges never set
   * import provenance kind `import`.
   * @param input - Resolved hierarchy clause evidence.
   * @param input.importedId - Target proven by a resolved class-like `use` of an unqualified name.
   * @param input.qualifiedId - Target proven by the qualified-name map, when proven.
   * @param input.fallbackId - Unique same-workspace fallback target, when proven.
   * @param input.fallbackReason - Fallback reason for same-namespace or global lookup.
   * @param input.targetId - Chosen physical target id.
   * @param input.precedence - Clause precedence.
   * @param input.clauseRange - Parser range of the written name, when recorded.
   * @param input.requestedName - Written clause spelling.
   * @param input.trait - Whether the relation is trait use.
   * @returns Relation metadata for the hierarchy edge.
   */
  private hierarchyClauseMetadata(input: {
    readonly importedId: string | undefined
    readonly qualifiedId: string | undefined
    readonly fallbackId: string | undefined
    readonly fallbackReason: 'php-same-namespace' | 'php-global-namespace' | undefined
    readonly targetId: string
    readonly precedence: number
    readonly clauseRange: SourceRange | undefined
    readonly requestedName: string
    readonly trait: boolean
  }): Readonly<Record<string, unknown>> {
    if (input.importedId === input.targetId && input.clauseRange !== undefined) {
      const imported = createImportedHierarchyMetadata({
        clauseRange: input.clauseRange,
        precedence: input.precedence,
        requestedName: input.requestedName,
        resolvedTargetSymbolId: input.targetId,
      })
      return input.trait ? { ...imported, hierarchyKind: 'trait' } : imported
    }
    if (input.fallbackId === input.targetId) {
      return {
        precedence: input.precedence,
        ...(input.fallbackReason !== undefined ? { reason: input.fallbackReason } : {}),
        ...(input.clauseRange !== undefined
          ? {
              sourceRange: {
                startLine: input.clauseRange.startLine,
                startColumn: input.clauseRange.startColumn,
                endLine: input.clauseRange.endLine,
                endColumn: input.clauseRange.endColumn,
              },
            }
          : {}),
        ...(input.trait ? { hierarchyKind: 'trait' } : {}),
      }
    }
    if (input.qualifiedId === input.targetId) {
      return {
        precedence: input.precedence,
        ...(input.clauseRange !== undefined
          ? {
              sourceRange: {
                startLine: input.clauseRange.startLine,
                startColumn: input.clauseRange.startColumn,
                endLine: input.clauseRange.endLine,
                endColumn: input.clauseRange.endColumn,
              },
            }
          : {}),
        ...(input.trait ? { hierarchyKind: 'trait' } : {}),
      }
    }
    return input.trait
      ? { precedence: input.precedence, hierarchyKind: 'trait' }
      : { precedence: input.precedence }
  }

  /**
   * Resolves a hierarchy name exactly as written in the source.
   * Unqualified names use a matching class-like `use` import, then a same-file type, then exactly one
   * same-workspace class-like declaration on the applicable namespace surface. A written matching
   * class-like `use` occupies that first step even when the import target is unresolved, including
   * simple, qualified, aliased, and grouped class-like uses. An unresolved matching class-like `use`
   * emits no fallback. `use function` and `use const` do not occupy that step. A leading-backslash
   * simple name such as `\Parent` uses the global surface and does not treat a `use` alias of the
   * short name as a match. Relative names such as `Other\Base` stay on the qualified-name path.
   * A qualified-name identity hit is returned as `qualifiedId`. `importedId` is reserved for a
   * resolved matching class-like `use` of an unqualified name. A no-`use` qualified-name hit is
   * not an import. Fallback targets are not imports.
   * @param written - Type name spelling from the extends/implements/use clause.
   * @param analysis - Analyzed file carrying its namespace and `use` imports.
   * @param context - Relation build context holding resolved imports and the session.
   * @param infos - Same-file type declarations.
   * @param infoByName - Same-file type declarations keyed by simple name.
   * @returns The imported target id, qualified-name target id, same-file target, and optional fallback target.
   */
  private resolveWrittenType(
    written: string,
    analysis: FileAnalysis,
    context: RelationBuildContext,
    infos: readonly SerializedPhpTypeInfo[],
    infoByName: ReadonlyMap<string, SerializedPhpTypeInfo>,
  ): {
    importedId: string | undefined
    qualifiedId: string | undefined
    localTarget: SerializedPhpTypeInfo | undefined
    fallbackId: string | undefined
    fallbackReason: 'php-same-namespace' | 'php-global-namespace' | undefined
  } {
    const emptyFallback = {
      qualifiedId: undefined,
      fallbackId: undefined,
      fallbackReason: undefined,
    } as const

    if (isPhpLeadingBackslashSimpleName(written)) {
      const simpleName = phpLeadingBackslashSimpleName(written)
      const callerIsGlobal = analysis.namespace === undefined || analysis.namespace.length === 0
      const localTarget = callerIsGlobal ? infoByName.get(simpleName) : undefined
      if (localTarget !== undefined) {
        return { importedId: undefined, localTarget, ...emptyFallback }
      }
      const workspace = splitWorkspaceIdentity(analysis.filePath)?.workspace
      const fallbackId =
        workspace === undefined
          ? undefined
          : this.lookupUniqueHierarchyCandidate(context.session, workspace, '', simpleName)
      return {
        importedId: undefined,
        localTarget: undefined,
        fallbackId,
        fallbackReason: fallbackId === undefined ? undefined : 'php-global-namespace',
        qualifiedId: undefined,
      }
    }

    if (!written.includes('\\')) {
      const matchingUse = analysis.imports.find(
        (declaration) =>
          declaration.kind === ImportDeclarationKind.Named && declaration.localName === written,
      )
      const importedId = context.resolvedImports.importMap.get(written)
      const localTarget = infoByName.get(written)
      if (matchingUse !== undefined) {
        if (importedId !== undefined) {
          return { importedId, localTarget, ...emptyFallback }
        }
        return { importedId: undefined, localTarget: undefined, ...emptyFallback }
      }
      if (localTarget !== undefined) {
        return { importedId: undefined, localTarget, ...emptyFallback }
      }
      const workspace = splitWorkspaceIdentity(analysis.filePath)?.workspace
      if (workspace === undefined) {
        return { importedId: undefined, localTarget: undefined, ...emptyFallback }
      }
      const declaredNamespace = analysis.namespace
      const namespaced = declaredNamespace !== undefined && declaredNamespace.length > 0
      const surface = namespaced ? declaredNamespace : ''
      const fallbackId = this.lookupUniqueHierarchyCandidate(
        context.session,
        workspace,
        surface,
        written,
      )
      return {
        importedId: undefined,
        localTarget: undefined,
        fallbackId,
        fallbackReason:
          fallbackId === undefined
            ? undefined
            : namespaced
              ? 'php-same-namespace'
              : 'php-global-namespace',
        qualifiedId: undefined,
      }
    }

    let qualified: string
    if (written.startsWith('\\')) {
      qualified = written.slice(1)
    } else {
      const [first = '', ...rest] = written.split('\\')
      const alias = analysis.imports.find((declaration) => declaration.localName === first)
      qualified =
        alias !== undefined
          ? [alias.specifier, ...rest].join('\\')
          : analysis.namespace !== undefined && analysis.namespace.length > 0
            ? `${analysis.namespace}\\${written}`
            : written
    }
    const qualifiedId = context.session.findSymbolByQualifiedName(qualified)
    return {
      importedId: undefined,
      qualifiedId,
      localTarget:
        qualifiedId === undefined ? undefined : infos.find((info) => info.symbolId === qualifiedId),
      fallbackId: undefined,
      fallbackReason: undefined,
    }
  }

  /**
   * Adds PHP override relations from parser state.
   * @param source - Source type info.
   * @param target - Target type info.
   * @param relations - Relations array to accumulate.
   * @param seen - Seen relations set.
   */
  private addPhpOverrideRelationsFromState(
    source: SerializedPhpTypeInfo,
    target: SerializedPhpTypeInfo,
    relations: Relation[],
    seen: Set<string>,
  ): void {
    for (const [methodName, methodId] of Object.entries(source.methodsByName)) {
      const targetMethodId = target.methodsByName[methodName]
      if (!targetMethodId) continue
      const key = `${methodId}:${RelationType.Overrides}:${targetMethodId}`
      if (seen.has(key)) continue
      seen.add(key)
      relations.push(
        createRelation({
          source: methodId,
          target: targetMethodId,
          type: RelationType.Overrides,
        }),
      )
    }
  }

  /**
   * Finds the namespace declared in the pre-indexed PHP AST.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @returns The namespace string if found, otherwise undefined.
   */
  private findNamespace(astIndex: AstKindIndex): string | undefined {
    for (const child of astIndex.get('namespace_definition')) {
      for (const part of child.children()) {
        if (nodeKind(part) === 'namespace_name') {
          return part.text()
        }
      }
    }
    return undefined
  }

  /**
   * Collects PHP type information including class, interface, and trait structures from the AST index.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param _filePath - The path of the file being analyzed.
   * @param symbols - Existing symbol nodes to reference.
   * @param declarationIndex - Optional exact declaration index for symbol lookup.
   * @param observer - Optional observer recording structural work.
   * @returns An array of PHP type information structures.
   */
  private collectPhpTypeInfo(
    astIndex: AstKindIndex,
    _filePath: string,
    symbols: SymbolNode[],
    declarationIndex?: DeclarationSymbolIndex,
    observer?: StructuralWorkObserver,
  ): PhpTypeInfo[] {
    const declIndex = declarationIndex ?? createDeclarationSymbolIndex(symbols, observer)
    const infos: PhpTypeInfo[] = []

    for (const node of astIndex.getMany(PHP_TYPE_DECLARATION_KINDS)) {
      const k = nodeKind(node)
      const nameNode = node.field('name')
      const name = nameNode?.text()
      if (!name) continue

      const kind =
        k === 'class_declaration'
          ? SymbolKind.Class
          : k === 'interface_declaration'
            ? SymbolKind.Interface
            : k === 'enum_declaration'
              ? SymbolKind.Enum
              : SymbolKind.Type
      const nodeRange = node.range()
      const line = nodeRange.start.line + 1
      const col = nodeRange.start.column
      const ownerSymbol = declIndex.find(kind, name, line, col)
      if (!ownerSymbol) continue

      const extendsNames: string[] = []
      const implementsNames: string[] = []
      const traitNames: string[] = []
      const extendsRanges: SourceRange[] = []
      const implementsRanges: SourceRange[] = []
      const traitRanges: SourceRange[] = []

      for (const child of node.children()) {
        const ck = nodeKind(child)
        if (ck === 'base_clause') {
          const walkBase = (bn: SgNode): void => {
            if (PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(bn))) {
              const written = bn.text().trim()
              if (written.length > 0) {
                extendsNames.push(written)
                extendsRanges.push(phpNodeRange(bn))
              }
              return
            }
            for (const bc of bn.children()) walkBase(bc)
          }
          walkBase(child)
        } else if (ck === 'class_interface_clause') {
          const walkInterface = (inNode: SgNode): void => {
            if (PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(inNode))) {
              const written = inNode.text().trim()
              if (written.length > 0) {
                implementsNames.push(written)
                implementsRanges.push(phpNodeRange(inNode))
              }
              return
            }
            for (const ic of inNode.children()) walkInterface(ic)
          }
          walkInterface(child)
        } else if (ck === 'declaration_list') {
          for (const member of child.children()) {
            if (nodeKind(member) === 'use_declaration') {
              if (member.text().includes('{')) continue

              for (const useChild of member.children()) {
                const uk = nodeKind(useChild)
                if (PHP_NAME_OR_QUALIFIED_KINDS.has(uk)) {
                  const written = useChild.text().trim()
                  if (written.length > 0) {
                    traitNames.push(written)
                    traitRanges.push(phpNodeRange(useChild))
                  }
                } else if (uk === 'use_list' || uk === 'use_clause') {
                  const walkUse = (un: SgNode): void => {
                    if (PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(un))) {
                      const written = un.text().trim()
                      if (written.length > 0) {
                        traitNames.push(written)
                        traitRanges.push(phpNodeRange(un))
                      }
                      return
                    }
                    for (const uc of un.children()) walkUse(uc)
                  }
                  walkUse(useChild)
                }
              }
            }
          }
        }
      }

      const methodsByName = new Map<string, string>()
      const memberSymbolIds: string[] = []
      const memberFormsById = new Map<string, MemberSemantics>()
      const directMembers = collectPhpDirectMemberEvidence(node, ownerSymbol, declIndex, observer)
      for (const dm of directMembers) {
        memberSymbolIds.push(dm.symbol.id)
        if (dm.symbol.kind === SymbolKind.Method) {
          methodsByName.set(dm.symbol.name, dm.symbol.id)
        }
        memberFormsById.set(dm.symbol.id, dm.semantics)
      }

      infos.push({
        name,
        symbolId: ownerSymbol.id,
        kind,
        extendsNames,
        implementsNames,
        traitNames,
        extendsRanges,
        implementsRanges,
        traitRanges,
        methodsByName,
        memberSymbolIds,
        memberFormsById,
      })
    }

    return infos
  }

  /**
   * Extracts binding facts from pre-indexed AST nodes and imports.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - The file path.
   * @param _content - The file content.
   * @param symbols - The extracted symbols.
   * @param imports - The resolved imports.
   * @param writeCounts - Precomputed per-scope variable write counts.
   * @param callableIndex - Optional prebuilt callable containment index for the file.
   * @returns An array of extracted binding facts.
   */
  private extractBindingFactsFromData(
    astIndex: AstKindIndex,
    filePath: string,
    _content: string,
    symbols: SymbolNode[],
    imports: ImportDeclaration[],
    writeCounts: ReadonlyMap<string, ReadonlyMap<string, number>>,
    callableIndex?: CallableContainmentIndex,
  ): BindingFact[] {
    const facts: BindingFact[] = []
    const seen = new Set<string>()
    const callables =
      callableIndex ??
      createCallableContainmentIndex(symbols, {
        callableKinds: PHP_CALLABLE_KINDS,
      })

    const symbolByNameAndLine = new Map<string, SymbolNode>()
    for (const symbol of symbols) {
      if (symbol.filePath !== filePath) continue
      const key = `${symbol.name}:${symbol.line}`
      if (!symbolByNameAndLine.has(key)) {
        symbolByNameAndLine.set(key, symbol)
      }
    }

    const addFact = (
      name: string,
      sourceKind: BindingSourceKind,
      targetName: string | undefined,
      line: number,
      column: number,
      endLine = line,
      endColumn = column,
      scopeId?: string,
      targetSymbolId?: string,
    ): void => {
      const location = { filePath, line, column, endLine, endColumn }
      const key = `${name}:${sourceKind}:${targetName ?? ''}:${scopeId ?? ''}:${location.line}:${location.column}`
      if (seen.has(key)) return
      seen.add(key)
      facts.push({
        name,
        filePath,
        scopeId: scopeId ?? callables.find({ line, column })?.id ?? filePath,
        sourceKind,
        location,
        targetName,
        targetSymbolId,
        targetFilePath: undefined,
        metadata: undefined,
      })
    }

    for (const declaration of imports) {
      if (!declaration.localName || declaration.localName.length === 0) continue
      addFact(declaration.localName, BindingSourceKind.ImportedType, declaration.originalName, 1, 0)
    }

    for (const node of astIndex.getMany(PHP_BINDING_NODE_KINDS)) {
      const k = nodeKind(node)
      if (PHP_TYPE_DECLARATION_KINDS.has(k)) {
        const typeName = node.field('name')?.text()
        const nodeRange = node.range()
        const line = nodeRange.start.line + 1
        const col = nodeRange.start.column
        const typeSymbol =
          typeName !== undefined ? symbolByNameAndLine.get(`${typeName}:${line}`) : undefined
        if (typeName !== undefined && typeSymbol !== undefined) {
          // The class name is visible file-wide; `self`/`static` name the class inside its body.
          addFact(
            typeName,
            BindingSourceKind.FileGlobal,
            typeName,
            line,
            col,
            line,
            col,
            filePath,
            typeSymbol.id,
          )
          for (const receiver of PHP_STATIC_RECEIVERS) {
            addFact(
              receiver,
              BindingSourceKind.Receiver,
              typeName,
              line,
              col,
              line,
              col,
              typeSymbol.id,
              typeSymbol.id,
            )
          }
          // `$this` names the enclosing class/trait/enum; interfaces have no instance receiver.
          if (k !== 'interface_declaration') {
            addFact(
              'this',
              BindingSourceKind.Receiver,
              typeName,
              line,
              col,
              line,
              col,
              typeSymbol.id,
              typeSymbol.id,
            )
          }
          const baseClause = node.children().find((child) => nodeKind(child) === 'base_clause')
          const baseName = baseClause
            ?.children()
            .find((child) => PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(child)))
            ?.text()
            .trim()
          if (baseName !== undefined && baseName.length > 0) {
            addFact(
              'parent',
              BindingSourceKind.Receiver,
              getPhpClassTail(baseName),
              line,
              col,
              line,
              col,
              typeSymbol.id,
            )
          }
        }
      } else if (k === 'simple_parameter') {
        const varNode =
          node.field('name') ?? node.children().find((c) => nodeKind(c) === 'variable_name')
        const typeNode =
          node.field('type') ??
          node.children().find((c) => {
            const ck = nodeKind(c)
            return (
              ck === 'named_type' || PHP_NAME_OR_QUALIFIED_KINDS.has(ck) || ck === 'primitive_type'
            )
          })
        if (varNode && typeNode) {
          const varName = varNode.text().replace(/^\$/, '')
          const targetName = getPhpClassTail(typeNode.text().trim())
          if (varName && targetName && /^[A-Z]/.test(targetName)) {
            const nodeRange = node.range()
            addFact(
              varName,
              BindingSourceKind.Parameter,
              targetName,
              nodeRange.start.line + 1,
              nodeRange.start.column,
            )
          }
        }
      } else if (k === 'property_promotion_parameter') {
        const varNode =
          node.field('name') ?? node.children().find((c) => nodeKind(c) === 'variable_name')
        const typeNode =
          node.field('type') ??
          node.children().find((c) => {
            const ck = nodeKind(c)
            return ck === 'named_type' || PHP_NAME_OR_QUALIFIED_KINDS.has(ck)
          })
        if (varNode && typeNode) {
          const typeText = typeNode.text().trim()
          const targetName = getPhpClassTail(typeText)
          const isSingleClassLike =
            targetName.length > 0 &&
            !/[|&?]/.test(typeText) &&
            !PHP_PRIMITIVE_PROMOTION_TYPES.has(targetName.toLowerCase()) &&
            (/^[A-Z]/.test(targetName) || typeText.startsWith('\\'))
          if (isSingleClassLike) {
            const owner = findEnclosingPhpTypeDeclaration(node)
            if (owner !== undefined) {
              const ownerName = owner.field('name')?.text()
              const ownerLine = owner.range().start.line + 1
              const ownerSymbol =
                ownerName !== undefined
                  ? symbolByNameAndLine.get(`${ownerName}:${ownerLine}`)
                  : undefined
              if (ownerSymbol !== undefined) {
                const varName = varNode.text().replace(/^\$/, '')
                if (varName.length > 0) {
                  const nodeRange = node.range()
                  addFact(
                    varName,
                    BindingSourceKind.Property,
                    targetName,
                    nodeRange.start.line + 1,
                    nodeRange.start.column,
                    nodeRange.end.line + 1,
                    nodeRange.end.column,
                    ownerSymbol.id,
                    undefined,
                  )
                }
              }
            }
          }
        }
      } else if (k === 'function_definition' || k === 'method_declaration') {
        const retTypeNode =
          node.field('return_type') ?? node.children().find((c) => nodeKind(c) === 'return_type')
        if (retTypeNode) {
          const retRange = retTypeNode.range()
          const line = retRange.start.line + 1
          const column = retRange.start.column
          for (const targetName of collectPhpReturnTypeReferenceNames(retTypeNode.text())) {
            addFact(targetName, BindingSourceKind.ReturnType, targetName, line, column)
          }
        }
      } else if (k === 'property_declaration') {
        for (const child of node.children()) {
          if (nodeKind(child) !== 'property_element') continue
          const varName = child.field('name')?.text()
          if (varName === '$uses') {
            for (const peChild of child.children()) {
              if (nodeKind(peChild) === 'array_creation_expression') {
                const walkArray = (an: SgNode): void => {
                  if (PHP_STRING_LITERAL_KINDS.has(nodeKind(an))) {
                    const targetName = an.text().replace(/^['"]|['"]$/g, '')
                    if (targetName) {
                      const anRange = an.range()
                      addFact(
                        targetName,
                        BindingSourceKind.FrameworkManaged,
                        targetName,
                        anRange.start.line + 1,
                        anRange.start.column,
                      )
                    }
                  }
                  for (const ac of an.children()) walkArray(ac)
                }
                walkArray(peChild)
              }
            }
          }
        }
      } else if (k === 'assignment_expression') {
        const left = node.field('left') ?? node.children()[0]
        const right = node.field('right') ?? node.children().at(-1)
        const localName = left?.text().replace(/^\$/, '')
        if (localName && right) {
          const findTargetName = (candidate: SgNode): string | undefined => {
            const candidateKind = nodeKind(candidate)
            if (candidateKind === 'object_creation_expression') {
              const classNode =
                candidate.field('class') ??
                candidate
                  .children()
                  .find((child) => PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(child)))
              return classNode ? getPhpClassTail(classNode.text().trim()) : undefined
            }
            if (candidateKind === 'member_access_expression') {
              const objectText = candidate.field('object')?.text()
              const memberName = candidate.field('name')?.text()
              if (objectText === '$this' && memberName) return memberName
            }
            if (candidateKind === 'class_constant_access_expression') {
              const text = candidate.text().trim()
              if (text.endsWith('::class')) return getPhpClassTail(text.slice(0, -7).trim())
            }
            for (const child of candidate.children()) {
              const targetName = findTargetName(child)
              if (targetName) return targetName
            }
            return undefined
          }
          const targetName = findTargetName(right)
          if (targetName) {
            const nodeRange = node.range()
            addFact(
              localName,
              BindingSourceKind.ConstructorCall,
              targetName,
              nodeRange.start.line + 1,
              nodeRange.start.column,
            )
          }
        }
      } else if (k === 'member_call_expression') {
        const objectText = node.field('object')?.text()
        const methodName = node.field('name')?.text()
        const frameworkMethod =
          objectText === '$this' &&
          (methodName === 'loadModel' ||
            methodName === 'loadController' ||
            methodName === 'loadComponent')
        if (frameworkMethod) {
          const args = node.children().find((child) => nodeKind(child) === 'arguments')
          const firstArg = args?.children().find((child) => nodeKind(child) === 'argument')
          const literal = firstArg
            ?.children()
            .find((child) => PHP_STRING_LITERAL_KINDS.has(nodeKind(child)))
          const targetName = literal?.text().replace(/^['"]|['"]$/g, '')
          if (targetName) {
            const nodeRange = node.range()
            const tail = getPhpClassTail(targetName)
            addFact(
              tail,
              BindingSourceKind.FrameworkManaged,
              tail,
              nodeRange.start.line + 1,
              nodeRange.start.column,
            )
          }
        }
      }
    }

    if (writeCounts.size > 0) {
      for (const node of astIndex.getMany(PHP_CALL_EXPRESSION_KINDS)) {
        const bindingName = getAssignedBindingNameForCall(node, filePath, writeCounts)
        if (bindingName !== undefined) {
          const nodeRange = node.range()
          addFact(
            bindingName,
            BindingSourceKind.CallInitialized,
            undefined,
            nodeRange.start.line + 1,
            nodeRange.start.column,
          )
        }
      }
    }

    return facts
  }

  /**
   * Extracts call facts from pre-indexed AST nodes using symbols for caller containment.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - The file path.
   * @param _content - The file content.
   * @param symbols - Existing symbol nodes to map callers.
   * @param writeCounts - Precomputed per-scope variable write counts.
   * @param callableIndex - Optional prebuilt callable containment index for the file.
   * @returns An array of extracted call facts.
   */
  private extractCallFactsFromData(
    astIndex: AstKindIndex,
    filePath: string,
    _content: string,
    symbols: SymbolNode[],
    writeCounts: ReadonlyMap<string, ReadonlyMap<string, number>>,
    callableIndex?: CallableContainmentIndex,
  ): CallFact[] {
    const facts: CallFact[] = []
    const seen = new Set<string>()
    const callables =
      callableIndex ??
      createCallableContainmentIndex(symbols, {
        callableKinds: PHP_CALLABLE_KINDS,
      })

    const addFact = (
      form: CallForm,
      name: string,
      receiverName: string | undefined,
      line: number,
      column: number,
      endLine = line,
      endColumn = column,
      options?: {
        readonly isDirectThrowOperand?: boolean
        readonly assignedBindingName?: string | undefined
        readonly phpQualifiedName?: boolean
      },
    ): void => {
      const location = { filePath, line, column, endLine, endColumn }
      const key = `${form}:${receiverName ?? ''}:${name}:${location.line}:${location.column}`
      if (seen.has(key)) return
      seen.add(key)
      const callerSymbol = callables.find({ line: location.line, column: location.column })
      facts.push({
        filePath,
        scopeId: callerSymbol?.id ?? filePath,
        callerSymbolId: callerSymbol?.id,
        form,
        name,
        receiverName,
        targetName: name,
        arity: undefined,
        location,
        ...(options?.isDirectThrowOperand === true ? { isDirectThrowOperand: true } : {}),
        ...(options?.assignedBindingName !== undefined
          ? { assignedBindingName: options.assignedBindingName }
          : {}),
        metadata: options?.phpQualifiedName === true ? { phpQualifiedName: true } : undefined,
      })
    }

    for (const node of astIndex.getMany(PHP_CALL_EXPRESSION_KINDS)) {
      const k = nodeKind(node)
      if (k === 'object_creation_expression') {
        const classChild =
          node.field('class') ??
          node.children().find((c) => PHP_NAME_OR_QUALIFIED_KINDS.has(nodeKind(c)))
        const rawClassName = classChild?.text().trim()
        const className = rawClassName ? getPhpClassTail(rawClassName) : undefined
        if (className && rawClassName !== undefined) {
          const nodeRange = node.range()
          addFact(
            CallForm.Constructor,
            className,
            undefined,
            nodeRange.start.line + 1,
            nodeRange.start.column,
            undefined,
            undefined,
            {
              isDirectThrowOperand: isDirectThrowOperandNode(node),
              assignedBindingName: getAssignedBindingNameForCall(node, filePath, writeCounts),
              phpQualifiedName: rawClassName.includes('\\'),
            },
          )
        }
      } else if (k === 'function_call_expression') {
        const callee = node.field('function')
        const isDirectThrowOperand = isDirectThrowOperandNode(node)
        const assignedBindingName = getAssignedBindingNameForCall(node, filePath, writeCounts)
        const calleeKind = callee ? nodeKind(callee) : undefined
        if (callee && calleeKind !== undefined && PHP_NAME_OR_QUALIFIED_KINDS.has(calleeKind)) {
          const rawCallee = callee.text().trim()
          const nodeRange = node.range()
          addFact(
            CallForm.Free,
            getPhpClassTail(rawCallee),
            undefined,
            nodeRange.start.line + 1,
            nodeRange.start.column,
            nodeRange.end.line + 1,
            nodeRange.end.column,
            {
              isDirectThrowOperand,
              assignedBindingName,
              phpQualifiedName: rawCallee.includes('\\'),
            },
          )
        } else if (callee && calleeKind === 'variable_name' && isDirectThrowOperand) {
          const varName = callee.text().replace(/^\$/, '')
          if (varName.length > 0) {
            const nodeRange = node.range()
            addFact(
              CallForm.Free,
              varName,
              undefined,
              nodeRange.start.line + 1,
              nodeRange.start.column,
              nodeRange.end.line + 1,
              nodeRange.end.column,
              { isDirectThrowOperand: true, assignedBindingName },
            )
          }
        }
      } else if (k === 'scoped_call_expression') {
        const scope = node.field('scope')
        const nameNode = node.field('name')
        if (scope && nameNode && nodeKind(nameNode) === 'name') {
          const scopeKind = nodeKind(scope)
          const rawScope = scope.text().trim()
          const receiverName =
            scopeKind === 'relative_scope'
              ? rawScope
              : PHP_NAME_OR_QUALIFIED_KINDS.has(scopeKind)
                ? getPhpClassTail(rawScope)
                : undefined
          if (receiverName) {
            const nodeRange = node.range()
            addFact(
              CallForm.Static,
              nameNode.text(),
              receiverName,
              nodeRange.start.line + 1,
              nodeRange.start.column,
              nodeRange.end.line + 1,
              nodeRange.end.column,
              {
                isDirectThrowOperand: isDirectThrowOperandNode(node),
                assignedBindingName: getAssignedBindingNameForCall(node, filePath, writeCounts),
                phpQualifiedName: rawScope.includes('\\'),
              },
            )
          }
        }
      } else if (k === 'member_call_expression') {
        const objNode = node.field('object')
        const nameNode = node.field('name')
        if (objNode && nameNode) {
          const methodName = nameNode.text()
          const objKind = nodeKind(objNode)
          let receiverName: string | undefined
          if (objKind === 'member_access_expression') {
            const innerObj = objNode.field('object')?.text()
            const innerProp = objNode.field('name')?.text()
            if (innerObj === '$this' && innerProp) {
              receiverName = innerProp
            }
          } else if (objKind === 'variable_name') {
            receiverName = objNode.text().replace(/^\$/, '')
          }
          if (receiverName) {
            const nodeRange = node.range()
            addFact(
              CallForm.Member,
              methodName,
              receiverName,
              nodeRange.start.line + 1,
              nodeRange.start.column,
              nodeRange.end.line + 1,
              nodeRange.end.column,
              {
                isDirectThrowOperand: isDirectThrowOperandNode(node),
                assignedBindingName: getAssignedBindingNameForCall(node, filePath, writeCounts),
              },
            )
          }
        }
      }
    }

    return facts
  }

  /**
   * Extracts class-like namespace `use` import declarations from the pre-built AST index.
   * Records simple, qualified, aliased, and grouped class-like `use` forms. Omits
   * `use function` and `use const` declarations so they do not occupy class-hierarchy step 1.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param imports - Mutable imports array to populate.
   */
  private extractNamespaceUse(astIndex: AstKindIndex, imports: ImportDeclaration[]): void {
    for (const declaration of astIndex.get('namespace_use_declaration')) {
      if (isPhpFunctionOrConstUse(declaration)) continue
      const groupPrefix = phpNamespaceUseGroupPrefix(declaration)
      for (const clause of collectPhpClassLikeUseClauses(declaration)) {
        if (isPhpFunctionOrConstUse(clause)) continue
        const parsed = parsePhpClassLikeUseClause(clause)
        if (parsed === undefined) continue
        const specifier = phpClassLikeUseSpecifier(parsed.importedSpelling, groupPrefix)
        const segments = specifier.split('\\')
        const originalName = segments[segments.length - 1] ?? specifier
        imports.push({
          originalName,
          localName: parsed.alias ?? originalName,
          specifier,
          isRelative: false,
          kind: ImportDeclarationKind.Named,
        })
      }
    }
  }

  /**
   * Extracts symbols, contracts, return principals, and throw facts from a PHP AST node.
   * @param node - AST node.
   * @param filePath - Workspace-prefixed file path.
   * @param content - Full source text.
   * @param namespace - Declared PHP namespace, if any.
   * @param imports - File `use` import declarations.
   * @param addSymbol - Callback to register a symbol with optional contracts.
   * @param returnPrincipalFacts - Mutable list of return principal facts.
   * @param throwFacts - Mutable list of throw type facts.
   */
  private extractSymbolsFromNode(
    node: SgNode,
    filePath: string,
    content: string,
    namespace: string | undefined,
    imports: readonly ImportDeclaration[],
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
      contracts?: {
        readonly declarationText?: string | undefined
        readonly returnTypeText?: string | undefined
        readonly returnTypeSupplement?: string | undefined
        readonly throwsText?: string | undefined
        readonly throwsSupplement?: string | undefined
      },
    ) => SymbolNode | undefined,
    returnPrincipalFacts: ReturnPrincipalReferenceFact[],
    throwFacts: ThrowTypeFact[],
  ): void {
    const commentFor = (target: SgNode): string | undefined =>
      cleanCommentText(extractRawComment(target))

    for (const child of node.children()) {
      switch (nodeKind(child)) {
        case 'function_definition': {
          const nameNode = child.field('name')
          const name = nameNode?.text()
          if (name) {
            this.emitPhpCallableSymbol({
              node: child,
              name,
              kind: SymbolKind.Function,
              selectionNode: nameNode,
              filePath,
              content,
              namespace,
              imports,
              addSymbol,
              returnPrincipalFacts,
              throwFacts,
            })
          }
          break
        }
        case 'class_declaration': {
          const nameNode = child.field('name')
          const name = nameNode?.text()
          if (name) {
            addSymbol(name, SymbolKind.Class, child, nameNode, commentFor(child), {
              declarationText: extractPhpContainerOrCallableDeclarationText(child, content),
            })
          }
          this.walkClassBody(
            child,
            name,
            filePath,
            content,
            namespace,
            imports,
            addSymbol,
            returnPrincipalFacts,
            throwFacts,
          )
          break
        }
        case 'interface_declaration': {
          const nameNode = child.field('name')
          const name = nameNode?.text()
          if (name) {
            addSymbol(name, SymbolKind.Interface, child, nameNode, commentFor(child), {
              declarationText: extractPhpContainerOrCallableDeclarationText(child, content),
            })
          }
          this.walkClassBody(
            child,
            name,
            filePath,
            content,
            namespace,
            imports,
            addSymbol,
            returnPrincipalFacts,
            throwFacts,
          )
          break
        }
        case 'enum_declaration': {
          const nameNode = child.field('name')
          const name = nameNode?.text()
          if (name) {
            addSymbol(name, SymbolKind.Enum, child, nameNode, commentFor(child), {
              declarationText: extractPhpContainerOrCallableDeclarationText(child, content),
            })
          }
          this.walkClassBody(
            child,
            name,
            filePath,
            content,
            namespace,
            imports,
            addSymbol,
            returnPrincipalFacts,
            throwFacts,
          )
          break
        }
        case 'trait_declaration': {
          const nameNode = child.field('name')
          const name = nameNode?.text()
          if (name) {
            addSymbol(name, SymbolKind.Type, child, nameNode, commentFor(child), {
              declarationText: extractPhpContainerOrCallableDeclarationText(child, content),
            })
          }
          this.walkClassBody(
            child,
            name,
            filePath,
            content,
            namespace,
            imports,
            addSymbol,
            returnPrincipalFacts,
            throwFacts,
          )
          break
        }
        case 'const_declaration': {
          for (const constChild of child.children()) {
            if (nodeKind(constChild) !== 'const_element') continue
            const nameNode = constChild.child(0)
            if (nameNode && nodeKind(nameNode) === 'name') {
              const memberName = nameNode.text()
              addSymbol(memberName, SymbolKind.Variable, constChild, nameNode, commentFor(child), {
                declarationText: extractPhpFieldOrConstDeclarationText(
                  child,
                  'const_element',
                  memberName,
                  content,
                ),
              })
            }
          }
          break
        }
        case 'namespace_definition': {
          for (const nsChild of child.children()) {
            if (nodeKind(nsChild) === 'compound_statement') {
              this.extractSymbolsFromNode(
                nsChild,
                filePath,
                content,
                namespace,
                imports,
                addSymbol,
                returnPrincipalFacts,
                throwFacts,
              )
            }
          }
          break
        }
        default:
          break
      }
    }
  }

  /**
   * Emits a function or method symbol with contracts, return principal, and throw facts.
   *
   * @param params - Callable emission inputs.
   * @param params.node - AST node for the callable declaration.
   * @param params.name - Symbol name to emit.
   * @param params.kind - Function or method kind.
   * @param params.selectionNode - Name/selection node for the symbol range.
   * @param params.filePath - Absolute path of the file being parsed.
   * @param params.content - Full file source content.
   * @param params.namespace - Current PHP namespace, if any.
   * @param params.imports - Import declarations in scope for type resolution.
   * @param params.enclosingClassName - Enclosing class name for method return principals.
   * @param params.addSymbol - Callback that records the emitted symbol node.
   * @param params.returnPrincipalFacts - Accumulator for return principal facts.
   * @param params.throwFacts - Accumulator for throw type facts.
   */
  private emitPhpCallableSymbol(params: {
    readonly node: SgNode
    readonly name: string
    readonly kind: typeof SymbolKind.Function | typeof SymbolKind.Method
    readonly selectionNode: SgNode | null | undefined
    readonly filePath: string
    readonly content: string
    readonly namespace: string | undefined
    readonly imports: readonly ImportDeclaration[]
    readonly enclosingClassName?: string | undefined
    readonly addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
      contracts?: {
        readonly declarationText?: string | undefined
        readonly returnTypeText?: string | undefined
        readonly returnTypeSupplement?: string | undefined
        readonly throwsText?: string | undefined
        readonly throwsSupplement?: string | undefined
      },
    ) => SymbolNode | undefined
    readonly returnPrincipalFacts: ReturnPrincipalReferenceFact[]
    readonly throwFacts: ThrowTypeFact[]
  }): void {
    const cleanedComment = cleanCommentText(extractRawComment(params.node))
    const declarationText = extractPhpContainerOrCallableDeclarationText(
      params.node,
      params.content,
    )
    const returnTypeNode = findPhpReturnTypeNode(params.node)
    const nativeReturnType =
      returnTypeNode !== undefined ? normalizeContractText(returnTypeNode.text()) : undefined
    const docReturnType =
      nativeReturnType === undefined ? extractPhpDocReturnType(cleanedComment) : undefined
    const returnTypeText = nativeReturnType ?? docReturnType
    const returnTypeSupplement = nativeReturnType === undefined ? docReturnType : undefined

    const bodyThrows = collectOwnBodyThrows(
      params.node,
      params.filePath,
      params.namespace,
      params.imports,
    )
    const docThrows = extractPhpDocThrows(
      cleanedComment,
      phpNodeLocation(params.node, params.filePath),
      params.namespace,
      params.imports,
    )
    const throwsText = formatCanonicalThrows([
      ...bodyThrows.map((entry) => ({
        displayName: entry.displayName,
        normalizedKey: entry.normalizedKey,
      })),
      ...docThrows.map((entry) => ({
        displayName: entry.displayName,
        normalizedKey: entry.normalizedKey,
      })),
    ])
    const throwsSupplement = throwsText

    const symbol = params.addSymbol(
      params.name,
      params.kind,
      params.node,
      params.selectionNode,
      cleanedComment,
      {
        ...(declarationText !== undefined ? { declarationText } : {}),
        ...(returnTypeText !== undefined ? { returnTypeText } : {}),
        ...(returnTypeSupplement !== undefined ? { returnTypeSupplement } : {}),
        ...(throwsText !== undefined ? { throwsText } : {}),
        ...(throwsSupplement !== undefined ? { throwsSupplement } : {}),
      },
    )
    if (symbol === undefined) return

    if (returnTypeText !== undefined) {
      const principal = extractPhpReturnPrincipal({
        symbolId: symbol.id,
        filePath: params.filePath,
        returnTypeText,
        ...(params.enclosingClassName !== undefined
          ? { enclosingClassName: params.enclosingClassName }
          : {}),
        location: phpNodeLocation(returnTypeNode ?? params.node, params.filePath),
      })
      if (principal !== undefined) {
        params.returnPrincipalFacts.push(principal)
      }
    }

    const seenThrowKey = new Set<string>()
    for (const entry of [...bodyThrows, ...docThrows]) {
      const key = `${entry.source}:${entry.qualifier ?? ''}:${entry.typeName}:${entry.location.line}:${entry.location.column}`
      if (seenThrowKey.has(key)) continue
      seenThrowKey.add(key)
      params.throwFacts.push({
        sourceSymbolId: symbol.id,
        filePath: params.filePath,
        typeName: entry.typeName,
        ...(entry.qualifier !== undefined ? { qualifier: entry.qualifier } : {}),
        source: entry.source,
        location: entry.location,
      })
    }
  }

  /**
   * Walks the body of a class-like declaration to extract its members with contracts.
   * @param classNode - Class, interface, trait, or enum declaration AST node.
   * @param enclosingClassName - Simple name of the enclosing type, when known.
   * @param filePath - Workspace-prefixed file path.
   * @param content - Full source text.
   * @param namespace - Declared PHP namespace, if any.
   * @param imports - File `use` import declarations.
   * @param addSymbol - Callback to register extracted symbols.
   * @param returnPrincipalFacts - Mutable list of return principal facts.
   * @param throwFacts - Mutable list of throw type facts.
   */
  private walkClassBody(
    classNode: SgNode,
    enclosingClassName: string | undefined,
    filePath: string,
    content: string,
    namespace: string | undefined,
    imports: readonly ImportDeclaration[],
    addSymbol: (
      name: string,
      kind: SymbolKind,
      node: SgNode,
      selectionNode: SgNode | null | undefined,
      comment: string | undefined,
      contracts?: {
        readonly declarationText?: string | undefined
        readonly returnTypeText?: string | undefined
        readonly returnTypeSupplement?: string | undefined
        readonly throwsText?: string | undefined
        readonly throwsSupplement?: string | undefined
      },
    ) => SymbolNode | undefined,
    returnPrincipalFacts: ReturnPrincipalReferenceFact[],
    throwFacts: ThrowTypeFact[],
  ): void {
    const commentFor = (target: SgNode): string | undefined =>
      cleanCommentText(extractRawComment(target))

    for (const child of classNode.children()) {
      if (nodeKind(child) !== 'declaration_list' && nodeKind(child) !== 'enum_declaration_list')
        continue
      for (const member of child.children()) {
        const memberKind = nodeKind(member)
        if (memberKind === 'method_declaration') {
          const nameNode = member.field('name')
          const name = nameNode?.text()
          if (name) {
            this.emitPhpCallableSymbol({
              node: member,
              name,
              kind: SymbolKind.Method,
              selectionNode: nameNode,
              filePath,
              content,
              namespace,
              imports,
              ...(enclosingClassName !== undefined ? { enclosingClassName } : {}),
              addSymbol,
              returnPrincipalFacts,
              throwFacts,
            })
          }
        } else if (memberKind === 'property_declaration') {
          for (const propChild of member.children()) {
            if (nodeKind(propChild) !== 'property_element') continue
            const varName = propChild.field('name')
            if (!varName) continue
            const rawName = varName.text()
            const name = rawName.replace(/^\$/, '')
            if (name) {
              addSymbol(name, SymbolKind.Property, member, varName, commentFor(member), {
                declarationText: extractPhpFieldOrConstDeclarationText(
                  member,
                  'property_element',
                  rawName,
                  content,
                ),
              })
            }
          }
        } else if (memberKind === 'const_declaration') {
          for (const constChild of member.children()) {
            if (nodeKind(constChild) !== 'const_element') continue
            const nameNode = constChild.child(0)
            if (nameNode && nodeKind(nameNode) === 'name') {
              const memberName = nameNode.text()
              addSymbol(memberName, SymbolKind.Property, constChild, nameNode, commentFor(member), {
                declarationText: extractPhpFieldOrConstDeclarationText(
                  member,
                  'const_element',
                  memberName,
                  content,
                ),
              })
            }
          }
        } else if (memberKind === 'enum_case') {
          const nameNode =
            member.field('name') ?? member.children().find((c) => nodeKind(c) === 'name')
          const name = nameNode?.text()
          if (name && nameNode) {
            addSymbol(name, SymbolKind.Property, member, nameNode, commentFor(member), {
              declarationText: extractPhpEnumCaseDeclarationText(member, nameNode, content),
            })
          }
        }
      }
    }
  }

  /**
   * Builds qualified name.
   * @param namespace - Namespace string.
   * @param symbolName - Symbol name string.
   * @returns Qualified name.
   */
  private buildQualifiedName(namespace: string, symbolName: string): string {
    return `${namespace}\\${symbolName}`
  }

  /**
   * Declares the resolution manifests this adapter reads.
   * @returns Exact basenames used for package identity and PSR-4 resolution.
   */
  resolutionManifests(): readonly string[] {
    return ['composer.json']
  }

  /**
   * Reads and parses composer.json once per workspace, caching compact manifest data on the session.
   * @param codeRoot - Workspace root path.
   * @param repoRoot - Repo root path.
   * @param session - Current indexing session.
   * @returns Parsed Composer manifest data, or undefined.
   */
  private readComposerManifest(
    codeRoot: string,
    repoRoot: string | undefined,
    session: IndexSession,
  ): ComposerManifestData | undefined {
    const key = 'php-resolution-metadata'
    const state = session.getAdapterState<PhpResolutionSessionState>(key)
    const manifestByCodeRoot = new Map(state?.manifestByCodeRoot ?? [])
    if (manifestByCodeRoot.has(codeRoot)) {
      const cached = manifestByCodeRoot.get(codeRoot)
      return cached ?? undefined
    }

    const result = findPackageManifest<ParsedComposerManifest>(
      codeRoot,
      'composer.json',
      inspectComposerManifest,
      repoRoot,
    )
    if (result.match === undefined) {
      manifestByCodeRoot.set(codeRoot, null)
      session.setAdapterState<PhpResolutionSessionState>(key, {
        kind: 'php-resolution-metadata',
        psr4ByCodeRoot: state?.psr4ByCodeRoot ?? new Map(),
        ...(state?.workspaceByCodeRoot === undefined
          ? {}
          : { workspaceByCodeRoot: state.workspaceByCodeRoot }),
        manifestByCodeRoot,
      })
      return undefined
    }

    const canonicalCodeRoot = toPortableGraphPath(canonical(codeRoot))
    const data: ComposerManifestData = {
      packageRoot: result.match.packageRoot,
      canonicalCodeRoot,
      name: result.match.value.name,
      psr4: result.match.value.psr4,
      autoloadDevDirs: result.match.value.autoloadDevDirs,
    }

    manifestByCodeRoot.set(codeRoot, data)
    const psr4ByCodeRoot = new Map(state?.psr4ByCodeRoot ?? [])
    psr4ByCodeRoot.set(codeRoot, data.psr4)

    session.setAdapterState<PhpResolutionSessionState>(key, {
      kind: 'php-resolution-metadata',
      psr4ByCodeRoot,
      ...(state?.workspaceByCodeRoot === undefined
        ? {}
        : { workspaceByCodeRoot: state.workspaceByCodeRoot }),
      manifestByCodeRoot,
    })

    return data
  }

  /**
   * Retrieves the package identity from composer.json.
   * @param codeRoot - Workspace root path.
   * @param repoRoot - Repo root path.
   * @param report - Optional callback to report skipped manifests.
   * @returns Package name, or undefined.
   */
  private getPackageIdentity(
    codeRoot: string,
    repoRoot?: string,
    report?: (message: string) => void,
  ): PackageIdentityClaim | undefined {
    const result = findPackageManifest<ParsedComposerManifest>(
      codeRoot,
      'composer.json',
      inspectComposerManifest,
      repoRoot,
    )
    for (const skipped of result.skipped) {
      report?.(`Package manifest skipped (no identity): ${skipped}`)
    }
    if (result.match !== undefined && result.match.value.name === undefined) {
      report?.(`Package manifest skipped (no identity): ${result.match.manifestPath}`)
      return undefined
    }
    return result.match?.value.name === undefined
      ? undefined
      : {
          name: result.match.value.name,
          packageRoot: result.match.packageRoot,
          manifestPath: result.match.manifestPath,
        }
  }

  /**
   * Prepares the Composer autoload prefixes and package owner of every workspace, once per run.
   * Workspaces that were only hydrated in an incremental run are included.
   * @param context - Session, workspaces, and repository root.
   */
  private preparePackages(context: PackagePreparationContext): void {
    const key = 'php-resolution-metadata'
    const existing = context.session.getAdapterState<PhpResolutionSessionState>(key)
    const workspaceByCodeRoot = new Map(existing?.workspaceByCodeRoot ?? [])
    const owners: PhpPackageOwner[] = []

    for (const workspace of context.workspaces) {
      workspaceByCodeRoot.set(workspace.codeRoot, workspace.name)
      const data = this.readComposerManifest(
        workspace.codeRoot,
        workspace.repoRoot,
        context.session,
      )
      if (workspace.packageOverride === false) {
        continue
      }
      const effectivePackageName =
        workspace.packageOverride !== undefined &&
        workspace.packageOverride.ecosystem === 'composer'
          ? workspace.packageOverride.name
          : data?.name
      if (effectivePackageName !== undefined) {
        owners.push({
          workspace: workspace.name,
          codeRoot: workspace.codeRoot,
          packageName: effectivePackageName,
        })
      }
    }

    const state = context.session.getAdapterState<PhpResolutionSessionState>(key)
    context.session.setAdapterState<PhpResolutionSessionState>(key, {
      kind: 'php-resolution-metadata',
      psr4ByCodeRoot: state?.psr4ByCodeRoot ?? new Map(),
      workspaceByCodeRoot,
      manifestByCodeRoot: state?.manifestByCodeRoot,
    })
    context.session.setAdapterState<readonly PhpPackageOwner[]>(PHP_PACKAGE_OWNERS_KEY, owners)
  }

  /**
   * Finds the known Composer package whose autoload prefix is the longest match of a qualified name.
   * @param qualifiedName - Fully qualified PHP name as written in a `use` import.
   * @param knownPackages - Known package identities.
   * @param session - Session holding the prepared autoload prefixes.
   * @returns The owning package identity, or `undefined` when no prefix matches.
   */
  private matchQualifiedNameToPackage(
    qualifiedName: string,
    knownPackages: readonly string[],
    session: IndexSession,
  ): string | undefined {
    const owners = session.getAdapterState<readonly PhpPackageOwner[]>(PHP_PACKAGE_OWNERS_KEY)
    const metadata = session.getAdapterState<PhpResolutionSessionState>('php-resolution-metadata')
    if (owners === undefined || metadata === undefined) return undefined
    const name = qualifiedName.replace(/^\\/, '')
    let best: { readonly length: number; readonly packageName: string } | undefined
    for (const owner of owners) {
      if (!knownPackages.includes(owner.packageName)) continue
      for (const [prefix] of metadata.psr4ByCodeRoot.get(owner.codeRoot) ?? []) {
        if (name.startsWith(prefix) && (best === undefined || prefix.length > best.length)) {
          best = { length: prefix.length, packageName: owner.packageName }
        }
      }
    }
    return best?.packageName
  }

  /**
   * Maps a qualified name to the class files its owning package publishes through PSR-4.
   * @param request - Qualified name, matched package, owning workspace, and session.
   * @returns Workspace-prefixed candidate files in longest-prefix order.
   */
  private qualifiedNameEntries(request: PackageEntryRequest): readonly PackageEntry[] {
    const owners =
      request.session.getAdapterState<readonly PhpPackageOwner[]>(PHP_PACKAGE_OWNERS_KEY)
    const metadata =
      request.session.getAdapterState<PhpResolutionSessionState>('php-resolution-metadata')
    if (owners === undefined || metadata === undefined) return []
    const workspaceSet = new Set(request.workspaces)
    const matchingOwners = owners
      .filter((item) => workspaceSet.has(item.workspace))
      .map((item) => {
        const manifest = metadata.manifestByCodeRoot?.get(item.codeRoot)
        const canonicalOwnerRoot = manifest?.canonicalCodeRoot ?? item.codeRoot
        return { owner: item, canonicalOwnerRoot }
      })
      .sort(
        (left, right) =>
          right.canonicalOwnerRoot.length - left.canonicalOwnerRoot.length ||
          left.owner.workspace.localeCompare(right.owner.workspace),
      )
    if (matchingOwners.length === 0) return []
    const map = metadata.psr4ByCodeRoot.get(matchingOwners[0]!.owner.codeRoot) ?? []
    const name = request.specifier.replace(/^\\/, '')
    const entries: PackageEntry[] = []
    const seen = new Set<string>()
    for (const absolute of this.resolveQualifiedNameCandidates(name, map)) {
      for (const { owner, canonicalOwnerRoot } of matchingOwners) {
        const rel = toPortableGraphPath(path.relative(canonicalOwnerRoot, absolute))
        if (rel.startsWith('..') || path.isAbsolute(rel) || isAbsoluteGraphFilesystemPath(rel)) {
          continue
        }
        const filePath = `${owner.workspace}:${rel}`
        if (!seen.has(filePath)) {
          seen.add(filePath)
          entries.push({ filePath, surface: filePath })
        }
      }
    }
    return entries
  }

  /**
   * Prepares immutable Composer resolution metadata before Pass 2 begins.
   * @param context - Adapter analysis context owning the run-scoped session.
   */
  private prepareResolutionMetadata(context: AdapterAnalyzeContext): void {
    const codeRoot = context.codeRoot
    if (codeRoot === undefined) return
    this.readComposerManifest(codeRoot, context.repoRoot, context.session)
    const key = 'php-resolution-metadata'
    const state = context.session.getAdapterState<PhpResolutionSessionState>(key)
    const workspaceByCodeRoot = new Map(state?.workspaceByCodeRoot ?? [])
    workspaceByCodeRoot.set(codeRoot, context.workspaceName)
    context.session.setAdapterState<PhpResolutionSessionState>(key, {
      kind: 'php-resolution-metadata',
      psr4ByCodeRoot: state?.psr4ByCodeRoot ?? new Map(),
      workspaceByCodeRoot,
      manifestByCodeRoot: state?.manifestByCodeRoot,
    })
  }

  /**
   * Resolves one qualified name only from session-prepared PSR-4 entries.
   * Only an indexed file is returned, as its indexed file id.
   * @param qualifiedName - PHP qualified name.
   * @param codeRoot - Workspace root whose metadata was prepared.
   * @param session - Current indexing session.
   * @param importingFilePath - Optional path of importing file to check test status.
   * @param out - Optional output parameter to record whether candidates were excluded for non-test importer.
   * @param out.excludedForNonTest - Flag indicating candidates were excluded.
   * @returns Resolved target path, or undefined.
   */
  private resolveQualifiedNameFromSession(
    qualifiedName: string,
    codeRoot: string,
    session: IndexSession,
    importingFilePath?: string,
    out?: { excludedForNonTest?: boolean },
  ): string | undefined {
    const metadata = session.getAdapterState<PhpResolutionSessionState>('php-resolution-metadata')
    const map = metadata?.psr4ByCodeRoot.get(codeRoot)
    if (map === undefined) return undefined
    const workspace = metadata?.workspaceByCodeRoot?.get(codeRoot)
    if (workspace === undefined) return undefined
    const isImportingTest =
      importingFilePath !== undefined && session.getFileCategory(importingFilePath) === 'test'
    const manifest = metadata?.manifestByCodeRoot?.get(codeRoot)
    const autoloadDevDirs = manifest?.autoloadDevDirs ?? new Set<string>()
    const canonicalCodeRoot = manifest?.canonicalCodeRoot ?? codeRoot

    for (const absolute of this.resolveQualifiedNameCandidates(qualifiedName, map)) {
      const rel = toPortableGraphPath(path.relative(canonicalCodeRoot, absolute))
      if (rel.startsWith('..') || path.isAbsolute(rel) || isAbsoluteGraphFilesystemPath(rel))
        continue
      const targetId = `${workspace}:${rel}`
      if (session.getFileId(targetId) === undefined) continue

      const targetCategory = session.getFileCategory(targetId)
      const inAutoloadDev = [...autoloadDevDirs].some((devDir) => {
        const dRel = toPortableGraphPath(path.relative(devDir, absolute))
        return (
          !dRel.startsWith('..') && !path.isAbsolute(dRel) && !isAbsoluteGraphFilesystemPath(dRel)
        )
      })
      if (!isImportingTest && (targetCategory === 'test' || inAutoloadDev)) {
        if (out !== undefined) out.excludedForNonTest = true
        continue
      }
      return targetId
    }
    return undefined
  }

  /**
   * Lists every PSR-4 file candidate for a qualified name, longest prefix first.
   * @param qualifiedName - PHP qualified name.
   * @param map - Normalized prefix-to-directory entries.
   * @returns Candidate target paths in deterministic order.
   */
  private resolveQualifiedNameCandidates(
    qualifiedName: string,
    map: readonly (readonly [string, string])[],
  ): string[] {
    const candidates: string[] = []
    for (const [prefix, dir] of map) {
      if (qualifiedName.startsWith(prefix)) {
        const relative = qualifiedName.slice(prefix.length).replaceAll('\\', '/')
        candidates.push(toPortableGraphPath(path.join(dir, `${relative}.php`)))
      }
    }
    return candidates
  }

  /**
   * Extracts both `require`/`include` import declarations and import relations in a single pass
   * over the pre-indexed require/include AST nodes.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - File path.
   * @param imports - Mutable imports array to append require declarations to.
   * @returns Deduplicated file-level import relations.
   */
  private extractRequireImportsAndRelations(
    astIndex: AstKindIndex,
    filePath: string,
    imports: ImportDeclaration[],
  ): Relation[] {
    const relations: Relation[] = []
    const seen = new Set<string>()

    for (const node of astIndex.getMany(PHP_REQUIRE_KINDS)) {
      for (const child of node.children()) {
        if (!PHP_STRING_LITERAL_KINDS.has(nodeKind(child))) continue
        const value = child.text().replace(/^['"]|['"]$/g, '')
        if (!value || value.includes('$')) continue

        imports.push({
          originalName: '',
          localName: '',
          specifier: value,
          isRelative: value.startsWith('.'),
          kind: ImportDeclarationKind.Require,
        })

        if (!value.includes("' .") && !value.includes('" .')) {
          const target = resolveGraphPath(filePath, value)
          const key = `${filePath}->${target}`
          if (!seen.has(key)) {
            seen.add(key)
            relations.push(
              createRelation({
                source: filePath,
                target,
                type: RelationType.Imports,
              }),
            )
          }
        }
      }
    }

    return relations
  }

  /**
   * Collects raw dynamic loader facts from pre-indexed AST nodes.
   * @param astIndex - Pre-built single-pass AST kind index.
   * @param filePath - File path.
   * @returns Array of dynamic loader facts.
   */
  private collectRawDynamicLoaders(astIndex: AstKindIndex, filePath: string): DynamicLoaderFact[] {
    const facts: DynamicLoaderFact[] = []
    const seen = new Set<string>()

    const addFact = (
      via: string,
      value: string,
      candidates: string[],
      aliasNames: string[],
      scope: 'file' | 'class' | 'method',
    ): void => {
      const key = `${via}:${scope}:${value}:${candidates.join(',')}`
      if (seen.has(key)) return
      seen.add(key)
      facts.push({ via, value, candidates, aliasNames, scope })
    }

    const getArgNode = (callNode: SgNode, index: number): SgNode | undefined => {
      const argsNode = callNode.children().find((c) => nodeKind(c) === 'arguments')
      if (!argsNode) return undefined
      const args = argsNode.children().filter((c) => nodeKind(c) === 'argument')
      return args[index]
    }

    const extractStringLiteral = (argNode: SgNode | undefined): string | undefined => {
      if (!argNode) return undefined
      for (const child of argNode.children()) {
        if (PHP_STRING_LITERAL_KINDS.has(nodeKind(child))) {
          return child.text().replace(/^['"]|['"]$/g, '')
        }
      }
      const text = argNode.text().trim()
      if (
        (text.startsWith("'") && text.endsWith("'")) ||
        (text.startsWith('"') && text.endsWith('"'))
      ) {
        return text.slice(1, -1)
      }
      return undefined
    }

    const extractClassLiteral = (argNode: SgNode | undefined): string | undefined => {
      if (!argNode) return undefined
      for (const child of argNode.children()) {
        if (nodeKind(child) === 'class_constant_access_expression') {
          const text = child.text().trim()
          if (text.endsWith('::class')) {
            return text.slice(0, -7).trim()
          }
        }
      }
      const text = argNode.text().trim()
      if (text.endsWith('::class')) {
        return text.slice(0, -7).trim()
      }
      return undefined
    }

    const extractStringOrClassLiteral = (argNode: SgNode | undefined): string | undefined => {
      return extractStringLiteral(argNode) ?? extractClassLiteral(argNode)
    }

    for (const node of astIndex.getMany(PHP_DYNAMIC_LOADER_KINDS)) {
      const k = nodeKind(node)
      if (k === 'property_declaration') {
        for (const child of node.children()) {
          if (nodeKind(child) !== 'property_element') continue
          const varName = child.field('name')?.text()
          if (varName === '$uses') {
            for (const peChild of child.children()) {
              if (nodeKind(peChild) === 'array_creation_expression') {
                const walkArray = (an: SgNode): void => {
                  if (PHP_STRING_LITERAL_KINDS.has(nodeKind(an))) {
                    const value = an.text().replace(/^['"]|['"]$/g, '')
                    if (value) {
                      addFact(
                        'usesProperty',
                        value,
                        getCakeTargetCandidates(filePath, value, 'model'),
                        buildAliasNames(value),
                        'class',
                      )
                    }
                  }
                  for (const ac of an.children()) walkArray(ac)
                }
                walkArray(peChild)
              }
            }
          }
        }
      } else if (k === 'member_call_expression') {
        const objNode = node.field('object')
        const nameNode = node.field('name')
        const methodName = nameNode?.text()
        const objText = objNode?.text()

        if (objText === '$this') {
          if (methodName === 'loadModel') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'loadModel',
                val,
                getCakeTargetCandidates(filePath, val, 'model'),
                buildAliasNames(val),
                'method',
              )
            }
          } else if (methodName === 'loadController') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'loadController',
                val,
                getCakeTargetCandidates(filePath, val, 'controller'),
                buildAliasNames(val),
                'method',
              )
            }
          } else if (methodName === 'loadComponent') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'loadComponent',
                val,
                getCakeTargetCandidates(filePath, val, 'component'),
                buildAliasNames(val),
                'method',
              )
            }
          } else if (methodName === 'get') {
            const val = extractClassLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                '$this->get',
                val,
                getFrameworkClassLiteralTargetCandidates(filePath, val),
                buildAliasNames(val),
                'method',
              )
            }
          }
        } else if (objText === '$this->load') {
          if (methodName === 'model') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'load.model',
                val,
                getCodeIgniterTargetCandidates(filePath, val, 'model'),
                buildAliasNames(val),
                'method',
              )
            }
          } else if (methodName === 'library') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'load.library',
                val,
                getCodeIgniterTargetCandidates(filePath, val, 'library'),
                buildAliasNames(val),
                'method',
              )
            }
          } else if (methodName === 'helper') {
            const val = extractStringLiteral(getArgNode(node, 0))
            if (val) {
              addFact(
                'load.helper',
                val,
                getCodeIgniterTargetCandidates(filePath, val, 'helper'),
                [],
                'method',
              )
            }
          }
        }
      } else if (k === 'scoped_call_expression') {
        const scopeNode = node.field('scope')
        const nameNode = node.field('name')
        const scope = scopeNode?.text()?.replace(/^\\/, '')
        const name = nameNode?.text()

        if (scope === 'App') {
          if (name === 'uses') {
            const value = extractStringLiteral(getArgNode(node, 0))
            const packageName = extractStringLiteral(getArgNode(node, 1))
            const kind = value && packageName ? getCakePackageKind(packageName) : undefined
            if (value && kind) {
              addFact(
                'App::uses',
                value,
                getCakeTargetCandidates(filePath, value, kind),
                buildAliasNames(value),
                'file',
              )
            } else if (value) {
              addFact('App::uses', value, [], buildAliasNames(value), 'file')
            }
          } else if (name === 'import') {
            const typeName = extractStringLiteral(getArgNode(node, 0))
            const value = extractStringLiteral(getArgNode(node, 1))
            if (typeName && value) {
              const normalized = typeName.toLowerCase()
              const candidates =
                normalized === 'model'
                  ? getCakeTargetCandidates(filePath, value, 'model')
                  : normalized === 'controller'
                    ? getCakeTargetCandidates(filePath, value, 'controller')
                    : normalized === 'component'
                      ? getCakeTargetCandidates(filePath, value, 'component')
                      : []
              addFact('App::import', value, candidates, buildAliasNames(value), 'file')
            }
          }
        } else if (scope === 'ClassRegistry') {
          if (name === 'init') {
            const value = extractStringLiteral(getArgNode(node, 0))
            if (value) {
              addFact(
                'ClassRegistry::init',
                value,
                getCakeTargetCandidates(filePath, value, 'model'),
                buildAliasNames(value),
                'method',
              )
            }
          }
        } else if (scope === 'Yii') {
          if (name === 'import') {
            const value = extractStringLiteral(getArgNode(node, 0))
            if (value) {
              addFact(
                'Yii::import',
                value,
                getYiiImportTargetCandidates(filePath, value),
                buildAliasNames(value),
                'method',
              )
            }
          } else if (name === 'createObject') {
            const value = extractStringOrClassLiteral(getArgNode(node, 0))
            if (value) {
              addFact(
                'Yii::createObject',
                value,
                getFrameworkClassLiteralTargetCandidates(filePath, value),
                buildAliasNames(value),
                'method',
              )
            }
          }
        } else if (scope === 'Zend_Loader') {
          if (name === 'loadClass') {
            const value = extractStringLiteral(getArgNode(node, 0))
            if (value) {
              addFact(
                'Zend_Loader::loadClass',
                value,
                getFrameworkClassLiteralTargetCandidates(filePath, value),
                buildAliasNames(value),
                'method',
              )
            }
          }
        } else if (scope === 'Drupal') {
          if (name === 'service') {
            const value = extractStringLiteral(getArgNode(node, 0))
            if (value) {
              addFact('Drupal::service', value, [], [], 'method')
            }
          }
        }
      } else if (k === 'function_call_expression') {
        const funcNode = node.field('function')
        const funcName = funcNode?.text()

        if (funcName === 'app') {
          const value = extractClassLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'app',
              value,
              getFrameworkClassLiteralTargetCandidates(filePath, value),
              buildAliasNames(value),
              'method',
            )
          }
        } else if (funcName === 'resolve') {
          const value = extractClassLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'resolve',
              value,
              getFrameworkClassLiteralTargetCandidates(filePath, value),
              buildAliasNames(value),
              'method',
            )
          }
        } else if (funcName === 'uses') {
          const value = extractStringLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'uses',
              value,
              getCakeTargetCandidates(filePath, value, 'model'),
              buildAliasNames(value),
              'file',
            )
          }
        } else if (funcName === 'loadModel') {
          const value = extractStringLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'loadModel',
              value,
              getCakeTargetCandidates(filePath, value, 'model'),
              buildAliasNames(value),
              'method',
            )
          }
        } else if (funcName === 'loadController') {
          const value = extractStringLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'loadController',
              value,
              getCakeTargetCandidates(filePath, value, 'controller'),
              buildAliasNames(value),
              'method',
            )
          }
        } else if (funcName === 'loadComponent') {
          const value = extractStringLiteral(getArgNode(node, 0))
          if (value) {
            addFact(
              'loadComponent',
              value,
              getCakeTargetCandidates(filePath, value, 'component'),
              buildAliasNames(value),
              'method',
            )
          }
        }
      }
    }

    return facts
  }

  /**
   * Extracts dynamic loader relations.
   * @param filePath - File path.
   * @param bindings - Dynamic loader bindings.
   * @returns Array of relations.
   */
  private extractDynamicLoaderRelations(filePath: string, bindings: LoaderBinding[]): Relation[] {
    const relations: Relation[] = []
    const seen = new Set<string>()
    for (const binding of bindings) {
      if (!binding.targetPath) continue
      const key = `${filePath}->${binding.targetPath}`
      if (seen.has(key)) continue
      seen.add(key)
      relations.push(
        createRelation({
          source: filePath,
          target: binding.targetPath,
          type: RelationType.Imports,
        }),
      )
    }
    return relations
  }

  /**
   * Resolves relative import path.
   * @param fromFile - Importing file path.
   * @param specifier - Relative specifier.
   * @returns Candidates array or string path.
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

    return wsPrefix + segments.join('/')
  }
}
