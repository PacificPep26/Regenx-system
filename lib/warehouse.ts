import "server-only";
import { db, type Tx } from "./db";
import { notify } from "./notify";
import { audit } from "./audit";
import { formatUSD } from "./money";
import { WISE_FEE_CENTS, PRICE_STORE_NAME } from "./constants";
import { isPen, kindWhere } from "./productKind";
import { assertStoreStock, storeLevels } from "./storeStock";
import { lockStore, UserError } from "./orders";

type Actor = { id: string; role: string };

export type WKind = "pen" | "vial";
const WAREHOUSE_NAME: Record<WKind, [string, string]> = { pen: ["Ashton", "ashton"], vial: ["GP", "gp"] };
/** Which items a warehouse of this kind holds. */
export const inKind = (productName: string, kind: WKind) => isPen(productName) === (kind === "pen");
export const kindOf = (u: { itemKind: string | null }): WKind => { if (u.itemKind !== "pen" && u.itemKind !== "vial") throw new UserError("Not allowed."); return u.itemKind; };

/** The hidden store whose stock is what the pen (Ashton) or vial (GP) warehouse physically holds. Created on first use. */
export const warehouseStore = async (tx: Pick<Tx, "store">, kind: WKind) => {
  const sel = { id: true, name: true, slug: true } as const;
  const w = await tx.store.findFirst({ where: { isWarehouse: true, warehouseKind: kind }, select: sel });
  if (w) return w;
  const [name, slug] = WAREHOUSE_NAME[kind];
  return tx.store.create({ data: { name, slug, tier: "STARTER", requiredBalanceCents: 0, discountBps: 0, status: "PENDING", allowedRegions: ["US"], inventoryMode: true, isWarehouse: true, warehouseKind: kind }, select: sel });
};

/** Products of this kind physically in the warehouse, with units on hand. */
export async function warehouseHeld(kind: WKind) {
  const w = await warehouseStore(db, kind);
  const ps = await db.product.findMany({ where: { active: true, ...kindWhere(kind) }, orderBy: [{ name: "asc" }, { strength: "asc" }], select: { id: true, name: true, strength: true } });
  const lv = await storeLevels(db, w.id, ps.map((p) => p.id));
  return ps.map((p) => ({ ...p, qty: lv.get(p.id)?.available ?? 0 })).filter((p) => p.qty > 0);
}

/** Wholesale unit price the warehouse pays: catalog price less the price store's discount. */
export async function wholesalePrices(tx: Pick<Tx, "store" | "product">, productIds: string[], storeId?: string) {
  const ref = storeId ? await tx.store.findUnique({ where: { id: storeId }, select: { discountBps: true } }) : await tx.store.findFirst({ where: { name: { contains: PRICE_STORE_NAME, mode: "insensitive" }, isWarehouse: false }, select: { discountBps: true } });
  const bps = ref?.discountBps ?? 0;
  const ps = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, basePriceCents: true } });
  return new Map(ps.map((p) => [p.id, Math.round((p.basePriceCents * (10000 - bps)) / 10000)]));
}

/** Inventory purchases of partner stores that include items of this kind the warehouse has not counted in yet. */
export async function incomingForWarehouse(kind: WKind) {
  const orders = await db.inventoryOrder.findMany({
    where: { status: "RECEIVED", store: { isWarehouse: false } },
    orderBy: { receivedAt: "desc" },
    include: { items: { include: { product: { select: { id: true, name: true, strength: true } } } } },
  });
  const done = new Set((await db.warehouseReceipt.findMany({ where: { kind, inventoryOrderId: { in: orders.map((o) => o.id) } }, select: { inventoryOrderId: true } })).map((r) => r.inventoryOrderId));
  return orders
    .filter((o) => !done.has(o.id))
    .map((o) => ({ id: o.id, number: o.number, at: o.receivedAt ?? o.createdAt, items: o.items.filter((i) => inKind(i.product.name, kind)) }))
    .filter((o) => o.items.length);
}

