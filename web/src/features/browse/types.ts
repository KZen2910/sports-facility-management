// Kiểu dữ liệu của các API tra cứu công khai (design venue-browse 2.3–2.7,
// api/src/modules/browse/browse.service.ts). Tiền là chuỗi Decimal, giờ "HH:mm" giờ VN ("24:00" giữ
// nguyên), ngày "yyyy-MM-dd" giờ VN.

import type { VenueImages } from "@/lib/venue-images";

export type PublicSport = { id: number; name: string };

/** Thẻ cụm sân trong danh sách (GET /api/venues). */
export type PublicVenueCard = {
  id: number;
  slug: string;
  name: string;
  address: string;
  openTime: string;
  closeTime: string;
  sports: PublicSport[];
  fromPrice: string | null;
  /**
   * Số sân con còn trống tối nay (17:00–22:00 giờ VN, còn khoảng liền 60 phút). `null`: hết khung tối
   * nay; `0`: kín. Optional: API cũ chưa có trường này thì thẻ không hiện dòng (ui-polish đợt 3).
   */
  freeCourtsTonight?: number | null;
} & VenueImages;

/** Khung thực sự dùng để lọc giờ trống (Q-QA-09). */
export type AvailableSlot = { date: string; start: string; end: string };

export type VenueListResponse = {
  data: PublicVenueCard[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    availableSlot: AvailableSlot | null;
    /** Lọc giá / giờ trống vượt trần 500 ứng viên: kết quả có thể thiếu (design 2.4). Luôn có mặt. */
    truncated: boolean;
  };
};

export type PriceSlot = { startTime: string; endTime: string; pricePerHour: string };

/** Nhóm ngày có cùng danh sách khung giá; `days` 0 = Chủ nhật … 6 = Thứ 7, theo DAY_ORDER. */
export type PriceGroup = { days: number[]; slots: PriceSlot[] };

export type PublicCourt = {
  id: number;
  name: string;
  sport: PublicSport;
  fromPrice: string | null;
  priceTable: PriceGroup[];
};

/** Chi tiết cụm sân (GET /api/venues/:slug). */
export type PublicVenue = {
  id: number;
  slug: string;
  name: string;
  address: string;
  description: string | null;
  openTime: string;
  closeTime: string;
  /** Chuỗi ISO (UTC). */
  updatedAt: string;
  fromPrice: string | null;
  sports: PublicSport[];
  courts: PublicCourt[];
} & VenueImages;

export type CellStatus = "AVAILABLE" | "BOOKED" | "UNAVAILABLE" | "PAST";
export type Cell = { start: string; status: CellStatus };

export type CourtCells = { id: number; name: string; sportId: number; cells: Cell[] };

/** Lưới giờ 1 cụm × 1 ngày (GET /api/venues/:slug/availability). */
export type Availability = {
  date: string;
  slotMinutes: number;
  openTime: string;
  closeTime: string;
  /** Thời điểm API tạo ảnh chụp (ISO, UTC). */
  generatedAt: string;
  courts: CourtCells[];
};

export type SitemapVenue = { slug: string; updatedAt: string };
