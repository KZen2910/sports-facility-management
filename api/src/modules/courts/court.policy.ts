import type { Prisma } from "../../generated/prisma/client";

// Điều kiện một sân con NHẬN ĐƠN MỚI (ADR-0003, BR-08): sân con, cụm sân và môn đều đang hoạt động.
// Viết một lần ở đây cho truy vấn đọc (trang công khai, tìm sân – bước 4, 5).
// Khi TẠO đơn, điều kiện này được kiểm tra lại trong câu khoá dòng của booking.service.ts.
export const bookableCourtWhere = {
  isActive: true,
  venue: { isActive: true },
  sport: { isActive: true },
} as const satisfies Prisma.CourtWhereInput;

export const isBookable = (flags: {
  courtActive: boolean;
  venueActive: boolean;
  sportActive: boolean;
}): boolean => flags.courtActive && flags.venueActive && flags.sportActive;

// Các cột cần để dựng CourtItem (design 2.7).
export const courtItemSelect = {
  id: true,
  name: true,
  isActive: true,
  sport: { select: { id: true, name: true, isActive: true } },
  venue: { select: { isActive: true } },
} as const satisfies Prisma.CourtSelect;

type CourtRow = Prisma.CourtGetPayload<{ select: typeof courtItemSelect }>;

export type CourtItem = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string; isActive: boolean };
  venueActive: boolean;
  bookable: boolean;
  upcomingBookingCount: number;
  hasBookings: boolean;
};

export const toCourtItem = (
  court: CourtRow,
  counts: { upcomingBookingCount: number; hasBookings: boolean },
): CourtItem => ({
  id: court.id,
  name: court.name,
  isActive: court.isActive,
  sport: court.sport,
  venueActive: court.venue.isActive,
  bookable: isBookable({
    courtActive: court.isActive,
    venueActive: court.venue.isActive,
    sportActive: court.sport.isActive,
  }),
  upcomingBookingCount: counts.upcomingBookingCount,
  hasBookings: counts.hasBookings,
});
