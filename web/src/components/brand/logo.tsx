import { cn } from "@/lib/utils";

// Logo "sports-facility-management" (mẫu B, ADR-0041): ô vuông bo góc màu sân cỏ, chữ "S" nét đều vẽ
// như đường cong vạch sân, một chấm bóng vàng ở đầu nét cong. Khung 32×32. Cùng hình được dùng cho
// app/icon.svg, apple-icon, ảnh Open Graph và icon PWA (LOGO_SHAPES, LOGO_COLORS).

/** Hình của biểu tượng trong khung 32×32 (dùng chung cho SVG trong trang và ảnh sinh bằng Satori / sharp). */
export const LOGO_SHAPES = {
  /** Ô nền: bo góc 8. */
  tile: { width: 32, height: 32, rx: 8 },
  /** Chữ "S" như vạch sân, nét đều 2,8, đầu nét tròn. */
  curve:
    "M21.5 11C21.5 8.2 19 6.8 16 6.8C12.6 6.8 10.2 8.4 10.2 11C10.2 13.8 12.9 14.9 16 16C19.1 17.1 21.8 18.2 21.8 21C21.8 23.6 19.4 25.2 16 25.2C13.2 25.2 10.8 24.1 10.2 21.8",
  curveWidth: 2.8,
  /** Chấm bóng bịt đầu nét cong phía trên bên phải. */
  ball: { cx: 21.6, cy: 10.4, r: 3 },
} as const;

/**
 * Màu hex cho nơi không đọc được biến CSS (Satori, sharp, icon.svg). Khớp token trong globals.css:
 * turf = --primary (sáng), chalk = --chalk. Bóng vàng #E8C547 (vàng vạch sân).
 */
export const LOGO_COLORS = {
  turf: "#0F6B3A",
  chalk: "#F3F1E7",
  ball: "#E8C547",
  white: "#FFFFFF",
} as const;

type Tone = "turf" | "chalk";

/**
 * Biểu tượng. tone "turf": ô màu primary, chữ S màu primary-foreground (trắng ở chế độ sáng, đen xanh
 * ở chế độ tối để đủ tương phản trên nền xanh sáng). tone "chalk": ô màu phấn, chữ S màu sân cỏ, dùng
 * trên nền xanh (chân trang).
 */
export function LogoMark({
  className,
  title,
  tone = "turf",
}: {
  className?: string;
  title?: string;
  tone?: Tone;
}) {
  const { tile, curve, curveWidth, ball } = LOGO_SHAPES;
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn("size-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect {...tile} className={tone === "turf" ? "fill-primary" : "fill-chalk"} />
      <path
        d={curve}
        strokeWidth={curveWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={tone === "turf" ? "stroke-primary-foreground" : "stroke-primary"}
      />
      <circle {...ball} fill={LOGO_COLORS.ball} />
    </svg>
  );
}

/**
 * Biểu tượng + chữ 2 dòng: "sports-facility" Barlow Condensed 700 (màu foreground), "management" nhỏ,
 * chữ thưa (màu primary). Chữ là text thật (đọc được bằng trình đọc màn hình) nên biểu tượng
 * aria-hidden.
 */
export function Logo({
  className,
  tone = "turf",
  compact = false,
}: {
  className?: string;
  tone?: Tone;
  /**
   * Thanh đầu trang: dưới 640px chỉ hiện biểu tượng + "sports-facility" (một dòng, có truncate) để
   * không đẩy menu tài khoản tràn cạnh; "management" hiện từ 640px.
   */
  compact?: boolean;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {/* Móc cho mũ Noel / bông mai Tết (public/themes/*.css): khung relative, mũ là ::before tuyệt đối
          nên không đổi kích thước. Chỉ bọc biểu tượng. */}
      <span data-season-slot="logo" className="relative inline-flex shrink-0">
        <LogoMark tone={tone} />
      </span>
      <span className="flex min-w-0 flex-col justify-center leading-none">
        <span
          className={cn(
            "font-heading truncate text-[1.25rem] font-bold tracking-[-0.005em]",
            tone === "turf" ? "text-foreground" : "text-chalk",
          )}
        >
          sports-facility
        </span>
        <span
          className={cn(
            "mt-[3px] truncate text-[0.6875rem] font-medium tracking-[0.26em]",
            compact && "hidden sm:block",
            tone === "turf" ? "text-primary" : "text-chalk",
          )}
        >
          management
        </span>
      </span>
    </span>
  );
}
