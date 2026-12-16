"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Role } from "@prisma/client";
import {
  Bell, Menu, X, LayoutDashboard, Gauge, Truck, Store, FileText, Package, Search,
  Contact, Boxes, Ellipsis, BarChart3, ChevronDown, Wallet, ShieldCheck, UserRound, LogOut, type LucideIcon,
} from "lucide-react";
import { logout } from "@/app/actions/auth";
import { NotificationBell } from "./NotificationBell";
import { HowItWorks } from "./HowItWorks";
import type { Unread } from "@/lib/notify";

export type NavStore = { id: string; slug: string; name: string; health: "green" | "yellow" | "red" | "grey"; showMoney: boolean; inventoryMode: boolean; newOrders: number; owed?: number };

const DOT = { green: "bg-ok", yellow: "bg-warn", red: "bg-red", grey: "bg-gray-300" };
type Item = [href: string, label: string, icon: LucideIcon];

export function Nav({ toShip = 0, role, kind = null, incoming = 0, userName, stores, totalStores = stores.length, unread, legacyStock = false }: { toShip?: number; role: Role; kind?: string | null; incoming?: number; userName: string; stores: NavStore[]; totalStores?: number; unread: Unread; legacyStock?: boolean }) {
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  const path = usePathname();
  const router = useRouter();
  const [live, setLive] = useState<Unread & { newOrders?: Record<string, number> }>(unread);
  const [toast, setToast] = useState<{ title: string; link: string | null } | null>(null);
  const seenLatest = useRef(unread.latest?.id);
  const livePath = useRef(path);
  livePath.current = path;

  // a server render (navigation / refresh) is the freshest truth; adopt it
  useEffect(() => {
    setLive(unread);
    seenLatest.current = unread.latest?.id;
  }, [unread]);

  useEffect(() => {
    let stop = false;
    const idle = () => {
      const el = document.activeElement;
      return !(el instanceof HTMLElement && el.matches("input, textarea, select, [contenteditable]")) && !document.querySelector('[role="dialog"]');
    };
    let pendingRefresh = false;
    let lastRefresh = 0;
    // re-read the open page, at most once a second, and never while the user is typing or a dialog is open
    const refresh = () => {
      if (!idle()) { pendingRefresh = true; return; }
      pendingRefresh = false;
      lastRefresh = Date.now();
      router.refresh();
    };
    const sync = async (reread: boolean) => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/unread", { cache: "no-store" });
        if (!r.ok || stop) return;
        const d: Unread & { newOrders: Record<string, number> } = await r.json();
        setLive(d);
        if (d.latest && d.latest.id !== seenLatest.current) {
          seenLatest.current = d.latest.id;
          // no toast for what the user is already looking at (e.g. the open chat)
          if (d.notifications > 0 && d.latest.link !== livePath.current) setToast({ title: d.latest.title, link: d.latest.link });
        }
        if (reread && Date.now() - lastRefresh > 1000) refresh();
      } catch {
        /* offline: keep last numbers */
      }
    };
    // the server pushes a tick when something this user can see has changed
    const es = new EventSource("/api/live");
    es.onmessage = () => { void sync(true); };
    es.onopen = () => { void sync(true); }; // (re)connected: catch up on what was missed
    // safety net if the stream is blocked: slow poll, and retry a refresh that was held back by typing
    const t = setInterval(() => void sync(true), 60000);
    const held = setInterval(() => { if (pendingRefresh) refresh(); }, 3000); // a refresh held back by typing or a dialog runs as soon as the user is done
    const onVisible = () => { void sync(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      es.close();
      clearInterval(t);
      clearInterval(held);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    setOpen(false);
  }, [path]);

  // frequent items stay on top; rarely-needed admin pages are grouped under "Manage" at the bottom
  const penWarehouse = role === "FULFILLMENT" && kind === "pen"; // Ashton: its own stock, incoming goods and orders, nothing else
  const primary: Item[] =
    penWarehouse
      ? [["/inventory", "Stock", Boxes], ["/receiving", "Incoming goods", Package], ["/fulfillment", "Orders", Truck], ["/earnings", "Earnings", Wallet]]
      : role === "ADMIN"
      ? [["/overview", "Home", LayoutDashboard], ["/fulfillment", "Orders to ship", Truck], ["/reports", "Reports", BarChart3]]
      : role === "FULFILLMENT"
        ? [["/gp", "Home", Gauge], ["/fulfillment", "Orders to ship", Truck], ["/receiving", "Incoming goods", Package], ["/inventory", "Stock", Boxes], ["/earnings", "Earnings", Wallet]]
        : [["/catalog", "Price list", Package]];
  const manage: Item[] =
    penWarehouse
      ? []
      : role === "ADMIN"
      ? [["/stores", "Stores", Store], ["/customers", "Customers", Contact], ...(legacyStock ? ([["/stock", "GP stock", Boxes]] as Item[]) : []), ["/inventory", "Store inventory", Boxes], ["/statements", "Statements", FileText], ["/catalog", "Catalog", Package], ["/topups", "Top-up requests", Wallet], ["/payouts", "GP payouts", Wallet], ["/users", "Users", ShieldCheck], ["/search", "Search", Search]]
      : role === "FULFILLMENT"
        ? [...(legacyStock ? ([["/stock", "GP stock", Boxes]] as Item[]) : []), ["/stores", "Stores", Store], ["/customers", "Customers", Contact], ["/catalog", "Catalog", Package], ["/search", "Search", Search]]
        : [["/search", "Search", Search]];
  const [storeQ, setStoreQ] = useState("");
  const shownStores = stores.filter((x) => x.name.toLowerCase().includes(storeQ.trim().toLowerCase()));
  const owedTotal = stores.reduce((n, x) => n + (x.owed ?? 0), 0);
  const storeAlerts = stores.reduce((n, x) => n + (live.newOrders?.[x.id] ?? x.newOrders), 0);
  // a partner has one store: no collapsible "Stores" group, just the link
  const isPartner = role.startsWith("PARTNER");
  const Wrap: React.ElementType = isPartner ? "div" : "details";
  const manageActive = manage.some(([h]) => path === h || path.startsWith(h + "/"));

  const link = ([href, label, Icon]: Item, indent = false, count = 0) => {
    const active = path === href || (href !== "/" && path.startsWith(href + "/"));
    return (
      <Link
        key={href}
        href={href}
        data-tour={`nav:${href}`}
        onClick={() => setOpen(false)}
        className={`flex items-center gap-2.5 border-l-4 py-2 pr-3 text-sm ${isPartner ? "min-h-11 lg:min-h-0" : ""} ${indent ? "pl-8" : "pl-4"} ${
          active ? "border-red bg-soft font-semibold text-navy" : "border-transparent text-gray-700 hover:bg-hover"
        }`}
      >
        <Icon size={16} strokeWidth={1.75} className="shrink-0" />
        <span className="flex-1">{label}</span>
        {count > 0 && <span className="bg-red px-1.5 text-[11px] font-bold text-white">{count}</span>}
      </Link>
    );
  };
  const partnerStore = isPartner ? stores[0] : undefined;
  const base = partnerStore ? `/s/${partnerStore.slug}` : "";
  const within = (href: string) => path === href || path.startsWith(href + "/");
  const shortcuts: Item[] = partnerStore ? [
    [`${base}/dashboard`, "Dashboard", LayoutDashboard],
    ...((partnerStore.inventoryMode ? [[`${base}/inventory`, "Inventory", Boxes]] : []) as Item[]),
    [`${base}/orders`, "Orders", FileText],
  ] : isPartner ? [] : penWarehouse ? [
    ["/inventory", "Stock", Boxes],
    ["/receiving", "Incoming", Package],
    ["/fulfillment", "Orders", Truck],
    ["/earnings", "Earnings", Wallet],
  ] : [
    [role === "ADMIN" ? "/overview" : "/gp", "Home", LayoutDashboard],
    ["/fulfillment", "Orders", Truck],
    ...((role === "FULFILLMENT" ? [["/receiving", "Incoming", Package]] : []) as Item[]),
    ["/inventory", role === "FULFILLMENT" ? "Stock" : "Inventory", Boxes],
  ];
  const mobileMoreActive = !shortcuts.some(([href]) => within(href));
  const desktopOnly = "lg:hidden";
  useEffect(() => {
    const panel = drawer.current;
    if (!open || !panel) return;
    const compact = window.matchMedia("(width < 64rem)");
    if (!compact.matches) return;
    const trigger = document.activeElement;
    const close = panel.querySelector<HTMLButtonElement>('button[aria-label="Close menu"]');
    close?.focus();
    const onResize = () => { if (!compact.matches) setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const links = [...panel.querySelectorAll<HTMLElement>("a[href], button, input, summary")]
        .filter((node) => node.getClientRects().length);
      const edge = event.shiftKey ? links[0] : links.at(-1);
      if (document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? links.at(-1) : links[0])?.focus();
      }
    };
    compact.addEventListener("change", onResize);
    panel.addEventListener("keydown", onKeyDown);
    return () => {
      compact.removeEventListener("change", onResize);
      panel.removeEventListener("keydown", onKeyDown);
      if (trigger instanceof HTMLElement && trigger.isConnected && compact.matches) trigger.focus();
    };
  }, [open]);
  const bell = <span className="flex items-center gap-2"><HowItWorks role={role} kind={kind} home={partnerStore ? `/s/${partnerStore.slug}` : undefined} /><span data-tour="bell"><NotificationBell unread={live.notifications} /></span></span>;

  return (
    <>
      <header className={`sticky top-0 z-30 flex h-14 items-center justify-between border-b-2 border-red bg-white px-4 print:hidden ${desktopOnly}`}>
        <Link href="/" className="font-bold tracking-wide text-navy">REGENX</Link>
        <div className="flex gap-2">
          {bell}
          <button className={`btn h-11 w-11 px-0 ${shortcuts.length ? "hidden md:inline-flex" : ""}`} aria-label="Menu" aria-controls="main-drawer" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </header>
      {open && <div className={`fixed inset-0 z-30 bg-black/30 ${desktopOnly}`} onClick={() => setOpen(false)} />}
      <aside
        ref={drawer}
        id="main-drawer"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[90vw] flex-col overflow-hidden border-r border-line bg-white transition-transform print:hidden lg:visible lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:translate-x-0 ${open ? "translate-x-0" : "invisible -translate-x-full"}`}
      >
        <div className="flex items-center justify-between border-b-2 border-red px-4 py-4">
          <div>
            <div className="font-bold tracking-wide text-navy">REGENX</div>
            <div className="text-xs text-gray-500">Distribution &amp; Fulfillment</div>
          </div>
          <div className="hidden lg:block">{bell}</div>
          <button type="button" className={`btn h-11 w-11 px-0 ${desktopOnly}`} aria-label="Close menu" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto py-2">
          {partnerStore && (
            <div className="border-b border-line pb-2 lg:hidden">
              {[
                ...shortcuts,
                [`${base}/customers`, "Customers", Contact] as Item,
                [`${base}/${partnerStore.showMoney ? "ledger" : "plan"}`, "Store account", Wallet] as Item,
              ].map((item) => link(item))}
            </div>
          )}
          {primary.map((it) => link(it, false, it[0] === "/receiving" ? incoming : it[0] === "/fulfillment" ? toShip : penWarehouse && it[0] === "/inventory" ? owedTotal : 0))}
          {role === "ADMIN" && (
            <details open className="group mt-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 hover:bg-hover [&::-webkit-details-marker]:hidden">
                <span>Warehouses · 2</span>
                <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
              </summary>
              {[["/warehouse/gp", "GP · vials"], ["/warehouse/ashton", "Ashton · pens"]].map(([h, l]) => (
                <Link key={h} href={h} data-tour={`nav:${h}`} className={`flex items-center gap-2 border-l-4 py-2 pl-3 pr-3 text-sm ${path === h ? "border-red bg-soft font-semibold text-navy" : "border-transparent text-gray-700 hover:bg-hover"}`}>
                  <Boxes size={14} className="shrink-0" />{l}
                </Link>
              ))}
            </details>
          )}
          {stores.length > 0 && (
            <Wrap {...(isPartner ? {} : { open: true })} className="group mt-2">
              {!isPartner && (
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 hover:bg-hover [&::-webkit-details-marker]:hidden">
                <span>Stores · {totalStores}</span>
                <span className="flex items-center gap-2">
                  {storeAlerts > 0 && <span className="bg-red px-1.5 text-[10px] font-bold text-white group-open:hidden">{storeAlerts}</span>}
                  <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                </span>
              </summary>
              )}
              {stores.length > 5 && (
                <div className="px-3 pb-1">
                  <input type="search" className="input h-8 text-xs" placeholder="Filter stores…" value={storeQ} onChange={(e) => setStoreQ(e.target.value)} aria-label="Filter stores" />
                </div>
              )}
              <div className="max-h-[38dvh] overflow-y-auto">
                {shownStores.map((s) => {
                  const base = `/s/${s.slug}`;
                  const inStore = path.startsWith(base + "/") || path === base;
                  const fresh = live.newOrders?.[s.id] ?? s.newOrders;
                  return (
                    <Link key={s.slug} href={penWarehouse ? `/inventory?store=${s.slug}` : `${base}/dashboard`} className={`flex items-center gap-2 border-l-4 py-2 pl-3 pr-3 text-sm ${inStore ? "border-red bg-soft font-semibold text-navy" : "border-transparent text-gray-700 hover:bg-hover"}`}>
                      {!penWarehouse && <span className={`h-2.5 w-2.5 shrink-0 ${DOT[s.health]}`} />}
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                                            {penWarehouse && (s.owed ?? 0) > 0 && <span className="bg-red px-1.5 text-[11px] font-bold text-white" title="Goods to replace">{s.owed}</span>}
                      {!penWarehouse && fresh > 0 && (
                        <span className="flex items-center gap-0.5 bg-red px-1.5 text-[11px] font-bold text-white" title={`${fresh} new order(s)`}>
                          <Bell size={10} strokeWidth={2.5} />
                          {fresh}
                        </span>
                      )}
                    </Link>
                  );
                })}
                {!shownStores.length && <p className="px-4 py-2 text-xs text-gray-500">No match. Use All stores for more.</p>}
              </div>
              {(role === "ADMIN" || role === "FULFILLMENT") && totalStores > stores.length && (
                <Link href="/stores" className="block px-4 py-2 text-sm font-medium text-navy hover:bg-hover">All stores ({totalStores}) →</Link>
              )}
            </Wrap>
          )}
        </nav>
        <div className="safe-footer shrink-0 border-t border-line pt-2">
          {manage.length > 0 && (
            <details key={manageActive ? "open" : "closed"} open={manageActive} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 hover:bg-hover [&::-webkit-details-marker]:hidden">
                More
                <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
              </summary>
              {manage.map((it) => link(it))}
            </details>
          )}
          <div className="px-4 py-1 text-xs text-gray-500">{userName} · {role.replace("_", " ").toLowerCase()}</div>
          {link(["/account", "Account", UserRound])}
          <form action={logout}>
            <button className="flex w-full items-center gap-2.5 py-2 pl-5 text-left text-sm text-red hover:bg-hover">
              <LogOut size={16} strokeWidth={1.75} /> Sign out
            </button>
          </form>
        </div>
      </aside>
      {shortcuts.length > 0 && (
        <nav aria-label={isPartner ? "Store navigation" : "Operations navigation"} className="app-bottom fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white md:hidden print:hidden">
          {shortcuts.map(([href, label, Icon]) => (
            <Link key={href} href={href} data-tour={`nav:${href}`} onClick={() => setOpen(false)} aria-current={within(href) ? "page" : undefined}
              className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs font-semibold ${within(href) ? "border-red bg-soft text-navy" : "border-transparent text-gray-600"}`}>
              <span className="relative"><Icon size={19} aria-hidden />{(() => { const n = href === "/receiving" ? incoming : href === "/fulfillment" ? toShip : penWarehouse && href === "/inventory" ? owedTotal : 0; return n > 0 && <span className="absolute -right-3 -top-2 bg-red px-1 text-[10px] font-bold leading-4 text-white">{n}</span>; })()}</span>
              {label}
            </Link>
          ))}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="main-drawer"
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 border-t-2 text-xs font-semibold ${open || mobileMoreActive ? "border-red bg-soft text-navy" : "border-transparent text-gray-600"}`}>
            <Ellipsis size={19} aria-hidden />
            More
          </button>
        </nav>
      )}
      {toast && (
        <div role="status" className="fixed right-3 top-16 z-[70] w-[calc(100vw-1.5rem)] max-w-sm border border-line border-l-4 border-l-red bg-white p-3 shadow-lg md:top-3">
          <div className="flex items-start gap-2">
            <Bell size={16} className="mt-0.5 shrink-0 text-red" />
            {toast.link ? (
              <Link href={toast.link} onClick={() => setToast(null)} className="flex-1 text-sm font-medium text-navy hover:underline">{toast.title}</Link>
            ) : (
              <span className="flex-1 text-sm font-medium text-navy">{toast.title}</span>
            )}
            <button className="shrink-0 text-gray-400 hover:text-navy" aria-label="Dismiss" onClick={() => setToast(null)}><X size={14} /></button>
          </div>
        </div>
      )}
    </>
  );
}
