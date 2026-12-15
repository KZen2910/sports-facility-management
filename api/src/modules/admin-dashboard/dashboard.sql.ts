import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { HOLDING_STATUSES, REVENUE_STATUSES } from "../../lib/bookingStatus";
import { prisma } from "../../lib/prisma";
import type { PeriodKey } from "./dashboard.periods";

// Câu SQL tổng hợp của trang tổng quan (design admin-dashboard 2.3, 2.4, 2.5). CHỈ $queryRaw dạng
// tagged template + Prisma.sql / Prisma.join / Prisma.empty: mọi giá trị là tham số bind. KHÔNG
// Prisma.raw, KHÔNG $queryRawUnsafe (dashboard.static.test.ts quét tĩnh).
// Chỉ đọc: không transaction, không FOR UPDATE / FOR SHARE – SELECT thường của InnoDB không lấy khoá
// dòng nên không chặn đặt sân, huỷ, check-in (design 2.8).
// Mốc thời gian đã đổi sang UTC ở service (vnDateRange). Không CONVERT_TZ (bảng múi giờ MySQL có thể
// trống), không DATE() trên cột (mất index).

export type UtcRange = { gte: Date; lt: Date };

// Client chạy câu raw: prisma thường hoặc client của $transaction (file xuất Excel đọc mọi câu trong
// MỘT transaction snapshot – ADR-0019). Mặc định prisma nên trang tổng quan không đổi.
export type DbClient = Pick<PrismaClient, "$queryRaw">;

// Đọc giá trị từ câu raw: SUM(DECIMAL) có thể về chuỗi / Decimal / số; COUNT là BIGINT
export const rawDecimal = (v: unknown): Prisma.Decimal =>
  new Prisma.Decimal(v === null || v === undefined ? "0" : String(v));
export const rawCount = (v: unknown): number => Number(v ?? 0);

// `AND b.court_id IN (…)` khi lọc cụm (mọi sân con của cụm, kể cả sân ngừng – BR-03, Q-QA-02)
export const courtFilter = (courtIds: readonly number[] | null) =>
  courtIds ? Prisma.sql`AND b.court_id IN (${Prisma.join(courtIds)})` : Prisma.empty;

// `AND b.user_id IN (…)` khi chỉ tính đơn của một nhóm khách (file xuất của Quản lý demo chỉ tính khách
// seed – excel-export Q5). null = không lọc (trang tổng quan luôn truyền null). Mảng rỗng → không đơn
// nào (`1 = 0`), không bao giờ sinh `IN ()`.
const userFilter = (userIds: readonly number[] | null) => {
  if (userIds === null) return Prisma.empty;
  return userIds.length === 0
    ? Prisma.sql`AND 1 = 0`
    : Prisma.sql`AND b.user_id IN (${Prisma.join(userIds)})`;
};

// ----- Doanh thu: MỘT câu cho 6 kỳ (design 2.3) -----

export type RevenueRanges = {
  today: UtcRange;
  prevToday: UtcRange;
  week: UtcRange;
  prevWeek: UtcRange;
  month: UtcRange;
  prevMonth: UtcRange;
  scan: UtcRange; // [min(gte), max(lt)) của 6 kỳ
};

// Tên cột của câu doanh thu: `${kỳ}_amount`, `${kỳ}_count`, `prev_${kỳ}_amount`, `prev_${kỳ}_count`
export type RevenueColumn = `${"" | "prev_"}${PeriodKey}_${"amount" | "count"}`;
export type RevenueRow = Record<RevenueColumn, unknown>;

// Đơn thuộc kỳ theo ngày chơi: start_at trong [gte, lt) (BR-03). Đơn không qua nửa đêm (ADR-0004).
const inRange = (r: UtcRange) => Prisma.sql`b.start_at >= ${r.gte} AND b.start_at < ${r.lt}`;

