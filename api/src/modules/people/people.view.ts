import type { Prisma } from "../../generated/prisma/client";
import { type DemoViewer, NOT_DEMO, hidesContactOf } from "../../lib/demoViewer";
import { maskEmail, maskPhone } from "../../lib/maskContact";
import { customerSearch } from "../admin-bookings/adminBookings.view";

// Hàm thuần của people (design 2.3, 2.9, 2.10): hình dạng response, che liên hệ, điều kiện tìm.
// KHÔNG bao giờ trả passwordHash, tokenVersion, role.

// ----- Liên hệ (BR-12a, admin-bookings C-1) -----

export type Contact = { email: string; phone: string | null; contactMasked: boolean };

export const contactOf = (
  user: { id: number; email: string; phone: string | null },
  viewer: DemoViewer,
): Contact => {
  const masked = hidesContactOf(viewer, user.id);
  return {
    email: masked ? maskEmail(user.email) : user.email,
    phone: masked ? maskPhone(user.phone) : user.phone,
    contactMasked: masked,
  };
};

// ----- Tìm theo họ tên / email / SĐT (BR-09, admin-bookings BR-03, BR-15) -----

// Người xem demo: email / SĐT chỉ khớp tài khoản seed (không dò được liên hệ đã che); họ tên khớp mọi
// người. `q` đã qua searchSchema.
// CÙNG quy tắc ở 3 chỗ: đây (nhân viên), people.customer.service.ts customerFilterSql (khách, SQL
// thô vì 3 kiểu sắp) và adminBookings.service.ts buildWhere (đơn theo khách). Sửa một chỗ thì sửa cả
// ba; test chung: people.demoSearch.int.test.ts.
export const userSearchWhere = (q: string, viewer: DemoViewer): Prisma.UserWhereInput => {
  const { text, phoneDigits } = customerSearch(q);
  const contact: Prisma.UserWhereInput[] = [
    { email: { contains: text } },
    ...(phoneDigits === null ? [] : [{ phone: { contains: phoneDigits } }]),
  ];
  return {
    OR: [
      { name: { contains: text } },
      ...(viewer.isDemo ? [{ id: { in: [...viewer.seedUserIds] }, OR: contact }] : contact),
    ],
  };
};

// ----- Nhân viên (2.3) -----

export const staffSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isActive: true,
  createdAt: true,
  // Cụm sắp theo tên (BR-09); Prisma lấy bằng 1 câu phụ IN (…) cho cả trang (không N+1)
  staffVenues: {
    select: { venue: { select: { id: true, name: true, isActive: true } } },
    orderBy: [{ venue: { name: "asc" } }, { venueId: "asc" }],
  },
} as const satisfies Prisma.UserSelect;

export type StaffRow = Prisma.UserGetPayload<{ select: typeof staffSelect }>;

export type StaffItem = Contact & {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
  venues: Array<{ id: number; name: string; isActive: boolean }>;
};

export const toStaffItem = (row: StaffRow, viewer: DemoViewer = NOT_DEMO): StaffItem => ({
  id: row.id,
  name: row.name,
  ...contactOf(row, viewer),
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
  venues: row.staffVenues.map((sv) => ({
    id: sv.venue.id,
    name: sv.venue.name,
    isActive: sv.venue.isActive,
  })),
});

// ----- Khách (2.9, 2.10) -----

export const customerSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isActive: true,
  createdAt: true,
} as const satisfies Prisma.UserSelect;

export type CustomerRow = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
};

// Số liệu thô của một khách (câu số liệu 2.9 câu 3)
export type CustomerStatsRow = {
  booked: number;
  upcoming: number;
  cancelled: number;
  lastPlayed: Date | null;
};

export const EMPTY_STATS: CustomerStatsRow = {
  booked: 0,
  upcoming: 0,
  cancelled: 0,
  lastPlayed: null,
};

export type CustomerStats = {
  bookedCount: number; // đơn không CANCELLED
  upcomingCount: number; // PENDING / CONFIRMED và startAt > now (cùng tập huỷ khi ngừng – BR-14)
  lastPlayedAt: string | null; // MAX(startAt) đơn CHECKED_IN có startAt ≤ now (Q-QA-06 b)
};

export type CustomerItem = Contact & {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
  stats: CustomerStats;
};

const baseCustomer = (row: CustomerRow, viewer: DemoViewer) => ({
  id: row.id,
  name: row.name,
  ...contactOf(row, viewer),
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
});

export const toCustomerItem = (
  row: CustomerRow,
  stats: CustomerStatsRow,
  viewer: DemoViewer = NOT_DEMO,
): CustomerItem => ({
  ...baseCustomer(row, viewer),
  stats: {
    bookedCount: stats.booked,
    upcomingCount: stats.upcoming,
    lastPlayedAt: stats.lastPlayed ? stats.lastPlayed.toISOString() : null,
  },
});

export type CustomerDetailStats = CustomerStats & {
  pastCount: number; // = bookedCount − upcomingCount (Q-QA-01), gồm CHECKED_IN sớm
  cancelledCount: number;
  activeSeriesCount: number;
};

export const toCustomerDetailStats = (
  stats: CustomerStatsRow,
  activeSeriesCount: number,
): CustomerDetailStats => ({
  bookedCount: stats.booked,
  upcomingCount: stats.upcoming,
  pastCount: stats.booked - stats.upcoming,
  cancelledCount: stats.cancelled,
  activeSeriesCount,
  lastPlayedAt: stats.lastPlayed ? stats.lastPlayed.toISOString() : null,
});

export const toCustomerBase = baseCustomer;
