import { cn } from "@/lib/utils";

// Logo "Đặt Sân Thể Thao" (design-direction mục 5): khung sân 24×24 nhìn từ trên xuống (chữ nhật bo
// góc 3, vạch giữa, vòng tròn giữa) và ô lịch có dấu tích ở góc trên bên phải (đã giữ được sân). Nét
// 2px, màu currentColor: trên nền trắng dùng text-primary, trên nền xanh dùng text-chalk.
// Cùng hình được dùng cho app/icon.svg, apple-icon và ảnh Open Graph (LOGO_PATHS).

/** Các nét của biểu tượng trong khung 24×24 (dùng chung cho SVG trong trang và ảnh sinh bằng Satori). */
export const LOGO_PATHS = {
  /** Khung sân, chừa góc trên phải cho ô lịch. */
  field: "M14 5H5a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3v-5",
  /** Vạch giữa sân. */
  midline: "M12 5v16",
  /** Ô lịch nhỏ (khung + 2 gáy). */
  calendar: "M16 3h6v6h-6zM17.5 1.5v2M20.5 1.5v2",
  /** Dấu tích trong ô lịch. */
  check: "m17.3 6 1.2 1.2 2.2-2.4",
} as const;

/** Vòng tròn giữa sân. */
export const LOGO_CIRCLE = { cx: 12, cy: 13, r: 3 } as const;

export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-6 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d={LOGO_PATHS.field} />
      <path d={LOGO_PATHS.midline} />
      <circle {...LOGO_CIRCLE} />
      <path d={LOGO_PATHS.calendar} strokeWidth={1.5} />
      <path d={LOGO_PATHS.check} strokeWidth={1.5} />
    </svg>
  );
}

/**
 * Biểu tượng + chữ: "Đặt Sân" Barlow Condensed 700, "Thể Thao" Be Vietnam Pro 500 nhỏ hơn. Chữ là
 * text thật (đọc được bằng trình đọc màn hình) nên biểu tượng aria-hidden.
 */
export function Logo({
  className,
  tone = "turf",
  compact = false,
}: {
  className?: string;
  tone?: "turf" | "chalk";
  /** Thanh đầu trang: dưới 640px chỉ hiện "Đặt Sân" để chữ không gãy dòng cạnh menu tài khoản. */
  compact?: boolean;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {/* Móc cho mũ Noel (noel.css): khung relative, mũ là ::before tuyệt đối nên không đổi kích thước */}
      <span data-season-slot="logo" className="relative inline-flex shrink-0">
        <LogoMark className={tone === "turf" ? "text-primary" : "text-chalk"} />
      </span>
      <span className="flex min-w-0 items-baseline gap-1.5 leading-none">
        <span
          className={cn(
            "font-heading text-[1.375rem] font-bold tracking-[-0.01em] whitespace-nowrap",
            tone === "turf" ? "text-foreground" : "text-chalk",
          )}
        >
          Đặt Sân
        </span>{" "}
        <span
          className={cn(
            "truncate text-[0.8125rem] font-medium",
            compact && "hidden sm:inline",
            tone === "turf" ? "text-muted-foreground" : "text-chalk",
          )}
        >
          Thể Thao
        </span>
      </span>
    </span>
  );
}
