import type { RecurringView } from "@/features/booking/types";
import { vnDateOf } from "@/features/browse/dates";
import { formatDateString, formatRecurrence } from "@/lib/format";
import type { MyBookingRecurring } from "./types";

// Hàm thuần cho chuỗi định kỳ ở "Đơn của tôi" (design recurring-booking 4.5, AC-04.1, Q-QA-04).
// Buổi nào huỷ được luôn theo `cancellable` của máy chủ, trình duyệt không tự tính 24 giờ.

/** "Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30" */
export const sessionLine = (r: MyBookingRecurring): string =>
  `Buổi ${r.index}/${r.weeks} · ${formatRecurrence(r.dayOfWeek, r.startTime, r.endTime)}`;

const dayText = (iso: string): string => formatDateString(vnDateOf(iso));

export type SeriesCancelSummary = { title: string; description: string; cancelCount: number };

/**
 * Nội dung hộp "Huỷ cả chuỗi": khoảng ngày từ buổi huỷ được đầu tiên đến cuối cùng; buổi đã huỷ
 * không nhắc; buổi chưa kết thúc mà không huỷ được (trong 24 giờ, đang diễn ra, đã nhận sân) vào vế
 * "Giữ lại k buổi trong 24 giờ tới"; vế nào không có buổi thì bỏ. `now` là giờ máy chủ (ms).
 */
export function seriesCancelSummary(view: RecurringView, now: number): SeriesCancelSummary {
  const title = `Huỷ chuỗi định kỳ #${view.id}?`;
  const cancellable = view.sessions.filter((s) => s.cancellable);
  if (cancellable.length === 0) {
    return { title, description: "Chuỗi không còn buổi nào huỷ được", cancelCount: 0 };
  }

  const kept = view.sessions.filter((s) => !s.cancellable && s.status !== "CANCELLED");
  const upcoming = kept.filter((s) => Date.parse(s.endAt) > now);
  const hasPast = upcoming.length < kept.length;

  const first = dayText(cancellable[0].startAt);
  const last = dayText(cancellable[cancellable.length - 1].startAt);
  const range = first === last ? first : `${first} – ${last}`;
  const sentences = [`Sẽ huỷ ${cancellable.length} buổi (${range}).`];

  const keptParts: string[] = [];
  if (upcoming.length > 0) {
    const dates = upcoming.map((s) => dayText(s.startAt)).join(", ");
    keptParts.push(`${upcoming.length} buổi trong 24 giờ tới (${dates})`);
  }
  if (hasPast) keptParts.push("các buổi đã qua");
  if (keptParts.length > 0) sentences.push(`Giữ lại ${keptParts.join(" và ")}.`);

  return { title, description: sentences.join(" "), cancelCount: cancellable.length };
}
