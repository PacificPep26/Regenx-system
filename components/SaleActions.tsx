"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmSale, cancelSale } from "@/app/actions/sell";

/** Admin: confirm the Wise money arrived, or cancel and put the units back. */
export function SaleActions({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  const go = (fn: (id: string) => Promise<{ error?: string } | undefined>) =>
    start(async () => { const r = await fn(id); setErr(r?.error); if (!r?.error) router.refresh(); });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-primary h-9" disabled={pending} onClick={() => go(confirmSale)}>Money received</button>
      <button className="btn h-9 text-red" disabled={pending} onClick={() => go(cancelSale)}>Cancel</button>
      {err && <span role="alert" className="text-xs text-red">{err}</span>}
    </div>
  );
}
