import { type IndexCoverage } from '../value-objects/index-session.js'
import { type SymbolNode } from '../value-objects/symbol-node.js'
import { type SymbolQuery } from '../value-objects/symbol-query.js'
import {
  type DeclarationOccurrence,
  type LocalBinding,
  type LogicalSymbol,
  type PublicBinding,
  type ResolutionStep,
} from '../value-objects/symbol-reference.js'

/** Associates a location-backed declaration with its stable logical target. */
export interface LogicalDeclaration {
  readonly logicalSymbolId: string
  readonly declaration: DeclarationOccurrence
}

/** Structured canonical lookup keys; undefined optional axes are wildcards. */
export interface LogicalSymbolLookup {
  readonly workspace: string
  readonly surface: string | undefined
  readonly name: string
  readonly space: string | undefined
  readonly ownerId: string | undefined
  readonly memberKind: string | undefined
  readonly memberDispatch: string | undefined
  readonly memberAccessor: string | undefined
  readonly nativeKind: string | undefined
}

/** Indexed lookup key for a named public route. */
export interface PublicBindingLookup {
  readonly surface: string
  readonly exportedName: string
  readonly space: string | undefined
}

/** Indexed lookup key for a lexical binding. */
export interface LocalBindingLookup {
  readonly filePath: string
  readonly scopeId: string | undefined
  readonly localName: string
  readonly space: string | undefined
}

/** Backend-neutral semantic reads over one normalized graph generation. */
export abstract class SymbolReferenceReader {
  /**
   * Retrieves logical symbols matching structured lookups.
   * @param lookups - Structured lookup keys.
   * @returns Unique matching symbols in canonical order.
   */
  abstract findLogicalSymbols(lookups: readonly LogicalSymbolLookup[]): Promise<LogicalSymbol[]>

  /**
   * Retrieves logical symbols by canonical identity.
   * @param ids - Logical identities.
   * @returns Unique matching symbols in canonical order.
   */
  abstract findLogicalSymbolsByIds(ids: readonly string[]): Promise<LogicalSymbol[]>

  /**
   * Retrieves logical symbols by exact stored qualified name.
   * @param qualifiedNames - Stored qualified spellings.
   * @returns Unique matching symbols in canonical order.
   */
  abstract findLogicalSymbolsByQualifiedNames(
    qualifiedNames: readonly string[],
  ): Promise<LogicalSymbol[]>

  /**
   * Retrieves public binding routes by structured lookup keys.
   * @param lookups - Public surface and export selectors.
   * @returns Matching bindings in canonical order.
   */
  abstract findPublicBindings(lookups: readonly PublicBindingLookup[]): Promise<PublicBinding[]>

  /**
   * Retrieves lexical bindings by structured lookup keys.
   * @param lookups - File, name and scope selectors.
   * @returns Matching bindings in canonical order.
   */
  abstract findLocalBindings(lookups: readonly LocalBindingLookup[]): Promise<LocalBinding[]>

  /**
   * Retrieves ordered provenance steps starting from any requested identity.
   * @param fromIds - Source identities.
   * @returns Unique matching steps in canonical order.
   */
  abstract findResolutionSteps(fromIds: readonly string[]): Promise<ResolutionStep[]>

  /**
   * Retrieves declaration occurrences grouped in first-requested logical identity order.
   * @param logicalSymbolIds - Logical identities.
   * @returns Matching declarations ordered within each identity.
   */
  abstract findDeclarations(logicalSymbolIds: readonly string[]): Promise<LogicalDeclaration[]>

  /**
   * Retrieves declaration mappings in first-requested declaration ID order.
   * @param declarationSymbolIds - Physical declaration identities.
   * @returns Matching logical mappings, omitting unknowns and duplicates.
   */
  abstract findLogicalDeclarationsByDeclarationIds(
    declarationSymbolIds: readonly string[],
  ): Promise<LogicalDeclaration[]>

  /**
   * Retrieves actual indexed coverage for addressed files.
   * @param filePaths - Canonical file identities.
   * @returns Matching coverage facts in canonical file order.
   */
  abstract findIndexCoverage(filePaths: readonly string[]): Promise<IndexCoverage[]>
}

/** Complete physical-symbol reads required by exact declaration resolution. */
export interface ExactPhysicalSymbolReader {
  /**
   * Retrieves physical symbol nodes by identity.
   * @param symbolIds - Physical symbol identifiers.
   * @returns Matching complete symbol nodes.
   */
  getSymbolsByIds(symbolIds: readonly string[]): Promise<SymbolNode[]>

  /**
   * Queries complete physical symbol nodes.
   * @param query - Physical symbol selectors.
   * @returns Matching complete symbol nodes.
   */
  findSymbols(query: SymbolQuery): Promise<SymbolNode[]>
}
