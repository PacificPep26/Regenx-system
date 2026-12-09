import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { PageHeader } from "@/components/ui";
import type { SP } from "@/lib/query";

export default async function AllInventory({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("ADMIN", "FULFILLMENT");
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
