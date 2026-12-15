import { db } from "@/lib/db";
import { requireOps } from "@/lib/auth";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { SellModal } from "@/components/SellModal";
import { PageHeader } from "@/components/ui";
import { penWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { warehouseStore, wholesalePrices } from "@/lib/warehouse";
import { WISE_FEE_CENTS } from "@/lib/constants";
import Link from "next/link";
import { str, type SP } from "@/lib/query";

export default async function AllInventory({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireOps("ADMIN", "FULFILLMENT");
  const pen = user.itemKind === "pen"; // the pen warehouse sees only its own pens and kits
  if (pen) {
    const sp = { ...(await searchParams), type: "pen" };
    const w = await warehouseStore(db);
    // default: pens and kits per store; the other tab: what the warehouse physically holds
    const view = str(sp, "view") === "warehouse" ? "warehouse" : "stores";
    const [data, products] = await Promise.all([view === "warehouse" ? inventoryList({ ...sp, store: undefined }, w.id) : inventoryList(sp, undefined, true), db.product.findMany({ where: { active: true, ...penWhere }, orderBy: [{ name: "asc" }, { strength: "asc" }], select: { id: true, name: true, strength: true } })]);
    const partners = await db.store.findMany({ where: { isWarehouse: false, inventoryMode: true }, orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } });
    const mine = await storeLevels(db, w.id, products.map((p) => p.id)); // what the warehouse really holds caps what it can take
    const stores = await Promise.all(partners.map(async (s) => {
      const [lv, prices] = await Promise.all([storeLevels(db, s.id, products.map((p) => p.id)), wholesalePrices(db, products.map((p) => p.id), s.id)]);
      return { ...s, items: products.map((p) => ({ ...p, have: Math.min(lv.get(p.id)?.available ?? 0, mine.get(p.id)?.available ?? 0), priceCents: prices.get(p.id) ?? 0 })).filter((p) => p.have > 0) };
    }));
    const mySales = await db.warehouseSale.findMany({ where: { warehouseId: w.id }, orderBy: { createdAt: "desc" }, take: 5, include: { items: true } });
    const names = new Map(products.map((p) => [p.id, `${p.name} ${p.strength}`]));
    return (
      <div className="space-y-4">
        <PageHeader title="Stock" actions={<div className="flex flex-wrap gap-2"><Link href="/receiving" className="btn">Incoming goods</Link><span data-tour="sell" className="inline-flex"><SellModal stores={stores} feeCents={WISE_FEE_CENTS} /></span></div>} />
        <StoreStockList data={data} base="/inventory" sp={sp} lockType stores={view === "warehouse" ? undefined : partners} allLabel="All stores" toolbar={<div className="flex gap-2 text-sm"><Link href="/inventory" className={view === "stores" ? "btn btn-primary" : "btn"}>By store</Link><Link href="/inventory?view=warehouse" className={view === "warehouse" ? "btn btn-primary" : "btn"}>My warehouse</Link></div>} />
        {mySales.length > 0 && (
          <section data-tour="my-sales">
            <h2 className="label mb-2">Your sales</h2>
            <ul className="divide-y divide-line border border-line">
              {mySales.map((m) => (
                <li key={m.id} className="space-y-0.5 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2"><b>Sale #{m.number} · ${(m.totalCents / 100).toFixed(2)}</b><span className={`text-xs font-semibold ${m.status === "CONFIRMED" ? "text-ok" : m.status === "CANCELLED" ? "text-red" : "text-warn"}`}>{m.status === "CONFIRMED" ? "Payment confirmed" : m.status === "CANCELLED" ? "Cancelled, units returned" : "Waiting for admin to confirm"}</span></div>
                  <div className="text-xs text-gray-600">{m.items.map((i) => `${i.qty}x ${names.get(i.productId) ?? ""}`.trim()).join(", ")}</div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }
  const sp = await searchParams;
  const [data, stores] = await Promise.all([
    inventoryList(sp),
    db.store.findMany({ where: { inventoryMode: true }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
  ]);
  return (
    <div className="space-y-4">
      <PageHeader title="Store inventory at GP" />
      <StoreStockList data={data} base="/inventory" sp={sp} stores={stores} canReport={user.role === "FULFILLMENT"} canAdjust={user.role === "ADMIN"} />
    </div>
  );
}
