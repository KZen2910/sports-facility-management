import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Khung trang 404 / lỗi theo thương hiệu (ui-polish đợt 1): hình sân nhỏ nét phấn có quả bóng lăn ra
// ngoài đường biên, tiêu đề Barlow Condensed, câu giải thích và các nút đi tiếp. Không có hook nên
// dùng được ở cả Server Component (not-found) và Client Component (error, global-error).

type StatusPageProps = {
  title: string;
  description: string;
  /** Các nút / link đi tiếp. */
  actions: ReactNode;
  /** Mặc định h1 (cả trang). */
  headingLevel?: "h1" | "h2";
  /** role="alert" cho trang lỗi để trình đọc màn hình đọc ngay. */
  alert?: boolean;
  className?: string;
  /** Trang 404: chủ đề Tết thay hình sân bằng Dê ngơ ngác trong cùng khung (khung không đổi cỡ). */
  notFound?: boolean;
};

/** Sân nhỏ 160×100, bóng nằm ngoài đường biên (trang trí, aria-hidden). */
function OutOfBoundsPitch({ notFound }: { notFound: boolean }) {
  const pitch = (
    <svg
      viewBox="0 0 160 100"
      aria-hidden="true"
      focusable="false"
      className="h-auto w-40 overflow-visible"
      fill="none"
      strokeLinecap="round"
    >
      <rect width="132" height="84" x="4" y="8" rx="8" className="fill-turf" />
      <g className="stroke-chalk" strokeWidth="2">
        <rect width="116" height="68" x="12" y="16" rx="3" />
        <path d="M70 16v68M12 38h14v24H12M128 38h-14v24h14" />
        <circle cx="70" cy="50" r="11" />
      </g>
      <circle
        cx="148"
        cy="20"
        r="8"
        className="fill-background stroke-foreground"
        strokeWidth="2"
      />
      <path d="m145 17 3 2 3-2m-3 2v4" className="stroke-foreground" strokeWidth="1.5" />
      <circle cx="148" cy="20" r="1.5" className="fill-flag" />
    </svg>
  );
  return notFound ? (
    <div data-season-slot="not-found" className="relative">
      {pitch}
    </div>
  ) : (
    pitch
  );
}

export function StatusPage({
  title,
  description,
  actions,
  headingLevel = "h1",
  alert = false,
  className,
  notFound = false,
}: StatusPageProps) {
  const Heading = headingLevel;
  return (
    <div
      role={alert ? "alert" : undefined}
      className={cn(
        "mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center",
        className,
      )}
    >
      <OutOfBoundsPitch notFound={notFound} />
      <Heading className="type-h1-sm text-balance">{title}</Heading>
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center">
        {actions}
      </div>
    </div>
  );
}
