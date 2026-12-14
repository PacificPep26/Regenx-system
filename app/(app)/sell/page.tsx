import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { penWhere } from "@/lib/productKind";
import { storeLevels } from "@/lib/storeStock";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
import { quickSell } from "@/app/actions/sell";

/** Pen warehouse login: tap what was sold. Stock comes off Pure Peptide and admin is told. */
export default async function SellPage() {
  const u = await currentUser();
  if (!u || u.itemKind !== "pen") notFound();
  const source = await db.store.findFirst({ where: { name: { contains: "Pure Peptide", mode: "insensitive" } }, select: { id: true } });
  const products = await db.product.findMany({ where: { active: true, ...penWhere }, orderBy: [{ name: "asc" }, { strength: "asc" }] });
  const levels = source ? await storeLevels(db, source.id, products.map((p) => p.id)) : new Map();
  return (
    <div className="max-w-xl">
      <PageHeader title="Sell pens and kits" />
      <ActionForm action={quickSell} submit="Record sale">
        <ul className="divide-y divide-line border border-line">
          {products.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{p.name} <span className="font-normal text-gray-600">{p.strength}</span></div>
                <div className="text-xs text-gray-500">{levels.get(p.id)?.available ?? 0} in stock</div>
              </div>
              <input name={`q_${p.id}`} type="number" min={0} inputMode="numeric" placeholder="0" className="input w-20 text-right" />
            </li>
          ))}
        </ul>
      </ActionForm>
    </div>
  );
}
