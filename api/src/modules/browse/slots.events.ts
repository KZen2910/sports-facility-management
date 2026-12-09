import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import { formatEvent } from "../../lib/realtime/sse";
import { addDaysToDateString, vietnamDateString } from "../../utils/time";

// Phát sự kiện "lưới giờ trống của cụm đã đổi" tới các luồng SSE công khai (design realtime-slots 2.4,
// ADR-0017). Sự kiện KHÔNG chứa dữ liệu cá nhân: chỉ `scope` và ngày (giờ VN) trong [hôm nay, +13];
// web nhận xong tự tải lại API lưới hiện có.
//
// QUY TẮC GỌI (như notify() của ADR-0014 và publishChat()): chỉ gọi SAU khi transaction đã commit –
// NGOÀI callback prisma.$transaction và SAU withDeadlockRetry – và chỉ trên nhánh thành công. Đồng
// bộ, KHÔNG await, KHÔNG ném lỗi: không có người nghe thì trả ngay (0 truy vấn), còn lại chạy nền
// (setImmediate), mọi promise có .catch, lỗi chỉ ghi tên lỗi. Test `slots.coverage.test.ts` kiểm cả
// quy tắc này lẫn việc không quên điểm phát. Nhiều instance thì thay ruột bằng Redis pub/sub.

export type SlotsChange =
  // Đơn đổi (đặt, huỷ): đọc ngày + cụm của các đơn này
  | { kind: "bookings"; bookingIds: number[] }
  // Chuỗi định kỳ mới: đọc các buổi của chuỗi
  | { kind: "series"; recurringId: number }
  // Bảng giá / sân con đổi: suy ra cụm từ sân
  | { kind: "courts"; courtIds: number[] }
  // Cấu hình của cụm đổi (giờ mở cửa, ngừng, thêm sân)
  | { kind: "venue"; venueId: number }
  // Ngừng / mở lại môn: mọi cụm có sân môn này
  | { kind: "sport"; sportId: number }
  // Dời / hoàn tác đơn (admin-calendar-dnd 2.6): ngày cũ + ngày mới của MỘT cụm, không đọc DB
  | { kind: "venueDates"; venueId: number; startAts: Date[] };

// Lưới giờ chỉ hiển thị hôm nay + 13 ngày tới (BR-04): buổi xa hơn không lộ ra luồng
export const SLOTS_WINDOW_DAYS = 14;

// Ngày VN (yyyy-MM-dd) của các thời điểm bắt đầu, chỉ giữ [hôm nay, hôm nay + 13], không trùng, tăng dần
export const datesInWindow = (startAts: Iterable<Date>, now: Date = new Date()): string[] => {
  const first = vietnamDateString(now);
  const last = addDaysToDateString(first, SLOTS_WINDOW_DAYS - 1);
  const dates = new Set<string>();
  for (const startAt of startAts) {
    const date = vietnamDateString(startAt);
    if (date >= first && date <= last) dates.add(date);
  }
  return [...dates].sort();
};

// Khung duy nhất mà luồng được phép gửi (design 2.1): không trường nào khác
export const datesFrame = (dates: string[]): string =>
  formatEvent({ event: "slots", data: { scope: "dates", dates } });
export const venueFrame = (): string => formatEvent({ event: "slots", data: { scope: "venue" } });

type BookingRow = { startAt: Date; court: { venueId: number } };

// Nhóm ngày theo cụm rồi gửi MỘT khung / cụm; cụm không còn ngày trong cửa sổ thì không phát
const broadcastDates = (rows: BookingRow[]): void => {
  const byVenue = new Map<number, Date[]>();
  for (const row of rows) {
    const list = byVenue.get(row.court.venueId) ?? [];
    list.push(row.startAt);
    byVenue.set(row.court.venueId, list);
  }
  const now = new Date();
  for (const [venueId, startAts] of byVenue) {
    if (publicHub.topicSize(venueId) === 0) continue;
    const dates = datesInWindow(startAts, now);
    if (dates.length > 0) publicHub.broadcast(venueId, datesFrame(dates));
  }
};

const broadcastVenues = (venueIds: Iterable<number>): void => {
  const frame = venueFrame();
  for (const venueId of new Set(venueIds)) {
    if (publicHub.topicSize(venueId) === 0) continue;
    publicHub.broadcast(venueId, frame);
  }
};

// Tối đa MỘT câu đọc mỗi lần phát, không theo số người nghe
const deliver = async (change: SlotsChange): Promise<void> => {
  switch (change.kind) {
    case "bookings": {
      if (change.bookingIds.length === 0) return;
      const rows = await prisma.booking.findMany({
        where: { id: { in: change.bookingIds } },
        select: { startAt: true, court: { select: { venueId: true } } },
      });
      broadcastDates(rows);
      return;
    }
    case "series": {
      const rows = await prisma.booking.findMany({
        where: { recurringId: change.recurringId },
        select: { startAt: true, court: { select: { venueId: true } } },
      });
      broadcastDates(rows);
      return;
    }
    case "courts": {
      if (change.courtIds.length === 0) return;
      const rows = await prisma.court.findMany({
        where: { id: { in: change.courtIds } },
        select: { venueId: true },
      });
      broadcastVenues(rows.map((r) => r.venueId));
      return;
    }
    case "venue":
      broadcastVenues([change.venueId]);
      return;
    case "venueDates":
      broadcastDates(
        change.startAts.map((startAt) => ({ startAt, court: { venueId: change.venueId } })),
      );
      return;
    case "sport": {
      // Gồm cả sân đang ngừng: phát dư vô hại
      const rows = await prisma.court.findMany({
        where: { sportId: change.sportId },
        select: { venueId: true },
        distinct: ["venueId"],
      });
      broadcastVenues(rows.map((r) => r.venueId));
      return;
    }
  }
};

const warn = (err: unknown): void => {
  // Chỉ tên lỗi: không log IP, slug, hay ai đang xem
  logger.warn(`[slots] phát sự kiện thất bại: ${err instanceof Error ? err.name : "unknown"}`);
};

export const publishSlots = (change: SlotsChange): void => {
  // Không ai nghe: không truy vấn gì
  if (publicHub.size() === 0) return;
  setImmediate(() => {
    try {
      deliver(change).catch(warn);
    } catch (err) {
      warn(err);
    }
  });
};
