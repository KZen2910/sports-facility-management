import { formatInteger } from "@/lib/format";

// Dòng so sánh % với kỳ trước dùng chung cho /admin (admin-dashboard BR-04) và /admin/analytics
// (admin-analytics BR-03): một nơi quyết định mũi tên, "dưới 1%", "Không đổi", "chưa có <noun>".

export type CompareDirection = "up" | "down" | "same";
export type CompareChange = "up" | "down" | "neutral";

/**
 * Mũi tên luôn là chữ trong chuỗi (không chỉ dựa vào màu). Chiều lấy theo `direction` (dấu chính xác
 * của API); % 0 mà vẫn tăng / giảm → "dưới 1%". Kỳ trước 0: kỳ này > 0 → "Kỳ trước chưa có <noun>",
 * cùng 0 → "Không đổi". `direction` null (không có kỳ trước) → "Kỳ trước chưa có <noun>". % lớn hiện đủ
 * số có ngăn nghìn ("▲ 23.900% …").
 */
export function compareChange(
  metric: { direction: CompareDirection | null; changePercent: number | null },
  noun: string,
  previousLabel = "kỳ trước",
): { text: string; change: CompareChange } {
  const { direction, changePercent } = metric;
  if (direction === null) return { text: `Kỳ trước chưa có ${noun}`, change: "neutral" };
  if (direction === "same") return { text: "Không đổi", change: "neutral" };
  if (changePercent === null) {
    return direction === "up"
      ? { text: `Kỳ trước chưa có ${noun}`, change: "neutral" }
      : { text: "Không đổi", change: "neutral" };
  }
  const size = Math.abs(changePercent);
  const amount = size < 1 ? "dưới 1%" : `${formatInteger(size)}%`;
  return {
    text: `${direction === "up" ? "▲" : "▼"} ${amount} so với ${previousLabel}`,
    change: direction,
  };
}
