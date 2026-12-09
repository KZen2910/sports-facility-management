import { prisma } from "../../lib/prisma";
import { type MoveRecord, type Spot, originOf } from "./booking.move.view";

// Đọc lịch sử dời cho các API đọc (design admin-calendar-dnd 2.9): lịch tuần, chi tiết, "Đơn của
// tôi". Số câu cố định: MỘT câu booking_moves cho cả danh sách đơn + MỘT câu tên sân (chỉ khi có đơn
// đã dời). Không dữ liệu cá nhân: chỉ chỗ ban đầu.

export const loadMovesByBooking = async (
  bookingIds: readonly number[],
): Promise<Map<number, MoveRecord[]>> => {
  const byBooking = new Map<number, MoveRecord[]>();
  if (bookingIds.length === 0) return byBooking;
  const rows = await prisma.bookingMove.findMany({
    where: { bookingId: { in: [...new Set(bookingIds)] } },
    orderBy: [{ id: "asc" }],
  });
  for (const row of rows) {
    const list = byBooking.get(row.bookingId) ?? [];
    list.push(row);
    byBooking.set(row.bookingId, list);
  }
  return byBooking;
};

export const loadCourtNames = async (ids: readonly number[]): Promise<Map<number, string>> => {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const courts = await prisma.court.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(courts.map((c) => [c.id, c.name]));
};

export type BookingOrigin = { spot: Spot; courtName: string };

// Chỗ BAN ĐẦU của các đơn đã dời và đang ở khác chỗ đó (originOf). Đơn chưa dời / đã về chỗ cũ
// không có trong Map.
export const loadOrigins = async (
  rows: ReadonlyArray<{ id: number; courtId: number; startAt: Date }>,
  movesByBooking?: Map<number, MoveRecord[]>,
): Promise<Map<number, BookingOrigin>> => {
  const moves = movesByBooking ?? (await loadMovesByBooking(rows.map((r) => r.id)));
  const spots = new Map<number, Spot>();
  for (const row of rows) {
    const origin = originOf(moves.get(row.id) ?? [], row);
    if (origin) spots.set(row.id, origin);
  }
  if (spots.size === 0) return new Map();
  const names = await loadCourtNames([...spots.values()].map((s) => s.courtId));
  return new Map(
    [...spots].map(([id, spot]) => [id, { spot, courtName: names.get(spot.courtId) ?? "" }]),
  );
};

// Ngày bắt đầu BAN ĐẦU (giờ chưa dời) của các đơn thuộc chuỗi định kỳ đã bị dời, để "Buổi k/n" tính theo
// ngày gốc (TL-6) ở mọi màn hình liệt kê buổi. Chỉ đọc lịch sử của đơn định kỳ: không có đơn nào →
// 0 câu SQL; có → 1 câu `booking_moves`. Đơn chưa dời / đã về chỗ cũ không có trong Map.
export const loadOriginStarts = async (
  rows: ReadonlyArray<{ id: number; courtId: number; startAt: Date; isRecurring: boolean }>,
): Promise<Map<number, Date>> => {
  const series = rows.filter((r) => r.isRecurring);
  const moves = await loadMovesByBooking(series.map((r) => r.id));
  const starts = new Map<number, Date>();
  for (const row of series) {
    const origin = originOf(moves.get(row.id) ?? [], row);
    if (origin) starts.set(row.id, origin.startAt);
  }
  return starts;
};
