import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { type DemoViewer, hidesContactOf } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { demoAccountReadonly } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import { vietnamDateString, vnDateRange } from "../../utils/time";
import { CANCELLABLE_STATUSES } from "../bookings/booking.cancel.rules";
import { cancelBookingAsAdmin } from "../bookings/booking.cancel.service";
import { isMovable } from "../bookings/booking.move.rules";
import { loadCourtNames, loadMovesByBooking } from "../bookings/booking.move.read";
import { loadOriginStarts } from "../bookings/booking.move.read";
import {
  type UndoInfo,
  loadStatusEvents,
  toStatusEventItems,
  undoInfoOf,
} from "../bookings/booking.undo.read";
import { loadCancelEventForUndo, undoCancel } from "../bookings/booking.undo.service";
import { originOf, toMoveHistory } from "../bookings/booking.move.view";
import { bookingNotFound } from "../bookings/booking.errors";
import { cancelRecurringAsAdmin } from "../recurring/recurring.cancel.service";
import {
  ADMIN_PAGE_SIZE,
  type AdminBookingSort,
  type AdminBookingsQuery,
} from "./adminBookings.schema";
import {
  type AdminBookingDetail,
  type AdminBookingItem,
  type MoveExtra,
  type SeriesCancellable,
  adminBookingDetailSelect,
  adminBookingSelect,
  customerSearch,
  personIdsOf,
  resolveRange,
  toAdminBookingDetail,
  toAdminBookingItem,
} from "./adminBookings.view";

// Danh sách, chi tiết, huỷ hộ của Quản lý (design admin-bookings 2.3–2.6). Chỉ đọc (trừ huỷ),
// không transaction, không khoá. Số câu SQL cố định, không phụ thuộc số dòng (không N+1). Mỗi hàm
// nhận `now` để test cố định "bây giờ". Lõi huỷ nằm ở bookings / recurring (ADR-0009).

type Meta = { serverTime: string };
const metaOf = (now: Date): Meta => ({ serverTime: now.toISOString() });

// ----- GET /api/admin/bookings (2.3, US-01) -----

export type AdminBookingsResult = {
  data: AdminBookingItem[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    from: string | null; // khoảng ngày đã áp; null khi lọc theo id / recurringId / customerId
    to: string | null;
    sort: AdminBookingSort;
    serverTime: string;
    // people Q8: tên khách cho chip "Khách: …"; null khi không lọc theo khách hoặc mã không phải
    // khách hàng (TL-8)
    customer: { id: number; name: string } | null;
  };
};

// Một câu theo khoá chính, chỉ khi có customerId. Vẫn chạy khi có cả `id` (id thắng mọi bộ lọc đơn
// nhưng chip "Khách: …" của web vẫn cần tên khách đang lọc); không phải khách hàng → null (TL-8).
const loadFilterCustomer = async (
  query: AdminBookingsQuery,
): Promise<{ id: number; name: string } | null> => {
  if (query.customerId === undefined) return null;
  return prisma.user.findFirst({
    where: { id: query.customerId, role: Role.CUSTOMER },
    select: { id: true, name: true },
  });
};

// Bước 1–3: điều kiện lọc theo thứ tự ưu tiên id > recurringId / customerId > khoảng ngày [Q8]. Query đã qua
// validate (tham số sai đã bị 400 kể cả khi có id / recurringId – Q-QA-01).
// `db`: prisma thường hoặc client transaction (file xuất Excel gọi cùng hàm này – excel-export 2.7).
export type BookingFilterInput = Pick<
  AdminBookingsQuery,
  "from" | "to" | "venueId" | "courtId" | "status" | "q" | "id" | "recurringId" | "customerId"
>;

