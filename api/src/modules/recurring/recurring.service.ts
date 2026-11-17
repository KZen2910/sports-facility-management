import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { AppError, sessionExpired, unprocessable } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { diffMinutes } from "../../utils/time";
import { findHoldingInRange } from "../bookings/booking.overlap";
import { assertBookingWindow, assertWithinOpeningHours } from "../bookings/booking.rules";
import {
  type BreakdownView,
  lockBookableCourt,
  readBookableCourt,
  toBreakdownView,
} from "../bookings/booking.service";
import { quoteBookingPriceDetail } from "../pricing/pricing.service";
import {
  type Clash,
  type Occurrence,
  buildOccurrences,
  commonRecurringId,
  conflictDatesOf,
  findConflicts,
  fromDbDate,
  isSameSeriesResubmit,
  seriesShape,
  toDbDate,
} from "./recurring.rules";
import {
  ACTIVE_RECURRING_LIMIT,
  type CreateRecurringInput,
  type RecurringPreviewQuery,
} from "./recurring.schema";
import { type RecurringView, recurringViewSelect, toRecurringView } from "./recurring.view";

// Đặt sân định kỳ hằng tuần (design recurring-booking 2.3, 2.4; ADR-0001, ADR-0007, ADR-0010).
// Mỗi hàm nhận `now` để test cố định "bây giờ". userId luôn lấy từ phiên (controller).

// --- Lỗi nghiệp vụ ----------------------------------------------------------------------------

// Cửa sổ 14 ngày chỉ áp cho NGÀY BẮT ĐẦU [Q2]; câu riêng cho chuỗi (requirements bảng thông báo)
const seriesOutOfWindow = () =>
  unprocessable("OUT_OF_BOOKING_WINDOW", "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới");
// Dùng lại mã của đặt một lần [TL-4]; chỉ trả ngày VN của các buổi của CHUỖI bị trùng, không trả
// gì về đơn gây trùng
const seriesConflict = (conflictDates: string[]) =>
  new AppError(409, "BOOKING_CONFLICT", "Có buổi đã có người đặt, chưa có buổi nào được đặt", {
    conflictDates,
  });
// details.recurring luôn là chuỗi của CHÍNH người gọi (BR-09)
const seriesAlreadyBooked = (recurring: RecurringView) =>
  new AppError(409, "ALREADY_BOOKED", "Bạn đã đặt chuỗi này rồi", { recurring });
const recurringLimitReached = () =>
  unprocessable(
    "RECURRING_LIMIT_REACHED",
    `Bạn đã có ${ACTIVE_RECURRING_LIMIT} chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm`,
  );
// details là dữ liệu công khai (bảng giá); web tự ghép câu có tổng mới [Q14]
const seriesPriceChanged = (
  totalPrice: string,
  pricePerSession: string,
  breakdown: BreakdownView[],
) =>
  new AppError(409, "PRICE_CHANGED", "Giá sân vừa thay đổi, vui lòng xác nhận lại", {
    totalPrice,
    pricePerSession,
    breakdown,
  });

// Bước 2–4 cho buổi đầu (booking.rules): thời lượng, đã qua, ngày bắt đầu trong 14 ngày. Thời lượng
// buổi đầu = mọi buổi nên bất biến "đơn ≤ 240 phút" giữ cho cả chuỗi.
const assertFirstSession = (startAt: Date, endAt: Date, now: Date): void => {
  try {
    assertBookingWindow(startAt, endAt, now);
  } catch (err) {
    if (err instanceof AppError && err.code === "OUT_OF_BOOKING_WINDOW") throw seriesOutOfWindow();
    throw err;
  }
};

const firstAndLast = (occurrences: Occurrence[]): { first: Occurrence; last: Occurrence } => {
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];
  // Không thể xảy ra: weeks ≥ 2 đã qua validate
  if (!first || !last) throw new Error("Chuỗi định kỳ không có buổi nào");
  return { first, last };
};

// Dòng gây trùng, mỗi dòng một lần (một dòng có thể trùng nhiều buổi)
const uniqueClashes = (conflicts: Map<number, Clash[]>): Clash[] => [
  ...new Map([...conflicts.values()].flat().map((c) => [c.id, c])).values(),
];

// --- GET /api/recurring-bookings/preview (design 2.3) ------------------------------------------

export type SessionAvailability = "AVAILABLE" | "BOOKED" | "MINE";

export type PreviewSession = {
  index: number;
  date: string;
  startAt: Date;
  endAt: Date;
  price: string;
  availability: SessionAvailability;
};

export type RecurringPreview = {
  courtId: number;
  weeks: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  durationMinutes: number;
  pricePerSession: string;
  totalPrice: string;
  breakdown: BreakdownView[];
  sessions: PreviewSession[];
  conflictCount: number;
  conflictDates: string[];
};

