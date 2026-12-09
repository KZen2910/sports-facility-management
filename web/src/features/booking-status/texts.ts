import { formatBookingCode } from "@/lib/format";

// Câu toast của huỷ / check-in / hoàn tác (design ux-power 4.1). Mã đơn dạng #000123 (QA-4).

export const cancelledText = (id: number): string => `Đã huỷ đơn ${formatBookingCode(id)}`;
export const cancelUndoneText = (id: number): string =>
  `Đã hoàn tác huỷ đơn ${formatBookingCode(id)}`;
export const checkedInText = (id: number, customerName?: string): string =>
  customerName
    ? `Đã check-in đơn ${formatBookingCode(id)} – ${customerName}`
    : `Đã check-in đơn ${formatBookingCode(id)}`;
export const checkInUndoneText = (id: number): string =>
  `Đã hoàn tác check-in đơn ${formatBookingCode(id)}`;