export const buildBookingWhere = async (
  query: BookingFilterInput,
  now: Date,
  viewer: DemoViewer,
  db: Pick<PrismaClient, "court"> = prisma,
  // Nơi gọi đã biết id sân của cụm (xuất Excel đã đọc cụm + sân con): bỏ câu đọc sân thứ hai
  knownVenueCourtIds?: readonly number[],
): Promise<{ where: Prisma.BookingWhereInput; range: { from: string; to: string } | null }> => {
  if (query.id !== undefined) return { where: { id: query.id }, range: null };

  const where: Prisma.BookingWhereInput = {};
  let range: { from: string; to: string } | null = null;
  // recurringId / customerId: bỏ khoảng ngày; có cả hai → AND (people Q8, Q-QA-04). Chuỗi của khách
  // khác / khách không tồn tại → không có đơn (200 rỗng, không lỗi – TL-8).
  if (query.recurringId !== undefined || query.customerId !== undefined) {
    if (query.recurringId !== undefined) where.recurringId = query.recurringId;
    if (query.customerId !== undefined) {
      // Chỉ tài khoản KHÁCH HÀNG: mã nhân viên / Quản lý (kể cả có đơn) → rỗng (TL-8, TC-066)
      where.userId = query.customerId;
      where.AND = [{ user: { role: Role.CUSTOMER } }];
    }
  } else {
    range = resolveRange(query.from, query.to, vietnamDateString(now));
    where.startAt = vnDateRange(range.from, range.to);
  }

  // Cụm → MỘT câu lấy id sân, lọc court_id IN (…) thay vì lọc quan hệ court.venueId, để MySQL dùng
  // range trên index (court_id, start_at, …). Cụm không tồn tại / không sân / sân không thuộc cụm
  // → IN () rỗng → không có đơn (200, không 404).
  if (query.venueId !== undefined) {
    const ids =
      knownVenueCourtIds !== undefined
        ? [...knownVenueCourtIds]
        : (
            await db.court.findMany({ where: { venueId: query.venueId }, select: { id: true } })
          ).map((c) => c.id);
    const { courtId } = query;
    where.courtId = { in: courtId === undefined ? ids : ids.filter((x) => x === courtId) };
  }
  if (query.status !== undefined) where.status = query.status;
  if (query.q !== undefined) {
    // Collation utf8mb4_unicode_ci: không phân biệt hoa thường và phần lớn dấu [Q7, TL-6]
    const { text, phoneDigits } = customerSearch(query.q);
    const contact: Prisma.UserWhereInput[] = [
      { email: { contains: text } },
      ...(phoneDigits === null ? [] : [{ phone: { contains: phoneDigits } }]),
    ];
    // Người xem demo (C-1): email / số điện thoại chỉ khớp với tài khoản seed – nếu không, gõ dần
    // từng ký tự rồi xem đơn nào còn lại là dò ra được liên hệ đã che. Họ tên vẫn khớp mọi khách
    // (họ tên vốn hiện đủ trong danh sách nên tìm theo tên không lộ thêm gì).
    // CÙNG quy tắc ở 3 chỗ: đây, people.view.ts userSearchWhere (nhân viên), people.customer.service.ts
    // customerFilterSql (khách, SQL thô). Sửa một chỗ thì sửa cả ba; test chung:
    // people/people.demoSearch.int.test.ts.
    where.user = {
      OR: [
        { name: { contains: text } },
        ...(viewer.isDemo ? [{ id: { in: [...viewer.seedUserIds] }, OR: contact }] : contact),
      ],
    };
  }
  return { where, range };
};

// `viewerId`: Quản lý đang xem – tài khoản demo thấy liên hệ khách thật đã che (C-1)
export const listAdminBookings = async (
  query: AdminBookingsQuery,
  viewerId: number,
  now: Date = new Date(),
): Promise<AdminBookingsResult> => {
  const viewer = await loadDemoViewer(viewerId);
  const { where, range } = await buildBookingWhere(query, now, viewer);
  const dir = query.sort === "start_desc" ? "desc" : "asc";
  const pageSize = ADMIN_PAGE_SIZE;
  // Bước 4: đếm và lấy trang song song. KHÔNG kẹp trang (BR-04, TL-4): trang vượt → data rỗng.
  const [total, rows, customer] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      select: adminBookingSelect,
      // `id` là khoá phụ để phân trang ổn định khi nhiều đơn cùng giờ bắt đầu
      orderBy: [{ startAt: dir }, { id: dir }],
      skip: (query.page - 1) * pageSize,
      take: pageSize,
    }),
    loadFilterCustomer(query),
  ]);
  // "Buổi k/n" theo ngày gốc của buổi đã dời (TL-6): +1 câu booking_moves, chỉ khi trang có đơn định kỳ
  const originStarts = await loadOriginStarts(
    rows.map((r) => ({
      id: r.id,
      courtId: r.court.id,
      startAt: r.startAt,
      isRecurring: r.recurring !== null,
    })),
  );
  return {
    data: rows.map((row) => toAdminBookingItem(row, viewer, originStarts)),
    meta: {
      page: query.page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      from: range?.from ?? null,
      to: range?.to ?? null,
      sort: query.sort,
      serverTime: now.toISOString(),
      customer,
    },
  };
};

// ----- GET /api/admin/bookings/:id (2.4, US-02) -----

// Buổi của chuỗi còn huỷ được – CÙNG điều kiện với câu UPDATE của cancelRecurringAsAdmin
const loadSeriesCancellable = async (
  recurringId: number,
  now: Date,
): Promise<SeriesCancellable> => {
  const agg = await prisma.booking.aggregate({
    where: { recurringId, status: { in: CANCELLABLE_STATUSES }, startAt: { gt: now } },
    _count: { _all: true },
    _min: { startAt: true },
    _max: { startAt: true },
  });
  return { count: agg._count._all, minStartAt: agg._min.startAt, maxStartAt: agg._max.startAt };
};

