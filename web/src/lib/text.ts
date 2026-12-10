// Chuẩn hoá chữ tiếng Việt để so khớp: bỏ dấu, "đ" → "d", chữ thường, ký tự khác chữ / số thành
// khoảng trắng, gộp khoảng trắng, bỏ khoảng trắng hai đầu. Dùng chung cho slugify và bot chat.

/** "Huỷ đơn!" → "huy don". Dạng NFC và NFD của cùng một chữ cho cùng kết quả. */
export function foldVietnamese(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Gấp chữ để so khớp khi gõ tìm (tìm nhanh, tìm khách trong lịch): bỏ dấu, "đ" → "d", chữ thường, gộp
 * khoảng trắng, bỏ khoảng trắng hai đầu. Khác `foldVietnamese`: GIỮ dấu câu và chữ số ("0901.23" giữ
 * nguyên dấu chấm, "#000123" giữ "#") để so SĐT và mã đơn.
 */
export function foldVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
