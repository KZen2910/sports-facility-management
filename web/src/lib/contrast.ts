// Tỉ lệ tương phản màu theo WCAG 2.x, dùng cho test kiểm AA của bảng màu mùa (globals.season.test.ts).

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Độ sáng tương đối của màu hex `#rgb` hoặc `#rrggbb`. */
export function luminance(hex: string): number {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = [...h].map((ch) => ch + ch).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Màu hex không hợp lệ: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Tỉ lệ tương phản 1–21 giữa hai màu hex. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
