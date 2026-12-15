"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lineReplaced } from "@/app/actions/sell";

/** Ashton: the red "N to replace" tag is the button. One click marks that product of that store as replaced. */
export function ReplaceBadge({ storeId, productId, qty }: { storeId: string; productId: string; qty: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  return (
    <button type="button" disabled={pending} title="Press when the replacement goods have arrived" aria-label={`${qty} to replace, mark as replaced`}
      className="min-h-8 bg-red px-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
      onClick={() => start(async () => { const r = await lineReplaced(storeId, productId); setErr(r?.error); if (!r?.error) router.refresh(); })}>
      {pending ? "Saving…" : err ?? `${qty} to replace · tap when replaced`}
    </button>
  );
}
