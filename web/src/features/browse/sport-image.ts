// Ảnh minh hoạ theo môn (Q12, TL-5): bảng `sports` chưa có slug / icon nên khớp theo tên đã chuẩn hoá
// (bỏ dấu, "đ" → "d", chữ thường, gộp khoảng trắng). Môn lạ dùng ảnh chung. SVG tự vẽ cho dự án,
// nằm trong public/images/sports/.

export type SportImage = { src: string; alt: string; width: number; height: number };

/** Kích thước gốc của mọi SVG minh hoạ (16:9). */
export const SPORT_IMAGE_WIDTH = 640;
export const SPORT_IMAGE_HEIGHT = 360;

const FALLBACK = "san-the-thao";

/** "Bóng đá mini" → "bong da mini". */
export const normalizeSportName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const RULES: Array<[RegExp, string]> = [
  [/\bbong da\b/, "bong-da"],
  [/\bpickleball\b/, "pickleball"],
  [/\bcau long\b/, "cau-long"],
];

/** Tên file (không đuôi) của ảnh theo tên môn. */
export const sportImageKey = (sportName: string | undefined): string => {
  if (!sportName) return FALLBACK;
  const normalized = normalizeSportName(sportName);
  return RULES.find(([pattern]) => pattern.test(normalized))?.[1] ?? FALLBACK;
};

/** Ảnh của môn (môn đầu tiên của cụm); không có môn → ảnh chung "sân thể thao". */
export const sportImage = (sportName: string | undefined): SportImage => ({
  src: `/images/sports/${sportImageKey(sportName)}.svg`,
  alt: `Minh hoạ sân ${sportName ? sportName.normalize("NFC") : "thể thao"}`,
  width: SPORT_IMAGE_WIDTH,
  height: SPORT_IMAGE_HEIGHT,
});