export const revenueTotals = async (
  r: RevenueRanges,
  courtIds: readonly number[] | null,
): Promise<RevenueRow> => {
  const rows = await prisma.$queryRaw<RevenueRow[]>`
    SELECT
      COALESCE(SUM(CASE WHEN ${inRange(r.today)} THEN b.total_price END), 0) AS today_amount,
      COUNT(CASE WHEN ${inRange(r.today)} THEN 1 END) AS today_count,
      COALESCE(SUM(CASE WHEN ${inRange(r.prevToday)} THEN b.total_price END), 0) AS prev_today_amount,
      COUNT(CASE WHEN ${inRange(r.prevToday)} THEN 1 END) AS prev_today_count,
      COALESCE(SUM(CASE WHEN ${inRange(r.week)} THEN b.total_price END), 0) AS week_amount,
      COUNT(CASE WHEN ${inRange(r.week)} THEN 1 END) AS week_count,
      COALESCE(SUM(CASE WHEN ${inRange(r.prevWeek)} THEN b.total_price END), 0) AS prev_week_amount,
      COUNT(CASE WHEN ${inRange(r.prevWeek)} THEN 1 END) AS prev_week_count,
      COALESCE(SUM(CASE WHEN ${inRange(r.month)} THEN b.total_price END), 0) AS month_amount,
      COUNT(CASE WHEN ${inRange(r.month)} THEN 1 END) AS month_count,
      COALESCE(SUM(CASE WHEN ${inRange(r.prevMonth)} THEN b.total_price END), 0) AS prev_month_amount,
      COUNT(CASE WHEN ${inRange(r.prevMonth)} THEN 1 END) AS prev_month_count
    FROM bookings b
    WHERE b.start_at >= ${r.scan.gte} AND b.start_at < ${r.scan.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}`;
  const row = rows[0];
  if (!row) throw new Error("Câu tổng hợp doanh thu không trả dòng nào");
  return row;
};

// Doanh thu của MỘT ngày và ngày trước đó (báo cáo ngày MCP): cùng điều kiện với revenueTotals
// (REVENUE_STATUSES, start_at, courtFilter) nhưng chỉ 2 kỳ, không phải bịa thêm kỳ giả.
export const dayRevenueTotals = async (
  day: UtcRange,
  prevDay: UtcRange,
  courtIds: readonly number[] | null,
): Promise<{ today_amount: unknown; prev_today_amount: unknown }> => {
  const rows = await prisma.$queryRaw<{ today_amount: unknown; prev_today_amount: unknown }[]>`
    SELECT
      COALESCE(SUM(CASE WHEN ${inRange(day)} THEN b.total_price END), 0) AS today_amount,
      COALESCE(SUM(CASE WHEN ${inRange(prevDay)} THEN b.total_price END), 0) AS prev_today_amount
    FROM bookings b
    WHERE b.start_at >= ${prevDay.gte} AND b.start_at < ${day.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}`;
  const row = rows[0];
  if (!row) throw new Error("Câu doanh thu ngày không trả dòng nào");
  return row;
};

// ----- Doanh thu theo ngày (series, ui-polish đợt 2): MỘT câu GROUP BY ngày VN -----

// `minutes` (admin-analytics BR-03): tổng phút của đơn tính doanh thu, cùng điều kiện WHERE với tiền;
// nơi gọi cũ bỏ qua cột này.
export type DailyRevenueRow = { day: unknown; amount: unknown; count: unknown; minutes: unknown };

// Ngày chơi VN = DATE(start_at + 7 giờ) (VN UTC+7, không giờ mùa hè). Điều kiện lọc vẫn là khoảng
// start_at trần (dùng index); phép + INTERVAL chỉ nằm ở SELECT / GROUP BY. DATE_FORMAT trả chuỗi nên
// không phụ thuộc cách driver đọc kiểu DATE. `count` dùng cho file xuất Excel (trang tổng quan bỏ qua).
export const dailyRevenue = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<DailyRevenueRow[]> => db.$queryRaw<DailyRevenueRow[]>`
    SELECT DATE_FORMAT(b.start_at + INTERVAL 7 HOUR, '%Y-%m-%d') AS day,
           COALESCE(SUM(b.total_price), 0) AS amount,
           COUNT(*) AS count,
           COALESCE(SUM(TIMESTAMPDIFF(MINUTE, b.start_at, b.end_at)), 0) AS minutes
    FROM bookings b
    WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}
      ${userFilter(userIds)}
    GROUP BY day
    ORDER BY day`;

// ----- Doanh thu theo cụm / theo môn (file xuất Excel, excel-export 2.6): cùng điều kiện với
// dailyRevenue (REVENUE_STATUSES + khoảng start_at + courtFilter + userFilter), nên tổng khớp -----

