import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { inventoryList, inventoryStatuses, inventoryTypes } from "@/lib/inventoryList";
import { flat, type SP } from "@/lib/query";
import { FilterBar } from "./FilterBar";
import { ReportMismatchButton } from "./ReportMismatchButton";
import { StockRowActions } from "./StockRowActions";
import { StoreLookup } from "./StoreLookup";
import { Empty, Money, Pager } from "./ui";
import { effectiveMinimum } from "@/lib/storeStock";

type Data = Awaited<ReturnType<typeof inventoryList>>;

export function InventoryNumbers({ stats, showValue, acrossStores = false }: { stats: Data["stats"]; showValue?: boolean; acrossStores?: boolean }) {
  const numbers = [["SKUs", stats.skus], ["On hand", stats.onHand], ["Reserved", stats.reserved], ["Available", stats.onHand - stats.reserved]] as const;
  return (
    <div className="border border-line bg-white">
      <dl className="grid grid-cols-4 divide-x divide-line text-center">
        {numbers.map(([label, value]) => <div key={label} className="min-w-0 px-1 py-1.5"><dt className="text-[10px] font-medium text-gray-600 sm:text-xs">{label}</dt><dd className="break-words text-base font-bold tabular-nums text-navy">{value.toLocaleString("en-US")}</dd></div>)}
      </dl>
      {(showValue || acrossStores) && <div className="flex items-center justify-between gap-2 border-t border-line bg-soft px-2.5 py-1 text-xs text-gray-600">
        {showValue ? <><span>Stock value (list)</span><Money cents={stats.value} className="font-semibold text-navy" /></> : <><span>Stores with stock</span><b className="text-navy">{stats.stores}</b></>}
      </div>}
    </div>
  );
}

const typeLabel = { all: "All", vial: "Vials", pen: "Pens & kits" };
const statusLabel = { all: "All", out: "Out of stock", low: "Low stock", attention: "Needs attention" };
const badge = (rank: number) => rank < 2 ? <span className={`border px-1.5 py-0.5 text-xs ${rank === 0 ? "border-red text-red" : "border-warn text-warn"}`}>{rank === 0 ? "Out" : "Low"}</span> : null;

