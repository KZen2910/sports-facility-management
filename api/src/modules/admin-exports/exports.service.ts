import { Prisma } from "../../generated/prisma/client";
import { type DemoViewer, demoUserScope } from "../../lib/demoViewer";
import { unprocessable, venueNotFound } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import { vnDateRange } from "../../utils/time";
import { buildBookingWhere } from "../admin-bookings/adminBookings.service";
import { computeOccupancy } from "../admin-dashboard/dashboard.service";
import {
  type DailyRevenueRow,
  type GroupRevenueRow,
  dailyRevenue,
  rawCount,
  rawDecimal,
  revenueBySport,
  revenueByVenue,
} from "../admin-dashboard/dashboard.sql";
import { EXPORT_BATCH, EXPORT_MESSAGES, MAX_EXPORT_ROWS, type ExportQuery } from "./exports.schema";
import {
  type AmountCount,
  type SheetData,
  type SportRevenue,
  type VenueRevenue,
  bookingListSheetHead,
  bookingRowCells,
  dailySheet,
  exportBookingSelect,
  exportFileName,
  infoSheet,
  occupancySheet,
  sportSheet,
  venueSheet,
} from "./exports.view";
import { ExportAborted, type XlsxSink, type XlsxWriter, writeSheet } from "./xlsxWriter";

// Xuất báo cáo Excel (design excel-export 2.5, ADR-0019). MỌI câu đọc nằm trong MỘT transaction đọc
// REPEATABLE READ (snapshot InnoDB, KHÔNG khoá dòng): số đếm, 5 sheet tổng hợp và danh sách khớp nhau
// tuyệt đối dù có đơn đặt / huỷ trong lúc xuất, mà không chặn đặt sân, huỷ, check-in.
// Thứ tự: đếm (422) và tổng hợp (500 / 503) TRƯỚC byte đầu → mọi lỗi 4xx vẫn là JSON; rồi mới
// sink.start() và ghi từng lô 1.000 đơn theo con trỏ (start_at, id), chờ `drain` giữa các lô.
// Số liệu doanh thu / lấp đầy gọi đúng hàm SQL / tính của admin-dashboard; bộ lọc danh sách gọi đúng
// buildBookingWhere của admin-bookings (không viết lại công thức).

export const EXPORT_TX_OPTIONS = {
  maxWait: 2_000, // chờ lấy kết nối: quá thì 503 SERVER_BUSY (errorHandler)
  timeout: 65_000, // hơn EXPORT_TIMEOUT_MS một chút: thời gian tối đa do AbortController quyết định
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
} as const;

// Điểm cắm cho test (không dùng ở production): ép lỗi / giữ chậm ở đúng bước
export type ExportHooks = {
  beforeStart?: () => void | Promise<void>; // sau khi đã đếm + tổng hợp, trước byte đầu
  beforeBatch?: (index: number) => void | Promise<void>; // đầu mỗi lô của sheet "Danh sách đơn"
  beforeFinish?: () => void | Promise<void>; // sau lô cuối, trước khi kết thúc zip
};

export type ExportOptions = { maxRows: number; batchSize: number; hooks?: ExportHooks };
export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  maxRows: MAX_EXPORT_ROWS,
  batchSize: EXPORT_BATCH,
};

// Số liệu để controller ghi log (không có dữ liệu cá nhân)
export type ExportStats = { counted: number; written: number };

const throwIfAborted = (signal: AbortSignal) => {
  if (!signal.aborted) return;
  throw new ExportAborted(signal.reason === "TIMEOUT" ? "TIMEOUT" : "CLIENT_CLOSED");
};

const toDirection = (sort: ExportQuery["sort"]) => (sort === "start_desc" ? "desc" : "asc");

type Cursor = { startAt: Date; id: number };

// Điều kiện "sau con trỏ" theo thứ tự (start_at, id); desc thì đổi gt → lt
const afterCursor = (cursor: Cursor | null, dir: "asc" | "desc"): Prisma.BookingWhereInput => {
  if (cursor === null) return {};
  const op = dir === "asc" ? "gt" : "lt";
  return {
    OR: [
      { startAt: { [op]: cursor.startAt } },
      { startAt: cursor.startAt, id: { [op]: cursor.id } },
    ],
  };
};

const groupMap = (rows: readonly GroupRevenueRow[]): Map<number, AmountCount> =>
  new Map(
    rows.map((r) => [Number(r.id), { amount: rawDecimal(r.amount), count: rawCount(r.count) }]),
  );

