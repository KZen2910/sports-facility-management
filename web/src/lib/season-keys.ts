// Hằng và hàm nhỏ dùng chung giữa script `<head>` (lib/season-init.ts), runtime trình duyệt và trang
// cài đặt. KHÔNG import gì (đặc biệt không zod): file này nằm trong bundle chung của mọi trang
// (test: season-bundle.test.ts).

/** Khoá sessionStorage của xem trước (theo tab, xoá khi đăng xuất – Q4). Giá trị: `{ id, scope }`. */
export const SEASON_PREVIEW_KEY = "sfc-season-preview";
/** Tiền tố khoá sessionStorage "đã chiếu một lần" theo đơn (pháo giấy, lì xì Tết); xoá khi đăng xuất. */
export const CONFETTI_SEEN_PREFIX = "sfc-confetti:";
export const TET_LIXI_PREFIX = "sfc-tet-lixi:";
/** id của `<script type="application/json">` mang cấu hình do server nhúng. */
export const SEASON_CONFIG_ELEMENT_ID = "sfc-seasons";
/** id của `<link>` CSS nặng của chủ đề (chỉ chèn một lần). */
export const SEASON_CSS_LINK_ID = "sfc-season-css";

/** Mã build để URL `/themes/<id>.css?v=` đổi theo mỗi bản build (cache 1 năm). */
export const SEASON_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

/** Tiền tố id của các `<link>` CSS phụ (`sfc-season-css-<tên>`), ADR-0038. */
export const SEASON_EXTRA_CSS_LINK_PREFIX = "sfc-season-css-";
/**
 * CSS phụ của chủ đề (ADR-0038): tải cùng điều kiện, cùng script `<head>` với file chính, mỗi file có trần
 * gzip riêng và KHÔNG chứa luật bố cục. Tên file không có đuôi, nằm ở `/themes/<tên>.css`.
 */
export const SEASON_EXTRA_CSS: Readonly<Record<string, readonly string[]>> = {
  tet: ["tet-plus"],
};

export const seasonExtraCssHref = (name: string, buildId: string = SEASON_BUILD_ID): string =>
  `/themes/${name}.css?v=${encodeURIComponent(buildId)}`;

export const seasonCssHref = (id: string, buildId: string = SEASON_BUILD_ID): string =>
  `/themes/${id}.css?v=${encodeURIComponent(buildId)}`;

/**
 * JSON an toàn để nhúng vào HTML (`<script>` hoặc `<script type="application/json">`): `<` thành
 * \u003c (không đóng được thẻ script bằng `</script>`); U+2028 / U+2029 cũng được escape.
 */
const LINE_SEP = String.fromCharCode(0x2028);
const PARA_SEP = String.fromCharCode(0x2029);
export const safeJson = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replaceAll(LINE_SEP, "\\u2028")
    .replaceAll(PARA_SEP, "\\u2029");
