"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Trash2 } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { createInventoryOrder } from "@/app/actions/inventory";
import { ProductPicker } from "./ProductPicker";
import { useDialog } from "./Dialog";
import { boxLabel, boxSize } from "@/lib/productKind";
import type { PickProduct } from "./OrderForm";

type Line = { productId: string; qty: number };

/** Inventory order: pick products and quantities for the store's own stock (no customer, no address). */
export function InventoryForm({ storeId, slug, discountBps, creditCents, reorder, inModal, onDone }: { storeId: string; slug: string; discountBps: number; creditCents: number; reorder?: string; inModal?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const { dialog, confirm } = useDialog();
  const [pending, start] = useTransition();
  const [lines, setLines] = useState<Line[]>([]);
  const [catalog, setCatalog] = useState<Map<string, PickProduct>>(new Map());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [picking, setPicking] = useState(false);

  const net = (c: number) => Math.round((c * (10000 - discountBps)) / 10000);
  const subtotal = lines.reduce((s, l) => s + (catalog.get(l.productId)?.basePriceCents ?? 0) * l.qty, 0);
  const total = net(subtotal);
  const qtyMap = useMemo(() => new Map(lines.map((l) => [l.productId, l.qty])), [lines]);
  const setQty = (p: PickProduct, n: number) => {
    setCatalog((m) => (m.has(p.id) ? m : new Map(m).set(p.id, p)));
    setLines((ls) => {
      const next = Math.max(0, Math.min(1_000_000, Math.floor(n) || 0));
      if (next === 0) return ls.filter((l) => l.productId !== p.id);
      return ls.some((l) => l.productId === p.id) ? ls.map((l) => (l.productId === p.id ? { ...l, qty: next } : l)) : [...ls, { productId: p.id, qty: next }];
    });
  };

  // "Reorder" from the stock list: start with one box (or kit) of that product already in the form
  useEffect(() => {
    if (!reorder) return;
    fetch(`/api/store/${slug}/products?q=${encodeURIComponent(reorder)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { items: PickProduct[] }) => {
        const p = d.items?.find((x) => x.sku === reorder);
        if (p) setQty(p, boxSize(p.name));
      })
      .catch(() => {});
  }, [reorder, slug]);

  // Invoice shown before charging: list prices, then the first-purchase discount, then the total.
  const review = async () => {
    const rows = lines.map((l) => {
      const p = catalog.get(l.productId)!;
      const per = boxSize(p.name);
      return `${p.name} ${p.strength}: ${per > 1 ? `${l.qty / per} box(es)` : `${l.qty} kit(s)`} = ${formatUSD(p.basePriceCents * l.qty)}`;
    });
    const msg = [...rows, "", `Subtotal: ${formatUSD(subtotal)}`, ...(discountBps > 0 ? [`First purchase discount (${discountBps / 100}%): −${formatUSD(subtotal - total)}`] : []), `Total charged: ${formatUSD(total)}`, `Credit after: ${formatUSD(creditCents - total)}`].join("\n");
    if (await confirm({ title: "Confirm inventory order", message: msg, confirmLabel: "Confirm and pay" })) save(true);
  };

  const save = (submit: boolean) => {
    setError(undefined);
    start(async () => {
      const r = await createInventoryOrder({ storeId, items: lines, notes: notes || undefined, submit });
      if (r.error) {
        setError(r.error);
        if (r.id) router.push(`/s/${slug}/inventory/orders/${r.id}`); // a draft was kept: let the store fix it there
      } else if (onDone) onDone();
      else if (r.id) router.push(`/s/${slug}/inventory/orders/${r.id}`);
    });
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      {dialog}
      <section className="panel p-3 md:p-4">
        <h2 className="mb-3 font-semibold text-navy">Products for your inventory</h2>
        <button type="button" className="btn-primary mb-3 w-full sm:w-auto" onClick={() => setPicking(true)}>
          <Plus size={16} /> Add products{lines.length ? ` (${lines.length})` : ""}
        </button>
        {picking && <ProductPicker slug={slug} chosen={catalog} qty={qtyMap} setQty={setQty} net={(c) => c} showMoney boxMode onClose={() => setPicking(false)} />}
        <ul className="divide-y divide-line border border-line">
          {lines.map((l) => {
            const p = catalog.get(l.productId);
            if (!p) return null;
            const per = boxSize(p.name);
            const boxes = l.qty / per;
            return (
              <li key={l.productId} className="space-y-2 p-2 text-sm sm:flex sm:items-center sm:gap-2 sm:space-y-0">
                <div className="min-w-0 sm:flex-1">
                  <div className="font-medium">{p.name} <span className="text-gray-500">{p.strength}</span></div>
                  <div className="break-all text-xs text-gray-400">{per > 1 ? `${boxes} box${boxes > 1 ? "es" : ""} = ${l.qty} vials · ` : `${boxes} kit${boxes > 1 ? "s" : ""} · `}{p.sku}</div>
                </div>
                <div className="flex items-center justify-between gap-2">
                <div className="flex items-center">
                  <button type="button" className="btn h-11 w-11 px-0 md:h-9 md:w-9" aria-label="Decrease" onClick={() => setQty(p, l.qty - per)}><Minus size={16} /></button>
                  <input className="input h-9 w-16 text-center" inputMode="numeric" value={boxes} onChange={(e) => setQty(p, (parseInt(e.target.value) || 1) * per)} aria-label={`Quantity of ${boxLabel(p.name)}s`} />
                  <button type="button" className="btn h-11 w-11 px-0 md:h-9 md:w-9" aria-label="Increase" onClick={() => setQty(p, l.qty + per)}><Plus size={16} /></button>
                </div>
                <span className="flex items-center gap-2">
                  <span className="min-w-[4.5rem] text-right tabular-nums">{formatUSD(p.basePriceCents * l.qty)}</span>
                  <button type="button" className="btn h-11 w-11 px-0 text-red md:h-9 md:w-9" aria-label="Remove" onClick={() => setQty(p, 0)}><Trash2 size={16} /></button>
                </span>
                </div>
              </li>
            );
          })}
          {!lines.length && <li className="p-3 text-sm text-gray-500">No products yet.</li>}
        </ul>
      </section>
      <section className="panel p-3 md:p-4">
        <label className="label">Notes</label>
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>
      <div className={`sticky z-20 mt-auto border-t-2 border-navy bg-white px-3 pt-2 md:bottom-0 md:border md:border-line md:p-3 ${inModal ? "safe-footer bottom-0" : "bottom-[var(--partner-nav-height,0px)] pb-2"}`}>
        {error && <p role="alert" className="mb-2 max-h-24 overflow-y-auto border-l-4 border-red bg-red/5 px-3 py-2 text-sm text-red">{error}</p>}
        <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
          <div className="text-xs md:text-sm">
            <div>Subtotal <b className="tabular-nums">{formatUSD(subtotal)}</b></div>
            {discountBps > 0 && <div className="text-gray-500">First purchase −{discountBps / 100}% is applied at confirmation</div>}
          </div>
          <button className="btn-primary shrink-0" disabled={pending || !lines.length} onClick={review}>{pending ? "Adding…" : "Add to inventory"}</button>
        </div>
      </div>
    </div>
  );
}