const ZERO: AmountCount = { amount: new Prisma.Decimal(0), count: 0 };

type Tx = Prisma.TransactionClient;

type Aggregates = {
  daily: DailyRevenueRow[];
  byVenue: Map<number, AmountCount>;
  bySport: Map<number, AmountCount>;
};

const NO_AGGREGATES: Aggregates = { daily: [], byVenue: new Map(), bySport: new Map() };

// Sheet 2–5 (nhỏ: ≤ 92 ngày, số cụm, số môn, ≤ 24 khung). scope rỗng / cụm không có sân con → không
// chạy câu SQL (tránh `IN ()`), file vẫn đủ ngày với 0.
const loadAggregates = async (
  tx: Tx,
  query: ExportQuery,
  courtIds: readonly number[] | null,
  scope: readonly number[] | null,
): Promise<Aggregates> => {
  const noCourts = courtIds !== null && courtIds.length === 0;
  if (noCourts || (scope !== null && scope.length === 0)) return NO_AGGREGATES;
  const range = vnDateRange(query.from, query.to);
  const daily = await dailyRevenue(range, courtIds, tx, scope);
  const byVenue = await revenueByVenue(range, courtIds, tx, scope);
  const bySport = await revenueBySport(range, courtIds, tx, scope);
  return { daily, byVenue: groupMap(byVenue), bySport: groupMap(bySport) };
};

type Prepared = {
  sheets: SheetData[]; // sheet 1–5
  where: Prisma.BookingWhereInput;
  count: number;
  fileName: string;
  viewer: DemoViewer;
};

// Bước 1–3, TRƯỚC byte đầu: cụm (404), đếm (422), 5 sheet tổng hợp. Mọi lỗi ở đây vẫn trả JSON.
const prepareSummary = async (
  tx: Tx,
  query: ExportQuery,
  userId: number,
  now: Date,
  signal: AbortSignal,
  options: ExportOptions,
  stats: ExportStats,
): Promise<Prepared> => {
  // Một lần, đầu transaction: demo bật → chỉ đơn của tài khoản seed ở MỌI sheet (Q5, design 2.8).
  // DEMO_READONLY_EMAILS rỗng → NOT_DEMO, không chạy câu SQL nào.
  const viewer = await loadDemoViewer(userId, undefined, undefined, tx);
  const scope = demoUserScope(viewer);

  // 1) Cụm: không tồn tại → 404 (khác danh sách đơn); lấy sân con, tên và slug trong MỘT câu
  const venue =
    query.venueId === undefined
      ? null
      : await tx.venue.findUnique({
          where: { id: query.venueId },
          select: { id: true, name: true, slug: true, courts: { select: { id: true } } },
        });
  if (query.venueId !== undefined && !venue) throw venueNotFound();
  const courtIds = venue ? venue.courts.map((c) => c.id) : null;

  // 2) Đếm trước byte đầu (mở snapshot): bộ lọc đúng của danh sách đơn + phạm vi demo
  const base = await buildBookingWhere(query, now, viewer, tx, courtIds ?? undefined);
  const where: Prisma.BookingWhereInput =
    scope === null ? base.where : { AND: [base.where, { userId: { in: [...scope] } }] };
  const count = scope !== null && scope.length === 0 ? 0 : await tx.booking.count({ where });
  stats.counted = count;
  if (count > options.maxRows) throw unprocessable("EXPORT_TOO_LARGE", EXPORT_MESSAGES.tooLarge);
  throwIfAborted(signal);

  // 3) Tổng hợp (sheet 2–5) bằng đúng hàm của admin-dashboard
  const agg = await loadAggregates(tx, query, courtIds, scope);
  const occupancy = await computeOccupancy(
    { from: query.from, to: query.to, venueId: query.venueId, userIds: scope },
    tx,
  );

  // Cụm: đang hoạt động (kể cả 0 ₫) + cụm ngừng có đơn; có venueId thì đúng cụm đó
  const venues = await tx.venue.findMany({
    where:
      query.venueId !== undefined
        ? { id: query.venueId }
        : { OR: [{ isActive: true }, { id: { in: [...agg.byVenue.keys()] } }] },
    select: { id: true, name: true, isActive: true },
  });
  const venueRows: VenueRevenue[] = venues.map((v) => ({
    name: v.name,
    isActive: v.isActive,
    ...(agg.byVenue.get(v.id) ?? ZERO),
  }));
  // Môn: có đơn trong khoảng + môn đang hoạt động có sân con trong phạm vi (0 ₫) – TL-8
  const sports = await tx.sport.findMany({
    where: {
      OR: [
        { id: { in: [...agg.bySport.keys()] } },
        {
          isActive: true,
          courts: { some: query.venueId === undefined ? {} : { venueId: query.venueId } },
        },
      ],
    },
    select: { id: true, name: true },
  });
  const sportRows: SportRevenue[] = sports.map((s) => ({
    name: s.name,
    ...(agg.bySport.get(s.id) ?? ZERO),
  }));
  const byDay = new Map<string, AmountCount>(
    agg.daily.map((r) => [
      String(r.day),
      { amount: rawDecimal(r.amount), count: rawCount(r.count) },
    ]),
  );

  return {
    sheets: [
      infoSheet({ query, venueName: venue?.name ?? null, count, now, isDemo: viewer.isDemo }),
      dailySheet(query.from, query.to, byDay),
      venueSheet(venueRows),
      sportSheet(sportRows),
      occupancySheet(occupancy),
    ],
    where,
    count,
    fileName: exportFileName(query.from, query.to, venue?.slug),
    viewer,
  };
};