// MINE chỉ khi MỌI đơn trùng buổi đó là của chính khách [TL-2]; trùng cả đơn của mình lẫn đơn
// người khác → BOOKED [Q-QA-02] (khách không nên nghĩ huỷ đơn của mình là đặt được).
const availabilityOf = (hits: Clash[] | undefined, userId: number): SessionAvailability => {
  if (!hits) return "AVAILABLE";
  return hits.every((h) => h.userId === userId) ? "MINE" : "BOOKED";
};

// Chỉ đọc: KHÔNG transaction, KHÔNG khoá (POST kiểm lại dưới khoá). Tuần trùng không là lỗi ở
// xem trước. Không trả id / userId / dữ liệu gì của đơn gây trùng.
export const previewRecurring = async (
  userId: number,
  input: RecurringPreviewQuery,
  now: Date = new Date(),
): Promise<RecurringPreview> => {
  const { courtId, startAt, endAt, weeks } = input;
  assertFirstSession(startAt, endAt, now); // 2–4

  const court = await readBookableCourt(courtId); // 5, 6
  // Giờ mở cửa của cụm không theo ngày → kiểm một lần cho cả chuỗi [Q6]
  assertWithinOpeningHours(startAt, endAt, court.openTime, court.closeTime); // 7

  // Giá tính MỘT lần: các buổi cùng thứ, cùng giờ nên cùng giá [Q4, TL-13]. Nếu sau này có giá
  // theo ngày / ngày lễ thì đổi sang tính từng buổi.
  const { totalPrice: pricePerSession, breakdown } = await quoteBookingPriceDetail(
    prisma,
    courtId,
    startAt,
    endAt,
  );

  const occurrences = buildOccurrences(startAt, endAt, weeks);
  const { first, last } = firstAndLast(occurrences);
  const rows = await findHoldingInRange(prisma, courtId, first.startAt, last.endAt);
  const conflicts = findConflicts(occurrences, rows);
  const conflictDates = conflictDatesOf(occurrences, conflicts);
  const shape = seriesShape(startAt, endAt);
  const price = pricePerSession.toString();

  return {
    courtId,
    weeks,
    dayOfWeek: shape.dayOfWeek,
    startTime: shape.startTime,
    endTime: shape.endTime,
    startDate: shape.startDate,
    endDate: last.date,
    durationMinutes: diffMinutes(startAt, endAt),
    pricePerSession: price,
    // Luôn là tổng của đủ `weeks` buổi (số tiền nếu đặt được)
    totalPrice: pricePerSession.mul(weeks).toString(),
    breakdown: toBreakdownView(breakdown),
    sessions: occurrences.map((o) => ({
      index: o.index,
      date: o.date,
      startAt: o.startAt,
      endAt: o.endAt,
      price,
      availability: availabilityOf(conflicts.get(o.index), userId),
    })),
    conflictCount: conflictDates.length,
    conflictDates,
  };
};

// --- POST /api/recurring-bookings (design 2.4) ------------------------------------------------

