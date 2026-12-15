import type {
  AnalyticsBreakdown,
  AnalyticsCustomers,
  AnalyticsOccupancy,
  AnalyticsResponse,
  AnalyticsSummary,
  AnalyticsTimeseries,
  OccupancyDay,
} from "./types";

// Dữ liệu mẫu cho test web trang Thống kê (khớp response mục 2.5–2.9 design; "bây giờ" = Thứ Hai
// 14/12/2026 10:00 giờ VN).

export const SERVER_TIME = "2026-12-14T03:00:00.000Z";
export const wrap = <T>(data: T): AnalyticsResponse<T> => ({
  data,
  meta: { serverTime: SERVER_TIME },
});

export const summaryData = (overrides: Partial<AnalyticsSummary> = {}): AnalyticsSummary => ({
  from: "2026-11-01",
  to: "2026-11-30",
  days: 30,
  includesFuture: false,
  previous: { from: "2026-10-01", to: "2026-10-31" },
  revenue: { value: "12450000", previous: "11100000", direction: "up", changePercent: 12 },
  bookings: { value: 86, previous: 80, direction: "up", changePercent: 8 },
  soldMinutes: { value: 7290, previous: 6900, direction: "up", changePercent: 6 },
  averageOrder: { value: "144767", previous: "138750", direction: "up", changePercent: 4 },
  cancellation: {
    cancelled: 4,
    base: 90,
    byCustomer: 3,
    byAdmin: 1,
    rate: 4,
    previousRate: 6,
    diffPoints: -2,
  },
  cost: {
    value: "30000000",
    previous: "31000000",
    direction: "down",
    changePercent: -3,
    byCategory: [
      { category: "RENT", amount: "15000000" },
      { category: "LABOR", amount: "10000000" },
      { category: "ELECTRICITY", amount: "5000000" },
    ],
    notices: [],
  },
  profit: { value: "-17550000", previous: "-19550000", diff: "2000000" },
  margin: { rate: -141, previousRate: -150, diffPoints: 9 },
  ...overrides,
});

export const timeseriesData = (
  overrides: Partial<AnalyticsTimeseries> = {},
): AnalyticsTimeseries => ({
  group: "week",
  previous: { from: "2026-11-01", to: "2026-11-30" },
  points: [
    {
      key: "2026-11-30",
      from: "2026-12-01",
      to: "2026-12-06",
      partial: true,
      count: 4,
      minutes: 360,
      revenue: "1500000",
      cost: "6000000",
      profit: "-4500000",
      previousRevenue: "1200000",
    },
    {
      key: "2026-12-07",
      from: "2026-12-07",
      to: "2026-12-13",
      partial: false,
      count: 9,
      minutes: 700,
      revenue: "2800000",
      cost: "7000000",
      profit: "-4200000",
      previousRevenue: "2000000",
    },
    {
      key: "2026-12-14",
      from: "2026-12-14",
      to: "2026-12-20",
      partial: false,
      count: 7,
      minutes: 540,
      revenue: "3200000",
      cost: "7000000",
      profit: "-3800000",
      previousRevenue: null,
    },
  ],
  totals: { count: 20, minutes: 1600, revenue: "7500000", cost: "20000000", profit: "-12500000" },
  ...overrides,
});

export const breakdownData = (overrides: Partial<AnalyticsBreakdown> = {}): AnalyticsBreakdown => ({
  total: "10000000",
  venues: [
    { id: 2, name: "Sao Mai", isActive: true, amount: "7000000", count: 20, percent: 70 },
    { id: 3, name: "Hoà Bình", isActive: false, amount: "3000000", count: 8, percent: 30 },
  ],
  sports: [
    { id: 1, name: "Pickleball", amount: "6000000", count: 15, percent: 60 },
    { id: 2, name: "Cầu lông", amount: "4000000", count: 13, percent: 40 },
  ],
  courts: [
    { id: 11, name: "Sân 1", venueName: "Sao Mai", amount: "4000000", count: 10, percent: 40 },
    { id: 12, name: "Sân 2", venueName: "Sao Mai", amount: "3000000", count: 10, percent: 30 },
  ],
  otherCourts: { amount: "3000000", count: 8, percent: 30, courtCount: 4 },
  ...overrides,
});

const HOURS = [6, 7, 8, 9, 17, 18];
const day = (dayOfWeek: number, dayCount: number, rates: (number | null)[]): OccupancyDay => ({
  dayOfWeek,
  dayCount,
  cells: HOURS.map((hour, i) => ({ hour, bookedMinutes: 30, capacityMinutes: 60, rate: rates[i] })),
});

export const occupancyData = (overrides: Partial<AnalyticsOccupancy> = {}): AnalyticsOccupancy => ({
  hasActiveCourts: true,
  activeCourtCount: 4,
  rate: 42,
  previousRate: 45,
  diffPoints: -3,
  hours: HOURS,
  days: [
    day(1, 2, [null, 10, 25, 50, 90, 100]),
    day(2, 1, [null, 0, 20, 40, 60, 80]),
    day(3, 0, [null, null, null, null, null, null]),
    day(4, 1, [null, 5, 5, 5, 5, 5]),
    day(5, 1, [null, 5, 5, 5, 5, 5]),
    day(6, 1, [null, 5, 5, 5, 5, 5]),
    day(0, 1, [null, 5, 5, 5, 5, 5]),
  ],
  ...overrides,
});

export const customersData = (overrides: Partial<AnalyticsCustomers> = {}): AnalyticsCustomers => ({
  group: "day",
  points: [
    {
      key: "2026-12-01",
      from: "2026-12-01",
      to: "2026-12-01",
      partial: false,
      newCustomers: 3,
      returningCustomers: 7,
    },
    {
      key: "2026-12-02",
      from: "2026-12-02",
      to: "2026-12-02",
      partial: false,
      newCustomers: 1,
      returningCustomers: 4,
    },
  ],
  totals: { newCustomers: 12, returningCustomers: 30 },
  ...overrides,
});
