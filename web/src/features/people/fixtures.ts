import { item as bookingItem } from "@/features/admin-bookings/fixtures";
import type {
  CustomerDetail,
  CustomerItem,
  CustomerListResponse,
  StaffItem,
  StaffListResponse,
} from "./types";

// Dữ liệu mẫu cho test /admin/staff, /admin/customers (people TC-133..TC-141).

export const SERVER_TIME = "2026-11-24T02:00:00.000Z"; // 09:00 VN Thứ Ba 24/11/2026

export const VENUES = {
  data: [
    { id: 2, name: "Cụm ABC", slug: "cum-abc", isActive: true },
    { id: 3, name: "Cụm XYZ", slug: "cum-xyz", isActive: true },
    { id: 4, name: "Hoàng Hôn", slug: "hoang-hon", isActive: false },
  ].map((v) => ({
    ...v,
    address: "x",
    openTime: "06:00",
    closeTime: "23:00",
    courtCount: 1,
    activeCourtCount: 1,
  })),
  meta: { page: 1, pageSize: 50, total: 3, totalPages: 1 },
};

export const staff = (overrides: Partial<StaffItem> = {}): StaffItem => ({
  id: 7,
  name: "Trần Bình",
  email: "binh@gmail.com",
  phone: "0912345678",
  contactMasked: false,
  isActive: true,
  createdAt: "2026-11-24T03:00:00.000Z",
  venues: [{ id: 2, name: "Cụm ABC", isActive: true }],
  ...overrides,
});

export const staffList = (
  data: StaffItem[] = [staff()],
  meta: Partial<StaffListResponse["meta"]> = {},
): StaffListResponse => ({
  data,
  meta: {
    page: 1,
    pageSize: 20,
    total: data.length,
    totalPages: Math.ceil(data.length / 20),
    ...meta,
  },
});

export const customer = (overrides: Partial<CustomerItem> = {}): CustomerItem => ({
  id: 12,
  name: "Nguyễn An",
  email: "an@gmail.com",
  phone: "0901234567",
  contactMasked: false,
  isActive: true,
  createdAt: "2026-11-01T03:00:00.000Z",
  stats: { bookedCount: 8, upcomingCount: 6, lastPlayedAt: "2026-11-20T11:00:00.000Z" },
  ...overrides,
});

export const customerList = (
  data: CustomerItem[] = [customer()],
  meta: Partial<CustomerListResponse["meta"]> = {},
): CustomerListResponse => ({
  data,
  meta: {
    page: 1,
    pageSize: 20,
    total: data.length,
    totalPages: Math.ceil(data.length / 20),
    sort: "created_desc",
    serverTime: SERVER_TIME,
    ...meta,
  },
});

export const customerDetail = (overrides: Partial<CustomerDetail> = {}): CustomerDetail => {
  const base = customer();
  return {
    ...base,
    stats: {
      ...base.stats,
      pastCount: 2,
      cancelledCount: 1,
      activeSeriesCount: 1,
    },
    recentBookings: [bookingItem()],
    ...overrides,
  };
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: "câu của API", ...(details ? { details } : {}) } });
