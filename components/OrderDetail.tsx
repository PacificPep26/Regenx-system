import Link from "next/link";
import { DetailItems } from "./DetailItems";
import { isPen } from "@/lib/productKind";
import { db } from "@/lib/db";
import { Badge, Money, fmtDateTime } from "./ui";
import { GP_FEE_PER_UNIT_CENTS } from "@/lib/gpFee";

export async function loadOrder(id: string) {
  return db.order.findUnique({
    where: { id },
    include: {
      store: true,
      customer: true,
      items: { include: { product: true } },
      parts: true,
      ledger: { orderBy: { createdAt: "asc" } },
    },
  });
}
type Full = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

const STEPS = [
  ["Created", "createdAt"],
  ["Submitted", "submittedAt"],
  ["Approved", "approvedAt"],
  ["Packed", "packedAt"],
  ["Shipped", "shippedAt"],
  ["Delivered", "deliveredAt"],
  ["Cancelled", "cancelledAt"],
] as const;

export function OrderDetail({ o, showMoney, customerHref, actions, showLedger, gpFee, operations = false, hideOrigin = false, stockCheck }: { o: Full; showMoney: boolean; gpFee?: boolean; customerHref?: string; actions: React.ReactNode; showLedger: boolean; operations?: boolean; hideOrigin?: boolean; stockCheck?: ReadonlyMap<string, number> }) {
  const sortedItems = [...o.items].sort((a, b) =>
    Number((stockCheck?.get(b.productId) ?? Infinity) < b.qty) - Number((stockCheck?.get(a.productId) ?? Infinity) < a.qty)
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold text-navy">Customer order #{o.number}</h2>
        <Badge value={o.status} />
        {o.externalRef && <span className="text-sm text-gray-500">Ref {o.externalRef}</span>}
      </div>
      <section className="panel border-l-4 border-l-navy p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><div className="label">Recipient</div><b className="break-words">{o.shipName}</b></div>
          <div className="min-w-0"><div className="label">Tracking</div>{o.parts.length ? (
            <ul className="space-y-0.5 text-sm">
              {[...o.parts].sort((a, b) => a.kind.localeCompare(b.kind)).map((p) => (
                <li key={p.id} className="break-all"><b>{p.kind === "pen" ? "Pens and kits" : "Vials"}:</b> {p.trackingNo ? [p.carrier, p.trackingNo].filter(Boolean).join(" ") : p.status === "PACKING" ? "Being packed" : "Waiting to be packed"}</li>
              ))}
            </ul>
          ) : <span className="break-all text-sm">{o.trackingNo ? [o.carrier, o.trackingNo].filter(Boolean).join(" ") : "Not assigned yet"}</span>}</div>
        </div>
        <details className="mt-2 border-t border-line pt-2 print:hidden">
          <summary className="min-h-9 cursor-pointer text-sm font-medium text-navy">Shipping address</summary>
          <div className="break-words text-sm">{o.shipLine1}{o.shipLine2 ? `, ${o.shipLine2}` : ""}<br />{o.shipCity}, {o.shipRegion} {o.shipPostalCode} · {o.shipCountry}
            {o.customer.phone && <div>{o.customer.phone}</div>}
            {customerHref && <Link href={customerHref} className="text-navy underline">{o.customer.email}</Link>}
          </div>
        </details>
        <div className="hidden text-sm print:block">{o.shipLine1}{o.shipLine2 ? `, ${o.shipLine2}` : ""}<br />{o.shipCity}, {o.shipRegion} {o.shipPostalCode} · {o.shipCountry}{o.customer.phone && <div>{o.customer.phone}</div>}</div>
      </section>
      {showMoney && o.status !== "DRAFT" && <div className="grid grid-cols-2 divide-x divide-line border border-line bg-soft text-sm">
        <div className="px-3 py-2"><div className="label">Goods total</div><Money cents={o.totalCents} className="font-semibold" /></div>
        <div className="px-3 py-2"><div className="label">Shipping</div>{o.shippingFeeCents != null ? <Money cents={o.shippingFeeCents} className="font-semibold" /> : <span className="text-gray-600">Pending</span>}</div>
      </div>}
      {actions}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="panel p-3 lg:col-span-2">
          <DetailItems stockCheck={!!stockCheck?.size} items={sortedItems.map((i) => {
            const have = stockCheck?.get(i.productId);
            const short = have != null && have < i.qty;
            const unit = isPen(i.product.name) ? "kit" : "vial";
            return {
              id: i.id,
              search: `${i.product.name} ${i.product.strength} ${i.product.sku}`,
              short,
              row: <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
                <div className="min-w-0 flex-1 break-words">
                  <div className="font-semibold">{i.product.name} <span className="font-normal text-gray-600">{i.product.strength}</span></div>
                  {operations && !hideOrigin && <div className="text-xs text-navy">Ships from {isPen(i.product.name) ? "Ashton" : "GP"}</div>}
                  {operations ? <div className="break-all text-xs text-gray-600">{i.product.sku}{i.product.sourceCode ? ` · ${i.product.sourceCode}` : ""}{i.product.upc ? ` · UPC ${i.product.upc}` : ""}</div>
                    : <details className="text-xs text-gray-600"><summary className="cursor-pointer">Product code</summary><span className="break-all">{i.product.sku}</span></details>}
                  {have != null && <div className={`mt-1 text-xs print:hidden ${short ? "font-bold text-red" : "text-gray-600"}`}>{have} on hand{short ? ` · Short ${i.qty - have}` : ""}</div>}
                </div>
                <div className="shrink-0 text-right">
                  <b>{have != null ? "Need " : ""}{i.qty} {unit}{i.qty !== 1 ? "s" : ""}</b>
                  {showMoney && <div className="text-xs text-gray-600"><Money cents={i.unitPriceCents} /> / {unit}</div>}
                  {gpFee && <div className="text-xs text-gray-600"><Money cents={GP_FEE_PER_UNIT_CENTS * i.qty} /></div>}
                </div>
              </div>,
            };
          })} />
          {gpFee && (
            <dl className="mt-2 border-t border-line pt-2 text-sm">
              <Row k={<b>Your packing fee</b>} v={<b><Money cents={o.items.reduce((n, i) => n + i.qty, 0) * GP_FEE_PER_UNIT_CENTS} /></b>} />
            </dl>
          )}
          {showMoney && o.status !== "DRAFT" && (
            <>
              <h3 className="label mt-3 border-t border-line pt-2">Goods cost</h3>
              <dl className="space-y-1 text-sm">
                <Row k="Subtotal" v={<Money cents={o.subtotalCents} />} />
                <Row k={`Discount ${o.discountBps / 100}%`} v={<Money cents={o.totalCents - o.subtotalCents} />} />
                <Row k={<b>Goods total</b>} v={<b><Money cents={o.totalCents} /></b>} />
                {o.store.inventoryMode && o.creditAppliedCents === 0 && o.overageCents === 0
                  ? <Row k="Taken from your inventory" v={<span className="text-gray-500">already paid</span>} />
                  : <Row k="Taken from your credit" v={<Money cents={o.creditAppliedCents} />} />}
                {o.overageCents > 0 && <Row k={<span className="text-red">Over credit (outstanding)</span>} v={<Money cents={o.overageCents} className="text-red" />} />}
              </dl>
              <h3 className="label mt-3 border-t border-line pt-2">Shipping cost</h3>
              <dl className="space-y-1 text-sm">
                {o.shippingFeeCents != null ? (
                  <>
                    <Row k={<b>Shipping cost</b>} v={<b><Money cents={o.shippingFeeCents} /></b>} />
                  </>
                ) : (
                  <Row k="Shipping cost" v={<span className="text-gray-400">{o.shippedAt ? "Fee not entered" : "Not shipped yet"}</span>} />
                )}
                <p className="pt-1 text-xs text-gray-500">Billed separately. It is not taken from your credit.</p>
              </dl>
            </>
          )}
        </section>

        <div className="space-y-4">
          <details className="panel p-3 text-sm">
            <summary className="cursor-pointer font-semibold text-navy">Timeline <span className="text-xs font-normal text-gray-600">(New York time)</span></summary>
            <ul className="space-y-1">
              {STEPS.filter(([, k]) => o[k]).map(([label, k]) => (
                <li key={k} className="flex justify-between"><span>{label}</span><span className="text-gray-500">{fmtDateTime(o[k])}</span></li>
              ))}
            </ul>
          </details>
          {o.notes && <section className="panel p-3 text-sm"><h3 className="label">Notes</h3><p className="whitespace-pre-wrap break-words">{o.notes}</p></section>}
        </div>
      </div>

      {showLedger && showMoney && o.ledger.length > 0 && (
        <details className="panel p-3 print:hidden">
          <summary className="cursor-pointer font-semibold text-navy">Ledger entries</summary>
          <ul className="divide-y divide-line text-sm">
            {o.ledger.map((e) => (
              <li key={e.id} className="flex justify-between py-1">
                <span>{e.type.replace("_", " ")} <span className="text-gray-400">· {e.bucket}</span></span>
                <Money cents={e.amountCents} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return <div className="flex justify-between"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;
}
