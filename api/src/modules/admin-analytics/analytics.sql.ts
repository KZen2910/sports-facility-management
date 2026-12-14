import { Prisma } from "../../generated/prisma/client";
import { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { REVENUE_STATUSES } from "../../lib/bookingStatus";
import { type DbClient, type UtcRange, courtFilter } from "../admin-dashboard/dashboard.sql";
import { type AnalyticsGroup } from "./analytics.periods";

// Câu SQL của trang thống kê (design admin-analytics 2.14). Cùng quy tắc với dashboard.sql.ts: CHỈ
// $queryRaw dạng tagged template + Prisma.sql / Prisma.join / Prisma.empty; KHÔNG Prisma.raw, KHÔNG
// $queryRawUnsafe, KHÔNG CONVERT_TZ, KHÔNG DATE() bọc cột ở mệnh đề WHERE (analytics.static.test.ts quét
// tĩnh). Ngày VN = start_at + INTERVAL 7 HOUR (VN không đổi giờ mùa hè).

const inRange = (r: UtcRange) => Prisma.sql`b.start_at >= ${r.gte} AND b.start_at < ${r.lt}`;

// ----- Huỷ và đơn tính doanh thu theo ngày chơi (BR-03) cho kỳ này và kỳ trước -----

export type CancelStatsRow = {
  cur_cancelled: unknown;
  cur_cancelled_customer: unknown;
  cur_cancelled_admin: unknown;
  cur_revenue_count: unknown;
  prev_cancelled: unknown;
  prev_cancelled_customer: unknown;
  prev_cancelled_admin: unknown;
  prev_revenue_count: unknown;
};

// MỘT câu đếm theo CASE cho cả hai kỳ. Mẫu số tỷ lệ huỷ = CANCELLED + CONFIRMED + CHECKED_IN có
// start_at trong kỳ (ngày chơi, không phải lúc huỷ). `prev` rỗng (gte = lt) khi không có kỳ trước.
export const cancelStats = async (
  cur: UtcRange,
  prev: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient,
): Promise<CancelStatsRow> => {
  const statuses = [BookingStatus.CANCELLED, ...REVENUE_STATUSES];
  const cancelled = BookingStatus.CANCELLED;
  const rows = await db.$queryRaw<CancelStatsRow[]>`
    SELECT
      COUNT(CASE WHEN ${inRange(cur)} AND b.status = ${cancelled} THEN 1 END) AS cur_cancelled,
      COUNT(CASE WHEN ${inRange(cur)} AND b.status = ${cancelled}
                  AND b.cancelled_by = ${CancelActor.CUSTOMER} THEN 1 END) AS cur_cancelled_customer,
      COUNT(CASE WHEN ${inRange(cur)} AND b.status = ${cancelled}
                  AND b.cancelled_by = ${CancelActor.ADMIN} THEN 1 END) AS cur_cancelled_admin,
      COUNT(CASE WHEN ${inRange(cur)} AND b.status IN (${Prisma.join(REVENUE_STATUSES)}) THEN 1 END)
        AS cur_revenue_count,
      COUNT(CASE WHEN ${inRange(prev)} AND b.status = ${cancelled} THEN 1 END) AS prev_cancelled,
      COUNT(CASE WHEN ${inRange(prev)} AND b.status = ${cancelled}
                  AND b.cancelled_by = ${CancelActor.CUSTOMER} THEN 1 END) AS prev_cancelled_customer,
      COUNT(CASE WHEN ${inRange(prev)} AND b.status = ${cancelled}
                  AND b.cancelled_by = ${CancelActor.ADMIN} THEN 1 END) AS prev_cancelled_admin,
      COUNT(CASE WHEN ${inRange(prev)} AND b.status IN (${Prisma.join(REVENUE_STATUSES)}) THEN 1 END)
        AS prev_revenue_count
    FROM bookings b
    WHERE b.start_at >= ${cur.gte < prev.gte ? cur.gte : prev.gte}
      AND b.start_at < ${cur.lt > prev.lt ? cur.lt : prev.lt}
      AND b.status IN (${Prisma.join(statuses)})
      ${courtFilter(courtIds)}`;
  const row = rows[0];
  if (!row) throw new Error("Câu đếm huỷ không trả dòng nào");
  return row;
};

// ----- Cụm – tháng có doanh thu (BR-13, QB-1) -----

export type VenueMonthRow = { venue_id: unknown; month: unknown };

export const venueMonthsWithRevenue = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  db: DbClient,
): Promise<VenueMonthRow[]> => db.$queryRaw<VenueMonthRow[]>`
    SELECT DISTINCT c.venue_id AS venue_id,
           DATE_FORMAT(b.start_at + INTERVAL 7 HOUR, '%Y-%m') AS month
    FROM bookings b
    JOIN courts c ON c.id = b.court_id
    WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
      ${courtFilter(courtIds)}`;

// ----- Khách mới / quay lại (BR-09, design 2.9) -----

