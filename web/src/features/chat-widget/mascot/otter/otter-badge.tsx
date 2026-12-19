import { OTTER_COLORS as C } from "./palette";

/**
 * Huy hiệu Rái Cá cho nút nổi (tầng 0): SVG tĩnh, rất nhẹ, chỉ có đầu trên nền kem (Figma
 * `Rái Cá / huy hiệu 48`). Trang trí: aria-hidden; nút nổi có aria-label riêng (AC-04.5).
 */
export function OtterBadge({ className }: { className?: string }) {
  return (
    <>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
        <circle cx="50" cy="50" r="50" fill={C.belly} />
        <ellipse cx="25" cy="30" rx="9" ry="8" fill={C.furShade} />
        <ellipse cx="75" cy="30" rx="9" ry="8" fill={C.furShade} />
        <ellipse cx="50" cy="52" rx="34" ry="30" fill={C.fur} />
        <ellipse cx="50" cy="63" rx="26" ry="17" fill={C.belly} />
        <ellipse cx="38" cy="49" rx="4.5" ry="5.5" fill={C.eye} />
        <ellipse cx="62" cy="49" rx="4.5" ry="5.5" fill={C.eye} />
        <circle cx="39.5" cy="47" r="1.5" fill={C.eyeShine} />
        <circle cx="63.5" cy="47" r="1.5" fill={C.eyeShine} />
        <ellipse cx="50" cy="58" rx="5" ry="3.5" fill={C.nose} />
        <path
          d="M42 66 Q50 73 58 66"
          fill="none"
          stroke={C.nose}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Trang phục Noel: mũ, khăn, hộp quà nhỏ tĩnh; ẩn / hiện bằng CSS (globals.css), không import mã mùa */}
        <g data-season-part="noel" aria-hidden="true">
          <path d="M24 32 C28 8 64 0 84 16 C76 22 76 28 80 32 Z" fill={C.santaRed} />
          <circle
            cx="85"
            cy="17"
            r="5.5"
            fill={C.santaTrim}
            stroke={C.santaTrimEdge}
            strokeWidth="1"
          />
          <rect
            x="20"
            y="27"
            width="62"
            height="9"
            rx="4.5"
            fill={C.santaTrim}
            stroke={C.santaTrimEdge}
            strokeWidth="1"
          />
          <path d="M24 74 Q50 84 76 74 L74 82 Q50 92 26 82 Z" fill={C.scarf} />
          <rect x="62" y="72" width="18" height="14" rx="2" fill={C.giftRed} />
          <rect x="69" y="72" width="4" height="14" fill={C.giftRibbon} />
          <path
            d="M71 72 C66 66 62 72 71 72 M71 72 C76 66 80 72 71 72"
            fill="none"
            stroke={C.giftBow}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      </svg>
      {/* Chủ đề Tết: hình áo dài làm nền phần tử rỗng này, CSS ẩn SVG cũ (tet.css); ngoài mùa không có gì */}
      <span
        aria-hidden="true"
        data-season-deco="otter-tet"
        data-state="badge"
        className="pointer-events-none absolute inset-1 hidden overflow-hidden"
      />
    </>
  );
}
