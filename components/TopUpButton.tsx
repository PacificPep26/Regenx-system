"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, MessageCircle, Plus, X } from "lucide-react";
import { requestStoreTopUp } from "@/app/actions/topups";
import QRCode from "qrcode";
import { SUPPORT_WHATSAPP, TOPUP_USDT_ADDRESS } from "@/lib/constants";

/** Partner: ask the admin to add funds, then pay in USDT. `suggested` (cents) is what restores the weekly minimum balance. */
export function TopUpButton({ storeId, storeName = "", suggested, pending: waiting, request, className = "" }: { storeId: string; storeName?: string; suggested: number; pending: boolean; request?: { id: string; amountCents: number } | null; className?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string>();
  const [copied, setCopied] = useState(false);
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
  const wa = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`Hi RegenX, top-up for ${storeName || "my store"}: $${payAmount} USDT${request ? ` (request ${request.id})` : ""}. I need help.`)}`;
  return (
    <>
      <button
        className={`btn ${className}`}
        onClick={() => {
          setMsg(undefined);
          setSent(undefined);
          setDone(false);
          setCopied(false);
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
                <div className="border border-line bg-gray-50 p-3 text-center">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Amount to send</p>
                  <p className="text-3xl font-bold text-navy">{payAmount} <span className="text-base font-semibold text-gray-500">USDT</span></p>
                  <p className="text-xs text-gray-500">Send exactly this amount, cents included. 1 USDT = $1.</p>
                </div>
                <p className="text-gray-600">Scan or copy the address. Use <b>Tether (USDT) on the Ethereum network (ERC-20)</b>:</p>
                {qr && <img src={qr} alt="USDT wallet QR code" width={180} height={180} className="mx-auto border border-line" />}
                <div className="break-all border border-line bg-gray-50 p-3 font-mono text-xs">{TOPUP_USDT_ADDRESS}</div>
                <button className="btn w-full justify-center" onClick={() => { navigator.clipboard?.writeText(TOPUP_USDT_ADDRESS); setCopied(true); }}><Copy size={14} /> {copied ? "Copied" : "Copy address"}</button>
                <p className="text-xs text-red">Only USDT on Ethereum. Other coins or networks are lost. Processing takes about 3 minutes.</p>
                <p role="status" className="font-semibold text-navy">Waiting for confirmation. Your balance updates once the admin records the payment.</p>
                <a className="btn w-full justify-center" target="_blank" rel="noreferrer" href={wa}><MessageCircle size={14} /> Contact support (WhatsApp)</a>
              </div>
            ) : (
              <div className="space-y-3 p-4 text-sm">
                <p className="text-gray-600">Tell us how much you want to add. You get the crypto wallet to pay right after.</p>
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
