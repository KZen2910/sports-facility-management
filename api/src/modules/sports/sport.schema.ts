import { z } from "zod";
import { nfcText } from "../../lib/zodText";

// Quy tắc dữ liệu môn (design 2.1, BR-10, Q-QA-01). Web dùng cùng câu ở web/src/lib/validation/venues.ts.

export const SPORT_MESSAGES = {
  nameRequired: "Vui lòng nhập tên môn",
  nameLength: "Tên môn cần từ 2 đến 50 ký tự",
} as const;

// Dùng cho POST /api/admin/sports và PUT /api/admin/sports/:id. Bỏ trường lạ (isActive, id...).
export const sportSchema = z.object({
  name: nfcText(2, 50, {
    required: SPORT_MESSAGES.nameRequired,
    length: SPORT_MESSAGES.nameLength,
  }),
});

export type SportInput = z.infer<typeof sportSchema>;
