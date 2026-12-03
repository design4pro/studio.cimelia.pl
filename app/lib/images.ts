// Client-safe image limits, shared by the upload UI and app/server/images.ts.

/** Largest photo the app stores. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** The same cap in whole megabytes, for messages. */
export const MAX_IMAGE_MB = Math.floor(MAX_IMAGE_BYTES / (1024 * 1024));

/** True when the browser should not even send this file: the server would refuse it. */
export const isImageTooLarge = (file: File) => file.size > MAX_IMAGE_BYTES;
