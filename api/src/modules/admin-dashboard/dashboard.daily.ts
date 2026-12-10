import type { Prisma } from "../../generated/prisma/client";
import { TaskStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { addDaysToDateString, vnDateRange } from "../../utils/time";
import { boardFilter } from "../tasks/tasks.service";
import { comparePeriods } from "./dashboard.calc";
import { computeOccupancy, courtIdsOfVenue } from "./dashboard.service";
import { rawCount, rawDecimal, revenueTotals, todayCounts } from "./dashboard.sql";

// Báo cáo MỘT ngày cho tool MCP bao_cao_ngay (design mcp-server 5.3, BR-09). Không có API web riêng:
// dùng lại đúng hàm tính của trang /admin (revenueTotals, todayCounts, computeOccupancy, boardFilter)
// nên khi `date` là hôm nay các số bằng đúng số trên /admin. Chỉ đọc, không transaction, không khoá.

export type HourRate = { hour: number; label: string; rate: number };

export type DailyReport = {
  date: string;
  venueId: number | null;
  revenue: {
    amount: Prisma.Decimal;
    previousAmount: Prisma.Decimal;
    // % so với hôm trước, làm tròn số nguyên; null khi hôm trước = 0 (không chia cho 0)
    changePercent: number | null;
  };
  counts: { playing: number; checkedIn: number; created: number; cancelled: number };
  occupancy: {
    rate: number | null;
    highest: HourRate[];
    lowest: HourRate[];
  };
  // Số việc là số TẠI LÚC HỎI (không có lịch sử trạng thái việc, TQ-8)
  tasks: { overdue: number; open: { NEW: number; ASSIGNED: number; IN_PROGRESS: number } };
};

const HOURS_SHOWN = 3;

export const getDailyReport = async (
  { date, venueId }: { date: string; venueId?: number | undefined },
  now: Date = new Date(),
): Promise<DailyReport> => {
  const courtIds = await courtIdsOfVenue(venueId); // cụm không tồn tại → 404 VENUE_NOT_FOUND
  const day = vnDateRange(date, date);
  const prevDate = addDaysToDateString(date, -1);
  const prevDay = vnDateRange(prevDate, prevDate);
  const noCourts = courtIds !== null && courtIds.length === 0;

  const filter = boardFilter(
    { venueId, assigneeId: undefined, due: undefined, doneLimit: 20 },
    now,
  );
  const overdueFilter = boardFilter(
    { venueId, assigneeId: undefined, due: "overdue", doneLimit: 20 },
    now,
  );

  const [revenueRow, counts, occupancy, openGroups, overdue] = await Promise.all([
    noCourts
      ? null
      : revenueTotals(
          {
            today: day,
            prevToday: prevDay,
            // 4 kỳ còn lại của câu tổng hợp không dùng: truyền lại hai ngày đang xét
            week: day,
            prevWeek: prevDay,
            month: day,
            prevMonth: prevDay,
            scan: { gte: prevDay.gte, lt: day.lt },
          },
          courtIds,
        ),
    noCourts ? null : todayCounts(day, courtIds),
    computeOccupancy({ from: date, to: date, venueId }),
    prisma.task.groupBy({
      by: ["status"],
      where: { AND: [...filter, { status: { not: TaskStatus.DONE } }] },
      _count: { _all: true },
    }),
    prisma.task.count({ where: { AND: overdueFilter } }),
  ]);

  const amount = rawDecimal(revenueRow?.today_amount);
  const previousAmount = rawDecimal(revenueRow?.prev_today_amount);

  // Khung giờ có sức chứa (rate != null), sắp theo tỷ lệ; hoà thì khung sớm hơn đứng trước
  const rated = occupancy.hours.flatMap((h) =>
    h.rate === null ? [] : [{ hour: h.hour, label: h.label, rate: h.rate }],
  );
  const highest = [...rated]
    .sort((a, b) => b.rate - a.rate || a.hour - b.hour)
    .slice(0, HOURS_SHOWN);
  const lowest = [...rated]
    .sort((a, b) => a.rate - b.rate || a.hour - b.hour)
    .slice(0, HOURS_SHOWN);

  const open = { NEW: 0, ASSIGNED: 0, IN_PROGRESS: 0 };
  for (const g of openGroups) {
    if (g.status !== TaskStatus.DONE) open[g.status] = g._count._all;
  }

  return {
    date,
    venueId: venueId ?? null,
    revenue: {
      amount,
      previousAmount,
      changePercent: comparePeriods(amount, previousAmount).changePercent,
    },
    counts: {
      playing: rawCount(counts?.playing),
      checkedIn: rawCount(counts?.checked_in),
      created: rawCount(counts?.created),
      cancelled: rawCount(counts?.cancelled),
    },
    occupancy: { rate: occupancy.total.rate, highest, lowest },
    tasks: { overdue, open },
  };
};
