import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { kindWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { PageHeader, Empty, Money, fmtDate } from "@/components/ui";
import { SaleActions } from "@/components/SaleActions";

/** Admin view of one warehouse: GP ships vials, Ashton ships pens and kits. */
export default async function Warehouse({ params }: { params: Promise<{ kind: string }> }) {
  await requireRole("ADMIN");
  const { kind } = await params;
  if (kind !== "gp" && kind !== "ashton") notFound();
  const pen = kind === "ashton";
  const product = kindWhere(pen ? "pen" : "vial");
  const mine = { items: { some: { product } } };
  const [toPack, packing, shipped, products, source] = await Promise.all([
    db.order.count({ where: { status: "APPROVED", ...mine } }),
    db.order.count({ where: { status: "PACKING", ...mine } }),
    db.order.count({ where: { status: "SHIPPED", ...mine } }),
    db.product.findMany({ where: { active: true, ...product }, orderBy: [{ name: "asc" }, { strength: "asc" }], select: { id: true, name: true, strength: true } }),
    db.store.findFirst({ where: pen ? { isWarehouse: true } : { name: { contains: "Pure Peptide", mode: "insensitive" } }, select: { id: true, slug: true } }),
  ]);
  const levels = source ? await storeLevels(db, source.id, products.map((p) => p.id)) : new Map();
  const sales = pen ? await db.warehouseSale.findMany({ where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 20, include: { items: true } }) : [];
  const storeNames = new Map((await db.store.findMany({ where: { id: { in: sales.flatMap((m) => [...(m.storeId ? [m.storeId] : []), ...m.items.flatMap((i) => (i.storeId ? [i.storeId] : []))]) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  const byId = new Map(products.map((p) => [p.id, p]));
  return (
    <div className="max-w-3xl">
      <PageHeader title={pen ? "Ashton · pens and kits" : "GP · vials"} actions={<Link href="/fulfillment" className="btn">Orders to ship</Link>} />
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[["To pack", toPack], ["Packing", packing], ["Shipped", shipped]].map(([l, n]) => (
          <div key={l as string} className="border border-line border-t-4 border-t-navy p-3 text-center"><div className="text-2xl font-bold">{n}</div><div className="text-xs uppercase text-gray-600">{l}</div></div>
        ))}
      </div>
      <h2 className="label mb-2">{pen ? "Pens and kits in the Ashton warehouse" : "Vials in stock (Pure Peptide stock)"}</h2>
      <ul className="mb-4 divide-y divide-line border border-line">
        {products.filter((p) => (levels.get(p.id)?.available ?? 0) > 0).map((p) => (
          <li key={p.id} className="flex justify-between px-3 py-1.5 text-sm"><span>{p.name} <span className="text-gray-600">{p.strength}</span></span><b>{levels.get(p.id)?.available ?? 0}</b></li>
        ))}
        {!products.some((p) => (levels.get(p.id)?.available ?? 0) > 0) && <li className="px-3 py-3 text-sm text-gray-500">Nothing in stock.</li>}
      </ul>
      {pen && (
        <>
          <h2 className="label mb-2">Ashton sales paid by Wise</h2>
          {!sales.length ? <Empty>No sales yet.</Empty> : (
            <ul className="divide-y divide-line border border-line">
              {sales.map((m) => (
                <li key={m.id} className="space-y-1 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2"><b>Sale #{m.number} · <Money cents={m.totalCents} />{(() => { const ids = [...new Set([...(m.storeId ? [m.storeId] : []), ...m.items.flatMap((i) => (i.storeId ? [i.storeId] : []))])]; return ids.length ? ` · ${ids.map((x) => storeNames.get(x) ?? "").join(", ")}` : ""; })()}</b><span className="text-xs text-gray-600">{fmtDate(m.createdAt)}</span></div>
                  <div className="text-xs text-gray-700">{m.items.map((i) => `${i.qty}x ${byId.get(i.productId)?.name ?? ""} ${byId.get(i.productId)?.strength ?? ""}`.trim()).join(", ")}</div>
                  {m.status === "PAID_REPORTED" ? <SaleActions id={m.id} /> : <span className={`text-xs font-semibold ${m.restockedAt ? "text-ok" : "text-warn"}`}>{m.restockedAt ? "Money received · goods replaced" : "Money received · replacement goods not confirmed yet"}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
