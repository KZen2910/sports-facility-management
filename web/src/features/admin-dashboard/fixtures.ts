import type {
  DashboardOccupancy,
  DashboardOverdue,
  DashboardResponse,
  DashboardRevenue,
  DashboardToday,
  OccupancyHour,
  RevenueDay,
} from "./types";

// Dữ liệu mẫu cho test web của trang tổng quan (khớp response mục 2 design; hôm nay Thứ Năm
// 26/11/2026, 10:00 giờ VN).

export const SERVER_TIME = "2026-11-26T03:00:00.000Z";

const wrap = <T>(data: T, serverTime = SERVER_TIME): DashboardResponse<T> => ({
  data,
  meta: { serverTime },
});

/** Chuỗi ngày liên tiếp từ `from` (yyyy-MM-dd) với doanh thu cho trước (Date.UTC, không phụ thuộc múi giờ máy). */
export const daySeries = (from: string, amounts: readonly string[]): RevenueDay[] => {
  const [y, m, d] = from.split("-").map(Number);
  return amounts.map((amount, i) => ({
    date: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10),
    amount,
  }));
};

export const revenueData = (overrides: Partial<DashboardRevenue> = {}): DashboardRevenue => ({
  venueId: null,
  periods: [
    {
      key: "today",
      from: "2026-11-26",
      to: "2026-11-26",
      amount: "750000",
      count: 2,
      previous: { from: "2026-11-25", to: "2026-11-25", amount: "600000", count: 3 },
      direction: "up",
      changePercent: 25,
    },
    {
      key: "week",
      from: "2026-11-23",
      to: "2026-11-29",
      amount: "28600000",
      count: 96,
      previous: { from: "2026-11-16", to: "2026-11-22", amount: "30100000", count: 99 },
      direction: "down",
      changePercent: -5,
    },
    {
      key: "month",
      from: "2026-11-01",
      to: "2026-11-30",
      amount: "96300000",
      count: 342,
      previous: { from: "2026-10-01", to: "2026-10-31", amount: "0", count: 0 },
      direction: "up",
      changePercent: null,
    },
  ],
  ...overrides,
});

export const todayData = (overrides: Partial<DashboardToday> = {}): DashboardToday => ({
  date: "2026-11-26",
  counts: { playing: 8, checkedIn: 3, created: 5, cancelled: 2 },
  upcoming: [
    {
      id: 123,
      startAt: "2026-11-26T11:00:00.000Z",
      endAt: "2026-11-26T12:30:00.000Z",
      startTime: "18:00",
      endTime: "19:30",
      status: "CONFIRMED",
      venue: { id: 2, name: "Cụm Ánh Dương" },
      court: { id: 5, name: "Sân 1" },
      customerName: "Nguyễn Văn An",
    },
  ],
  ...overrides,
});

export const hour = (h: number, rate: number | null, capacityMinutes = 840): OccupancyHour => ({
  hour: h,
  label: `${String(h).padStart(2, "0")}:00`,
  bookedMinutes: rate === null ? 0 : Math.round((rate * capacityMinutes) / 100),
  capacityMinutes: rate === null ? 0 : capacityMinutes,
  rate,
});

/** 16 khung 06:00 – 21:00: có 75%, 29%, 30%, 0%, null, 100%. */
export const SIXTEEN_HOURS: OccupancyHour[] = [
  hour(6, 35),
  hour(7, 48),
  hour(8, 41),
  hour(9, 29),
  hour(10, 30),
  hour(11, 0),
  hour(12, null),
  hour(13, 18),
  hour(14, 24),
  hour(15, 33),
  hour(16, 52),
  hour(17, 78),
  { hour: 18, label: "18:00", bookedMinutes: 630, capacityMinutes: 840, rate: 75 },
  hour(19, 100),
  hour(20, 71),
  hour(21, 45),
];

export const occupancyData = (overrides: Partial<DashboardOccupancy> = {}): DashboardOccupancy => ({
  range: 7,
  from: "2026-11-20",
  to: "2026-11-26",
  hasActiveCourts: true,
  activeCourtCount: 2,
  hasBookings: true,
  hours: SIXTEEN_HOURS,
  total: { bookedMinutes: 4116, capacityMinutes: 9800, rate: 42 },
  ...overrides,
});

export const overdueData = (count = 3): DashboardOverdue => ({ count });

export const responses = {
  revenue: (data = revenueData(), serverTime?: string) => wrap(data, serverTime),
  today: (data = todayData(), serverTime?: string) => wrap(data, serverTime),
  occupancy: (data = occupancyData(), serverTime?: string) => wrap(data, serverTime),
  overdue: (data = overdueData(), serverTime?: string) => wrap(data, serverTime),
};

export const venueItem = (id: number, name: string, isActive = true) => ({
  id,
  name,
  slug: `cum-${id}`,
  address: "x",
  openTime: "06:00",
  closeTime: "22:00",
  isActive,
  courtCount: 2,
  activeCourtCount: isActive ? 2 : 0,
});

export const venuesPage = (items: ReturnType<typeof venueItem>[]) => ({
  data: items,
  meta: { page: 1, pageSize: 50, total: items.length, totalPages: items.length ? 1 : 0 },
});
