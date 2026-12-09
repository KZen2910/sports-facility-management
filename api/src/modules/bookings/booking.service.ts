import { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { AppError, conflict, notFound, sessionExpired, unprocessable } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { withDeadlockRetry } from "../../lib/transaction";
import { diffMinutes } from "../../utils/time";
import { isBookable } from "../courts/court.policy";
import type { PriceBreakdownItem } from "../pricing/pricing.calc";
import { notify } from "../notifications/notify";
import { quoteBookingPriceDetail } from "../pricing/pricing.service";
import { findHoldingInRange } from "./booking.overlap";
import { assertBookingWindow, assertWithinOpeningHours } from "./booking.rules";
import {
  type BookingSlotInput,
  type CreateBookingInput,
  UPCOMING_BOOKING_LIMIT,
} from "./booking.schema";
import { publishSlots } from "../browse/slots.events";

// Đặt sân một lần (design booking 2.3, ADR-0001, ADR-0005, ADR-0007) và báo giá (2.4).
// Mỗi hàm nhận `now` để test cố định "bây giờ".

// --- Lỗi nghiệp vụ (bảng mã lỗi design 2.3) ---------------------------------------------------

export const courtMissing = () => notFound("Sân không tồn tại");
export const courtUnavailable = () =>
  unprocessable("COURT_UNAVAILABLE", "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác");
const bookingConflict = () =>
  conflict("BOOKING_CONFLICT", "Khung giờ này đã có người đặt, vui lòng chọn giờ khác");
export const limitReached = () =>
  unprocessable(
    "BOOKING_LIMIT_REACHED",
    `Bạn đã có ${UPCOMING_BOOKING_LIMIT} đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi`,
  );
// `details.booking` chỉ là đơn của CHÍNH người gọi (design 2.3: không trả đơn của người khác)
const alreadyBooked = (booking: BookingView) =>
  new AppError(409, "ALREADY_BOOKED", "Bạn đã đặt khung giờ này rồi", { booking });
// `details` là dữ liệu công khai (bảng giá); web tự ghép câu có giá mới [Q-QA-10]
export const priceChanged = (totalPrice: string, breakdown: BreakdownView[]) =>
  new AppError(409, "PRICE_CHANGED", "Giá sân vừa thay đổi, vui lòng xác nhận lại", {
    totalPrice,
    breakdown,
  });

// --- Kiểu trả về ----------------------------------------------------------------------------

// Tiền là chuỗi Decimal ("300000"), giống totalPrice của đơn
export type BreakdownView = { start: string; end: string; pricePerHour: string; amount: string };

export type BookingView = {
  id: number;
  courtId: number;
  startAt: Date;
  endAt: Date;
  totalPrice: string;
  status: BookingStatus;
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string };
};

export type QuoteView = {
  courtId: number;
  startAt: Date;
  endAt: Date;
  durationMinutes: number;
  totalPrice: string;
  breakdown: BreakdownView[];
};

// Chỉ cột công khai: không có userId, email, số điện thoại (TC-010, TC-031)
const bookingViewSelect = {
  id: true,
  courtId: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  status: true,
  court: {
    select: {
      id: true,
      name: true,
      sport: { select: { id: true, name: true } },
      venue: { select: { id: true, slug: true, name: true, address: true } },
    },
  },
} as const satisfies Prisma.BookingSelect;

type BookingRow = Prisma.BookingGetPayload<{ select: typeof bookingViewSelect }>;

const toBookingView = (row: BookingRow): BookingView => ({
  id: row.id,
  courtId: row.courtId,
  startAt: row.startAt,
  endAt: row.endAt,
  totalPrice: row.totalPrice.toString(),
  status: row.status,
  court: { id: row.court.id, name: row.court.name, sport: row.court.sport },
  venue: row.court.venue,
});

export const toBreakdownView = (items: PriceBreakdownItem[]): BreakdownView[] =>
  items.map((x) => ({
    start: x.start,
    end: x.end,
    pricePerHour: x.pricePerHour.toString(),
    amount: x.amount.toString(),
  }));

type LockedCourt = {
  venueId: number;
  courtActive: unknown;
  venueActive: unknown;
  sportActive: unknown;
  openTime: string;
  closeTime: string;
};