// Ngày đầu của điểm chứa ngày VN `i.d` theo độ chia. Fragment TĨNH chọn từ 3 hằng theo enum đã qua
// Zod: không có giá trị người dùng nào nằm trong SQL thô. Phải khớp buckets() (test parity).
const bucketSql = (group: AnalyticsGroup) => {
  switch (group) {
    case "day":
      return Prisma.sql`i.d`;
    case "week":
      return Prisma.sql`DATE_SUB(i.d, INTERVAL WEEKDAY(i.d) DAY)`;
    case "month":
      return Prisma.sql`CAST(DATE_FORMAT(i.d, '%Y-%m-01') AS DATE)`;
  }
};

// (khách, ngày VN) có đơn tính doanh thu trong kỳ + đơn tính doanh thu ĐẦU TIÊN của các khách đó (cùng
// bộ lọc cụm / môn), toàn thời gian
const customerCtes = (range: UtcRange, courtIds: readonly number[] | null) => Prisma.sql`
    inrange AS (
      SELECT DISTINCT b.user_id, DATE(b.start_at + INTERVAL 7 HOUR) AS d
      FROM bookings b
      WHERE b.start_at >= ${range.gte} AND b.start_at < ${range.lt}
        AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
        ${courtFilter(courtIds)}
    ),
    firsts AS (
      SELECT b.user_id, DATE(MIN(b.start_at) + INTERVAL 7 HOUR) AS first_d
      FROM bookings b
      WHERE b.user_id IN (SELECT user_id FROM inrange)
        AND b.status IN (${Prisma.join(REVENUE_STATUSES)})
        ${courtFilter(courtIds)}
      GROUP BY b.user_id
    )`;

export type CustomerPointRow = {
  point_start: unknown;
  new_customers: unknown;
  returning_customers: unknown;
};

// Mỗi điểm: số khách MỚI (đơn đầu tiên từ ngày đầu điểm trở đi) và QUAY LẠI (đã có đơn trước ngày đầu
// điểm). Ngày đầu điểm đã cắt theo kỳ (GREATEST với from). Tổng các điểm có thể lớn hơn tổng kỳ.
export const customerPoints = (
  range: UtcRange,
  courtIds: readonly number[] | null,
  group: AnalyticsGroup,
  fromDate: string,
  db: DbClient,
): Promise<CustomerPointRow[]> => db.$queryRaw<CustomerPointRow[]>`
    WITH ${customerCtes(range, courtIds)},
    pts AS (
      SELECT i.user_id, GREATEST(${bucketSql(group)}, CAST(${fromDate} AS DATE)) AS point_start
      FROM inrange i
      GROUP BY i.user_id, point_start
    )
    SELECT DATE_FORMAT(p.point_start, '%Y-%m-%d') AS point_start,
           COALESCE(SUM(f.first_d >= p.point_start), 0) AS new_customers,
           COALESCE(SUM(f.first_d < p.point_start), 0) AS returning_customers
    FROM pts p
    JOIN firsts f ON f.user_id = p.user_id
    GROUP BY p.point_start
    ORDER BY p.point_start`;

export type CustomerTotalRow = { new_customers: unknown; returning_customers: unknown };

// Tổng cả kỳ: mỗi khách đếm MỘT lần, mới nếu đơn đầu tiên từ ngày đầu kỳ trở đi
export const customerTotals = async (
  range: UtcRange,
  courtIds: readonly number[] | null,
  fromDate: string,
  db: DbClient,
): Promise<CustomerTotalRow> => {
  const rows = await db.$queryRaw<CustomerTotalRow[]>`
    WITH ${customerCtes(range, courtIds)}
    SELECT COALESCE(SUM(f.first_d >= CAST(${fromDate} AS DATE)), 0) AS new_customers,
           COALESCE(SUM(f.first_d < CAST(${fromDate} AS DATE)), 0) AS returning_customers
    FROM firsts f`;
  const row = rows[0];
  if (!row) throw new Error("Câu đếm khách không trả dòng nào");
  return row;
};

// ----- Tên sân con, cụm, môn của các sân có doanh thu (A3): MỘT câu JOIN thay cho findMany lồng
// (Prisma tách quan hệ lồng thành 3 câu) -----

export type CourtInfoRow = {
  id: unknown;
  name: unknown;
  is_active: unknown;
  venue_id: unknown;
  venue_name: unknown;
  venue_is_active: unknown;
  sport_id: unknown;
  sport_name: unknown;
};

export const courtInfos = (courtIds: readonly number[], db: DbClient): Promise<CourtInfoRow[]> =>
  courtIds.length === 0
    ? Promise.resolve([])
    : db.$queryRaw<CourtInfoRow[]>`
    SELECT c.id AS id, c.name AS name, c.is_active AS is_active,
           v.id AS venue_id, v.name AS venue_name, v.is_active AS venue_is_active,
           s.id AS sport_id, s.name AS sport_name
    FROM courts c
    JOIN venues v ON v.id = c.venue_id
    JOIN sports s ON s.id = c.sport_id
    WHERE c.id IN (${Prisma.join(courtIds)})`;
