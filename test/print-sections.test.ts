/**
 * Print page (spec #42, ticket #44): the section toggles and the paper come from the URL. Pure module, seam B.
 * Q8: the toggles are URL search params, so a reopened link prints the same sections. Q10: A4 by default, Letter on request.
 */
import { describe, expect, it } from "vitest";
import { printSearch, printSections } from "~/lib/beading/print-sections";

const params = (query: string) => new URLSearchParams(query);

const ALL_ON = { cover: true, colour: true, symbol: true, legend: true, words: true, thread: true };

describe("printSections", () => {
  it("decision 8 and 10: with no params every section is on and the paper is A4", () => {
    expect(printSections(params(""))).toEqual({ sections: ALL_ON, paper: "a4" });
  });

  it("decision 8: `off` switches the named sections off and leaves the rest on", () => {
    const { sections } = printSections(params("off=cover,words"));
    expect(sections).toEqual({ ...ALL_ON, cover: false, words: false });
  });

  it("decision 8: `off` can name every section", () => {
    const { sections } = printSections(params("off=cover,colour,symbol,legend,words,thread"));
    expect(Object.values(sections)).toEqual([false, false, false, false, false, false]);
  });

  it("decision 8: a repeated `off` param adds up", () => {
    const { sections } = printSections(params("off=cover&off=thread"));
    expect(sections).toEqual({ ...ALL_ON, cover: false, thread: false });
  });

  it("decision 8: unknown values are ignored, and near misses of a section name do not switch it off", () => {
    // `Cover` (case), `covers` (plural), ` legend` (a space survives the comma split only as an encoded one) and an empty entry.
    const { sections } = printSections(params("off=Cover,covers,legendary,,nonsense,%20legend"));
    expect(sections).toEqual(ALL_ON);
  });

  it("decision 8: a known name beside unknown ones still counts", () => {
    expect(printSections(params("off=nonsense,legend,,")).sections).toEqual({ ...ALL_ON, legend: false });
  });

  it("decision 10: `paper=letter` gives Letter", () => {
    expect(printSections(params("paper=letter")).paper).toBe("letter");
  });

  it("decision 10: `paper=a4` gives A4", () => {
    expect(printSections(params("paper=a4")).paper).toBe("a4");
  });

  it("decision 10: an unknown paper falls back to A4, and so do near misses of `letter`", () => {
    for (const value of ["", "legal", "Letter", "LETTER", "letters", " letter"]) {
      expect(printSections(params(`paper=${encodeURIComponent(value)}`)).paper, value).toBe("a4");
    }
  });

  it("decision 8: params that are not ours change nothing", () => {
    expect(printSections(params("utm_source=x&cover=0&sections=none"))).toEqual({ sections: ALL_ON, paper: "a4" });
  });
});

describe("printSearch", () => {
  it("decision 8: switching a section off adds it to `off`, switching it on again takes it out and drops an empty `off`", () => {
    const off = printSearch(params(""), { section: "words", on: false });
    expect(off.toString()).toBe("off=words");
    expect(printSections(off).sections.words).toBe(false);

    const back = printSearch(off, { section: "words", on: true });
    expect(back.toString()).toBe("");
  });

  it("decision 8: it keeps the other sections' state and the paper, and writes sections in one fixed order", () => {
    const start = params("paper=letter&off=thread");
    const next = printSearch(start, { section: "cover", on: false });
    expect(printSections(next)).toEqual({ sections: { ...ALL_ON, cover: false, thread: false }, paper: "letter" });
    expect(next.get("off")).toBe("cover,thread");
  });

  it("decision 8: it does not touch the input", () => {
    const start = params("off=words");
    printSearch(start, { section: "cover", on: false });
    expect(start.toString()).toBe("off=words");
  });

  it("decision 10: Letter is written as `paper=letter`, and A4 (the default) leaves no `paper` param", () => {
    const letter = printSearch(params(""), { paper: "letter" });
    expect(letter.toString()).toBe("paper=letter");
    expect(printSearch(letter, { paper: "a4" }).toString()).toBe("");
  });

  it("decision 8: other params in the URL stay", () => {
    expect(printSearch(params("x=1"), { section: "legend", on: false }).toString()).toBe("x=1&off=legend");
  });

  it("story 37: a picked Colourway is written as `colorway=<name>`, the unnamed one as an empty one, other params staying", () => {
    const gold = printSearch(params("paper=letter&off=words"), { colorway: "Gold & black" });
    expect(gold.get("colorway")).toBe("Gold & black");
    expect(gold.toString()).toBe("paper=letter&off=words&colorway=Gold+%26+black");
    expect(printSearch(gold, { colorway: null }).toString()).toBe("paper=letter&off=words&colorway=");
    expect(printSearch(gold, { section: "words", on: true }).get("colorway")).toBe("Gold & black");
  });
});
