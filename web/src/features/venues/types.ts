// Kiểu dữ liệu API quản trị cụm sân / sân con / môn (design 2.2–2.9).
// Chỉ là khai báo, không được kiểm tra lúc chạy.

import type { VenueImages } from "@/lib/venue-images";

export type Paginated<T> = {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};

/** Một dòng của GET /api/admin/venues. */
export type VenueListItem = {
  id: number;
  name: string;
  slug: string;
  address: string;
  /** "HH:mm" giờ Việt Nam; giờ đóng có thể là "24:00" (ADR-0004). */
  openTime: string;
  closeTime: string;
  isActive: boolean;
  courtCount: number;
  /** Chỉ đếm cờ trạng thái của sân con (Q-QA-04). */
  activeCourtCount: number;
} & VenueImages;

/** Sân con trong chi tiết cụm và kết quả thêm / sửa sân con (design 2.7). */
export type CourtItem = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string; isActive: boolean };
  venueActive: boolean;
  /** Sân nhận đơn mới: sân con, cụm và môn đều đang hoạt động (BR-08). */
  bookable: boolean;
  upcomingBookingCount: number;
  /** Có đơn chưa huỷ (bất kỳ thời điểm) → không đổi được môn (BR-11). */
  hasBookings: boolean;
};

/** GET /api/admin/venues/:id. */
export type VenueDetail = Omit<VenueListItem, "courtCount" | "activeCourtCount"> & {
  description: string | null;
  /** Đơn sắp tới của mọi sân con trong cụm, kể cả sân con đã ngừng (Q-QA-05). */
  upcomingBookingCount: number;
  courts: CourtItem[];
};

export type VenueStatusResult = { id: number; isActive: boolean; upcomingBookingCount: number };

export type CourtStatusResult = {
  id: number;
  isActive: boolean;
  upcomingBookingCount: number;
  venueActive: boolean;
  sportActive: boolean;
  bookable: boolean;
};

/** Một môn của GET /api/admin/sports. */
export type SportItem = {
  id: number;
  name: string;
  isActive: boolean;
  courtCount: number;
  activeCourtCount: number;
};

// Kiểu `details` theo error.code (Q-QA-09): 400 là mảng lỗi từng ô, 409 HOURS_CONFLICT_BOOKINGS là object.
export type FieldErrorDetails = { field: string; message: string }[];
export type HoursConflictDetails = { count: number };
export type ApiErrorBody =
  | { error: { code: "BAD_REQUEST"; message: string; details: FieldErrorDetails } }
  | { error: { code: "HOURS_CONFLICT_BOOKINGS"; message: string; details: HoursConflictDetails } }
  | { error: { code: string; message: string; details?: unknown } };

/** GET /api/admin/media/status (media-upload design 2.2). */
export type MediaStatus = {
  uploadEnabled: boolean;
  /** DISABLED: chưa cấu hình dịch vụ lưu ảnh; DEMO_READONLY: tài khoản demo. */
  reason: null | "DISABLED" | "DEMO_READONLY";
  limits: {
    maxBytes: number;
    minWidth: number;
    minHeight: number;
    maxSide: number;
    accept: string[];
  };
};
