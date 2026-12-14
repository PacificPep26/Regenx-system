"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export function StoreLookup({ stores, selected, allLabel = "All stores" }: { stores: { slug: string; name: string }[]; selected?: string; allLabel?: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const term = query.trim().toLowerCase();
  const matches = stores.filter((s) => s.name.toLowerCase().includes(term) || s.slug.includes(term));
  const pick = (slug?: string) => {
    const next = new URLSearchParams(params.toString());
    if (slug) next.set("store", slug); else next.delete("store");
    next.delete("page");
    next.delete("group");
    next.delete("detailPage");
    next.delete("fromPage");
    setOpen(false);
    setQuery("");
    router.replace(`${path}?${next}`, { scroll: false });
  };
  return (
    <div>
      <button type="button" className="btn max-w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="truncate">Store · {stores.find((s) => s.slug === selected)?.name ?? allLabel}</span>
      </button>
      {open && <div className="panel mt-2 space-y-2 p-2">
        <input type="search" className="input" aria-label="Find a store" placeholder="Find a store…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="max-h-56 overflow-y-auto">
          <button type="button" className="btn mb-1 w-full justify-start" onClick={() => pick()}>{allLabel}</button>
          {matches.slice(0, 30).map((s) => <button key={s.slug} type="button" className="btn mb-1 w-full justify-start" onClick={() => pick(s.slug)}><span className="truncate">{s.name}</span></button>)}
          {matches.length > 30 && <p className="p-2 text-xs text-gray-600">Search to narrow {matches.length} matches.</p>}
          {!matches.length && <p className="p-2 text-sm text-gray-600">No matching stores.</p>}
        </div>
      </div>}
    </div>
  );
}
