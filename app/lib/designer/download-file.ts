// Starts a browser download. Browser only. One throwaway link serves both ways: a same-origin attachment URL and a blob.

function clickLink(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * Clicks a throwaway link with the `download` attribute, so the page stays where it is (no navigation, so no
 * "leave this page?" guard). The file name comes from the response's `Content-Disposition`, not from the link.
 */
export function downloadFrom(href: string): void {
  clickLink(href, "");
}

/** Saves `blob` as `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  clickLink(url, filename);
  // The click has started the save by now; the URL can go a little later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
