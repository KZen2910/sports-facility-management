// Kiểu dữ liệu của các API tra cứu công khai (design venue-browse 2.3–2.7,
// api/src/modules/browse/browse.service.ts). Tiền là chuỗi Decimal, giờ "HH:mm" giờ VN ("24:00" giữ
// nguyên), ngày "yyyy-MM-dd" giờ VN.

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
   * Key ảnh bìa trong public/venues (backend ui-polish đợt 1 đang thêm). Chưa hiển thị ở đợt này;
   * tuỳ chọn để giao diện chạy được với API cũ.
   */
  coverImage?: string | null;
};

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
};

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