/** The warehouse counted what arrived: its stock goes up by the counted units; a different count than ordered tells admin. */
export function receiveAtWarehouse(inventoryOrderId: string, counted: Record<string, number>, actor: Actor, kind: WKind) {
  return db.$transaction(async (tx) => {
    const w = await warehouseStore(tx, kind);
    await lockStore(tx, w.id);
    const o = await tx.inventoryOrder.findUniqueOrThrow({ where: { id: inventoryOrderId }, include: { items: { include: { product: true } }, store: true } });
    if (await tx.warehouseReceipt.findUnique({ where: { inventoryOrderId_kind: { inventoryOrderId, kind } } })) throw new UserError("Already received.");
    const lines = o.items.filter((i) => inKind(i.product.name, kind));
    if (!lines.length) throw new UserError("Nothing to receive.");
    const rows = lines.map((i) => ({ ...i, got: Math.trunc(counted[i.productId] ?? 0) }));
    if (rows.some((r) => r.got < 0)) throw new UserError("Counts cannot be negative.");
    await tx.storeStockMovement.createMany({
      data: rows.filter((r) => r.got > 0).map((r) => ({ storeId: w.id, productId: r.productId, type: "RECEIPT" as const, onHandDelta: r.got, memo: `Received #${o.number}`, createdById: actor.id })),
    });
    await tx.warehouseReceipt.create({ data: { inventoryOrderId, kind, receivedById: actor.id } });
    const off = rows.filter((r) => r.got !== r.qty);
    await notify(tx, {
      audience: "ADMIN",
      storeId: w.id,
      title: off.length ? `Received #${o.number} with a different count` : `Received #${o.number}`,
      body: off.map((r) => `${r.product.name} ${r.product.strength}: ordered ${r.qty}, counted ${r.got}`).join("\n") || undefined,
      link: kind === "pen" ? "/warehouse/ashton" : "/warehouse/gp",
    });
    await audit(tx, actor.id, "warehouse.receive", "InventoryOrder", inventoryOrderId, { off: off.length });
  });
}

export async function quote(items: { productId: string; qty: number }[]) {
  const prices = await wholesalePrices(db, items.map((i) => i.productId));
  const subtotalCents = items.reduce((n, i) => n + (prices.get(i.productId) ?? 0) * i.qty, 0);
  return { prices, subtotalCents, feeCents: WISE_FEE_CENTS, totalCents: subtotalCents + WISE_FEE_CENTS };
}

/** The warehouse paid by Wise: units leave its stock at once and admin is told to confirm the money and restock. */
export function createWarehouseSale(items: { productId: string; qty: number; storeId?: string }[], actor: Actor, fromStoreId?: string) {
  return db.$transaction(async (tx) => {
    const w = await warehouseStore(tx, "pen");
    await lockStore(tx, w.id);
    const wanted = items.filter((i) => i.qty > 0).map((i) => ({ ...i, storeId: i.storeId ?? fromStoreId ?? "" }));
    if (!wanted.length) throw new UserError("Enter a quantity for at least one product.");
    const from = await tx.store.findMany({ where: { id: { in: [...new Set(wanted.map((i) => i.storeId))] }, isWarehouse: false }, select: { id: true, name: true } });
    if (wanted.some((i) => !from.some((f) => f.id === i.storeId))) throw new UserError("Choose a store.");
    const products = await tx.product.findMany({ where: { id: { in: wanted.map((i) => i.productId) }, active: true } });
    const lines = wanted.map((i) => ({ ...i, product: products.find((p) => p.id === i.productId)! }));
    if (lines.some((l) => !l.product || !isPen(l.product.name))) throw new UserError("Unknown product.");
    // the same product from two stores still comes out of one shelf
    const perProduct = [...lines.reduce((m, l) => m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty), new Map<string, number>())].map(([productId, qty]) => ({ productId, qty, product: products.find((p) => p.id === productId)! }));
    await assertStoreStock(tx, w.id, perProduct, (m) => new UserError(m.replace(/ Order inventory first\.$/, "").replace("your inventory", "stock")));
    const priceBy = new Map<string, Map<string, number>>();
    for (const f of from) priceBy.set(f.id, await wholesalePrices(tx, lines.map((l) => l.productId), f.id));
    const priceOf = (l: { productId: string; storeId: string }) => priceBy.get(l.storeId)?.get(l.productId) ?? 0;
    const subtotalCents = lines.reduce((n, l) => n + priceOf(l) * l.qty, 0);
    const sale = await tx.warehouseSale.create({
      data: {
        warehouseId: w.id, storeId: from.length === 1 ? from[0].id : null, subtotalCents, feeCents: WISE_FEE_CENTS, totalCents: subtotalCents + WISE_FEE_CENTS, createdById: actor.id,
        items: { create: lines.map((l) => ({ productId: l.productId, storeId: l.storeId, qty: l.qty, unitPriceCents: priceOf(l) })) },
      },
    });
    await tx.storeStockMovement.createMany({
      data: lines.map((l) => ({ storeId: w.id, productId: l.productId, type: "ADJUST" as const, onHandDelta: -l.qty, memo: `Sale #${sale.number}`, createdById: actor.id })),
    });
    const levels = await storeLevels(tx, w.id, lines.map((l) => l.productId));
    await notify(tx, {
      audience: "ADMIN",
      storeId: w.id,
      title: `Ashton paid ${formatUSD(sale.totalCents)} for goods of ${from.map((f) => f.name).join(", ")}: ${lines.slice(0, 2).map((l) => `${l.qty}x ${l.product.name} ${l.product.strength}`.trim()).join(", ")}${lines.length > 2 ? ` +${lines.length - 2} more` : ""}`,
      body: lines.map((l) => `${l.product.name} ${l.product.strength}: ${levels.get(l.productId)?.available ?? 0} left at Ashton`).join("\n") + "\nConfirm the Wise payment and restock.",
      link: "/warehouse/ashton",
    });
    await audit(tx, actor.id, "warehouse.sale", "WarehouseSale", sale.id, { totalCents: sale.totalCents });
    return sale.id;
  });
}