// --- Khoá / đọc sân (dùng chung đặt một lần, báo giá và đặt định kỳ) ---------------------------

// CÂU KHOÁ SÂN, PHẢI LÀ CÂU ĐẦU TIÊN của transaction đặt sân (ADR-0001, ADR-0005; đặt định kỳ
// ADR-0010): request thứ hai đặt cùng sân chờ request thứ nhất commit; sân khác chạy song song.
// Cùng câu đọc cờ hoạt động của sân con / cụm / môn (ADR-0003) và GIỜ MỞ CỬA: venues đang bị giữ
// FOR SHARE nên Quản lý không đổi được giờ / ngừng cụm giữa lúc kiểm và lúc ghi (BR-04).
// Không có sân → 404 (bước 5); sân / cụm / môn ngừng → 422 COURT_UNAVAILABLE (bước 6).
export const lockBookableCourt = async (
  tx: Prisma.TransactionClient,
  courtId: number,
): Promise<{ venueId: number; openTime: string; closeTime: string }> => {
  const locked = await tx.$queryRaw<LockedCourt[]>`
    SELECT v.id AS venueId, c.is_active AS courtActive, v.is_active AS venueActive,
           s.is_active AS sportActive, v.open_time AS openTime, v.close_time AS closeTime
    FROM courts c
    JOIN venues v ON v.id = c.venue_id
    JOIN sports s ON s.id = c.sport_id
    WHERE c.id = ${courtId}
    FOR UPDATE OF c FOR SHARE OF v, s`;
  const court = locked[0];
  if (!court) throw courtMissing(); // 5
  const bookable = isBookable({
    courtActive: isTrue(court.courtActive),
    venueActive: isTrue(court.venueActive),
    sportActive: isTrue(court.sportActive),
  });
  if (!bookable) throw courtUnavailable(); // 6
  // venueId: giới hạn 1 chuỗi đang hoạt động / cụm của đặt định kỳ (ADR-0010)
  return { venueId: Number(court.venueId), openTime: court.openTime, closeTime: court.closeTime };
};

// CÂU KHOÁ KHÁCH (ADR-0007, ADR-0012), đứng SAU lockBookableCourt và TRƯỚC câu đọc thường đầu tiên
// của transaction đặt sân / đặt chuỗi (snapshot InnoDB tạo ở câu đọc thường đầu tiên). Theo khoá
// chính → đúng 1 dòng, không gap lock. Thứ tự khoá toàn hệ thống: courts → venues / sports → users
// → bookings. Không còn dòng (tài khoản bị xoá sau requireAuth, bảo mật T-4) HOẶC is_active = false
// (Quản lý ngừng tài khoản sau khi request đã qua requireAuth – people 2.12, TL-6) → 401
// SESSION_EXPIRED (errorHandler xoá cookie). Đọc có khoá thấy bản mới nhất đã commit: ngừng commit
// trước câu này thì không đơn nào được tạo; commit sau thì câu ngừng chờ khoá này và huỷ luôn đơn mới.
// Mọi đường tạo đơn về sau (đặt hộ, giữ chỗ VNPay) dùng chung hàm này.
export const lockActiveCustomer = async (
  tx: Prisma.TransactionClient,
  userId: number,
): Promise<void> => {
  const me = await tx.$queryRaw<{ id: number; isActive: unknown }[]>`
    SELECT id, is_active AS isActive FROM users WHERE id = ${userId} FOR UPDATE`;
  const row = me[0];
  if (!row || !isTrue(row.isActive)) throw sessionExpired();
};

// Đọc sân KHÔNG khoá (báo giá, xem trước chuỗi): cùng kiểm tra 5, 6 với lockBookableCourt.
export const readBookableCourt = async (
  courtId: number,
): Promise<{ openTime: string; closeTime: string }> => {
  const court = await prisma.court.findUnique({
    where: { id: courtId },
    select: {
      isActive: true,
      sport: { select: { isActive: true } },
      venue: { select: { isActive: true, openTime: true, closeTime: true } },
    },
  });
  if (!court) throw courtMissing();
  const bookable = isBookable({
    courtActive: court.isActive,
    venueActive: court.venue.isActive,
    sportActive: court.sport.isActive,
  });
  if (!bookable) throw courtUnavailable();
  return { openTime: court.venue.openTime, closeTime: court.venue.closeTime };
};

