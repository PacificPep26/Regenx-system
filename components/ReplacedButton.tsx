"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { goodsReplaced } from "@/app/actions/sell";

/** Ashton: the goods taken for this sale have been replaced. */
export function ReplacedButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <button className="btn-primary h-9" disabled={pending} onClick={() => start(async () => { const r = await goodsReplaced(id); setErr(r?.error); if (!r?.error) router.refresh(); })}>{pending ? "Saving…" : "Goods replaced"}</button>
      {err && <span role="alert" className="text-xs text-red">{err}</span>}
    </div>
  );
}
