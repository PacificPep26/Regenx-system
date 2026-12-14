"use client";

import { useEffect, useRef, useState } from "react";
import { formatUSD } from "@/lib/money";
import { TopUpButton } from "@/components/TopUpButton";
import { CUT_OFF_MESSAGE } from "@/lib/constants";

type Props = {
  storeId: string;
  slug: string;
  outstandingCents: number;
  shippingCents: number;
  restoreCents: number;
  debtLimitCents: number;
  topUpPending: boolean;
  cutOff: boolean;
};

export function LowFundsModal(props: Props) {
  const { storeId, slug, outstandingCents, shippingCents, restoreCents, debtLimitCents, topUpPending, cutOff } = props;
  const [open, setOpen] = useState(false);
  const laterRef = useRef<HTMLButtonElement>(null);
  const signature = `${outstandingCents}:${shippingCents}`;

  useEffect(() => {
    const key = `lowfunds:${storeId}`;
    try {
      if (cutOff || window.sessionStorage.getItem(key) !== signature) setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [cutOff, signature, storeId]);

  useEffect(() => {
    if (!open) return;
    laterRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        const dialog = document.getElementById("low-funds-dialog");
        const items = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]');
        if (!items?.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // close is stable for this mounted dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function close() {
    if (!cutOff) {
      try {
        window.sessionStorage.setItem(`lowfunds:${storeId}`, signature);
      } catch {
        // The dialog still closes when session storage is unavailable.
      }
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={close}>
      <section
        id="low-funds-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="low-funds-title"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto border border-line bg-white p-4 shadow-xl sm:p-5"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="low-funds-title" className={`text-lg font-bold ${cutOff ? "text-red" : "text-navy"}`}>{cutOff ? CUT_OFF_MESSAGE : "Please add funds"}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <p className="mt-3 flex justify-between gap-4 text-sm"><span>Add this to get back to your full deposit</span><b>{formatUSD(restoreCents)}</b></p>
        {outstandingCents > 0 && <li className="flex justify-between gap-4"><span>You owe (over your balance)</span><b>{formatUSD(outstandingCents)}</b></li>}
          {shippingCents > 0 && <li className="flex justify-between gap-4"><span>Shipping to pay</span><b>{formatUSD(shippingCents)}</b></li>}
        </ul>
        {outstandingCents > 0 && <p className="mt-3 border-l-4 border-red bg-red/5 px-3 py-2 text-xs text-gray-700">Most you can owe is {formatUSD(debtLimitCents)}.</p>}
        {topUpPending && <p className="mt-3 text-sm font-semibold text-navy" role="status">Waiting for your payment to be confirmed.</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={laterRef} type="button" className="btn min-h-11 justify-center" onClick={close}>Later</button>
          {!topUpPending && <TopUpButton storeId={storeId} suggested={restoreCents} pending={false} className="btn-primary min-h-11 justify-center" />}
        </div>
        <span className="sr-only">Store: {slug}</span>
      </section>
    </div>
  );
}
