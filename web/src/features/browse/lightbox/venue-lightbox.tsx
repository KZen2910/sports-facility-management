"use client";

import type { RefObject } from "react";
import { XIcon } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ViewerImage } from "../components/venue-photo-viewer";
import { LIGHTBOX_BUTTON, LIGHTBOX_CONTENT, LIGHTBOX_OVERLAY } from "./lightbox-layout";

// Khung xem ảnh cụm sân (venue-lightbox, tải lười qua next/dynamic). Vỏ ở FE-3: Dialog + nút Đóng.

export type VenueLightboxProps = {
  images: ViewerImage[];
  venueName: string;
  open: boolean;
  startIndex: number;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
};

export default function VenueLightbox({
  images,
  venueName,
  open,
  startIndex,
  onOpenChange,
  returnFocusTo,
}: VenueLightboxProps) {
  void images;
  void startIndex;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        data-lightbox
        overlayClassName={LIGHTBOX_OVERLAY}
        className={LIGHTBOX_CONTENT}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus({ preventScroll: true });
        }}
      >
        <DialogTitle className="sr-only">Ảnh cụm sân {venueName}</DialogTitle>
        <DialogClose className={LIGHTBOX_BUTTON} aria-label="Đóng">
          <XIcon aria-hidden className="size-5" />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
