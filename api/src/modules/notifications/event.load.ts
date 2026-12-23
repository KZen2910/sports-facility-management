import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import type { EmailKind, NotificationEvent } from "./events";
import type { SkipReason } from "./log";
import type { EventContext } from "./inApp.types";
import {
  type MoveRecord,
  rescheduleGroup,
  sameSpotFull,
  toSpotOf,
} from "../bookings/booking.move.view";
import { MOVABLE_STATUSES } from "../bookings/booking.move.rules";
import type {
  BookingInfo,
  EmailData,
  Place,
  Recipient,
  SeriesInfo,
  SeriesPosition,
  SessionInfo,
} from "./templates/types";

// Nạp dữ liệu cho email (design email 3 `email.load.ts`). Chạy NỀN, SAU commit, bằng `prisma` đọc
// thường (không transaction, không khoá). Chỉ chọn cột được phép đưa vào thư (BR-08): KHÔNG đọc
// SĐT, tên / id Quản lý, lý do ngừng tài khoản. Đơn / chuỗi không còn (không thể xảy ra vì không
// xoá đơn) → null → dispatcher log `skipped reason=not_found`.

const DAY_MS = 24 * 60 * 60 * 1000;

const recipientSelect = {
  // Không đọc họ tên: thư chào "Chào bạn," (M-2)
  // id chỉ làm khoá hạn mức theo tài khoản (recipientGuard), không vào thư
  select: {
    id: true,
    // Tên chỉ đi vào ngữ cảnh kênh trong web (gửi Quản lý / Nhân viên), KHÔNG vào email (BR-08)
    name: true,
    email: true,
    isActive: true,
    notifyBookingConfirmed: true,
    notifySelfCancelled: true,
  },
} as const satisfies Prisma.UserDefaultArgs;

const placeSelect = {
  select: {
    name: true,
    venueId: true,
    sport: { select: { name: true } },
    venue: { select: { name: true, address: true } },
  },
} as const satisfies Prisma.CourtDefaultArgs;

type PlaceRow = Prisma.CourtGetPayload<typeof placeSelect>;

const toPlace = (court: PlaceRow): Place => ({
  venueName: court.venue.name,
  venueAddress: court.venue.address,
  courtName: court.name,
  sportName: court.sport.name,
});

const bookingSelect = {
  id: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  court: placeSelect,
} as const satisfies Prisma.BookingSelect;

type BookingRow = Prisma.BookingGetPayload<{ select: typeof bookingSelect }>;

const toBookingInfo = (row: BookingRow): BookingInfo => ({
  id: row.id,
  startAt: row.startAt,
  endAt: row.endAt,
  totalPrice: row.totalPrice,
  ...toPlace(row.court),
});

// Đơn lẻ (sự kiện 1, 3, 5) kèm khách và vị trí trong chuỗi (k/n) nếu là buổi của chuỗi [TL-5, Q-QA-05]
const loadBooking = (bookingId: number) =>
  prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      ...bookingSelect,
      status: true,
      createdAt: true,
      cancelledAt: true,
      cancelReason: true,
      user: recipientSelect,
      recurring: {
        select: {
          weeks: true,
          bookings: { select: { id: true }, orderBy: [{ startAt: "asc" }, { id: "asc" }] },
        },
      },
    },
  });

type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>;

const positionOf = (row: LoadedBooking): SeriesPosition | null => {
  if (!row.recurring) return null;
  const index = row.recurring.bookings.findIndex((b) => b.id === row.id);
  return index < 0 ? null : { k: index + 1, n: row.recurring.weeks };
};

// Chuỗi (sự kiện 2, 4, 6): thông tin chuỗi + id mọi buổi theo startAt (để đánh số k/n)
const loadSeries = (recurringId: number) =>
  prisma.recurringBooking.findUnique({
    where: { id: recurringId },
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      weeks: true,
      user: recipientSelect,
      court: placeSelect,
      bookings: {
        select: { id: true, startAt: true, endAt: true, totalPrice: true, status: true },
        orderBy: [{ startAt: "asc" }, { id: "asc" }],
      },
    },
  });

