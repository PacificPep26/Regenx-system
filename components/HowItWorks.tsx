"use client";

import { useState } from "react";
import { HelpCircle, X } from "lucide-react";

type Step = { title: string; body: string };

const PEN: Step[] = [
  { title: "1. Receive goods", body: "When a purchase is on its way it shows under Incoming goods. Count what arrived, fix the numbers if they differ, then press Mark received. The units are added to your stock." },
  { title: "2. Pack customer orders", body: "New customer orders appear under Orders. Open one to see the customer and address. Press Order received when you start, then enter the carrier and tracking number and press Ship." },
  { title: "3. Sell from your stock", body: "On the Stock page press Sell, choose products and quantities, and pay the total by Wise. After you have sent the money press I have paid. Your stock goes down and the admin is told right away." },
  { title: "4. Check your stock", body: "Stock shows what you hold now. Items marked Low or Out need to be restocked. Tell the admin if a count looks wrong." },
];
const VIAL: Step[] = [
  { title: "1. Orders to ship", body: "New customer orders with vials appear under Orders. Open one to see what to pack and where it goes." },
  { title: "2. Pack and ship", body: "Press Order received when you start. Then enter the carrier, the tracking number and the shipping cost, and press Ship." },
  { title: "3. Keep stock right", body: "Inventory shows each store's stock. If a count does not match the shelf, press Report mismatch so the admin can fix it." },
];
const PARTNER: Step[] = [
  { title: "1. Add funds", body: "Your deposit pays for what you buy. Press Add funds, send the amount by Wise and wait for the confirmation. You can owe up to $10,000 at most." },
  { title: "2. Add inventory", body: "Press + Add inventory to buy stock at wholesale. The units join Your stock at once. Changed your mind? Open the purchase and press Undo purchase within 24 hours, if the units are still unused." },
  { title: "3. Add a customer order", body: "Press + Add customer order, pick the customer and the products from your stock. The order ships and you get the tracking number when it leaves." },
  { title: "4. Watch your stock", body: "Your stock on the dashboard lists what is Out or Low first. Press Reorder to buy more of that item." },
];
const ADMIN: Step[] = [
  { title: "1. Home", body: "Home shows orders to pack, orders on hold and the stores that need attention. Orders over credit wait for your approval." },
  { title: "2. Money", body: "Record top-ups under Top-up requests with the base amount, not the fee. Statements and the ledger show what each store owes." },
  { title: "3. Warehouses", body: "Under Warehouses, GP holds vials and Ashton holds pens and kits. On the Ashton page confirm each Wise payment, then restock what was sold." },
  { title: "4. Catalog and users", body: "Catalog sets products and prices. Users manages logins and what each warehouse login can see." },
];

/** A "?" button next to the bell that opens a small step-by-step guide for the signed-in role. */
export function HowItWorks({ role, kind }: { role: string; kind?: string | null }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const steps = role === "ADMIN" ? ADMIN : role === "FULFILLMENT" ? (kind === "pen" ? PEN : VIAL) : PARTNER;
  const step = steps[i];
  return (
    <>
      <button className="btn h-10 w-10 shrink-0 px-0" aria-label="How it works" title="How it works" onClick={() => { setI(0); setOpen(true); }}><HelpCircle size={18} /></button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="How it works" className="w-full max-w-md bg-white" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-bold text-navy">How it works</h2>
              <button className="btn h-11 w-11 px-0 sm:h-8 sm:w-8" aria-label="Close" onClick={() => setOpen(false)}><X size={16} /></button>
            </div>
            <div className="space-y-2 p-4 text-sm">
              <h3 className="text-base font-bold text-navy">{step.title}</h3>
              <p className="text-gray-700">{step.body}</p>
              <div className="flex gap-1 pt-1" aria-hidden>{steps.map((_, n) => <span key={n} className={`h-1.5 flex-1 ${n <= i ? "bg-red" : "bg-line"}`} />)}</div>
            </div>
            <div className="flex gap-2 border-t border-line p-3">
              <button className="btn min-h-11 flex-1 justify-center" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
              {i < steps.length - 1
                ? <button className="btn-primary min-h-11 flex-1 justify-center" onClick={() => setI(i + 1)}>Next</button>
                : <button className="btn-primary min-h-11 flex-1 justify-center" onClick={() => setOpen(false)}>Done</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
