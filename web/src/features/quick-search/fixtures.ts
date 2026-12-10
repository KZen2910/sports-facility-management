import type {
  BookingHit,
  PersonHit,
  QuickSearchData,
  QuickSearchResponse,
  VenueHit,
} from "./types";

// Dữ liệu mẫu cho test và Storybook của khung Tìm nhanh.

export const booking = (overrides: Partial<BookingHit> = {}): BookingHit => ({
  id: 123,
  status: "CONFIRMED",
  startAt: "2026-12-12T11:00:00.000Z",
  endAt: "2026-12-12T12:30:00.000Z",
  courtName: "Sân 1",
  venue: { id: 2, slug: "sao-mai", name: "CLB Pickleball Sao Mai" },
  customerName: "Nguyễn Văn An",
  matchedBy: "code",
  ...overrides,
});

export const person = (overrides: Partial<PersonHit> = {}): PersonHit => ({
  id: 45,
  name: "Nguyễn Văn An",
  phone: "0901234567",
  email: null,
  isActive: true,
  masked: false,
  matchedBy: "name",
  ...overrides,
});

export const venue = (overrides: Partial<VenueHit> = {}): VenueHit => ({
  id: 2,
  slug: "sao-mai",
  name: "CLB Pickleball Sao Mai",
  isActive: true,
  ...overrides,
});

export const emptyData = (overrides: Partial<QuickSearchData> = {}): QuickSearchData => ({
  bookings: { items: [], hasMore: false },
  customers: { items: [], hasMore: false },
  staff: { items: [], hasMore: false },
  venues: { items: [], hasMore: false },
  ...overrides,
});

export const response = (data: QuickSearchData): QuickSearchResponse => ({
  data,
  meta: { serverTime: "2026-12-10T03:00:00.000Z" },
});
