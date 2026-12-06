import type { ColorFamily, Currency, Finish, Shape, Unit } from "~/lib/domain";
import { CURRENCIES } from "~/lib/domain";

/** Product data read from a shop page. Every field is optional; the user reviews it before saving. */
export interface ImportedProduct {
  name: string | null;
  brand: string | null;
  series: string | null;
  manufacturerCode: string | null;
  sku: string | null;
  sizeLabel: string | null;
  sizeMm: number | null;
  holeMm: number | null;
  shape: Shape | null;
  material: string | null;
  colorName: string | null;
  colorFamily: ColorFamily | null;
  finish: Finish | null;
  unit: Unit | null;
  packageSize: number | null;
  price: number | null;
  currency: Currency | null;
  supplier: string | null;
  sourceUrl: string;
  imageUrl: string | null;
  /** Breadcrumb names, most specific last; used to suggest a category. */
  categoryPath: string[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(text: string) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}
const clean = (html: string) =>
  decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

function parseNumber(text: string | null | undefined) {
  if (!text) return null;
  const m = text.replace(",", ".").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function metaContent(html: string, key: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content).trim() : null;
}

type Json = Record<string, unknown>;
function jsonLdNodes(html: string): Json[] {
  const nodes: Json[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim()) as unknown;
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const node = stack.shift();
        if (!node || typeof node !== "object") continue;
        const obj = node as Json;
        nodes.push(obj);
        if (Array.isArray(obj["@graph"])) stack.push(...(obj["@graph"] as unknown[]));
      }
    } catch {
      // Ignore malformed blocks.
    }
  }
  return nodes;
}
const isType = (node: Json, type: string) =>
  node["@type"] === type || (Array.isArray(node["@type"]) && (node["@type"] as unknown[]).includes(type));
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** IdoSell shops (royal-stone.pl and many other PL shops) render specs as a "dictionary". */
function dictionaryAttributes(html: string) {
  const attrs = new Map<string, string[]>();
  for (const m of html.matchAll(
    /dictionary__name_txt"[^>]*>([\s\S]*?)<\/span>([\s\S]*?)(?=dictionary__name_txt|<\/section>|id="product_questions_list"|$)/g,
  )) {
    const name = clean(m[1]).toLowerCase();
    const values = [...m[2].matchAll(/dictionary__value_txt"[^>]*>([\s\S]*?)<\/span>/g)].map((v) => clean(v[1]));
    if (name && values.length && !attrs.has(name)) attrs.set(name, values);
  }
  // Generic fallback: two-column spec tables (<th>/<td> or <td>/<td>).
  for (const m of html.matchAll(/<tr[^>]*>\s*<t[hd][^>]*>([\s\S]*?)<\/t[hd]>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi)) {
    const name = clean(m[1]).replace(/:$/, "").toLowerCase();
    if (name && name.length < 40 && !attrs.has(name)) attrs.set(name, [clean(m[2])]);
  }
  return attrs;
}
function attr(attrs: Map<string, string[]>, ...names: string[]) {
  for (const n of names) {
    const v = attrs.get(n);
    if (v?.[0]) return v[0];
  }
  return null;
}

const SHAPE_WORDS: [RegExp, Shape][] = [
  [/\b(round|kula|okrągł\w*|seed)\b/i, "round"],
  [/\b(cube|kostk\w*|square)\b/i, "cube"],
  [/\b(treasure|aiko|delica|cylinder|cylind\w*)\b/i, "cylinder"],
  [/\b(bugle|rurk\w*)\b/i, "bugle"],
  [/\b(drop|krop\w*)\b/i, "drop"],
  [/\b(triangle|trójkąt\w*)\b/i, "triangle"],
  [/\b(hex\w*|heksagon\w*)\b/i, "hex"],
  [/\bmagatama\b/i, "magatama"],
  [/\b(peanut|orzesz\w*)\b/i, "peanut"],
  [/\bbicone\b/i, "bicone"],
  [/\b(rondel\w*)\b/i, "rondelle"],
];
export function detectShape(...texts: (string | null)[]): Shape | null {
  for (const text of texts) {
    if (!text) continue;
    for (const [re, shape] of SHAPE_WORDS) if (re.test(text)) return shape;
  }
  return null;
}

// Order matters: more specific finishes first.
const FINISH_WORDS: [RegExp, Finish][] = [
  [/permanent|perma\s*finish|pf\b/i, "permanent-finish"],
  [/silver[- ]?lined|srebrzon/i, "silver-lined"],
  [/gold[- ]?lined|złocon/i, "gold-lined"],
  [/gilt[- ]?lined/i, "gilt-lined"],
  [/colou?r[- ]?lined/i, "color-lined"],
  [/inside[- ]?colou?r/i, "inside-color"],
  [/galvani[sz]ed|galwaniz/i, "galvanized"],
  [/metallic|metaliczn/i, "metallic"],
  [/\bceylon\b/i, "ceylon"],
  [/\b(ab|aurora borealis)\b/i, "ab"],
  [/rainbow|tęczow/i, "rainbow"],
  [/lustere?d?|luster|perłow/i, "luster"],
  [/frosted|szronion/i, "frosted"],
  [/matte?\b|matow/i, "matte"],
  [/opaque|nieprzezroczyst/i, "opaque"],
  [/transparent|transparentn|przezroczyst/i, "transparent"],
];
export function detectFinish(...texts: (string | null)[]): Finish | null {
  for (const text of texts) {
    if (!text) continue;
    for (const [re, finish] of FINISH_WORDS) if (re.test(text)) return finish;
  }
  return null;
}

const COLOR_WORDS: [RegExp, ColorFamily][] = [
  [/granat|navy|cobalt|kobalt|sapphire|szafir|niebiesk|blue|capri|aqua(?!marine)|montana|indigo/i, "blue"],
  [/turquoise|turkus|teal|morsk|aquamarine|akwamaryn/i, "teal"],
  [/czerwon|red\b|ruby|rubin|siam|garnet|granat\b(?!ow)|cherry|wiśn/i, "red"],
  [/różow|pink|rose|fuchsia|fuksj|magenta/i, "pink"],
  [/fiolet|purple|violet|amethyst|ametyst|lilac|lila|plum|śliw|lavender|lawend/i, "purple"],
  [/zielon|green|emerald|szmaragd|peridot|olive|oliw|jade|jadeit|mint|miętow/i, "green"],
  [/żółt|yellow|lemon|cytryn|jonquil/i, "yellow"],
  [/pomarańcz|orange|topaz|amber|bursztyn|hyacinth/i, "orange"],
  [/beż|beige|cream|kremow|ivory|ecru|champagne|szampan/i, "beige"],
  [/brąz|brown|chocolate|czekolad|coffee|kaw|smoky topaz/i, "brown"],
  [/bronze|copper|miedzian|rose gold/i, "bronze"],
  [/złot|gold/i, "gold"],
  [/srebr|silver|platinum|platyn/i, "silver"],
  [/szar|gr[ae]y|hematite|hematyt|black diamond|gunmetal/i, "gray"],
  [/czarn|black|jet\b/i, "black"],
  [/biał|white|alabaster|chalk/i, "white"],
  [/crystal|kryształ|bezbarw|clear/i, "clear"],
  [/mix|multi|rainbow mix|wielokolor/i, "multi"],
];
export function detectColorFamily(...texts: (string | null)[]): ColorFamily | null {
  for (const text of texts) {
    if (!text) continue;
    for (const [re, family] of COLOR_WORDS) if (re.test(text)) return family;
  }
  return null;
}

/** "10 gramów", "[10g]", "5 g", "100 szt.", "50 m", "1 szpula". */
export function parsePackage(...texts: (string | null)[]): { size: number; unit: Unit } | null {
  for (const text of texts) {
    if (!text) continue;
    const m = text.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(g|gr|gram\w*|szt\.?|pcs|sztuk\w*|m|mb|metr\w*|szpul\w*|spool)\b/i);
    if (!m) continue;
    const unitWord = m[2].toLowerCase();
    const unit: Unit = unitWord.startsWith("g")
      ? "g"
      : unitWord.startsWith("szt") || unitWord === "pcs"
        ? "pcs"
        : unitWord.startsWith("szpul") || unitWord === "spool"
          ? "spool"
          : "m";
    return { size: Number(m[1]), unit };
  }
  return null;
}

const KNOWN_BRANDS = [
  "Toho",
  "Miyuki",
  "Preciosa",
  "Swarovski",
  "Matubo",
  "Czech",
  "Superduo",
  "Nymo",
  "KO",
  "FireLine",
  "S-Lon",
  "Griffin",
];

/** "Toho Round 8/0 Transparent Cobalt [10g]" → color "Transparent Cobalt". */
function colorFromName(name: string, parts: { brand?: string | null; series?: string | null; sizeLabel?: string | null }) {
  let rest = name.replace(/\[[^\]]*\]|\([^)]*\)/g, " ");
  if (parts.sizeLabel) {
    const idx = rest.indexOf(parts.sizeLabel);
    if (idx >= 0) rest = rest.slice(idx + parts.sizeLabel.length);
  } else {
    for (const word of [parts.brand, parts.series]) {
      if (word) rest = rest.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ");
    }
  }
  rest = rest
    .replace(/\b\d+(?:[.,]\d+)?\s*(mm|g|gr|szt\.?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return rest.replace(/^[-–—,:\s]+|[-–—,:\s]+$/g, "") || null;
}

/** Lower case, letters and digits only, so "Royal-Stone", "royal-stone.pl" and "RoyalStone" compare equal. */
const siteKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/^(?:https?:\/\/)?(?:www\.)?/, "")
    .replace(/\.[a-z]{2,}(?:\.[a-z]{2,})?\/?$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * True when the page is a shop's "product not found" page rather than a product, so the import must not
 * turn it into a product. Shops often answer a removed product with a redirect to such a page and HTTP 200
 * (royal-stone.pl: /pl/noproduct.html, titled just "Royal-Stone"). Two generic signs:
 * - a whole segment of the final URL's path names it: "noproduct", "no-product", "no_product", optionally
 *   with ".htm(l)" (not "/casino-products/" or "/mono-product-x.html");
 * - the parsed name is only the site's name (og:site_name, the JSON-LD Organization or WebSite name, the host).
 */
export function isNoProductPage(html: string, finalUrl: string, name: string | null): boolean {
  let url: URL | null = null;
  try {
    url = new URL(finalUrl);
  } catch {
    // Keep going with the name rule.
  }
  if (url && /(?:^|\/)no[-_]?product(?:\.html?)?(?:\/|$)/i.test(url.pathname)) return true;
  if (!name) return false;
  const key = siteKey(name);
  if (!key) return false;
  const siteNames = [
    metaContent(html, "og:site_name"),
    metaContent(html, "application-name"),
    ...jsonLdNodes(html)
      .filter((n) => isType(n, "Organization") || isType(n, "WebSite") || isType(n, "Store"))
      .map((n) => str(n.name)),
    url?.hostname ?? null,
  ];
  return siteNames.some((site) => site != null && siteKey(site) === key);
}

export function parseProductPage(html: string, sourceUrl: string): ImportedProduct {
  const ld = jsonLdNodes(html);
  const product = ld.find((n) => isType(n, "Product")) ?? null;
  const breadcrumbs = ld.find((n) => isType(n, "BreadcrumbList"));
  const attrs = dictionaryAttributes(html);

  const offersRaw = product?.offers;
  const offer = (Array.isArray(offersRaw) ? offersRaw[0] : offersRaw) as Json | undefined;
  const brandRaw = product?.brand;
  const brandName =
    str(typeof brandRaw === "object" && brandRaw ? (brandRaw as Json).name : brandRaw) ??
    str(attr(attrs, "producent", "marka", "brand", "manufacturer"));

  const name =
    str(product?.name) ?? metaContent(html, "og:title") ?? clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") ?? null;

  const categoryPath = Array.isArray(breadcrumbs?.itemListElement)
    ? (breadcrumbs!.itemListElement as Json[])
        .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
        .map((e) => str(e.name) ?? str((e.item as Json | undefined)?.name))
        .filter((v): v is string => !!v)
    : [];

  const brand = brandName
    ? (KNOWN_BRANDS.find((b) => b.toLowerCase() === brandName.toLowerCase()) ?? brandName)
    : (KNOWN_BRANDS.find((b) => name && new RegExp(`\\b${b}\\b`, "i").test(name)) ?? null);

  const sizeLabel = name?.match(/\b(\d{1,2}\/0)\b/)?.[1] ?? attr(attrs, "rozmiar")?.match(/\b(\d{1,2}\/0)\b/)?.[1] ?? null;

  // Series: the word after the brand in the name ("Toho Round 8/0" → "Round").
  let series: string | null = null;
  if (brand && name) {
    const m = name.match(new RegExp(`\\b${brand}\\s+([A-Za-zÀ-ž-]+)`, "i"));
    if (m && !/^\d/.test(m[1])) series = m[1];
  }
  series ??= categoryPath.find((c) => brand && c.toLowerCase().startsWith(brand.toLowerCase() + " "))?.slice(brand!.length + 1) ?? null;

  const sizeText = attr(attrs, "rozmiar", "size", "wielkość", "średnica");
  const pack = parsePackage(attr(attrs, "opakowanie", "waga", "ilość w opakowaniu", "package", "weight"), name);
  const finishText = attr(attrs, "typ wykończenia", "wykończenie", "finish", "powłoka");
  const colorText = attr(attrs, "kolor", "color", "colour");
  const colorName = name ? colorFromName(name, { brand, series, sizeLabel }) : null;

  const price = parseNumber(str(offer?.price) ?? metaContent(html, "product:price:amount"));
  const currencyRaw = (str(offer?.priceCurrency) ?? metaContent(html, "product:price:currency"))?.toUpperCase();
  const currency = currencyRaw && (CURRENCIES as readonly string[]).includes(currencyRaw) ? (currencyRaw as Currency) : null;

  const imageRaw = product?.image;
  const image =
    str(Array.isArray(imageRaw) ? imageRaw[0] : typeof imageRaw === "object" && imageRaw ? (imageRaw as Json).url : imageRaw) ??
    metaContent(html, "og:image");
  let imageUrl: string | null = null;
  try {
    imageUrl = image ? new URL(image, sourceUrl).toString() : null;
  } catch {
    imageUrl = null;
  }

  let supplier: string | null = null;
  try {
    supplier = new URL(sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    supplier = null;
  }

  const mpn = str(product?.mpn) ?? str(product?.productID)?.replace(/^mpn:/, "") ?? null;
  return {
    name,
    brand: brand ? (brand.toUpperCase() === "TOHO" ? "TOHO" : brand) : null,
    series,
    manufacturerCode: attr(attrs, "kod produktu", "kod producenta", "symbol", "product code", "mpn") ?? (mpn || null),
    sku: str(product?.sku),
    sizeLabel,
    sizeMm: parseNumber(sizeText?.match(/[\d.,]+\s*mm/i)?.[0] ?? null),
    holeMm: parseNumber(attr(attrs, "średnica otworu", "otwór", "hole", "hole size")),
    shape: detectShape(attr(attrs, "kształt", "shape"), series, name),
    material: attr(attrs, "materiał", "material"),
    colorName,
    colorFamily: detectColorFamily(colorText, colorName),
    finish: detectFinish(finishText, colorName),
    unit: pack?.unit ?? null,
    packageSize: pack?.size ?? null,
    price,
    currency,
    supplier,
    sourceUrl,
    imageUrl,
    categoryPath,
  };
}
