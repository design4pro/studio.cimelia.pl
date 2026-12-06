// The file name rule shared by the Design file (`<slug>.cimelia.json`) and the Share image (`<slug>.png`). Pure.

/**
 * A design name as plain ASCII for a file name: lower case, Polish letters turned into their ASCII letter, every run
 * of other characters one dash, no dash at either end. A name with no letter or digit gives "design".
 */
export function fileSlug(name: string): string {
  const ascii = name
    .toLowerCase()
    // ł does not split into a letter and a mark; the other Polish letters (ą ć ę ń ó ś ź ż) do.
    .replace(/ł/g, "l")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "");
  const slug = ascii.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug === "" ? "design" : slug;
}
