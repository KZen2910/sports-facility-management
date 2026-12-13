import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import type { DemoViewer } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { logger } from "../../lib/logger";
import { hub } from "../../lib/realtime/hub";
import { isTrue, rawUtcDate } from "../../lib/rawSql";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import {
  type AdminBookingItem,
  adminBookingSelect,
  customerSearch,
  toAdminBookingItem,
} from "../admin-bookings/adminBookings.view";
import { cancelUpcomingOfCustomerAsAdmin } from "../bookings/booking.cancel.service";
import { closeChatsOfCustomer } from "../chat/chat.customer.service";
import { notify } from "../notifications/notify";

import { customerNotFound } from "./people.errors";
import {
  type CustomerListQuery,
  type CustomerSort,
  type CustomerStatusBody,
  PEOPLE_PAGE_SIZE,
} from "./people.schema";
import { assertStatusChanged, setAccountStatus, setAccountStatusAtomic } from "./people.status";
import {
  type CustomerDetailStats,
  type CustomerItem,
  type CustomerRow,
  type CustomerStatsRow,
  EMPTY_STATS,
  customerSelect,
  toCustomerBase,
  toCustomerDetailStats,
  toCustomerItem,
} from "./people.view";
import { publishSlots } from "../browse/slots.events";

const closeChatsAfterDeactivation = async (customerId: number, now: Date): Promise<void> => {
  try {
    await closeChatsOfCustomer(customerId, now);
  } catch (err) {
    logger.warn(
      `[chat] đóng chat khi ngừng khách thất bại: ${err instanceof Error ? err.name : "unknown"}`,
    );
  }
};

// Khách hàng (people design 2.9–2.11). Số câu SQL cố định, không phụ thuộc số dòng (không N+1).
// Mọi hàm nhận `now` (test cố định "bây giờ"); so UTC tới mili giây.

// ----- Điều kiện lọc chung (2.9): một nguồn cho câu đếm và câu trang của cả 3 kiểu sắp -----
// `q` cùng quy tắc với danh sách nhân viên / admin-bookings: họ tên LIKE, email LIKE, SĐT đã chuẩn
// hoá LIKE; % _ \ đã thoát (escapeLike, ký tự thoát mặc định \). Người xem demo: email / SĐT chỉ khớp
// tài khoản seed (C-1).
// CÙNG quy tắc ở 3 chỗ: đây (SQL thô), people.view.ts userSearchWhere và adminBookings.service.ts
// buildWhere (Prisma where). Sửa một chỗ thì sửa cả ba; test chung: people.demoSearch.int.test.ts.
export const customerFilterSql = (query: CustomerListQuery, viewer: DemoViewer): Prisma.Sql => {
  const parts: Prisma.Sql[] = [Prisma.sql`u.role = 'CUSTOMER'`];
  if (query.status !== undefined) {
    parts.push(Prisma.sql`u.is_active = ${query.status === "ACTIVE"}`);
  }
  if (query.q !== undefined) {
    const { text, phoneDigits } = customerSearch(query.q);
    const like = `%${text}%`;
    const contact: Prisma.Sql[] = [Prisma.sql`u.email LIKE ${like}`];
    if (phoneDigits !== null) contact.push(Prisma.sql`u.phone LIKE ${`%${phoneDigits}%`}`);
    const contactSql = Prisma.sql`(${Prisma.join(contact, " OR ")})`;
    const or: Prisma.Sql[] = [Prisma.sql`u.name LIKE ${like}`];
    if (!viewer.isDemo) or.push(contactSql);
    else if (viewer.seedUserIds.size > 0) {
      or.push(Prisma.sql`(u.id IN (${Prisma.join([...viewer.seedUserIds])}) AND ${contactSql})`);
    }
    parts.push(Prisma.sql`(${Prisma.join(or, " OR ")})`);
  }
  return Prisma.join(parts, " AND ");
};

const UPCOMING_STATUSES = Prisma.sql`('PENDING','CONFIRMED')`;

type RawCustomer = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  isActive: unknown;
  createdAt: Date;
};
const toRow = (r: RawCustomer): CustomerRow => ({
  id: Number(r.id),
  name: r.name,
  email: r.email,
  phone: r.phone,
  isActive: isTrue(r.isActive),
  createdAt: r.createdAt,
});

