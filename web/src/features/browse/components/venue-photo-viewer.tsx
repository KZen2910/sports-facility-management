"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

// Tầng 0 của khung xem ảnh cụm sân (venue-lightbox, ADR-0035): provider + nút bọc ảnh. File này nằm trong
// JS ban đầu của /venues/[slug] nên KHÔNG được import tĩnh radix-ui, @/components/ui/dialog hay
// ../lightbox/* (có test kiểm tĩnh): khung xem chỉ nạp bằng import() ở loadLightbox.

export type ViewerImage = { src: string; alt: string };

let lightboxPromise: Promise<typeof import("../lightbox/venue-lightbox")> | null = null;
/** Nơi duy nhất gọi import() khung xem; giữ Promise nên rê chuột / focus / chạm nhiều lần chỉ tải một lần. */
export const loadLightbox = () =>
  (lightboxPromise ??= import("../lightbox/venue-lightbox").catch((error: unknown) => {
    lightboxPromise = null; // lỗi mạng một lần không được làm hỏng tới khi tải lại trang
    throw error;
  }));

type ViewerContextValue = {
  open: (index: number, trigger: HTMLButtonElement) => void;
  cancel: () => void;
  isOpen: boolean;
};
const ViewerContext = createContext<ViewerContextValue | null>(null);
const noop = () => undefined;

/** Lớp nền đen hiện ngay khi bấm, trước khi chunk khung xem về (đạt "hiện ≤ 0,3 s"). */
function LightboxLoading() {
  const viewer = useContext(ViewerContext);
  const onCancel = viewer?.cancel ?? noop;
  const isOpen = viewer?.isOpen ?? false;
  // Chunk chậm / lỗi: lớp đen không được thành bẫy, Esc hoặc bấm vào để huỷ
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onCancel]);
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/95"
      data-lightbox-loading
      onClick={onCancel}
    >
      <span
        aria-hidden
        className="size-8 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin"
      />
    </div>
  );
}

const Lightbox = dynamic(loadLightbox, { ssr: false, loading: LightboxLoading });

export function VenuePhotoViewer({
  images,
  venueName,
  children,
}: {
  images: ViewerImage[];
  venueName: string;
  children: ReactNode;
}) {
  const [state, setState] = useState({ open: false, index: 0 });
  // Lần mở đầu tiên đặt true rồi giữ, để Radix còn chạy hiệu ứng đóng
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const open = useCallback((index: number, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setMounted(true);
    setState({ open: true, index });
  }, []);
  const onOpenChange = useCallback((next: boolean) => {
    setState((prev) => ({ ...prev, open: next }));
  }, []);

  const cancel = useCallback(() => onOpenChange(false), [onOpenChange]);
  const value = useMemo(() => ({ open, cancel, isOpen: state.open }), [open, cancel, state.open]);

  return (
    <ViewerContext.Provider value={value}>
      {children}
      {mounted && (
        <Lightbox
          images={images}
          venueName={venueName}
          open={state.open}
          startIndex={state.index}
          onOpenChange={onOpenChange}
          returnFocusTo={triggerRef}
        />
      )}
    </ViewerContext.Provider>
  );
}

/**
 * Nút phủ lên một ảnh (ảnh `next/image` do Server Component truyền vào làm children). Không đặt z-index /
 * transform (để mũ Santa của Noel vẫn nằm trên ảnh); vòng focus vẽ bằng ::after z-3 vì khung ảnh đang
 * overflow-hidden cắt outline, còn box-shadow của chính nút thì bị ảnh con vẽ đè.
 */
export function PhotoButton({
  index,
  label,
  className,
  children,
}: {
  index: number;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const viewer = useContext(ViewerContext);
  const prefetch = () => void loadLightbox();
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        "absolute inset-0 block cursor-zoom-in outline-none after:pointer-events-none after:absolute after:inset-0 after:z-[3] after:rounded-[inherit] focus-visible:after:shadow-[inset_0_0_0_3px_var(--ring),inset_0_0_0_5px_var(--background)]",
        className,
      )}
      onClick={(event) => viewer?.open(index, event.currentTarget)}
      onPointerEnter={prefetch}
      onFocus={prefetch}
      onTouchStart={prefetch}
    >
      {children}
    </button>
  );
}
