"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { useModal } from "./useModal";
import { InventoryForm } from "./InventoryForm";

/**
 * "+ Add inventory" opens the form right where the button is (a sheet over the page), so there is no page change
 * and no second click. After adding, it closes and the page refreshes.
 */
export function AddInventoryPanel({ storeId, slug, discountBps, creditCents, defaultOpen, reorder, returnHref, className = "btn-primary", label = "Add inventory", icon = true }: { storeId: string; slug: string; discountBps: number; creditCents: number; defaultOpen?: boolean; reorder?: string; returnHref?: string; className?: string; label?: string; icon?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!defaultOpen);
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen, reorder]); // a link like ?add=1&reorder=SKU on this same page must open it too
  const modal = useModal(open);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {icon && <Plus size={16} />} {label}
      </button>
      {open && (
        <dialog ref={modal} role="dialog" aria-label="Add inventory" onCancel={(e) => { e.preventDefault(); setOpen(false); }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          className="touch-dialog full-phone-dialog fixed m-0 w-full max-w-none overflow-y-auto overscroll-contain bg-white text-gray-900 backdrop:bg-black/40 md:inset-0 md:m-auto md:max-h-[90dvh] md:max-w-3xl md:border md:border-line">
          <div className="flex min-h-full flex-col bg-white p-3 md:p-4">
            <div className="sticky top-0 z-10 mb-3 flex items-center justify-between border-b border-line bg-white pb-2">
              <h2 className="text-lg font-bold text-navy">Add inventory</h2>
              <button type="button" className="btn h-11 w-11 px-0" aria-label="Close" onClick={() => setOpen(false)}><X size={16} /></button>
            </div>
            <InventoryForm
              storeId={storeId}
              slug={slug}
              discountBps={discountBps}
              creditCents={creditCents}
              reorder={reorder}
              inModal
              onDone={() => {
                setOpen(false);
                if (defaultOpen) router.replace(returnHref ?? `/s/${slug}/inventory`, { scroll: false }); // drop ?add=1 from old links; otherwise stay where you are
                router.refresh();
              }}
            />
          </div>
        </dialog>
      )}
    </>
  );
}
