import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { loadOrder, OrderDetail } from "@/components/OrderDetail";
import { OrderActions } from "@/components/OrderActions";
import { PrintButton } from "@/components/PrintButton";
import { stockLevels, emptyLevel } from "@/lib/stock";
import { storeLevels, storeReserved } from "@/lib/storeStock";
import { db } from "@/lib/db";
import { isPen } from "@/lib/productKind";

export default async function FulfillmentOrder({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireRole("ADMIN", "FULFILLMENT");
  const { id } = await params;
  const o = await loadOrder(id);
  if (!o || o.status === "DRAFT" || o.status === "ON_HOLD") notFound();
  if (u.itemKind === "pen") {
    o.items = o.items.filter((i) => isPen(i.product.name));
    if (!o.items.length) notFound();
  }
  const lv = await stockLevels(o.items.map((i) => i.productId));
  // inventory mode: the units come from this store's own stock at GP, so that is the stock GP has to check
  // (an order approved before the store switched to inventory mode has no reservation there and ships from the old stock)
  const ownsStock = o.store.inventoryMode || !!o.store.stockSourceStoreId;
  const fromStoreStock = ownsStock && (await storeReserved(db, o.id)).size > 0;
  const inv = fromStoreStock || (ownsStock && o.status === "SHIPPED") ? await storeLevels(db, o.store.stockSourceStoreId ?? o.storeId, o.items.map((i) => i.productId)) : null;
  const open = o.status !== "SHIPPED" && o.status !== "DELIVERED" && o.status !== "CANCELLED";
  const invBlocked = !!inv && open && o.items.some((i) => (inv.get(i.productId)?.onHand ?? 0) < i.qty);
  const check = o.items.map((i) => ({ i, l: lv.get(i.productId) ?? emptyLevel })).filter(({ i }) => i.product.trackStock);
  const blocked = o.status !== "SHIPPED" && o.status !== "DELIVERED" && check.some(({ i, l }) => l.onHand < i.qty);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm print:hidden">
        <Link href={u.role === "FULFILLMENT" ? "/gp" : "/fulfillment"} className="text-navy">
          <ChevronLeft size={16} className="inline -mt-0.5" />{u.role === "FULFILLMENT" ? "Home" : "Fulfillment"}
        </Link>
        <PrintButton />
      </div>
      {/* packing slip header: partner branding */}
      <div className="mb-3 flex items-center gap-3 border-b-2 border-red pb-2">
        {o.store.brandingLogoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={o.store.brandingLogoUrl} alt="" className="h-10 w-auto" />
        )}
        <div className="font-bold text-navy">{o.store.name}</div>
        {o.store.tier === "PREMIUM" && <span className="border border-red px-1.5 text-[10px] font-bold uppercase text-red">Priority</span>}
      </div>
      {o.store.labelNotes && (
        <section className="mb-3 border-l-4 border-navy bg-white p-3 text-sm">
          <h3 className="label">Branding / labeling instructions</h3>
          <p className="whitespace-pre-wrap">{o.store.labelNotes}</p>
        </section>
      )}
      {open && (inv || check.length > 0) && (
        <p className={`mb-3 border-l-4 px-3 py-2 text-sm print:hidden ${(inv ? invBlocked : blocked) ? "border-red bg-red/5 text-red" : "border-ok bg-soft text-navy"}`}>
          {inv ? `${o.store.name} stock at GP` : "Legacy GP stock"} · {(inv ? invBlocked : blocked) ? "Stock shortage" : "Stock available"}
        </p>
      )}
      <OrderDetail
        o={o}
        operations
        stockCheck={open ? new Map(inv ? o.items.map((i) => [i.productId, inv.get(i.productId)?.onHand ?? 0]) : check.map(({ i, l }) => [i.productId, l.onHand])) : undefined}
        showMoney={u.role === "ADMIN"}
        gpFee={u.role === "FULFILLMENT"}
        showLedger={false}
        actions={<div className="print:hidden"><OrderActions orderId={o.id} status={o.status} role={u.role} listHref={u.role === "FULFILLMENT" ? "/gp" : "/fulfillment"} /></div>}
      />
    </div>
  );
}
