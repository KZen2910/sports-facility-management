import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { AppError, unprocessable } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { MINUTE_MS, diffMinutes, fromDbDate, toDbDate } from "../../utils/time";
import { findHoldingInRange } from "../bookings/booking.overlap";
import { assertBookingWindow, assertWithinOpeningHours } from "../bookings/booking.rules";
import {
  type BreakdownView,
  lockActiveCustomer,
  lockBookableCourt,
  readBookableCourt,
  toBreakdownView,
} from "../bookings/booking.service";
import { notify } from "../notifications/notify";
import { quoteBookingPriceDetail } from "../pricing/pricing.service";
import {
  type Clash,
  type Occurrence,
  type SeriesKey,
  buildOccurrences,
  conflictDatesOf,
  findConflicts,
  isSameSeries,
  ownSeriesIdOf,
  seriesShape,
} from "./recurring.rules";
import {
  ACTIVE_RECURRING_LIMIT,
  type CreateRecurringInput,
  DAILY_RECURRING_LIMIT,
  DAILY_RECURRING_WINDOW_HOURS,
  type RecurringPreviewQuery,
  VENUE_ACTIVE_RECURRING_LIMIT,
} from "./recurring.schema";
import {
  type RecurringRow,
  type RecurringView,
  recurringViewSelect,
  toRecurringView,
} from "./recurring.view";
import { publishSlots } from "../browse/slots.events";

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
// C-1 phương án B (ADR-0010). 422 như RECURRING_LIMIT_REACHED / BOOKING_LIMIT_REACHED: là luật
// nghiệp vụ suy ra từ dữ liệu đã lưu, kiểm trong transaction rồi rollback; 429 để dành cho limiter
// đếm request (TOO_MANY_REQUESTS – web hiểu là "thao tác quá nhanh", có thể thử lại ngay sau đó).
const venueLimitReached = () =>
  unprocessable(
    "RECURRING_VENUE_LIMIT_REACHED",
    "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm",
  );
