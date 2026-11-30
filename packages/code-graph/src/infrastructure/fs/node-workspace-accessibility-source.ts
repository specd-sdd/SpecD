import { realpathSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { WorkspaceAccessibilitySource } from '../../application/ports/workspace-accessibility-source.js'

/**
 * Node.js filesystem implementation of WorkspaceAccessibilitySource.
 */
export class NodeWorkspaceAccessibilitySource extends WorkspaceAccessibilitySource {
  /**
   * Checks whether the directory exists and is accessible.
   *
   * @param directory - Absolute directory path.
   * @returns True only when directory exists and stat reports it is a directory.
   */
  async isAccessibleDirectory(directory: string): Promise<boolean> {
    try {
      return (await stat(directory)).isDirectory()
    } catch {
      return false
    }
  }

  /**
   * Resolves symbolic links via `realpathSync`, falling back to `path.resolve(targetPath)` if missing.
   *
   * @param targetPath - Path to canonicalize.
   * @returns Canonical absolute path.
   */
  override resolveCanonicalPath(targetPath: string): string {
    const abs = resolve(targetPath)
    try {
      return realpathSync(abs)
    } catch {
      return abs
    }
  }
}
