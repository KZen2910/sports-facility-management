// Câu đối Tết theo cụm sân (tet-theme BR-16, design 4.3). Hàm thuần, KHÔNG import gì: nằm được trong
// server component lẫn bundle lười. `text` chỉ để dựng hình và test, KHÔNG ra HTML (câu đối là hình
// trang trí aria-hidden). KHÔNG đổi thứ tự mảng sau khi phát hành: cặp theo slug sẽ đổi theo.

export type CoupletId =
  | "van-su-nhu-y"
  | "an-khang-thinh-vuong"
  | "phu-quy-vinh-hoa"
  | "hoa-khi-cat-tuong"
  | "tan-tai-tan-loc"
  | "chuc-mung-nam-moi"
  | "phuc-loc-day-nha"
  | "xuan-an-khang"
  | "cung-chuc-tan-xuan"
  | "dac-loc-dac-tai"
  | "tai-loc-doi-dao"
  | "nam-moi-binh-an";

export const TET_COUPLETS: readonly { id: CoupletId; text: string }[] = [
  { id: "van-su-nhu-y", text: "Vạn sự như ý" },
  { id: "an-khang-thinh-vuong", text: "An khang thịnh vượng" },
  { id: "phu-quy-vinh-hoa", text: "Phú quý vinh hoa" },
  { id: "hoa-khi-cat-tuong", text: "Hòa khí cát tường" },
  { id: "tan-tai-tan-loc", text: "Tấn tài tấn lộc" },
  { id: "chuc-mung-nam-moi", text: "Chúc mừng năm mới" },
  { id: "phuc-loc-day-nha", text: "Phúc lộc đầy nhà" },
  { id: "xuan-an-khang", text: "Xuân an khang" },
  { id: "cung-chuc-tan-xuan", text: "Cung chúc tân xuân" },
  { id: "dac-loc-dac-tai", text: "Đắc lộc đắc tài" },
  { id: "tai-loc-doi-dao", text: "Tài lộc dồi dào" },
  { id: "nam-moi-binh-an", text: "Năm mới bình an" },
];

/** Cặp ở lề hai bên (TQ-12): trái "Phúc lộc đầy nhà", phải "An khang thịnh vượng". */
export const TET_MARGIN_PAIR: { left: CoupletId; right: CoupletId } = {
  left: "phuc-loc-day-nha",
  right: "an-khang-thinh-vuong",
};

/** Cặp ở ảnh bìa trang hồ sơ (PR3, Q21): trái "Vạn sự như ý", phải "An khang thịnh vượng". */
export const PROFILE_COVER_PAIR: { left: CoupletId; right: CoupletId } = {
  left: "van-su-nhu-y",
  right: "an-khang-thinh-vuong",
};

/** FNV-1a 32-bit (offset 0x811c9dc5, prime 0x01000193) trên các đơn vị mã UTF-16 của chuỗi. */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Cặp câu đối của một cụm sân: trái = câu `i`, phải = câu `(i + 8) % 12`; luôn khác nhau, không phụ thuộc ngày / máy. */
export function coupletPairForSlug(slug: string): { left: CoupletId; right: CoupletId } {
  const count = TET_COUPLETS.length;
  const i = fnv1a32(slug) % count;
  return { left: TET_COUPLETS[i].id, right: TET_COUPLETS[(i + 8) % count].id };
}
