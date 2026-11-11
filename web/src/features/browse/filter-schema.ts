import { z } from "zod";
import { QUERY_MAX, QUERY_MIN } from "./search-params";

// Kiểm tra form bộ lọc / ô tìm trước khi chuyển URL. Chỉ ô từ khoá cần báo lỗi (2–100 ký tự, Q3b);
// các ô chọn chỉ nhận giá trị trong danh sách nên không sai được.

export const QUERY_MESSAGE = "Từ khoá cần từ 2 đến 100 ký tự";

export const filterSchema = z.object({
  q: z.string().refine((value) => {
    const q = value.normalize("NFC").trim();
    return q === "" || (q.length >= QUERY_MIN && q.length <= QUERY_MAX);
  }, QUERY_MESSAGE),
  sport: z.string(),
  maxPrice: z.string(),
  date: z.string(),
  time: z.string(),
});
