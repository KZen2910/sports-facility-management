import { z } from "zod";
import { collapseText } from "../../lib/zodText";

// Query của GET /api/quick-search (design ux-power 2.10): chỉ nhận `q`; tham số lạ bị Zod bỏ.
// `q` chuẩn hoá NFC + cắt + gộp khoảng trắng RỒI mới kiểm 1..100 ký tự. Một ký tự thì phải là chữ số
// (mã đơn ngắn); chữ cái đơn lẻ khớp quá nhiều. Mảng (`q=a&q=b`) và kiểu khác → 400.

export const QUICK_SEARCH_Q_MAX = 100;
export const QUICK_SEARCH_INVALID = "Từ khoá tìm kiếm không hợp lệ";

export const quickSearchQuerySchema = z.object({
  q: z
    .string({ error: QUICK_SEARCH_INVALID })
    .transform(collapseText)
    .pipe(
      z
        .string()
        .min(1, QUICK_SEARCH_INVALID)
        .max(QUICK_SEARCH_Q_MAX, QUICK_SEARCH_INVALID)
        .refine((s) => s.length > 1 || /^\d$/.test(s), QUICK_SEARCH_INVALID),
    ),
});

export type QuickSearchQuery = z.infer<typeof quickSearchQuerySchema>;