export const getAdminBooking = async (
  id: number,
  viewerId: number,
  now: Date = new Date(),
): Promise<{ data: AdminBookingDetail; meta: Meta }> => {
  const row = await prisma.booking.findUnique({ where: { id }, select: adminBookingDetailSelect });
  if (!row) throw bookingNotFound();
  // Lịch sử dời (admin-calendar-dnd 2.9): +1 câu booking_moves; tên sân / tên Quản lý chỉ khi có dòng
  // + lịch sử trạng thái (ux-power 2.9): +1 câu booking_status_events, tên người làm gộp vào câu tên
  const [movesByBooking, events] = await Promise.all([
    loadMovesByBooking([id]),
    loadStatusEvents(id),
  ]);
  const moves = movesByBooking.get(id) ?? [];
  const [names, series, viewer, courtNames] = await Promise.all([
    loadUserNames([
      ...personIdsOf(row),
      ...moves.map((m) => m.actorId),
      ...events.map((e) => e.actorId),
    ]),
    row.recurring ? loadSeriesCancellable(row.recurring.id, now) : Promise.resolve(null),
    loadDemoViewer(viewerId),
    loadCourtNames(moves.flatMap((m) => [m.fromCourtId, m.toCourtId])),
  ]);
  const origin = originOf(moves, { courtId: row.court.id, startAt: row.startAt });
  const move: MoveExtra = {
    movable: isMovable(row, now) && !hidesContactOf(viewer, row.userId),
    moves: toMoveHistory(moves, names, courtNames),
    originStartAt: origin?.startAt ?? null,
  };
  return {
    data: toAdminBookingDetail(
      row,
      names,
      series,
      now,
      viewer,
      move,
      toStatusEventItems(events, names),
    ),
    meta: metaOf(now),
  };
};

// ----- POST /api/admin/bookings/:id/cancel (2.5, US-03) -----

// TB-1 (review bảo mật, chủ dự án duyệt 2026-11-23): Quản lý demo chỉ huỷ hộ được đơn / chuỗi của
// tài khoản seed; người lạ đăng nhập bằng mật khẩu demo công khai không huỷ được đơn của khách thật.
// Kiểm TRƯỚC câu UPDATE, chỉ khi người huỷ là demo (DEMO_READONLY_EMAILS rỗng → không thêm câu SQL).
// Chủ của đơn / chuỗi không đổi được nên đọc thường là đủ (không cần khoá). Không tồn tại → bỏ qua,
// lõi huỷ trả 404 như cũ.
export const DEMO_CANCEL_MESSAGE = "Tài khoản demo không được huỷ đơn này";

const assertDemoMayCancel = (viewer: DemoViewer, ownerId: number) => {
  if (hidesContactOf(viewer, ownerId)) throw demoAccountReadonly(DEMO_CANCEL_MESSAGE);
};

// Người huỷ LUÔN là adminId của phiên (BR-02); `reason` đã chuẩn hoá ở schema.
export const cancelAsAdmin = async (
  bookingId: number,
  adminId: number,
  reason: string,
  now: Date = new Date(),
): Promise<{ data: AdminBookingDetail & { undo: UndoInfo }; meta: Meta }> => {
  const viewer = await loadDemoViewer(adminId);
  if (viewer.isDemo) {
    const owner = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { userId: true },
    });
    if (owner) assertDemoMayCancel(viewer, owner.userId);
  }
  const done = await cancelBookingAsAdmin({ bookingId, adminId, reason, now });
  const { data, meta } = await getAdminBooking(bookingId, adminId, now);
  // ux-power 2.3: `undo` để web hiện toast "Hoàn tác" (đếm theo meta.serverTime)
  return { data: { ...data, undo: undoInfoOf(done) }, meta };
};

// ----- POST /api/admin/bookings/:id/cancel/undo (ux-power 2.4, US-03) -----

// Thứ tự: 404 (không có đơn / eventId sai) → 403 demo → 422 / 409 / hạn mức trong lõi. Demo kiểm TRƯỚC
// khi lõi chạy: người dùng demo không dò được eventId nào hoàn tác được (403 cho mọi đơn không seed).
export const undoCancelAsAdmin = async (
  bookingId: number,
  adminId: number,
  eventId: number,
  clock?: Date,
): Promise<{ data: AdminBookingDetail; meta: Meta }> => {
  const event = await loadCancelEventForUndo(bookingId, eventId);
  const viewer = await loadDemoViewer(adminId);
  if (viewer.isDemo) assertDemoMayCancel(viewer, event.booking.userId);
  // Giờ kiểm hạn 30 giây do lõi đọc SAU khi giữ khoá (L-2); `clock` chỉ để test ép giờ
  await undoCancel({
    bookingId,
    event,
    actor: { kind: "ADMIN", userId: adminId },
    ...(clock ? { clock } : {}),
  });
  return getAdminBooking(bookingId, adminId, clock ?? new Date());
};

// ----- POST /api/admin/recurring-bookings/:id/cancel (2.6, US-04) -----

export const cancelSeriesAsAdmin = async (
  recurringId: number,
  adminId: number,
  reason: string,
  now: Date = new Date(),
): Promise<{ data: { recurringId: number; cancelledCount: number }; meta: Meta }> => {
  const viewer = await loadDemoViewer(adminId);
  if (viewer.isDemo) {
    const owner = await prisma.recurringBooking.findUnique({
      where: { id: recurringId },
      select: { userId: true },
    });
    if (owner) assertDemoMayCancel(viewer, owner.userId);
  }
  return {
    data: await cancelRecurringAsAdmin({ recurringId, adminId, reason, now }),
    meta: metaOf(now),
  };
};
