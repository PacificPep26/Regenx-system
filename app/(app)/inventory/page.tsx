import { db } from "@/lib/db";
import { requireOps } from "@/lib/auth";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { SellModal } from "@/components/SellModal";
import { HowItWorks } from "@/components/HowItWorks";
import { PageHeader } from "@/components/ui";
import { penWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { warehouseStore, wholesalePrices } from "@/lib/warehouse";
import { WISE_FEE_CENTS } from "@/lib/constants";
import Link from "next/link";
import type { SP } from "@/lib/query";

export default async function AllInventory({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireOps("ADMIN", "FULFILLMENT");
  const pen = user.itemKind === "pen"; // the pen warehouse sees only its own pens and kits
  if (pen) {
    const sp = { ...(await searchParams), type: "pen" };
    const w = await warehouseStore(db);
    const [data, products] = await Promise.all([inventoryList(sp, w.id), db.product.findMany({ where: { active: true, ...penWhere }, orderBy: [{ name: "asc" }, { strength: "asc" }], select: { id: true, name: true, strength: true } })]);
    const [levels, prices] = await Promise.all([storeLevels(db, w.id, products.map((p) => p.id)), wholesalePrices(db, products.map((p) => p.id))]);
    const items = products.map((p) => ({ ...p, have: levels.get(p.id)?.available ?? 0, priceCents: prices.get(p.id) ?? 0 })).filter((p) => p.have > 0);
    return (
      <div className="space-y-4">
        <PageHeader title="Stock" actions={<div className="flex flex-wrap gap-2"><HowItWorks /><Link href="/receiving" className="btn">Incoming goods</Link><SellModal items={items} feeCents={WISE_FEE_CENTS} /></div>} />
        <StoreStockList data={data} base="/inventory" sp={sp} lockType />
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
