import { db } from "@/lib/db";
import { requireOps } from "@/lib/auth";
import { inventoryList } from "@/lib/inventoryList";
import { StoreStockList } from "@/components/StoreStockList";
import { SellModal } from "@/components/SellModal";
import { PageHeader } from "@/components/ui";
import { penWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { warehouseStore, warehouseHeld, wholesalePrices } from "@/lib/warehouse";
import { WISE_FEE_CENTS } from "@/lib/constants";
import Link from "next/link";
import { ReplaceBadge } from "@/components/ReplaceBadge";
import { ReplacedButton } from "@/components/ReplacedButton";
import { str, type SP } from "@/lib/query";

export default async function AllInventory({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireOps("ADMIN", "FULFILLMENT");
  const pen = user.itemKind === "pen"; // the pen warehouse sees only its own pens and kits
  if (pen) {
    const sp = { ...(await searchParams), type: "pen" };
    const w = await warehouseStore(db, "pen");
    // default: pens and kits per store; the other tab: what the warehouse physically holds
    const pickedSlug = str(sp, "store");
    const [rows, products] = await Promise.all([db.storeStock.findMany({ where: { store: { isWarehouse: false, inventoryMode: true, ...(pickedSlug ? { slug: pickedSlug } : {}) }, product: penWhere }, include: { store: { select: { name: true } }, product: { select: { name: true, strength: true } } }, orderBy: [{ store: { name: "asc" } }, { product: { name: "asc" } }] }), db.product.findMany({ where: { active: true, ...penWhere }, orderBy: [{ name: "asc" }, { strength: "asc" }], select: { id: true, name: true, strength: true } })]);
    const partners = await db.store.findMany({ where: { isWarehouse: false, inventoryMode: true }, orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } });
    const mine = await storeLevels(db, w.id, products.map((p) => p.id)); // what the warehouse really holds caps what it can take
    const stores = await Promise.all(partners.map(async (s) => {
      const [lv, prices] = await Promise.all([storeLevels(db, s.id, products.map((p) => p.id)), wholesalePrices(db, products.map((p) => p.id), s.id)]);
      return { ...s, items: products.map((p) => ({ ...p, have: Math.min(lv.get(p.id)?.available ?? 0, mine.get(p.id)?.available ?? 0), wh: mine.get(p.id)?.available ?? 0, priceCents: prices.get(p.id) ?? 0 })).filter((p) => p.have > 0) };
    }));
    const mySales = await db.warehouseSale.findMany({ where: { warehouseId: w.id }, orderBy: { createdAt: "desc" }, take: 20, include: { items: true } });
    const storeName = new Map(partners.map((x) => [x.id, x.name]));
    // taken for sales that are paid but not yet replaced, per store
    const owed = new Map<string, Map<string, number>>();
    for (const m of mySales) if (m.status === "CONFIRMED" && !m.restockedAt) for (const i of m.items.filter((x) => !x.restockedAt)) { const sn = storeName.get(i.storeId ?? m.storeId ?? "") ?? "Store"; const g = owed.get(sn) ?? new Map<string, number>(); g.set(i.productId, (g.get(i.productId) ?? 0) + i.qty); owed.set(sn, g); }
    const names = new Map(products.map((p) => [p.id, `${p.name} ${p.strength}`]));
    const show = (r: { storeId: string; productId: string }) => (mine.get(r.productId)?.available ?? 0) > 0 || owedLine.has(`${r.storeId}:${r.productId}`);
    const owedLine = new Map<string, number>(); // storeId:productId -> units still to replace
    for (const m of await db.warehouseSale.findMany({ where: { status: "CONFIRMED", restockedAt: null }, include: { items: true } })) for (const i of m.items.filter((x) => !x.restockedAt)) { const k = `${i.storeId ?? m.storeId}:${i.productId}`; owedLine.set(k, (owedLine.get(k) ?? 0) + i.qty); }
    return (
      <div className="space-y-4">
        <PageHeader title="Stock" actions={<div className="flex flex-wrap gap-2"><Link href="/receiving" className="btn">Incoming goods</Link><span data-tour="sell" className="inline-flex"><SellModal stores={stores} feeCents={WISE_FEE_CENTS} /></span></div>} />
        <div className="space-y-4">
          {pickedSlug && <Link href="/inventory" className="inline-flex min-h-9 items-center text-sm font-semibold text-navy underline">Showing one store · Show all stores</Link>}
          {[...new Set(rows.filter((r) => show(r)).map((r) => r.store.name))].map((name) => (
            <section key={name}>
              <h2 className="label mb-2">{name}</h2>
              <ul className="divide-y divide-line border border-line">
                {rows.filter((r) => r.store.name === name && show(r)).map((r) => { const avail = Math.min(r.onHand - r.reserved, mine.get(r.productId)?.available ?? 0); return (
                  <li key={r.storeId + r.productId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 break-words"><b className="text-navy">{r.product.name}</b> <span className="text-gray-600">{r.product.strength}</span></span>
                    <span className="flex shrink-0 items-center gap-2">{(owedLine.get(`${r.storeId}:${r.productId}`) ?? 0) > 0 && <ReplaceBadge storeId={r.storeId} productId={r.productId} qty={owedLine.get(`${r.storeId}:${r.productId}`) ?? 0} />}{avail <= 0 ? <span className="text-xs font-semibold text-red">Out</span> : avail <= 5 ? <span className="text-xs font-semibold text-warn">Low</span> : null}<b className="tabular-nums text-navy">{avail}</b></span>
                  </li>); })}
              </ul>
            </section>
          ))}
          {!rows.some((r) => show(r)) && <p className="border border-line px-3 py-6 text-center text-sm text-gray-500">Nothing received yet. Count incoming goods first.</p>}
        </div>
        {mySales.length > 0 && (
          <section data-tour="my-sales">
            <h2 className="label mb-2">Your sales</h2>
            {owed.size > 0 && (
              <div className="mb-3 border-l-4 border-warn bg-soft px-3 py-2 text-sm">
                <p className="font-semibold text-navy">Taken and paid, waiting to be replaced</p>
                {[...owed].map(([sn, g]) => <p key={sn} className="text-xs text-gray-700"><b>{sn}</b>: {[...g].map(([pid, q]) => `${q}x ${names.get(pid) ?? ""}`.trim()).join(", ")}</p>)}
                <p className="mt-1 text-xs text-gray-600">When the replacement goods arrive and you have counted them under Incoming goods, press Goods replaced on the sale.</p>
              </div>
            )}
            <ul className="divide-y divide-line border border-line">
              {mySales.map((m) => (
                <li key={m.id} className="space-y-0.5 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2"><b>Sale #{m.number} · ${(m.totalCents / 100).toFixed(2)}</b><span className={`text-xs font-semibold ${m.status === "CANCELLED" ? "text-red" : m.status === "CONFIRMED" && m.restockedAt ? "text-ok" : "text-warn"}`}>{m.status === "CANCELLED" ? "Cancelled, units returned" : m.status === "CONFIRMED" ? (m.restockedAt ? "Done, goods replaced" : "Payment confirmed · waiting for replacement goods") : "Waiting for admin to confirm"}</span></div>
                  <ul className="text-xs text-gray-600">{m.items.map((i) => <li key={i.id}>{i.qty}x {names.get(i.productId) ?? ""} <span className="text-gray-500">· taken from {storeName.get(i.storeId ?? m.storeId ?? "") ?? "store"}</span></li>)}</ul>
                  {m.status === "CONFIRMED" && !m.restockedAt && <ReplacedButton id={m.id} />}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }
  const vialOnly = user.itemKind === "vial"; // the vial packer never sees pens or the pen warehouse
  const sp = vialOnly ? { ...(await searchParams), type: "vial" } : await searchParams;
  const held = vialOnly ? await warehouseHeld("vial") : [];
  const [data, stores] = await Promise.all([
    inventoryList(sp, undefined, true),
    db.store.findMany({ where: { inventoryMode: true, isWarehouse: false }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
  ]);
  return (
    <div className="space-y-4">
      <PageHeader title={vialOnly ? "Stock" : "Store inventory at GP"} actions={vialOnly ? <Link href="/receiving" className="btn">Incoming goods</Link> : undefined} />
      {vialOnly && (
        <section>
          <h2 className="label mb-2">In your warehouse</h2>
          <ul className="divide-y divide-line border border-line">
            {held.map((r) => <li key={r.id} className="flex justify-between px-3 py-2 text-sm"><span><b className="text-navy">{r.name}</b> <span className="text-gray-600">{r.strength}</span></span><b className="tabular-nums text-navy">{r.qty}</b></li>)}
            {!held.length && <li className="px-3 py-6 text-center text-sm text-gray-500">Nothing received yet. Count incoming goods first.</li>}
          </ul>
          <h2 className="label mb-2 mt-4">By store</h2>
        </section>
      )}
      <StoreStockList data={data} base="/inventory" sp={sp} stores={stores} lockType={vialOnly} canReport={user.role === "FULFILLMENT"} canAdjust={user.role === "ADMIN"} />
    </div>
  );
}
