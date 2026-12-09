"use client";

import { useState, type ReactNode } from "react";

export function DetailItems({ items, stockCheck = false }: {
  items: { id: string; search: string; short?: boolean; row: ReactNode }[];
  stockCheck?: boolean;
}) {
  const [q, setQ] = useState("");
  const [shortOnly, setShortOnly] = useState(false);
  const [page, setPage] = useState(1);
  const matches = items.filter((item) => (!shortOnly || item.short) && item.search.toLowerCase().includes(q.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(matches.length / 25));
  const current = Math.min(page, pages);
  const rows = (list: typeof items) => list.map((item) => <li key={item.id} className="py-3">{item.row}</li>);

  return (
    <>
      <div className="print:hidden">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-navy">Items</h3>
          <span className="text-xs text-gray-600">{matches.length} of {items.length} lines</span>
        </div>
        {(items.length > 5 || stockCheck) && (
          <div className="flex flex-wrap items-center gap-2 border-y border-line bg-soft p-2">
            <input type="search" className="input min-w-36 flex-1" placeholder="Find an item…" aria-label="Find an item" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
            {stockCheck && <button type="button" className="btn" aria-pressed={shortOnly} onClick={() => { setShortOnly(!shortOnly); setPage(1); }}>Shortages only ({items.filter((i) => i.short).length})</button>}
          </div>
        )}
        <ul className="divide-y divide-line">{rows(matches.slice((current - 1) * 25, current * 25))}</ul>
        {!matches.length && <p className="py-3 text-sm text-gray-600">No matching items.</p>}
        {pages > 1 && <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-sm">
          <button type="button" className="btn" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
          <span>Page {current} of {pages}</span>
          <button type="button" className="btn" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </div>}
      </div>
      <div className="hidden print:block"><h3 className="label">Items</h3><ul className="divide-y divide-line">{rows(items)}</ul></div>
    </>
  );
}
