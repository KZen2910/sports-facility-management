import { diffMinutes, hhmmToMinutes, toVietnamParts } from "../../utils/time";

// Đếm đơn nằm ngoài khung giờ mở cửa [openTime, closeTime) (giờ Việt Nam) – BR-05, design 2.5.
// Phút kết thúc = phút bắt đầu + thời lượng (ADR-0004): đơn 23:00–24:00 có endMinute = 1440,
// không bị đổi thành 00:00 của ngày hôm sau. Đơn kéo qua nửa đêm có endMinute > 1440 → ngoài khung.
// Chạm mép (bắt đầu đúng giờ mở, kết thúc đúng giờ đóng) là trong khung.
export const countOutsideHours = (
  bookings: ReadonlyArray<{ startAt: Date; endAt: Date }>,
  openTime: string,
  closeTime: string,
): number => {
  const open = hhmmToMinutes(openTime);
  const close = hhmmToMinutes(closeTime);
  return bookings.filter(({ startAt, endAt }) => {
    const startMinute = toVietnamParts(startAt).minuteOfDay;
    const endMinute = startMinute + diffMinutes(startAt, endAt);
    return startMinute < open || endMinute > close;
  }).length;
};
