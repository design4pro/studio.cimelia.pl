import { describe, expect, it } from "vitest";
import { excludeSubtree } from "~/lib/category-tree";

type Cat = { id: string; parentId: string | null };
const ids = (cats: Cat[]) => cats.map((c) => c.id).sort();

// root
//  ├─ a ── a1 ── a11
//  └─ b
// other (separate root)
const tree: Cat[] = [
  { id: "root", parentId: null },
  { id: "a", parentId: "root" },
  { id: "a1", parentId: "a" },
  { id: "a11", parentId: "a1" },
  { id: "b", parentId: "root" },
  { id: "other", parentId: null },
];

describe("excludeSubtree", () => {
  it("removes the category itself, its children and its grandchildren", () => {
    expect(ids(excludeSubtree(tree, "a"))).toEqual(["b", "other", "root"]);
  });

  it("keeps siblings and ancestors", () => {
    expect(ids(excludeSubtree(tree, "a1"))).toEqual(["a", "b", "other", "root"]);
  });

  it("removes only the leaf when the category has no children", () => {
    expect(ids(excludeSubtree(tree, "b"))).toEqual(["a", "a1", "a11", "other", "root"]);
  });

  it("returns every category when the root id is unknown", () => {
    expect(ids(excludeSubtree(tree, "missing"))).toEqual(ids(tree));
  });

  it("does not mutate its input", () => {
    const copy = tree.map((c) => ({ ...c }));
    excludeSubtree(tree, "a");
    expect(tree).toEqual(copy);
  });

  it("terminates on cyclic data and removes the cycle members", () => {
    const cyclic: Cat[] = [
      { id: "x", parentId: "z" },
      { id: "y", parentId: "x" },
      { id: "z", parentId: "y" },
      { id: "free", parentId: null },
    ];
    expect(ids(excludeSubtree(cyclic, "x"))).toEqual(["free"]);
  });

  it("terminates when a category is its own parent", () => {
    const selfLoop: Cat[] = [
      { id: "s", parentId: "s" },
      { id: "t", parentId: null },
    ];
    expect(ids(excludeSubtree(selfLoop, "s"))).toEqual(["t"]);
  });
});
