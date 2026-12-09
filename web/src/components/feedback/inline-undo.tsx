"use client";

import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { useUndoOffer } from "./undo-offers";
import { UNDO_LABEL, UNDO_PENDING_LABEL } from "./undo-toast";

// Nút "Hoàn tác" đặt TRONG bảng chi tiết (ux-power TB-2): toast bị `aria-hidden` khi bảng modal mở nên
// trình đọc màn hình không đọc, và Tab không ra khỏi bảng. Vùng `role="status"` luôn có mặt trong DOM
// (rỗng thì ẩn) để lời thông báo được đọc khi xuất hiện. Dùng chung mutation và hạn với toast.

export function InlineUndo({ bookingId }: { bookingId: number }) {
  const offer = useUndoOffer(bookingId);
  return (
    <div role="status" aria-live="polite" className="px-4 empty:hidden">
      {offer && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/50 p-3 text-sm">
          <span>{offer.message}</span>
          <Button
            type="button"
            variant="outline"
            className={TOUCH_TARGET}
            disabled={offer.busy}
            onClick={offer.run}
          >
            {offer.busy ? UNDO_PENDING_LABEL : UNDO_LABEL}
          </Button>
        </div>
      )}
    </div>
  );
}
