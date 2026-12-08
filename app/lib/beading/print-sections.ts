// Print page (spec #42, ticket #44): which sections print and on which paper, kept in the URL so a reopened link prints
// the same page (Q8). Pure.
//
//   /designs/:id/print                        every section, A4, the Current colourway
//   /designs/:id/print?off=words,thread       the word chart and the thread estimate left out
//   /designs/:id/print?paper=letter           Letter paper
//   /designs/:id/print?colorway=Gold          that Colourway (the loader's, spec #105); `?colorway=` the unnamed one
//
// `off` lists the sections to drop, so an absent param is the default and nothing has to be written for it. Values
// must match exactly (lower case); anything else is ignored.

/** In page order. `colour` and `symbol` are the Colour and Symbol charts (a later ticket draws them). */
export const PRINT_SECTIONS = ["cover", "colour", "symbol", "legend", "words", "thread"] as const;
export type PrintSection = (typeof PRINT_SECTIONS)[number];

export const PAPERS = ["a4", "letter"] as const;
export type Paper = (typeof PAPERS)[number];

export type PrintChoice = { sections: Record<PrintSection, boolean>; paper: Paper };

const isSection = (value: string): value is PrintSection => (PRINT_SECTIONS as readonly string[]).includes(value);

/** The sections named by `off`, as a set. */
function offSet(params: URLSearchParams): Set<PrintSection> {
  return new Set(params.getAll("off").flatMap((list) => list.split(",").filter(isSection)));
}

/** The section toggles (all on by default) and the paper (A4 by default) the URL asks for. */
export function printSections(params: URLSearchParams): PrintChoice {
  const off = offSet(params);
  const sections = Object.fromEntries(PRINT_SECTIONS.map((s) => [s, !off.has(s)])) as Record<PrintSection, boolean>;
  return { sections, paper: params.get("paper") === "letter" ? "letter" : "a4" };
}

/**
 * The search params after one change: a section switched on or off, the paper or the Colourway picked. A copy; other
 * params stay. The default sections and paper write nothing (no `off` for all-on, no `paper` for A4), so a default link
 * stays short. A picked Colourway is always written, so a reopened link prints it whichever is current by then; the
 * unnamed one is written empty.
 */
export function printSearch(
  params: URLSearchParams,
  change: { section: PrintSection; on: boolean } | { paper: Paper } | { colorway: string | null },
): URLSearchParams {
  const next = new URLSearchParams(params);
  if ("colorway" in change) {
    next.set("colorway", change.colorway ?? "");
    return next;
  }
  if ("paper" in change) {
    if (change.paper === "letter") next.set("paper", "letter");
    else next.delete("paper");
    return next;
  }
  const off = offSet(params);
  if (change.on) off.delete(change.section);
  else off.add(change.section);
  const list = PRINT_SECTIONS.filter((s) => off.has(s));
  if (list.length > 0) next.set("off", list.join(","));
  else next.delete("off");
  return next;
}
