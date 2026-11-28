import { CircleCheck, CircleX, Clock, MapPinCheck, type LucideIcon } from "lucide-react";
import type { BookingStatus } from "./types";

// Nhãn trạng thái đơn (BR-04, Q17). Luôn có chữ + icon, không chỉ dựa vào màu; chữ đậm trên nền nhạt
// đạt tương phản AA. Bước 8 (nhân viên check-in), bước 9 (quản lý đơn) dùng lại bảng này.

export type StatusMeta = { label: string; icon: LucideIcon; className: string };

export const BOOKING_STATUS: Readonly<Record<BookingStatus, StatusMeta>> = {
  PENDING: {
    label: "Chờ xác nhận",
    icon: Clock,
    className:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
  },
  CONFIRMED: {
    label: "Đã xác nhận",
    icon: CircleCheck,
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100",
  },
  CHECKED_IN: {
    label: "Đã nhận sân",
    icon: MapPinCheck,
    className:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100",
  },
  CANCELLED: {
    label: "Đã huỷ",
    icon: CircleX,
    className:
      "border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100",
  },
};
