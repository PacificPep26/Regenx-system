import Link from "next/link";
import { ChevronLeft, Download } from "lucide-react";
import { notFound } from "next/navigation";
import { boxSize, isPen } from "@/lib/productKind";
import { db } from "@/lib/db";
import { requireStore } from "@/lib/auth";
import { InventoryActions } from "@/components/InventoryActions";
import { TopUpButton } from "@/components/TopUpButton";
import { invBadge } from "@/lib/inventoryLabels";
import { CopyOrder } from "@/components/CopyOrder";
import { Badge, Money, fmtDateTime } from "@/components/ui";

export default async function InventoryOrderPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { user, store, canSeePrices } = await requireStore(slug);
  const o = await db.inventoryOrder.findUnique({ where: { id }, include: { items: { include: { product: true } } } });
  if (!o || o.storeId !== store.id) notFound();
  const openTopUp = user.role === "PARTNER_OWNER" && o.status === "ON_HOLD" ? await db.topUpRequest.findFirst({ where: { storeId: store.id, status: "REQUESTED" }, select: { id: true, amountCents: true } }) : null;
  const base = `/s/${slug}/inventory`;
  const steps: [string, Date | null][] = [["Created", o.createdAt], ["Submitted", o.submittedAt], ["Approved", o.approvedAt], ["In your stock", o.receivedAt], ["Cancelled", o.cancelledAt]];
  return (
    <div className="space-y-4">
      <div className="text-sm"><Link href={base} className="text-navy"><ChevronLeft size={16} className="inline -mt-0.5" />Inventory</Link></div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold text-navy">Inventory order #{o.number}</h2>
        <Badge value={invBadge(o.status)} />
      </div>
      {canSeePrices && o.status !== "DRAFT" && <div className="panel border-l-4 border-l-navy p-3"><div className="label">Cost of goods</div><Money cents={o.totalCents} className="text-xl font-bold text-navy" /></div>}
      {o.status === "ON_HOLD" && canSeePrices && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-4 border-red bg-red/5 px-3 py-2 text-sm text-red">
          <span>On hold: over your credit by <b>${(o.overageCents / 100).toFixed(2)}</b>. Add funds so the admin can approve it.</span>
          {user.role === "PARTNER_OWNER" && <TopUpButton storeId={store.id} storeName={store.name} suggested={o.overageCents} pending={!!openTopUp} request={openTopUp} />}
        </div>
      )}
      <InventoryActions id={o.id} status={o.status} role={user.role} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="panel p-3 lg:col-span-2">
          <div className="mb-2 flex justify-end gap-2"><CopyOrder text={o.items.map((i) => {
            const kit = isPen(i.product.name);
            const per = boxSize(i.product.name);
            const boxed = !kit && i.qty % per === 0;
            const qty = boxed ? i.qty / per : i.qty;
            const unit = kit ? "kit" : boxed ? "box" : "vial";
            return `${i.product.name} ${i.product.strength}\t${qty} ${unit}${qty !== 1 ? (unit === "box" ? "es" : "s") : ""}`;
          }).join("\n")} /><a className="btn h-8 px-2 text-xs" href={`/api/store/${slug}/inventory/orders/${o.id}/export`}><Download size={14} /> Spreadsheet (CSV)</a></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs uppercase text-gray-500"><th className="py-1 pr-2 font-semibold">Product</th><th className="px-2 py-1 text-right font-semibold">Qty</th>{canSeePrices && <><th className="px-2 py-1 text-right font-semibold">Price</th><th className="py-1 pl-2 text-right font-semibold">Total</th></>}</tr></thead>
              <tbody>
                {o.items.map((i) => {
                  const kit = isPen(i.product.name);
                  const per = boxSize(i.product.name);
                  const boxed = !kit && i.qty % per === 0;
                  const qty = boxed ? i.qty / per : i.qty;
                  const unit = kit ? "kit" : boxed ? "box" : "vial";
                  return (
                    <tr key={i.id} className="border-b border-line/60 align-top">
                      <td className="py-1.5 pr-2"><span className="font-semibold">{i.product.name}</span> <span className="text-gray-600">{i.product.strength}</span></td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right">{qty} {unit}{qty !== 1 ? (unit === "box" ? "es" : "s") : ""}</td>
                      {canSeePrices && <><td className="whitespace-nowrap px-2 py-1.5 text-right"><Money cents={i.unitPriceCents * (boxed ? per : 1)} /></td><td className="whitespace-nowrap py-1.5 pl-2 text-right font-semibold"><Money cents={i.qty * i.unitPriceCents} /></td></>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canSeePrices && o.status !== "DRAFT" && (
            <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd><Money cents={o.subtotalCents} /></dd></div>
              <div className="flex justify-between"><dt>Discount {o.discountBps / 100}%</dt><dd><Money cents={o.totalCents - o.subtotalCents} /></dd></div>
              <div className="flex justify-between"><dt><b>Cost of goods</b></dt><dd><b><Money cents={o.totalCents} /></b></dd></div>
              <div className="flex justify-between"><dt>Taken from your credit</dt><dd><Money cents={o.creditAppliedCents} /></dd></div>
              {o.overageCents > 0 && <div className="flex justify-between text-red"><dt>Over credit (outstanding)</dt><dd><Money cents={o.overageCents} className="text-red" /></dd></div>}
            </dl>
          )}
        </section>
        <div className="space-y-3"><details className="panel p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-navy">Timeline <span className="text-xs font-normal text-gray-600">(New York time)</span></summary>
          <ul className="space-y-1">
            {steps.filter(([, d]) => d).map(([label, d]) => (
              <li key={label} className="flex justify-between"><span>{label}</span><span className="text-gray-500">{fmtDateTime(d)}</span></li>
            ))}
          </ul>
          </details>
          {o.notes && <section className="panel p-3 text-sm"><h3 className="label">Notes</h3><p className="whitespace-pre-wrap break-words">{o.notes}</p></section>}
        </div>
      </div>
    </div>
  );
}
