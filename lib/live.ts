// Realtime: a change on the server becomes a "tick" for exactly the people whose screens show that data.
// Ticks carry only topic names, never data: the browser re-reads its page through the normal authorized path.
// shortcut: in-memory bus, one server instance (Railway today); with several instances use Postgres LISTEN/NOTIFY or Redis pub/sub here.
import { db } from "./db";
import { isPen } from "./productKind";

type Fn = (topics: string[]) => void;
const g = globalThis as unknown as { __live?: Set<Fn> };
const subs: Set<Fn> = (g.__live ??= new Set());

export function subscribe(fn: Fn) {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

const DELAY = 300; // let the writing transaction commit before anyone re-reads

/** Send a tick on these topics (after the commit delay). */
export function emit(topics: string[]) {
  const t = [...new Set(topics)];
  if (!t.length) return;
  setTimeout(() => subs.forEach((f) => f(t)), DELAY).unref?.();
}

const kinds = (names: string[]) => {
  const pen = names.some(isPen);
  const vial = names.some((n) => !isPen(n));
  return [...(pen || !names.length ? ["kind:pen"] : []), ...(vial || !names.length ? ["kind:vial"] : [])];
};
const base = ["admin", "ops"]; // admin and packers without a kind follow everything

/** Which topics an audited change touches. Looks the record up once; unknown records fall back to the staff topics. */
export async function topicsFor(action: string, entity: string, id: string): Promise<string[]> {
  try {
    if (entity === "Order") {
      const o = await db.order.findUnique({ where: { id }, select: { storeId: true, items: { select: { product: { select: { name: true } } } } } });
      return o ? [...base, `store:${o.storeId}`, ...kinds(o.items.map((i) => i.product.name))] : base;
    }
    if (entity === "InventoryOrder") {
      const o = await db.inventoryOrder.findUnique({ where: { id }, select: { storeId: true, items: { select: { product: { select: { name: true } } } } } });
      // the warehouse counting goods is internal: the store is not told through this channel
      return o ? [...base, ...(action.startsWith("warehouse.") ? [] : [`store:${o.storeId}`]), ...kinds(o.items.map((i) => i.product.name))] : base;
    }
    if (entity === "WarehouseSale") return [...base, "kind:pen"]; // partners must never see what the warehouse takes
    if (entity === "GpPayout") {
      const p = await db.gpPayout.findUnique({ where: { id }, select: { requestedById: true } });
      return [...base, ...(p ? [`user:${p.requestedById}`] : [])];
    }
    if (entity === "TopUpRequest") {
      const t = await db.topUpRequest.findUnique({ where: { id }, select: { storeId: true } });
      return [...base, ...(t ? [`store:${t.storeId}`] : [])];
    }
    if (entity === "Customer") {
      const c = await db.customer.findUnique({ where: { id }, select: { storeId: true } });
      return [...base, ...(c ? [`store:${c.storeId}`] : [])];
    }
    if (entity === "Store") return [...base, `store:${id}`, "kind:pen", "kind:vial"];
    if (entity === "Product") return [...base, "catalog", "kind:pen", "kind:vial"];
    return base;
  } catch {
    return base;
  }
}

/** Called from audit(): resolve the topics after the commit delay, then tick. */
export function emitFor(action: string, entity: string, id: string) {
  setTimeout(async () => emitNow(await topicsFor(action, entity, id)), DELAY).unref?.();
}
const emitNow = (t: string[]) => subs.forEach((f) => f([...new Set(t)]));

/** Topics for a notification row: the same people who get the bell get the tick. */
export function topicsForNotification(n: { audience: "ADMIN" | "FULFILLMENT" | "STORE"; storeId?: string | null; userId?: string; kind?: "pen" | "vial" }) {
  if (n.audience === "ADMIN") return ["admin"];
  if (n.audience === "STORE") return n.storeId ? [`store:${n.storeId}`] : [];
  if (n.userId) return [`user:${n.userId}`];
  return n.kind ? [`kind:${n.kind}`, "ops"] : ["kind:pen", "kind:vial", "ops"];
}

/** What a signed-in user listens to. Fixed by the server from who they are; the browser cannot ask for more. */
export function topicsForUser(u: { id: string; role: string; storeId?: string | null; itemKind?: string | null }) {
  const own = [`user:${u.id}`, "catalog"];
  if (u.role === "ADMIN") return ["admin", ...own];
  if (u.role === "FULFILLMENT") return u.itemKind === "pen" || u.itemKind === "vial" ? [`kind:${u.itemKind}`, ...own] : ["ops", "kind:pen", "kind:vial", ...own];
  return [...(u.storeId ? [`store:${u.storeId}`] : []), ...own];
}
