import Link from "next/link";
import { db } from "@/lib/db";
import { scopeKind, scopeProduct } from "@/lib/scope";
import { requireOps } from "@/lib/auth";
import { orderWhere, orderSort, SORT_OPTIONS } from "@/lib/orderQuery";
import { pageOf, flat, str, type SP } from "@/lib/query";
import { viewsFor } from "@/lib/views";
import { FilterBar } from "@/components/FilterBar";
import { ViewToggle } from "@/components/ViewToggle";
import { OrderTable, OrderBoard, orderSelect, type OrderRow } from "@/components/OrderViews";
import { PageHeader, Pager, statusLabel } from "@/components/ui";
import { US_STATES } from "@/lib/schemas";

const FLOW = ["APPROVED", "PACKING", "SHIPPED", "DELIVERED"] as const;

export default async function FulfillmentPage({ searchParams }: { searchParams: Promise<SP> }) {
  const u = await requireOps("ADMIN", "FULFILLMENT");
  const sp = await searchParams;
  // GP only ever sees orders that cleared credit; default to open work
  // GP only ever sees orders that cleared credit; admin also sees orders held for overage approval
  const flow: readonly string[] = u.role === "ADMIN" ? ["ON_HOLD", ...FLOW] : FLOW;
  const hours = str(sp, "late") === "48" ? 48 : str(sp, "late") === "24" ? 24 : null;
  const where = orderWhere(sp.status ? sp : { ...sp, status: "APPROVED,PACKING" }, hours
    ? { status: { in: ["APPROVED", "PACKING"] }, approvedAt: { lte: new Date(Date.now() - hours * 3600_000) } }
    : { status: { in: flow as (typeof FLOW)[number][] } });
  // a warehouse login that only handles pens/kits sees only orders that contain one
  // in an order shipped in two parcels, a login whose own parcel is already out no longer sees it among the open work
  const sk = scopeKind(u);
  const openOnly = !(str(sp, "status") ?? "APPROVED,PACKING").split(",").some((s) => s === "SHIPPED" || s === "DELIVERED");
  const scoped = sk ? { AND: [where, { items: { some: { product: scopeProduct(u) } } }, ...(openOnly ? [{ NOT: { parts: { some: { kind: sk, status: { in: ["SHIPPED" as const, "DELIVERED" as const] } } } } }] : [])] } : where;
  const board = str(sp, "view") === "board";
  const { page, skip, take } = pageOf(sp);
  const [raw, count, stores, views] = await Promise.all([
    db.order.findMany({ where: scoped, orderBy: [orderSort(sp.sort ? sp : { ...sp, sort: "createdAt_asc" }), { id: "asc" }], select: { ...orderSelect, parts: { select: { kind: true, status: true } } }, skip: board ? 0 : skip, take: board ? 300 : take }),
    db.order.count({ where: scoped }),
    db.store.findMany({ where: { isWarehouse: false }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    viewsFor(u.id, "fulfillment"),
  ]);
  // a two-parcel order shows the status of the viewer's own parcel
  const rows = raw.map((o) => ({ ...o, status: (sk && o.parts.find((p) => p.kind === sk)?.status) || o.status }));
  const href = (o: OrderRow) => o.status === "ON_HOLD" && o.store ? `/s/${o.store.slug}/orders/${o.id}` : `/fulfillment/${o.id}`;
  return (
    <div>
      <PageHeader title="Fulfillment" actions={u.itemKind === "pen" ? <Link href="/sell" className="btn-primary">Sell pens</Link> : undefined} />
      <FilterBar
        database="fulfillment"
        views={views}
        fields={[
          { type: "search", key: "q", placeholder: "Search #, store, customer, SKU, tracking…" },
          { type: "multi", key: "status", label: "Status", options: flow.map((s) => ({ value: s, label: statusLabel(s) })) },
          { type: "select", key: "store", label: "Store", options: stores.map((s) => ({ value: s.slug, label: s.name })) },
          { type: "date", from: "from", to: "to", label: "Created" },
          { type: "date", from: "sfrom", to: "sto", label: "Shipped" },
          { type: "select", key: "region", label: "Ship state", options: US_STATES.map((s) => ({ value: s, label: s })) },
          { type: "select", key: "carrier", label: "Carrier", options: ["USPS", "UPS", "FedEx", "DHL"].map((c) => ({ value: c, label: c })) },
          { type: "select", key: "sort", label: "Sort", options: SORT_OPTIONS },
        ]}
        right={<ViewToggle />}
      />
      <div className="mb-2 text-sm text-gray-600">{count} order(s){hours ? ` · Waiting over ${hours}h` : ""}</div>
      {board && count > rows.length && <p className="mb-2 text-sm text-gray-600">Showing {rows.length} on the board. Switch to Table to browse all matches.</p>}
      {board ? (
        <OrderBoard rows={rows} href={href} showMoney={u.role === "ADMIN"} showStore statuses={flow} />
      ) : (
        <>
          <OrderTable rows={rows} href={href} showMoney={u.role === "ADMIN"} showStore />
          <Pager page={page} pages={Math.ceil(count / take)} params={flat(sp)} />
        </>
      )}
    </div>
  );
}
