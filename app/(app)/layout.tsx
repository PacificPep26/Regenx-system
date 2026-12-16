import { incomingForWarehouse, kindOf } from "@/lib/warehouse";
import { scopeKind, scopeProduct } from "@/lib/scope";
import { requireUser, isPartner } from "@/lib/auth";
import { db } from "@/lib/db";
import { health } from "@/lib/balances";
import { hasLegacyStores } from "@/lib/legacyStock";
import { Nav, type NavStore } from "@/components/Nav";
import { unreadCounts } from "@/lib/notify";
import { newOrderCounts } from "@/lib/newOrders";

const SIDEBAR_STORES = 12; // admin/GP may manage hundreds of stores: the sidebar shows only the ones needing attention

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [fresh, unread] = await Promise.all([newOrderCounts(user), unreadCounts(user)]);

  let list;
  let total = 0;
  if (isPartner(user)) {
    list = await db.store.findMany({ where: { id: user.storeId ?? "-" } });
    total = list.length;
  } else {
    // stores with new orders / unread chat first, then the rest alphabetically up to the cap
    const score = (id: string) => fresh.get(id) ?? 0;
    const hot = [...fresh.keys()].sort((a, b) => score(b) - score(a)).slice(0, SIDEBAR_STORES);
    const [hotStores, rest, count] = await Promise.all([
      hot.length ? db.store.findMany({ where: { id: { in: hot } } }) : Promise.resolve([]),
      SIDEBAR_STORES - hot.length > 0 ? db.store.findMany({ where: { id: { notIn: hot }, isWarehouse: false }, orderBy: { name: "asc" }, take: SIDEBAR_STORES - hot.length }) : Promise.resolve([]),
      db.store.count({ where: { isWarehouse: false } }),
    ]);
    list = [...hotStores.sort((a, b) => score(b.id) - score(a.id)), ...rest];
    total = count;
  }

  const overdue = new Set(
    (await db.statement.findMany({ where: { status: "OVERDUE", storeId: { in: list.map((s) => s.id) } }, select: { storeId: true }, distinct: ["storeId"] })).map((r) => r.storeId),
  );
  // Ashton: units taken from each store and paid, but not yet replaced
  const owed = new Map<string, number>();
  if (user.itemKind === "pen") {
    const open = await db.warehouseSale.findMany({ where: { status: "CONFIRMED", restockedAt: null }, include: { items: true } });
    for (const m of open) for (const i of m.items.filter((x) => !x.restockedAt)) { const k = i.storeId ?? m.storeId; if (k) owed.set(k, (owed.get(k) ?? 0) + i.qty); }
  }
  // orders still to pack or ship: for a pen/vial warehouse only its own parcel counts, admin sees the ones not yet packed
  const sk = scopeKind(user);
  const toShip = user.role === "ADMIN" ? await db.order.count({ where: { status: "APPROVED" } })
    : sk ? await db.order.count({ where: { status: { in: ["APPROVED", "PACKING"] }, items: { some: { product: scopeProduct(user) } }, parts: { none: { kind: sk, status: { in: ["SHIPPED", "DELIVERED"] } } } } }) : user.role === "FULFILLMENT" ? await db.order.count({ where: { status: { in: ["APPROVED", "PACKING"] } } }) : 0;
  const stores: NavStore[] = list.map((s) => ({
    owed: owed.get(s.id) ?? 0,
    id: s.id,
    slug: s.slug,
    name: s.name,
    health: s.status === "ACTIVE" ? health({ CREDIT: s.creditCents, OUTSTANDING: s.outstandingCents, SHIPPING: s.shippingCents }, s.requiredBalanceCents, overdue.has(s.id)) : "grey",
    showMoney: user.role !== "FULFILLMENT" && !(user.role === "PARTNER_STAFF" && s.hideAmountsFromStaff),
    inventoryMode: s.inventoryMode,
    newOrders: fresh.get(s.id) ?? 0,
  }));
  return (
    <div className="app-shell min-h-dvh lg:flex">
      <Nav toShip={toShip} role={user.role} kind={user.itemKind ?? null} incoming={scopeKind(user) ? (await incomingForWarehouse(kindOf(user))).length : 0} userName={user.name} stores={stores} totalStores={total} unread={unread} legacyStock={user.role !== "PARTNER_OWNER" && user.role !== "PARTNER_STAFF" ? await hasLegacyStores() : false} />
      <main className="app-main min-w-0 flex-1 px-4 py-4 md:px-8 md:py-6">{children}</main>
    </div>
  );
}
