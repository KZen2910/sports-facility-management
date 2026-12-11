// Màu Rái Cá, nhóm biến `mascot/*` trong Figma (sfc-web-theme). Giống nhau ở giao diện sáng và tối;
// riêng giao diện tối thêm viền sáng `outlineDark` (quyết định duyệt 2026-11-29) để linh vật nổi
// trên nền xanh rêu. Hex lấy từ ảnh bảng biểu cảm (không có MCP Figma lúc dựng): đối chiếu lại với
// Figma khi nghiệm thu. Đây là chỗ DUY NHẤT trong chat-widget được viết màu cứng.

export const OTTER_COLORS = {
  fur: "#7b4a2d",
  furShade: "#5c3720",
  belly: "#f1dcb9",
  nose: "#2a1a14",
  eye: "#1d130e",
  eyeShine: "#ffffff",
  ballWhite: "#ffffff",
  ballBlack: "#262626",
  sweat: "#7cc8f5",
  blush: "#f08c8c",
  highlight: "#a16a45",
  mouth: "#6b2b25",
  /** mascot/outline-dark: viền sáng ở giao diện tối. */
  outlineDark: "#f6ebd9",
  /** Trang phục Noel (seasonal-themes, design 4.7): chỉ hiện từ mức Cả trang, ẩn / hiện bằng CSS. */
  santaRed: "#dc2626",
  santaTrim: "#ffffff",
  santaTrimEdge: "#e5ddd0",
  scarf: "#dc2626",
  scarfTail: "#b91c1c",
  giftRed: "#dc2626",
  giftRedLid: "#ef4444",
  giftEdge: "#991b1b",
  giftRibbon: "#fbbf24",
  giftBow: "#fde047",
} as const;

/** Ánh sáng của cảnh 3D theo giao diện (trời / đất của HemisphereLight) và bóng đổ dưới chân. */
export const OTTER_LIGHTS = {
  light: { sky: "#ffffff", ground: "#cbbba0" },
  dark: { sky: "#ffffff", ground: "#33402f" },
} as const;
export const SHADOW_CENTER = "rgba(0,0,0,0.45)";
export const SHADOW_EDGE = "rgba(0,0,0,0)";

/** Viền sáng quanh hình khối (rim light) ở giao diện tối; sáng thì không có viền. */
export function rimFilter(theme: "light" | "dark"): string | undefined {
  if (theme !== "dark") return undefined;
  const c = OTTER_COLORS.outlineDark;
  return `drop-shadow(0 0 1px ${c}) drop-shadow(0 0 1.5px ${c})`;
}