export type GroupRevenueRow = { id: unknown; amount: unknown; count: unknown };

export const revenueByVenue = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<GroupRevenueRow[]> => db.$queryRaw<GroupRevenueRow[]>`
    SELECT c.venue_id AS id,
           COALESCE(SUM(b.total_price), 0) AS amount,
           COUNT(*) AS count
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}
      ${userFilter(userIds)}
    GROUP BY c.venue_id`;

export const revenueBySport = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<GroupRevenueRow[]> => db.$queryRaw<GroupRevenueRow[]>`
    SELECT c.sport_id AS id,
           COALESCE(SUM(b.total_price), 0) AS amount,
           COUNT(*) AS count
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}
      ${userFilter(userIds)}
    GROUP BY c.sport_id`;

// Doanh thu theo sân con (admin-analytics A3): cùng điều kiện với revenueByVenue / revenueBySport nên
// Σ theo sân = Σ theo cụm = Σ theo môn = doanh thu của kỳ.
export const revenueByCourt = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<GroupRevenueRow[]> => db.$queryRaw<GroupRevenueRow[]>`
    SELECT b.court_id AS id,
           COALESCE(SUM(b.total_price), 0) AS amount,
           COUNT(*) AS count
    FROM bookings b
    WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}
      ${userFilter(userIds)}
    GROUP BY b.court_id`;

// ----- Hôm nay: 4 số trong MỘT câu, mỗi truy vấn con đi một index (design 2.4) -----

export type TodayRow = Record<"playing" | "checked_in" | "created" | "cancelled", unknown>;

export const todayCounts = async (
  day: UtcRange,
  courtIds: readonly number[] | null,
): Promise<TodayRow> => {
  const filter = courtFilter(courtIds);
  const rows = await prisma.$queryRaw<TodayRow[]>`
    SELECT
      (SELECT COUNT(*) FROM bookings b
         WHERE b.start_at >= ${day.gte} AND b.start_at < ${day.lt}
           AND b.status IN (${Prisma.join(HOLDING_STATUSES)}) ${filter}) AS playing,
      (SELECT COUNT(*) FROM bookings b
         WHERE b.start_at >= ${day.gte} AND b.start_at < ${day.lt}
           AND b.status = ${BookingStatus.CHECKED_IN} ${filter}) AS checked_in,
      (SELECT COUNT(*) FROM bookings b
         WHERE b.created_at >= ${day.gte} AND b.created_at < ${day.lt} ${filter}) AS created,
      (SELECT COUNT(*) FROM bookings b
         WHERE b.cancelled_at >= ${day.gte} AND b.cancelled_at < ${day.lt} ${filter}) AS cancelled`;
  const row = rows[0];
  if (!row) throw new Error("Câu đếm đơn hôm nay không trả dòng nào");
  return row;
};

// ----- Lấp đầy: phút đã đặt theo khung giờ (design 2.5 bước 4) -----

export type BookedHourRow = { hour: unknown; booked_minutes: unknown };

