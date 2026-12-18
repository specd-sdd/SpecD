import { type SgNode } from '@ast-grep/napi'

/**
 * Internal pair storing an AST node alongside its pre-order DFS visit index.
 */
interface OrderedNode {
  readonly node: SgNode
  readonly order: number
}

const EMPTY_NODES: readonly SgNode[] = []

/**
 * Pre-bucketed single-pass AST index mapping syntax node `kind` strings to
 * matching `SgNode` instances in deterministic pre-order DFS order.
 */
export interface AstKindIndex {
  /**
   * Returns all indexed nodes matching `kind` in pre-order DFS order.
   *
   * @param kind - Syntax node kind string.
   * @returns Readonly array of matching nodes (empty when absent).
   */
  get(kind: string): readonly SgNode[]

  /**
   * Returns all indexed nodes matching any kind in `kinds`, merged in exact
   * pre-order DFS order without re-traversing the AST.
   *
   * @param kinds - Set of syntax node kinds to collect.
   * @returns Newly allocated array of matching nodes in pre-order DFS order.
   */
  getMany(kinds: ReadonlySet<string>): SgNode[]
}

/**
 * Walks the AST rooted at `root` exactly ONCE in pre-order DFS order, bucketing
 * every node whose `String(node.kind())` belongs to `interestedKinds`.
 *
 * Replaces multiple `collectByKind(root, ...)` passes over the same parsed tree,
 * cutting `@ast-grep/napi` `children()` / `kind()` crossings by an order of magnitude
 * while preserving identical pre-order DFS ordering.
 *
 * @param root - Root `SgNode` of the parsed file.
 * @param interestedKinds - Complete set of syntax kinds required by all extractors.
 * @returns An {@link AstKindIndex} supporting O(1) single-kind and pre-order multi-kind queries.
 */
export function buildAstKindIndex(
  root: SgNode,
  interestedKinds: ReadonlySet<string>,
): AstKindIndex {
  const orderedBuckets = new Map<string, OrderedNode[]>()
  const plainBuckets = new Map<string, SgNode[]>()
  let nextOrder = 0

  const stack: SgNode[] = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    const kind = String(node.kind())
    if (interestedKinds.has(kind)) {
      const order = nextOrder++
      let ordered = orderedBuckets.get(kind)
      let plain = plainBuckets.get(kind)
      if (ordered === undefined || plain === undefined) {
        ordered = []
        plain = []
        orderedBuckets.set(kind, ordered)
        plainBuckets.set(kind, plain)
      }
      ordered.push({ node, order })
      plain.push(node)
    }
    const children = node.children()
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]!)
    }
  }

  return {
    get(kind: string): readonly SgNode[] {
      return plainBuckets.get(kind) ?? EMPTY_NODES
    },
    getMany(kinds: ReadonlySet<string>): SgNode[] {
      if (kinds.size === 0) return []
      if (kinds.size === 1) {
        for (const only of kinds) {
          return [...(plainBuckets.get(only) ?? EMPTY_NODES)]
        }
      }
      const merged: OrderedNode[] = []
      for (const kind of kinds) {
        const bucket = orderedBuckets.get(kind)
        if (bucket !== undefined) {
          for (let i = 0; i < bucket.length; i++) {
            merged.push(bucket[i]!)
          }
        }
      }
      if (merged.length <= 1) {
        return merged.length === 1 ? [merged[0]!.node] : []
      }
      merged.sort((a, b) => a.order - b.order)
      const out = new Array<SgNode>(merged.length)
      for (let i = 0; i < merged.length; i++) {
        out[i] = merged[i]!.node
      }
      return out
    },
  }
}

/**
 * Performs a short-circuiting pre-order DFS check for any node in `root` (including
 * `root` itself) whose `String(node.kind())` is in `kinds`.
 *
 * Returns `true` immediately upon encountering the first match instead of scanning
 * the entire subtree.
 *
 * @param root - Root `SgNode` of the subtree to search.
 * @param kinds - Target syntax node kinds.
 * @returns `true` if any matching node exists in the subtree, `false` otherwise.
 */
export function hasDescendantOfKind(root: SgNode, kinds: ReadonlySet<string>): boolean {
  const stack: SgNode[] = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    if (kinds.has(String(node.kind()))) {
      return true
    }
    const children = node.children()
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]!)
    }
  }
  return false
}
