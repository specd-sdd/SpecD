export const RelationType = {
  Imports: 'IMPORTS',
  Defines: 'DEFINES',
  Calls: 'CALLS',
  Constructs: 'CONSTRUCTS',
  UsesType: 'USES_TYPE',
  Returns: 'RETURNS',
  Throws: 'THROWS',
  Exports: 'EXPORTS',
  DependsOn: 'DEPENDS_ON',
  CoversFile: 'COVERS_FILE',
  CoversSymbol: 'COVERS_SYMBOL',
  Extends: 'EXTENDS',
  Implements: 'IMPLEMENTS',
  Overrides: 'OVERRIDES',
} as const

/**
 * Union type of all valid relation type string literals.
 */
export type RelationType = (typeof RelationType)[keyof typeof RelationType]

/**
 * Canonical immutable set of symbol-to-symbol dependency relation types.
 * Shared across hotspots, storage endpoint validation, and incremental closure.
 */
export const SYMBOL_DEPENDENCY_RELATION_TYPES: readonly RelationType[] = Object.freeze([
  RelationType.Calls,
  RelationType.Constructs,
  RelationType.UsesType,
  RelationType.Returns,
  RelationType.Throws,
])

/**
 * Canonical immutable set of symbol dependency plus hierarchy relation types.
 * Shared across upstream, downstream, and impact traversal.
 */
export const SYMBOL_TRAVERSAL_RELATION_TYPES: readonly RelationType[] = Object.freeze([
  ...SYMBOL_DEPENDENCY_RELATION_TYPES,
  RelationType.Extends,
  RelationType.Implements,
  RelationType.Overrides,
])

const RELATION_TYPE_VALUES = new Set<string>(Object.values(RelationType))

/**
 * Checks whether a string is a valid RelationType value.
 * @param value - The string to validate.
 * @returns True if the value is a recognized relation type.
 */
export function isRelationType(value: string): value is RelationType {
  return RELATION_TYPE_VALUES.has(value)
}