type LoadedSeries = NonNullable<Awaited<ReturnType<typeof loadSeries>>>;

const toSeriesInfo = (row: LoadedSeries): SeriesInfo => ({
  id: row.id,
  dayOfWeek: row.dayOfWeek,
  startTime: row.startTime,
  endTime: row.endTime,
  weeks: row.weeks,
  ...toPlace(row.court),
});

const sessionsOf = (row: LoadedSeries, ids: ReadonlySet<number>): SessionInfo[] =>
  row.bookings.flatMap((b, i) =>
    ids.has(b.id)
      ? [
          {
            id: b.id,
            startAt: b.startAt,
            endAt: b.endAt,
            totalPrice: b.totalPrice,
            k: i + 1,
            n: row.weeks,
          },
        ]
      : [],
  );

// ĐÚNG các dòng mà câu UPDATE của thao tác này đã đổi (design 2.3): trong danh sách ứng viên, đã
// CANCELLED, cancelled_at = now của câu UPDATE (DATETIME(3), tới mili giây), đúng người huỷ. Buổi bị
// huỷ lẻ ở tab khác / bị check-in giữa hai câu không lọt vào.
type CancelledBy = { cancelledAt: Date; actor: CancelActor; adminId?: number };

const cancelledByThisUpdate = (
  candidateIds: number[],
  by: CancelledBy,
): Prisma.BookingWhereInput => ({
  id: { in: candidateIds },
  status: BookingStatus.CANCELLED,
  cancelledAt: by.cancelledAt,
  cancelledBy: by.actor,
  ...(by.adminId !== undefined ? { cancelledById: by.adminId } : {}),
});

const cancelledIdsOf = async (
  candidateIds: number[],
  by: CancelledBy,
  extra: Prisma.BookingWhereInput,
): Promise<Array<{ id: number; cancelReason: string | null }>> => {
  if (candidateIds.length === 0) return [];
  return prisma.booking.findMany({
    where: { ...cancelledByThisUpdate(candidateIds, by), ...extra },
    select: { id: true, cancelReason: true },
  });
};

const recipientOf = (user: {
  id: number;
  email: string;
  isActive: boolean;
  notifyBookingConfirmed: boolean;
  notifySelfCancelled: boolean;
}): Recipient => ({
  email: user.email,
  userId: user.id,
  isActive: user.isActive,
  prefs: {
    bookingConfirmation: user.notifyBookingConfirmed,
    selfCancellation: user.notifySelfCancelled,
  },
});

// Người nhận thư bảo mật: không có tuỳ chọn tắt (prefs = null)
const securityRecipientOf = (user: {
  id: number;
  email: string;
  isActive: boolean;
}): Recipient => ({
  email: user.email,
  userId: user.id,
  isActive: user.isActive,
  prefs: null,
});

type BookingTime = { startAt: Date; endAt: Date; status: BookingStatus };

