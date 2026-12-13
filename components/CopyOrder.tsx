"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies the given text (tab-separated rows, so it pastes into a spreadsheet as columns). */
export function CopyOrder({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn h-8 px-2 text-xs" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copied" : "Copy"}
    </button>
  );
}
