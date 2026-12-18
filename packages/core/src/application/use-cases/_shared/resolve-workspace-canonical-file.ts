import * as path from 'node:path'

/**
 * Resolves a raw project-relative logical file path into a canonical
 * `workspace:path` identity relative to a workspace's `codeRoot`.
 *
 * @param projectRoot - Absolute project root path
 * @param workspace - Target workspace name
 * @param codeRoot - Absolute workspace code root path
 * @param rawFile - Raw project-relative logical file path
 * @returns Canonical `workspace:relative/path` string, or `null` if the file falls outside `codeRoot`
 */
export function resolveWorkspaceCanonicalFile(
  projectRoot: string,
  workspace: string,
  codeRoot: string,
  rawFile: string,
): string | null {
  const rawAbsolute = path.resolve(projectRoot, rawFile)
  const relative = path.relative(codeRoot, rawAbsolute)
  if (
    relative.length === 0 ||
    relative === '.' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return null
  }
  return `${workspace}:${relative.split(path.sep).join('/')}`
}
