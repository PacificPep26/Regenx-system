import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { PageHeader } from "@/components/ui";
import type { SP } from "@/lib/query";

export default async function AllInventory({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("ADMIN", "FULFILLMENT");
  const pen = user.itemKind === "pen"; // the pen warehouse login only sees pens and kits
  const sp = pen ? { ...(await searchParams), type: "pen" } : await searchParams;
  const [data, stores] = await Promise.all([
    inventoryList(sp),
    db.store.findMany({ where: { inventoryMode: true }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
  ]);
  return (
    <div className="space-y-4">
      <PageHeader title={pen ? "Pens and kits in stock" : "Store inventory at GP"} actions={pen ? <Link href="/sell" className="btn-primary">Sell pens</Link> : undefined} />
      <StoreStockList data={data} base="/inventory" sp={sp} stores={stores} lockType={pen} canReport={user.role === "FULFILLMENT"} canAdjust={user.role === "ADMIN"} />
    </div>
  );
}