// Câu trang theo kiểu sắp (2.9 câu 2a/2b/2c). Cùng giá trị thì theo mã (BR-10).
const pageSql = (sort: CustomerSort, filter: Prisma.Sql, offset: number, now: Date) => {
  const cols = Prisma.sql`u.id, u.name, u.email, u.phone, u.is_active AS isActive, u.created_at AS createdAt`;
  const limit = PEOPLE_PAGE_SIZE;
  switch (sort) {
    case "created_desc":
      return Prisma.sql`SELECT ${cols} FROM users u WHERE ${filter}
        ORDER BY u.created_at DESC, u.id DESC LIMIT ${limit} OFFSET ${offset}`;
    case "name_asc":
      return Prisma.sql`SELECT ${cols} FROM users u WHERE ${filter}
        ORDER BY u.name ASC, u.id ASC LIMIT ${limit} OFFSET ${offset}`;
    case "upcoming_desc":
      // Bảng dẫn xuất chỉ đọc đơn tương lai (range trên bookings_start_at_idx); khách 0 đơn → NULL → 0
      return Prisma.sql`SELECT ${cols} FROM users u
        LEFT JOIN (SELECT user_id, COUNT(*) AS n FROM bookings
                   WHERE status IN ${UPCOMING_STATUSES} AND start_at > ${now} GROUP BY user_id) x
          ON x.user_id = u.id
        WHERE ${filter}
        ORDER BY COALESCE(x.n, 0) DESC, u.id ASC LIMIT ${limit} OFFSET ${offset}`;
  }
};

type RawStats = {
  userId: number;
  booked: unknown;
  upcoming: unknown;
  cancelled: unknown;
  lastPlayed: Date | string | null;
};