// --- POST /api/bookings (design 2.3) ----------------------------------------------------------

// Thứ tự kiểm tra (BR-06, bảng 2.3) – đổi thứ tự là đổi kết quả QA đã chốt:
//   ngoài tx: 2 thời lượng → 3 giờ đã qua → 4 cửa sổ 14 ngày (booking.rules)
//   tx câu 1: khoá sân + đọc cờ, giờ mở cửa → 5 không có → 6 ngừng → 7 ngoài giờ mở cửa
//   tx câu 2: khoá khách (không còn dòng → 401 SESSION_EXPIRED, T-4) → 8 trùng (ALREADY_BOOKED /
//             BOOKING_CONFLICT) → 8b giới hạn 10 đơn
//             → 9 thiếu giá → 10 giá kỳ vọng → INSERT
// Chờ khoá quá LOCK_WAIT_TIMEOUT_SECONDS → MySQL 1205 → 503 SERVER_BUSY (errorHandler), không thử
// lại. Deadlock (không được xảy ra nhờ thứ tự khoá cố định) → withDeadlockRetry thử lại cả
// transaction từ câu khoá; test đồng thời kỳ vọng 0 lần thử lại [TL-11].
export const createBooking = async (
  userId: number,
  input: CreateBookingInput,
  now: Date = new Date(),
): Promise<BookingView> => {
  const { courtId, startAt, endAt, expectedPrice } = input;
  assertBookingWindow(startAt, endAt, now);

  const view = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // CÂU 1 – KHOÁ SÂN, PHẢI LÀ CÂU ĐẦU TIÊN của transaction (lockBookableCourt) → 5, 6, 7
        const court = await lockBookableCourt(tx, courtId);
        assertWithinOpeningHours(startAt, endAt, court.openTime, court.closeTime); // 7

        // CÂU 2 – KHOÁ KHÁCH (ADR-0007): hai đơn của CÙNG một khách ở hai sân khác nhau xếp hàng ở
        // bước đếm, nên giới hạn 10 đơn chính xác (không lọt 11). Theo khoá chính → đúng 1 dòng,
        // không gap lock. Chỉ chạy khi 5–7 đã qua (lỗi sớm không giữ khoá khách).
        // Thứ tự khoá toàn hệ thống: courts (FOR UPDATE) → venues / sports (FOR SHARE) → users
        // (FOR UPDATE). Không đường nào giữ users rồi xin courts → không có vòng chờ.
        // PHẢI đứng TRƯỚC câu đọc thường đầu tiên: InnoDB (REPEATABLE READ) tạo snapshot ở câu
        // đọc thường đầu tiên; khoá sau đó thì phép đếm đọc snapshot cũ và giới hạn bị lọt.
        // Tài khoản bị xoá (bảo mật T-4) hoặc vừa bị ngừng hoạt động (ADR-0012) sau requireAuth:
        // báo phiên hết hạn thay vì để INSERT vướng khoá ngoại thành 500 / tạo đơn cho khách đã ngừng.
        await lockActiveCustomer(tx, userId);

        // 8 – câu đọc thường đầu tiên (snapshot tạo ở đây, sau cả hai khoá). Đơn chưa huỷ trùng giờ
        // trên sân này: [startAt, endAt) chồng [otherStart, otherEnd) khi start < otherEnd && end >
        // otherStart (utils/time overlaps). Đọc thường, không FOR UPDATE trên bookings → không gap lock.
        // Dùng chung câu của đặt chuỗi (booking.overlap.ts): thêm cận dưới thừa start_at > startAt −
        // 240' để MySQL quét theo khoảng của index (court_id, start_at, end_at, status) thay vì cả
        // lịch sử sân (TB-2; không có cận dưới thì MySQL chọn ref trên index court_id).
        const clashes = await findHoldingInRange(tx, courtId, startAt, endAt);
        if (clashes.length > 0) {
          // Bấm 2 lần / trình duyệt gửi lại [Q10]: đơn gây trùng là của chính khách, cùng sân,
          // ĐÚNG khung → trả lại đơn đó. Chồng một phần lên đơn của mình vẫn là BOOKING_CONFLICT [TL-2].
          const own = clashes.find(
            (b) =>
              b.userId === userId &&
              b.startAt.getTime() === startAt.getTime() &&
              b.endAt.getTime() === endAt.getTime(),
          );
          if (!own) throw bookingConflict();
          const row = await tx.booking.findUniqueOrThrow({
            where: { id: own.id },
            select: bookingViewSelect,
          });
          throw alreadyBooked(toBookingView(row));
        }

        // 8b – SAU bước 8: request gửi lại của đơn thứ 10 vừa tạo nhận ALREADY_BOOKED, không phải
        // "đã đủ 10 đơn". Đơn sắp tới = đơn MỘT LẦN chưa huỷ, bắt đầu sau `now`. Buổi của chuỗi định
        // kỳ KHÔNG tính (recurringId null) – chuỗi có trần riêng 3 chuỗi đang hoạt động (ADR-0010,
        // design recurring-booking 2.5; trước đây TL-3 của booking đếm cả buổi định kỳ).
        const upcoming = await tx.booking.count({
          where: {
            userId,
            recurringId: null,
            status: { in: HOLDING_STATUSES },
            startAt: { gt: now },
          },
        });
        if (upcoming >= UPCOMING_BOOKING_LIMIT) throw limitReached();

        // 9 – giá tính ở server theo phút qua mọi khung (ADR-0005); thiếu phút → NO_PRICE_RULE.
        //     Bảng giá đọc sau khoá sân nên là bản đã commit mới nhất.
        const { totalPrice, breakdown } = await quoteBookingPriceDetail(
          tx,
          courtId,
          startAt,
          endAt,
        );

        // 10 – giá kỳ vọng [Q8]: so bằng Decimal, không so chuỗi [Q-QA-05]
        if (expectedPrice !== undefined && !new Prisma.Decimal(expectedPrice).equals(totalPrice)) {
          throw priceChanged(totalPrice.toString(), toBreakdownView(breakdown));
        }

        // userId lấy từ phiên; status ghi tường minh CONFIRMED [Q3] (default PENDING để dành cho
        // giữ chỗ VNPay, TL-9); recurringId để trống (BR-08). Không truyền req.body vào Prisma.
        const created = await tx.booking.create({
          data: { userId, courtId, startAt, endAt, totalPrice, status: BookingStatus.CONFIRMED },
          select: bookingViewSelect,
        });
        return toBookingView(created);
      }, LOCKING_TX_OPTIONS),
    { label: "booking.create" },
  );
  // Email xác nhận (email BR-01 sự kiện 1, ADR-0014): SAU commit – ngoài callback $transaction và
  // sau withDeadlockRetry (deadlock thử lại không ra 2 email; 409 / 422 ném trước dòng này).
  notify({ kind: "BOOKING_CONFIRMED", bookingId: view.id });
  // Lưới giờ real-time (realtime-slots điểm 1): cũng SAU commit, không ném lỗi
  publishSlots({ kind: "bookings", bookingIds: [view.id] });
  return view;
};

// --- GET /api/bookings/quote (design 2.4) -----------------------------------------------------

// Báo giá công khai: cùng kiểm tra 2–7 và cùng hàm tính giá với POST, nhưng KHÔNG transaction,
// KHÔNG khoá, KHÔNG kiểm trùng / giới hạn đơn / giá kỳ vọng (POST kiểm lại dưới khoá).
export const quoteBooking = async (
  input: BookingSlotInput,
  now: Date = new Date(),
): Promise<QuoteView> => {
  const { courtId, startAt, endAt } = input;
  assertBookingWindow(startAt, endAt, now);

  const court = await readBookableCourt(courtId);
  assertWithinOpeningHours(startAt, endAt, court.openTime, court.closeTime);

  const { totalPrice, breakdown } = await quoteBookingPriceDetail(prisma, courtId, startAt, endAt);
  return {
    courtId,
    startAt,
    endAt,
    durationMinutes: diffMinutes(startAt, endAt),
    totalPrice: totalPrice.toString(),
    breakdown: toBreakdownView(breakdown),
  };
};
