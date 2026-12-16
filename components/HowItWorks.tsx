"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { HelpCircle } from "lucide-react";

/** One stop of the tour: highlights the element `[data-tour="target"]` (if it is on screen) and explains it. */
type Step = { target?: string; path?: string; title: string; body: string };

const PEN: Step[] = [
  { title: "Welcome", body: "A short walk through everything you use. Press Next, or Skip any time." },
  { target: "nav:/inventory", path: "/inventory", title: "Stock", body: "The pens and kits you hold, grouped by the store they belong to. Click a store on the left to see only its goods. Low and Out tell you what to restock." },
  { target: "sell", path: "/inventory", title: "Sell", body: "To take units for yourself: press Sell, pick products from any store (your picks stay when you switch store), pay the total by Wise, then press I have paid. After paying, message Enzo on +84 82 688 8108 with a screenshot." },
  { target: "my-sales", path: "/inventory", title: "After you pay", body: "Your stock goes down at once and the admin is told. Under Your sales you see Waiting for admin to confirm, then Payment confirmed. When replacement goods arrive and you counted them under Incoming goods, tap the red to replace tag on that product, or press Goods replaced on the sale." },
  { target: "nav:/receiving", path: "/receiving", title: "Incoming goods", body: "A red number here means goods are on their way. Open it when a parcel arrives." },
  { target: "receive-form", path: "/receiving", title: "Count and confirm", body: "Count what arrived, fix the numbers if they differ, then press Mark received. The units are added to your stock." },
  { target: "nav:/fulfillment", path: "/fulfillment", title: "Orders", body: "Customer orders that contain pens or kits. Open one to see the customer and address. Press Order received when you start packing, then enter carrier and tracking number and press Ship. Each kit you ship earns $10." },
  { target: "nav:/earnings", path: "/earnings", title: "Earnings", body: "What you earned per day from shipped kits, what was paid, and a button to request a payout." },
  { target: "bell", title: "Notifications", body: "Incoming goods, payment confirmations and payouts show here, and pages refresh by themselves. That is the whole tour. Press ? any time to see it again." },
];
const VIAL: Step[] = [
  { title: "Welcome", body: "A short walk through everything you use. Press Next, or Skip any time." },
  { target: "nav:/fulfillment", path: "/fulfillment", title: "Orders to ship", body: "Customer orders with vials, packed from your stock. Open one, press Packed, then enter the tracking number and ship. The customer details are already there. Pens and kits in the same order are packed and shipped separately by the pen warehouse, you only handle the vials." },
  { target: "nav:/receiving", path: "/receiving", title: "Incoming goods", body: "When the admin buys vials for a store they wait here. Count what arrived and press Mark received. Only received vials are in your stock and can be shipped." },
  { target: "nav:/inventory", path: "/inventory", title: "Stock", body: "The vials you hold, and each store's share. If a count does not match the shelf, open the item and press Report mismatch." },
  { target: "nav:/earnings", path: "/earnings", title: "Earnings", body: "Each vial you pack and ship earns $10. See it per day here and request a payout." },
  { target: "bell", title: "Notifications", body: "New orders and payouts show here, and pages refresh by themselves. Press ? any time to see this tour again." },
];
const ADMIN: Step[] = [
  { title: "Welcome", body: "A short walk through the admin tools. Press Next, or Skip any time." },
  { target: "nav:/overview", path: "/overview", title: "Home", body: "Orders to pack, orders on hold and the stores that need attention. Orders over credit wait here for your approval." },
  { target: "nav:/fulfillment", path: "/fulfillment", title: "Orders to ship", body: "Every customer order and where it stands." },
  { target: "nav:/warehouse/gp", path: "/warehouse/gp", title: "GP warehouse", body: "Vials: orders waiting, shipped, and what is in stock." },
  { target: "nav:/warehouse/ashton", path: "/warehouse/ashton", title: "Ashton warehouse", body: "Pens and kits. When Ashton pays by Wise, confirm the money here with Money received. Ashton then receives the replacement goods and marks them replaced." },
  { target: "bell", title: "Notifications", body: "New orders, top-up requests and Ashton sales show here. Press ? any time to see this tour again." },
];
const PARTNER = (home: string): Step[] => [
  { title: "Welcome", body: "A short walk through your store. Press Next, or Skip any time." },
  { target: "nav:" + home + "/dashboard", path: home + "/dashboard", title: "Dashboard", body: "Your deposit, your stock and your orders in one place. Add funds here when your balance runs low. You can owe up to $10,000 at most." },
  { target: "stock-panel", path: home + "/dashboard", title: "Your stock", body: "What you hold. Out and Low items come first, press Reorder to buy more." },
  { target: "add-order", path: home + "/dashboard", title: "Add a customer order", body: "Pick the customer and the products from your stock. The order ships and you get the tracking number when it leaves." },
  { target: "nav:" + home + "/inventory", path: home + "/inventory", title: "Inventory", body: "Buy stock at wholesale with Add inventory. Changed your mind? Press Undo purchase within 24 hours, if the units are still unused." },
  { target: "nav:" + home + "/orders", path: home + "/orders", title: "Orders", body: "Every customer order with its status and tracking." },
  { target: "bell", title: "Notifications", body: "Shipping updates and messages show here. Press ? any time to see this tour again." },
];

