// Shared by test/design-materials.test.ts (seam A) and test/mcp-designs.test.ts (seam C): beads with a linked
// stock item, and designs whose grid holds exact bead counts.
import { env } from "cloudflare:workers";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";

export const db = createDb(env.DB);

export async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
export type U = Awaited<ReturnType<typeof makeUser>>;

export const loom = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 10, rows: 50, ...extra });

export type BeadSpec = {
  code: string;
  /** Default "TOHO". */
  brand?: string;
  /** Beads per gram on the bead itself (literal, so expected grams are plain arithmetic). */
  bpg?: number | null;
  /** Default "11/0". A label with no size match leaves a bead without default beads per gram. */
  sizeLabel?: string;
  unit?: "g" | "pcs";
  packageSize?: number;
  price?: number;
  /** The linked stock item; omitted = a bead with no item. */
  item?: { unit?: "g" | "pcs" | "m" | "spool" | "pack"; quantity: number; packageSize?: number; price?: number; archived?: boolean };
};

/** A catalog bead (and its linked stock item), in the shape the palette needs. */
export async function makeBead(u: Pick<U, "inv">, spec: BeadSpec) {
  const bead = await u.inv.beads.create({
    name: `Bead ${spec.code}`,
    brand: spec.brand ?? "TOHO",
    manufacturerCode: spec.code,
    sizeLabel: spec.sizeLabel ?? "11/0",
    beadsPerGram: spec.bpg === undefined ? 100 : spec.bpg,
    unit: spec.unit ?? "g",
    packageSize: spec.packageSize,
    price: spec.price,
  });
  let itemId: string | null = null;
  if (spec.item) {
    const it = await u.inv.items.create({
      name: `Stock ${spec.code}`,
      unit: spec.item.unit ?? "g",
      quantity: spec.item.quantity,
      packageSize: spec.item.packageSize,
      price: spec.item.price,
    });
    await u.inv.beads.linkItem(bead.id, it.id);
    if (spec.item.archived) await u.inv.items.setArchived(it.id, true);
    itemId = it.id;
  }
  return { bead, itemId };
}

export type Entry = { kind: "bead"; beadId: string } | { kind: "custom"; hex: string; label: string };

/** A saved design whose grid holds `counts[i]` cells of palette entry i, then empty cells. */
export async function makeDesign(u: Pick<U, "inv">, entries: Entry[], counts: number[], name = "Loom cuff") {
  const d = await u.inv.designs.create(loom({ name }));
  const cells = d.cols * d.rows;
  const grid = counts.map((n, i) => GRID_ALPHABET[i].repeat(n)).join("");
  await u.inv.designs.save(d.id, {
    revision: d.revision,
    cols: d.cols,
    rows: d.rows,
    grid: grid + ".".repeat(cells - grid.length),
    mask: null,
    palette: entries.map((e, i) => ({ ...e, symbol: SYMBOLS[i] })),
  } as never);
  return d;
}
