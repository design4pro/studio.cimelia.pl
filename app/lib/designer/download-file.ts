// Starts a browser download of a same-origin URL whose response is an attachment (`Content-Disposition`). Browser only.

/**
 * Clicks a throwaway link with the `download` attribute, so the page stays where it is (no navigation, so no
 * "leave this page?" guard). The file name comes from the response's `Content-Disposition`, not from the link.
 */
export function downloadFrom(href: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
