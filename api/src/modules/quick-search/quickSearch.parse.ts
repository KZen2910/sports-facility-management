import { customerSearch } from "../admin-bookings/adminBookings.view";

// Hàm thuần của tìm nhanh (design ux-power 2.10). Không đọc DB, không phụ thuộc múi giờ máy chạy.
// `q` đã qua quickSearchQuerySchema (NFC, gộp khoảng trắng, 1..100 ký tự).

const INT_MAX = 2_147_483_647; // cột bookings.id là INT

// Bỏ dấu, `đ → d`, chữ thường. NFD tách dấu tổ hợp rồi xoá U+0300..U+036F; chuỗi NFD sẵn cũng ra cùng kết quả.
export const foldVi = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

const CODE_PATTERN = /^#?(\d{1,10})$/;

// Mã đơn: `123`, `#123`, `#000123` → 123. Không khớp, bằng 0 hoặc vượt INT → null (rơi về tìm theo
// SĐT / chữ, không lỗi).
export const bookingCodeOf = (q: string): number | null => {
  const match = CODE_PATTERN.exec(q);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= INT_MAX ? n : null;
};

export type SearchKind = "code" | "phone" | "text";

export type ParsedQuery = {
  code: number | null;
  // SĐT đã chuẩn hoá ("+84 901 234 567" → "0901234567"); null nếu `q` không giống số
  phoneDigits: string | null;
  // Đã thoát % _ \ cho LIKE
  text: string;
  // Dạng gấp (bỏ dấu, chữ thường) để lọc cụm trong bộ nhớ
  fold: string;
  kinds: SearchKind[];
};

export const parseQuery = (q: string): ParsedQuery => {
  const code = bookingCodeOf(q);
  const { text, phoneDigits } = customerSearch(q);
  const kinds: SearchKind[] = [];
  if (code !== null) kinds.push("code");
  if (phoneDigits !== null) kinds.push("phone");
  kinds.push("text");
  return { code, phoneDigits, text, fold: foldVi(q), kinds };
};

export type MatchedBy = "name" | "phone" | "email";

// Khớp theo gì (hiển thị): họ tên trước, rồi SĐT, rồi email; không rõ → họ tên (MySQL so sánh không
// phân biệt dấu / hoa thường theo collation nên có thể khớp mà dạng gấp của ta không thấy).
export const matchedByOf = (
  user: { name: string; phone: string | null; email: string },
  parsed: ParsedQuery,
  q: string,
): MatchedBy => {
  if (foldVi(user.name).includes(parsed.fold)) return "name";
  if (parsed.phoneDigits !== null && user.phone?.includes(parsed.phoneDigits)) return "phone";
  if (user.email.toLowerCase().includes(q.toLowerCase())) return "email";
  return "name";
};
