// Nạp, kiểm và chèn SVG Tết inline (tet-theme design 4.5, "Kiểm trước khi chèn"). Chunk lười: chỉ tải
// khi Tết ở mức SITE trở lên. Tên file lấy từ danh sách cố định này (cùng nguồn với public/themes/tet),
// không bao giờ từ dữ liệu ngoài; không dùng innerHTML.
import forbidden from "./svg-forbidden.json";

/** Phiên bản của từng hình (đổi hình thì tăng vN ở script và ở đây). */
const VERSION = 1;
/** Hình đã đổi nội dung (đổi hình: `node scripts/tet-assets.mjs --bump` rồi ghi vN mới vào đây). */
const VERSIONS: Partial<Record<InlineFile | StillFile, number>> = {};

export const INLINE_FILES = [
  // Lớp động của Hero (chỉ phần tử có animation / mục tiêu GSAP); nền tĩnh nạp bằng Image rồi vẽ vào canvas (STILL_FILES)
  "hero-sang-rong-dong",
  "hero-toi-rong-dong",
  "hero-sang-hep-dong",
  "hero-toi-hep-dong",
  "de-om-mai",
  "de-canh-bep",
  "de-chap-tay",
  "lan-mua",
  "le-trai",
  "le-phai",
  "cuon-van-su-nhu-y",
  "cuon-an-khang-thinh-vuong",
  "cuon-phu-quy-vinh-hoa",
  "cuon-hoa-khi-cat-tuong",
  "cuon-tan-tai-tan-loc",
  "cuon-chuc-mung-nam-moi",
  "cuon-phuc-loc-day-nha",
  "cuon-xuan-an-khang",
  "cuon-cung-chuc-tan-xuan",
  "cuon-dac-loc-dac-tai",
  "cuon-tai-loc-doi-dao",
  "cuon-nam-moi-binh-an",
] as const;
export type InlineFile = (typeof INLINE_FILES)[number];

/**
 * Nền tĩnh của Hero, nạp bằng Image và vẽ vào <canvas> (không vào DOM: giảm tính lại style khi đổi Sáng / Tối, và không là ứng viên LCP). day: đủ; nua: hai nửa >= 1441px (cùng một ảnh); ben: 600-1023px (bỏ các nhóm CSS từng ẩn bằng display:none). Bản hẹp chỉ có `day`.
 */
export const STILL_FILES = [
  "hero-sang-rong-nen-day",
  "hero-sang-rong-nen-nua",
  "hero-sang-rong-nen-ben",
  "hero-toi-rong-nen-day",
  "hero-toi-rong-nen-nua",
  "hero-toi-rong-nen-ben",
  "hero-sang-hep-nen-day",
  "hero-toi-hep-nen-day",
] as const;
export type StillFile = (typeof STILL_FILES)[number];

/** Địa chỉ nền tĩnh (tên lấy từ danh sách cố định, không từ dữ liệu ngoài). */
export function stillUrl(file: StillFile): string {
  return `/themes/tet/${file}.v${VERSIONS[file] ?? VERSION}.svg`;
}

/** Tạo Image nền tĩnh và chờ giải mã xong (cảnh chỉ hiện khi đã vẽ được, không nháy trống lúc mờ chéo). */
export async function loadStill(file: StillFile): Promise<HTMLImageElement | null> {
  if (!STILL_FILES.includes(file)) return null;
  const img = new Image();
  img.alt = "";
  img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  img.src = stillUrl(file);
  try {
    await img.decode();
  } catch {
    return null;
  }
  return img;
}

const FORBIDDEN_ELEMENTS = new Set<string>(forbidden.elements);
const SVG_NS = "http://www.w3.org/2000/svg";

/** Giá trị có `url(` trỏ ra ngoài (không phải `url(#...)`): chặn ở mọi thuộc tính, kể cả `style`. */
const EXTERNAL_URL = /url\((?!\s*#)/i;
const SCRIPTY_STYLE = /expression\s*\(|@import|javascript:/i;

/**
 * SVG hợp lệ: không có phần tử nguy hiểm (script, style, foreignObject, filter, image, iframe, animate, set,
 * animateTransform, animateMotion, a), thuộc tính on*, href / xlink:href ra ngoài (kiểm theo localName nên
 * `xlink:href` và `href` đều bị bắt, kể cả đổi tiền tố), `url(` ra ngoài ở bất kỳ thuộc tính nào.
 */
export function isSafeSvg(root: Element): boolean {
  if (root.localName !== "svg" || root.namespaceURI !== SVG_NS) return false;
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    if (FORBIDDEN_ELEMENTS.has(el.localName.toLowerCase())) return false;
    for (const attr of Array.from(el.attributes)) {
      const name = attr.localName.toLowerCase();
      if (name.startsWith("on")) return false;
      if (name === "href" && !attr.value.startsWith("#")) return false;
      if (EXTERNAL_URL.test(attr.value)) return false;
      if (name === "style" && SCRIPTY_STYLE.test(attr.value)) return false;
    }
  }
  return true;
}

const cache = new Map<InlineFile, Promise<string | null>>();

function fetchText(file: InlineFile): Promise<string | null> {
  let cached = cache.get(file);
  if (!cached) {
    cached = fetch(`/themes/tet/${file}.v${VERSIONS[file] ?? VERSION}.svg`)
      .then(async (response) => {
        if (!response.ok) return null;
        if (!(response.headers.get("content-type") ?? "").includes("image/svg+xml")) return null;
        return await response.text();
      })
      .catch(() => null);
    cache.set(file, cached);
    // Lỗi thì lần sau thử lại
    void cached.then((text) => {
      if (text === null) cache.delete(file);
    });
  }
  return cached;
}

/** Tải sẵn (không chèn), dùng cho cảnh của chế độ còn lại khi con trỏ chạm nút gạt. */
export function preload(files: readonly InlineFile[], stills: readonly StillFile[] = []): void {
  for (const file of files) void fetchText(file);
  // Nền tĩnh: Image không gắn vào DOM nạp trước (cùng địa chỉ nên dùng lại bộ nhớ đệm của trình duyệt)
  for (const file of stills) new Image().src = stillUrl(file);
}

/**
 * Nạp một hình thành phần tử SVG đã kiểm. `null` khi lỗi mạng / không phải SVG / có phần tử cấm
 * (giữ nền gradient, không báo gì cho khách).
 */
export async function loadSvg(file: InlineFile): Promise<SVGSVGElement | null> {
  if (!INLINE_FILES.includes(file)) return null;
  const text = await fetchText(file);
  if (text === null) return null;
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.querySelector("parsererror") || !isSafeSvg(root)) return null;
  const node = document.importNode(root, true);
  if (!(node instanceof SVGSVGElement)) return null;
  // Kích thước do CSS quyết định
  node.removeAttribute("width");
  node.removeAttribute("height");
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("focusable", "false");
  return node;
}
