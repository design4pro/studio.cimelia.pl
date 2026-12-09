// The size limit of a design save, in one place: the Worker's body check for `POST /designs/:id/save` and the route's
// own bound. Pure.

/**
 * The most bytes the JSON of a save may have. It bounds one request, not the row the request writes. A save carries
 * every Colourway: the largest body (30 000 cells, every cell locked, ten Colourways of 62 Custom colours, each label
 * written out) is about 115 KB with 40-character Polish labels, 165 KB with 80-character ones and 215 KB when each
 * character takes three bytes in UTF-8, the widest a label can be once control characters and lone surrogates are
 * stripped. A Bead entry in the body is only its id, so it is smaller than that. The server copies the Bead's name,
 * code and brand into each stored entry, so the stored row can be larger than the body: the Design size cap
 * (`MAX_DESIGN_BYTES`, ADR 0009) bounds the row. The pagehide keepalive save has its own, lower limit (`MAX_SAVE_BYTES`).
 */
export const DESIGN_SAVE_MAX_BYTES = 256 * 1024;

/**
 * The `field` of the 413 for a Design over the Design size cap (ADR 0009), which tells it from the body-size 413 of the
 * import route (it has no `field`). Written by `designService` and read by the Design file import in the browser.
 */
export const DESIGN_SIZE_FIELD = "design";
