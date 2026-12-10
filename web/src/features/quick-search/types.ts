import type { BookingStatus } from "@/features/my-bookings/types";

// Kiểu dữ liệu của GET /api/quick-search (design ux-power 2.10). Chỉ ADMIN, STAFF gọi được.

export type Group<T> = { items: T[]; hasMore: boolean };

export type BookingHit = {
  id: number;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  courtName: string;
  venue: { id: number; slug: string; name: string };
  customerName: string;
  matchedBy: "code" | "name" | "phone";
  /** Chỉ có ở Nhân viên (lịch nhân viên vốn hiện SĐT); đã che nếu là bản demo. */
  customerPhone?: string | null;
};

export type PersonHit = {
  id: number;
  name: string;
  phone: string | null;
  /** Chỉ khác null khi `matchedBy` là "email". */
  email: string | null;
  isActive: boolean;
  /** Tài khoản demo: SĐT / email đã được máy chủ che. */
  masked: boolean;
  matchedBy: "name" | "phone" | "email";
};

export type VenueHit = { id: number; slug: string; name: string; isActive: boolean };

export type QuickSearchData = {
  bookings: Group<BookingHit>;
  /** Nhân viên nhận null (không phải mảng rỗng): ẩn nhóm. */
  customers: Group<PersonHit> | null;
  staff: Group<PersonHit> | null;
  venues: Group<VenueHit>;
};

export type QuickSearchResponse = {
  data: QuickSearchData;
  meta: { serverTime: string };
};