// axis: [axisStart, axisEnd) giờ (số nguyên 0..24). activeCourtIds: sân đang hoạt động của cụm đang
// hoạt động (không rỗng). Phút trong ngày giờ VN = (giờ UTC × 60 + phút + 420) % 1440 (VN UTC+7,
// không giờ mùa hè). Mỗi đơn chỉ lấy phần nằm trong giờ mở cửa HIỆN TẠI [Q6]: cs = max(s, open),
// ce = min(s + dur, close); ce ≤ cs (đơn nằm ngoài giờ mở cửa) → không khớp JOIN. Mỗi khung cộng
// phần giao [cs, ce) ∩ [60h, 60(h+1)) (AC-03.3).
// Đoạn `spans` dùng chung của bookedMinutesByHour và bookedMinutesByWeekdayHour (admin-analytics):
// mỗi đơn giữ chỗ → [cs, ce) phút trong ngày VN, đã kẹp theo giờ mở cửa. `withWeekday` thêm cột `dow`
// = thứ trong tuần theo ngày VN (0 = Chủ Nhật, như dayOfWeekOfDateString). Một nguồn duy nhất cho phép
// kẹp giờ mở cửa nên bảng nhiệt khớp từng phút với biểu đồ lấp đầy của trang tổng quan.
const spansSql = (
  range: UtcRange,
  activeCourtIds: readonly number[],
  userIds: readonly number[] | null,
  { withWeekday }: { withWeekday: boolean },
) => Prisma.sql`
      SELECT
        GREATEST(x.s, x.open_min) AS cs,
        LEAST(x.s + x.dur, x.close_min) AS ce
        ${withWeekday ? Prisma.sql`, x.dow AS dow` : Prisma.empty}
      FROM (
        SELECT
          (HOUR(b.start_at) * 60 + MINUTE(b.start_at) + 420) % 1440 AS s,
          TIMESTAMPDIFF(MINUTE, b.start_at, b.end_at) AS dur,
          CAST(SUBSTRING(v.open_time, 1, 2) AS SIGNED) * 60
            + CAST(SUBSTRING(v.open_time, 4, 2) AS SIGNED) AS open_min,
          CAST(SUBSTRING(v.close_time, 1, 2) AS SIGNED) * 60
            + CAST(SUBSTRING(v.close_time, 4, 2) AS SIGNED) AS close_min
          ${withWeekday ? Prisma.sql`, DAYOFWEEK(b.start_at + INTERVAL 7 HOUR) - 1 AS dow` : Prisma.empty}
        FROM bookings b
        JOIN courts c ON c.id = b.court_id
        JOIN venues v ON v.id = c.venue_id
        WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
          AND b.status IN (${Prisma.join(HOLDING_STATUSES)})
          AND b.court_id IN (${Prisma.join(activeCourtIds)})
          ${userFilter(userIds)}
      ) x`;

export const bookedMinutesByHour = (
  range: UtcRange,
  axisStart: number,
  axisEnd: number,
  activeCourtIds: readonly number[],
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<BookedHourRow[]> => db.$queryRaw<BookedHourRow[]>`
    WITH RECURSIVE hours (h) AS (
      SELECT CAST(${axisStart} AS SIGNED)
      UNION ALL
      SELECT h + 1 FROM hours WHERE h + 1 < ${axisEnd}
    ),
    spans AS (${spansSql(range, activeCourtIds, userIds, { withWeekday: false })})
    SELECT hours.h AS hour,
           COALESCE(SUM(LEAST(sp.ce, (hours.h + 1) * 60) - GREATEST(sp.cs, hours.h * 60)), 0)
             AS booked_minutes
    FROM hours
    LEFT JOIN spans sp
      ON sp.ce > sp.cs AND sp.cs < (hours.h + 1) * 60 AND sp.ce > hours.h * 60
    GROUP BY hours.h
    ORDER BY hours.h`;

export type BookedWeekdayHourRow = { dow: unknown; hour: unknown; booked_minutes: unknown };

// Bảng nhiệt thứ × khung giờ (admin-analytics A4): cùng `spans` và cùng phép cộng với
// bookedMinutesByHour, chỉ thêm GROUP BY thứ. Tối đa 7 × số khung dòng (+ dòng dow NULL của khung
// không có đơn nào; nơi gọi bỏ qua). Σ theo thứ = bookedMinutesByHour (có test).
export const bookedMinutesByWeekdayHour = (
  range: UtcRange,
  axisStart: number,
  axisEnd: number,
  activeCourtIds: readonly number[],
  db: DbClient = prisma,
  userIds: readonly number[] | null = null,
): Promise<BookedWeekdayHourRow[]> => db.$queryRaw<BookedWeekdayHourRow[]>`
    WITH RECURSIVE hours (h) AS (
      SELECT CAST(${axisStart} AS SIGNED)
      UNION ALL
      SELECT h + 1 FROM hours WHERE h + 1 < ${axisEnd}
    ),
    spans AS (${spansSql(range, activeCourtIds, userIds, { withWeekday: true })})
    SELECT sp.dow AS dow,
           hours.h AS hour,
           COALESCE(SUM(LEAST(sp.ce, (hours.h + 1) * 60) - GREATEST(sp.cs, hours.h * 60)), 0)
             AS booked_minutes
    FROM hours
    LEFT JOIN spans sp
      ON sp.ce > sp.cs AND sp.cs < (hours.h + 1) * 60 AND sp.ce > hours.h * 60
    GROUP BY sp.dow, hours.h
    ORDER BY sp.dow, hours.h`;