// Buổi "vẫn giữ" khi khách huỷ cả chuỗi (AC-03.2, recurring-booking BR-12): còn giữ chỗ (PENDING /
// CONFIRMED) và bắt đầu SAU lúc huỷ, TRƯỚC lúc huỷ + 24 giờ (hai đầu mở). Hàm thuần để test biên.
export const keptWithin24h = (
  bookings: readonly BookingTime[],
  cancelledAt: Date,
): Array<{ startAt: Date; endAt: Date }> => {
  const now = cancelledAt.getTime();
  return bookings
    .filter(
      (b) =>
        (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
        b.startAt.getTime() > now &&
        b.startAt.getTime() < now + DAY_MS,
    )
    .map((b) => ({ startAt: b.startAt, endAt: b.endAt }));
};

// ----- Mỗi sự kiện một hàm nạp (bảng LOADERS bên dưới) -----

type EventOf<K extends EmailKind> = Extract<NotificationEvent, { kind: K }>;
type DataOf<K extends EmailKind> = Extract<EmailData, { kind: K }>;
// Bỏ qua có lý do riêng (thay cho `null` = not_found): email đổi lịch quyết định gửi / bỏ ở đây
export type SkipResult = { skip: SkipReason };
// Kết quả nạp: phần email (như cũ) và ngữ cảnh cho kênh trong web (ADR-0042); null = sự kiện không có
// thông báo trong web (thư bảo mật)
export type Loaded<K extends EmailKind = EmailKind> = {
  email: DataOf<K>;
  context: EventContext | null;
};
type Loader<K extends EmailKind> = (event: EventOf<K>) => Promise<Loaded<K> | SkipResult | null>;

const customerOf = (user: { id: number; name: string; isActive: boolean }) => ({
  id: user.id,
  name: user.name,
  isActive: user.isActive,
});

// Ngữ cảnh của sự kiện một đơn: cụm của đơn, khách, người gây ra (bị loại khỏi người nhận)
const bookingContext = (
  row: Pick<LoadedBooking, "id" | "user" | "court">,
  actorIds: number[],
  extraVenueIds: number[] = [],
): EventContext => ({
  actorIds,
  customer: customerOf(row.user),
  venueIds: [...new Set([row.court.venueId, ...extraVenueIds])],
  venueCounts: [],
  bookingId: row.id,
  recurringId: null,
  count: 1,
});

const loadBookingConfirmed: Loader<"BOOKING_CONFIRMED"> = async (event) => {
  const row = await loadBooking(event.bookingId);
  if (!row) return null;
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      booking: toBookingInfo(row),
      createdAt: row.createdAt,
    },
    context: bookingContext(row, [row.user.id]),
  };
};

// Email huỷ gửi trễ (ux-power 2.8): quyết định gửi hay bỏ đọc từ DB lúc hẹn giờ chạy.
//   đơn không còn CANCELLED → undone (đã hoàn tác); dòng lịch sử mới nhất ≠ statusEventId →
//   superseded (huỷ lại sau đó, dòng sau lo); giành quyền bằng UPDATE notified_at (0 dòng → superseded: tiến trình khác đã gửi).
// Không có statusEventId (đường cũ) → không đọc lịch sử, gửi như trước.
const checkCancelEvent = async (
  bookingId: number,
  statusEventId: number | undefined,
  status: BookingStatus,
): Promise<SkipResult | null> => {
  if (statusEventId === undefined) return null;
  // Đã hoàn tác thì dòng mới nhất là UNCANCEL (≠ statusEventId): xét trạng thái TRƯỚC để lý do đúng là
  // `undone`, không bị che bởi `superseded`
  if (status !== BookingStatus.CANCELLED) return { skip: "undone" };
  const newest = await prisma.bookingStatusEvent.findFirst({
    where: { bookingId },
    orderBy: { id: "desc" },
    select: { id: true },
  });
  if (newest?.id !== statusEventId) return { skip: "superseded" };
  const { count } = await prisma.bookingStatusEvent.updateMany({
    where: { id: statusEventId, notifiedAt: null },
    data: { notifiedAt: new Date() },
  });
  return count === 1 ? null : { skip: "superseded" };
};

// Người huỷ hộ: actor_id của dòng lịch sử CANCEL (statusEventId; đường cũ không có thì lấy dòng CANCEL
// mới nhất của đơn). Không có dòng nào → null (không loại ai).
const cancelActorOf = async (
  bookingId: number,
  statusEventId: number | undefined,
): Promise<number | null> => {
  const row =
    statusEventId === undefined
      ? await prisma.bookingStatusEvent.findFirst({
          where: { bookingId, kind: "CANCEL" },
          orderBy: { id: "desc" },
          select: { actorId: true },
        })
      : await prisma.bookingStatusEvent.findUnique({
          where: { id: statusEventId },
          select: { actorId: true },
        });
  return row?.actorId ?? null;
};

const loadBookingCancelledByCustomer: Loader<"BOOKING_CANCELLED_BY_CUSTOMER"> = async (event) => {
  const row = await loadBooking(event.bookingId);
  if (!row) return null;
  const skip = await checkCancelEvent(event.bookingId, event.statusEventId, row.status);
  if (skip) return skip;
  if (!row.cancelledAt) return null;
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      booking: toBookingInfo(row),
      cancelledAt: row.cancelledAt,
      position: positionOf(row),
    },
    context: bookingContext(row, [row.user.id]),
  };
};

