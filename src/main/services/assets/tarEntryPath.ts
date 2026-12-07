/**
 * Validates a relative archive entry path against directory traversal and drive specifiers.
 */
export function sanitizeArchiveEntryPath(entryPath: string): string {
  const normalized = entryPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '')
  if (!normalized) {
    throw new Error('Archive entry contains an empty path')
  }
  for (const part of normalized.split('/')) {
    if (!part || part === '..' || part === '.') {
      throw new Error(`Archive entry contains path traversal component: "${entryPath}"`)
    }
    if (part.includes(':')) {
      throw new Error(`Archive entry contains drive or device specifier: "${entryPath}"`)
    }
  }
  return normalized
}
