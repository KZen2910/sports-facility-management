import type { AdminBookingItem, ServerMeta } from "@/features/admin-bookings/types";
import type { CustomerSort } from "@/lib/validation/people";

// Dữ liệu của /api/admin/staff, /api/admin/customers (people design 2.3–2.11). Thời điểm là ISO UTC
// (hiển thị giờ VN qua lib/format). `contactMasked: true` → email / SĐT đã che trên bản demo: hiện
// nguyên văn, không tạo link tel: / mailto: (BR-12). Không bao giờ có mật khẩu, vai trò, tokenVersion.

export type Contact = { email: string; phone: string | null; contactMasked: boolean };

export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number };

export type StaffVenue = { id: number; name: string; isActive: boolean };

export type StaffItem = Contact & {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
  /** Sắp theo tên cụm. */
  venues: StaffVenue[];
};

export type StaffListResponse = { data: StaffItem[]; meta: PageMeta };

/** 201 POST /api/admin/staff: mật khẩu tạm chỉ có ở đây, đúng một lần (BR-03). */
export type CreateStaffResult = { staff: StaffItem; temporaryPassword: string };
export type ResetPasswordResult = { id: number; temporaryPassword: string };

export type CustomerStats = {
  /** Đơn không CANCELLED. */
  bookedCount: number;
  /** PENDING / CONFIRMED và startAt > bây giờ (cùng tập bị huỷ khi ngừng kèm huỷ). */
  upcomingCount: number;
  /** startAt lớn nhất của đơn CHECKED_IN đã tới giờ chơi; null = chưa (Q-QA-06). */
  lastPlayedAt: string | null;
};

export type CustomerItem = Contact & {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
  stats: CustomerStats;
};

export type CustomerListResponse = {
  data: CustomerItem[];
  meta: PageMeta & ServerMeta & { sort: CustomerSort };
};

export type CustomerDetail = Omit<CustomerItem, "stats"> & {
  stats: CustomerStats & {
    /** = bookedCount − upcomingCount (Q-QA-01). */
    pastCount: number;
    cancelledCount: number;
    activeSeriesCount: number;
  };
  /** 5 đơn gần nhất theo giờ bắt đầu giảm dần, mọi trạng thái. */
  recentBookings: AdminBookingItem[];
};

export type CustomerDetailResponse = { data: CustomerDetail; meta: ServerMeta };

/** 200 PATCH /api/admin/customers/:id/status – cùng hình dạng mọi nhánh (TC-056). */
export type CustomerStatusResult = { customer: CustomerItem; cancelledCount: number };
