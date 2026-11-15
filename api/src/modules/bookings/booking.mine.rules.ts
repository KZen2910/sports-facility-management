// Hằng số và kiểu của "Đơn của tôi" (design my-account 2.2). Thuộc module bookings để chiều phụ
// thuộc đi một hướng: me (route / schema) → bookings (nghiệp vụ đơn). booking.mine.service.ts không
// import gì từ ../me/*; me.schema.ts lấy danh sách tab và cỡ trang từ đây.

export const MY_BOOKING_TABS = ["upcoming", "past", "cancelled"] as const;
export type MyBookingTab = (typeof MY_BOOKING_TABS)[number];

export const MY_BOOKINGS_PAGE_SIZE = 10;

// Tham số danh sách sau khi đã validate (me.schema.ts myBookingsQuerySchema)
export type MyBookingsListQuery = { tab: MyBookingTab; page: number };
