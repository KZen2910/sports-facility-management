import { venueNotFound, sportNotFound } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import { noteFor } from "../admin-expenses/expenses.demo";
import { fromDbDate, toDbDate } from "../../utils/time";
import { EXPORT_TX_OPTIONS } from "../admin-exports/exports.service";
import { ExportAborted, type XlsxSink, writeSheet } from "../admin-exports/xlsxWriter";
import {
  analyticsFileName,
  expenseSheet,
  infoSheet,
  metricsSheet,
  timeSheet,
  type ExpenseRow,
} from "./analytics.export.view";
import { monthStartOf } from "./analytics.periods";
import type { ExportQuery } from "./analytics.schema";
import { getOccupancy, getSummary, getTimeseries, resolveGroup } from "./analytics.service";

// Xuất Excel thống kê (design admin-analytics 2.10, ADR-0019). MỌI câu đọc (A1, A2, A4, danh sách khoản
// chi) nằm trong MỘT transaction REPEATABLE READ (snapshot, không khoá dòng) nên 4 sheet khớp nhau
// tuyệt đối dù có đơn / khoản chi mới trong lúc xuất. Xong việc đọc mới `sink.start()` rồi ghi 4 sheet:
// mọi lỗi 4xx vẫn trả JSON. Số tính bằng đúng hàm của A1 / A2. Không có danh sách đơn.

// Điểm cắm cho test (không dùng ở production)
export type AnalyticsExportHooks = {
  afterSummary?: () => void | Promise<void>; // giữa các câu đọc, trong snapshot
  beforeStart?: () => void | Promise<void>; // sau khi đọc xong, trước byte đầu
};

export type AnalyticsExportStats = { rows: number };

export const exportAnalytics = async (
  query: ExportQuery,
  userId: number,
  now: Date,
  sink: XlsxSink,
  signal: AbortSignal,
  hooks: AnalyticsExportHooks = {},
  stats: AnalyticsExportStats = { rows: 0 },
): Promise<void> => {
  if (signal.aborted)
    throw new ExportAborted(signal.reason === "TIMEOUT" ? "TIMEOUT" : "CLIENT_CLOSED");
  const { from, to, venueId, sportId } = query;
  const writer = await prisma.$transaction(async (tx) => {
    const venue =
      venueId === undefined
        ? null
        : await tx.venue.findUnique({
            where: { id: venueId },
            select: { name: true, slug: true },
          });
    if (venueId !== undefined && !venue) throw venueNotFound();
    const sport =
      sportId === undefined
        ? null
        : await tx.sport.findUnique({ where: { id: sportId }, select: { name: true } });
    if (sportId !== undefined && !sport) throw sportNotFound();

    // Người xem là demo: ghi chú do người ngoài seed nhập bị che (review T-1, BR-16)
    const viewer = await loadDemoViewer(userId, undefined, undefined, tx);
    const summary = await getSummary({ from, to, venueId, sportId }, now, tx);
    await hooks.afterSummary?.();
    // Tỷ lệ lấp đầy cho sheet Chỉ số (AC-06.1), cùng snapshot
    const occupancy = await getOccupancy({ from, to, venueId, sportId }, tx);
    const group = resolveGroup(query);
    const series = await getTimeseries({ from, to, venueId, sportId, group, compare: "0" }, tx);
    const expenses: ExpenseRow[] =
      sportId !== undefined
        ? []
        : (
            await tx.venueExpense.findMany({
              where: {
                month: { gte: toDbDate(monthStartOf(from)), lte: toDbDate(monthStartOf(to)) },
                ...(venueId === undefined ? {} : { venueId }),
              },
              select: {
                month: true,
                category: true,
                amount: true,
                note: true,
                createdById: true,
                updatedById: true,
                id: true,
                venue: { select: { name: true } },
              },
              orderBy: [{ month: "asc" }, { venueId: "asc" }, { category: "asc" }, { id: "asc" }],
            })
          ).map((e) => ({
            month: fromDbDate(e.month).slice(0, 7),
            venueName: e.venue.name,
            category: e.category,
            amount: e.amount,
            note: noteFor(viewer, e.createdById, e.updatedById, e.note),
          }));
    await hooks.beforeStart?.();
    if (signal.aborted)
      throw new ExportAborted(signal.reason === "TIMEOUT" ? "TIMEOUT" : "CLIENT_CLOSED");

    stats.rows = series.points.length;
    // BYTE ĐẦU TIÊN: từ đây lỗi không còn trả JSON được (controller phá socket)
    const out = sink.start(analyticsFileName(from, to, venue?.slug));
    writeSheet(
      out,
      infoSheet({
        from,
        to,
        group,
        venueName: venue?.name ?? null,
        sportName: sport?.name ?? null,
        summary,
        now,
      }),
    );
    writeSheet(out, metricsSheet(summary, occupancy));
    writeSheet(out, timeSheet(series));
    writeSheet(out, expenseSheet(expenses, sportId !== undefined));
    await out.drained(signal);
    return out;
  }, EXPORT_TX_OPTIONS);

  // Transaction đã kết thúc (kết nối trả về pool); kết thúc zip rồi chờ đích nhận xong
  await writer.finish(signal);
};
