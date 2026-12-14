"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, MessageCircle, Plus, X } from "lucide-react";
import { requestStoreTopUp } from "@/app/actions/topups";
import QRCode from "qrcode";
import { SUPPORT_WHATSAPP, TOPUP_USDT_ADDRESS, WISE_DETAILS, WISE_PAY_URL, CRYPTO_FEE_BPS, WISE_FEE_CENTS, CRYPTO_ENABLED } from "@/lib/constants";

/** Partner: ask the admin to add funds, then pay in USDT. `suggested` (cents) is what restores the weekly minimum balance. */
export function TopUpButton({ storeId, storeName = "", suggested, pending: waiting, request, className = "" }: { storeId: string; storeName?: string; suggested: number; pending: boolean; request?: { id: string; amountCents: number } | null; className?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [method, setMethod] = useState<"crypto" | "wise">(CRYPTO_ENABLED ? "crypto" : "wise");
  const hasWise = WISE_DETAILS.length > 0 || !!WISE_PAY_URL;
  const wise = (method === "wise" || !CRYPTO_ENABLED) && hasWise;
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>();
  const send = () =>
    start(async () => {
      const r = await requestStoreTopUp(storeId, amount, note);
      setMsg(r);
      if (!r?.error) {
        setSent(Number(amount.replace(/[$,]/g, "")).toFixed(2));
        router.refresh();
      }
    });
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (open && !qr) QRCode.toDataURL(TOPUP_USDT_ADDRESS, { margin: 1, width: 240 }).then(setQr);
  }, [open, qr]);
  const [wiseQr, setWiseQr] = useState("");
  useEffect(() => {
    if (open && WISE_PAY_URL && !wiseQr) QRCode.toDataURL(WISE_PAY_URL, { margin: 1, width: 240 }).then(setWiseQr);
  }, [open, wiseQr]);
  const [done, setDone] = useState(false);
  const was = useRef(waiting);
  // Waiting: one SSE connection; the server pushes "closed" the moment the admin records or dismisses it. EventSource reconnects by itself.
  useEffect(() => {
    if (!waiting) return;
    const es = new EventSource(`/api/topup-status?storeId=${storeId}`);
    es.addEventListener("closed", () => { es.close(); router.refresh(); });
    return () => es.close();
  }, [waiting, storeId, router]);
  useEffect(() => {
    if (was.current && !waiting) { setSent(undefined); setDone(true); }
    was.current = waiting;
  }, [waiting]);
  const paying = !done && (sent !== undefined || (waiting && !!request));
  const payAmount = sent ?? ((request?.amountCents ?? 0) / 100).toFixed(2);
  const cryptoAmount = (Math.ceil((Math.round(Number(payAmount) * 100) * (10000 + CRYPTO_FEE_BPS)) / 10000) / 100).toFixed(2);
  const wiseAmount = ((Math.round(Number(payAmount) * 100) + WISE_FEE_CENTS) / 100).toFixed(2);
  const wa = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`Hi RegenX, top-up for ${storeName || "my store"}: credit $${payAmount} via ${wise ? `Wise $${wiseAmount}` : `USDT ${cryptoAmount}`}${request ? ` (request ${request.id})` : ""}. I need help.`)}`;
  return (
    <>
      <button
        className={`btn ${className}`}
        onClick={() => {
          setMsg(undefined);
          setSent(undefined);
          setDone(false);
          setCopied(false);
          setMethod(CRYPTO_ENABLED ? "crypto" : "wise");
          setAmount(suggested > 0 ? String(Math.ceil(suggested / 100)) : ""); // whole dollars, easier to send by crypto
          setOpen(true);
        }}
      >
        <Plus size={14} /> {waiting ? "Waiting for payment" : "Request top-up"}
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" className="max-h-[92vh] w-full max-w-md overflow-y-auto bg-white" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-bold text-navy">{done ? "Payment received" : paying ? "Send payment" : "Request top-up"}</h2>
              <button className="btn h-8 w-8 px-0" aria-label="Close" onClick={() => setOpen(false)}><X size={16} /></button>
            </div>
            {done ? (
              <div className="space-y-3 p-4 text-sm">
                <p role="status" className="font-semibold text-navy">Your payment was recorded and your balance is updated.</p>
              </div>
            ) : paying ? (
              <div className="space-y-3 p-4 text-sm">
                {hasWise && CRYPTO_ENABLED && (
                  <div className="grid grid-cols-2 border border-line text-center font-semibold">
                    {(["crypto", "wise"] as const).map((m) => (
                      <button key={m} className={`min-h-11 ${method === m ? "bg-navy text-white" : "bg-white text-navy"}`} onClick={() => { setMethod(m); setCopied(false); }}>{m === "crypto" ? "Crypto (USDT)" : "Wise"}</button>
                    ))}
                  </div>
                )}
                {wise ? (
                  <>
                    <div className="border border-line bg-gray-50 p-3 text-center">
                      <p className="text-xs uppercase tracking-wide text-gray-500">Amount to send</p>
                      <p className="text-3xl font-bold text-navy">${wiseAmount} <span className="text-base font-semibold text-gray-500">USD</span></p>
                      <p className="text-xs text-gray-500">${payAmount} credit + ${WISE_FEE_CENTS / 100} exchange fee. Send the exact amount.</p>
                    </div>
                    {WISE_PAY_URL && (
                      <>
                        {wiseQr && <img src={wiseQr} alt="Wise payment QR code" width={180} height={180} className="mx-auto border border-line" />}
                        <a className="btn w-full justify-center" target="_blank" rel="noreferrer" href={WISE_PAY_URL}>Pay with Wise</a>
                      </>
                    )}
                    <dl className="divide-y divide-line border border-line">
                      {WISE_DETAILS.map((d) => (
                        <div key={d.label} className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0"><dt className="text-xs text-gray-500">{d.label}</dt><dd className="break-all font-semibold">{d.value}</dd></div>
                          <button className="btn h-8 w-8 shrink-0 px-0" aria-label={`Copy ${d.label}`} onClick={() => navigator.clipboard?.writeText(d.value)}><Copy size={14} /></button>
                        </div>
                      ))}
                    </dl>
                    <p className="text-xs text-gray-600">Put <b>{storeName || "your store name"}</b> in the transfer reference. Wise transfers can take 1 to 2 business days.</p>
                  </>
                ) : (
                  <>
                    <div className="border border-line bg-gray-50 p-3 text-center">
                      <p className="text-xs uppercase tracking-wide text-gray-500">Amount to send</p>
                      <p className="text-3xl font-bold text-navy">{cryptoAmount} <span className="text-base font-semibold text-gray-500">USDT</span></p>
                      <p className="text-xs text-gray-500">${payAmount} credit + {CRYPTO_FEE_BPS / 100}% fee. Send the exact amount.</p>
                    </div>
                    <p className="text-gray-600">Scan or copy the address. Use <b>Tether (USDT) on the Ethereum network (ERC-20)</b>:</p>
                    {qr && <img src={qr} alt="USDT wallet QR code" width={180} height={180} className="mx-auto border border-line" />}
                    <div className="break-all border border-line bg-gray-50 p-3 font-mono text-xs">{TOPUP_USDT_ADDRESS}</div>
                    <button className="btn w-full justify-center" onClick={() => { navigator.clipboard?.writeText(TOPUP_USDT_ADDRESS); setCopied(true); }}><Copy size={14} /> {copied ? "Copied" : "Copy address"}</button>
                    <p className="text-xs text-red">Only USDT on Ethereum. Other coins or networks are lost. Processing takes about 3 minutes.</p>
                  </>
                )}
                <p role="status" className="font-semibold text-navy">Waiting for confirmation. Your balance updates once the admin records the payment.</p>
                <a className="btn w-full justify-center" target="_blank" rel="noreferrer" href={wa}><MessageCircle size={14} /> Contact support (WhatsApp)</a>
              </div>
            ) : (
              <div className="space-y-3 p-4 text-sm">
                <p className="text-gray-600">Tell us how much you want to add. You get the payment details (crypto or Wise) right after.</p>
                <div>
                  <label className="label">Amount ($)</label>
                  <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                  {suggested > 0 && <p className="mt-1 text-xs text-gray-500">Restores your minimum balance: ${(suggested / 100).toFixed(2)}</p>}
                </div>
                <div>
                  <label className="label">Note (optional)</label>
                  <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
                {msg?.error && <p role="alert" className="text-red">{msg.error}</p>}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
              <button className="btn" onClick={() => setOpen(false)}>{paying || done ? "Close" : "Back"}</button>
              {!paying && !done && <button className="btn-primary" disabled={busy || !amount.trim()} onClick={send}>Send request</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