const loadBookingCancelledByAdmin: Loader<"BOOKING_CANCELLED_BY_ADMIN"> = async (event) => {
  const row = await loadBooking(event.bookingId);
  if (!row) return null;
  const skip = await checkCancelEvent(event.bookingId, event.statusEventId, row.status);
  if (skip) return skip;
  const actorId = await cancelActorOf(event.bookingId, event.statusEventId);
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      booking: toBookingInfo(row),
      reason: row.cancelReason ?? "",
      position: positionOf(row),
    },
    context: bookingContext(row, actorId === null ? [] : [actorId]),
  };
};

const seriesContext = (
  row: Pick<LoadedSeries, "id" | "user" | "court">,
  actorIds: number[],
  count: number,
): EventContext => ({
  actorIds,
  customer: customerOf(row.user),
  venueIds: [row.court.venueId],
  venueCounts: [],
  bookingId: null,
  recurringId: row.id,
  count,
});

const loadSeriesConfirmed: Loader<"SERIES_CONFIRMED"> = async (event) => {
  const row = await loadSeries(event.recurringId);
  if (!row || row.bookings.length === 0) return null;
  const sessions = sessionsOf(row, new Set(row.bookings.map((b) => b.id)));
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      series: toSeriesInfo(row),
      sessions,
    },
    context: seriesContext(row, [row.user.id], sessions.length),
  };
};

const loadSeriesCancelledByCustomer: Loader<"SERIES_CANCELLED_BY_CUSTOMER"> = async (event) => {
  const row = await loadSeries(event.recurringId);
  if (!row) return null;
  const cancelled = await cancelledIdsOf(
    event.candidateIds,
    { cancelledAt: event.cancelledAt, actor: CancelActor.CUSTOMER },
    { recurringId: event.recurringId },
  );
  if (cancelled.length === 0) return null;
  const sessions = sessionsOf(row, new Set(cancelled.map((c) => c.id)));
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      series: toSeriesInfo(row),
      sessions,
      kept: keptWithin24h(row.bookings, event.cancelledAt),
      cancelledAt: event.cancelledAt,
    },
    context: seriesContext(row, [row.user.id], sessions.length),
  };
};

const loadSeriesCancelledByAdmin: Loader<"SERIES_CANCELLED_BY_ADMIN"> = async (event) => {
  const row = await loadSeries(event.recurringId);
  if (!row) return null;
  const cancelled = await cancelledIdsOf(
    event.candidateIds,
    { cancelledAt: event.cancelledAt, actor: CancelActor.ADMIN, adminId: event.adminId },
    { recurringId: event.recurringId },
  );
  if (cancelled.length === 0) return null;
  const sessions = sessionsOf(row, new Set(cancelled.map((c) => c.id)));
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      series: toSeriesInfo(row),
      sessions,
      reason: cancelled[0]?.cancelReason ?? "",
    },
    context: seriesContext(row, [event.adminId], sessions.length),
  };
};

const loadCustomerBookingsCancelled: Loader<"CUSTOMER_BOOKINGS_CANCELLED"> = async (event) => {
  if (event.candidateIds.length === 0) return null;
  const [user, rows] = await Promise.all([
    prisma.user.findUnique({ where: { id: event.customerId }, ...recipientSelect }),
    prisma.booking.findMany({
      where: {
        ...cancelledByThisUpdate(event.candidateIds, {
          cancelledAt: event.cancelledAt,
          actor: CancelActor.ADMIN,
          adminId: event.adminId,
        }),
        userId: event.customerId,
      },
      select: { ...bookingSelect, cancelReason: true },
    }),
  ]);
  if (!user || rows.length === 0) return null;
  // Số đơn theo cụm: Nhân viên chỉ thấy số đơn thuộc cụm của mình (TQ-6)
  const perVenue = new Map<number, number>();
  for (const row of rows) {
    perVenue.set(row.court.venueId, (perVenue.get(row.court.venueId) ?? 0) + 1);
  }
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(user),
      bookings: rows.map(toBookingInfo),
      reason: rows[0]?.cancelReason ?? "",
    },
    context: {
      actorIds: [event.adminId],
      customer: customerOf(user),
      venueIds: [...perVenue.keys()],
      venueCounts: [...perVenue].map(([venueId, count]) => ({ venueId, count })),
      bookingId: null,
      recurringId: null,
      count: rows.length,
    },
  };
};

