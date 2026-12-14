"use client";

import { useState } from "react";
import { HelpCircle, X } from "lucide-react";

const STEPS = [
  { title: "1. Receive goods", body: "When a purchase is on its way, it shows up under Incoming goods. Count what arrived, fix the numbers if they are different, then press Mark received. The units are added to your stock." },
  { title: "2. Pack customer orders", body: "New customer orders appear under Orders. Open one to see the customer and address. Press Order received when you start, then enter the carrier and tracking number and press Ship." },
  { title: "3. Sell from your stock", body: "Press Sell, choose products and quantities, and pay the total by Wise. After you have sent the money press I have paid. Your stock goes down and the admin is told right away." },
  { title: "4. Check your stock", body: "Inventory shows what you hold now. Items marked Low or Out need to be restocked. Tell the admin if a count looks wrong." },
];

/** Step-by-step help for a warehouse login: a button that opens a small tour. */
export function HowItWorks() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const step = STEPS[i];
  return (
    <>
      <button className="btn" onClick={() => { setI(0); setOpen(true); }}><HelpCircle size={14} /> How it works</button>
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
              <div className="flex gap-1 pt-1" aria-hidden>{STEPS.map((_, n) => <span key={n} className={`h-1.5 flex-1 ${n <= i ? "bg-red" : "bg-line"}`} />)}</div>
            </div>
            <div className="flex gap-2 border-t border-line p-3">
              <button className="btn min-h-11 flex-1 justify-center" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
              {i < STEPS.length - 1
                ? <button className="btn-primary min-h-11 flex-1 justify-center" onClick={() => setI(i + 1)}>Next</button>
                : <button className="btn-primary min-h-11 flex-1 justify-center" onClick={() => setOpen(false)}>Done</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
