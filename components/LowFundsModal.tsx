"use client";

import { useEffect, useRef, useState } from "react";
import { formatUSD } from "@/lib/money";
import { TopUpButton } from "@/components/TopUpButton";

type Props = {
  storeId: string;
  slug: string;
  replenishCents: number;
  outstandingCents: number;
  shippingCents: number;
  debtLimitCents: number;
  topUpPending: boolean;
};

export function LowFundsModal(props: Props) {
  const { storeId, slug, replenishCents, outstandingCents, shippingCents, debtLimitCents, topUpPending } = props;
  const [open, setOpen] = useState(false);
  const laterRef = useRef<HTMLButtonElement>(null);
  const signature = `${replenishCents}:${outstandingCents}:${shippingCents}`;

  useEffect(() => {
    const key = `lowfunds:${storeId}`;
    try {
      if (window.sessionStorage.getItem(key) !== signature) setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [signature, storeId]);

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
    try {
      window.sessionStorage.setItem(`lowfunds:${storeId}`, signature);
    } catch {
      // The dialog still closes when session storage is unavailable.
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
        <h2 id="low-funds-title" className="text-lg font-bold text-navy">Your account needs funds</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {replenishCents > 0 && <li className="flex justify-between gap-4"><span>Deposit replenishment due</span><b>{formatUSD(replenishCents)}</b></li>}
          {outstandingCents > 0 && <li className="flex justify-between gap-4"><span>Over-credit balance due</span><b>{formatUSD(outstandingCents)}</b></li>}
          {shippingCents > 0 && <li className="flex justify-between gap-4"><span>Shipping due</span><b>{formatUSD(shippingCents)}</b></li>}
        </ul>
        {outstandingCents > 0 && <p className="mt-3 border-l-4 border-red bg-red/5 px-3 py-2 text-xs text-gray-700">Over-credit limit: {formatUSD(debtLimitCents)}.</p>}
        {topUpPending && <p className="mt-3 text-sm font-semibold text-navy" role="status">Your top-up request is pending.</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={laterRef} type="button" className="btn min-h-11 justify-center" onClick={close}>Later</button>
          {!topUpPending && <TopUpButton storeId={storeId} suggested={Math.max(replenishCents, outstandingCents + shippingCents)} pending={false} className="btn-primary min-h-11 justify-center" />}
        </div>
        <span className="sr-only">Store: {slug}</span>
      </section>
    </div>
  );
}
