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
