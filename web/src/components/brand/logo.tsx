import { cn } from "@/lib/utils";
import { BRAND_COLORS } from "./brand-colors";
import { LOGO_SHAPES } from "./logo-shapes";

// Logo "sports-facility-management" (mẫu B, ADR-0041): ô vuông bo góc màu sân cỏ, chữ "S" nét đều vẽ
// như đường cong vạch sân, một chấm bóng vàng ở đầu nét cong. Khung 32×32. Cùng hình được dùng cho
// app/icon.svg, apple-icon, ảnh Open Graph và icon PWA (logo-shapes.ts, brand-colors.ts).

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
  const { tile, curve, curveWidth, ball, ballRing } = LOGO_SHAPES;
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
      <circle
        {...ball}
        fill={BRAND_COLORS.ball}
        strokeWidth={ballRing}
        className={tone === "turf" ? "stroke-primary-foreground" : "stroke-primary"}
      />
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
   * Thanh đầu trang: dưới 480px chỉ hiện biểu tượng (chữ thành sr-only nên tên của link vẫn là "sports-facility management"; không đặt aria-label cho link vì
   * axe label-content-name-mismatch: tên phải chứa đúng chữ đang hiện) vì
   * cạnh nút Sáng / Tối, Đăng nhập, Đăng ký chỉ còn ~62px (đo ở 375px) không đủ cho chữ; 480–639px
   * hiện "sports-facility"; "management" hiện từ 640px (dưới đó là sr-only).
   */
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center",
        compact ? "gap-0 min-[480px]:gap-2" : "gap-2",
        className,
      )}
    >
      {/* Móc cho mũ Noel / bông mai Tết (public/themes/*.css): khung relative, mũ là ::before tuyệt đối
          nên không đổi kích thước. Chỉ bọc biểu tượng. */}
      <span data-season-slot="logo" className="relative inline-flex shrink-0">
        <LogoMark tone={tone} />
      </span>
      <span className="flex min-w-0 flex-col justify-center gap-[3px] leading-none">
        <span
          className={cn(
            "font-heading truncate text-[1.25rem] font-bold tracking-[-0.005em]",
            compact && "max-[479px]:sr-only",
            tone === "turf" ? "text-foreground" : "text-chalk",
          )}
        >
          sports-facility
        </span>
        <span
          className={cn(
            "truncate text-[0.6875rem] font-medium tracking-[0.26em]",
            compact && "max-sm:sr-only",
            tone === "turf" ? "text-primary" : "text-chalk",
          )}
        >
          management
        </span>
      </span>
    </span>
  );
}
