"use client";

import { SCAN_TONE_CLASS } from "../scan-outcome";
import type { VerifiedBooking } from "../types";
import { cn } from "@/lib/utils";
import "./check-in-success.css";

// Dải thành công đầu thẻ kết quả (ui-polish-2 4.4, Q8 mức vừa): dấu tích vẽ + vòng lan, rồi đứng yên.
// Nằm TRONG thẻ nên không che nút "Quét tiếp" và toast "Hoàn tác" (BR-08). Phát lại bằng `key` ở nơi
// dùng (số lần check-in thành công). Phần trang trí aria-hidden: tiếng nói do toast đọc đúng 1 lần.

export function CheckInSuccess({ booking }: { booking: VerifiedBooking }) {
  return (
    <div
      data-season-frame="scan-success"
      className={cn(
        "relative flex items-center gap-4 border-l-4 px-4 py-4",
        SCAN_TONE_CLASS.success.banner,
      )}
    >
      <span aria-hidden="true" className="pointer-events-none relative size-14 shrink-0">
        <span className="checkin-ring" />
        <span className="checkin-disc">
          <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor">
            <path
              className="checkin-tick"
              pathLength={1}
              d="M5 12.5l4.5 4.5L19 7"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
      <div className="min-w-0">
        <h2
          id="checkin-done"
          className={cn(
            "font-heading text-2xl leading-8 font-semibold",
            SCAN_TONE_CLASS.success.title,
          )}
        >
          Đã check-in
        </h2>
        <p className="text-sm break-words text-secondary-foreground/80">
          {booking.customer.name} · {booking.court.name} · {booking.startTime} – {booking.endTime}
        </p>
        {/* Lời chúc của chủ đề (Tết): chữ thật nhưng aria-hidden để trình đọc chỉ đọc câu của toast, ẩn
            ngoài mùa bằng luật [data-season-part] trong globals.css; cánh mai vẽ bằng CSS ở khung này */}
        <p
          aria-hidden="true"
          data-season-part="tet"
          className="text-sm font-medium text-secondary-foreground"
        >
          Chúc khách năm mới vui khoẻ
        </p>
      </div>
    </div>
  );
}
