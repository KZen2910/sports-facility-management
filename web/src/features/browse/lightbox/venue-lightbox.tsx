"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type KeyboardEvent, type RefObject } from "react";
import { ChevronLeft, ChevronRight, XIcon, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ViewerImage } from "../components/venue-photo-viewer";
import {
  LIGHTBOX_BUTTON,
  LIGHTBOX_CONTENT,
  LIGHTBOX_IMAGE_QUALITY,
  LIGHTBOX_OVERLAY,
  LIGHTBOX_SIZES,
} from "./lightbox-layout";
import { useBackToClose } from "./use-back-to-close";
import { trackTransform, useZoomGestures } from "./use-zoom-gestures";
import { MAX_SCALE, MIN_SCALE } from "./zoom-math";

// Khung xem ảnh cụm sân phóng to (venue-lightbox, ADR-0035). Tải lười bằng next/dynamic ssr:false từ
// venue-photo-viewer.tsx. Nền đen cố định, không trang trí Noel, giống nhau ở mọi tổ hợp giao diện.

export type VenueLightboxProps = {
  images: ViewerImage[];
  venueName: string;
  open: boolean;
  startIndex: number;
  onOpenChange: (open: boolean) => void;
  /** Nút đã bấm để mở: nơi trả focus khi đóng (kể cả khi đã chuyển sang ảnh khác). */
  returnFocusTo: RefObject<HTMLButtonElement | null>;
};

type SlideStatus = "loading" | "loaded" | "error";
type SlideState = { status: SlideStatus; attempt: number };
const INITIAL_SLIDE: SlideState = { status: "loading", attempt: 0 };

const clampIndex = (i: number, count: number) => Math.min(Math.max(0, i), Math.max(0, count - 1));

