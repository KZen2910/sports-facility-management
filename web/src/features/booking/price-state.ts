import type { Quote } from "./types";

// Trạng thái thẻ "Chi phí" (design booking 4.5). Hàm thuần để test được từng nhánh, tách khỏi
// BookingForm (review Nên sửa 4).

export type PriceState<T = Quote> =
  | { kind: "no-court" }
  | { kind: "no-start" }
  | { kind: "loading" }
  | { kind: "error"; error: unknown; onRetry: () => void }
  | { kind: "ready"; quote: T; stale: boolean };

/** Phần của kết quả useQuote mà thẻ Chi phí cần. */
export type QuoteStatus = {
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  error: unknown;
};

export type PriceStateInput<T = Quote> = {
  hasCourt: boolean;
  /** Giờ bắt đầu hợp lệ theo lưới hiện tại (null: chưa chọn hoặc vừa bị bỏ). */
  start: string | null;
  /** Đã có giờ trên URL / state nhưng lưới đang tải nên chưa kiểm được. */
  waitingForGrid: boolean;
  quote: QuoteStatus;
  /** Báo giá đúng sân đang chọn (có thể là báo giá của khung trước, đang chờ khung mới). */
  quoteData: T | undefined;
  onRetry: () => void;
};

/** Dùng cho thẻ Chi phí (Quote) và thẻ Các buổi của đặt định kỳ (RecurringPreview). */
export function derivePriceState<T = Quote>({
  hasCourt,
  start,
  waitingForGrid,
  quote,
  quoteData,
  onRetry,
}: PriceStateInput<T>): PriceState<T> {
  if (!hasCourt) return { kind: "no-court" };
  if (start === null) return waitingForGrid ? { kind: "loading" } : { kind: "no-start" };
  // Đang gọi lại sau lỗi (bấm Thử lại): hiện tổng cũ / skeleton, không nháy khối lỗi
  if (quote.isError && !quote.isFetching) return { kind: "error", error: quote.error, onRetry };
  if (quoteData) {
    return { kind: "ready", quote: quoteData, stale: quote.isPlaceholderData || quote.isFetching };
  }
  return { kind: "loading" };
}
