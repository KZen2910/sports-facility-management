"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
  alertTone,
  bookingErrorMessage,
  errorCode,
  LIMIT_LINK_CODES,
  recurringErrorMessage,
  type AlertTone,
} from "../errors";

// Khối báo lỗi khi xác nhận (design booking 4.5, Figma dat-san/loi): role="alert", focus chuyển vào
// khối. Trang đặt 2 bản (thẻ cột phải ở desktop, vùng dính đáy ở mobile – UI-2), bản bị ẩn bằng CSS
// không vào cây trợ năng nên không đọc 2 lần; chỉ bản đang hiện nhận focus.

const TONE: Record<AlertTone, { className: string; icon: typeof CircleAlert; iconClass: string }> =
  {
    destructive: {
      className:
        "border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
      icon: CircleAlert,
      iconClass: "text-red-700 dark:text-red-300",
    },
    warning: {
      className:
        "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
      icon: TriangleAlert,
      iconClass: "text-amber-800 dark:text-amber-200",
    },
    neutral: { className: "border-border bg-muted text-foreground", icon: Info, iconClass: "" },
  };

type Props = {
  error: unknown;
  /** Đặt chuỗi dùng bảng câu riêng (design recurring-booking 4.4). */
  recurring?: boolean;
  className?: string;
  /** Nội dung thêm dưới câu báo (ví dụ link "Xem lịch sân" khi bị trùng giờ mà không có gợi ý). */
  children?: ReactNode;
};

export function BookingAlert({ error, recurring = false, className, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    // offsetParent null: bản đang bị ẩn (display: none) ở cỡ màn hình này
    if (el && el.offsetParent !== null) el.focus();
  }, [error]);

  const message = recurring ? recurringErrorMessage(error) : bookingErrorMessage(error);
  if (!message) return null;
  const { className: toneClass, icon: Icon, iconClass } = TONE[alertTone(error)];
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm focus-ring",
        toneClass,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p>{message}</p>
        {LIMIT_LINK_CODES.has(errorCode(error) ?? "") && (
          <Link
            href="/account/bookings"
            className={cn(
              "flex w-fit items-center font-medium underline underline-offset-2",
              TOUCH_MIN,
            )}
          >
            Xem đơn của tôi →
          </Link>
        )}
        {children}
      </div>
    </div>
  );
}
