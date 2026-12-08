// The size limit of a design save, in one place: the Worker's body check for `POST /designs/:id/save` and the route's
// own bound. Pure.

/**
 * The most bytes the JSON of a save may have. A save carries every Colourway: the largest design (30 000 cells, every
 * cell locked, ten Colourways of 62 Custom colours) is about 115 KB with 40-character Polish labels, 165 KB with
 * 80-character ones and 215 KB when each character takes three bytes in UTF-8, the widest a label can be once control
 * characters and lone surrogates are stripped. The pagehide keepalive save has its own, lower limit (`MAX_SAVE_BYTES`).
 */
export const DESIGN_SAVE_MAX_BYTES = 256 * 1024;
