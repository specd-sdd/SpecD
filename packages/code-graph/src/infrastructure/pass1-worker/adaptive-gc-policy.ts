/**
 * Accumulated source byte threshold before triggering an adaptive GC + event-loop yield
 * inside a recyclable Pass 1 worker child process.
 */
export const ADAPTIVE_GC_BYTES_THRESHOLD = 128 * 1024

/**
 * Single-file byte threshold above which a recyclable Pass 1 worker child process
 * immediately triggers GC + event-loop yield after closing the parser scope.
 */
export const LARGE_FILE_GC_BYTES_THRESHOLD = 32 * 1024

/**
 * Determines whether a recyclable Pass 1 worker should trigger `global.gc()` and
 * yield to the event loop after closing the current file's parser scope.
 *
 * @param bytesSinceLastGc - Total source bytes analyzed since the previous GC (including current file).
 * @param fileBytes - UTF-8 byte length of the current file.
 * @returns `true` when either the accumulated or single-file threshold is met.
 */
export function shouldTriggerAdaptiveGc(bytesSinceLastGc: number, fileBytes: number): boolean {
  return (
    bytesSinceLastGc >= ADAPTIVE_GC_BYTES_THRESHOLD || fileBytes >= LARGE_FILE_GC_BYTES_THRESHOLD
  )
}
