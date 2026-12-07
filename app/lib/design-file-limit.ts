// The size limit of a Design file, in one place: the Worker's body check for `POST /designs/import`, the route's own
// bound, the browser's check before it sends, and the number the "too large" message names. Pure.

/**
 * The most bytes the compact JSON of a Design file may have. The largest design (30 000 cells, 62 colours) with a
 * Polish label, brand and code at their longest is about 80 KB, because a Polish letter takes two bytes; a hand-made file
 * with the longest text everywhere is about 125 KB. 128 KiB holds both.
 */
export const DESIGN_FILE_MAX_BYTES = 128 * 1024;
/** The same limit in KB, as the "too large" message says it. */
export const DESIGN_FILE_MAX_KB = DESIGN_FILE_MAX_BYTES / 1024;
