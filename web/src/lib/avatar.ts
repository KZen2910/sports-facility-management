// Avatar chữ cái đầu (account-tabs 4.2, Q7). Hàm thuần, không phụ thuộc React.

/** Chữ cái đầu của TỪ CUỐI (tên gọi trong tiếng Việt) sau trim + NFC, viết hoa theo `vi`; rỗng → "?". */
export function initialOf(name: string): string {
  const words = name.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  const last = words[words.length - 1];
  if (!last) return "?";
  const first = Array.from(last)[0] ?? "?";
  return first.toLocaleUpperCase("vi");
}

/**
 * 8 màu nền cố định, chữ trắng đạt tương phản AA (≥ 4,5:1). Chọn theo `id % 8` nên cùng người luôn
 * cùng màu ở mọi nơi.
 */
export const AVATAR_COLORS = [
  "#0f6b3a",
  "#1d4ed8",
  "#7c3aed",
  "#be123c",
  "#b45309",
  "#0e7490",
  "#a21caf",
  "#475569",
] as const;

export function avatarColor(id: number): string {
  const index =
    ((Math.trunc(id) % AVATAR_COLORS.length) + AVATAR_COLORS.length) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index] as string;
}
