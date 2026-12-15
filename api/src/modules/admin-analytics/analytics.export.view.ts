import { Prisma } from "../../generated/prisma/client";
import type { ExpenseCategory } from "../../generated/prisma/enums";
import { EXPENSE_CATEGORY_LABEL } from "../../lib/expenseCategory";
import { formatDate } from "../../lib/vnFormat";
import { minutesToHhmm, toDbDate, toVietnamParts } from "../../utils/time";
import {
  type Cell,
  type SheetData,
  type SheetRow,
  TOTAL_LABEL,
  dateCell,
  intCell,
  moneyCell,
  textCell,
} from "../admin-exports/exports.view";
import type { AnalyticsGroup } from "./analytics.periods";
import type { Summary, getTimeseries } from "./analytics.service";

// Hàm THUẦN của file Excel thống kê (design admin-analytics 2.10): dữ liệu → ô. Dùng lại kiểu ô và
// quy tắc của excel-export: mọi chuỗi qua textCell (inlineStr, không công thức – BR-06), tiền là ô số
// nguyên (moneyCell), ngày là ô ngày (dateCell). Không đọc DB, không phụ thuộc TZ máy.

export type Series = Awaited<ReturnType<typeof getTimeseries>>;

export const ANALYTICS_SHEET_NAMES = ["Thông tin", "Chỉ số", "Theo thời gian", "Chi phí"] as const;
export const ANALYTICS_FILE_PREFIX = "thong-ke";
export const SPORT_COST_NOTE = "Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn";
export const GROUP_LABEL: Record<AnalyticsGroup, string> = {
  day: "Ngày",
  week: "Tuần",
  month: "Tháng",
};

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
const MAX_SLUG_CHARS = 120;

export const analyticsFileName = (from: string, to: string, venueSlug?: string | null): string => {
  const slug = (venueSlug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_CHARS)
    .replace(/-+$/g, "");
  const safe = (d: string) => d.replace(/[^0-9-]/g, "");
  return `${ANALYTICS_FILE_PREFIX}_${slug === "" ? "tat-ca" : slug}_${safe(from)}_${safe(to)}.xlsx`;
};

const plain = (cells: readonly Cell[]): SheetRow => ({ cells });
const bold = (cells: readonly Cell[]): SheetRow => ({ cells, bold: true });
const kv = (key: string, value: string): SheetRow => plain([textCell(key), textCell(value)]);

const moneyOrNull = (v: string | null): Cell => (v === null ? null : moneyCell(D(v)));
const intOrNull = (v: number | null): Cell => (v === null ? null : intCell(v));

// Giờ đã bán: 1 chữ số thập phân (BR-03), không phải tiền nên được dùng số thực
const hoursCell = (minutes: number): Cell => ({
  kind: "number",
  value: Math.round(minutes / 6) / 10,
  format: "0.0",
});

const shortDate = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

// Nhãn điểm theo độ chia (BR-05): ngày 14/12/2026 · tuần 14/12 – 20/12 · tháng 12/2026; "(một phần)"
export const pointLabel = (
  p: { key: string; from: string; to: string; partial: boolean },
  group: AnalyticsGroup,
): string => {
  const base =
    group === "day"
      ? formatDate(p.from)
      : group === "week"
        ? `${shortDate(p.from)} – ${shortDate(p.to)}`
        : `${p.key.slice(5, 7)}/${p.key.slice(0, 4)}`;
  return p.partial ? `${base} (một phần)` : base;
};

const monthLabel = (month: string): string => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

export type InfoContext = {
  from: string;
  to: string;
  group: AnalyticsGroup;
  venueName: string | null;
  sportName: string | null;
  summary: Summary;
  now: Date;
};

export const infoSheet = ({
  from,
  to,
  group,
  venueName,
  sportName,
  summary,
  now,
}: InfoContext): SheetData => {
  const time = minutesToHhmm(toVietnamParts(now).minuteOfDay);
  const notices = summary.cost?.notices ?? [];
  const rows: SheetRow[] = [
    kv("Báo cáo", "Thống kê doanh thu, chi phí, lợi nhuận"),
    kv("Khoảng ngày (theo ngày chơi, giờ Việt Nam)", `${formatDate(from)} – ${formatDate(to)}`),
    kv("Xem theo", GROUP_LABEL[group]),
    kv("Cụm sân", venueName ?? "Tất cả cụm"),
    kv("Môn", sportName ?? "Tất cả môn"),
    kv(
      "Doanh thu",
      "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra; chỉ tính đơn Đã xác nhận và Đã nhận sân.",
    ),
    kv("Giờ đã bán", "Tổng thời lượng của các đơn tính doanh thu."),
    kv("Tỷ lệ huỷ", "Đơn Đã huỷ ÷ (Đã huỷ + Đã xác nhận + Đã nhận sân), theo ngày chơi của đơn."),
    kv("Chi phí", "Phân bổ theo ngày từ chi phí tháng của từng cụm sân."),
    kv("Lợi nhuận", "Doanh thu trừ chi phí. Biên lợi nhuận = lợi nhuận ÷ doanh thu."),
    ...(sportName === null ? [] : [kv("Lưu ý", SPORT_COST_NOTE)]),
    ...(sportName !== null
      ? []
      : notices.length === 0
        ? [kv("Chưa nhập chi phí", "Không có")]
        : notices.map((n) =>
            kv(
              n.level === "warning" ? "Chưa nhập chi phí" : "Chưa nhập chi phí (tháng hiện tại)",
              `${n.venueName} – ${monthLabel(n.month)}`,
            ),
          )),
    kv("Thời điểm xuất", `Xuất lúc ${formatDate(now)} ${time} (giờ Việt Nam)`),
  ];
  return {
    name: ANALYTICS_SHEET_NAMES[0],
    columns: [
      { header: "Mục", width: 44 },
      { header: "Giá trị", width: 90 },
    ],
    rows,
  };
};

