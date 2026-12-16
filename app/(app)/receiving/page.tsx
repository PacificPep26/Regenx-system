import { notFound } from "next/navigation";
import { requireOps } from "@/lib/auth";
import { scopeKind } from "@/lib/scope";
import { incomingForWarehouse, kindOf } from "@/lib/warehouse";
import { ActionForm } from "@/components/ActionForm";
import { Empty, PageHeader, fmtDate } from "@/components/ui";
import { receiveGoods } from "@/app/actions/sell";

/** Pen (Ashton) or vial (GP) warehouse: count what arrived and confirm it. */
export default async function Receiving() {
  const u = await requireOps("FULFILLMENT");
  if (!scopeKind(u)) notFound();
  const incoming = await incomingForWarehouse(kindOf(u));
  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Incoming goods" />
      {!incoming.length ? <Empty>Nothing waiting to be received.</Empty> : incoming.map((o) => (
        <section key={o.id} data-tour="receive-form" className="panel p-3">
          <div className="mb-2 flex items-baseline justify-between"><b className="text-navy">Purchase #{o.number}</b><span className="text-xs text-gray-500">{fmtDate(o.at)}</span></div>
          <ActionForm action={receiveGoods.bind(null, o.id)} submit="Mark received">
            <ul className="divide-y divide-line border border-line">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{i.product.name} <span className="font-normal text-gray-600">{i.product.strength}</span></div><div className="text-xs text-gray-500">Ordered {i.qty}. Count what arrived.</div></div>
                  <input name={`q_${i.productId}`} type="number" min={0} inputMode="numeric" defaultValue={i.qty} className="input h-11 w-20 text-right" aria-label="Counted" />
                </li>
              ))}
            </ul>
          </ActionForm>
        </section>
      ))}
    </div>
  );
}
