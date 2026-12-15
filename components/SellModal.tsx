"use client";

import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import { X } from "lucide-react";
import { reportSale } from "@/app/actions/sell";
import { WISE_PAY_URL } from "@/lib/constants";

type Item = { id: string; name: string; strength: string; have: number; wh: number; priceCents: number };
type Store = { id: string; name: string; items: Item[] };
const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Pick products, pay the wholesale total by Wise, then tell admin. Stock only moves when "I have paid" is pressed. */
export function SellModal({ stores, feeCents }: { stores: Store[]; feeCents: number }) {
  const [open, setOpen] = useState(false);
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const items = stores.find((s) => s.id === storeId)?.items ?? [];
  // the cart keeps what was picked from every store: key = storeId:productId
  const [q, setQ] = useState<Record<string, number>>({});
  const key = (sid: string, pid: string) => `${sid}:${pid}`;
  const taken = (pid: string, exceptKey: string) => Object.entries(q).reduce((n, [k, v]) => (k !== exceptKey && k.endsWith(":" + pid) ? n + v : n), 0);
  const [paying, setPaying] = useState(false);
  const [qr, setQr] = useState<string>();
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>();
  const [pending, start] = useTransition();
  const lines = stores.flatMap((s) => s.items.filter((i) => (q[key(s.id, i.id)] ?? 0) > 0).map((i) => ({ ...i, storeId: s.id, storeName: s.name, qty: q[key(s.id, i.id)] })));
  const sub = lines.reduce((n, l) => n + l.priceCents * l.qty, 0);
  const total = sub + feeCents;
  useEffect(() => {
    if (paying && WISE_PAY_URL && !qr) QRCode.toDataURL(WISE_PAY_URL, { margin: 1, width: 240 }).then(setQr);
  }, [paying, qr]);
  const pick = (id: string) => setStoreId(id);
  const close = () => { if (msg?.ok) setQ({}); setOpen(false); setPaying(false); setMsg(undefined); };
  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>Sell</button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={close}>
          <div role="dialog" aria-modal="true" className="max-h-[92dvh] w-full max-w-md overflow-y-auto bg-white" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-bold text-navy">{msg?.ok ? "Sent" : paying ? "Pay by Wise" : "Choose products"}</h2>
              <button className="btn h-11 w-11 px-0 sm:h-8 sm:w-8" aria-label="Close" onClick={close}><X size={16} /></button>
            </div>
            {msg?.ok ? (
              <div role="status" className="space-y-2 p-4 text-sm"><p className="font-semibold text-navy">{msg.ok}</p><p className="text-gray-700">Your stock has gone down by what you took. The admin will check the Wise payment and restock. You can follow it under Your sales on the Stock page.</p><p className="text-gray-700">Contact Enzo now: <a className="font-semibold text-navy underline" href="tel:+84826888108">+84 82 688 8108</a>. Send him a screenshot of the transfer.</p></div>
            ) : !paying ? (
              <div className="space-y-3 p-4 text-sm">
                <label className="block"><span className="label">Store</span>
                  <select className="input h-11 w-full" value={storeId} onChange={(e) => pick(e.target.value)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                </label>
                <ul className="divide-y divide-line border border-line">
                  {items.map((i) => { const k = key(storeId, i.id); const max = Math.max(0, Math.min(i.have, i.wh - taken(i.id, k))); return (
                    <li key={i.id} className="flex items-center gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{i.name} <span className="font-normal text-gray-600">{i.strength}</span></div>
                        <div className="text-xs text-gray-500">{i.have} available · {usd(i.priceCents)} each</div>
                      </div>
                      <input type="number" min={0} max={max} inputMode="numeric" placeholder="0" aria-label={`${i.name} ${i.strength} quantity`} className="input h-11 w-20 text-right" value={q[k] || ""} onChange={(e) => setQ({ ...q, [k]: Math.max(0, Math.min(max, Math.trunc(Number(e.target.value)) || 0)) })} />
                    </li>); })}
                  {!items.length && <li className="px-3 py-3 text-gray-500">Nothing to take from this store yet. Mark incoming goods as received first.</li>}
                </ul>
                {lines.length > 0 && (
                  <div className="border border-line bg-gray-50 p-3 text-xs">
                    <p className="label mb-1">In your order</p>
                    <ul className="space-y-0.5">{lines.map((l) => <li key={key(l.storeId, l.id)} className="flex justify-between gap-2"><span className="min-w-0 break-words">{l.qty}x {l.name} {l.strength} <span className="text-gray-500">· {l.storeName}</span></span><span className="shrink-0 tabular-nums">{usd(l.priceCents * l.qty)}</span></li>)}</ul>
                  </div>
                )}
                <div className="flex items-center justify-between"><span>Total with {usd(feeCents)} Wise fee</span><b className="text-lg text-navy">{lines.length ? usd(total) : "$0.00"}</b></div>
                <button className="btn-primary min-h-11 w-full justify-center" disabled={!lines.length} onClick={() => setPaying(true)}>Continue to payment</button>
              </div>
            ) : (
              <div className="space-y-3 p-4 text-sm">
                <div className="border border-line bg-gray-50 p-3 text-center">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Amount to send</p>
                  <p className="text-3xl font-bold text-navy">{usd(total)} <span className="text-base font-semibold text-gray-500">USD</span></p>
                  <p className="text-xs text-gray-500">{usd(sub)} products + {usd(feeCents)} Wise fee. Send the exact amount.</p>
                </div>
                {qr && <img src={qr} alt="Wise payment QR code" width={180} height={180} className="mx-auto border border-line" />}
                <a className="btn min-h-11 w-full justify-center" target="_blank" rel="noreferrer" href={WISE_PAY_URL}>Pay with Wise</a>
                {msg?.error && <p role="alert" className="border-l-4 border-red bg-red/5 px-3 py-2 text-red">{msg.error}</p>}
                <p className="text-xs text-gray-600">Press the button below only after you have sent the money.</p>
                <p className="text-xs text-gray-600">After paying, contact Enzo: <a className="font-semibold text-navy underline" href="tel:+84826888108">+84 82 688 8108</a>. Send him a screenshot of the transfer so he can confirm it.</p>
                <button className="btn-primary min-h-11 w-full justify-center" disabled={pending} onClick={() => start(async () => setMsg(await reportSale(lines.map((l) => ({ storeId: l.storeId, productId: l.id, qty: l.qty })))))}>{pending ? "Sending…" : "I have paid"}</button>
                <button className="btn min-h-11 w-full justify-center" onClick={() => setPaying(false)}>Back</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