const dailyLimitReached = () =>
  unprocessable(
    "RECURRING_DAILY_LIMIT_REACHED",
    `Bạn đã tạo ${DAILY_RECURRING_LIMIT} chuỗi định kỳ trong ${DAILY_RECURRING_WINDOW_HOURS} giờ qua, vui lòng thử lại sau`,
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

// Bước 2–4 cho buổi đầu (booking.rules): thời lượng, đã qua, ngày bắt đầu trong 14 ngày (câu riêng
// cho chuỗi). Thời lượng buổi đầu = mọi buổi nên bất biến "đơn ≤ 240 phút" giữ cho cả chuỗi.
const assertFirstSession = (startAt: Date, endAt: Date, now: Date): void =>
  assertBookingWindow(startAt, endAt, now, seriesOutOfWindow);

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

type SessionAvailability = "AVAILABLE" | "BOOKED" | "MINE";

type PreviewSession = {
  index: number;
  date: string;
  startAt: Date;
  endAt: Date;
  price: string;
  availability: SessionAvailability;
};

type RecurringPreview = {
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

type Tx = Prisma.TransactionClient;

// Chuỗi đang đặt: buổi đầu, các buổi, khoá nhận diện (BR-09)
type SeriesRequest = {
  courtId: number;
  startAt: Date;
  endAt: Date;
  weeks: number;
  occurrences: Occurrence[];
  key: SeriesKey;
};

// Khoá nhận diện của chuỗi đã lưu (start_date DATE → "yyyy-MM-dd")
const seriesKeyOf = (row: RecurringRow): SeriesKey => ({
  courtId: row.court.id,
  weeks: row.weeks,
  dayOfWeek: row.dayOfWeek,
  startTime: row.startTime,
  endTime: row.endTime,
  startDate: fromDbDate(row.startDate),
});

// 8 – MỘT câu tìm trùng cho cả chuỗi (khoảng bao + lọc từng buổi trong bộ nhớ). PHẢI là câu đọc
// thường ĐẦU TIÊN của transaction (sau khoá sân + khoá khách).
// Gửi lại đúng chuỗi này của chính khách (BR-09, TL-6) → ALREADY_BOOKED kèm chuỗi đó; còn lại →
// BOOKING_CONFLICT. Chuỗi đọc theo khoá chính VÀ userId: không bao giờ trả chuỗi của người khác.
const assertNoConflict = async (
  tx: Tx,
  userId: number,
  series: SeriesRequest,
  now: Date,
): Promise<void> => {
  const { first, last } = firstAndLast(series.occurrences);
  const rows = await findHoldingInRange(tx, series.courtId, first.startAt, last.endAt);
  const conflicts = findConflicts(series.occurrences, rows);
  if (conflicts.size === 0) return;

  const ownId = ownSeriesIdOf(uniqueClashes(conflicts), userId);
  if (ownId !== null) {
    const stored = await tx.recurringBooking.findFirst({
      where: { id: ownId, userId },
      select: recurringViewSelect,
    });
    if (stored && isSameSeries(seriesKeyOf(stored), series.key)) {
      throw seriesAlreadyBooked(toRecurringView(stored, now));
    }
  }
  throw seriesConflict(conflictDatesOf(series.occurrences, conflicts));
};

// 8b–8d – giới hạn chuỗi (BR-10, C-1 phương án B, ADR-0010). Chạy SAU khoá users (đếm chính xác khi
// cùng khách đặt song song ở nhiều sân / cụm) và SAU 8 (request gửi lại nhận ALREADY_BOOKED).
// "Đang hoạt động" (BR-08): còn ≥ 1 buổi giữ chỗ có giờ kết thúc > now – chuỗi đã huỷ hết / đã chơi
// hết tự rời hạn mức (BR-13), không cần cột trạng thái [Q11].
//   8b ≥ 3 chuỗi đang hoạt động trong tài khoản        → RECURRING_LIMIT_REACHED
//   8c ≥ 1 chuỗi đang hoạt động ở CÙNG cụm sân         → RECURRING_VENUE_LIMIT_REACHED
//   8d ≥ 5 chuỗi TẠO trong 24 giờ qua (kể cả đã huỷ)   → RECURRING_DAILY_LIMIT_REACHED
// 8b trước 8c: giữ kết quả đã chốt ở QA (TC-027, TC-039, TC-083). 8d cuối: chỉ chặn vòng "đặt rồi
// huỷ" lặp lại; khách bình thường không bao giờ chạm tới.
// 8b + 8c tách riêng để hoàn tác huỷ buổi của chuỗi (ux-power 2.5 bước 7) dùng lại; KHÔNG gồm 8d.
export const assertActiveSeriesLimits = async (
  tx: Tx,
  userId: number,
  venueId: number,
  now: Date,
): Promise<void> => {
  const active = { some: { status: { in: HOLDING_STATUSES }, endAt: { gt: now } } };

  const activeCount = await tx.recurringBooking.count({ where: { userId, bookings: active } });
  if (activeCount >= ACTIVE_RECURRING_LIMIT) throw recurringLimitReached(); // 8b

  const inVenue = await tx.recurringBooking.count({
    where: { userId, court: { venueId }, bookings: active },
  });
  if (inVenue >= VENUE_ACTIVE_RECURRING_LIMIT) throw venueLimitReached(); // 8c
};

const assertSeriesLimits = async (
  tx: Tx,
  userId: number,
  venueId: number,
  now: Date,
): Promise<void> => {
  await assertActiveSeriesLimits(tx, userId, venueId, now); // 8b, 8c

  // 8d – index (user_id, created_at). created_at do insertSeries ghi = `now`, cùng đồng hồ với cửa sổ.
  const since = new Date(now.getTime() - DAILY_RECURRING_WINDOW_HOURS * 60 * MINUTE_MS);
  const createdRecently = await tx.recurringBooking.count({
    where: { userId, createdAt: { gt: since } },
  });
  if (createdRecently >= DAILY_RECURRING_LIMIT) throw dailyLimitReached();
};

// 9, 10 – giá MỘT lần cho cả chuỗi [Q4, TL-13]; đọc sau khoá sân nên là bản đã commit mới nhất.
// Nếu sau này có giá theo ngày / ngày lễ thì tính từng buổi ở đây. Tổng kỳ vọng [Q14] so bằng
// Decimal, không so chuỗi.
const priceSeries = async (
  tx: Tx,
  series: SeriesRequest,
  expectedTotal: string | undefined,
): Promise<Prisma.Decimal> => {
  const { totalPrice: pricePerSession, breakdown } = await quoteBookingPriceDetail(
    tx,
    series.courtId,
    series.startAt,
    series.endAt,
  );
  const total = pricePerSession.mul(series.weeks);
  if (expectedTotal !== undefined && !new Prisma.Decimal(expectedTotal).equals(total)) {
    throw seriesPriceChanged(
      total.toString(),
      pricePerSession.toString(),
      toBreakdownView(breakdown),
    );
  }
  return pricePerSession;
};

// Ghi: 1 dòng chuỗi + n buổi CONFIRMED (một câu INSERT nhiều dòng), rồi đọc lại. Mọi giá trị do
// server tính; userId từ phiên; createdAt = now (cửa sổ 24 giờ của 8d). Không truyền req.body vào
// Prisma.
const insertSeries = async (
  tx: Tx,
  userId: number,
  series: SeriesRequest,
  pricePerSession: Prisma.Decimal,
  now: Date,
): Promise<RecurringView> => {
  const { key } = series;
  const created = await tx.recurringBooking.create({
    data: {
      userId,
      courtId: series.courtId,
      dayOfWeek: key.dayOfWeek,
      startTime: key.startTime,
      endTime: key.endTime,
      startDate: toDbDate(key.startDate),
      weeks: series.weeks,
      createdAt: now,
    },
    select: { id: true },
  });
  await tx.booking.createMany({
    data: series.occurrences.map((o) => ({
      userId,
      courtId: series.courtId,
      startAt: o.startAt,
      endAt: o.endAt,
      totalPrice: pricePerSession,
      status: BookingStatus.CONFIRMED,
      recurringId: created.id,
    })),
  });
  const row = await tx.recurringBooking.findUniqueOrThrow({
    where: { id: created.id },
    select: recurringViewSelect,
  });
  return toRecurringView(row, now);
};

// Thứ tự kiểm tra (bảng 2.4) – đổi thứ tự là đổi kết quả QA đã chốt (TC-027):
//   ngoài tx: 2 thời lượng → 3 buổi đầu đã qua → 4 ngày bắt đầu ngoài 14 ngày → buildOccurrences
//   tx câu 1: khoá sân + đọc cụm, cờ, giờ mở cửa → 5 không có → 6 ngừng → 7 ngoài giờ mở cửa
//   tx câu 2: khoá khách (không còn dòng → 401 SESSION_EXPIRED)
//   tx câu 3 (đọc thường ĐẦU TIÊN): 8 trùng bất kỳ buổi nào → ALREADY_BOOKED / BOOKING_CONFLICT
//   → 8b 3 chuỗi / tài khoản → 8c 1 chuỗi / cụm → 8d 5 chuỗi tạo / 24 giờ [TL-7, C-1: SAU 8]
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
  const series: SeriesRequest = {
    courtId,
    startAt,
    endAt,
    weeks,
    occurrences: buildOccurrences(startAt, endAt, weeks),
    key: { ...seriesShape(startAt, endAt), courtId, weeks },
  };

  const view = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // CÂU 1 – KHOÁ SÂN, câu đầu tiên, y hệt đặt một lần (FOR UPDATE OF c FOR SHARE OF v, s).
        // Một chuỗi chỉ ở một sân → mỗi transaction khoá đúng một dòng courts. Yêu cầu khác trên
        // CÙNG sân (chuỗi hoặc đơn lẻ) xếp hàng ở đây.
        const court = await lockBookableCourt(tx, courtId); // 5, 6
        // 7 – kiểm cho MỌI buổi (rẻ; phòng sau này giờ mở cửa theo ngày)
        for (const o of series.occurrences) {
          assertWithinOpeningHours(o.startAt, o.endAt, court.openTime, court.closeTime);
        }

        // CÂU 2 – KHOÁ KHÁCH (ADR-0007), TRƯỚC câu đọc thường đầu tiên: InnoDB (REPEATABLE READ)
        // tạo snapshot ở câu đọc thường đầu tiên; khoá sau đó thì các phép đếm 8b–8d đọc snapshot
        // cũ và khách đặt song song nhiều chuỗi (nhiều sân / cụm) lọt giới hạn. Thứ tự khoá toàn
        // hệ thống: courts → venues / sports → users → dòng bookings (theo khoá chính).
        // Không còn dòng / đã ngừng hoạt động → 401 SESSION_EXPIRED (ADR-0012, lockActiveCustomer)
        await lockActiveCustomer(tx, userId);

        await assertNoConflict(tx, userId, series, now); // 8
        await assertSeriesLimits(tx, userId, court.venueId, now); // 8b–8d
        const pricePerSession = await priceSeries(tx, series, expectedTotal); // 9, 10
        return insertSeries(tx, userId, series, pricePerSession, now);
      }, LOCKING_TX_OPTIONS),
    { label: "booking.createRecurring" },
  );
  // 1 email tổng hợp cho cả chuỗi (email BR-01 sự kiện 2, Q1): SAU commit, ngoài transaction
  notify({ kind: "SERIES_CONFIRMED", recurringId: view.id });
  // Lưới giờ real-time (realtime-slots điểm 2): chỉ các buổi trong 14 ngày được báo
  publishSlots({ kind: "series", recurringId: view.id });
  return view;
};
