import { OTTER_COLORS as C } from "./palette";

/**
 * Huy hiệu Rái Cá cho nút nổi (tầng 0): SVG tĩnh, rất nhẹ, chỉ có đầu trên nền kem (Figma
 * `Rái Cá / huy hiệu 48`). Trang trí: aria-hidden; nút nổi có aria-label riêng (AC-04.5).
 */
export function OtterBadge({ className }: { className?: string }) {
  return (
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
    </svg>
  );
}
