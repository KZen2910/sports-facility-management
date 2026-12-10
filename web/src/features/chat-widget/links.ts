import type { AiLink } from "./answers/ai-types";

// Liên kết nội bộ bot được phép đưa ra (BR-07). Hai nguồn:
//  - câu soạn sẵn: so khớp chính xác từng đường dẫn trong ALLOWED_HREFS;
//  - câu trả lời AI: liên kết CÓ KIỂU do máy chủ dựng (venue / booking / path); web tự ghép href và kiểm
//    lại lúc chạy (ai-assistant design 2.6). Chữ của mô hình không bao giờ thành liên kết.
// Không dùng Zod: tầng 1 của widget có ngân sách 25 KB.

export const ALLOWED_HREFS = [
  "/venues",
  "/account/bookings",
  "/chinh-sach-huy-don",
  "/dieu-khoan-su-dung",
  "/chinh-sach-bao-mat",
  "/chinh-sach-bao-mat#lien-he",
  "/staff/scan",
  "/staff/tasks",
  "/staff/inbox",
  "/admin/pricing",
  "/admin/tasks",
] as const;

export type AllowedHref = (typeof ALLOWED_HREFS)[number];

// Liên kết `path` do AI trả về: chỉ trang công khai + trang của khách (không /staff, /admin)
export const AI_PATH_HREFS = [
  "/venues",
  "/account/bookings",
  "/chinh-sach-huy-don",
  "/dieu-khoan-su-dung",
  "/chinh-sach-bao-mat",
  "/chinh-sach-bao-mat#lien-he",
] as const satisfies readonly AllowedHref[];

function isAiPathHref(value: unknown): value is (typeof AI_PATH_HREFS)[number] {
  return typeof value === "string" && (AI_PATH_HREFS as readonly string[]).includes(value);
}

export function isAllowedHref(value: unknown): value is AllowedHref {
  return typeof value === "string" && (ALLOWED_HREFS as readonly string[]).includes(value);
}

// ----- Liên kết có kiểu của AI -----

// Cùng quy tắc với lib/validation/venue-rules.ts (không import để không kéo thêm mã vào tầng 1)
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const START_PATTERN = /^([01]\d|2[0-3]):(00|30)$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_INT_ID = 2_147_483_647;
const MAX_LABEL = 80;
const MIN_DURATION = 60;
const MAX_DURATION = 240;
const MIN_WEEKS = 2;
const MAX_WEEKS = 12;

const isSlug = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 3 && value.length <= 100 && SLUG_PATTERN.test(value);

const isCourtId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_INT_ID;

function isRealDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = DATE_PATTERN.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const isDuration = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= MIN_DURATION &&
  value <= MAX_DURATION &&
  value % 30 === 0;

const isWeeks = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= MIN_WEEKS && value <= MAX_WEEKS;

const isLabel = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= MAX_LABEL;

/** Kiểm một liên kết từ mạng / sessionStorage; sai dạng hoặc ngoài khoảng → null (bỏ liên kết đó). */
export function parseAiLink(raw: unknown): AiLink | null {
  if (typeof raw !== "object" || raw === null) return null;
  const v = raw as Record<string, unknown>;
  if (!isLabel(v.label)) return null;
  const label = v.label.trim();
  if (v.type === "venue") return isSlug(v.slug) ? { type: "venue", slug: v.slug, label } : null;
  if (v.type === "path") return isAiPathHref(v.href) ? { type: "path", href: v.href, label } : null;
  if (v.type === "booking") {
    if (v.mode !== "recurring") return null;
    if (!isCourtId(v.courtId) || !isRealDate(v.date)) return null;
    if (typeof v.start !== "string" || !START_PATTERN.test(v.start)) return null;
    if (!isDuration(v.duration) || !isWeeks(v.weeks)) return null;
    return {
      type: "booking",
      courtId: v.courtId,
      date: v.date,
      start: v.start,
      duration: v.duration,
      mode: "recurring",
      weeks: v.weeks,
      label,
    };
  }
  return null;
}

/** Ghép href nội bộ từ liên kết đã kiểm (không bao giờ lấy chuỗi URL từ máy chủ, trừ path trong allowlist). */
export function aiLinkHref(link: AiLink): string {
  if (link.type === "venue") return `/venues/${link.slug}`;
  if (link.type === "path") return link.href;
  const query = new URLSearchParams({
    courtId: String(link.courtId),
    date: link.date,
    start: link.start,
    duration: String(link.duration),
    mode: link.mode,
    weeks: String(link.weeks),
  });
  return `/booking/new?${query.toString()}`;
}

/** Danh sách liên kết hợp lệ, tối đa 2, theo thứ tự máy chủ trả (BR-06). */
export function resolveAiLinks(links: readonly unknown[]): { label: string; href: string }[] {
  const out: { label: string; href: string }[] = [];
  for (const raw of links) {
    const link = parseAiLink(raw);
    if (link) out.push({ label: link.label, href: aiLinkHref(link) });
    if (out.length === 2) break;
  }
  return out;
}

const BOOKING_KEYS = ["courtId", "date", "start", "duration", "mode", "weeks"];

/** Kiểm lại href ngay lúc render: allowlist, /venues/<slug>, hoặc /booking/new?... đúng khoảng. */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== "string") return false;
  if (isAllowedHref(href)) return true;
  const venue = /^\/venues\/([^/?#]+)$/.exec(href);
  if (venue) return isSlug(venue[1]);
  if (!href.startsWith("/booking/new?")) return false;
  const params = new URLSearchParams(href.slice("/booking/new?".length));
  const keys = [...params.keys()];
  if (keys.length !== BOOKING_KEYS.length || !BOOKING_KEYS.every((k) => keys.includes(k))) {
    return false;
  }
  const num = (name: string) =>
    /^\d+$/.test(params.get(name) ?? "") ? Number(params.get(name)) : NaN;
  return (
    isCourtId(num("courtId")) &&
    isRealDate(params.get("date")) &&
    START_PATTERN.test(params.get("start") ?? "") &&
    isDuration(num("duration")) &&
    params.get("mode") === "recurring" &&
    isWeeks(num("weeks"))
  );
}
