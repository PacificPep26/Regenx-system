import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { kindWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { PageHeader, Empty, fmtDate } from "@/components/ui";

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
    db.store.findFirst({ where: { name: { contains: "Pure Peptide", mode: "insensitive" } }, select: { id: true, slug: true } }),
  ]);
  const levels = source ? await storeLevels(db, source.id, products.map((p) => p.id)) : new Map();
  const sales = pen && source
    ? await db.storeStockMovement.findMany({ where: { storeId: source.id, memo: { startsWith: "Used for RegenX sale" } }, orderBy: { createdAt: "desc" }, take: 20 })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return (
    <div className="max-w-3xl">
      <PageHeader title={pen ? "Ashton · pens and kits" : "GP · vials"} actions={<Link href="/fulfillment" className="btn">Orders to ship</Link>} />
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[["To pack", toPack], ["Packing", packing], ["Shipped", shipped]].map(([l, n]) => (
          <div key={l as string} className="border border-line border-t-4 border-t-navy p-3 text-center"><div className="text-2xl font-bold">{n}</div><div className="text-xs uppercase text-gray-600">{l}</div></div>
        ))}
      </div>
      <h2 className="label mb-2">{pen ? "Pens and kits in stock (Pure Peptide stock)" : "Vials in stock (Pure Peptide stock)"}</h2>
      <ul className="mb-4 divide-y divide-line border border-line">
        {products.map((p) => (
          <li key={p.id} className="flex justify-between px-3 py-1.5 text-sm"><span>{p.name} <span className="text-gray-600">{p.strength}</span></span><b>{levels.get(p.id)?.available ?? 0}</b></li>
        ))}
      </ul>
      {pen && (
        <>
          <h2 className="label mb-2">Ashton sales</h2>
          {!sales.length ? <Empty>No sales yet.</Empty> : (
            <ul className="divide-y divide-line border border-line">
              {sales.map((m) => (
                <li key={m.id} className="flex justify-between px-3 py-1.5 text-sm"><span><b>{-m.onHandDelta}x</b> {byId.get(m.productId)?.name} {byId.get(m.productId)?.strength}</span><span className="text-xs text-gray-600">{fmtDate(m.createdAt)}</span></li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
