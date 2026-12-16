"use server";

import { revalidatePath } from "next/cache";
import { currentUser, requireRole } from "@/lib/auth";
import { UserError } from "@/lib/orders";
import { kindOf, receiveAtWarehouse, createWarehouseSale, markSaleRestocked, markLineRestocked, confirmWarehouseSale, cancelWarehouseSale } from "@/lib/warehouse";

type State = { error?: string; ok?: string } | undefined;

async function penUser() {
  const u = await currentUser();
  if (!u || u.itemKind !== "pen") throw new UserError("Not allowed.");
  return u;
}
const run = async (fn: () => Promise<unknown>, ok: string): Promise<State> => {
  try {
    await fn();
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok };
};
const qtys = (form: FormData) =>
  [...form.entries()].filter(([k]) => k.startsWith("q_")).map(([k, v]) => ({ productId: k.slice(2), qty: Math.trunc(Number(v)) || 0 }));

export async function receiveGoods(id: string, _: State, form: FormData): Promise<State> {
  return run(async () => {
    const u = await penUser();
    await receiveAtWarehouse(id, Object.fromEntries(qtys(form).map((q) => [q.productId, q.qty])), u, kindOf(u));
  }, "Received.");
}

/** Called after the Wise transfer: takes the units out and tells admin. */
export async function reportSale(items: { storeId: string; productId: string; qty: number }[]): Promise<State> {
  return run(async () => createWarehouseSale(items, await penUser()), "Sent. Admin has been told.");
}

export async function confirmSale(id: string): Promise<State> {
  return run(async () => confirmWarehouseSale(id, await requireRole("ADMIN")), "Confirmed.");
}
export async function cancelSale(id: string): Promise<State> {
  return run(async () => cancelWarehouseSale(id, await requireRole("ADMIN")), "Cancelled, units returned.");
}

export async function goodsReplaced(id: string): Promise<State> {
  return run(async () => markSaleRestocked(id, await penUser()), "Marked as replaced.");
}

export async function lineReplaced(storeId: string, productId: string): Promise<State> {
  return run(async () => markLineRestocked(storeId, productId, await penUser()), "Marked as replaced.");
}
