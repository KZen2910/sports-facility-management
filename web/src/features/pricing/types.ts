// Kiểu dữ liệu API bảng giá (design 2.3, 2.6, 2.7). Chỉ là khai báo, không được kiểm tra lúc chạy.
// Giờ "HH:mm" giờ Việt Nam ("24:00" là cuối ngày, ADR-0004); giá trong response là chuỗi Decimal.

export type PriceRuleItem = {
  id: number;
  startTime: string;
  endTime: string;
  /** Chuỗi Decimal, ví dụ "300000" (TL-9). */
  pricePerHour: string;
  /** Khung nằm ngoài giờ mở cửa hiện tại của cụm (BR-10). */
  outsideOpeningHours: boolean;
};

export type GapItem = { startTime: string; endTime: string };

/** Một ngày: `dayOfWeek` 0 = Chủ nhật … 6 = Thứ 7. */
export type DayPricing = { dayOfWeek: number; rules: PriceRuleItem[]; gaps: GapItem[] };

export type PricingVenue = {
  id: number;
  name: string;
  openTime: string;
  closeTime: string;
  isActive: boolean;
};

/** GET /api/admin/courts/:id/price-rules; `days` luôn đủ 7 phần tử theo dayOfWeek 0..6. */
export type PricingTable = {
  court: {
    id: number;
    name: string;
    isActive: boolean;
    /** Sân con, cụm và môn đều đang hoạt động (AC-01.4). */
    bookable: boolean;
    sport: { id: number; name: string; isActive: boolean };
    venue: PricingVenue;
  };
  days: DayPricing[];
};

/** Một mục của GET .../copy-targets. */
export type CopyTarget = {
  id: number;
  name: string;
  isActive: boolean;
  venue: PricingVenue;
  sameVenue: boolean;
  ruleCount: number;
  /** Mọi khung hiện tại của sân nguồn nằm trong giờ mở cửa của cụm đích (AC-04.3). */
  fitsOpeningHours: boolean;
};

export type CopyCourtsResult = { courtCount: number; ruleCount: number };