export default function VenueLightbox({
  images,
  venueName,
  open,
  startIndex,
  onOpenChange,
  returnFocusTo,
}: VenueLightboxProps) {
  const count = images.length;
  const [index, setIndex] = useState(() => clampIndex(startIndex, count));
  const [slides, setSlides] = useState<Record<number, SlideState>>({});
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setIndex(clampIndex(startIndex, count)); // mở lại: về đúng ảnh vừa bấm
      // Ảnh lỗi lần trước tự thử lại khi mở lại
      setSlides((all) =>
        Object.fromEntries(Object.entries(all).filter(([, v]) => v.status !== "error")),
      );
    }
  }
  const [root, setRoot] = useState<HTMLElement | null>(null);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const next = useCallback(() => setIndex((i) => clampIndex(i + 1, count)), [count]);
  const prev = useCallback(() => setIndex((i) => clampIndex(i - 1, count)), [count]);

  const { scale, zoomIn, zoomOut, resetZoom } = useZoomGestures({
    root,
    index,
    count,
    getZoomEl: () => root?.querySelector<HTMLElement>('[data-active="true"] [data-zoom]') ?? null,
    getTrackEl: () => root?.querySelector<HTMLElement>("[data-track]") ?? null,
    onNext: next,
    onPrev: prev,
    onClose: close,
  });
  useBackToClose({ open, onClose: close });
  // Đổi ảnh thì ảnh mới về 1x (AC-03.3)
  useEffect(() => {
    resetZoom();
  }, [index, resetZoom]);

  // Đọc MỘT lần cho mỗi lần mở / đổi ảnh (AC-04.3, BR-06): đặt lại rỗng rồi frame sau mới gán câu mới, nên
  // lần mở đầu (vùng live vừa gắn vào DOM) vẫn được đọc. Cách của ScanAnnouncer (ui-polish-2).
  const sentence =
    open && count > 0 ? `Ảnh ${index + 1} trên ${count}: ${images[index]?.alt ?? ""}` : "";
  const [spoken, setSpoken] = useState("");
  const [lastSentence, setLastSentence] = useState(sentence);
  if (sentence !== lastSentence) {
    setLastSentence(sentence);
    if (spoken !== "") setSpoken("");
  }
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSpoken(sentence));
    return () => cancelAnimationFrame(frame);
  }, [sentence]);

  const setSlide = (i: number, patch: Partial<SlideState>) =>
    setSlides((all) => ({ ...all, [i]: { ...(all[i] ?? INITIAL_SLIDE), ...patch } }));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return; // không chặn phím tắt của trình duyệt
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        prev();
        break;
      case "ArrowRight":
        event.preventDefault();
        next();
        break;
      case "+":
      case "=":
        event.preventDefault();
        zoomIn();
        break;
      case "-":
      case "_":
        event.preventDefault();
        zoomOut();
        break;
      case "0":
        event.preventDefault();
        resetZoom();
        break;
    }
  };

  const atStart = index <= 0;
  const atEnd = index >= count - 1;
  const canZoomOut = scale > MIN_SCALE;
  const canZoomIn = scale < MAX_SCALE;
  const multiple = count > 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={setRoot}
        showCloseButton={false}
        aria-describedby={undefined}
        data-lightbox
        overlayClassName={LIGHTBOX_OVERLAY}
        className={LIGHTBOX_CONTENT}
        onKeyDown={onKeyDown}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus({ preventScroll: true });
        }}
      >
        <DialogTitle className="sr-only">Ảnh cụm sân {venueName}</DialogTitle>

        <header className="pointer-events-none flex h-14 shrink-0 items-center justify-between px-2">
          {multiple && (
            <p
              aria-hidden
              data-counter
              className="pointer-events-auto rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white tabular-nums"
            >
              {index + 1} / {count}
            </p>
          )}
          <DialogClose className={cn(LIGHTBOX_BUTTON, "ml-auto")} aria-label="Đóng">
            <XIcon aria-hidden className="size-5" />
          </DialogClose>
        </header>

        <div data-stage className="relative min-h-0 flex-1 overflow-hidden">
          <div
            data-track
            className="flex h-full motion-safe:transition-transform motion-safe:duration-[250ms] motion-safe:ease-out motion-reduce:transition-none"
            style={{ transform: trackTransform(index) }}
          >
            {images.map((image, i) => (
              <LightboxSlide
                key={`${image.src}-${i}`}
                image={image}
                active={i === index}
                nearby={Math.abs(i - index) <= 1}
                slide={slides[i] ?? INITIAL_SLIDE}
                onStatus={(patch) => setSlide(i, patch)}
              />
            ))}
          </div>
        </div>

        <LightboxControls
          multiple={multiple}
          atStart={atStart}
          atEnd={atEnd}
          canZoomOut={canZoomOut}
          canZoomIn={canZoomIn}
          onPrev={prev}
          onNext={next}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
        />

        <div role="status" aria-live="polite" className="sr-only">
          {spoken}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LightboxSlide({
  image,
  active,
  nearby,
  slide,
  onStatus,
}: {
  image: ViewerImage;
  active: boolean;
  /** Ảnh kề (index ± 1) đã có trong DOM, chỉ nằm ngoài khung nhìn: đó là cách tải trước. */
  nearby: boolean;
  slide: SlideState;
  onStatus: (patch: Partial<SlideState>) => void;
}) {
  return (
    <div
      data-active={active ? "true" : "false"}
      aria-hidden={active ? undefined : true}
      inert={!active}
      className="flex size-full shrink-0 items-center justify-center overflow-hidden"
    >
      <div data-frame className="relative aspect-[16/10] w-[min(100%,calc((100dvh_-_8rem)*1.6))]">
        <div
          data-zoom
          className="absolute inset-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-reduce:transition-none"
        >
          {nearby && slide.status !== "error" && (
            <Image
              key={slide.attempt}
              src={image.src}
              alt={image.alt}
              fill
              sizes={LIGHTBOX_SIZES}
              quality={LIGHTBOX_IMAGE_QUALITY}
              loading="eager"
              draggable={false}
              className="object-contain"
              onLoad={() => onStatus({ status: "loaded" })}
              onError={() => onStatus({ status: "error" })}
            />
          )}
        </div>
        {nearby && slide.status === "loading" && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-white/10 motion-safe:animate-pulse"
          />
        )}
        {slide.status === "error" && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-white/10 text-center text-sm text-white">
            <p>Không tải được ảnh</p>
            <button
              type="button"
              className="pointer-events-auto h-11 rounded-full bg-black/60 px-5 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-white"
              onClick={() => onStatus({ status: "loading", attempt: slide.attempt + 1 })}
            >
              Thử lại
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Dải nút dưới ảnh: ở < 640px trái / thu / phóng / phải xếp một hàng, từ 640px hai nút chuyển ảnh ra hai mép. */
function LightboxControls({
  multiple,
  atStart,
  atEnd,
  canZoomOut,
  canZoomIn,
  onPrev,
  onNext,
  onZoomIn,
  onZoomOut,
}: {
  multiple: boolean;
  atStart: boolean;
  atEnd: boolean;
  canZoomOut: boolean;
  canZoomIn: boolean;
  onPrev: () => void;
  onNext: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}) {
  return (
    <footer className="pointer-events-none flex h-16 shrink-0 items-center justify-center gap-2">
      {multiple && (
        <button
          type="button"
          aria-label="Ảnh trước"
          aria-disabled={atStart || undefined}
          onClick={() => !atStart && onPrev()}
          className={cn(LIGHTBOX_BUTTON, "sm:absolute sm:top-1/2 sm:left-2 sm:-translate-y-1/2")}
        >
          <ChevronLeft aria-hidden className="size-6" />
        </button>
      )}
      <button
        type="button"
        aria-label="Thu nhỏ"
        aria-disabled={!canZoomOut || undefined}
        onClick={() => canZoomOut && onZoomOut()}
        className={LIGHTBOX_BUTTON}
      >
        <ZoomOut aria-hidden className="size-5" />
      </button>
      <button
        type="button"
        aria-label="Phóng to"
        aria-disabled={!canZoomIn || undefined}
        onClick={() => canZoomIn && onZoomIn()}
        className={LIGHTBOX_BUTTON}
      >
        <ZoomIn aria-hidden className="size-5" />
      </button>
      {multiple && (
        <button
          type="button"
          aria-label="Ảnh sau"
          aria-disabled={atEnd || undefined}
          onClick={() => !atEnd && onNext()}
          className={cn(LIGHTBOX_BUTTON, "sm:absolute sm:top-1/2 sm:right-2 sm:-translate-y-1/2")}
        >
          <ChevronRight aria-hidden className="size-6" />
        </button>
      )}
    </footer>
  );
}
