"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { lockStore, UserError } from "@/lib/orders";
import { assertStoreStock, notifySourceSale } from "@/lib/storeStock";

type State = { error?: string; ok?: string } | undefined;

/** Quick sale by the pen warehouse login (itemKind "pen"): takes units out of Pure Peptide stock and tells admin at once. No order, no money. */
export async function quickSell(_: State, form: FormData): Promise<State> {
  const user = await currentUser();
  if (!user || user.itemKind !== "pen") return { error: "Not allowed." };
  const source = await db.store.findFirst({ where: { name: { contains: "Pure Peptide", mode: "insensitive" } }, select: { id: true } });
  if (!source) return { error: "Stock source not found." };
  const src = source.id;
  const store = { name: "Ashton" };
  const wanted = [...form.entries()]
    .map(([k, v]) => [k, parseInt(String(v), 10)] as const)
    .filter(([k, q]) => k.startsWith("q_") && q > 0)
    .map(([k, q]) => ({ productId: k.slice(2), qty: q }));
  if (!wanted.length) return { error: "Enter a quantity for at least one product." };
  try {
    await db.$transaction(async (tx) => {
      await lockStore(tx, src);
      const products = await tx.product.findMany({ where: { id: { in: wanted.map((w) => w.productId) }, active: true }, select: { id: true, name: true, strength: true } });
      const items = wanted.map((w) => ({ ...w, product: products.find((p) => p.id === w.productId)! }));
      if (items.some((i) => !i.product)) throw new UserError("Unknown product.");
      await assertStoreStock(tx, src, items, (m) => new UserError(m));
      await tx.storeStockMovement.createMany({
        data: items.map((i) => ({ storeId: src, productId: i.productId, type: "ADJUST" as const, onHandDelta: -i.qty, memo: `Used for RegenX sale by ${store.name}`, createdById: user.id })),
      });
      await notifySourceSale(tx, store, src, null, items);
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: "Sale recorded. Admin has been told." };
}
