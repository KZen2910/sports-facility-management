import { CircleCheck, CircleX, Clock, MapPinCheck, type LucideIcon } from "lucide-react";
import type { BookingStatus } from "./types";

// Nhãn trạng thái đơn (BR-04, Q17). Luôn có chữ + icon, không chỉ dựa vào màu; chữ đậm trên nền nhạt
// đạt tương phản AA. Bước 8 (nhân viên check-in), bước 9 (quản lý đơn) dùng lại bảng này.

export type StatusMeta = { label: string; icon: LucideIcon; className: string };

export const BOOKING_STATUS: Readonly<Record<BookingStatus, StatusMeta>> = {
  PENDING: {
    label: "Chờ xác nhận",
    icon: Clock,
    className: "border-amber-300 bg-amber-50 text-amber-900",
  },
  CONFIRMED: {
    label: "Đã xác nhận",
    icon: CircleCheck,
    className: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  CHECKED_IN: {
    label: "Đã nhận sân",
    icon: MapPinCheck,
    className: "border-sky-300 bg-sky-50 text-sky-900",
  },
  CANCELLED: {
    label: "Đã huỷ",
    icon: CircleX,
    className: "border-zinc-300 bg-zinc-100 text-zinc-800",
  },
};
