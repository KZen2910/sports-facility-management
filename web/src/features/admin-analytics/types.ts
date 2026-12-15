// Kiểu dữ liệu 5 API đọc /api/admin/analytics/* (design admin-analytics mục 2.5–2.9). Chỉ là khai báo,
// không được kiểm tra lúc chạy. Tiền là chuỗi số nguyên (có thể có dấu "-"), số đơn / phút là number.

export type AnalyticsMeta = { serverTime: string };
export type AnalyticsResponse<T> = { data: T; meta: AnalyticsMeta };

export const ANALYTICS_GROUPS = ["day", "week", "month"] as const;
export type AnalyticsGroup = (typeof ANALYTICS_GROUPS)[number];

export type Direction = "up" | "down" | "same";
export type PeriodRange = { from: string; to: string };

/** Một chỉ số so với kỳ trước. `previous` null khi không có kỳ trước; `value` null khi chưa tính được (0 đơn). */
export type Metric<T> = {
  value: T | null;
  previous: T | null;
  /** null khi không có kỳ trước, hoặc một bên của giá trị trung bình không tính được (API averageMetric). */
  direction: Direction | null;
  changePercent: number | null;
};

export type ExpenseCategory =
  "ELECTRICITY" | "WATER" | "LABOR" | "RENT" | "MAINTENANCE" | "SUPPLIES" | "MARKETING" | "OTHER";

export type CostNotice = {
  venueId: number;
  venueName: string;
  /** "yyyy-MM" */
  month: string;
  level: "warning" | "info";
};

export type AnalyticsSummary = {
  from: string;
  to: string;
  days: number;
  includesFuture: boolean;
  previous: PeriodRange | null;
  revenue: Metric<string>;
  bookings: Metric<number>;
  soldMinutes: Metric<number>;
  averageOrder: Metric<string>;
  cancellation: {
    cancelled: number;
    base: number;
    byCustomer: number;
    byAdmin: number;
    rate: number | null;
    previousRate: number | null;
    diffPoints: number | null;
  };
  /** null khi lọc theo môn (BR-12). */
  cost:
    | (Metric<string> & {
        byCategory: { category: ExpenseCategory; amount: string }[];
        notices: CostNotice[];
      })
    | null;
  /** null khi lọc theo môn. `diff` là chênh lệch tiền so với kỳ trước. */
  profit: { value: string; previous: string | null; diff: string | null } | null;
  margin: { rate: number | null; previousRate: number | null; diffPoints: number | null } | null;
};

export type TimeseriesPoint = {
  key: string;
  from: string;
  to: string;
  partial: boolean;
  count: number;
  minutes: number;
  revenue: string;
  cost: string | null;
  profit: string | null;
  previousRevenue: string | null;
};

export type AnalyticsTimeseries = {
  group: AnalyticsGroup;
  previous: PeriodRange | null;
  points: TimeseriesPoint[];
  totals: {
    count: number;
    minutes: number;
    revenue: string;
    cost: string | null;
    profit: string | null;
  };
};

export type BreakdownRow = {
  id: number;
  name: string;
  amount: string;
  count: number;
  percent: number;
};
export type BreakdownVenue = BreakdownRow & { isActive: boolean };
export type BreakdownCourt = BreakdownRow & { venueName: string };

export type AnalyticsBreakdown = {
  total: string;
  venues: BreakdownVenue[];
  sports: BreakdownRow[];
  courts: BreakdownCourt[];
  otherCourts: { amount: string; count: number; percent: number; courtCount: number } | null;
};

export type OccupancyCell = {
  hour: number;
  bookedMinutes: number;
  capacityMinutes: number;
  /** null = "Đóng cửa". */
  rate: number | null;
};

export type OccupancyDay = {
  /** 0 = Chủ Nhật … 6 = Thứ Bảy; thứ tự hàng Thứ Hai … Chủ Nhật. */
  dayOfWeek: number;
  dayCount: number;
  cells: OccupancyCell[];
};

export type AnalyticsOccupancy = {
  hasActiveCourts: boolean;
  activeCourtCount: number;
  rate: number | null;
  previousRate: number | null;
  diffPoints: number | null;
  hours: number[];
  days: OccupancyDay[];
};

export type CustomerPoint = {
  key: string;
  from: string;
  to: string;
  partial: boolean;
  newCustomers: number;
  returningCustomers: number;
};

export type AnalyticsCustomers = {
  /** Độ chia API đã dùng (autoGroup khi URL không ghi group): nhãn trục lấy từ đây. */
  group: AnalyticsGroup;
  points: CustomerPoint[];
  totals: { newCustomers: number; returningCustomers: number };
};

/** Bộ lọc đang xem: nguồn là URL. */
export type AnalyticsParams = {
  from: string;
  to: string;
  group: AnalyticsGroup;
  venueId: number | null;
  sportId: number | null;
  compare: boolean;
};
