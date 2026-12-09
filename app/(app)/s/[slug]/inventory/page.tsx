import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, History } from "lucide-react";
import { db } from "@/lib/db";
import { firstInventoryBps } from "@/lib/inventory";
import { getBalances } from "@/lib/balances";
import { requireStore } from "@/lib/auth";
import { flat, str, type SP } from "@/lib/query";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { AddInventoryPanel } from "@/components/AddInventoryPanel";
import { invBadge } from "@/lib/inventoryLabels";
import { Badge, Empty, Money, PageHeader, fmtDate } from "@/components/ui";

/** The store's own stock at GP, plus its inventory orders. */
export default async function InventoryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { user, store, canEdit, canSeePrices, isAdmin } = await requireStore(slug);
  const firstBps = await firstInventoryBps(store.id);
  if (!store.inventoryMode) notFound();
  const base = `/s/${slug}/inventory`;
  const [data, orders, bal] = await Promise.all([
    inventoryList(sp, store.id),
    db.inventoryOrder.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 10, include: { _count: { select: { items: true } } } }),
    getBalances(store.id),
  ]);
  const returnParams = new URLSearchParams();
  for (const [key, value] of Object.entries(flat(sp))) if (value && key !== "add" && key !== "reorder") returnParams.set(key, value);
  const returnHref = returnParams.size ? `${base}?${returnParams}` : base;
  const owner = user.role === "PARTNER_OWNER" || isAdmin;
  return (
    <div className="space-y-5">
      <PageHeader title="Inventory" />
      {canEdit && <AddInventoryPanel storeId={store.id} slug={slug} discountBps={firstBps} creditCents={bal.CREDIT} defaultOpen={str(sp, "add") === "1"} reorder={str(sp, "reorder") || undefined} returnHref={returnHref} className="btn-primary w-full sm:w-auto" />}

      <section className="space-y-2">
        <StoreStockList data={data} base={base} sp={sp} showValue={canSeePrices} canReorder={canEdit} canSetMinimum={owner} canAdjust={isAdmin} toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="label mb-0">Your stock at GP</h2>
          <span className="flex gap-2">
            <Link href={`${base}/history`} className="btn text-xs"><History size={14} /> History</Link>
            <a href={`/api/store/${slug}/inventory/export`} className="btn text-xs"><Download size={14} /> Export CSV</a>
          </span>
        </div>} />
      </section>

      <section>
        <h2 className="label mb-2">Inventory orders</h2>
        {orders.length ? (
          <ul className="divide-y divide-line border border-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`${base}/orders/${o.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] text-sm hover:bg-hover">
                  <span className="min-w-0 truncate"><b className="text-navy">#{o.number}</b> · {o._count.items} items<span className="hidden sm:inline"> · {fmtDate(o.createdAt)}</span></span>
                  <span className="justify-self-end"><Badge value={invBadge(o.status)} /></span>
                  {canSeePrices && o.status !== "DRAFT" && <span className="text-xs text-gray-600 sm:justify-self-end"><span className="sm:sr-only">Total </span><Money cents={o.totalCents} /></span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No inventory orders yet.</Empty>
        )}
      </section>
    </div>
  );
}
