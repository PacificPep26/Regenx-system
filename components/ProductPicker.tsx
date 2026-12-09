"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { Flame, Minus, Plus, Search, X } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { boxLabel, boxSize } from "@/lib/productKind";
import { useModal } from "./useModal";
import type { PickProduct } from "./OrderForm";

type Item = PickProduct & { hits?: number; flag?: "out" | "low" | null; available?: number | null };
type Page = { popular: Item[]; items: Item[]; hasMore: boolean };

/**
 * Modal catalog backed by server-side search (/api/store/[slug]/products): only one page of matches is ever
 * loaded, so a catalog of any size stays fast. Products this store orders most lead the empty-search view.
 */
export function ProductPicker({
  slug,
  chosen,
  qty,
  setQty,
  net,
  showMoney,
  stockOnly,
  boxMode,
  onClose,
}: {
  slug: string;
  chosen: Map<string, PickProduct>; // everything already in the order (needed for the "Selected" view)
  qty: Map<string, number>;
  setQty: (p: PickProduct, n: number) => void;
  net: (cents: number) => number;
  showMoney: boolean;
  /** inventory mode: list only what the store has in its own stock */
  stockOnly?: boolean;
  /** inventory purchase: price and quantity are per box (vials) or per kit (pens); qty stays in single units */
  boxMode?: boolean;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [onlyChosen, setOnlyChosen] = useState(false);
  const [kind, setKind] = useState<"vial" | "pen">("vial"); // vials and pens/kits are listed apart so the list stays short
  const [popular, setPopular] = useState<Item[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const sentinel = useRef<HTMLLIElement>(null); // scrolled into view -> load the next page
  const seq = useRef(0); // ignore responses that arrive out of order

  const load = useCallback(async (text: string, p: number) => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const r = await fetch(`/api/store/${slug}/products?q=${encodeURIComponent(text)}&page=${p}&kind=${kind}${stockOnly ? "&stock=1" : ""}`, { cache: "no-store" });
      if (!r.ok || my !== seq.current) return;
      const d: Page = await r.json();
      setPopular(p === 0 ? d.popular : []);
      setItems((prev) => (p === 0 ? d.items : [...prev, ...d.items]));
      setHasMore(d.hasMore);
      setPage(p);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [slug, stockOnly, kind]);

  useEffect(() => {
    const t = setTimeout(() => load(q.trim(), 0), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, load]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || loading) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && load(q.trim(), page + 1), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, page, q, load, items.length]);

  const modal = useModal();

  const nChosen = [...qty.values()].filter(Boolean).length;
  const units = [...qty.values()].reduce((s, n) => s + n, 0);
  const selected: Item[] = [...chosen.values()].filter((p) => qty.get(p.id)).sort((a, b) => a.name.localeCompare(b.name));

  const per = (p: Item) => (boxMode ? boxSize(p.name) : 1);
  const row = (p: Item) => {
    const n = (qty.get(p.id) ?? 0) / per(p); // boxes in box mode, otherwise single units
    return (
      <li key={p.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 text-sm md:flex-nowrap ${n ? "bg-red/5" : ""}`}>
        <div className="min-w-0 basis-full md:flex-1">
          <div className="break-words font-medium">{p.name} <span className="font-normal text-gray-500">{p.strength}</span></div>
          {(p.available != null || (!stockOnly && (p.flag != null || !!p.hits))) && (
            <div className="mt-0.5 flex items-center gap-x-2 text-xs text-gray-400">
              {p.available != null && (
                // inventory mode: what is left, live as the quantity changes
                <span className={`shrink-0 font-semibold ${p.available - n <= 0 ? "text-red" : "text-navy"}`}>
                  {n ? `${p.available - n} left of ${p.available}` : `${p.available} in stock`}
                </span>
              )}
              {!stockOnly && p.flag && (
                <span className={`shrink-0 border px-1 text-[10px] font-semibold uppercase ${p.flag === "out" ? "border-red text-red" : "border-warn text-warn"}`}>
                  {p.flag === "out" ? "out" : "low"}
                </span>
              )}
              {!!p.hits && !stockOnly && (
                <span className="inline-flex shrink-0 items-center gap-0.5 text-red"><Flame size={11} /> {p.hits}×</span>
              )}
            </div>
          )}
        </div>
        {showMoney && (
          <div className="shrink-0 text-left text-sm font-semibold md:text-right tabular-nums text-navy">
            {formatUSD(net(p.basePriceCents * per(p)))}
            {boxMode && <div className="text-[10px] font-normal text-gray-400">per {boxLabel(p.name)}</div>}
          </div>
        )}
        <div className="ml-auto md:ml-0">
          {n === 0 ? (
            <button type="button" className="btn h-11 w-11 px-0 lg:h-9 lg:w-9" aria-label={`Add ${p.name} ${p.strength}`} onClick={() => setQty(p, per(p))}><Plus size={16} /></button>
          ) : (
            <div className="flex items-center">
              <button type="button" className="btn h-11 w-11 px-0 lg:h-9 lg:w-9" aria-label="Decrease" onClick={() => setQty(p, (n - 1) * per(p))}><Minus size={14} /></button>
              <input className="input h-11 w-14 text-center lg:h-9" inputMode="numeric" value={n} onChange={(e) => setQty(p, (parseInt(e.target.value) || 0) * per(p))} aria-label={`Quantity ${p.name} ${p.strength}`} />
              <button type="button" className="btn h-11 w-11 px-0 lg:h-9 lg:w-9" aria-label="Increase" onClick={() => setQty(p, (n + 1) * per(p))}><Plus size={14} /></button>
            </div>
          )}
        </div>
      </li>
    );
  };

  const heading = (text: string, icon?: React.ReactNode) => (
    <li className="sticky top-0 z-10 flex items-center gap-1 border-b border-line bg-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{icon}{text}</li>
  );

  return createPortal(
    <dialog ref={modal} role="dialog" aria-label="Add products" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="touch-dialog full-phone-dialog fixed m-0 w-full max-w-none overflow-hidden bg-white text-navy backdrop:bg-black/40 md:inset-0 md:m-auto md:h-[85dvh] md:max-w-2xl md:border md:border-line">
      <div className="flex h-full min-h-0 flex-col border-t-4 border-t-navy">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <h2 className="font-bold text-navy">Add products</h2>
          <button type="button" className="btn h-11 w-11 px-0" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="flex gap-2 border-b border-line p-3">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-gray-400" />
            <input className="input pl-9" type="search" aria-label="Search products" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button type="button" className={`btn ${onlyChosen ? "border-navy bg-navy text-white hover:bg-navy" : ""}`} onClick={() => setOnlyChosen(!onlyChosen)}>
            Selected{nChosen ? ` (${nChosen})` : ""}
          </button>
        </div>

        {!onlyChosen && (
          <div className="flex border-b border-line text-sm font-semibold" role="tablist">
            {([["vial", "Vials"], ["pen", "Pens & kits"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`min-h-11 flex-1 border-b-4 px-3 py-2 ${kind === k ? "border-red text-navy" : "border-transparent text-gray-500 hover:bg-hover"}`}>{label}</button>
            ))}
          </div>
        )}

        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain">
          {onlyChosen ? (
            <>
              {selected.map(row)}
              {!selected.length && <li className="p-6 text-center text-sm text-gray-500">Nothing selected yet.</li>}
            </>
          ) : (
            <>
              {popular.length > 0 && heading("Frequently ordered", <Flame size={12} className="text-red" />)}
              {popular.map(row)}
              {popular.length > 0 && heading("All products")}
              {items.map(row)}
              {!loading && !items.length && !popular.length && <li className="p-6 text-center text-sm text-gray-500">No products match.</li>}
              {loading && <li className="p-4 text-center text-xs text-gray-400">Loading…</li>}
              {hasMore && !loading && <li ref={sentinel} className="h-8" aria-hidden />}
            </>
          )}
        </ul>

        <div className="flex items-center justify-between safe-footer shrink-0 gap-2 border-t border-line bg-soft px-3 pt-3">
          <span className="text-sm text-gray-600">{nChosen} product(s) · {boxMode ? [...chosen.values()].reduce((t, p) => t + (qty.get(p.id) ?? 0) / boxSize(p.name), 0) : units} {boxMode ? "box/kit(s)" : "unit(s)"}</span>
          <button type="button" className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
