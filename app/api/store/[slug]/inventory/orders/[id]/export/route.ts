import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser, isPartner } from "@/lib/auth";
import { boxSize, isPen } from "@/lib/productKind";

export const dynamic = "force-dynamic";

const esc = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^-?\d+(\.\d+)?$/.test(s)) return s; // plain numbers stay numbers (negative discount)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One inventory order as a spreadsheet: product, quantity, unit price, line total, then the totals. GP gets no prices. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  const u = await currentUser();
  if (!u || u.itemKind === "pen") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { slug, id } = await ctx.params;
  const store = await db.store.findUnique({ where: { slug } });
  if (!store || (isPartner(u) && u.storeId !== store.id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const o = await db.inventoryOrder.findUnique({ where: { id }, include: { items: { include: { product: true } } } });
  if (!o || o.storeId !== store.id) return NextResponse.json({ error: "not found" }, { status: 404 });
  const money = u.role !== "FULFILLMENT" && !(u.role === "PARTNER_STAFF" && store.hideAmountsFromStaff);
  const usd = (c: number) => (c / 100).toFixed(2);
  const head = ["Product", "Strength", "Quantity", "Unit", ...(money ? ["Price per unit", "Line total"] : [])];
  const lines = o.items.map((i) => {
    const kit = isPen(i.product.name);
    const per = boxSize(i.product.name);
    const boxed = !kit && i.qty % per === 0;
    const qty = boxed ? i.qty / per : i.qty;
    const unit = kit ? "kit" : boxed ? "box" : "vial";
    const price = i.unitPriceCents * (boxed ? per : 1);
    return [i.product.name, i.product.strength, qty, unit, ...(money ? [usd(price), usd(i.qty * i.unitPriceCents)] : [])].map(esc).join(",");
  });
  const foot = money && o.status !== "DRAFT"
    ? ["", ["", "", "", "", "Subtotal", usd(o.subtotalCents)], ["", "", "", "", `Discount ${o.discountBps / 100}%`, usd(o.totalCents - o.subtotalCents)], ["", "", "", "", "Total", usd(o.totalCents)]].map((r) => (Array.isArray(r) ? r.map(esc).join(",") : r))
    : [];
  return new NextResponse("﻿" + [head.map(esc).join(","), ...lines, ...foot].join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="inventory-order-${store.slug}-${o.number}.csv"` },
  });
}