// Bước 5: sheet "Danh sách đơn" theo lô, con trỏ (start_at, id), chờ `drain` giữa các lô
const streamBookingList = async (
  tx: Tx,
  out: XlsxWriter,
  prepared: Prepared,
  dir: "asc" | "desc",
  signal: AbortSignal,
  options: ExportOptions,
  stats: ExportStats,
): Promise<void> => {
  const { viewer, count } = prepared;
  const head = bookingListSheetHead();
  const list = out.addSheet(head.columns, head.name);
  let cursor: Cursor | null = null;
  for (let batch = 0; count > 0; batch++) {
    throwIfAborted(signal);
    await options.hooks?.beforeBatch?.(batch);
    const rows: Prisma.BookingGetPayload<{ select: typeof exportBookingSelect }>[] =
      await tx.booking.findMany({
        where: { AND: [prepared.where, afterCursor(cursor, dir)] },
        orderBy: [{ startAt: dir }, { id: dir }],
        take: options.batchSize,
        select: exportBookingSelect,
      });
    if (rows.length === 0) break;
    // Tên người huỷ của lô: MỘT câu IN, không N+1. Người xuất là demo: chỉ ghi "Quản lý", không tên.
    const names = viewer.isDemo
      ? new Map<number, string>()
      : await loadUserNames(
          rows.flatMap((r) => (r.cancelledById === null ? [] : [r.cancelledById])),
          tx,
        );
    for (const row of rows) list.addRow({ cells: bookingRowCells(row, { viewer, names }) });
    stats.written += rows.length;
    const last = rows[rows.length - 1];
    if (last) cursor = { startAt: last.startAt, id: last.id };
    await out.drained(signal);
    if (rows.length < options.batchSize) break;
  }
  list.commit();
};

export const exportBookings = async (
  query: ExportQuery,
  userId: number,
  now: Date,
  sink: XlsxSink,
  signal: AbortSignal,
  options: ExportOptions = DEFAULT_EXPORT_OPTIONS,
  stats: ExportStats = { counted: 0, written: 0 },
): Promise<void> => {
  throwIfAborted(signal); // client đã đi trước khi tới đây: không mở transaction
  const writer = await prisma.$transaction(async (tx): Promise<XlsxWriter> => {
    throwIfAborted(signal);
    const prepared = await prepareSummary(tx, query, userId, now, signal, options, stats);
    await options.hooks?.beforeStart?.();
    throwIfAborted(signal);

    // BYTE ĐẦU TIÊN: từ đây lỗi không còn trả JSON được (controller phá socket)
    const out = sink.start(prepared.fileName);
    for (const sheet of prepared.sheets) writeSheet(out, sheet);
    await out.drained(signal);

    await streamBookingList(tx, out, prepared, toDirection(query.sort), signal, options, stats);
    await options.hooks?.beforeFinish?.();
    return out;
  }, EXPORT_TX_OPTIONS);

  // Transaction đã kết thúc (kết nối trả về pool); kết thúc zip rồi chờ đích nhận xong, vẫn chịu hạn
  // của `signal` (client không đọc / quá 60 giây → bị cắt)
  await writer.finish(signal);
};
