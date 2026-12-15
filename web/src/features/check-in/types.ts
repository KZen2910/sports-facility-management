import type { StaffBooking } from "@/features/staff-schedule/types";

// Hợp đồng API mã QR check-in (design ui-polish wave6 mục 1.3, ADR-0015).

/** GET /api/me/bookings/:id/check-in-code */
export type MyCheckInCodeResponse = { data: { code: string; expiresAt: string } };

/** Đơn trong kết quả xác minh: dạng lịch hôm nay kèm sân và cụm (không có trong lịch vì lịch đã theo cụm). */
export type VerifiedBooking = StaffBooking & {
  court: { id: number; name: string };
  venue: { slug: string; name: string };
};

/** POST /api/staff/check-in-codes/verify body { code } */
export type VerifyCheckInCodeResponse = { data: VerifiedBooking; meta: { serverTime: string } };

/** Câu đọc cho trình đọc màn hình; `nonce` tăng mỗi lần có câu mới (ScanAnnouncer). */
export type Announcement = { text: string; nonce: number };