export function StoreStockList({ data, base, sp, stores, showValue, canReorder, canSetMinimum, canAdjust, canReport, toolbar, lockType, allLabel }: {
  data: Data; base: string; sp: SP; stores?: { slug: string; name: string }[]; showValue?: boolean;
  canReorder?: boolean; canSetMinimum?: boolean; canAdjust?: boolean; canReport?: boolean; toolbar?: React.ReactNode; lockType?: boolean; allLabel?: string;
}) {
  const params = flat(sp);
  const href = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, add: undefined, reorder: undefined, ...patch })) if (value) next.set(key, value);
    return next.size ? `${base}?${next}` : base;
  };
  const listParams = { ...params, group: undefined, detailPage: undefined, fromPage: undefined, add: undefined, reorder: undefined };
  const changeFilter = { group: undefined, detailPage: undefined, fromPage: undefined, page: undefined };
  return (
    <div className="space-y-3">
      <InventoryNumbers stats={data.stats} showValue={showValue} acrossStores={!!stores} />
      {toolbar}
      <div className="flex flex-wrap gap-2">
        {!lockType && inventoryTypes.map((type) => <Link key={type} aria-current={data.type === type ? "page" : undefined}
          className={`btn ${data.type === type ? "border-navy bg-soft font-semibold" : ""}`} href={href({ ...changeFilter, type })}>{typeLabel[type]}</Link>)}
      </div>
      {stores && <StoreLookup stores={stores} selected={data.store} allLabel={allLabel} />}
      <FilterBar key={data.store ?? ""} clearOnFilter={["stock", "group", "detailPage", "fromPage"]} fields={[
        { type: "search", key: "q", placeholder: "Search name, strength or SKU…" },
        { type: "select", key: "status", label: "Stock status", options: inventoryStatuses.filter((s) => s !== "all").map((value) => ({ value, label: statusLabel[value] })) },
      ]} />
      {data.status !== "all" && <Link href={href({ ...changeFilter, stock: undefined, status: undefined })} className="inline-flex min-h-9 items-center text-sm font-semibold text-navy underline">{statusLabel[data.status]} · Clear</Link>}
      {data.groups.length ? (
        <ul className="divide-y divide-line border border-line">{data.groups.map((g) => {
          const open = data.group === g.key;
          const multipleRows = g.skus > 1 || g.stores > 1;
          return (
            <li key={g.key}>
              <Link href={href({ page: String(data.page), fromPage: undefined, detailPage: undefined, group: open ? undefined : g.key })}
                scroll={false} prefetch={false} aria-expanded={open}
                className={`flex min-h-11 items-center gap-2 px-3 py-2 text-sm bg-white hover:bg-soft ${open ? "border-l-2 border-navy pl-2.5" : ""}`}>
                {open ? <ChevronDown size={16} className="shrink-0 text-gray-500" aria-hidden /> : <ChevronRight size={16} className="shrink-0 text-gray-500" aria-hidden />}
                <span className="min-w-0 flex-1 break-words font-semibold text-navy">
                  {g.name}
                  {g.skus === 1 && g.strength && <span className="mt-0.5 block text-xs font-normal text-gray-600">{g.strength}</span>}
                  {(g.skus > 1 || stores) && <span className="mt-0.5 block text-xs font-normal text-gray-600">{[g.skus > 1 ? `${g.skus} SKUs` : null, stores ? `${g.stores} store${g.stores === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</span>}
                </span>
                {badge(g.rank)}
                <span className="shrink-0 text-right text-xs text-gray-600"><b className="block text-base tabular-nums text-navy">{g.onHand - g.reserved}</b>{g.pen ? "kits" : "vials"} available</span>
              </Link>
              {open && (
                <div className="border-t border-line bg-white pl-6 sm:pl-9">
                  {data.detail.length ? (
                    <ul aria-label={`${g.name} stock details`} className="divide-y divide-line">
                      {data.detail.map((r) => (
                        <li key={`${r.storeId}:${r.productId}`} className="py-2.5 pr-3 text-sm">
                          {(g.skus > 1 || stores) && (
                            <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-navy">
                              {g.skus > 1 && <b>{r.strength || "—"}</b>}
                              {stores && <span className="break-words text-gray-700">{r.storeName}</span>}
                            </div>
                          )}
                          <dl className="divide-y divide-line text-xs text-gray-600">
                            {([
                              ["SKU", r.sku],
                              ["On hand", r.onHand],
                              ["Reserved", r.reserved],
                              ...(multipleRows ? [[r.pen ? "Kits available" : "Vials available", r.onHand - r.reserved]] : []),
                            ] as [string, string | number][]).map(([label, value]) => (
                              <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-3 py-1.5">
                                <dt>{label}</dt>
                                <dd className="text-right [overflow-wrap:anywhere] tabular-nums text-navy">{typeof value === "number" ? value.toLocaleString("en-US") : value}</dd>
                              </div>
                            ))}
                          </dl>
                          {(canReorder && r.rank < 2 || canAdjust || canSetMinimum || canReport) && <div className="mt-2 flex flex-wrap gap-2">
                            {canReorder && r.rank < 2 && <Link className="btn-primary" href={href({ group: g.key, page: String(data.page), fromPage: undefined, add: "1", reorder: r.sku })} scroll={false}>Reorder</Link>}
                            {(canAdjust || canSetMinimum) && <StockRowActions storeId={r.storeId} productId={r.productId} name={`${r.name} ${r.strength}`} minimum={effectiveMinimum(r.reorderLevel, r.name)} defaultMinimum={effectiveMinimum(0, r.name)} custom={r.reorderLevel > 0} canAdjust={!!canAdjust} canSetMinimum={!!canSetMinimum} />}
                            {canReport && <ReportMismatchButton storeId={r.storeId} productId={r.productId} name={`${r.name} ${r.strength}`} system={r.onHand} />}
                          </div>}
                        </li>
                      ))}
                    </ul>
                  ) : <Empty>No matching SKU on this page.</Empty>}
                  {data.detailPages > 1 && (
                    <nav aria-label="Stock details pages" className="flex items-center justify-between gap-2 border-t border-line px-2 py-2 text-sm">
                      {data.detailPage > 1 ? <Link className="btn" scroll={false} href={href({ page: String(data.page), fromPage: undefined, detailPage: String(data.detailPage - 1) })}>Previous</Link> : <span />}
                      <span>{data.detailPage} / {data.detailPages}</span>
                      {data.detailPage < data.detailPages ? <Link className="btn" scroll={false} href={href({ page: String(data.page), fromPage: undefined, detailPage: String(data.detailPage + 1) })}>Next</Link> : <span />}
                    </nav>
                  )}
                </div>
              )}
            </li>
          );
        })}</ul>
      ) : <Empty>No matching products.</Empty>}
      <Pager page={data.page} pages={data.pages} params={listParams} />
    </div>
  );
}
