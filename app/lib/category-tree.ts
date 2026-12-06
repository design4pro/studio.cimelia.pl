type Node = { id: string; parentId: string | null };

/**
 * The categories without `rootId` and everything below it.
 * Used by the parent select of the edit form: a category can't move under itself or its own subcategories.
 * Safe on cyclic data: each category is visited once.
 */
export function excludeSubtree<T extends Node>(categories: T[], rootId: string): T[] {
  const children = new Map<string, string[]>();
  for (const c of categories) {
    if (c.parentId === null) continue;
    const siblings = children.get(c.parentId);
    if (siblings) siblings.push(c.id);
    else children.set(c.parentId, [c.id]);
  }
  const excluded = new Set<string>([rootId]);
  const stack = [rootId];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const child of children.get(id) ?? []) {
      if (excluded.has(child)) continue;
      excluded.add(child);
      stack.push(child);
    }
  }
  return categories.filter((c) => !excluded.has(c.id));
}
