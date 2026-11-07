import { z } from "zod";
import { nfcText } from "../../lib/zodText";
import { MAX_INT_ID } from "../../lib/commonSchemas";

// Quy tắc dữ liệu sân con (design 2.1, BR-11). Web dùng cùng câu ở web/src/lib/validation/venues.ts.

export const COURT_MESSAGES = {
  nameRequired: "Vui lòng nhập tên sân con",
  nameLength: "Tên sân con tối đa 50 ký tự",
  sportRequired: "Vui lòng chọn môn",
  sportInvalid: "Môn không hợp lệ, vui lòng chọn lại",
} as const;

// Dùng cho POST /api/admin/venues/:id/courts và PUT /api/admin/courts/:id.
// Không nhận venueId, isActive từ body: sân con không chuyển cụm, trạng thái chỉ đổi qua /status.
export const courtSchema = z.object({
  name: nfcText(1, 50, {
    required: COURT_MESSAGES.nameRequired,
    length: COURT_MESSAGES.nameLength,
  }),
  sportId: z
    .number({
      error: (issue) =>
        issue.input === undefined || issue.input === null
          ? COURT_MESSAGES.sportRequired
          : COURT_MESSAGES.sportInvalid,
    })
    .int(COURT_MESSAGES.sportInvalid)
    .positive(COURT_MESSAGES.sportInvalid)
    .max(MAX_INT_ID, COURT_MESSAGES.sportInvalid),
});

export type CourtInput = z.infer<typeof courtSchema>;