// Số dòng lịch sử đọc để tìm nhóm lần dời (đủ cho nhóm trong cửa sổ hoàn tác)
const RESCHEDULE_HISTORY_LIMIT = 20;

// Đánh dấu các dòng chưa xử lý của đơn (id ≤ moveId) là đã xử lý email. true = có dòng được đánh dấu
// (người gọi giành được quyền gửi).
const claimMoves = async (bookingId: number, moveId: number): Promise<boolean> => {
  const { count } = await prisma.bookingMove.updateMany({
    where: { bookingId, id: { lte: moveId }, notifiedAt: null },
    data: { notifiedAt: new Date() },
  });
  return count > 0;
};

// Email "đã đổi lịch" (design admin-calendar-dnd 2.7): hẹn giờ chỉ là nhắc kiểm tra; QUYẾT ĐỊNH gửi
// hay bỏ nằm ở đây, đọc từ DB – nên đúng cả khi chạy nhiều tiến trình.
//   dòng mới nhất ≠ moveId → superseded (dòng sau lo); đơn không còn PENDING / CONFIRMED → not_found;
//   nhóm = mọi dòng chưa đánh dấu `notified_at`; ban đầu của nhóm = hiện tại → unchanged (đã hoàn tác về như cũ).
const loadBookingRescheduled: Loader<"BOOKING_RESCHEDULED"> = async (event) => {
  const [row, newest] = await Promise.all([
    loadBooking(event.bookingId),
    prisma.bookingMove.findMany({
      where: { bookingId: event.bookingId },
      orderBy: { id: "desc" },
      take: RESCHEDULE_HISTORY_LIMIT,
    }),
  ]);
  if (!row) return null;
  const moves: MoveRecord[] = newest.reverse();
  if (moves[moves.length - 1]?.id !== event.moveId) return { skip: "superseded" };
  if (!MOVABLE_STATUSES.includes(row.status)) return null;
  const group = rescheduleGroup(moves);
  if (!group) return null;
  const last = moves[moves.length - 1];
  if (!last) return null;
  // "Cuối" = trạng thái hiện tại của đơn (dòng cuối của lịch sử đã ghi đúng chỗ đó)
  const current = toSpotOf(last);
  if (sameSpotFull(group.before, current)) {
    // Hoàn tác về như cũ: không gửi, nhưng vẫn đánh dấu đã xử lý để lần dời sau tính "lịch cũ" từ đây
    await claimMoves(event.bookingId, event.moveId);
    return { skip: "unchanged" };
  }
  const beforeCourt = await prisma.court.findUnique({
    where: { id: group.before.courtId },
    select: { name: true, venueId: true },
  });
  // Giành quyền gửi: chỉ MỘT tiến trình đánh dấu được các dòng này; tiến trình đến sau (hẹn giờ của
  // dòng cũ chạy ở nơi khác) thấy 0 dòng → bỏ. Nhờ vậy không gửi trùng khi chạy nhiều tiến trình.
  if (!(await claimMoves(event.bookingId, event.moveId))) return { skip: "superseded" };
  return {
    email: {
      kind: event.kind,
      recipient: recipientOf(row.user),
      booking: toBookingInfo(row),
      before: {
        courtName: beforeCourt?.name ?? "",
        startAt: group.before.startAt,
        endAt: group.before.endAt,
        totalPrice: group.before.price,
      },
    },
    // Mọi Quản lý đã dời trong nhóm đều là người gây ra (2 Quản lý cùng dời thì không ai nhận)
    context: {
      ...bookingContext(
        row,
        [...new Set(group.rows.map((m) => m.actorId))],
        beforeCourt ? [beforeCourt.venueId] : [],
      ),
      ...(beforeCourt && beforeCourt.venueId !== row.court.venueId
        ? { move: { fromVenueId: beforeCourt.venueId, toVenueId: row.court.venueId } }
        : {}),
    },
  };
};