export function confirmWarehouseSale(id: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    const s = await tx.warehouseSale.findUniqueOrThrow({ where: { id } });
    if (s.status !== "PAID_REPORTED") throw new UserError("Already handled.");
    await tx.warehouseSale.update({ where: { id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
    await notify(tx, { audience: "FULFILLMENT", userId: s.createdById, kind: "pen", title: `Sale #${s.number} payment confirmed. Replacement goods are on the way.`, link: "/inventory" });
    await audit(tx, actor.id, "warehouse.sale_confirm", "WarehouseSale", id);
  });
}

/** Ashton: the replacement goods for this sale arrived (counted under Incoming goods); every line is closed. No stock moves here. */
export function markSaleRestocked(id: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    const s = await tx.warehouseSale.findUniqueOrThrow({ where: { id } });
    if (s.status !== "CONFIRMED" || s.restockedAt) throw new UserError("Nothing to replace for this sale.");
    const now = new Date();
    await tx.warehouseSaleItem.updateMany({ where: { saleId: id, restockedAt: null }, data: { restockedAt: now } });
    await tx.warehouseSale.update({ where: { id }, data: { restockedAt: now } });
    await notify(tx, { audience: "ADMIN", storeId: s.warehouseId, title: `Ashton marked Sale #${s.number} as replaced`, link: "/warehouse/ashton" });
    await audit(tx, actor.id, "warehouse.sale_restocked", "WarehouseSale", id);
  });
}

/** Ashton: one product taken from one store has been replaced. A sale closes when its last line does. */
export function markLineRestocked(storeId: string, productId: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    const items = await tx.warehouseSaleItem.findMany({ where: { productId, restockedAt: null, sale: { status: "CONFIRMED", restockedAt: null } }, include: { sale: true } });
    const mine = items.filter((i) => (i.storeId ?? i.sale.storeId) === storeId);
    if (!mine.length) throw new UserError("Nothing to replace here.");
    const now = new Date();
    await tx.warehouseSaleItem.updateMany({ where: { id: { in: mine.map((i) => i.id) } }, data: { restockedAt: now } });
    for (const sale of new Map(mine.map((i) => [i.saleId, i.sale])).values()) {
      if (await tx.warehouseSaleItem.count({ where: { saleId: sale.id, restockedAt: null } })) continue;
      await tx.warehouseSale.update({ where: { id: sale.id }, data: { restockedAt: now } });
      await notify(tx, { audience: "ADMIN", storeId: sale.warehouseId, title: `Ashton marked Sale #${sale.number} as replaced`, link: "/warehouse/ashton" });
      await audit(tx, actor.id, "warehouse.sale_restocked", "WarehouseSale", sale.id);
    }
  });
}

/** Payment never arrived: the units go back into the warehouse stock. */
export function cancelWarehouseSale(id: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    const w = await warehouseStore(tx, "pen");
    await lockStore(tx, w.id);
    const s = await tx.warehouseSale.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (s.status !== "PAID_REPORTED") throw new UserError("Already handled.");
    await tx.storeStockMovement.createMany({
      data: s.items.map((i) => ({ storeId: w.id, productId: i.productId, type: "ADJUST" as const, onHandDelta: i.qty, memo: `Sale #${s.number} cancelled`, createdById: actor.id })),
    });
    await tx.warehouseSale.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    await notify(tx, { audience: "FULFILLMENT", userId: s.createdById, kind: "pen", title: `Sale #${s.number} was cancelled, the units are back in your stock.`, link: "/inventory" });
    await audit(tx, actor.id, "warehouse.sale_cancel", "WarehouseSale", id);
  });
}

/** The warehouse ships its kind of lines of a customer order: its own stock goes down; not enough stock stops the shipment. */
export async function shipFromWarehouse(tx: Tx, orderId: string, actor: Actor, kind: WKind) {
  const w = await warehouseStore(tx, kind);
  await lockStore(tx, w.id);
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { product: true } } } });
  const lines = o.items.filter((i) => inKind(i.product.name, kind));
  await assertStoreStock(tx, w.id, lines, (m) => new UserError(m.replace(/ Order inventory first\.$/, "").replace("your inventory", "stock") + " Tell the admin."));
  await tx.storeStockMovement.createMany({
    data: lines.map((i) => ({ storeId: w.id, productId: i.productId, type: "SHIP" as const, onHandDelta: -i.qty, orderId, memo: `Order #${o.number}`, createdById: actor.id })),
  });
}
