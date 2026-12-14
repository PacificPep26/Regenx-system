import type { Tx } from "./db";
import { isPen } from "./productKind";

export type PartKind = "pen" | "vial";
export const kindOf = (name: string): PartKind => (isPen(name) ? "pen" : "vial");

/** An order with pens/kits AND vials is shipped in two parcels. Creates the two parts (idempotent). */
export async function ensureParts(tx: Tx, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { orderId }, include: { product: { select: { name: true } } } });
  const kinds = new Set(items.map((i) => kindOf(i.product.name)));
  if (kinds.size < 2) return;
  for (const kind of kinds) await tx.orderPart.upsert({ where: { orderId_kind: { orderId, kind } }, update: {}, create: { orderId, kind } });
}

export const partProductIds = async (tx: Tx, orderId: string, kind: PartKind) =>
  (await tx.orderItem.findMany({ where: { orderId }, include: { product: { select: { name: true } } } })).filter((i) => kindOf(i.product.name) === kind).map((i) => i.productId);
