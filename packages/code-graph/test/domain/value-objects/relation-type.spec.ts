import { describe, it, expect } from 'vitest'
import {
  RelationType,
  SYMBOL_DEPENDENCY_RELATION_TYPES,
  SYMBOL_TRAVERSAL_RELATION_TYPES,
  isRelationType,
} from '../../../src/domain/value-objects/relation-type.js'

describe('RelationType', () => {
  it('defines all expected members', () => {
    expect(RelationType.Imports).toBe('IMPORTS')
    expect(RelationType.Defines).toBe('DEFINES')
    expect(RelationType.Calls).toBe('CALLS')
    expect(RelationType.Constructs).toBe('CONSTRUCTS')
    expect(RelationType.UsesType).toBe('USES_TYPE')
    expect(RelationType.Returns).toBe('RETURNS')
    expect(RelationType.Throws).toBe('THROWS')
    expect(RelationType.Exports).toBe('EXPORTS')
    expect(RelationType.DependsOn).toBe('DEPENDS_ON')
    expect(RelationType.CoversFile).toBe('COVERS_FILE')
    expect(RelationType.CoversSymbol).toBe('COVERS_SYMBOL')
    expect(RelationType.Extends).toBe('EXTENDS')
    expect(RelationType.Implements).toBe('IMPLEMENTS')
    expect(RelationType.Overrides).toBe('OVERRIDES')
  })

  it('exports frozen SYMBOL_DEPENDENCY_RELATION_TYPES', () => {
    expect(SYMBOL_DEPENDENCY_RELATION_TYPES).toEqual([
      RelationType.Calls,
      RelationType.Constructs,
      RelationType.UsesType,
      RelationType.Returns,
      RelationType.Throws,
    ])
    expect(Object.isFrozen(SYMBOL_DEPENDENCY_RELATION_TYPES)).toBe(true)
  })

  it('exports frozen SYMBOL_TRAVERSAL_RELATION_TYPES appending hierarchy relations', () => {
    expect(SYMBOL_TRAVERSAL_RELATION_TYPES).toEqual([
      ...SYMBOL_DEPENDENCY_RELATION_TYPES,
      RelationType.Extends,
      RelationType.Implements,
      RelationType.Overrides,
    ])
    expect(Object.isFrozen(SYMBOL_TRAVERSAL_RELATION_TYPES)).toBe(true)
  })

  it('isRelationType returns true for valid types', () => {
    expect(isRelationType('IMPORTS')).toBe(true)
    expect(isRelationType('CALLS')).toBe(true)
    expect(isRelationType('CONSTRUCTS')).toBe(true)
    expect(isRelationType('USES_TYPE')).toBe(true)
    expect(isRelationType('RETURNS')).toBe(true)
    expect(isRelationType('THROWS')).toBe(true)
    expect(isRelationType('EXTENDS')).toBe(true)
    expect(isRelationType('IMPLEMENTS')).toBe(true)
    expect(isRelationType('OVERRIDES')).toBe(true)
  })

  it('isRelationType returns false for invalid types', () => {
    expect(isRelationType('REFERENCES')).toBe(false)
    expect(isRelationType('')).toBe(false)
  })
})
