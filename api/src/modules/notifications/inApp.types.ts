// Ngữ cảnh của một sự kiện cho kênh thông báo trong web (ADR-0042, design 2.6). Loader (event.load.ts)
// dựng cùng lúc với dữ liệu email; email không dùng. Chỉ chứa thứ cần để chọn người nhận và dựng nội dung.

export type EventContext = {
  // Người gây ra sự kiện: không nhận thông báo của chính thao tác (BR-02)
  actorIds: number[];
  // Khách chủ đơn. `name` chỉ vào thông báo gửi Quản lý / Nhân viên (BR-15)
  customer: { id: number; name: string; isActive: boolean } | null;
  // Cụm của đơn; đơn bị dời thì gồm cả cụm cũ và cụm mới
  venueIds: number[];
  // Số đơn theo từng cụm (chỉ huỷ hàng loạt khi ngừng khách), để Nhân viên chỉ thấy số của cụm mình
  venueCounts: Array<{ venueId: number; count: number }>;
  // Đơn dời sang cụm khác: cụm cũ / cụm mới (Nhân viên chỉ thấy phần của cụm mình, S3)
  move?: { fromVenueId: number; toVenueId: number };
  bookingId: number | null;
  recurringId: number | null;
  // Số đơn / buổi của sự kiện (chuỗi, huỷ hàng loạt)
  count: number;
};
