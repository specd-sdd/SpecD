import { type LogicalDeclaration } from '../ports/symbol-reference-reader.js'
import { type IndexCoverage } from '../value-objects/index-session.js'
import {
  DeclarationOccurrenceForm,
  type LocalBinding,
  type LogicalSymbol,
  type PublicBinding,
  type ResolutionStep,
} from '../value-objects/symbol-reference.js'

/**
 * Compares strings by UTF-16 code unit independently of locale and native collation.
 * @param left - First value.
 * @param right - Second value.
 * @returns Negative, zero or positive comparison.
 */
export function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Compares tuples of already-normalized string keys.
 * @param left - First tuple.
 * @param right - Second tuple with the same number of keys.
 * @returns Comparison by the first distinct key.
 */
function compareStrings(left: readonly string[], right: readonly string[]): number {
  for (let index = 0; index < left.length; index += 1) {
    const comparison = compareCodeUnits(left[index]!, right[index]!)
    if (comparison !== 0) return comparison
  }
  return left.length - right.length
}

/**
 * Orders logical targets by their structured canonical identity.
 * @param left - First logical target.
 * @param right - Second logical target.
 * @returns Canonical comparison.
 */
export function compareLogicalSymbols(left: LogicalSymbol, right: LogicalSymbol): number {
  return compareStrings(
    [
      left.workspace,
      left.surface,
      left.ownerId ?? '',
      left.space,
      left.name,
      left.memberSemantics?.kind ?? '',
      left.memberSemantics?.dispatch ?? '',
      left.memberSemantics?.accessor ?? '',
      left.memberSemantics?.nativeKind ?? '',
      left.id,
    ],
    [
      right.workspace,
      right.surface,
      right.ownerId ?? '',
      right.space,
      right.name,
      right.memberSemantics?.kind ?? '',
      right.memberSemantics?.dispatch ?? '',
      right.memberSemantics?.accessor ?? '',
      right.memberSemantics?.nativeKind ?? '',
      right.id,
    ],
  )
}

/**
 * Orders declaration occurrences within a logical target by physical location.
 * @param left - First declaration.
 * @param right - Second declaration.
 * @returns Canonical comparison, with numeric line and column ordering.
 */
export function compareDeclarationsWithinTarget(
  left: LogicalDeclaration,
  right: LogicalDeclaration,
): number {
  const a = left.declaration
  const b = right.declaration
  return (
    compareCodeUnits(a.location.filePath, b.location.filePath) ||
    a.location.line - b.location.line ||
    a.location.column - b.location.column ||
    compareCodeUnits(a.symbolId, b.symbolId)
  )
}

/**
 * Orders declaration rows globally by logical target and occurrence.
 * @param left - First declaration.
 * @param right - Second declaration.
 * @returns Canonical comparison.
 */
export function compareLogicalDeclarations(
  left: LogicalDeclaration,
  right: LogicalDeclaration,
): number {
  return (
    compareCodeUnits(left.logicalSymbolId, right.logicalSymbolId) ||
    compareDeclarationsWithinTarget(left, right)
  )
}

/**
 * Orders public binding routes.
 * @param left - First binding.
 * @param right - Second binding.
 * @returns Canonical comparison.
 */
export function comparePublicBindings(left: PublicBinding, right: PublicBinding): number {
  return compareStrings(
    [left.surface, left.exportedName, left.space, left.targetId ?? '', left.id],
    [right.surface, right.exportedName, right.space, right.targetId ?? '', right.id],
  )
}

/**
 * Orders lexical bindings by file and scope.
 * @param left - First binding.
 * @param right - Second binding.
 * @returns Canonical comparison.
 */
export function compareLocalBindings(left: LocalBinding, right: LocalBinding): number {
  return compareStrings(
    [left.filePath, left.scopeId, left.localName, left.space, left.targetId ?? '', left.id],
    [right.filePath, right.scopeId, right.localName, right.space, right.targetId ?? '', right.id],
  )
}

/**
 * Orders provenance steps by source, destination and category.
 * @param left - First step.
 * @param right - Second step.
 * @returns Canonical comparison.
 */
export function compareResolutionSteps(left: ResolutionStep, right: ResolutionStep): number {
  return compareStrings([left.fromId, left.toId, left.kind], [right.fromId, right.toId, right.kind])
}

/**
 * Orders coverage facts by canonical file path.
 * @param left - First coverage record.
 * @param right - Second coverage record.
 * @returns Canonical comparison.
 */
export function compareIndexCoverage(left: IndexCoverage, right: IndexCoverage): number {
  return compareCodeUnits(left.filePath, right.filePath)
}

/**
 * Projects a logical symbol into the normalized semantic reader shape.
 * @param symbol - Logical symbol with its generation-assigned qualified name.
 * @returns A normalized symbol; absent qualified names are not derived.
 */
export function normalizeLogicalSymbol(symbol: LogicalSymbol): LogicalSymbol {
  const { qualifiedName, memberSemantics, ...identity } = symbol
  return {
    ...identity,
    ownerId: symbol.ownerId ?? undefined,
    memberSemantics:
      memberSemantics === undefined
        ? undefined
        : {
            kind: memberSemantics.kind,
            ...(memberSemantics.dispatch === undefined
              ? {}
              : { dispatch: memberSemantics.dispatch }),
            ...(memberSemantics.accessor === undefined
              ? {}
              : { accessor: memberSemantics.accessor }),
            ...(memberSemantics.nativeKind ? { nativeKind: memberSemantics.nativeKind } : {}),
          },
    ...(qualifiedName ? { qualifiedName } : {}),
  }
}

/**
 * Normalizes the declaration form, location and logical identity as stored by readers.
 * @param row - Declaration paired with its owning logical identity.
 * @returns Canonical semantic declaration row.
 */
export function normalizeLogicalDeclaration(row: LogicalDeclaration): LogicalDeclaration {
  const declaration = row.declaration
  const location = declaration.location
  const form =
    declaration.form ?? declaration.occurrenceForm ?? DeclarationOccurrenceForm.Definition
  return {
    logicalSymbolId: row.logicalSymbolId,
    declaration: {
      logicalId: row.logicalSymbolId,
      symbolId: declaration.symbolId,
      location: {
        filePath: location.filePath,
        line: location.line,
        column: location.column,
        endLine: location.endLine ?? location.line,
        endColumn: location.endColumn ?? location.column,
      },
      kind: declaration.kind,
      form,
      occurrenceForm: form,
    },
  }
}

/**
 * Normalizes a public binding's absent target.
 * @param binding - Public binding row.
 * @returns Normalized binding row.
 */
export function normalizePublicBinding(binding: PublicBinding): PublicBinding {
  return { ...binding, targetId: binding.targetId ?? undefined }
}

/**
 * Normalizes a lexical binding's absent target.
 * @param binding - Local binding row.
 * @returns Normalized binding row.
 */
export function normalizeLocalBinding(binding: LocalBinding): LocalBinding {
  return { ...binding, targetId: binding.targetId ?? undefined }
}
