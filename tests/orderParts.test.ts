import { describe, it, expect, beforeAll, afterAll } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

// An order with pens and vials ships in two parcels: each is packed, tracked and shipped on its own;
// the order is shipped once both are out, and can no longer be cancelled once one has left.
run("two-parcel orders (db)", async () => {
  process.env.DATABASE_URL = url;
  const { db } = await import("@/lib/db");
  const { submitOrder, cancelOrder, startPacking, markShipped } = await import("@/lib/orders");
  const inv = await import("@/lib/inventory");
  const admin = { id: "admin-user", role: "ADMIN" };
  const owner = { id: "owner-user", role: "PARTNER_OWNER" };
  let storeId = "", customerId = "", pen = "", vial = "";
  const have = async (p: string) => (await db.storeStock.findUnique({ where: { storeId_productId: { storeId, productId: p } } }))?.onHand ?? 0;

  beforeAll(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "OrderPart","WarehouseSaleItem","WarehouseSale","WarehouseReceipt","TopUpRequest","StoreStockMovement","StoreStock","InventoryOrderItem","InventoryOrder","StockMovement","Notification","AuditLog","Statement","LedgerEntry","Payment","OrderItem","Order","Customer","User","Store","Product" CASCADE`);
    pen = (await db.product.create({ data: { sku: "P-PEN", name: "Split Pen", strength: "10mg", basePriceCents: 10_000 } })).id;
    vial = (await db.product.create({ data: { sku: "P-VIAL", name: "Split", strength: "10mg", basePriceCents: 5_000 } })).id;
    storeId = (await db.store.create({ data: { name: "S", slug: "s", tier: "STARTER", requiredBalanceCents: 1_000_000, discountBps: 0, status: "ACTIVE", allowedRegions: ["US"], inventoryMode: true } })).id;
    await db.ledgerEntry.create({ data: { storeId, bucket: "CREDIT", type: "DEPOSIT", amountCents: 1_000_000 } });
    await db.inventoryOrder.create({ data: { storeId, number: 0, status: "RECEIVED", submittedAt: new Date() } });
    const id = await inv.createInventoryDraft(storeId, admin.id, { items: [{ productId: pen, qty: 10 }, { productId: vial, qty: 10 }] });
    await inv.submitInventoryOrder(id, owner);
    customerId = (await db.customer.create({ data: { storeId, name: "T", email: "t@x.com", phone: "5551234", line1: "1", city: "A", region: "TX", postalCode: "1" } })).id;
  });
  afterAll(() => db.$disconnect());

  const mixed = async (items: { productId: string; qty: number }[]) => {
    const s = await db.store.update({ where: { id: storeId }, data: { nextOrderNumber: { increment: 1 } } });
    const o = await db.order.create({ data: { storeId, number: s.nextOrderNumber - 1, customerId, shipName: "T", shipLine1: "1", shipCity: "A", shipRegion: "TX", shipPostalCode: "1", shipCountry: "US", items: { create: items.map((i) => ({ ...i, unitPriceCents: 0 })) } } });
    await submitOrder(o.id, admin);
    return o.id;
  };

  it("a mixed order gets two parts, each ships on its own, and the order ships when both are out", async () => {
    const id = await mixed([{ productId: pen, qty: 2 }, { productId: vial, qty: 3 }]);
    expect(await db.orderPart.count({ where: { orderId: id } })).toBe(2);
    await expect(startPacking(id, admin)).rejects.toThrow(/Choose which parcel/);
    await startPacking(id, admin, "pen");
    await markShipped(id, admin, { carrier: "UPS", trackingNo: "1Z0001", shippingFeeCents: 500 }, undefined, "pen");
    let o = await db.order.findUniqueOrThrow({ where: { id } });
    expect(o.status).toBe("PACKING"); // the vials are still to go
    expect(await have(pen)).toBe(8);
    expect(await have(vial)).toBe(10); // only the pen lines left the stock
    await expect(cancelOrder(id, admin)).rejects.toThrow(/already shipped/);
    await markShipped(id, admin, { carrier: "USPS", trackingNo: "9400002", shippingFeeCents: 300 }, undefined, "vial");
    o = await db.order.findUniqueOrThrow({ where: { id } });
    expect(o.status).toBe("SHIPPED");
    expect(o.shippingFeeCents).toBe(800);
    expect(o.trackingNo).toContain("1Z0001");
    expect(o.trackingNo).toContain("9400002");
    expect(await have(vial)).toBe(7);
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).shippingCents).toBe(800);
  });

  it("an order of one kind keeps the single-parcel flow", async () => {
    const id = await mixed([{ productId: pen, qty: 1 }]);
    expect(await db.orderPart.count({ where: { orderId: id } })).toBe(0);
    await startPacking(id, admin);
    await markShipped(id, admin, { carrier: "UPS", trackingNo: "1Z0003", shippingFeeCents: 0 });
    expect((await db.order.findUniqueOrThrow({ where: { id } })).status).toBe("SHIPPED");
  });
});
