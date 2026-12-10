import { RECENT_PREFIX, clearAllRecent } from "@/features/auth/clear-recent-search";

export { RECENT_PREFIX, clearAllRecent };

// "Gần đây" của khung Tìm nhanh (design ux-power 4.2, BR-07). Lưu trong localStorage theo từng người
// dùng, tối đa 5 mục { type, id, label, href }. KHÔNG lưu tên, SĐT, email khách (BR-10, rủi ro lộ PII):
// đơn lưu "Đơn #000123", khách lưu "Khách hàng #45". Xoá hết khi đăng xuất. localStorage lỗi (chế độ
// riêng tư, đầy bộ nhớ, bị chặn) → bỏ qua im lặng, không bao giờ làm hỏng khung tìm.

export const RECENT_MAX = 5;

export type RecentType = "booking" | "customer" | "staff" | "venue" | "page" | "action";
const TYPES: readonly RecentType[] = ["booking", "customer", "staff", "venue", "page", "action"];

export type RecentItem = { type: RecentType; id: string; label: string; href: string };

export const recentKey = (userId: number): string => `${RECENT_PREFIX}${userId}`;

const isRecentType = (value: unknown): value is RecentType =>
  typeof value === "string" && (TYPES as readonly string[]).includes(value);

/** Đường dẫn nội bộ ("/..." nhưng không phải "//" hay "/\"): dữ liệu localStorage có thể bị sửa tay. */
const isInternalHref = (href: string): boolean =>
  href.startsWith("/") && !href.startsWith("//") && !href.includes("\\");

function isRecentItem(value: unknown): value is RecentItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isRecentType(v.type) &&
    typeof v.id === "string" &&
    typeof v.label === "string" &&
    v.label.length <= 120 &&
    typeof v.href === "string" &&
    isInternalHref(v.href)
  );
}

export function readRecent(userId: number): RecentItem[] {
  try {
    const raw = window.localStorage.getItem(recentKey(userId));
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isRecentItem).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** Đưa mục lên đầu (bỏ mục trùng type + id), giữ RECENT_MAX mục mới nhất; trả danh sách mới. */
export function pushRecent(userId: number, item: RecentItem): RecentItem[] {
  const next = [
    item,
    ...readRecent(userId).filter((r) => !(r.type === item.type && r.id === item.id)),
  ].slice(0, RECENT_MAX);
  try {
    window.localStorage.setItem(recentKey(userId), JSON.stringify(next));
  } catch {
    // Bỏ qua: không lưu được thì lần sau không có "Gần đây"
  }
  return next;
}
