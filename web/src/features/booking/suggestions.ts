import type { CourtCells } from "@/features/browse/types";
import { durationOptions, startOptions } from "./options";

// Gợi ý giờ khi đặt một lần bị trùng (ui-polish đợt 3, mục 8). Hàm thuần: nhận lưới giờ trống mới
// tải lại của ngày đó và khoảng giờ khách vừa chọn, trả tối đa `limit` gợi ý cùng thời lượng.
//
// Thứ tự ưu tiên (đã chốt trong design-wave3):
//   1. cùng sân, giờ gần giờ đã chọn nhất (trước / sau cách đều thì lấy giờ sớm hơn);
//   2. sân khác cùng môn, đúng giờ đã chọn (theo thứ tự sân trong lưới);
//   3. sân khác cùng môn, giờ gần nhất (để đủ số gợi ý khi các bước trên chưa đủ).
// Lưới chỉ là gợi ý: bấm vào chỉ điền sẵn form, máy chủ vẫn kiểm tra lại khi xác nhận.

export type Attempt = { courtId: number; start: string; duration: number };

export type Suggestion = { courtId: number; courtName: string; start: string };

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

type Candidate = Suggestion & { tier: 1 | 2 | 3; distance: number; order: number };

export function suggestAlternatives(
  courts: readonly CourtCells[],
  attempt: Attempt,
  limit = 3,
): Suggestion[] {
  const attempted = courts.find((c) => c.id === attempt.courtId);
  // Sân đã ngừng hoạt động / không còn trong lưới: không biết môn, không gợi ý
  if (!attempted) return [];

  const wanted = toMinutes(attempt.start);
  const candidates: Candidate[] = [];

  courts.forEach((court, order) => {
    if (court.sportId !== attempted.sportId) return;
    for (const option of startOptions(court.cells)) {
      if (!option.selectable) continue;
      const fits = durationOptions(court.cells, option.start).some(
        (d) => d.minutes === attempt.duration && d.selectable,
      );
      if (!fits) continue;
      const distance = Math.abs(toMinutes(option.start) - wanted);
      const same = court.id === attempt.courtId;
      // Đúng sân + đúng giờ vừa bị trùng thì không thể còn trống, nhưng vẫn loại cho chắc
      if (same && distance === 0) continue;
      const tier = same ? 1 : distance === 0 ? 2 : 3;
      candidates.push({
        courtId: court.id,
        courtName: court.name,
        start: option.start,
        tier,
        distance,
        order,
      });
    }
  });

  candidates.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.distance - b.distance ||
      toMinutes(a.start) - toMinutes(b.start) ||
      a.order - b.order,
  );
  return candidates.slice(0, limit).map(({ courtId, courtName, start }) => ({
    courtId,
    courtName,
    start,
  }));
}