// really on screen: sized, not visibility:hidden, and inside the viewport (a closed mobile drawer is sized but off to the left)
const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && r.right > 0 && r.left < window.innerWidth;
};
const find = (t?: string) => (t ? [...document.querySelectorAll(`[data-tour="${t}"]`)].find(visible) : undefined);

/** A "?" button next to the bell: a guided tour that lights up the real buttons and menus and moves between pages. */
export function HowItWorks({ role, kind, home }: { role: string; kind?: string | null; home?: string }) {
  const router = useRouter();
  const path = usePathname();
  const steps = role === "ADMIN" ? ADMIN : role === "FULFILLMENT" ? (kind === "pen" ? PEN : VIAL) : PARTNER(home ?? "");
  const [i, setI] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const drawerByTour = useRef(false); // on a phone the menu lives in a drawer: the tour opens it for menu steps and closes it after
  const step = i === null ? null : steps[i];

  const measure = useCallback(() => {
    const el = find(step?.target);
    setBox(el ? el.getBoundingClientRect() : null);
  }, [step]);

  // go to the step's page, then wait for its element (it may not exist: the card is then shown in the middle)
  useEffect(() => {
    if (!step) return;
    if (step.path && path !== step.path) router.push(step.path);
  }, [step, path, router]);
  useLayoutEffect(() => {
    if (!step) return;
    let tries = 0;
    let opening = false;
    // the phone drawer is opened by the button you can actually see (the header one is hidden on phones)
    const click = (sel: string) => ([...document.querySelectorAll(sel)] as HTMLElement[]).find((b) => b.getBoundingClientRect().width > 0)?.click();
    if (drawerByTour.current && !step.target?.startsWith("nav:")) { click('button[aria-label="Close menu"]'); drawerByTour.current = false; }
    const tick = () => {
      let el = find(step.target);
      if (!el && step.target?.startsWith("nav:") && (!step.path || path === step.path) && !drawerByTour.current && !opening && document.querySelector(`[data-tour="${step.target}"]`)) {
        // wait a moment: the menu closes itself when the page changes, so opening it right away would be undone
        opening = true;
        setTimeout(() => { click('button[aria-controls="main-drawer"][aria-expanded="false"]'); drawerByTour.current = true; }, 400);
        return;
      }
      if (el) { el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior }); measure(); for (const ms of [150, 300, 500]) setTimeout(measure, ms); } // the menu slides in, so measure again once it has settled
      if (el || ++tries > 20) { if (timer.current) clearInterval(timer.current); if (!el) setBox(null); }
    };
    setBox(null);
    tick();
    timer.current = setInterval(tick, 150);
    const on = () => measure();
    window.addEventListener("resize", on);
    window.addEventListener("scroll", on, true);
    return () => { if (timer.current) clearInterval(timer.current); window.removeEventListener("resize", on); window.removeEventListener("scroll", on, true); };
  }, [step, path, measure]);

  const last = i !== null && i === steps.length - 1;
  const below = box ? box.bottom + 190 < window.innerHeight : true;
  const w = typeof window === "undefined" ? 360 : window.innerWidth;
  const cardStyle: React.CSSProperties = box && w >= 640
    ? { position: "fixed", width: 340, left: Math.max(12, Math.min(box.left, w - 352)), ...(below ? { top: box.bottom + 12 } : { bottom: window.innerHeight - box.top + 12 }) }
    : box && box.top + box.height / 2 > window.innerHeight / 2 ? { position: "fixed", left: 12, right: 12, top: 12 } // phone: keep the card off the thing it points at
    : { position: "fixed", left: 12, right: 12, bottom: 12 };
  return (
    <>
      <button className="btn h-10 w-10 shrink-0 px-0" data-tour="help" aria-label="How it works" title="How it works" onClick={() => setI(0)}><HelpCircle size={18} /></button>
      {step && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label="Guided tour">
          {box ? (
            <div aria-hidden className="pointer-events-none fixed border-2 border-red" style={{ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8, boxShadow: "0 0 0 9999px rgba(15,23,42,0.55)" }} />
          ) : <div aria-hidden className="fixed inset-0 bg-slate-900/55" />}
          <div className="z-[81] border border-line border-t-4 border-t-red bg-white p-4 text-sm shadow-lg" style={box ? cardStyle : { position: "fixed", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: "min(380px, calc(100vw - 24px))" }}>
            <div className="mb-1 flex items-center justify-between text-xs text-gray-500"><span>{i! + 1} of {steps.length}</span><button className="font-semibold text-navy underline" onClick={() => setI(null)}>Skip</button></div>
            <h3 className="text-base font-bold text-navy">{step.title}</h3>
            <p className="mt-1 text-gray-700">{step.body}</p>
            <div className="mt-3 flex gap-2">
              <button className="btn min-h-11 flex-1 justify-center" disabled={i === 0} onClick={() => setI(i! - 1)}>Back</button>
              <button className="btn-primary min-h-11 flex-1 justify-center" onClick={() => (last ? setI(null) : setI(i! + 1))}>{last ? "Done" : "Next"}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
