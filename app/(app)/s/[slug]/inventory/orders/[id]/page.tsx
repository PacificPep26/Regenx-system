import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { DetailItems } from "@/components/DetailItems";
import { boxSize, isPen } from "@/lib/productKind";
import { db } from "@/lib/db";
import { requireStore } from "@/lib/auth";
import { InventoryActions } from "@/components/InventoryActions";
import { TopUpButton } from "@/components/TopUpButton";
import { invBadge } from "@/lib/inventoryLabels";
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
          <DetailItems items={o.items.map((i) => {
            const kit = isPen(i.product.name);
            const per = boxSize(i.product.name);
            const boxed = !kit && i.qty % per === 0;
            const boxes = i.qty / per;
            const unit = kit ? "kit" : boxed ? "box" : "vial";
            const quantity = kit ? `${i.qty} kit${i.qty !== 1 ? "s" : ""}`
              : boxed ? `${boxes} box${boxes !== 1 ? "es" : ""} · ${i.qty} vials` : `${i.qty} vial${i.qty !== 1 ? "s" : ""}`;
            return { id: i.id, search: `${i.product.name} ${i.product.strength} ${i.product.sku}`,
              row: <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                <div className="min-w-0 flex-1 break-words">
                  <div className="font-semibold">{i.product.name} <span className="font-normal text-gray-600">{i.product.strength}</span></div>
                  <div className="mt-1 text-gray-700">{quantity}</div>
                  <details className="text-xs text-gray-600"><summary className="cursor-pointer">Product code</summary><span className="break-all">{i.product.sku}</span></details>
                </div>
                {canSeePrices && <div className="shrink-0 text-right"><Money cents={i.qty * i.unitPriceCents} className="font-semibold" /><div className="text-xs text-gray-600"><Money cents={i.unitPriceCents * (boxed ? per : 1)} /> / {unit}</div></div>}
              </div>,
            };
          })} />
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
