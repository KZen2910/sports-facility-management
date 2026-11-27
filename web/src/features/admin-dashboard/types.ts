// Kiểu dữ liệu 4 API /api/admin/dashboard/* (design admin-dashboard mục 2, 10). Chỉ là khai báo,
// không được kiểm tra lúc chạy. Mọi response 200 có meta.serverTime (ISO UTC).

export type DashboardMeta = { serverTime: string };

export type PeriodKey = "today" | "week" | "month";
export type Direction = "up" | "down" | "same";

/** Tiền là chuỗi chỉ gồm chữ số (VND, BR-04) – chỉ hiển thị qua formatVnd, không đổi sang number. */
export type PeriodAmount = { from: string; to: string; amount: string; count: number };

/** Doanh thu một ngày VN ("yyyy-MM-dd") cho sparkline; amount là chuỗi chữ số như `PeriodAmount`. */
export type RevenueDay = { date: string; amount: string };

export type RevenuePeriod = PeriodAmount & {
  key: PeriodKey;
  previous: PeriodAmount;
  direction: Direction;
  /** % làm tròn ROUND_HALF_UP; null khi kỳ trước = 0. */
  changePercent: number | null;
  /**
   * Doanh thu từng ngày (wave2 điểm 7): today = 7 ngày gần nhất tới hôm nay; week / month = cả kỳ,
   * có ngày chưa tới. OPTIONAL: API cũ chưa có thì không vẽ sparkline.
   */
  series?: RevenueDay[];
};

export type DashboardRevenue = { venueId: number | null; periods: RevenuePeriod[] };

export type UpcomingItem = {
  id: number;
  startAt: string;
  endAt: string;
  /** "HH:mm" giờ VN. */
  startTime: string;
  /** "HH:mm" giờ VN; "24:00" khi kết thúc nửa đêm (ADR-0004). */
  endTime: string;
  /** Khối Sắp diễn ra chỉ lấy đơn PENDING / CONFIRMED (API lọc, design mục 2). */
  status: "PENDING" | "CONFIRMED";
  venue: { id: number; name: string };
  court: { id: number; name: string };
  customerName: string;
};

export type TodayCounts = {
  playing: number;
  checkedIn: number;
  created: number;
  cancelled: number;
};

export type DashboardToday = {
  /** Ngày VN "yyyy-MM-dd". */
  date: string;
  counts: TodayCounts;
  upcoming: UpcomingItem[];
};

export type OccupancyHour = {
  hour: number;
  label: string;
  bookedMinutes: number;
  capacityMinutes: number;
  /** % số nguyên ≤ 100; null = "Đóng cửa" (không cụm nào mở khung này). */
  rate: number | null;
};

export type DashboardRange = 7 | 30;

export type DashboardOccupancy = {
  range: number;
  from: string;
  to: string;
  hasActiveCourts: boolean;
  activeCourtCount: number;
  hasBookings: boolean;
  hours: OccupancyHour[];
  total: { bookedMinutes: number; capacityMinutes: number; rate: number | null };
};

export type DashboardOverdue = { count: number };

export type DashboardResponse<T> = { data: T; meta: DashboardMeta };