// Thứ tự kiểm tra (bảng 2.4) – đổi thứ tự là đổi kết quả QA đã chốt (TC-027):
//   ngoài tx: 2 thời lượng → 3 buổi đầu đã qua → 4 ngày bắt đầu ngoài 14 ngày → buildOccurrences
//   tx câu 1: khoá sân + đọc cờ, giờ mở cửa → 5 không có → 6 ngừng → 7 ngoài giờ mở cửa (mọi buổi)
//   tx câu 2: khoá khách (không còn dòng → 401 SESSION_EXPIRED)
//   tx câu 3 (đọc thường ĐẦU TIÊN): 8 trùng bất kỳ buổi nào → ALREADY_BOOKED / BOOKING_CONFLICT
//   → 8b ≥ 3 chuỗi đang hoạt động [TL-7: SAU 8, để request gửi lại nhận ALREADY_BOOKED]
//   → 9 thiếu giá → 10 tổng khác expectedTotal → INSERT chuỗi + n buổi
// Tất cả hoặc không [Q1, ADR-0010]: mọi lỗi ném trong transaction → rollback, không tạo buổi nào.
// Chờ khoá > LOCK_WAIT_TIMEOUT_SECONDS → 1205 → 503 SERVER_BUSY. Deadlock (không được xảy ra nhờ
// thứ tự khoá cố định) → withDeadlockRetry; test đồng thời kỳ vọng 0 lần thử lại.
export const createRecurring = async (
  userId: number,
  input: CreateRecurringInput,
  now: Date = new Date(),
): Promise<RecurringView> => {
  const { courtId, startAt, endAt, weeks, expectedTotal } = input;
  assertFirstSession(startAt, endAt, now); // 2–4
  const occurrences = buildOccurrences(startAt, endAt, weeks);
  const { first, last } = firstAndLast(occurrences);
  const shape = seriesShape(startAt, endAt);

  return withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // CÂU 1 – KHOÁ SÂN, câu đầu tiên, y hệt đặt một lần (FOR UPDATE OF c FOR SHARE OF v, s).
        // Một chuỗi chỉ ở một sân → mỗi transaction khoá đúng một dòng courts. Yêu cầu khác trên
        // CÙNG sân (chuỗi hoặc đơn lẻ) xếp hàng ở đây.
        const court = await lockBookableCourt(tx, courtId); // 5, 6
        // 7 – kiểm cho MỌI buổi (rẻ; phòng sau này giờ mở cửa theo ngày)
        for (const o of occurrences) {
          assertWithinOpeningHours(o.startAt, o.endAt, court.openTime, court.closeTime);
        }

        // CÂU 2 – KHOÁ KHÁCH (ADR-0007), TRƯỚC câu đọc thường đầu tiên: InnoDB (REPEATABLE READ)
        // tạo snapshot ở câu đọc thường đầu tiên; khoá sau đó thì phép đếm 8b đọc snapshot cũ và
        // khách đặt song song 2 chuỗi ở 2 sân lọt quá 3 chuỗi. Thứ tự khoá toàn hệ thống: courts →
        // venues / sports → users → dòng bookings (theo khoá chính).
        const me = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        if (me.length === 0) throw sessionExpired();

        // 8 – MỘT câu tìm trùng cho cả chuỗi (khoảng bao + lọc từng buổi trong bộ nhớ)
        const rows = await findHoldingInRange(tx, courtId, first.startAt, last.endAt);
        const conflicts = findConflicts(occurrences, rows);
        if (conflicts.size > 0) {
          const clashes = uniqueClashes(conflicts);
          // Gửi lại đúng chuỗi này của chính khách (BR-09, TL-6) → ALREADY_BOOKED kèm chuỗi đó.
          // Chuỗi đọc theo khoá chính VÀ userId: không bao giờ trả chuỗi của người khác.
          const candidateId = commonRecurringId(clashes);
          if (candidateId !== null) {
            const stored = await tx.recurringBooking.findFirst({
              where: { id: candidateId, userId },
              select: recurringViewSelect,
            });
            const resubmit =
              stored !== null &&
              isSameSeriesResubmit(
                clashes,
                userId,
                {
                  id: stored.id,
                  userId,
                  courtId: stored.court.id,
                  weeks: stored.weeks,
                  dayOfWeek: stored.dayOfWeek,
                  startTime: stored.startTime,
                  endTime: stored.endTime,
                  startDate: fromDbDate(stored.startDate),
                },
                { ...shape, courtId, weeks },
              );
            if (stored !== null && resubmit)
              throw seriesAlreadyBooked(toRecurringView(stored, now));
          }
          throw seriesConflict(conflictDatesOf(occurrences, conflicts));
        }

        // 8b – chuỗi đang hoạt động (BR-08): còn ≥ 1 buổi giữ chỗ có giờ kết thúc > now. Đếm SAU
        // khoá users nên chính xác khi cùng khách đặt song song ở nhiều sân. Chuỗi đã huỷ hết /
        // đã chơi hết tự rời hạn mức (BR-13), không cần cột trạng thái [Q11].
        const active = await tx.recurringBooking.count({
          where: {
            userId,
            bookings: { some: { status: { in: HOLDING_STATUSES }, endAt: { gt: now } } },
          },
        });
        if (active >= ACTIVE_RECURRING_LIMIT) throw recurringLimitReached();

        // 9 – giá MỘT lần cho cả chuỗi [Q4, TL-13]; đọc sau khoá sân nên là bản đã commit mới nhất.
        // Nếu sau này có giá theo ngày / ngày lễ thì tính từng buổi ở đây.
        const { totalPrice: pricePerSession, breakdown } = await quoteBookingPriceDetail(
          tx,
          courtId,
          startAt,
          endAt,
        );
        const total = pricePerSession.mul(weeks);

        // 10 – tổng kỳ vọng [Q14]: so bằng Decimal, không so chuỗi
        if (expectedTotal !== undefined && !new Prisma.Decimal(expectedTotal).equals(total)) {
          throw seriesPriceChanged(
            total.toString(),
            pricePerSession.toString(),
            toBreakdownView(breakdown),
          );
        }

        // Ghi: 1 dòng chuỗi + n buổi CONFIRMED (một câu INSERT nhiều dòng). Mọi giá trị do server
        // tính; userId từ phiên. Không truyền req.body vào Prisma.
        const series = await tx.recurringBooking.create({
          data: {
            userId,
            courtId,
            dayOfWeek: shape.dayOfWeek,
            startTime: shape.startTime,
            endTime: shape.endTime,
            startDate: toDbDate(shape.startDate),
            weeks,
          },
          select: { id: true },
        });
        await tx.booking.createMany({
          data: occurrences.map((o) => ({
            userId,
            courtId,
            startAt: o.startAt,
            endAt: o.endAt,
            totalPrice: pricePerSession,
            status: BookingStatus.CONFIRMED,
            recurringId: series.id,
          })),
        });
        const created = await tx.recurringBooking.findUniqueOrThrow({
          where: { id: series.id },
          select: recurringViewSelect,
        });
        return toRecurringView(created, now);
      }, LOCKING_TX_OPTIONS),
    { label: "booking.createRecurring" },
  );
};
