import { describe, it, expect, beforeAll, afterAll } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

// The Ashton warehouse keeps its own hidden pen stock: counted in on receipt, taken out when it sells (paid by Wise)
// or ships a customer order. A partner store's own numbers never move because of it.
run("pen warehouse (db)", async () => {
  process.env.DATABASE_URL = url;
  const { db } = await import("@/lib/db");
  const w = await import("@/lib/warehouse");
  const inv = await import("@/lib/inventory");
  const admin = { id: "admin-user", role: "ADMIN" };
  const ash = { id: "ash-user", role: "FULFILLMENT" };
  const owner = { id: "owner-user", role: "PARTNER_OWNER" };
  let storeId = "", whId = "", pen = "", vial = "";
  const have = async (store: string, product: string) => (await db.storeStock.findUnique({ where: { storeId_productId: { storeId: store, productId: product } } }))?.onHand ?? 0;

  beforeAll(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "WarehouseSaleItem","WarehouseSale","WarehouseReceipt","TopUpRequest","StoreStockMovement","StoreStock","InventoryOrderItem","InventoryOrder","StockMovement","Notification","AuditLog","Statement","LedgerEntry","Payment","OrderItem","Order","Customer","User","Store","Product" CASCADE`);
    pen = (await db.product.create({ data: { sku: "W-PEN", name: "Test Pen", strength: "10mg", basePriceCents: 10_000 } })).id;
    vial = (await db.product.create({ data: { sku: "W-VIAL", name: "Test", strength: "10mg", basePriceCents: 5_000 } })).id;
    storeId = (await db.store.create({ data: { name: "Pure Peptide", slug: "pure-peptide", tier: "STARTER", requiredBalanceCents: 1_000_000, discountBps: 1000, status: "ACTIVE", allowedRegions: ["US"], inventoryMode: true } })).id;
    whId = (await db.store.create({ data: { name: "Ashton", slug: "ashton", tier: "STARTER", requiredBalanceCents: 0, discountBps: 0, status: "PENDING", allowedRegions: ["US"], inventoryMode: true, isWarehouse: true, warehouseKind: "pen" } })).id;
    await db.ledgerEntry.create({ data: { storeId, bucket: "CREDIT", type: "DEPOSIT", amountCents: 1_000_000 } });
    await db.inventoryOrder.create({ data: { storeId, number: 0, status: "RECEIVED", submittedAt: new Date() } });
  });
  afterAll(() => db.$disconnect());

  it("receiving counts the pens in, tells admin about a different count, and works only once", async () => {
    const id = await inv.createInventoryDraft(storeId, admin.id, { items: [{ productId: pen, qty: 10 }, { productId: vial, qty: 10 }] });
    await inv.submitInventoryOrder(id, owner);
    const incoming = await w.incomingForWarehouse("pen");
    expect(incoming).toHaveLength(1);
    expect(incoming[0].items.map((i) => i.productId)).toEqual([pen]); // vials are not the warehouse's
    await w.receiveAtWarehouse(id, { [pen]: 8 }, ash, "pen");
    expect(await have(whId, pen)).toBe(8);
    expect(await have(whId, vial)).toBe(0);
    expect(await have(storeId, pen)).toBe(10); // the store's own stock is untouched
    expect(await db.notification.count({ where: { audience: "ADMIN", title: { contains: "different count" } } })).toBe(1);
    await expect(w.receiveAtWarehouse(id, { [pen]: 8 }, ash, "pen")).rejects.toThrow(/Already received/);
    expect(await w.incomingForWarehouse("pen")).toHaveLength(0);
    // the same purchase still waits at the vial warehouse (GP), which counts only its own lines into its own hidden store
    const gpIn = await w.incomingForWarehouse("vial");
    expect(gpIn).toHaveLength(1);
    expect(gpIn[0].items.map((i) => i.productId)).toEqual([vial]);
    await w.receiveAtWarehouse(id, { [vial]: 10 }, { id: "gp-user", role: "FULFILLMENT" }, "vial");
    const gp = await db.store.findFirstOrThrow({ where: { isWarehouse: true, warehouseKind: "vial" } });
    expect(await have(gp.id, vial)).toBe(10);
    expect(await have(gp.id, pen)).toBe(0);
    expect(await have(whId, pen)).toBe(8); // Ashton untouched by GP receiving
    await expect(w.receiveAtWarehouse(id, { [vial]: 10 }, ash, "vial")).rejects.toThrow(/Already received/);
    expect(await w.incomingForWarehouse("vial")).toHaveLength(0);
  });

  it("a sale takes the units out of the warehouse only, at the wholesale price plus the Wise fee, and tells admin once", async () => {
    const before = await have(storeId, pen);
    const id = await w.createWarehouseSale([{ productId: pen, qty: 3 }], ash, storeId);
    const sale = await db.warehouseSale.findUniqueOrThrow({ where: { id } });
    expect(sale.subtotalCents).toBe(3 * 9_000); // $100 less the 10% store discount
    expect(sale.totalCents).toBe(3 * 9_000 + sale.feeCents);
    expect(await have(whId, pen)).toBe(5);
    expect(await have(storeId, pen)).toBe(before);
    expect(await db.notification.count({ where: { audience: "ADMIN", title: { contains: "Ashton paid" } } })).toBe(1);
    await expect(w.createWarehouseSale([{ productId: pen, qty: 6 }], ash, storeId)).rejects.toThrow(/Not enough/);
    await expect(w.createWarehouseSale([{ productId: vial, qty: 1 }], ash, storeId)).rejects.toThrow(/Unknown product/);
    await w.cancelWarehouseSale(id, admin);
    expect(await have(whId, pen)).toBe(8);
    await expect(w.cancelWarehouseSale(id, admin)).rejects.toThrow(/Already handled/);
  });

  // Realtime: who gets a tick when the warehouse acts. Partners must hear nothing about it.
  it("sale, money received and goods replaced tick admin and Ashton, never the partner store or GP", async () => {
    const { subscribe, topicsForUser } = await import("@/lib/live");
    const users = {
      admin: topicsForUser({ id: "admin-user", role: "ADMIN" }),
      ashton: topicsForUser({ id: "ash-user", role: "FULFILLMENT", itemKind: "pen" }),
      gp: topicsForUser({ id: "gp-user", role: "FULFILLMENT", itemKind: "vial" }),
      partner: topicsForUser({ id: "owner-user", role: "PARTNER_OWNER", storeId }),
    };
    const heard = async (fn: () => Promise<unknown>) => {
      const got = new Set<string>();
      const off = subscribe((t) => t.forEach((x) => got.add(x)));
      await fn();
      await new Promise((r) => setTimeout(r, 700)); // commit delay + audit lookup
      off();
      return Object.fromEntries(Object.entries(users).map(([k, mine]) => [k, mine.some((t) => got.has(t))]));
    };
    await new Promise((r) => setTimeout(r, 700)); // let ticks from the earlier tests land first
    let id = "";
    const sold = await heard(async () => { id = await w.createWarehouseSale([{ productId: pen, qty: 2 }], ash, storeId); });
    expect(sold).toEqual({ admin: true, ashton: true, gp: false, partner: false });
    expect(await heard(() => w.confirmWarehouseSale(id, admin))).toEqual({ admin: true, ashton: true, gp: false, partner: false });
    expect(await heard(() => w.markSaleRestocked(id, ash))).toEqual({ admin: true, ashton: true, gp: false, partner: false });
    // goods counted in at the warehouse: the store that bought them is not told through this channel either
    const oid = await inv.createInventoryDraft(storeId, admin.id, { items: [{ productId: pen, qty: 4 }] });
    const bought = await heard(() => inv.submitInventoryOrder(oid, owner));
    expect(bought).toMatchObject({ admin: true, ashton: true, partner: true });
    expect(await heard(() => w.receiveAtWarehouse(oid, { [pen]: 4 }, ash, "pen"))).toMatchObject({ admin: true, ashton: true, partner: false });
  });

  it("one tap on a product's \"to replace\" closes that line, and the sale when its last line closes", async () => {
    const id = await w.createWarehouseSale([{ productId: pen, qty: 1 }], ash, storeId);
    await w.confirmWarehouseSale(id, admin);
    await w.markLineRestocked(storeId, pen, ash);
    const sale = await db.warehouseSale.findUniqueOrThrow({ where: { id }, include: { items: true } });
    expect(sale.restockedAt).not.toBeNull();
    expect(sale.items.every((i) => i.restockedAt)).toBe(true);
    await expect(w.markLineRestocked(storeId, pen, ash)).rejects.toThrow(/Nothing to replace/);
  });
});