// Mã OTP (ADR-0031): đọc dòng mã theo codeId. Không còn hiệu lực (đã dùng, bị thay, hết hạn) → superseded;
// tài khoản ngừng / không còn → not_found. Mã rõ lấy từ sự kiện (DB chỉ có băm). prefs = null: bắt buộc.
const loadPasswordResetCode: Loader<"PASSWORD_RESET_CODE"> = async (event) => {
  const row = await prisma.passwordResetCode.findUnique({
    where: { id: event.codeId },
    select: {
      userId: true,
      expiresAt: true,
      usedAt: true,
      revokedAt: true,
      user: { select: { id: true, email: true, isActive: true } },
    },
  });
  if (!row || row.userId !== event.userId) return null;
  if (!row.user.isActive) return { skip: "not_found" };
  if (row.usedAt !== null || row.revokedAt !== null || row.expiresAt.getTime() <= Date.now()) {
    return { skip: "superseded" };
  }
  return {
    email: {
      kind: event.kind,
      recipient: securityRecipientOf(row.user),
      code: event.code,
      expiresAt: row.expiresAt,
    },
    context: null,
  };
};

// Báo đã đổi mật khẩu: gửi cho địa chỉ đã lưu của tài khoản
const loadPasswordChanged: Loader<"PASSWORD_CHANGED"> = async (event) => {
  const user = await prisma.user.findUnique({
    where: { id: event.userId },
    select: { id: true, email: true, isActive: true },
  });
  if (!user) return null;
  return {
    email: { kind: event.kind, recipient: securityRecipientOf(user), changedAt: event.changedAt },
    context: null,
  };
};

// Bảng ánh xạ có kiểu: thiếu / thừa một EmailKind là lỗi biên dịch (thêm sự kiện mới phải thêm hàm)
const LOADERS: { [K in EmailKind]: Loader<K> } = {
  BOOKING_CONFIRMED: loadBookingConfirmed,
  SERIES_CONFIRMED: loadSeriesConfirmed,
  BOOKING_CANCELLED_BY_CUSTOMER: loadBookingCancelledByCustomer,
  SERIES_CANCELLED_BY_CUSTOMER: loadSeriesCancelledByCustomer,
  BOOKING_CANCELLED_BY_ADMIN: loadBookingCancelledByAdmin,
  SERIES_CANCELLED_BY_ADMIN: loadSeriesCancelledByAdmin,
  CUSTOMER_BOOKINGS_CANCELLED: loadCustomerBookingsCancelled,
  BOOKING_RESCHEDULED: loadBookingRescheduled,
  PASSWORD_RESET_CODE: loadPasswordResetCode,
  PASSWORD_CHANGED: loadPasswordChanged,
};

// Gọi đúng hàm nạp theo kind. TypeScript không nối được kiểu event ↔ loader qua chỉ số tổng quát
// nên ép một lần ở đây; bảng LOADERS ở trên đã bảo đảm mỗi kind có hàm đúng kiểu.
const loaderOf = <K extends EmailKind>(kind: K): Loader<K> => LOADERS[kind] as Loader<K>;

// Bước quyết định DUY NHẤT của mỗi việc (ADR-0042): kiểm hoàn tác, `superseded`, giành quyền
// `notified_at` đều chạy ở đây, đúng một lần; dispatcher rồi tách ra kênh trong web và kênh email.
export const loadEvent = (event: NotificationEvent): Promise<Loaded | SkipResult | null> =>
  loaderOf(event.kind)(event);

// Chỉ phần email của kết quả trên (kiểm thử loader theo dữ liệu email)
export const loadEmailData = async (
  event: NotificationEvent,
): Promise<EmailData | SkipResult | null> => {
  const result = await loadEvent(event);
  return result !== null && "email" in result ? result.email : result;
};
