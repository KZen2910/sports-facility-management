"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useBottomObstruction } from "@/features/chat-widget/use-bottom-obstruction";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Nút "Xác nhận đặt sân" và thanh dính đáy trên điện thoại (design booking 4.5, Figma confirm-bar).
// Chống bấm 2 lần (AC-03.3, BR-12, ADR-0007): cờ useRef đặt ĐỒNG BỘ trước khi gọi mutate (isPending
// chỉ cập nhật sau một lần render, hai cú bấm liên tiếp đều thấy isPending = false), cộng thêm
// disabled + aria-busy khi đang gửi. Máy chủ vẫn chặn lần gửi thứ hai (ALREADY_BOOKED).

/** Chữ trên nút chính theo tình huống (Figma dat-san/loi). */
export type ConfirmMode = "default" | "price-changed" | "retry";

const LABEL: Record<ConfirmMode, string> = {
  default: "Xác nhận đặt sân",
  "price-changed": "Xác nhận với giá mới",
  retry: "Thử lại",
};

/**
 * Cổng gửi dùng chung cho mọi nút xác nhận trên trang (nút trong thẻ desktop và nút ở thanh đáy
 * mobile): mỗi lần chỉ một request. Mở lại khi request trước kết thúc (`pending` về false).
 *
 * `onSubmit` trả `true` khi đã gửi request, `false` khi không gửi (ví dụ kiểm tra cuối ở trình duyệt
 * thất bại vì tab mở qua nửa đêm): khi đó `pending` không bao giờ đổi, nên cổng phải mở lại ngay,
 * nếu không nút bị khoá vĩnh viễn.
 */
export function useSubmitGuard<B>(pending: boolean, onSubmit: (body: B) => boolean) {
  const lockRef = useRef(false);
  useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending]);
  return (body: B) => {
    if (lockRef.current) return;
    lockRef.current = true;
    if (!onSubmit(body)) lockRef.current = false;
  };
}

export type ConfirmButtonProps<B> = {
  /** Dữ liệu gửi đi (đã có báo giá hợp lệ); null → nút khoá. */
  request: B | null;
  pending: boolean;
  /** Khoá thêm (ví dụ đã đủ 10 đơn sắp tới). */
  locked?: boolean;
  mode?: ConfirmMode;
  /** Chữ nút ở tình huống thường (đặt định kỳ: "Xác nhận đặt 8 buổi"). */
  label?: string;
  pendingLabel?: string;
  onConfirm: (body: B) => void;
  className?: string;
};

export function ConfirmButton<B>({
  request,
  pending,
  locked = false,
  mode = "default",
  label,
  pendingLabel = "Đang đặt sân…",
  onConfirm,
  className,
}: ConfirmButtonProps<B>) {
  const disabled = request === null || pending || locked;
  return (
    <Button
      type="button"
      {...tourAttr("booking-confirm")}
      disabled={disabled}
      aria-busy={pending}
      onClick={() => {
        if (!disabled && request) onConfirm(request);
      }}
      className={cn("h-12", className)}
    >
      {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
      {pending ? pendingLabel : mode === "default" && label ? label : LABEL[mode]}
    </Button>
  );
}

type BarProps<B> = ConfirmButtonProps<B> & {
  /** Dòng tóm tắt trên cùng: "Sân 1 · T3 02/12 · 18:00–19:30"; null → nhắc chọn giờ. */
  summary: string | null;
  totalPrice: string | null;
  /** Phần sau "Tổng · ": thời lượng ("1 giờ 30") hoặc số buổi ("8 buổi"). */
  caption: string | null;
  /** Đổi giá: nhãn "Tổng mới". */
  priceChanged?: boolean;
  /** Khối báo lỗi nằm trong vùng dính đáy, ngay trên thanh (UI-2). */
  alert?: ReactNode;
};

/**
 * Thanh dính đáy (< 1024px): dòng tóm tắt (sân · ngày · giờ), Tổng + nút cao 48px. `sticky bottom-0` (không `fixed`) nên khi cuộn
 * tới cuối trang thanh nằm đúng chỗ của nó, không che nội dung cuối hay footer.
 */
export function MobileConfirmBar<B>({
  summary,
  totalPrice,
  caption,
  priceChanged = false,
  alert,
  ...button
}: BarProps<B>) {
  // Báo chiều cao thanh cho nút nổi Rái Cá để nó nằm trên thanh, không che nút "Xác nhận"
  const barRef = useRef<HTMLDivElement>(null);
  useBottomObstruction(barRef);
  return (
    <div
      ref={barRef}
      data-tour-avoid=""
      className="sticky bottom-0 z-10 -mx-4 mt-8 flex flex-col gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(0,0,0,0.08)] lg:hidden"
    >
      {alert}
      <p className="truncate text-sm leading-5 font-medium" data-testid="bar-summary">
        {summary ?? (
          <span className="font-normal text-muted-foreground">Chưa chọn giờ bắt đầu</span>
        )}
      </p>
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 flex-col">
          <span className="text-xs leading-4 font-medium text-muted-foreground">
            {priceChanged ? "Tổng mới" : "Tổng"}
            {caption !== null && ` · ${caption}`}
          </span>
          <span className="text-lg leading-[26px] font-bold">
            {totalPrice !== null ? formatVnd(totalPrice) : "–"}
          </span>
        </div>
        <ConfirmButton {...button} className="min-w-0 flex-1" />
      </div>
    </div>
  );
}