// Câu số liệu (2.9 câu 3, Q-QA-06): MỘT câu cho mọi khách trên trang, range trên
// bookings_user_id_start_at_idx. lastPlayed chỉ tính đơn CHECKED_IN có start_at ≤ now.
export const loadStats = async (
  userIds: number[],
  now: Date,
): Promise<Map<number, CustomerStatsRow>> => {
  if (userIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<RawStats[]>`
    SELECT user_id AS userId,
           SUM(status <> 'CANCELLED') AS booked,
           SUM(status IN ${UPCOMING_STATUSES} AND start_at > ${now}) AS upcoming,
           SUM(status = 'CANCELLED') AS cancelled,
           MAX(CASE WHEN status = 'CHECKED_IN' AND start_at <= ${now} THEN start_at END) AS lastPlayed
    FROM bookings WHERE user_id IN (${Prisma.join(userIds)}) GROUP BY user_id`;
  return new Map(
    rows.map((r) => [
      Number(r.userId),
      {
        booked: Number(r.booked ?? 0),
        upcoming: Number(r.upcoming ?? 0),
        cancelled: Number(r.cancelled ?? 0),
        lastPlayed: rawUtcDate(r.lastPlayed),
      },
    ]),
  );
};

// ----- GET /api/admin/customers (2.9) -----
export type CustomerListResult = {
  data: CustomerItem[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    sort: CustomerSort;
    serverTime: string;
  };
};

export const listCustomers = async (
  query: CustomerListQuery,
  viewerId: number,
  now: Date = new Date(),
): Promise<CustomerListResult> => {
  const viewer = await loadDemoViewer(viewerId);
  const filter = customerFilterSql(query, viewer);
  const pageSize = PEOPLE_PAGE_SIZE;
  // Câu 1 và 2 song song; KHÔNG kẹp trang
  const [countRows, raw] = await Promise.all([
    prisma.$queryRaw<{ n: unknown }[]>`SELECT COUNT(*) AS n FROM users u WHERE ${filter}`,
    prisma.$queryRaw<RawCustomer[]>(pageSql(query.sort, filter, (query.page - 1) * pageSize, now)),
  ]);
  const rows = raw.map(toRow);
  const stats = await loadStats(
    rows.map((r) => r.id),
    now,
  );
  const total = Number(countRows[0]?.n ?? 0);
  return {
    data: rows.map((r) => toCustomerItem(r, stats.get(r.id) ?? EMPTY_STATS, viewer)),
    meta: {
      page: query.page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      sort: query.sort,
      serverTime: now.toISOString(),
    },
  };
};

// ----- GET /api/admin/customers/:id (2.10) -----
export type CustomerDetail = ReturnType<typeof toCustomerBase> & {
  stats: CustomerDetailStats;
  recentBookings: AdminBookingItem[];
};

// Số chuỗi đang hoạt động – CÙNG định nghĩa trần 3 chuỗi (ADR-0010, recurring assertSeriesLimits):
// còn ≥ 1 buổi giữ chỗ có end_at > now.
export const countActiveSeries = (userId: number, now: Date): Promise<number> =>
  prisma.recurringBooking.count({
    where: { userId, bookings: { some: { status: { in: HOLDING_STATUSES }, endAt: { gt: now } } } },
  });

export const getCustomer = async (
  id: number,
  viewerId: number,
  now: Date = new Date(),
): Promise<{ data: CustomerDetail; meta: { serverTime: string } }> => {
  const row = await prisma.user.findFirst({
    where: { id, role: Role.CUSTOMER },
    select: customerSelect,
  });
  // Nhân viên / Quản lý / không tồn tại → cùng body (không lộ vai trò)
  if (!row) throw customerNotFound();
  const [stats, activeSeries, recent, viewer] = await Promise.all([
    loadStats([id], now),
    countActiveSeries(id, now),
    // 5 đơn gần nhất, MỌI trạng thái, index (user_id, start_at)
    prisma.booking.findMany({
      where: { userId: id },
      select: adminBookingSelect,
      orderBy: [{ startAt: "desc" }, { id: "desc" }],
      take: 5,
    }),
    loadDemoViewer(viewerId),
  ]);
  return {
    data: {
      ...toCustomerBase(row, viewer),
      stats: toCustomerDetailStats(stats.get(id) ?? EMPTY_STATS, activeSeries),
      recentBookings: recent.map((b) => toAdminBookingItem(b, viewer)),
    },
    meta: { serverTime: now.toISOString() },
  };
};

// ----- PATCH /api/admin/customers/:id/status (2.11) -----

const loadCustomerItem = async (id: number, viewerId: number, now: Date): Promise<CustomerItem> => {
  const [row, stats, viewer] = await Promise.all([
    prisma.user.findFirst({ where: { id, role: Role.CUSTOMER }, select: customerSelect }),
    loadStats([id], now),
    loadDemoViewer(viewerId),
  ]);
  if (!row) throw customerNotFound();
  return toCustomerItem(row, stats.get(id) ?? EMPTY_STATS, viewer);
};

// Câu ghi users khớp 0 dòng trong transaction → rollback rồi phân loại ngoài transaction
class StatusNotChanged extends Error {}

// Response LUÔN { customer, cancelledCount } cho mọi nhánh (TC-056). `reason` chỉ dùng khi huỷ;
// có reason mà không huỷ → bỏ qua, không lưu (Q-QA-03).
export const setCustomerStatus = async (
  customerId: number,
  body: CustomerStatusBody,
  adminId: number,
  now: Date = new Date(),
): Promise<{ customer: CustomerItem; cancelledCount: number }> => {
  let cancelledCount = 0;
  if (body.isActive || !body.cancelUpcoming) {
    const changed = await setAccountStatusAtomic(customerId, Role.CUSTOMER, body.isActive);
    if (!changed) {
      await assertStatusChanged(customerId, Role.CUSTOMER, customerNotFound);
    }
  } else {
    const reason = body.reason ?? "";
    let candidateIds: number[] = [];
    try {
      // ADR-0012: users (X, câu ghi) → bookings theo khoá chính; KHÔNG khoá courts. Đặt sân của khách
      // đang giữ users → câu ghi chờ nó commit rồi huỷ luôn đơn vừa tạo (đọc sau khoá).
      ({ count: cancelledCount, candidateIds } = await withDeadlockRetry(
        () =>
          prisma.$transaction(async (tx) => {
            const changed = await setAccountStatus(tx, customerId, Role.CUSTOMER, false);
            if (!changed) throw new StatusNotChanged();
            return cancelUpcomingOfCustomerAsAdmin(tx, { customerId, adminId, reason, now });
          }, LOCKING_TX_OPTIONS),
        { label: "people.deactivateCustomer" },
      ));
    } catch (err) {
      if (err instanceof StatusNotChanged) {
        await assertStatusChanged(customerId, Role.CUSTOMER, customerNotFound);
      }
      throw err;
    }
    // Sau commit (L-1): đóng mọi luồng SSE của khách vừa bị ngừng
    hub.closeUserSessions(customerId);
    // 1 email tổng hợp (email BR-01 sự kiện 7): SAU withDeadlockRetry (đã commit), chỉ khi có đơn
    // thực sự bị huỷ; cancelledCount 0 hoặc không chọn huỷ → không email (BR-02)
    if (cancelledCount > 0) {
      notify({
        kind: "CUSTOMER_BOOKINGS_CANCELLED",
        customerId,
        candidateIds,
        cancelledAt: now,
        adminId,
      });
      // Lưới giờ real-time (realtime-slots điểm 7): đơn của khách bị huỷ hàng loạt, sau commit
      publishSlots({ kind: "bookings", bookingIds: candidateIds });
    }
  }
  // live-chat (design 2.8): ngừng khách → đóng cuộc chat đang mở, NGOÀI transaction ngừng (không
  // thêm bảng vào thứ tự khoá đã duyệt). Lỗi không làm hỏng việc ngừng: job dọn dẹp đóng bù.
  if (!body.isActive) await closeChatsAfterDeactivation(customerId, now);
  return { customer: await loadCustomerItem(customerId, adminId, now), cancelledCount };
};