const diffMoney = (cur: string | null, prev: string | null): Cell =>
  cur === null || prev === null ? null : moneyCell(D(cur).minus(D(prev)));

// Tỷ lệ lấp đầy (BR-07) lấy từ A4, cùng snapshot với A1 / A2 (không nằm trong Summary)
export type OccupancyRates = {
  rate: number | null;
  previousRate: number | null;
  diffPoints: number | null;
};

export const metricsSheet = (summary: Summary, occupancy: OccupancyRates): SheetData => {
  const s = summary;
  const rows: SheetRow[] = [
    plain([
      textCell("Doanh thu"),
      moneyCell(D(s.revenue.value)),
      moneyOrNull(s.revenue.previous),
      diffMoney(s.revenue.value, s.revenue.previous),
    ]),
    plain([
      textCell("Số đơn"),
      intCell(s.bookings.value),
      intOrNull(s.bookings.previous),
      s.bookings.previous === null ? null : intCell(s.bookings.value - s.bookings.previous),
    ]),
    plain([
      textCell("Giờ đã bán"),
      hoursCell(s.soldMinutes.value),
      s.soldMinutes.previous === null ? null : hoursCell(s.soldMinutes.previous),
      s.soldMinutes.previous === null
        ? null
        : hoursCell(s.soldMinutes.value - s.soldMinutes.previous),
    ]),
    plain([
      textCell("Giá trị trung bình / đơn"),
      moneyOrNull(s.averageOrder.value),
      moneyOrNull(s.averageOrder.previous),
      diffMoney(s.averageOrder.value, s.averageOrder.previous),
    ]),
    plain([
      textCell("Tỷ lệ lấp đầy (%)"),
      intOrNull(occupancy.rate),
      intOrNull(occupancy.previousRate),
      intOrNull(occupancy.diffPoints),
    ]),
    plain([
      textCell("Tỷ lệ huỷ (%)"),
      intOrNull(s.cancellation.rate),
      intOrNull(s.cancellation.previousRate),
      intOrNull(s.cancellation.diffPoints),
    ]),
    plain([
      textCell("Chi phí"),
      moneyOrNull(s.cost?.value ?? null),
      moneyOrNull(s.cost?.previous ?? null),
      diffMoney(s.cost?.value ?? null, s.cost?.previous ?? null),
    ]),
    plain([
      textCell("Lợi nhuận"),
      moneyOrNull(s.profit?.value ?? null),
      moneyOrNull(s.profit?.previous ?? null),
      moneyOrNull(s.profit?.diff ?? null),
    ]),
    plain([
      textCell("Biên lợi nhuận (%)"),
      intOrNull(s.margin?.rate ?? null),
      intOrNull(s.margin?.previousRate ?? null),
      intOrNull(s.margin?.diffPoints ?? null),
    ]),
  ];
  return {
    name: ANALYTICS_SHEET_NAMES[1],
    columns: [
      { header: "Chỉ số", width: 30 },
      { header: "Kỳ này", width: 18 },
      { header: "Kỳ trước", width: 18 },
      { header: "Chênh lệch", width: 18 },
    ],
    rows,
  };
};

export const timeSheet = (series: Series): SheetData => {
  const rows: SheetRow[] = series.points.map((p) =>
    plain([
      // Độ chia Ngày: ô ngày thật (AC-06.2); tuần / tháng là nhãn chữ ("14/12 – 20/12 (một phần)")
      series.group === "day" ? dateCell(p.from) : textCell(pointLabel(p, series.group)),
      intCell(p.count),
      hoursCell(p.minutes),
      moneyCell(D(p.revenue)),
      moneyOrNull(p.cost),
      moneyOrNull(p.profit),
    ]),
  );
  const t = series.totals;
  rows.push(
    bold([
      textCell(TOTAL_LABEL),
      intCell(t.count),
      hoursCell(t.minutes),
      moneyCell(D(t.revenue)),
      moneyOrNull(t.cost),
      moneyOrNull(t.profit),
    ]),
  );
  return {
    name: ANALYTICS_SHEET_NAMES[2],
    columns: [
      { header: "Kỳ", width: 28 },
      { header: "Số đơn", width: 10 },
      { header: "Giờ đã bán", width: 14 },
      { header: "Doanh thu", width: 18 },
      { header: "Chi phí", width: 18 },
      { header: "Lợi nhuận", width: 18 },
    ],
    rows,
  };
};

export type ExpenseRow = {
  month: string; // "yyyy-MM"
  venueName: string;
  category: ExpenseCategory;
  amount: Prisma.Decimal;
  note: string | null;
};

const MONTH_FORMAT = "mm/yyyy";

export const expenseSheet = (
  expenses: readonly ExpenseRow[],
  sportFiltered: boolean,
): SheetData => {
  const columns = [
    { header: "Tháng", width: 12 },
    { header: "Cụm sân", width: 30 },
    { header: "Danh mục", width: 22 },
    { header: "Số tiền", width: 18 },
    { header: "Ghi chú", width: 50 },
  ];
  if (sportFiltered) {
    return { name: ANALYTICS_SHEET_NAMES[3], columns, rows: [plain([textCell(SPORT_COST_NOTE)])] };
  }
  return {
    name: ANALYTICS_SHEET_NAMES[3],
    columns,
    rows: expenses.map((e) => {
      return plain([
        { kind: "date", value: toDbDate(`${e.month}-01`), format: MONTH_FORMAT },
        textCell(e.venueName),
        textCell(EXPENSE_CATEGORY_LABEL[e.category]),
        moneyCell(e.amount),
        textCell(e.note),
      ]);
    }),
  };
};
